import type {
  AirportChartItem,
  ApproachTypeId,
  ChartCategory,
  FlightPlan,
  MatchedChartItem,
} from '../types/aviation';

export interface ChartMatchContext {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  approachType?: ApproachTypeId;
}

export interface OfpQuickFilterChip {
  id: string;
  label: string;
  query: string;
  category: ChartCategory;
  kind: 'proc' | 'rwy' | 'app' | 'gnd';
}

export interface OfpChartFilterProfile {
  icao: string;
  phase: 'departure' | 'arrival';
  procFull: string;
  procStem: string;
  procSpoken: string;
  transitionStem: string;
  runway: ParsedRunway;
  keyFixes: string[];
  approachKeyword: string;
  quickChips: OfpQuickFilterChip[];
}

export interface ParsedRunway {
  full: string;
  num: string;
  side: string;
  unpadded: string;
}

const DIGIT_WORDS: Record<string, string> = {
  '1': 'ONE',
  '2': 'TWO',
  '3': 'THREE',
  '4': 'FOUR',
  '5': 'FIVE',
  '6': 'SIX',
  '7': 'SEVEN',
  '8': 'EIGHT',
  '9': 'NINE',
};

function normalizeToken(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

/**
 * Extracts the core procedure name stem and FAA spoken variant from a SimBrief SID/STAR ident.
 * Examples:
 * - MARUN6G -> { full: 'MARUN6G', stem: 'MARUN', spoken: 'MARUN SIX' }
 * - VASTO1S -> { full: 'VASTO1S', stem: 'VASTO', spoken: 'VASTO ONE' }
 * - LENDY6  -> { full: 'LENDY6',  stem: 'LENDY', spoken: 'LENDY SIX' }
 * - RIBSO3P -> { full: 'RIBSO3P', stem: 'RIBSO', spoken: 'RIBSO THREE' }
 */
export function extractProcedureTokens(ident: string): {
  full: string;
  stem: string;
  spoken: string;
} {
  const clean = normalizeToken(ident);
  if (
    !clean ||
    clean === 'NONE' ||
    clean === 'DCT' ||
    clean === 'VECTORS' ||
    clean === 'DIRECT' ||
    clean === 'RADAR'
  ) {
    return { full: '', stem: '', spoken: '' };
  }
  const m = clean.match(/^([A-Z]{2,7})(\d)([A-Z]?)$/);
  if (m) {
    const stem = m[1].length >= 3 ? m[1] : clean;
    const digitWord = DIGIT_WORDS[m[2]] || '';
    return {
      full: clean,
      stem,
      spoken: digitWord && stem.length >= 3 ? `${stem} ${digitWord}` : '',
    };
  }
  const stem = clean.replace(/\d+[A-Z]?$/, '');
  return {
    full: clean,
    stem: stem.length >= 3 ? stem : clean,
    spoken: '',
  };
}

export function parseRunwayDesignator(rwy: string): ParsedRunway {
  const clean = normalizeToken(rwy).replace(/^RWYS?/, '').replace(/^RUNWAY/, '');
  const m = clean.match(/^0?([1-9]|[12]\d|3[0-6])([LCR])?$/);
  if (!m) return { full: clean, num: '', side: '', unpadded: '' };
  const num = m[1].padStart(2, '0');
  const unpadded = String(Number(m[1]));
  const side = m[2] || '';
  return {
    full: `${num}${side}`,
    num,
    side,
    unpadded,
  };
}

function isValidRunwayNum(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 36;
}

/**
 * Extracts all runway designators explicitly mentioned in an aviation chart title/code.
 * Properly expands slashed parallel groups and multi-runway lists used across
 * European AIPs (DFS Germany, Eurocontrol, NATS, SIA, ENAIRE, Austro Control) and US FAA d-TPP:
 * - "RWY 25L/C/R" -> Set('25L', '25C', '25R')
 * - "RWY 07C / 07R / 18" -> Set('07C', '07R', '18')
 * - "ILS Z RWY 25C (CAT II & III)" -> Set('25C')
 * - "RNAV (GPS) Y RWY 31L" -> Set('31L')
 * - "SID RWY 07L/R" -> Set('07L', '07R')
 * - "RWY 07/25" -> Set('07', '25')
 */
export function extractRunwaysFromText(rawText: string): Set<string> {
  const found = new Set<string>();
  if (!rawText) return found;

  // Strip non-runway aviation numbers (FLs, altitudes, chart plate indices like AD 2-5-7 / 10-9, CAT I/II/III, RNAV 1)
  const cleaned = rawText
    .toUpperCase()
    .replace(/\bFL\s*\d{2,3}\b/g, ' ')
    .replace(/\b\d{3,5}\s*(?:FT|M|KT|KTS|NM|HPA|MB)\b/g, ' ')
    .replace(/\bAD\s*2[\s.-]*\d+(?:[\s.-]*\d+)*/g, ' ')
    .replace(/\b\d{1,2}-\d{1,2}(?:-\d{1,2})*\b/g, ' ')
    .replace(/\b(?:RNAV|RNP)\s*\d+(?:\.\d+)?\b/g, ' ')
    .replace(/\b(?:AMDT|AIRAC|AIP|EFF|PAGE|SHEET|PART|SEC|SECTION)\s*[A-Z0-9.-]+\b/g, ' ');

  const addRunway = (numStr: string, side?: string) => {
    const n = Number(numStr);
    if (!isValidRunwayNum(n)) return;
    const padded = String(n).padStart(2, '0');
    found.add(side ? `${padded}${side}` : padded);
  };

  // 1. Slashed parallel groups anywhere: e.g. "25L/C/R", "07L/R", "25L, C, R", "07C & R"
  const parallelRe = /(?<![A-Z0-9])(0?[1-9]|[12]\d|3[0-6])\s*([LCR])((?:\s*(?:\/|,|&|\bAND\b)\s*[LCR])+)(?![A-Z0-9])/g;
  for (const m of cleaned.matchAll(parallelRe)) {
    const numStr = m[1];
    addRunway(numStr, m[2]);
    const tailSides = m[3].match(/[LCR]/g) || [];
    for (const s of tailSides) addRunway(numStr, s);
  }

  // 2. Explicit runway context chunks: "RWY 07C / 07R / 18", "RWYS 25L, 25C AND 25R", "ILS Z RWY 25C", "ILS 31L", "RWY 07/25"
  const contextRe =
    /\b(?:RWYS?|RUNWAYS?|PISTE|BAHN|ILS(?:\s+OR\s+LOC)?(?:\s+[WXYZ])?|LOC(?:\s+[WXYZ])?|RNP(?:\s+[WXYZ])?|RNAV(?:\s*\([^)]*\))?(?:\s+[WXYZ])?|VOR(?:\/DME)?(?:\s+[WXYZ])?|NDB(?:\s+[WXYZ])?|GLS(?:\s+[WXYZ])?|LDA(?:\s+[WXYZ])?|VISUAL(?:\s+APCH)?)\s+([0-9LCR\s/,&-]{2,34})/g;
  for (const m of cleaned.matchAll(contextRe)) {
    const chunk = m[1];
    // Expand parallel suffixes inside chunk first
    for (const pm of chunk.matchAll(/(?<![A-Z0-9])(0?[1-9]|[12]\d|3[0-6])\s*([LCR])((?:\s*(?:\/|,|&)\s*[LCR])+)(?![A-Z0-9])/g)) {
      addRunway(pm[1], pm[2]);
      for (const s of pm[3].match(/[LCR]/g) || []) addRunway(pm[1], s);
    }
    // Extract individual runway numbers (with optional L/C/R) separated by / , & space -
    for (const tm of chunk.matchAll(/(?<![A-Z0-9])(0?[1-9]|[12]\d|3[0-6])([LCR])?(?![A-Z0-9])/g)) {
      addRunway(tm[1], tm[2]);
    }
  }

  // 3. Standalone runway designators with explicit L/C/R suffix anywhere (e.g. "MARUN 6G (07C)", "STAR 25R")
  const sidedRe = /(?<![A-Z0-9])(0?[1-9]|[12]\d|3[0-6])([LCR])(?![A-Z0-9])/g;
  for (const m of cleaned.matchAll(sidedRe)) {
    addRunway(m[1], m[2]);
  }

  return found;
}

