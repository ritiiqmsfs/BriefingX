import type {
  AircraftFamily,
  ArrivalMissedApproachPlan,
  DecodedAtis,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

export function detectAircraftFamily(icao: string): {
  family: AircraftFamily;
  label: string;
} {
  const code = (icao || '').toUpperCase();
  if (/^A(19N|20N|21N|30[6B]|31[089]|32[01]|33[2389F]|34[2356]|35[9K]|38[08])/.test(code)) {
    return { family: 'AIRBUS_FBW', label: 'Airbus Fly-By-Wire' };
  }
  if (/^(B(3[789X]M|712|73[2-9]|74[248]|75[23]|76[234]|77[2389LW]|78[89X])|MD11)/.test(code)) {
    return { family: 'BOEING_JET', label: 'Boeing Commercial Jet' };
  }
  if (/^(E170|E175|E190|E195|E290|E295|CRJ[279X]|BCS[13]|A220|MD8|MD9|B46|RJ)/.test(code)) {
    return { family: 'REGIONAL_JET', label: 'Regional Jet' };
  }
  if (/^(DH8|AT4|AT7|SF34|SB20|PC12|TBM|BE20|B350|C208)/.test(code)) {
    return { family: 'TURBOPROP', label: 'Turboprop' };
  }
  return { family: 'GENERAL_AVIATION', label: 'General / Business Aviation' };
}

export function buildDepartureEop(
  flight: FlightPlan,
  activeRunway: string,
  customNotes = '',
  customEoAccelAgl = 1500
): EngineOutPlan {
  const { family, label } = detectAircraftFamily(flight.aircraftIcao);
  const rwy = activeRunway || flight.origin.plannedRunway || 'TBD';
  const eoAccelAltFt = Math.ceil((flight.origin.elevationFt + customEoAccelAgl) / 100) * 100;
  const msaFt = Math.max(flight.sid.msaFt, eoAccelAltFt + 1000);

  const overweightMargin = flight.weights.estTow - flight.weights.maxLdw;
  const overweightLanding = overweightMargin > 0;
  const unit = flight.weights.unit;

  const rtoBeforeV1 =
    family === 'AIRBUS_FBW'
      ? [
          'Below 100 kt: Reject for any ECAM caution/warning, engine failure, or unsafe condition.',
          'Between 100 kt and V1: Reject ONLY for Fire, Engine Failure, Sudden Loss of Thrust, Reverser Unlocked, Sidestick Fault, or aircraft unsafe to fly.',
          'Captain calls "STOP", retards thrust levers to IDLE, selects MAX REVERSE (Autobrake MAX engages automatically), maintains centerline.',
          'Once stopped: Parking Brake ON, notify ATC ("Stopping on runway"), cabin crew standby, evaluate evacuation checklist.',
        ]
      : family === 'BOEING_JET'
      ? [
          'Below 80 kt: Reject for any system failure, master caution, or abnormal indication.',
          'Between 80 kt and V1: Reject ONLY for Fire, Engine Failure, Predictive Windshear, or aircraft unsafe/unable to fly.',
          'Captain calls "REJECT", closes thrust levers, disconnects A/T, verifies RTO Autobrake & Speedbrake UP, applies MAX REVERSE.',
          'Once stopped: Set Parking Brake, advise Tower, command Cabin Alert, run QRH / Evacuation assessment.',
        ]
      : [
          'Below high-speed regime: Reject for any abnormal caution, warning, or directional control issue.',
          'High-speed up to V1: Reject ONLY for Engine Failure, Fire, or inability to fly safely.',
          'Retard power to IDLE, apply maximum braking & reverse/beta thrust, maintain runway centerline.',
          'Notify ATC once stopped, secure affected systems, and assess passenger evacuation.',
        ];

  const afterV1Immediate =
    family === 'AIRBUS_FBW'
      ? [
          'Continue takeoff: Control yaw with rudder, center beta target, rotate smoothly to ~12.5° pitch (SRS pitch bar).',
          'Positive climb confirmed: Call "GEAR UP", maintain V2 to V2+10 kt, engage Autopilot above 100 ft AGL if desired.',
          'At 400 ft AGL minimum: Begin ECAM actions (no engine shutdown or fire pushbuttons below 400 ft AGL).',
        ]
      : family === 'BOEING_JET'
      ? [
          'Continue takeoff: Apply rudder to counter yaw, rotate smoothly at VR to ~12.5°–13° pitch (FD command), hold V2.',
          'Positive rate of climb: Call "GEAR UP", verify LNAV or HDG SEL per EOSID, engage Autopilot above 400 ft AGL.',
          'At 400 ft AGL minimum: Identify, verify, and execute Engine Failure / Fire memory items & QRH checklist.',
        ]
      : [
          'Continue takeoff: Counter yaw with rudder, pitch for V2 / Vyse, maintain wings level with slight bank into live engine.',
          'Positive rate: Retract landing gear, verify yaw damper / trim, fly published EOSID lateral track.',
          'Above 400 ft AGL: Confirm failed engine, perform memory items, declare PAN-PAN or MAYDAY with ATC.',
        ];

  const flapRetractionGuidance =
    family === 'AIRBUS_FBW'
      ? `At EO Acceleration Altitude (${eoAccelAltFt.toLocaleString()} ft MSL): Push V/S 0 or allow SRS leveling, accelerate to F-speed → Flaps 1, S-speed → Flaps 0, climb at Green Dot (MCT thrust) to ${msaFt.toLocaleString()} ft.`
      : family === 'BOEING_JET'
      ? `At EO Acceleration Altitude (${eoAccelAltFt.toLocaleString()} ft MSL): Select Level Change / V/S bug up, retract flaps on schedule (Flap 5 → Flap 1 → Flaps UP), select MCT thrust, climb at Flaps-Up maneuvering speed to ${msaFt.toLocaleString()} ft.`
      : `At EO Acceleration Altitude (${eoAccelAltFt.toLocaleString()} ft MSL): Lower nose to accelerate, retract flaps progressively above minimum retraction speeds, set Max Continuous Thrust (MCT), climb to ${msaFt.toLocaleString()} ft.`;

  const eosidLateral = customNotes.trim()
    ? `Custom EOSID / Airport Procedure: ${customNotes.trim()}`
    : `Follow published EOSID for ${flight.origin.icao} RWY ${rwy} if available in FMS/charts; otherwise maintain runway heading/track clear of terrain to safe altitude (${msaFt.toLocaleString()} ft) and coordinate radar vectors with ATC.`;

  const eosidVertical = `EO Acceleration Altitude: ${eoAccelAltFt.toLocaleString()} ft MSL (${customEoAccelAgl.toLocaleString()} ft AGL) · Minimum Safe Altitude (MSA/MORA): ${msaFt.toLocaleString()} ft MSL · Transition Altitude: ${flight.origin.transitionAltFt.toLocaleString()} ft.`;

  const returnOrDivertPlan = overweightLanding
    ? `OVERWEIGHT ALERT: Est. TOW (${flight.weights.estTow.toLocaleString()} ${unit}) exceeds Max Landing Weight (${flight.weights.maxLdw.toLocaleString()} ${unit}) by ${overweightMargin.toLocaleString()} ${unit}. If returning to ${flight.origin.icao}, plan holding/fuel jettison or execute Overweight Landing Procedure if immediate landing is required.${
        flight.alternate ? ` Takeoff / Enroute Alternate reference: ${flight.alternate.icao}.` : ''
      }`
    : `Est. TOW (${flight.weights.estTow.toLocaleString()} ${unit}) is within Max Landing Weight (${flight.weights.maxLdw.toLocaleString()} ${unit}) — immediate return to ${flight.origin.icao} RWY ${rwy} is within structural limits.${
        flight.alternate ? ` Alternate available: ${flight.alternate.icao}.` : ''
      }`;

  return {
    aircraftFamily: family,
    familyLabel: label,
    runway: rwy,
    eoAccelAltFt,
    msaFt,
    overweightLanding,
    overweightMargin,
    weightUnit: unit,
    rtoBeforeV1,
    afterV1Immediate,
    eosidLateral,
    eosidVertical,
    flapRetractionGuidance,
    returnOrDivertPlan,
    customNotes,
  };
}

export function buildArrivalMissedApproach(
  flight: FlightPlan,
  activeRunway: string,
  decodedAtis: DecodedAtis | null,
  customMissedAltFt?: number
): ArrivalMissedApproachPlan {
  const { family } = detectAircraftFamily(flight.aircraftIcao);
  const rwy = activeRunway || flight.destination.plannedRunway || 'TBD';
  const expectedApproach =
    decodedAtis && decodedAtis.expectedApproaches.length > 0
      ? `${decodedAtis.expectedApproaches[0]} RWY ${rwy}`
      : `ILS / RNP RWY ${rwy}`;

  const defaultMaa = Math.ceil((flight.destination.elevationFt + 3000) / 500) * 500;
  const missedApproachAltFt =
    customMissedAltFt && customMissedAltFt > 0 ? customMissedAltFt : defaultMaa;
  const decisionFuel = flight.fuel.alternateFuel + flight.fuel.finalReserveFuel;
  const landingWeightMargin = flight.weights.maxLdw - flight.weights.estLdw;
  const overMaxLandingWeight = landingWeightMargin < 0;

  const goAroundSteps =
    family === 'AIRBUS_FBW'
      ? [
          'Announce "GO AROUND — FLAPS", thrust levers to TOGA, pitch up smoothly to SRS (~15° / ~12.5° OEI).',
          'Retract flaps one step (e.g. FULL → 3, or 3 → 2), check positive climb → "GEAR UP".',
          `Follow published Missed Approach track for ${flight.destination.icao} RWY ${rwy} climbing to ${missedApproachAltFt.toLocaleString()} ft (verify chart altitude).`,
          'At Go-Around Acceleration Altitude: Accelerate, retract flaps on schedule (F → S → 0), engage NAV / HDG as cleared.',
        ]
      : family === 'BOEING_JET'
      ? [
          'Press TO/GA switch, call "GO AROUND — FLAPS 15" (or Flaps 1 if OEI), rotate to go-around pitch attitude (~15°).',
          'Verify thrust & positive rate of climb → call "GEAR UP", verify LNAV or HDG SEL roll mode.',
          `Climb to published Missed Approach Altitude (~${missedApproachAltFt.toLocaleString()} ft, verify approach plate) for ${flight.destination.icao} RWY ${rwy}.`,
          'At Acceleration Height: Bug up, retract flaps on schedule, notify ATC and prepare for second approach or diversion.',
        ]
      : [
          'Apply Go-Around / Max Power, pitch to go-around attitude, retract flaps to climb setting.',
          'Positive rate of climb → Gear UP, track published missed approach routing.',
          `Climb to published Missed Approach Altitude (~${missedApproachAltFt.toLocaleString()} ft) and advise ATC.`,
        ];

  const oeiGoAroundNote =
    'Single-Engine (OEI) Go-Around: Verify minimum climb gradient on approach plate, keep wings level until safe altitude, retract flaps promptly per OEI schedule, and request priority radar vectors for immediate re-approach.';

  const diversionPlan = flight.alternate
    ? `Minimum Diversion Fuel: ${decisionFuel.toLocaleString()} ${flight.fuel.unit} (Alternate ${flight.alternate.icao}: ${flight.fuel.alternateFuel.toLocaleString()} + Final Reserve: ${flight.fuel.finalReserveFuel.toLocaleString()}). Est. Landing Fuel: ${flight.fuel.estLandingFuel.toLocaleString()} ${flight.fuel.unit}.`
    : `Final Reserve Fuel: ${flight.fuel.finalReserveFuel.toLocaleString()} ${flight.fuel.unit}. Est. Landing Fuel: ${flight.fuel.estLandingFuel.toLocaleString()} ${flight.fuel.unit}.`;

  return {
    aircraftFamily: family,
    runway: rwy,
    expectedApproach,
    missedApproachAltFt,
    decisionFuel,
    weightUnit: flight.weights.unit,
    landingWeightMargin,
    overMaxLandingWeight,
    goAroundSteps,
    oeiGoAroundNote,
    diversionPlan,
  };
}
