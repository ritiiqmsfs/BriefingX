import type {
  AirportInfo,
  EnrouteWeatherSummary,
  FlightPlan,
  LandingPerformanceTlr,
  NotamItem,
  ProcedureFix,
  ProcedureInfo,
  TakeoffPerformanceTlr,
  WeightUnit,
} from '../types/aviation';

function s(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  return fallback;
}

function n(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val === 'string') {
    const parsed = parseFloat(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

function nullableNum(val: unknown): number | null {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = parseFloat(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function asArray(val: unknown): Record<string, unknown>[] {
  if (Array.isArray(val)) {
    return val.filter((x) => x && typeof x === 'object') as Record<string, unknown>[];
  }
  if (val && typeof val === 'object') {
    return [val as Record<string, unknown>];
  }
  return [];
}

function formatTransitionLevel(raw: string, transAltFt: number): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) {
    const fl = Math.round((transAltFt + 1000) / 100);
    return `FL${String(fl).padStart(3, '0')}`;
  }
  if (cleaned.startsWith('FL')) {
    const digits = cleaned.slice(2).trim();
    return /^\d{2,3}$/.test(digits) ? `FL${digits.padStart(3, '0')}` : cleaned;
  }
  const num = parseInt(cleaned, 10);
  if (!Number.isNaN(num)) {
    if (num >= 1000) {
      return `FL${String(Math.round(num / 100)).padStart(3, '0')}`;
    }
    if (num > 0) {
      return `FL${String(num).padStart(3, '0')}`;
    }
  }
  return cleaned;
}

function classifyNotam(rawText: string, icao: string, fallbackId: string): NotamItem | null {
  const clean = rawText.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length < 10) return null;
  const upper = clean.toUpperCase();

  let category: NotamItem['category'] = 'GENERAL';
  let severity: NotamItem['severity'] = 'info';

  if (/\b(RWY|RUNWAY)\b/.test(upper)) {
    category = 'RUNWAY';
    if (
      /\b(CLSD|CLOSED|U\/S|OTS|OUT OF SERVICE|UNSERVICEABLE|INOP|NOT AVBL|SHORTENED|DISPLACED|WIP|CONTAM)\b/.test(
        upper
      )
    ) {
      severity = 'high';
    } else {
      severity = 'moderate';
    }
  } else if (/\b(ILS|LOC|GS|GP|GLIDESLOPE|PAPI|ALS|VOR|DME|RVR|RNAV|RNP)\b/.test(upper)) {
    category = 'NAVAID';
    if (/\b(U\/S|OTS|OUT OF SERVICE|UNSERVICEABLE|CLSD|INOP|NOT AVBL)\b/.test(upper)) {
      severity = 'high';
    } else {
      severity = 'moderate';
    }
  } else if (/\b(TWY|TAXIWAY|APRON|STAND|GATE|PUSHBACK)\b/.test(upper)) {
    category = 'TAXIWAY';
    if (/\b(CLSD|CLOSED|WIP|RESTRICTED|NOT AVBL)\b/.test(upper)) {
      severity = 'moderate';
    }
  } else if (/\b(LVP|LOW VIS|BIRD|CRANE|OBST|NOISE|CURFEW|SID|STAR|MSA|HOLD)\b/.test(upper)) {
    category = 'AIRSPACE';
    severity = 'moderate';
  }

  // Extract concise 1-line headline (prefer E) text block from ICAO NOTAM format if present)
  const eSection = clean.match(/\bE\)\s*(.+?)(?:\s+[FG]\)|$)/i);
  const coreText = (eSection ? eSection[1] : clean).trim();
  const headline = coreText.length > 130 ? `${coreText.slice(0, 127)}...` : coreText;

  return {
    id: fallbackId,
    icao,
    category,
    severity,
    headline,
    raw: clean,
  };
}

