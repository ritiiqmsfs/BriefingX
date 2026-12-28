import type {
  AirportChartItem,
  ApproachTypeId,
  FlightPlan,
  MatchedChartItem,
} from '../types/aviation';

export interface ChartMatchContext {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  approachType?: ApproachTypeId;
}

function normalizeToken(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

/**
 * Extracts the core procedure name stem from a SimBrief SID/STAR ident.
 * Examples:
 * - VASTO1S -> { full: 'VASTO1S', stem: 'VASTO' }
 * - MARUN6G -> { full: 'MARUN6G', stem: 'MARUN' }
 * - SKORR5  -> { full: 'SKORR5',  stem: 'SKORR' }
 * - RIBSO3P -> { full: 'RIBSO3P', stem: 'RIBSO' }
 */
export function extractProcedureTokens(ident: string): { full: string; stem: string } {
  const clean = normalizeToken(ident);
  if (!clean || clean === 'NONE' || clean === 'DCT' || clean === 'VECTORS' || clean === 'DIRECT') {
    return { full: '', stem: '' };
  }
  const stem = clean.replace(/\d+[A-Z]?$/, '');
  return {
    full: clean,
    stem: stem.length >= 3 ? stem : clean,
  };
}

function parseRunwayDesignator(rwy: string): {
  full: string;
  num: string;
  side: string;
  unpadded: string;
} {
  const clean = normalizeToken(rwy).replace(/^RWY?/, '');
  const m = clean.match(/^(\d{1,2})([LCR])?$/);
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

function textMatchesRunway(
  haystackUpper: string,
  rwy: ReturnType<typeof parseRunwayDesignator>
): 'exact' | 'number' | 'none' {
  if (!rwy.num) return 'none';
  const sidePart = rwy.side ? rwy.side : '[LCR]?';
  const exactRe = new RegExp(
    `(?:\\bRWY?\\s*|\\bRUNWAY\\s*|[/\\s,-])0?${rwy.unpadded}${sidePart}(?![0-9A-Z])`,
    'i'
  );
  if (rwy.side && exactRe.test(haystackUpper)) {
    return 'exact';
  }
  // Check exact full designator e.g. "23L" or "01"
  const strictRe = new RegExp(`(?<![0-9])0?${rwy.unpadded}${rwy.side}(?![0-9A-Z])`, 'i');
  if (rwy.side && strictRe.test(haystackUpper)) {
    return 'exact';
  }
  // Runway without L/C/R or parallel grouped charts like "RWY 07L/R" or "RWY 25"
  const groupRe = new RegExp(
    `(?:\\bRWY?\\s*|\\bRUNWAY\\s*|[/\\s,-])0?${rwy.unpadded}(?:\\s*[/&-]?\\s*[LCR])?(?![0-9])`,
    'i'
  );
  if (groupRe.test(haystackUpper)) {
    // Make sure it didn't explicitly match ONLY the opposite side (e.g. 25R when we want 25L)
    if (rwy.side) {
      const oppSides = ['L', 'C', 'R'].filter((s) => s !== rwy.side);
      const hasOurSide = new RegExp(`0?${rwy.unpadded}[^\\n]{0,6}${rwy.side}`, 'i').test(haystackUpper);
      const hasOnlyOpp = oppSides.some((opp) =>
        new RegExp(`(?<![0-9])0?${rwy.unpadded}${opp}(?![0-9A-Z])`, 'i').test(haystackUpper)
      );
      if (hasOnlyOpp && !hasOurSide) return 'none';
    }
    return rwy.side ? 'number' : 'exact';
  }
  return 'none';
}

function approachTypeMatches(haystackUpper: string, approachType?: ApproachTypeId): boolean {
  if (!approachType) return /\bILS\b/.test(haystackUpper);
  switch (approachType) {
    case 'ILS CAT I':
      return /\bILS\b/.test(haystackUpper) && !/\bCAT\s*II\/III\b/.test(haystackUpper);
    case 'ILS CAT II':
    case 'ILS CAT III':
      return /\bILS\b/.test(haystackUpper);
    case 'RNP (LNAV/VNAV)':
      return /\b(RNP|RNAV|GPS|GNSS)\b/.test(haystackUpper);
    case 'LOC':
      return /\b(LOC|ILS\s+OR\s+LOC)\b/.test(haystackUpper);
    case 'VOR':
      return /\bVOR\b/.test(haystackUpper);
    case 'VISUAL':
      return /\bVISUAL\b/.test(haystackUpper);
  }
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
  const proc = isDep ? ctx.flight.sid : ctx.flight.star;
  const procTokens = extractProcedureTokens(proc?.ident || '');
  const rwy = parseRunwayDesignator(ctx.activeRunway || proc?.runway || '');
  const transStem = extractProcedureTokens(proc?.transition || '').stem;

  // Collect key fixes from SID/STAR for secondary match (e.g. European SIDs named after exit fix)
  const keyFixStems = (proc?.fixes || [])
    .map((f) => normalizeToken(f.ident))
    .filter((id) => id.length === 5 && /^[A-Z]{5}$/.test(id));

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
    const rwyMatch = textMatchesRunway(combinedRaw, rwy);

    let score = 0;
    let badge: MatchedChartItem['matchBadge'];
    const reasons: string[] = [];

    if (isDep) {
      // DEPARTURE PHASE: prioritize active SID -> RWY SID -> Taxi/Airport Diagram -> Dep Minimums
      if (chart.category === 'SID') {
        if (procTokens.full && combinedCompact.includes(procTokens.full)) {
          score += 130;
          badge = 'OFP SID';
          reasons.push(`Exact SID ${procTokens.full}`);
        } else if (procTokens.stem && combinedRaw.includes(procTokens.stem)) {
          score += 105;
          badge = 'OFP SID';
          reasons.push(`Matches SID ${procTokens.stem}`);
        } else if (transStem && combinedRaw.includes(transStem)) {
          score += 80;
          badge = 'OFP SID';
          reasons.push(`Matches transition ${transStem}`);
        } else if (keyFixStems.some((fix) => combinedRaw.includes(fix))) {
          const hit = keyFixStems.find((fix) => combinedRaw.includes(fix));
          score += 75;
          badge = 'OFP SID';
          reasons.push(`Contains SID fix ${hit}`);
        }

        if (rwyMatch === 'exact') {
          score += 55;
          if (!badge) badge = 'RWY SID';
          reasons.push(`RWY ${rwy.full}`);
        } else if (rwyMatch === 'number') {
          score += 35;
          if (!badge) badge = 'RWY SID';
          reasons.push(`RWY ${rwy.num}`);
        }
      } else if (chart.category === 'GND') {
        const isPrimaryDiagram =
          /\b(AIRPORT DIAGRAM|AERODROME CHART|ADC|APD|PARKING|DOCKING|APRON|GROUND MOVEMENT|TAXI)\b/.test(
            combinedRaw
          );
        score += isPrimaryDiagram ? 65 : 46;
        badge = 'TAXI / GND';
        reasons.push('Departure taxi & stands');
      } else if (chart.category === 'GEN' && /\b(TAKEOFF|DEPARTURE|MINIMA|MINIMUMS|HOT\s*SPOT|NOISE)\b/.test(combinedRaw)) {
        score += 30;
        reasons.push('Departure minima / hotspots');
      }
    } else {
      // ARRIVAL PHASE: prioritize active STAR -> active Approach (ILS/RNP + RWY) -> RWY Approaches -> Taxi-In Diagram
      if (chart.category === 'STAR') {
        if (procTokens.full && combinedCompact.includes(procTokens.full)) {
          score += 130;
          badge = 'OFP STAR';
          reasons.push(`Exact STAR ${procTokens.full}`);
        } else if (procTokens.stem && combinedRaw.includes(procTokens.stem)) {
          score += 105;
          badge = 'OFP STAR';
          reasons.push(`Matches STAR ${procTokens.stem}`);
        } else if (transStem && combinedRaw.includes(transStem)) {
          score += 80;
          badge = 'OFP STAR';
          reasons.push(`Matches transition ${transStem}`);
        } else if (keyFixStems.some((fix) => combinedRaw.includes(fix))) {
          const hit = keyFixStems.find((fix) => combinedRaw.includes(fix));
          score += 70;
          badge = 'OFP STAR';
          reasons.push(`Contains STAR fix ${hit}`);
        }

        if (rwyMatch === 'exact') {
          score += 45;
          if (!badge) badge = 'RWY STAR';
          reasons.push(`RWY ${rwy.full}`);
        } else if (rwyMatch === 'number') {
          score += 30;
          if (!badge) badge = 'RWY STAR';
          reasons.push(`RWY ${rwy.num}`);
        }
      } else if (chart.category === 'IAP') {
        const appMatches = approachTypeMatches(combinedRaw, ctx.approachType);
        if (rwyMatch === 'exact' && appMatches) {
          score += 125;
          badge = 'OFP APP';
          reasons.push(`Planned ${ctx.approachType || 'ILS'} RWY ${rwy.full}`);
        } else if (rwyMatch === 'number' && appMatches) {
          score += 95;
          badge = 'OFP APP';
          reasons.push(`${ctx.approachType || 'ILS'} RWY ${rwy.num}`);
        } else if (rwyMatch === 'exact') {
          score += 65;
          badge = 'RWY APP';
          reasons.push(`Approach RWY ${rwy.full}`);
        } else if (rwyMatch === 'number') {
          score += 45;
          badge = 'RWY APP';
          reasons.push(`Approach RWY ${rwy.num}`);
        }
      } else if (chart.category === 'GND') {
        const isPrimaryDiagram =
          /\b(AIRPORT DIAGRAM|AERODROME CHART|ADC|APD|PARKING|DOCKING|GROUND MOVEMENT|TAXI)\b/.test(
            combinedRaw
          );
        score += isPrimaryDiagram ? 60 : 40;
        badge = 'TAXI / GND';
        reasons.push('Arrival taxi & stands');
      }
    }

    const ofpMatch = score >= 45;
    return {
      ...chart,
      ofpMatch,
      matchScore: score,
      matchBadge: ofpMatch ? badge : undefined,
      matchReason: reasons.length > 0 ? reasons.join(' · ') : undefined,
    };
  });

  // Sort highest OFP relevance first, then alphabetically by chart name
  return scored.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.name.localeCompare(b.name);
  });
}
