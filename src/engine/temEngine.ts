import type {
  ApproachMinimaConfig,
  ApproachTypeId,
  ArrivalMissedApproachPlan,
  ArrivalOpsPlan,
  DecodedAtis,
  DecodedMetar,
  DepartureOpsPlan,
  EngineOutPlan,
  FlightPlan,
  ThreatItem,
} from '../types/aviation';
import { getAircraftWeightProfile } from './aircraftProfiles';

export function hasMetarPrecipitation(metar: DecodedMetar): boolean {
  return metar.weatherPhenomena.some((w) =>
    /Rain|Drizzle|Snow|Hail|Showers|Thunderstorm|Freezing|Ice Pellets|Sleet/i.test(w)
  );
}

export function hasSevereMetarPrecipitation(metar: DecodedMetar): boolean {
  return metar.weatherPhenomena.some((w) =>
    /Heavy|Thunderstorm|Freezing|Snow|Hail|Ice Pellets/i.test(w)
  );
}

export function buildDefaultDepartureOps(flight: FlightPlan, metar: DecodedMetar): DepartureOpsPlan {
  const profile = getAircraftWeightProfile(flight.aircraftIcao);
  const isBoeing = profile.avionicsStyle === 'boeing_cdu';
  const specialProcedures: string[] = [];
  if (metar.icingRisk) specialProcedures.push('Engine Anti-Ice');
  if (metar.flightCategory === 'LIFR') specialProcedures.push('LVP / Low Visibility');

  const tlrThrust = (flight.tlrTakeoff?.thrustSetting || '').toUpperCase();
  const thrustSetting: DepartureOpsPlan['thrustSetting'] =
    tlrThrust.includes('TOGA') || tlrThrust === 'MAX' ? 'TOGA' : 'FLEX / DERATE';

  return {
    takeoffIntersection: 'Full Length',
    automationLevel: isBoeing
      ? 'LNAV / VNAV Armed · CMD A > 400 ft AGL'
      : 'Managed NAV / CLB · AP1 > 400 ft AGL',
    noiseAbatement: 'NADP 2',
    thrustSetting,
    taxiRouteHotspots: '',
    specialProcedures,
    nonStandardOps: [],
    miscellaneousNotes: '',
  };
}

export function inferApproachFromAtis(
  atis: DecodedAtis | null,
  metar: DecodedMetar,
  elevationFt: number
): ApproachMinimaConfig {
  const expectedText = (atis?.expectedApproaches || []).join(' ').toUpperCase();
  let approachType: ApproachTypeId = 'ILS CAT I';

  if (expectedText.includes('CAT III') || expectedText.includes('CAT 3')) {
    approachType = 'ILS CAT III';
  } else if (expectedText.includes('CAT II') || expectedText.includes('CAT 2')) {
    approachType = 'ILS CAT II';
  } else if (expectedText.includes('RNP') || expectedText.includes('RNAV')) {
    approachType = 'RNP (LNAV/VNAV)';
  } else if (expectedText.includes('LOC')) {
    approachType = 'LOC';
  } else if (expectedText.includes('VOR')) {
    approachType = 'VOR';
  } else if (expectedText.includes('VISUAL')) {
    approachType = 'VISUAL';
  } else if (metar.flightCategory === 'LIFR' && (metar.ceilingFt ?? 999) < 200) {
    approachType = 'ILS CAT II';
  }

  return getDefaultMinimaForApproach(approachType, elevationFt);
}

export function getDefaultMinimaForApproach(
  approachType: ApproachTypeId,
  elevationFt: number
): ApproachMinimaConfig {
  const elev = Math.max(0, Math.round(elevationFt || 0));
  switch (approachType) {
    case 'ILS CAT III':
      return { approachType, minimaType: 'DA', minimaFt: elev + 50, visMinLabel: 'RVR 75–200 m' };
    case 'ILS CAT II':
      return { approachType, minimaType: 'DA', minimaFt: elev + 100, visMinLabel: 'RVR 300 m' };
    case 'ILS CAT I':
      return { approachType, minimaType: 'DA', minimaFt: elev + 200, visMinLabel: 'RVR 550 m' };
    case 'RNP (LNAV/VNAV)':
      return { approachType, minimaType: 'DA', minimaFt: elev + 300, visMinLabel: 'RVR 800 m' };
    case 'LOC':
      return { approachType, minimaType: 'MDA', minimaFt: elev + 420, visMinLabel: 'VIS 1,200 m' };
    case 'VOR':
      return { approachType, minimaType: 'MDA', minimaFt: elev + 500, visMinLabel: 'VIS 1,500 m' };
    case 'VISUAL':
      return { approachType, minimaType: 'MDA', minimaFt: elev + 500, visMinLabel: 'VMC / 5 km' };
  }
}