function parseAirportNotams(obj: Record<string, unknown>, icao: string): NotamItem[] {
  const rawList = asArray(obj.notam);
  const items: NotamItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const entry = rawList[i];
    const notamId = s(entry.notam_id || entry.id, `${icao}-N${i + 1}`);
    const text = s(entry.notam_text || entry.text || entry.notam_raw || entry.raw);
    const parsed = classifyNotam(text, icao, notamId);
    if (!parsed) continue;
    const dedupKey = parsed.headline.slice(0, 64).toUpperCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    items.push(parsed);
  }

  const sevRank: Record<NotamItem['severity'], number> = { high: 0, moderate: 1, info: 2 };
  items.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
  return items.slice(0, 24);
}

function normalizeSurface(raw: string): 'DRY' | 'WET' | 'CONTAMINATED' {
  const up = raw.trim().toUpperCase();
  if (/CONTAM|SNOW|SLUSH|ICE|COMPACT/.test(up)) return 'CONTAMINATED';
  if (/WET|DAMP|WATER/.test(up)) return 'WET';
  return 'DRY';
}

function toFeet(val: number, distanceUnits: string): number {
  if (!val || val <= 0) return 0;
  const u = distanceUnits.trim().toLowerCase();
  if (u === 'm' || u === 'meters' || u === 'metres') {
    return Math.round(val * 3.28084);
  }
  return Math.round(val);
}

function parseTlrTakeoff(
  rawTlr: Record<string, unknown>,
  plannedRunway: string
): TakeoffPerformanceTlr | null {
  const takeoff = asObj(rawTlr.takeoff);
  const conditions = asObj(takeoff.conditions);
  const runways = asArray(takeoff.runway);
  if (runways.length === 0) return null;

  const cleanPlan = plannedRunway.trim().toUpperCase();
  const chosen =
    runways.find((r) => s(r.identifier).toUpperCase() === cleanPlan) ||
    runways.find((r) => s(r.identifier).toUpperCase() === s(conditions.planned_runway).toUpperCase()) ||
    runways[0];

  if (!chosen) return null;

  const distUnits = s(conditions.distance_units || chosen.distance_units, 'ft');
  const lengthRaw = n(chosen.length || chosen.tora || chosen.asda, 0);
  const lengthFt = toFeet(lengthRaw, distUnits);

  const v1 = nullableNum(chosen.speeds_v1 ?? chosen.v1);
  const vr = nullableNum(chosen.speeds_vr ?? chosen.vr);
  const v2 = nullableNum(chosen.speeds_v2 ?? chosen.v2);
  const flexTempC = nullableNum(chosen.flex_temperature ?? chosen.assumed_temp);
  const marginRaw = nullableNum(chosen.distance_margin);
  const distanceMarginFt = marginRaw !== null ? toFeet(Math.abs(marginRaw), distUnits) * (marginRaw < 0 ? -1 : 1) : null;

  if (!lengthFt && v1 === null && vr === null && v2 === null) return null;

  return {
    runway: s(chosen.identifier, plannedRunway).toUpperCase(),
    lengthFt,
    surfaceCondition: normalizeSurface(s(conditions.surface_condition || chosen.surface_condition, 'dry')),
    flaps: s(chosen.flap_setting || chosen.flaps),
    thrustSetting: s(chosen.thrust_setting || (flexTempC !== null ? 'FLEX' : '')),
    flexTempC: flexTempC !== null ? Math.round(flexTempC) : null,
    v1: v1 !== null ? Math.round(v1) : null,
    vr: vr !== null ? Math.round(vr) : null,
    v2: v2 !== null ? Math.round(v2) : null,
    distanceMarginFt,
    limitCode: s(chosen.limit_code),
  };
}

