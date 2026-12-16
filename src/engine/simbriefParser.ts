import type {
  AirportInfo,
  FlightPlan,
  ProcedureFix,
  ProcedureInfo,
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

function formatTransitionLevel(raw: string, transAltFt: number): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) {
    const fl = Math.round((transAltFt + 1000) / 100);
    return `FL${String(fl).padStart(2, '0')}`;
  }
  if (cleaned.startsWith('FL')) return cleaned;
  const num = parseInt(cleaned, 10);
  if (!Number.isNaN(num)) {
    if (num >= 1000) {
      return `FL${String(Math.round(num / 100)).padStart(2, '0')}`;
    }
    if (num > 0) {
      return `FL${String(num).padStart(2, '0')}`;
    }
  }
  return cleaned;
}

function parseAirport(raw: Record<string, unknown> | undefined): AirportInfo {
  const obj = raw || {};
  const rwyLen = Math.round(n(obj.rwy_length || obj.plan_rwy_length, 0));
  const transAltFt = Math.round(n(obj.trans_alt, 5000));
  return {
    icao: s(obj.icao_code, '----').toUpperCase(),
    iata: s(obj.iata_code, '---').toUpperCase(),
    name: s(obj.name, 'Unknown Aerodrome'),
    elevationFt: Math.round(n(obj.elevation, 0)),
    plannedRunway: s(obj.plan_rwy, ''),
    runwayLengthFt: rwyLen > 1000 ? rwyLen : 10500,
    posLat: n(obj.pos_lat, 0),
    posLon: n(obj.pos_long, 0),
    transitionAltFt: transAltFt,
    transitionLevel: formatTransitionLevel(s(obj.trans_level, ''), transAltFt),
    metarRaw: s(obj.metar, ''),
    tafRaw: s(obj.taf, ''),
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
    fixes: procFixes.slice(0, 14),
    summary,
  };
}

export function parseSimbriefOfp(raw: Record<string, unknown>, simbriefUser = ''): FlightPlan {
  const params = (raw.params as Record<string, unknown>) || {};
  const general = (raw.general as Record<string, unknown>) || {};
  const aircraft = (raw.aircraft as Record<string, unknown>) || {};
  const atc = (raw.atc as Record<string, unknown>) || {};
  const weights = (raw.weights as Record<string, unknown>) || {};
  const fuel = (raw.fuel as Record<string, unknown>) || {};
  const times = (raw.times as Record<string, unknown>) || {};
  const originRaw = (raw.origin as Record<string, unknown>) || {};
  const destRaw = (raw.destination as Record<string, unknown>) || {};
  const altnRaw = Array.isArray(raw.alternate)
    ? (raw.alternate[0] as Record<string, unknown>)
    : (raw.alternate as Record<string, unknown>) || undefined;

  const unitRaw = s(params.units, 'kgs').toLowerCase();
  const unit: WeightUnit = unitRaw.startsWith('lb') ? 'lbs' : 'kgs';

  const origin = parseAirport(originRaw);
  const destination = parseAirport(destRaw);
  const alternate = altnRaw && s(altnRaw.icao_code) ? parseAirport(altnRaw) : null;

  const navlogObj = (raw.navlog as Record<string, unknown>) || {};
  const rawFixes = Array.isArray(navlogObj.fix)
    ? (navlogObj.fix as Record<string, unknown>[])
    : [];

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

  const remarks: string[] = [];
  const rmkStr = s(atc.section18) || s(general.dx_rmk);
  if (rmkStr) remarks.push(rmkStr);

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
    remarks,
    generatedAt: new Date().toISOString(),
  };
}
