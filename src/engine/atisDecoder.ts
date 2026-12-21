import type { AtisBroadcast, DecodedAtis } from '../types/aviation';

const PHONETIC_MAP: Record<string, string> = {
  A: 'Alpha',
  B: 'Bravo',
  C: 'Charlie',
  D: 'Delta',
  E: 'Echo',
  F: 'Foxtrot',
  G: 'Golf',
  H: 'Hotel',
  I: 'India',
  J: 'Juliet',
  K: 'Kilo',
  L: 'Lima',
  M: 'Mike',
  N: 'November',
  O: 'Oscar',
  P: 'Papa',
  Q: 'Quebec',
  R: 'Romeo',
  S: 'Sierra',
  T: 'Tango',
  U: 'Uniform',
  V: 'Victor',
  W: 'Whiskey',
  X: 'X-Ray',
  Y: 'Yankee',
  Z: 'Zulu',
};

const REVERSE_PHONETIC: Record<string, string> = Object.fromEntries(
  Object.entries(PHONETIC_MAP).map(([k, v]) => [v.toUpperCase(), k])
);

function uniqueRunways(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.trim().toUpperCase();
    if (/^(0?[1-9]|[12]\d|3[0-6])[LCR]?$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean.length === 1 ? `0${clean}` : clean);
    }
  }
  return out;
}

function extractRunwaysFromSegment(segment: string): string[] {
  const found: string[] = [];
  const regex = /\b(0?[1-9]|[12]\d|3[0-6])([LCR])?\b/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(segment)) !== null) {
    found.push(`${m[1]}${m[2] || ''}`);
  }
  return uniqueRunways(found);
}