function parseTlrLanding(
  rawTlr: Record<string, unknown>,
  plannedRunway: string
): LandingPerformanceTlr | null {
  const landing = asObj(rawTlr.landing);
  const conditions = asObj(landing.conditions);
  const runways = asArray(landing.runway);
  const distanceDry = asObj(landing.distance_dry);
  const distanceWet = asObj(landing.distance_wet);
  if (
    runways.length === 0 &&
    Object.keys(distanceDry).length === 0 &&
    Object.keys(distanceWet).length === 0
  ) {
    return null;
  }

  const cleanPlan = plannedRunway.trim().toUpperCase();
  const chosen =
    runways.find((r) => s(r.identifier).toUpperCase() === cleanPlan) ||
    runways.find((r) => s(r.identifier).toUpperCase() === s(conditions.planned_runway).toUpperCase()) ||
    runways[0] ||
    {};

  const surfaceCondition = normalizeSurface(
    s(conditions.surface_condition || chosen.surface_condition, 'dry')
  );
  const activeDistBlock =
    surfaceCondition === 'DRY'
      ? Object.keys(distanceDry).length > 0
        ? distanceDry
        : chosen
      : Object.keys(distanceWet).length > 0
      ? distanceWet
      : chosen;

  const distUnits = s(
    conditions.distance_units || activeDistBlock.distance_units || chosen.distance_units,
    'ft'
  );
  const lengthRaw = n(activeDistBlock.length || chosen.length || chosen.lda, 0);
  const lengthFt = toFeet(lengthRaw, distUnits);

  const actualRaw = nullableNum(activeDistBlock.actual_distance ?? chosen.actual_distance);
  const factoredRaw = nullableNum(activeDistBlock.factored_distance ?? chosen.factored_distance);
  const marginRaw = nullableNum(activeDistBlock.distance_margin ?? chosen.distance_margin);

  const actualDistFt = actualRaw !== null ? toFeet(actualRaw, distUnits) : null;
  const factoredDistFt = factoredRaw !== null ? toFeet(factoredRaw, distUnits) : null;
  const distanceMarginFt =
    marginRaw !== null
      ? toFeet(Math.abs(marginRaw), distUnits) * (marginRaw < 0 ? -1 : 1)
      : lengthFt > 0 && factoredDistFt !== null
      ? lengthFt - factoredDistFt
      : null;

  const vref = nullableNum(activeDistBlock.speeds_vref ?? chosen.speeds_vref ?? chosen.vref);

  if (!lengthFt && vref === null && actualDistFt === null && factoredDistFt === null) {
    return null;
  }

  return {
    runway: s(chosen.identifier, plannedRunway).toUpperCase(),
    lengthFt,
    surfaceCondition,
    flaps: s(activeDistBlock.flap_setting || chosen.flap_setting || conditions.flap_setting),
    brakeSetting: s(activeDistBlock.brake_setting || chosen.brake_setting || conditions.brake_setting),
    vref: vref !== null ? Math.round(vref) : null,
    actualDistFt,
    factoredDistFt,
    distanceMarginFt,
  };
}

function parseAirport(
  raw: Record<string, unknown> | undefined,
  tlrLengthFt = 0
): AirportInfo {
  const obj = raw || {};
  const icao = s(obj.icao_code, '----').toUpperCase();
  const rawRwyLen = Math.round(n(obj.rwy_length || obj.plan_rwy_length, 0));
  const hasRealLen = tlrLengthFt > 1000 || rawRwyLen > 1000;
  const runwayLengthFt = tlrLengthFt > 1000 ? tlrLengthFt : rawRwyLen > 1000 ? rawRwyLen : 10500;
  const transAltFt = Math.round(n(obj.trans_alt, 5000));

  return {
    icao,
    iata: s(obj.iata_code, '---').toUpperCase(),
    name: s(obj.name, 'Unknown Aerodrome'),
    elevationFt: Math.round(n(obj.elevation, 0)),
    plannedRunway: s(obj.plan_rwy, ''),
    runwayLengthFt,
    runwayLengthIsTlr: tlrLengthFt > 1000 || (hasRealLen && rawRwyLen > 1000),
    posLat: n(obj.pos_lat, 0),
    posLon: n(obj.pos_long, 0),
    transitionAltFt: transAltFt,
    transitionLevel: formatTransitionLevel(s(obj.trans_level, ''), transAltFt),
    metarRaw: s(obj.metar, ''),
    tafRaw: s(obj.taf, ''),
    notams: parseAirportNotams(obj, icao),
  };
}

