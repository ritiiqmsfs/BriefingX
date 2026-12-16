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

function parseAirport(raw: Record<string, unknown> | undefined): AirportInfo {
  const obj = raw || {};
  const rwyLen = Math.round(n(obj.rwy_length || obj.plan_rwy_length, 0));
  return {
    icao: s(obj.icao_code, '----').toUpperCase(),
    iata: s(obj.iata_code, '---').toUpperCase(),
    name: s(obj.name, 'Unknown Aerodrome'),
    elevationFt: Math.round(n(obj.elevation, 0)),
    plannedRunway: s(obj.plan_rwy, ''),
    runwayLengthFt: rwyLen > 1000 ? rwyLen : 10500,
    posLat: n(obj.pos_lat, 0),
    posLon: n(obj.pos_long, 0),
    transitionAltFt: Math.round(n(obj.trans_alt, 5000)),
    transitionLevel: s(obj.trans_level, 'FL60'),
    metarRaw: s(obj.metar, ''),
    tafRaw: s(obj.taf, ''),
  };
}

function deriveAltRestriction(fix: ProcedureFix, isSid: boolean, transAltFt: number): string {
  if (fix.altRestriction) return fix.altRestriction;
  if (!fix.altitudeFt) return '';
  const rounded = Math.round(fix.altitudeFt / 100) * 100;
  if (rounded >= transAltFt + 1000) {
    return `FL${Math.round(rounded / 100)}`;
  }
  return isSid ? `${rounded.toLocaleString()}A` : `${rounded.toLocaleString()}B`;
}