export function buildDefaultArrivalOps(
  flight: FlightPlan,
  metar: DecodedMetar,
  approach: ApproachMinimaConfig
): ArrivalOpsPlan {
  const profile = getAircraftWeightProfile(flight.aircraftIcao);
  const isBoeing = profile.avionicsStyle === 'boeing_cdu';
  const isWet =
    hasMetarPrecipitation(metar) ||
    flight.tlrLanding?.surfaceCondition === 'WET' ||
    flight.tlrLanding?.surfaceCondition === 'CONTAMINATED';
  const isShortRwy =
    flight.destination.runwayLengthFt > 0 && flight.destination.runwayLengthFt < 8200;

  const tlrFlaps = (flight.tlrLanding?.flaps || '').toUpperCase();
  const flapsSetting = isBoeing
    ? tlrFlaps.includes('40')
      ? 'FLAPS 40'
      : tlrFlaps.includes('25')
      ? 'FLAPS 25'
      : 'FLAPS 30'
    : tlrFlaps.includes('3') && !tlrFlaps.includes('FULL')
    ? 'CONF 3'
    : 'CONF FULL';

  const tlrBrake = (flight.tlrLanding?.brakeSetting || '').toUpperCase();
  const autobrake = isBoeing
    ? tlrBrake.includes('MAX')
      ? 'MAX AUTO'
      : tlrBrake.includes('3')
      ? 'AUTOBRAKE 3'
      : tlrBrake.includes('1')
      ? 'AUTOBRAKE 1'
      : isWet || isShortRwy
      ? 'AUTOBRAKE 3'
      : 'AUTOBRAKE 2'
    : tlrBrake.includes('MAX')
    ? 'MAX'
    : tlrBrake.includes('MED')
    ? 'MED'
    : tlrBrake.includes('LOW')
    ? 'LOW'
    : isWet || isShortRwy
    ? 'MED'
    : 'LOW';

  const reverseThrust: 'IDLE REV' | 'MAX REV' = isWet || isShortRwy ? 'MAX REV' : 'IDLE REV';

  const automationGuidance =
    approach.approachType === 'ILS CAT III'
      ? 'Dual AP · CAT III Autoland'
      : approach.approachType === 'ILS CAT II'
      ? 'Dual AP · Disconnect at Minima / Autoland'
      : isBoeing
      ? 'LNAV/VNAV + APP · AP Disconnect @ 1,000 ft AGL'
      : 'Managed / APP · AP Disconnect @ 1,000 ft AGL';

  const specialProcedures: string[] = [];
  if (metar.icingRisk) specialProcedures.push('Engine Anti-Ice');
  if (approach.approachType === 'ILS CAT II' || approach.approachType === 'ILS CAT III') {
    specialProcedures.push('LVP / CAT II–III');
  }

  const nonStandardOps: string[] = [];
  if (!isWet && !isShortRwy) nonStandardOps.push('APU Start on Vacate');

  return {
    flapsSetting,
    autobrake,
    reverseThrust,
    automationGuidance,
    plannedVacate: 'High-Speed Exit (verify chart direction)',
    taxiInGateHotspots: '',
    specialProcedures,
    nonStandardOps,
    miscellaneousNotes: '',
  };
}