function deriveAltRestriction(fix: ProcedureFix, _isSid: boolean, transAltFt: number): string {
  if (fix.altRestriction) return fix.altRestriction;
  if (!fix.altitudeFt) return '';
  const rounded = Math.round(fix.altitudeFt / 100) * 100;
  if (rounded >= transAltFt + 1000) {
    return `FL${String(Math.round(rounded / 100)).padStart(3, '0')}`;
  }
  return `${rounded.toLocaleString()} ft`;
}

function deriveSpeedRestriction(fix: ProcedureFix, _isSid: boolean): string {
  if (fix.speedRestriction) return fix.speedRestriction;
  if (!fix.speedKt) return '';
  if (fix.altitudeFt > 0 && fix.altitudeFt <= 10200 && fix.speedKt <= 255) {
    return `MAX ${Math.min(250, Math.round(fix.speedKt / 5) * 5)}KT`;
  }
  return `${fix.speedKt}KT`;
}

function extractProcedure(
  fixes: ProcedureFix[],
  phase: 'sid' | 'star',
  explicitIdent: string,
  runway: string,
  airportElevFt: number,
  transAltFt: number
): ProcedureInfo {
  const isSid = phase === 'sid';
  const procFixes = fixes
    .filter((f) => {
      if (!f.isSidStar) return false;
      if (isSid) return f.stage === 'CLB' || f.stage === 'DEP';
      return f.stage === 'DSC' || f.stage === 'ARR';
    })
    .map((f) => ({
      ...f,
      altRestriction: deriveAltRestriction(f, isSid, transAltFt),
      speedRestriction: deriveSpeedRestriction(f, isSid),
    }));

  let ident = explicitIdent;
  if (!ident && procFixes.length > 0) {
    const candidate = isSid ? procFixes[0].viaAirway : procFixes[procFixes.length - 1].viaAirway;
    if (candidate && candidate !== 'DCT') ident = candidate;
  }
  if (!ident) ident = isSid ? 'VECTORS / RADAR' : 'VECTORS / ARRIVAL';

  const transition =
    procFixes.length > 0
      ? isSid
        ? procFixes[procFixes.length - 1].ident
        : procFixes[0].ident
      : 'DCT';

  const moraValues = procFixes.map((f) => f.moraFt).filter((v) => v > 0);
  const msaFt =
    moraValues.length > 0
      ? Math.max(...moraValues)
      : Math.ceil((airportElevFt + 2500) / 500) * 500;

  const initialClimbOrDescFt = isSid
    ? Math.max(
        3000,
        Math.round(
          (procFixes.find((f) => f.altitudeFt >= 3000)?.altitudeFt ||
            Math.max(5000, airportElevFt + 4000)) / 100
        ) * 100
      )
    : Math.max(
        2000,
        Math.round((procFixes[procFixes.length - 1]?.altitudeFt || airportElevFt + 3000) / 100) * 100
      );

  const summary = isSid
    ? `Depart RWY ${runway || 'TBD'} via ${ident} (${procFixes.length} published fixes, exit ${transition}). Verify ATC initial climb clearance & speed constraints.`
    : `Arrive RWY ${runway || 'TBD'} via ${ident} (${procFixes.length} published fixes, entry ${transition}). Cross-check descent constraints & approach transition.`;

  return {
    ident,
    runway,
    transition,
    initialClimbOrDescFt,
    msaFt,
    fixes: procFixes.slice(0, 40),
    summary,
  };
}