function deriveSpeedRestriction(fix: ProcedureFix, isSid: boolean): string {
  if (fix.speedRestriction) return fix.speedRestriction;
  if (!fix.speedKt) return '';
  if (fix.altitudeFt > 0 && fix.altitudeFt <= 10500 && fix.speedKt <= 255) {
    return `MAX ${Math.min(250, Math.round(fix.speedKt / 5) * 5)}KT`;
  }
  return isSid ? `${fix.speedKt}KT` : `MAX ${fix.speedKt}KT`;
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
    isDemo: false,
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

export const DEMO_FLIGHTS: Record<string, FlightPlan> = {
  EDDF_EGLL: {
    id: 'demo-eddf-egll',
    isDemo: true,
    callsign: 'DLH904',
    airlineIcao: 'DLH',
    flightNumber: '904',
    aircraftIcao: 'A20N',
    aircraftName: 'Airbus A320-251N',
    registration: 'D-AINZ',
    airac: '2612',
    cruiseFl: 'FL340',
    cruiseAltFt: 34000,
    costIndex: '22',
    routeDistanceNm: 412,
    estTimeEnrouteMin: 74,
    blockTimeMin: 95,
    routeString: 'MARUN5F MARUN Y150 TOLGI L603 LAMSO DCT REDFA L620 LOGAN LOGAN2H',
    origin: {
      icao: 'EDDF',
      iata: 'FRA',
      name: 'Frankfurt am Main International',
      elevationFt: 364,
      plannedRunway: '25C',
      runwayLengthFt: 13123, // 4,000 m
      posLat: 50.0333,
      posLon: 8.5706,
      transitionAltFt: 5000,
      transitionLevel: 'FL60',
      metarRaw: 'EDDF 161050Z 21014G23KT 180V240 4500 -RA BR BKN014 OVC028 06/05 Q1008 NOSIG',
      tafRaw: 'TAF EDDF 161100Z 1612/1718 22015G25KT 6000 -RA BKN015 TEMPO 1612/1618 3000 RA BKN008',
    },
    destination: {
      icao: 'EGLL',
      iata: 'LHR',
      name: 'London Heathrow Airport',
      elevationFt: 83,
      plannedRunway: '27R',
      runwayLengthFt: 12799, // 3,901 m
      posLat: 51.4775,
      posLon: -0.4614,
      transitionAltFt: 6000,
      transitionLevel: 'FL70',
      metarRaw: 'EGLL 161050Z 25016G24KT 8000 SCT018 BKN032 09/05 Q1004 NOSIG',
      tafRaw: 'TAF EGLL 161100Z 1612/1718 25015G25KT 9999 SCT020 PROB40 TEMPO 1613/1620 4000 SHRA BKN012',
    },
    alternate: {
      icao: 'EGKK',
      iata: 'LGW',
      name: 'London Gatwick Airport',
      elevationFt: 202,
      plannedRunway: '26L',
      runwayLengthFt: 10879,
      posLat: 51.1481,
      posLon: -0.1903,
      transitionAltFt: 6000,
      transitionLevel: 'FL70',
      metarRaw: 'EGKK 161050Z 24014KT 9999 BKN022 09/06 Q1005 NOSIG',
      tafRaw: '',
    },
    sid: {
      ident: 'MARUN5F',
      runway: '25C',
      transition: 'MARUN',
      initialClimbOrDescFt: 5000,
      msaFt: 4300,
      fixes: [
        {
          ident: 'DF135',
          name: 'DF135',
          stage: 'CLB',
          viaAirway: 'MARUN5F',
          altitudeFt: 1800,
          altRestriction: '+1,800',
          speedKt: 210,
          speedRestriction: 'MAX 210KT',
          distanceNm: 4,
          trackTrue: 248,
          moraFt: 3900,
          posLat: 50.008,
          posLon: 8.468,
          isSidStar: true,
        },
        {
          ident: 'DF140',
          name: 'DF140',
          stage: 'CLB',
          viaAirway: 'MARUN5F',
          altitudeFt: 3200,
          altRestriction: '+3,200',
          speedKt: 220,
          speedRestriction: 'MAX 220KT',
          distanceNm: 6,
          trackTrue: 284,
          moraFt: 4300,
          posLat: 50.036,
          posLon: 8.316,
          isSidStar: true,
        },
        {
          ident: 'TABUM',
          name: 'TABUM',
          stage: 'CLB',
          viaAirway: 'MARUN5F',
          altitudeFt: 5000,
          altRestriction: '5,000',
          speedKt: 250,
          speedRestriction: 'MAX 250KT',
          distanceNm: 10,
          trackTrue: 328,
          moraFt: 4300,
          posLat: 50.168,
          posLon: 8.215,
          isSidStar: true,
        },
        {
          ident: 'MARUN',
          name: 'MARUN',
          stage: 'CLB',
          viaAirway: 'MARUN5F',
          altitudeFt: 11400,
          altRestriction: '+FL100',
          speedKt: 280,
          speedRestriction: '280KT',
          distanceNm: 19,
          trackTrue: 344,
          moraFt: 4100,
          posLat: 50.478,
          posLon: 8.082,
          isSidStar: true,
        },
      ],
      summary:
        'Depart RWY 25C via MARUN5F. Maintain runway track until DF135, then right turn via DF140 and TABUM to MARUN. Initial ATC climb clearance 5,000 ft (Transition Altitude 5,000 ft).',
    },
    star: {
      ident: 'LOGAN2H',
      runway: '27R',
      transition: 'LOGAN',
      initialClimbOrDescFt: 7000,
      msaFt: 2500,
      fixes: [
        {
          ident: 'LOGAN',
          name: 'LOGAN',
          stage: 'DSC',
          viaAirway: 'LOGAN2H',
          altitudeFt: 24000,
          altRestriction: '-FL240',
          speedKt: 290,
          speedRestriction: 'MAX 290KT',
          distanceNm: 26,
          trackTrue: 268,
          moraFt: 2200,
          posLat: 51.748,
          posLon: 1.612,
          isSidStar: true,
        },
        {
          ident: 'CLN',
          name: 'CLACTON',
          stage: 'DSC',
          viaAirway: 'LOGAN2H',
          altitudeFt: 15000,
          altRestriction: '-FL150',
          speedKt: 250,
          speedRestriction: 'MAX 250KT',
          distanceNm: 18,
          trackTrue: 264,
          moraFt: 2200,
          posLat: 51.848,
          posLon: 1.147,
          isSidStar: true,
        },
        {
          ident: 'SABER',
          name: 'SABER',
          stage: 'DSC',
          viaAirway: 'LOGAN2H',
          altitudeFt: 10000,
          altRestriction: 'FL100',
          speedKt: 250,
          speedRestriction: '250KT',
          distanceNm: 15,
          trackTrue: 257,
          moraFt: 2500,
          posLat: 51.724,
          posLon: 0.654,
          isSidStar: true,
        },
        {
          ident: 'LAM',
          name: 'LAMBOURNE',
          stage: 'DSC',
          viaAirway: 'LOGAN2H',
          altitudeFt: 7000,
          altRestriction: 'FL070',
          speedKt: 220,
          speedRestriction: 'MAX 220KT',
          distanceNm: 14,
          trackTrue: 249,
          moraFt: 2500,
          posLat: 51.646,
          posLon: 0.152,
          isSidStar: true,
        },
      ],
      summary:
        'Arrive via LOGAN2H to Lambourne (LAM) holding fix at FL70 / MAX 220 kt, expect radar vectors from Heathrow Director for ILS RWY 27R.',
    },
    weights: {
      unit: 'kgs',
      paxCount: 162,
      paxWeightEach: 84,
      bagCount: 138,
      bagWeightTotal: 2760,
      cargoWeight: 1450,
      payloadTotal: 17818,
      oew: 44300,
      estZfw: 62118,
      maxZfw: 64300,
      estTow: 68418,
      maxTow: 79000,
      estLdw: 65318,
      maxLdw: 67400,
    },
    fuel: {
      unit: 'kgs',
      blockFuel: 6500,
      taxiFuel: 200,
      tripFuel: 3100,
      contingencyFuel: 350,
      alternateFuel: 1120,
      finalReserveFuel: 1180,
      extraFuel: 550,
      minTakeoffFuel: 5750,
      estLandingFuel: 3200,
      avgFuelFlow: 2380,
    },
    remarks: [
      'PBN/A1B1C1D1O1S1 DOF/261216 REG/DAINZ OPR/DLH',
      'EXPECT HOLDING AT LAMBOURNE — EXTRA FUEL CARRIED',
    ],
    generatedAt: new Date().toISOString(),
  },
  KJFK_KLAX: {
    id: 'demo-kjfk-klax',
    isDemo: true,
    callsign: 'AAL182',
    airlineIcao: 'AAL',
    flightNumber: '182',
    aircraftIcao: 'B738',
    aircraftName: 'Boeing 737-800W',
    registration: 'N918NN',
    airac: '2612',
    cruiseFl: 'FL360',
    cruiseAltFt: 36000,
    costIndex: '35',
    routeDistanceNm: 2156,
    estTimeEnrouteMin: 332,
    blockTimeMin: 365,
    routeString: 'JFK5 RBV J230 AIR J80 MCI J110 GCK J18 GUP IRNMN2',
    origin: {
      icao: 'KJFK',
      iata: 'JFK',
      name: 'John F. Kennedy International',
      elevationFt: 13,
      plannedRunway: '31L',
      runwayLengthFt: 14511,
      posLat: 40.6413,
      posLon: -73.7781,
      transitionAltFt: 18000,
      transitionLevel: 'FL180',
      metarRaw:
        'KJFK 161051Z 32018G26KT 10SM SCT045 BKN080 04/M06 A2986 RMK AO2 PK WND 31028/1034 SLP112',
      tafRaw: 'TAF KJFK 161120Z 1612/1718 32016G25KT P6SM SCT040 BKN070',
    },
    destination: {
      icao: 'KLAX',
      iata: 'LAX',
      name: 'Los Angeles International',
      elevationFt: 128,
      plannedRunway: '25L',
      runwayLengthFt: 12091,
      posLat: 33.9416,
      posLon: -118.4085,
      transitionAltFt: 18000,
      transitionLevel: 'FL180',
      metarRaw: 'KLAX 161053Z 25011KT 10SM FEW022 17/11 A3004 RMK AO2 SLP172',
      tafRaw: 'TAF KLAX 161120Z 1612/1718 25012KT P6SM FEW025',
    },
    alternate: {
      icao: 'KONT',
      iata: 'ONT',
      name: 'Ontario International',
      elevationFt: 944,
      plannedRunway: '26R',
      runwayLengthFt: 12197,
      posLat: 34.056,
      posLon: -117.6012,
      transitionAltFt: 18000,
      transitionLevel: 'FL180',
      metarRaw: 'KONT 161053Z 26008KT 10SM CLR 18/08 A3002',
      tafRaw: '',
    },
    sid: {
      ident: 'JFK5',
      runway: '31L',
      transition: 'RBV',
      initialClimbOrDescFt: 5000,
      msaFt: 2800,
      fixes: [
        {
          ident: 'CANAR',
          name: 'CANARSIE CLIMB',
          stage: 'CLB',
          viaAirway: 'JFK5',
          altitudeFt: 1500,
          altRestriction: '+1,500',
          speedKt: 210,
          speedRestriction: 'MAX 210KT',
          distanceNm: 4,
          trackTrue: 314,
          moraFt: 2400,
          posLat: 40.676,
          posLon: -73.854,
          isSidStar: true,
        },
        {
          ident: 'CRI',
          name: 'CANARSIE VOR',
          stage: 'CLB',
          viaAirway: 'JFK5',
          altitudeFt: 3000,
          altRestriction: '+3,000',
          speedKt: 230,
          speedRestriction: 'MAX 230KT',
          distanceNm: 6,
          trackTrue: 252,
          moraFt: 2400,
          posLat: 40.612,
          posLon: -73.894,
          isSidStar: true,
        },
        {
          ident: 'RBV',
          name: 'ROBBINSVILLE',
          stage: 'CLB',
          viaAirway: 'JFK5',
          altitudeFt: 14000,
          altRestriction: '+14,000',
          speedKt: 280,
          speedRestriction: '280KT',
          distanceNm: 38,
          trackTrue: 230,
          moraFt: 2800,
          posLat: 40.202,
          posLon: -74.495,
          isSidStar: true,
        },
      ],
      summary:
        'Depart RWY 31L via JFK5 (Canarsie climb). Initial climb 5,000 ft, expect FL360 10 min after departure. Observe noise abatement over Jamaica Bay.',
    },
    star: {
      ident: 'IRNMN2',
      runway: '25L',
      transition: 'GUP',
      initialClimbOrDescFt: 8000,
      msaFt: 11200,
      fixes: [
        {
          ident: 'IRNMN',
          name: 'IRNMN',
          stage: 'DSC',
          viaAirway: 'IRNMN2',
          altitudeFt: 19000,
          altRestriction: '-FL190',
          speedKt: 280,
          speedRestriction: '280KT',
          distanceNm: 36,
          trackTrue: 258,
          moraFt: 11200,
          posLat: 34.198,
          posLon: -117.118,
          isSidStar: true,
        },
        {
          ident: 'HLYWD',
          name: 'HLYWD',
          stage: 'DSC',
          viaAirway: 'IRNMN2',
          altitudeFt: 12000,
          altRestriction: '12,000',
          speedKt: 250,
          speedRestriction: 'MAX 250KT',
          distanceNm: 19,
          trackTrue: 254,
          moraFt: 8400,
          posLat: 34.092,
          posLon: -117.612,
          isSidStar: true,
        },
        {
          ident: 'GADDO',
          name: 'GADDO',
          stage: 'DSC',
          viaAirway: 'IRNMN2',
          altitudeFt: 8000,
          altRestriction: '+8,000',
          speedKt: 210,
          speedRestriction: 'MAX 210KT',
          distanceNm: 12,
          trackTrue: 250,
          moraFt: 5600,
          posLat: 33.998,
          posLon: -117.992,
          isSidStar: true,
        },
      ],
      summary:
        'Arrive via IRNMN2 RNAV STAR for ILS RWY 25L. High terrain north of arrival corridor (MORA 11,200 ft) — verify vertical path & crossing altitudes.',
    },
    weights: {
      unit: 'lbs',
      paxCount: 158,
      paxWeightEach: 190,
      bagCount: 144,
      bagWeightTotal: 5760,
      cargoWeight: 2200,
      payloadTotal: 37980,
      oew: 91300,
      estZfw: 129280,
      maxZfw: 138300,
      estTow: 168480,
      maxTow: 174200,
      estLdw: 141680,
      maxLdw: 146300,
    },
    fuel: {
      unit: 'lbs',
      blockFuel: 39800,
      taxiFuel: 600,
      tripFuel: 26800,
      contingencyFuel: 2400,
      alternateFuel: 3200,
      finalReserveFuel: 4800,
      extraFuel: 2000,
      minTakeoffFuel: 37200,
      estLandingFuel: 12400,
      avgFuelFlow: 4850,
    },
    remarks: [
      'US DOMESTIC TRANSCON — TRANSITION ALTITUDE 18,000 FT',
      'OVERWEIGHT LANDING CHECK REQUIRED ON EARLY RETURN (TOW > MLW)',
    ],
    generatedAt: new Date().toISOString(),
  },
};