export function getAircraftOpsPresets(aircraftIcao: string) {
  const profile = getAircraftWeightProfile(aircraftIcao);
  const isBoeing = profile.avionicsStyle === 'boeing_cdu';

  return {
    isBoeing,
    isWidebody: profile.isWidebody,
    depAutomationOptions: isBoeing
      ? [
          'LNAV / VNAV Armed · CMD A > 400 ft AGL',
          'HDG SEL / LVL CHG · CMD A > 1,000 ft AGL',
          'Manual Flight Directors · AP > 3,000 ft',
        ]
      : [
          'Managed NAV / CLB · AP1 > 400 ft AGL',
          'HDG / OP CLB · AP1 > 1,000 ft AGL',
          'Manual Flight Directors · AP1 > 3,000 ft',
        ],
    arrFlapsOptions: isBoeing
      ? profile.isWidebody
        ? ['FLAPS 30', 'FLAPS 25']
        : ['FLAPS 30', 'FLAPS 40']
      : ['CONF FULL', 'CONF 3'],
    arrAutobrakeOptions: isBoeing
      ? ['AUTOBRAKE 1', 'AUTOBRAKE 2', 'AUTOBRAKE 3', 'MAX AUTO', 'OFF']
      : ['LOW', 'MED', 'MAX', 'OFF'],
    arrGuidanceOptions: isBoeing
      ? [
          'LNAV/VNAV + APP · AP Disconnect @ 1,000 ft AGL',
          'Dual AP · Disconnect at Minima / Autoland',
          'Dual AP · CAT III Autoland',
          'Raw Data / Manual Flight',
        ]
      : [
          'Managed / APP · AP Disconnect @ 1,000 ft AGL',
          'AP1+2 · Disconnect at Minima',
          'Dual AP · CAT III Autoland',
          'FPA / Bird · Manual Flight',
        ],
    depSpecialChips: [
      'LVP / Low Visibility',
      'Engine Anti-Ice',
      'Wing Anti-Ice',
      'De-Icing Required',
      'ETOPS / Extended Range',
      'Noise Curfew',
    ],
    depNonStandardChips: [
      'Crossbleed Start',
      'Packs Off / APU Bleed T/O',
      'Single-Engine Taxi-Out',
      'MEL / CDL Open',
      'NADP Deviation',
    ],
    arrSpecialChips: [
      'LVP / CAT II–III',
      'Engine Anti-Ice',
      'Wing Anti-Ice',
      'Runway Crossing Hotspot',
      'Noise Curfew / CDA',
    ],
    arrNonStandardChips: [
      'Single-Engine Taxi-In (SETI)',
      'APU Start on Vacate',
      'Delayed Flap Approach',
      'MEL / CDL Open',
      'Long Rollout / No Braking Delay',
    ],
  };
}

/**
 * Generates real, flight-specific TEM (Threat & Error Management) items
 * derived from live METAR, ATIS, Runway Wind Components, MSA/Terrain, Weights & Fuel.
 */