export function parseSimbriefOfp(raw: Record<string, unknown>, simbriefUser = ''): FlightPlan {
  const params = asObj(raw.params);
  const general = asObj(raw.general);
  const aircraft = asObj(raw.aircraft);
  const atc = asObj(raw.atc);
  const weights = asObj(raw.weights);
  const fuel = asObj(raw.fuel);
  const times = asObj(raw.times);
  const originRaw = asObj(raw.origin);
  const destRaw = asObj(raw.destination);
  const tlrRaw = asObj(raw.tlr);
  const altnRaw = Array.isArray(raw.alternate)
    ? asObj(raw.alternate[0])
    : asObj(raw.alternate);

  const unitRaw = s(params.units, 'kgs').toLowerCase();
  const unit: WeightUnit = unitRaw.startsWith('lb') ? 'lbs' : 'kgs';

  const tlrTakeoff = parseTlrTakeoff(tlrRaw, s(originRaw.plan_rwy));
  const tlrLanding = parseTlrLanding(tlrRaw, s(destRaw.plan_rwy));

  const origin = parseAirport(originRaw, tlrTakeoff?.lengthFt || 0);
  const destination = parseAirport(destRaw, tlrLanding?.lengthFt || 0);
  const alternate = s(altnRaw.icao_code) ? parseAirport(altnRaw) : null;

  const navlogObj = asObj(raw.navlog);
  const rawFixes = asArray(navlogObj.fix);

  const fixes: ProcedureFix[] = rawFixes.map((f) => ({
    ident: s(f.ident, '---'),
    name: s(f.name, ''),
    stage: s(f.stage, ''),
    viaAirway: s(f.via_airway, 'DCT'),
    altitudeFt: Math.round(n(f.altitude_feet, 0)),
    speedKt: Math.round(n(f.ind_airspeed || f.true_airspeed, 0)),
    distanceNm: Math.round(n(f.distance, 0)),
    trackTrue: Math.round(n(f.track_true, 0)),
    moraFt: Math.round(n(f.mora, 0)),
    posLat: n(f.pos_lat, 0),
    posLon: n(f.pos_long, 0),
    isSidStar: s(f.is_sid_star) === '1' || s(f.is_sid_star).toLowerCase() === 'true',
  }));

  const sidIdent = s(general.sid_ident) || s(atc.sid_ident);
  const starIdent = s(general.star_ident) || s(atc.star_ident);

  const sid = extractProcedure(
    fixes,
    'sid',
    sidIdent,
    origin.plannedRunway,
    origin.elevationFt,
    origin.transitionAltFt
  );
  const star = extractProcedure(
    fixes,
    'star',
    starIdent,
    destination.plannedRunway,
    destination.elevationFt,
    destination.transitionAltFt
  );

  const initAlt = Math.round(n(general.initial_altitude, 34000));
  const cruiseFl = initAlt >= 18000 ? `FL${Math.round(initAlt / 100)}` : `${initAlt} ft`;

  const airlineIcao = s(general.icao_airline);
  const flightNumber = s(general.flight_number);
  const callsign = s(atc.callsign) || `${airlineIcao}${flightNumber}` || 'N/A';

  const estTimeEnrouteMin = Math.round(n(times.est_time_enroute, 0) / 60);
  const blockTimeMin = Math.round(n(times.est_block, 0) / 60);

  // Enroute Weather & Step Climbs summary (for Filed Route strip)
  const avgWindCompRaw = nullableNum(general.avg_wind_comp);
  const avgWindDir = nullableNum(general.avg_wind_dir);
  const avgWindSpdKt = nullableNum(general.avg_wind_spd);
  const avgTempDevC = nullableNum(general.avg_temp_dev);
  const tropopauseFt = nullableNum(general.avg_tropopause);
  const stepClimbsRaw = s(general.stepclimb_string);
  const stepClimbs =
    stepClimbsRaw && stepClimbsRaw.toUpperCase() !== 'NONE' && stepClimbsRaw !== '0'
      ? stepClimbsRaw
      : '';

  const enrouteWeather: EnrouteWeatherSummary | null =
    avgWindCompRaw !== null || avgTempDevC !== null || tropopauseFt !== null || stepClimbs
      ? {
          avgWindCompKt: avgWindCompRaw !== null ? Math.round(avgWindCompRaw) : 0,
          avgWindDir: avgWindDir !== null ? Math.round(avgWindDir) : null,
          avgWindSpdKt: avgWindSpdKt !== null ? Math.round(avgWindSpdKt) : null,
          avgTempDevC: avgTempDevC !== null ? Math.round(avgTempDevC) : null,
          tropopauseFt: tropopauseFt !== null ? Math.round(tropopauseFt) : null,
          stepClimbs,
        }
      : null;

  const remarks: string[] = [];
  const dxRmk = s(general.dx_rmk);
  const sec18 = s(atc.section18);
  if (dxRmk) remarks.push(dxRmk);
  if (sec18 && sec18 !== dxRmk) remarks.push(sec18);

  const timeGenSec = nullableNum(params.time_generated);
  const generatedAt =
    timeGenSec && timeGenSec > 1_000_000_000
      ? new Date(timeGenSec * 1000).toISOString()
      : new Date().toISOString();

  return {
    id: s(params.request_id) || `ofp-${Date.now()}`,
    simbriefUser,
    callsign,
    airlineIcao,
    flightNumber,
    aircraftIcao: s(aircraft.icaocode, 'A20N').toUpperCase(),
    aircraftName: s(aircraft.name, 'Commercial Airliner'),
    registration: s(aircraft.reg, 'N/A'),
    airac: s(params.airac, '2612'),
    cruiseFl,
    cruiseAltFt: initAlt,
    costIndex: s(general.costindex, '25'),
    routeDistanceNm: Math.round(n(general.route_distance, 0)),
    estTimeEnrouteMin,
    blockTimeMin,
    routeString: s(general.route, ''),
    origin,
    destination,
    alternate,
    sid,
    star,
    weights: {
      unit,
      paxCount: Math.round(n(weights.pax_count, 0)),
      paxWeightEach: Math.round(n(weights.pax_weight, unit === 'kgs' ? 84 : 185)),
      bagCount: Math.round(n(weights.bag_count, 0)),
      bagWeightTotal: Math.round(
        n(weights.bag_count, 0) * n(weights.bag_weight, unit === 'kgs' ? 20 : 44)
      ),
      cargoWeight: Math.round(n(weights.cargo, 0)),
      payloadTotal: Math.round(n(weights.payload, 0)),
      oew: Math.round(n(weights.oew, 0)),
      estZfw: Math.round(n(weights.est_zfw, 0)),
      maxZfw: Math.round(n(weights.max_zfw, 0)),
      estTow: Math.round(n(weights.est_tow, 0)),
      maxTow: Math.round(n(weights.max_tow, 0)),
      estLdw: Math.round(n(weights.est_ldw, 0)),
      maxLdw: Math.round(n(weights.max_ldw, 0)),
    },
    fuel: {
      unit,
      blockFuel: Math.round(n(fuel.plan_ramp, 0)),
      taxiFuel: Math.round(n(fuel.taxi, 0)),
      tripFuel: Math.round(n(fuel.enroute_burn, 0)),
      contingencyFuel: Math.round(n(fuel.contingency, 0)),
      alternateFuel: Math.round(n(fuel.alternate_burn, 0)),
      finalReserveFuel: Math.round(n(fuel.reserve, 0)),
      extraFuel: Math.round(n(fuel.extra, 0)),
      minTakeoffFuel: Math.round(n(fuel.min_takeoff, 0)),
      estLandingFuel: Math.round(n(fuel.plan_landing, 0)),
      avgFuelFlow: Math.round(n(fuel.avg_fuel_flow, 0)),
    },
    tlrTakeoff,
    tlrLanding,
    enrouteWeather,
    remarks,
    generatedAt,
  };
}