function evaluateRunwayMatch(
  extractedRunways: Set<string>,
  rwy: ParsedRunway
): 'exact' | 'number' | 'mismatch' | 'none' {
  if (!rwy.num || extractedRunways.size === 0) return 'none';

  // Exact match (e.g. 25C in Set('25L', '25C', '25R'), or 18 in Set('18'))
  if (extractedRunways.has(rwy.full)) {
    return 'exact';
  }

  // Chart mentions unsided runway number (e.g. "RWY 25") while active is "25C"
  if (rwy.side && extractedRunways.has(rwy.num)) {
    return 'number';
  }

  // Active runway has no side (e.g. "07") while chart specifies "07L" / "07R"
  if (!rwy.side) {
    for (const candidate of extractedRunways) {
      if (candidate.startsWith(rwy.num)) return 'number';
    }
  }

  // Chart explicitly specifies other runway(s) that do NOT include our active runway
  return 'mismatch';
}

function inferEffectiveCategory(chart: AirportChartItem, haystackUpper: string): ChartCategory {
  if (chart.category !== 'GEN') return chart.category;
  if (/\b(SID|STANDARD\s+(?:INSTRUMENT\s+)?DEPARTURE|RNAV\s+DEP|OMNIDIRECTIONAL\s+DEP|ABFLUG)\b/.test(haystackUpper)) {
    return 'SID';
  }
  if (/\b(STAR|STANDARD\s+(?:INSTRUMENT\s+)?ARRIVAL|TRANSITION\s+TO\s+FINAL|RNAV\s+TRANSITION|ANFLUGROUTE)\b/.test(haystackUpper)) {
    return 'STAR';
  }
  if (/\b(ILS|LOC|RNAV\s*\(|RNP|VOR\/DME|VOR\s+RWY|NDB\s+RWY|GLS|IAC|INSTRUMENT\s+APPROACH|VISUAL\s+APPROACH|FINAL\s+APPROACH)\b/.test(haystackUpper)) {
    return 'IAP';
  }
  if (/\b(AIRPORT\s+DIAGRAM|AERODROME\s+CHART|PARKING|DOCKING|GROUND\s+MOVEMENT|TAXI|APRON|ADC|APD)\b/.test(haystackUpper)) {
    return 'GND';
  }
  return 'GEN';
}

function scoreApproachType(
  haystackUpper: string,
  approachType?: ApproachTypeId
): 'exact' | 'compatible' | 'other' {
  const isIls = /\bILS\b/.test(haystackUpper);
  const isCat23Only =
    /\bCAT\s*(?:II\/III|II\s*(?:&|AND)\s*III|II|III)\b/.test(haystackUpper) &&
    !/\bCAT\s*I\b/.test(haystackUpper);
  const isRnp = /\b(RNP|RNAV|GPS|GNSS|LPV)\b/.test(haystackUpper);
  const isLoc = /\b(LOC|ILS\s+OR\s+LOC)\b/.test(haystackUpper);
  const isVor = /\bVOR\b/.test(haystackUpper);
  const isVisual = /\bVISUAL\b/.test(haystackUpper);

  switch (approachType || 'ILS CAT I') {
    case 'ILS CAT I':
      if (isIls && !isCat23Only) return 'exact';
      if (isIls && isCat23Only) return 'compatible';
      return 'other';
    case 'ILS CAT II':
    case 'ILS CAT III':
      if (isIls && /\bCAT\s*(?:II|III)\b/.test(haystackUpper)) return 'exact';
      if (isIls) return 'compatible';
      return 'other';
    case 'RNP (LNAV/VNAV)':
      return isRnp ? 'exact' : 'other';
    case 'LOC':
      return isLoc ? 'exact' : isIls ? 'compatible' : 'other';
    case 'VOR':
      return isVor ? 'exact' : 'other';
    case 'VISUAL':
      return isVisual ? 'exact' : 'other';
  }
}

function getApproachKeyword(approachType?: ApproachTypeId): string {
  switch (approachType) {
    case 'RNP (LNAV/VNAV)':
      return 'RNP';
    case 'LOC':
      return 'LOC';
    case 'VOR':
      return 'VOR';
    case 'VISUAL':
      return 'VISUAL';
    default:
      return 'ILS';
  }
}

/**
 * Extracts key 5-letter waypoints from the active procedure AND route ends as fallback stems
 * (helpful for European SIDs/STARs named after exit/entry fixes when SimBrief omits a procedure ident).
 */
function extractKeyFixes(flight: FlightPlan, isDep: boolean): string[] {
  const proc = isDep ? flight.sid : flight.star;
  const fixes = new Set<string>();

  for (const f of proc?.fixes || []) {
    const id = normalizeToken(f.ident);
    if (id.length === 5 && /^[A-Z]{5}$/.test(id)) {
      fixes.add(id);
    }
  }

  // Fallback: inspect route tokens near departure (first 4) or arrival (last 4)
  const routeTokens = (flight.routeString || '')
    .toUpperCase()
    .split(/\s+/)
    .map((t: string) => t.replace(/\/.*$/, ''))
    .filter((t: string) => /^[A-Z]{5}$/.test(t));

  const slice = isDep ? routeTokens.slice(0, 3) : routeTokens.slice(-3);
  for (const t of slice) fixes.add(t);

  return Array.from(fixes);
}

/**
 * Single source of truth for OFP procedure metadata used by both native chart matching
 * and live in-app ChartFox quick-filtering.
 */
export function buildOfpChartFilterProfile(ctx: ChartMatchContext): OfpChartFilterProfile {
  const isDep = ctx.phase === 'departure';
  const icao = isDep ? ctx.flight.origin.icao : ctx.flight.destination.icao;
  const proc = isDep ? ctx.flight.sid : ctx.flight.star;
  const procTokens = extractProcedureTokens(proc?.ident || '');
  const transTokens = extractProcedureTokens(proc?.transition || '');
  const runway = parseRunwayDesignator(ctx.activeRunway || proc?.runway || '');
  const keyFixes = extractKeyFixes(ctx.flight, isDep);
  const approachKeyword = getApproachKeyword(ctx.approachType);

  const quickChips: OfpQuickFilterChip[] = [];

  if (isDep) {
    if (procTokens.stem) {
      quickChips.push({
        id: 'sid-proc',
        label: `SID ${procTokens.full}`,
        query: procTokens.stem,
        category: 'SID',
        kind: 'proc',
      });
    }
    if (runway.full) {
      quickChips.push({
        id: 'sid-rwy',
        label: `SID RWY ${runway.full}`,
        query: runway.full,
        category: 'SID',
        kind: 'rwy',
      });
    }
    quickChips.push({
      id: 'gnd-taxi',
      label: 'Taxi / GND',
      query: '',
      category: 'GND',
      kind: 'gnd',
    });
  } else {
    if (procTokens.stem) {
      quickChips.push({
        id: 'star-proc',
        label: `STAR ${procTokens.full}`,
        query: procTokens.stem,
        category: 'STAR',
        kind: 'proc',
      });
    }
    if (runway.full) {
      quickChips.push({
        id: 'app-rwy',
        label: `${approachKeyword} RWY ${runway.full}`,
        query: `${approachKeyword} ${runway.full}`,
        category: 'IAP',
        kind: 'app',
      });
    }
    if (runway.full) {
      quickChips.push({
        id: 'star-rwy',
        label: `STAR RWY ${runway.full}`,
        query: runway.full,
        category: 'STAR',
        kind: 'rwy',
      });
    }
    quickChips.push({
      id: 'gnd-taxi',
      label: 'Taxi-In / GND',
      query: '',
      category: 'GND',
      kind: 'gnd',
    });
  }

  return {
    icao,
    phase: ctx.phase,
    procFull: procTokens.full,
    procStem: procTokens.stem,
    procSpoken: procTokens.spoken,
    transitionStem: transTokens.stem,
    runway,
    keyFixes,
    approachKeyword,
    quickChips,
  };
}

function matchesProcedureName(
  combinedRaw: string,
  combinedCompact: string,
  profile: OfpChartFilterProfile
): { strength: 'exact' | 'stem' | 'transition' | 'fix' | 'none'; label: string } {
  if (profile.procFull && combinedCompact.includes(profile.procFull)) {
    return { strength: 'exact', label: profile.procFull };
  }
  if (profile.procSpoken && combinedRaw.includes(profile.procSpoken)) {
    return { strength: 'exact', label: profile.procFull };
  }
  if (profile.procStem && new RegExp(`\\b${profile.procStem}`, 'i').test(combinedRaw)) {
    return { strength: 'stem', label: profile.procStem };
  }
  if (profile.procStem && combinedCompact.includes(profile.procStem)) {
    return { strength: 'stem', label: profile.procStem };
  }
  if (profile.transitionStem && combinedRaw.includes(profile.transitionStem)) {
    return { strength: 'transition', label: profile.transitionStem };
  }
  for (const fix of profile.keyFixes) {
    if (new RegExp(`\\b${fix}\\b`, 'i').test(combinedRaw)) {
      return { strength: 'fix', label: fix };
    }
  }
  return { strength: 'none', label: '' };
}

/**
 * Scores and tags every airport chart against the active SimBrief OFP phase,
 * active runway, SID/STAR identifier, transition/IAF, and planned approach type.
 */
export function matchChartsToOfp(
  charts: AirportChartItem[],
  ctx: ChartMatchContext
): MatchedChartItem[] {
  const isDep = ctx.phase === 'departure';
  const profile = buildOfpChartFilterProfile(ctx);
  const rwy = profile.runway;

  const scored: MatchedChartItem[] = charts.map((chart) => {
    if (chart.source === 'local') {
      return {
        ...chart,
        ofpMatch: true,
        matchScore: 95,
        matchBadge: 'LOCAL',
        matchReason: 'Imported local chart (pinned to briefing)',
      };
    }

    const combinedRaw = `${chart.name} ${chart.code} ${chart.runwayHint || ''}`.toUpperCase();
    const combinedCompact = combinedRaw.replace(/[^A-Z0-9]/g, '');
    const effectiveCat = inferEffectiveCategory(chart, combinedRaw);
    const extractedRunways = extractRunwaysFromText(combinedRaw);
    const rwyMatch = evaluateRunwayMatch(extractedRunways, rwy);
    const procHit = matchesProcedureName(combinedRaw, combinedCompact, profile);

    let score = 0;
    let badge: MatchedChartItem['matchBadge'];
    const reasons: string[] = [];

    if (isDep) {
      // DEPARTURE PHASE: active SID -> RWY SID -> Primary Aerodrome/Taxi Diagram -> Dep Minima
      const isSidCandidate =
        effectiveCat === 'SID' ||
        (effectiveCat === 'GEN' && procHit.strength !== 'none');

      if (isSidCandidate) {
        if (procHit.strength === 'exact') {
          score += 140;
          badge = 'OFP SID';
          reasons.push(`Exact SID ${procHit.label}`);
        } else if (procHit.strength === 'stem') {
          score += 115;
          badge = 'OFP SID';
          reasons.push(`Matches SID ${procHit.label}`);
        } else if (procHit.strength === 'transition') {
          score += 85;
          badge = 'OFP SID';
          reasons.push(`Matches transition ${procHit.label}`);
        } else if (procHit.strength === 'fix') {
          score += 75;
          badge = 'OFP SID';
          reasons.push(`Contains SID fix ${procHit.label}`);
        }

        if (rwyMatch === 'exact') {
          score += 60;
          if (!badge) badge = 'RWY SID';
          reasons.push(`RWY ${rwy.full}`);
        } else if (rwyMatch === 'number') {
          score += 45;
          if (!badge) badge = 'RWY SID';
          reasons.push(`RWY ${rwy.num}`);
        } else if (rwyMatch === 'mismatch') {
          // Chart explicitly belongs to another runway -> keep out of OFP Match!
          score -= 100;
        }
      } else if (effectiveCat === 'GND') {
        const isPrimaryDiagram =
          /\b(AIRPORT DIAGRAM|AERODROME CHART|ADC|APD|PARKING|DOCKING|APRON|GROUND MOVEMENT|TAXI|FLUGHAFENKARTE|ROLLKARTE)\b/.test(
            combinedRaw
          );
        const isSecondaryNoise = /\b(OBSTACLE|TERRAIN|AOC|PRECISION|BIRD|NOISE)\b/.test(combinedRaw);
        if (isPrimaryDiagram && !isSecondaryNoise) {
          score += 62;
          badge = 'TAXI / GND';
          reasons.push('Departure taxi & stands');
        }
      } else if (
        effectiveCat === 'GEN' &&
        /\b(TAKEOFF|DEPARTURE)\b/.test(combinedRaw) &&
        /\b(MINIMA|MINIMUMS|HOT\s*SPOT)\b/.test(combinedRaw)
      ) {
        score += 45;
        reasons.push('Departure minima / hotspots');
      }
    } else {
      // ARRIVAL PHASE: active STAR / Transition -> Planned Approach (ILS/RNP + RWY) -> RWY Approaches -> Taxi-In Diagram
      const isStarCandidate =
        effectiveCat === 'STAR' ||
        (effectiveCat === 'GEN' &&
          (procHit.strength !== 'none' || /\b(TRANSITION\s+TO\s+FINAL|RNAV\s+TRANSITION)\b/.test(combinedRaw)));

      const isAppCandidate =
        effectiveCat === 'IAP' ||
        (effectiveCat === 'GEN' && /\b(ILS|LOC|RNP|RNAV|VOR|GLS|APPROACH)\b/.test(combinedRaw));

      if (isStarCandidate) {
        if (procHit.strength === 'exact') {
          score += 140;
          badge = 'OFP STAR';
          reasons.push(`Exact STAR ${procHit.label}`);
        } else if (procHit.strength === 'stem') {
          score += 115;
          badge = 'OFP STAR';
          reasons.push(`Matches STAR ${procHit.label}`);
        } else if (procHit.strength === 'transition') {
          score += 90;
          badge = 'OFP STAR';
          reasons.push(`Matches transition ${procHit.label}`);
        } else if (procHit.strength === 'fix') {
          score += 80;
          badge = 'OFP STAR';
          reasons.push(`Contains STAR fix ${procHit.label}`);
        }

        if (rwyMatch === 'exact') {
          score += 55;
          if (!badge) badge = 'RWY STAR';
          reasons.push(`RWY ${rwy.full}`);
        } else if (rwyMatch === 'number') {
          score += 45;
          if (!badge) badge = 'RWY STAR';
          reasons.push(`RWY ${rwy.num}`);
        } else if (rwyMatch === 'mismatch') {
          score -= 100;
        }
      } else if (isAppCandidate) {
        const appTier = scoreApproachType(combinedRaw, ctx.approachType);
        if (rwyMatch === 'exact') {
          if (appTier === 'exact') {
            score += 135;
            badge = 'OFP APP';
            reasons.push(`Planned ${ctx.approachType || 'ILS'} RWY ${rwy.full}`);
          } else if (appTier === 'compatible') {
            score += 105;
            badge = 'OFP APP';
            reasons.push(`${ctx.approachType || 'ILS'} (CAT II/III) RWY ${rwy.full}`);
          } else {
            score += 65;
            badge = 'RWY APP';
            reasons.push(`Approach RWY ${rwy.full}`);
          }
        } else if (rwyMatch === 'number') {
          if (appTier === 'exact') {
            score += 105;
            badge = 'OFP APP';
            reasons.push(`${ctx.approachType || 'ILS'} RWY ${rwy.num}`);
          } else if (appTier === 'compatible') {
            score += 85;
            badge = 'OFP APP';
            reasons.push(`ILS RWY ${rwy.num}`);
          } else {
            score += 50;
            badge = 'RWY APP';
            reasons.push(`Approach RWY ${rwy.num}`);
          }
        } else if (rwyMatch === 'mismatch') {
          score -= 100;
        }
      } else if (effectiveCat === 'GND') {
        const isPrimaryDiagram =
          /\b(AIRPORT DIAGRAM|AERODROME CHART|ADC|APD|PARKING|DOCKING|APRON|GROUND MOVEMENT|TAXI|FLUGHAFENKARTE|ROLLKARTE)\b/.test(
            combinedRaw
          );
        const isSecondaryNoise = /\b(OBSTACLE|TERRAIN|AOC|PRECISION|BIRD|NOISE)\b/.test(combinedRaw);
        if (isPrimaryDiagram && !isSecondaryNoise) {
          score += 58;
          badge = 'TAXI / GND';
          reasons.push('Arrival taxi & stands');
        }
      }
    }

    const finalScore = Math.max(0, score);
    const ofpMatch = finalScore >= 45;
    return {
      ...chart,
      category: effectiveCat,
      ofpMatch,
      matchScore: finalScore,
      matchBadge: ofpMatch ? badge : undefined,
      matchReason: ofpMatch && reasons.length > 0 ? reasons.join(' · ') : undefined,
    };
  });

  // Sort highest OFP relevance first, then alphabetically by chart name
  return scored.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.name.localeCompare(b.name);
  });
}