export function buildAutoThreats(params: {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  metar: DecodedMetar;
  atis: DecodedAtis | null;
  eop: EngineOutPlan;
  missed: ArrivalMissedApproachPlan;
  activeRunway: string;
}): ThreatItem[] {
  const { phase, flight, metar, atis, eop, missed, activeRunway } = params;
  const threats: ThreatItem[] = [];
  const isDep = phase === 'departure';
  const rwy = activeRunway || (isDep ? flight.origin.plannedRunway : flight.destination.plannedRunway) || '--';
  const unit = flight.weights.unit.toUpperCase();

  // 1. ATIS / Runway Mismatch
  if (atis?.runwayMismatchWarning) {
    threats.push({
      id: `${phase}-rwy-mismatch`,
      phase,
      category: 'RUNWAY',
      severity: 'high',
      threat: atis.runwayMismatchWarning,
      mitigation: `Confirm assigned runway with ATC/ATIS, update Active RWY & FMS ${isDep ? 'SID/Takeoff Perf' : 'STAR/Approach'}, and re-check wind & stop margin.`,
    });
  }

  // 2. Wind: Crosswind, Tailwind, or Gusts
  const wc = metar.windComponents;
  if (wc) {
    const peakXwind = wc.gustCrosswindKt ?? wc.crosswindKt;
    if (peakXwind >= 15) {
      threats.push({
        id: `${phase}-xwind`,
        phase,
        category: 'WIND',
        severity: peakXwind >= 22 ? 'high' : 'moderate',
        threat: `Strong ${wc.crosswindSide.toLowerCase()} crosswind on RWY ${rwy}: ${wc.crosswindKt} kt${wc.gustCrosswindKt ? ` (gusting ${wc.gustCrosswindKt} kt)` : ''}.`,
        mitigation: isDep
          ? 'Apply into-wind aileron during roll, verify crosswind limit for surface state, and avoid premature rotation.'
          : 'Maintain crab/wing-low technique, add gust increment to VAPP/VREF, and keep strict centerline tracking on rollout.',
      });
    }
    if (wc.headwindKt <= -5) {
      threats.push({
        id: `${phase}-tailwind`,
        phase,
        category: 'WIND',
        severity: wc.headwindKt <= -10 ? 'high' : 'moderate',
        threat: `Tailwind component of ${Math.abs(wc.headwindKt)} kt on RWY ${rwy}.`,
        mitigation: isDep
          ? 'Verify tailwind limit (typically 10 kt) and reduced Stop Margin; consider opposite runway if available.'
          : 'Watch for high groundspeed & floating in flare — touchdown firmly in TDZ, select higher Autobrake & MAX REV, or go around if beyond TDZ.',
      });
    }
  }
  if ((metar.windGustKt ?? 0) >= 22 && (!wc || (wc.gustCrosswindKt ?? 0) < 15)) {
    threats.push({
      id: `${phase}-gusts`,
      phase,
      category: 'WIND',
      severity: 'moderate',
      threat: `Gusty surface winds reported (gusting ${metar.windGustKt} kt) — potential low-level turbulence / windshear.`,
      mitigation: isDep
        ? 'Monitor airspeed trend closely after liftoff; be ready to apply TOGA and follow windshear escape guidance.'
        : 'Brief windshear escape maneuver, monitor energy & sink rate below 1,000 ft, and commit to immediate Go-Around if unstable.',
    });
  }

  // 3. Low Visibility / Low Ceiling (IFR / LIFR)
  if (metar.flightCategory === 'LIFR' || metar.flightCategory === 'IFR') {
    threats.push({
      id: `${phase}-low-vis`,
      phase,
      category: 'WEATHER',
      severity: metar.flightCategory === 'LIFR' ? 'high' : 'moderate',
      threat: `${metar.flightCategory} conditions at ${isDep ? flight.origin.icao : flight.destination.icao} (Vis ${metar.visibilitySummary}${metar.ceilingFt !== null ? `, Ceiling ${metar.ceilingFt} ft` : ''}).`,
      mitigation: isDep
        ? 'Check low-visibility taxi procedures (LVP) & stop bars, verify takeoff minima, and confirm alternate availability for immediate return.'
        : 'Verify CAT I/II/III capability & crew minima, cross-check standby altimeter/QNH, and call "Go-Around" immediately at DA/MDA without visual reference.',
    });
  }

  // 4. Icing / Wet / Contaminated Surface
  if (metar.icingRisk) {
    threats.push({
      id: `${phase}-icing`,
      phase,
      category: 'WEATHER',
      severity: 'moderate',
      threat: `Icing risk: OAT ${metar.temperatureC}°C / Dewpoint ${metar.dewpointC ?? '--'}°C with visible moisture.`,
      mitigation:
        'Enable Engine Anti-Ice (and Wing Anti-Ice per SOP), check performance penalty on climb/landing distance, and inspect for ground de-icing if departing.',
    });
  }
  if (hasMetarPrecipitation(metar)) {
    threats.push({
      id: `${phase}-wet-rwy`,
      phase,
      category: 'RUNWAY',
      severity: hasSevereMetarPrecipitation(metar) ? 'high' : 'moderate',
      threat: `Precipitation reported (${metar.weatherPhenomena.join(', ')}).`,
      mitigation: isDep
        ? 'Select WET/CONTAM in Runway Performance, verify reduced RTO Stop Margin, and brief hydroplaning/directional control.'
        : 'Use WET/CONTAM landing margin, select Autobrake MED/3 + MAX REV without delay, and anticipate reduced braking action.',
    });
  }

  // 4b. High-Priority Airport NOTAMs (Runway closures, ILS/PAPI OTS)
  const airportNotams = (isDep ? flight.origin.notams : flight.destination.notams) || [];
  const criticalNotams = airportNotams.filter((n) => n.severity === 'high').slice(0, 2);
  for (const n of criticalNotams) {
    threats.push({
      id: `${phase}-notam-${n.id}`,
      phase,
      category: n.category === 'RUNWAY' ? 'RUNWAY' : 'TRAFFIC / ATC',
      severity: 'moderate',
      threat: `NOTAM ${n.icao} (${n.category}): ${n.headline}`,
      mitigation:
        'Cross-check active chart & ATIS; verify unaffected runway/approach navaids and adjust routing or minima if required.',
    });
  }

  // 5. Phase-specific Weight / Fuel / Terrain threats
  if (isDep) {
    if (eop.overweightLanding) {
      threats.push({
        id: 'dep-overweight',
        phase: 'departure',
        category: 'WEIGHT / FUEL',
        severity: 'high',
        threat: `Est. TOW exceeds Max Landing Weight by ${eop.overweightMargin.toLocaleString()} ${unit} — immediate return would be overweight.`,
        mitigation:
          'If non-critical emergency: hold to burn/jettison fuel below MLW. If urgent (fire/uncontrollable): execute Overweight Landing checklist & request longest runway.',
      });
    }
    if (flight.fuel.extraFuel <= 0) {
      threats.push({
        id: 'dep-no-extra-fuel',
        phase: 'departure',
        category: 'WEIGHT / FUEL',
        severity: 'info',
        threat: `No extra fuel planned (0 ${unit} extra above Min Takeoff Fuel).`,
        mitigation:
          'Monitor taxi burn closely and track EFOB against Min Diversion Fuel throughout climb & cruise; avoid unnecessary holding.',
      });
    }
    if (flight.sid.msaFt >= 5000) {
      threats.push({
        id: 'dep-terrain',
        phase: 'departure',
        category: 'TERRAIN',
        severity: 'moderate',
        threat: `Elevated terrain around ${flight.origin.icao} (MSA ${flight.sid.msaFt.toLocaleString()} ft).`,
        mitigation:
          'Strictly adhere to SID lateral track & climb gradients; verify Airport-Specific EOSID routing and EO Acceleration Altitude before takeoff.',
      });
    }
  } else {
    const holdMargin = flight.fuel.estLandingFuel - missed.decisionFuel;
    if (holdMargin < (flight.weights.unit === 'kgs' ? 800 : 1800)) {
      threats.push({
        id: 'arr-tight-fuel',
        phase: 'arrival',
        category: 'WEIGHT / FUEL',
        severity: holdMargin < 0 ? 'high' : 'moderate',
        threat: `Tight arrival fuel margin: Holding margin above Min Diversion Fuel is ${holdMargin >= 0 ? '+' : ''}${holdMargin.toLocaleString()} ${unit}.`,
        mitigation: `Monitor EFOB continuously; commit to diversion to ${flight.alternate?.icao || 'alternate'} immediately if fuel approaches ${missed.decisionFuel.toLocaleString()} ${unit} (Min Diversion Fuel).`,
      });
    }
    if (flight.star.msaFt >= 5000) {
      threats.push({
        id: 'arr-terrain',
        phase: 'arrival',
        category: 'TERRAIN',
        severity: 'moderate',
        threat: `High terrain in arrival sector (MSA ${flight.star.msaFt.toLocaleString()} ft).`,
        mitigation:
          'Cross-check all STAR altitude constraints and QNH setting; verify Missed Approach Altitude & lateral track before passing FAF.',
      });
    }
    if (flight.destination.runwayLengthFt > 0 && flight.destination.runwayLengthFt < 8200) {
      threats.push({
        id: 'arr-short-rwy',
        phase: 'arrival',
        category: 'RUNWAY',
        severity: 'moderate',
        threat: `Shorter destination runway: RWY ${rwy} is ${flight.destination.runwayLengthFt.toLocaleString()} ft.`,
        mitigation:
          'Aim firmly for TDZ (no floating), use full landing flaps + higher Autobrake + prompt MAX REV, and commit to Go-Around if floating past 1/3 runway.',
      });
    }
    // Always include a crisp Stabilized Approach / Go-Around decision reminder for Arrival TEM
    threats.push({
      id: 'arr-stab-gate',
      phase: 'arrival',
      category: 'SPECIAL OPS',
      severity: 'info',
      threat: 'Unstable approach below 1,000 ft IMC / 500 ft VMC or late ATC runway/speed change.',
      mitigation:
        'Strict "No-Fault Go-Around" commitment: if not fully configured, on profile, and within speed/sink-rate limits at gate — execute immediate Go-Around.',
    });
  }

  // Fallback operational baseline threat if departure has CAVOK / zero hazards
  if (isDep && threats.length === 0) {
    threats.push({
      id: 'dep-standard-tem',
      phase: 'departure',
      category: 'TRAFFIC / ATC',
      severity: 'info',
      threat: 'Benign weather conditions — complacency & taxiway incursion / altitude bust risk.',
      mitigation:
        'Verify taxi hotspots before moving, cross-check Initial Stop Altitude set in FCU/MCP, and confirm RWY heading vs. compass prior to takeoff.',
    });
  }

  return threats;
}