export function decodeAtis(
  broadcast: AtisBroadcast | null,
  plannedRunway = '',
  phase: 'departure' | 'arrival' = 'departure'
): DecodedAtis | null {
  if (!broadcast || !broadcast.text.trim()) return null;

  const raw = broadcast.text.replace(/\s+/g, ' ').trim();
  const upper = raw.toUpperCase();

  // 1. Info letter (from explicit code, "INFO K", or "INFORMATION KILO")
  let infoLetter: string | null = broadcast.code ? broadcast.code.trim().toUpperCase().slice(0, 1) : null;
  if (!infoLetter || !PHONETIC_MAP[infoLetter]) {
    const infoWord = upper.match(
      /\b(?:ATIS\s+)?(?:INFO|INFORMATION)\s+([A-Z]|ALPHA|BRAVO|CHARLIE|DELTA|ECHO|FOXTROT|GOLF|HOTEL|INDIA|JULIET|KILO|LIMA|MIKE|NOVEMBER|OSCAR|PAPA|QUEBEC|ROMEO|SIERRA|TANGO|UNIFORM|VICTOR|WHISKEY|X-?RAY|YANKEE|ZULU)\b/
    );
    if (infoWord) {
      const tok = infoWord[1].replace('-', '');
      infoLetter = tok.length === 1 ? tok : REVERSE_PHONETIC[tok] || null;
    }
  }
  const infoPhonetic = infoLetter ? PHONETIC_MAP[infoLetter] || null : null;

  // 2. Time Zulu
  const timeMatch = upper.match(/\b(\d{4})\s*(?:Z|ZULU|UTC)\b/);
  const obsTimeZulu = timeMatch ? `${timeMatch[1].slice(0, 2)}:${timeMatch[1].slice(2)}Z` : null;

  // 3. Departure & Arrival Runways
  const depRunways: string[] = [];
  const arrRunways: string[] = [];

  // Specific Departure runway phrases
  const depRegexes = [
    /(?:DEP(?:ARTURE|ARTING)?\s+(?:RWYS?|RYS?|RUNWAYS?)(?:\s+IN\s+USE)?)\s*[:-]?\s*([0-9LCR,\sAND/]{2,28})/g,
    /(?:RWYS?|RUNWAYS?)\s+([0-9LCR,\sAND/]{2,20})\s+(?:FOR\s+)?DEP(?:ARTURE|ARTING)/g,
  ];
  for (const r of depRegexes) {
    let m: RegExpExecArray | null;
    while ((m = r.exec(upper)) !== null) {
      depRunways.push(...extractRunwaysFromSegment(m[1]));
    }
  }

  // Specific Arrival / Landing runway phrases
  const arrRegexes = [
    /(?:(?:ARR(?:IVAL|IVING)?|LDG|LANDING)\s+(?:RWYS?|RYS?|RUNWAYS?)(?:\s+IN\s+USE)?)\s*[:-]?\s*([0-9LCR,\sAND/]{2,28})/g,
    /(?:EXPECT\s+(?:ILS|RNP|RNAV|VISUAL|VOR|LOC)[^.\n]{0,24}?(?:RWYS?|RYS?|RUNWAYS?))\s*[:-]?\s*([0-9LCR,\sAND/]{2,24})/g,
    /(?:APCH(?:S|ES)?\s+(?:TO\s+)?(?:RWYS?|RYS?|RUNWAYS?))\s*[:-]?\s*([0-9LCR,\sAND/]{2,24})/g,
  ];
  for (const r of arrRegexes) {
    let m: RegExpExecArray | null;
    while ((m = r.exec(upper)) !== null) {
      arrRunways.push(...extractRunwaysFromSegment(m[1]));
    }
  }

  // Combined "RUNWAYS IN USE" or "ARRIVING AND DEPARTING RUNWAYS"
  if (depRunways.length === 0 || arrRunways.length === 0) {
    const combinedMatch = upper.match(
      /(?:(?:ARRIVING\s+AND\s+DEPARTING\s+)?(?:RWYS?|RYS?|RUNWAYS?)\s+(?:IN\s+USE\s+)?)([0-9LCR,\sAND/]{2,24})(?:\s+IN\s+USE)?/
    );
    if (combinedMatch) {
      const rwys = extractRunwaysFromSegment(combinedMatch[1]);
      if (depRunways.length === 0) depRunways.push(...rwys);
      if (arrRunways.length === 0) arrRunways.push(...rwys);
    }
  }

  const finalDepRwys = uniqueRunways(depRunways);
  const finalArrRwys = uniqueRunways(arrRunways);

  // 4. Expected Approaches
  const expectedApproaches: string[] = [];
  if (/\bILS\b/.test(upper)) expectedApproaches.push('ILS');
  if (/\bRNP\b|\bRNAV\b/.test(upper)) expectedApproaches.push('RNAV / RNP');
  if (/\bVISUAL\s+AP(?:CH|PROACH)/.test(upper)) expectedApproaches.push('Visual Approach');
  if (/\bVOR\s+AP(?:CH|PROACH)/.test(upper)) expectedApproaches.push('VOR');
  if (/\bGLS\b/.test(upper)) expectedApproaches.push('GLS');

  // 5. Transition Level
  const trlMatch = upper.match(/\b(?:TRL|TRANSITION\s+LEVEL|TL)\s*(?:FL\s*)?(\d{2,3})\b/);
  const transitionLevel = trlMatch ? `FL${trlMatch[1].padStart(3, '0')}` : null;

  // 6. QNH / Altimeter
  let qnhText: string | null = null;
  const qnhMatch = upper.match(/\bQ(?:NH)?\s*(\d{4})\b/);
  const altMatch = upper.match(/\b(?:ALTIMETER|ALT|A)\s*(\d{4})\b/);
  if (qnhMatch) {
    qnhText = `QNH ${qnhMatch[1]} hPa`;
  } else if (altMatch) {
    const val = altMatch[1];
    qnhText = `Altimeter ${val.slice(0, 2)}.${val.slice(2)} inHg`;
  }

  // 7. Embedded METAR snippet (if ATIS contains wind + pressure group)
  const metarLike = raw.match(/\b(?:VRB|\d{3})\d{2,3}(?:G\d{2,3})?KT\b.*?\b(?:Q\d{4}|A\d{4})\b/i);
  const embeddedMetar = metarLike ? metarLike[0] : null;

  // 8. Operational Notices / NOTAM highlights
  const notices: string[] = [];
  const noticeChecks: [RegExp, string][] = [
    [/\bLVP\b|LOW\s+VISIBILITY\s+PROCEDURES/, 'Low Visibility Procedures (LVP) in force'],
    [/BIRD\s+ACTIVITY|BIRDS\s+IN\s+VICINITY/, 'Bird activity reported in aerodrome vicinity'],
    [/TWY\s+[A-Z0-9]+\s+CLSD|TAXIWAY[S]?\s+[A-Z0-9,\s]+CLOSED/, 'Taxiway closure(s) active — verify taxi routing'],
    [/RWY\s+[0-9LCR]+\s+CLSD|RUNWAY\s+[0-9LCR]+\s+CLOSED/, 'Runway closure active'],
    [/WIP|WORK\s+IN\s+PROGRESS|MEN\s+AND\s+EQUIPMENT/, 'Work in progress near movement areas'],
    [/SIMUL(?:TANEOUS)?\s+(?:VISUAL|INST|PARALLEL|IND)/, 'Simultaneous runway operations in progress'],
    [/WINDSHEAR|WIND\s+SHEAR/, 'Wind shear advisory active'],
    [/BRAKING\s+ACTION|WET|CONTAMINATED|SNOW|ICE/, 'Runway surface condition / braking advisory'],
    [/NOISE\s+ABATEMENT|NADP/, 'Noise abatement procedures emphasized'],
    [/CPDLC|PDC|DCL/, 'PDC / DCL / CPDLC clearance available'],
    [/READBACK\s+ALL\s+(?:RUNWAY|HOLD\s+SHORT)/, 'Mandatory readback of all runway & hold-short instructions'],
    [/PAPI\s+OTS|ILS\s+.*OTS|GLIDESLOPE\s+OTS/, 'Navigation aid or lighting out of service (OTS)'],
  ];
  for (const [re, label] of noticeChecks) {
    if (re.test(upper)) notices.push(label);
  }

  // 9. Runway discrepancy check against SimBrief planned runway
  let runwayMismatchWarning: string | null = null;
  const cleanPlanned = plannedRunway.trim().toUpperCase();
  const activeSet = phase === 'departure' ? finalDepRwys : finalArrRwys;
  if (cleanPlanned && activeSet.length > 0 && !activeSet.includes(cleanPlanned)) {
    runwayMismatchWarning = `SimBrief planned RWY ${cleanPlanned}, but ATIS advertises ${phase} RWY ${activeSet.join(
      ' / '
    )}. Verify takeoff/landing performance & SID/STAR!`;
  }

  return {
    raw,
    source: broadcast.source,
    callsign: broadcast.callsign,
    frequency: broadcast.frequency,
    infoLetter,
    infoPhonetic,
    obsTimeZulu,
    departureRunways: finalDepRwys,
    arrivalRunways: finalArrRwys,
    expectedApproaches,
    transitionLevel,
    qnhText,
    embeddedMetar,
    notices,
    runwayMismatchWarning,
  };
}
