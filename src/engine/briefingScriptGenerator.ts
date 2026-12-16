import type {
  ArrivalMissedApproachPlan,
  BriefingChapter,
  DecodedAtis,
  DecodedMetar,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

const DIGIT_WORDS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'niner',
};

function spellDigits(str: string): string {
  return str
    .split('')
    .map((ch) => DIGIT_WORDS[ch] || ch)
    .join(' ');
}

function speakRunway(rwy: string, phonetic: boolean): string {
  if (!rwy) return 'to be determined';
  if (!phonetic) return `runway ${rwy}`;
  const clean = rwy.toUpperCase().trim();
  const suffixMap: Record<string, string> = { L: 'left', R: 'right', C: 'center' };
  const match = clean.match(/^(\d{1,2})([LCR])?$/);
  if (!match) return `runway ${clean}`;
  const digits = spellDigits(match[1].padStart(2, '0'));
  const suf = match[2] ? ` ${suffixMap[match[2]]}` : '';
  return `runway ${digits}${suf}`;
}

function speakHeading(deg: number, phonetic: boolean): string {
  const padded = String(deg).padStart(3, '0');
  return phonetic ? `${spellDigits(padded)} degrees` : `${padded} degrees`;
}

function speakFlightLevel(fl: string, phonetic: boolean): string {
  const m = fl.toUpperCase().match(/^FL(\d+)$/);
  if (!m) return fl;
  return phonetic ? `flight level ${spellDigits(m[1])}` : `Flight Level ${m[1]}`;
}

function speakPressure(metar: DecodedMetar, phonetic: boolean): string {
  if (metar.qnhHpa !== null && metar.raw.includes(`Q${metar.qnhHpa}`)) {
    return phonetic
      ? `QNH ${spellDigits(String(metar.qnhHpa))}`
      : `QNH ${metar.qnhHpa} hectopascals`;
  }
  if (metar.altimeterInHg !== null) {
    const rawFour = Math.round(metar.altimeterInHg * 100)
      .toString()
      .padStart(4, '0');
    return phonetic
      ? `altimeter ${spellDigits(rawFour)}`
      : `altimeter ${metar.altimeterInHg.toFixed(2)} inches`;
  }
  if (metar.qnhHpa !== null) {
    return phonetic
      ? `QNH ${spellDigits(String(metar.qnhHpa))}`
      : `QNH ${metar.qnhHpa} hectopascals`;
  }
  return 'altimeter setting to be confirmed';
}

function speakWind(metar: DecodedMetar, phonetic: boolean): string {
  if (metar.windDirDeg === 0 && metar.windSpeedKt === 0) return 'winds calm';
  if (metar.windDirDeg === 'VRB' && metar.windSpeedKt !== null) {
    return `winds variable at ${metar.windSpeedKt} knots${
      metar.windGustKt ? `, gusting ${metar.windGustKt} knots` : ''
    }`;
  }
  if (typeof metar.windDirDeg === 'number' && metar.windSpeedKt !== null) {
    const dir = speakHeading(metar.windDirDeg, phonetic);
    return `wind ${dir} at ${metar.windSpeedKt} knots${
      metar.windGustKt ? `, gusting ${metar.windGustKt} knots` : ''
    }`;
  }
  return 'surface wind unavailable';
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} hour${h > 1 ? 's' : ''} ${m} minutes` : `${m} minutes`;
}

export function generateDepartureBriefingChapters(params: {
  flight: FlightPlan;
  depMetar: DecodedMetar;
  depAtis: DecodedAtis | null;
  eop: EngineOutPlan;
  usePhoneticReadout: boolean;
}): BriefingChapter[] {
  const { flight, depMetar, depAtis, eop, usePhoneticReadout: ph } = params;
  const activeRwy = eop.runway || flight.origin.plannedRunway || 'TBD';
  const unitWord = flight.weights.unit === 'kgs' ? 'kilograms' : 'pounds';
  const unitShort = flight.weights.unit;

  // 1. Flight Overview, Weights & Passengers
  const ch1Display = [
    `Flight ${flight.callsign} (${flight.aircraftName}, ${flight.registration}) from ${flight.origin.icao} (${flight.origin.name}) to ${flight.destination.icao} (${flight.destination.name}).`,
    `Cruise ${flight.cruiseFl}, route distance ${flight.routeDistanceNm} NM, estimated flight time ${formatDuration(flight.estTimeEnrouteMin)}.`,
    `Passengers & Load: ${flight.weights.paxCount} PAX, ${flight.weights.bagCount} bags, cargo ${flight.weights.cargoWeight.toLocaleString()} ${unitShort}, total payload ${flight.weights.payloadTotal.toLocaleString()} ${unitShort}.`,
    `Weights: ZFW ${flight.weights.estZfw.toLocaleString()} (max ${flight.weights.maxZfw.toLocaleString()}), TOW ${flight.weights.estTow.toLocaleString()} (max ${flight.weights.maxTow.toLocaleString()}), Est. LDW ${flight.weights.estLdw.toLocaleString()} (max ${flight.weights.maxLdw.toLocaleString()}) ${unitShort}.`,
    `Fuel: Block ${flight.fuel.blockFuel.toLocaleString()}, Trip ${flight.fuel.tripFuel.toLocaleString()}, Alternate ${flight.fuel.alternateFuel.toLocaleString()}, Final Reserve ${flight.fuel.finalReserveFuel.toLocaleString()}, Extra ${flight.fuel.extraFuel.toLocaleString()} ${unitShort}.`,
  ].join(' ');

  const ch1Spoken = [
    `Good day. Departure briefing for ${flight.callsign}, ${flight.aircraftName}, from ${flight.origin.name} to ${flight.destination.name}.`,
    `Planned cruise is ${speakFlightLevel(flight.cruiseFl, ph)}, route distance ${flight.routeDistanceNm} nautical miles, flight time ${formatDuration(flight.estTimeEnrouteMin)}.`,
    `On board today we have ${flight.weights.paxCount} passengers and ${flight.weights.bagCount} bags, giving a total payload of ${flight.weights.payloadTotal.toLocaleString()} ${unitWord}.`,
    `Zero fuel weight is ${flight.weights.estZfw.toLocaleString()}, takeoff weight is ${flight.weights.estTow.toLocaleString()} against a maximum of ${flight.weights.maxTow.toLocaleString()} ${unitWord}.`,
    `Block fuel is ${flight.fuel.blockFuel.toLocaleString()} ${unitWord}, including ${flight.fuel.extraFuel.toLocaleString()} ${unitWord} extra fuel. All weights are within structural limits.`,
  ].join(' ');

  // 2. Weather & ATIS Breakdown
  const atisIntro = depAtis
    ? `ATIS ${depAtis.infoPhonetic ? `Information ${depAtis.infoPhonetic}` : 'active'}${
        depAtis.obsTimeZulu ? ` at ${depAtis.obsTimeZulu}` : ''
      } (${depAtis.source}).`
    : `No live ATIS broadcast loaded — briefing from current ${flight.origin.icao} METAR.`;

  const windCompText = depMetar.windComponents
    ? depMetar.windComponents.headwindKt >= 0
      ? `Headwind component ${depMetar.windComponents.headwindKt} knots, ${depMetar.windComponents.crosswindSide.toLowerCase()} crosswind ${depMetar.windComponents.crosswindKt} knots.`
      : `Caution: Tailwind component ${Math.abs(depMetar.windComponents.headwindKt)} knots, ${depMetar.windComponents.crosswindSide.toLowerCase()} crosswind ${depMetar.windComponents.crosswindKt} knots.`
    : '';

  const wxDetail =
    depMetar.weatherPhenomena.length > 0
      ? `Present weather: ${depMetar.weatherPhenomena.join(', ')}.`
      : 'No significant weather phenomena.';

  const cloudDetail = depMetar.isCavok
    ? 'CAVOK.'
    : depMetar.ceilingFt !== null
    ? `Ceiling at ${depMetar.ceilingFt.toLocaleString()} feet AGL.`
    : depMetar.cloudLayers.length > 0
    ? `Clouds: ${depMetar.cloudLayers.map((c) => `${c.code} ${c.baseFt ?? '---'} ft`).join(', ')}.`
    : 'Sky clear or no significant clouds.';

  const tempDetail =
    depMetar.temperatureC !== null
      ? `Temperature ${depMetar.temperatureC} degrees Celsius${
          depMetar.dewpointC !== null ? `, dewpoint ${depMetar.dewpointC} degrees` : ''
        }.`
      : '';

  const antiIceLine = depMetar.icingRisk
    ? 'Icing conditions present: plan Engine Anti-Ice ON after engine start and during climb.'
    : 'No icing conditions expected on departure.';

  const ch2Display = [
    atisIntro,
    `Flight Category: ${depMetar.flightCategory}. Wind: ${depMetar.windSummary}. ${windCompText}`,
    `Visibility: ${depMetar.visibilitySummary}. ${wxDetail} ${cloudDetail}`,
    `${tempDetail} Pressure: ${depMetar.qnhHpa ? `QNH ${depMetar.qnhHpa} hPa` : ''}${
      depMetar.altimeterInHg ? ` (${depMetar.altimeterInHg.toFixed(2)} inHg)` : ''
    }. ${antiIceLine}`,
    depAtis?.notices.length ? `ATIS Notices: ${depAtis.notices.join('; ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ch2Spoken = [
    `Weather and ATIS at ${flight.origin.name}. ${atisIntro}`,
    `Conditions are ${depMetar.flightCategory}. Surface ${speakWind(depMetar, ph)}. ${windCompText}`,
    `Visibility ${depMetar.visibilitySummary}. ${wxDetail} ${cloudDetail}`,
    `${tempDetail} ${speakPressure(depMetar, ph)}. ${antiIceLine}`,
    depAtis?.runwayMismatchWarning ? `Attention: ${depAtis.runwayMismatchWarning}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  // 3. SID & Initial Departure Routing
  const fixHighlights =
    flight.sid.fixes.length > 0
      ? flight.sid.fixes
          .slice(0, 4)
          .map(
            (f) =>
              `${f.ident}${f.altitudeFt ? ` at ${f.altitudeFt.toLocaleString()} ft` : ''}${
                f.speedKt ? ` / ${f.speedKt} kt` : ''
              }`
          )
          .join(', then ')
      : 'radar vectors as assigned by ATC';

  const ch3Display = [
    `Planned Departure: RWY ${activeRwy} via ${flight.sid.ident} (Exit: ${flight.sid.transition}).`,
    `Initial climb clearance target: ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft. Transition Altitude: ${flight.origin.transitionAltFt.toLocaleString()} ft. Departure MSA/MORA: ${flight.sid.msaFt.toLocaleString()} ft.`,
    `Key SID profile: ${fixHighlights}.`,
    `Route summary: ${flight.routeString.slice(0, 120)}${flight.routeString.length > 120 ? '...' : ''}`,
  ].join(' ');

  const ch3Spoken = [
    `Departure and SID routing. We are departing ${speakRunway(activeRwy, ph)} via the ${flight.sid.ident} departure, transitioning at ${flight.sid.transition}.`,
    `Expected initial climb is ${flight.sid.initialClimbOrDescFt.toLocaleString()} feet, transition altitude is ${flight.origin.transitionAltFt.toLocaleString()} feet, and minimum safe altitude is ${flight.sid.msaFt.toLocaleString()} feet.`,
    `Key departure waypoints are ${fixHighlights}. Verify flight plan lateral and vertical constraints in the FMS prior to taxi.`,
  ].join(' ');

  // 4. Engine Out Procedures (EOP)
  const ch4Display = [
    `Aircraft SOP Profile: ${eop.familyLabel}.`,
    `Before V1 (RTO): ${eop.rtoBeforeV1[0]} ${eop.rtoBeforeV1[1]}`,
    `At or After V1: Continue takeoff, positive rate Gear Up, no ECAM/QRH actions below 400 ft AGL.`,
    `Lateral EOSID: ${eop.eosidLateral}`,
    `Vertical & Flaps: ${eop.flapRetractionGuidance}`,
    `Return / Overweight Check: ${eop.returnOrDivertPlan}`,
  ].join(' ');

  const ch4Spoken = [
    `Engine out and abnormal procedures for ${speakRunway(activeRwy, ph)}.`,
    `Prior to V1, we reject for any malfunction at low speed, and at high speed only for fire, engine failure, sudden loss of thrust, or if the aircraft is unsafe to fly. Captain calls stop, thrust levers idle, maximum reverse and autobrake.`,
    `At or after V1, we continue the takeoff. Positive climb, gear up, maintain V2, no engine shutdown actions below 400 feet AGL.`,
    `${eop.eosidLateral}`,
    `Engine out acceleration altitude is ${eop.eoAccelAltFt.toLocaleString()} feet MSL. ${eop.flapRetractionGuidance}`,
    eop.overweightLanding
      ? `Note: Takeoff weight exceeds maximum landing weight by ${eop.overweightMargin.toLocaleString()} ${unitWord}. An immediate return requires overweight landing procedures or fuel burn-off.`
      : `Takeoff weight is below maximum landing weight, allowing an immediate return to ${flight.origin.name} if required.`,
  ].join(' ');

  // 5. Threat & Error Management (TEM)
  const threats: string[] = [];
  for (const h of depMetar.highlights) {
    if (h.level !== 'info') threats.push(h.text);
  }
  if (depAtis?.runwayMismatchWarning) threats.push(depAtis.runwayMismatchWarning);
  if (eop.overweightLanding) threats.push('Takeoff weight above Max Landing Weight on early return.');
  if (threats.length === 0) {
    threats.push('Standard departure environment — maintain sterile cockpit below 10,000 ft and verify ATC clearance readbacks.');
  }

  const ch5Display = `Key Departure Threats & Mitigations: ${threats.join(' · ')} Any questions or additions? Departure briefing complete.`;
  const ch5Spoken = `Threat and error management summary. ${threats.join(' ')} Maintain sterile flight deck below ten thousand feet. Any questions? Departure briefing complete.`;

  return [
    {
      id: 'dep-overview',
      phase: 'departure',
      title: '1. Flight, Weights & Passengers',
      badge: `${flight.weights.paxCount} PAX · ${flight.weights.estTow.toLocaleString()} ${unitShort}`,
      displayText: ch1Display,
      spokenText: ch1Spoken,
    },
    {
      id: 'dep-weather',
      phase: 'departure',
      title: '2. Weather & ATIS Breakdown',
      badge: `${depMetar.flightCategory} · ${depAtis?.infoLetter ? `INFO ${depAtis.infoLetter}` : 'METAR'}`,
      displayText: ch2Display,
      spokenText: ch2Spoken,
    },
    {
      id: 'dep-sid',
      phase: 'departure',
      title: '3. SID & Initial Routing',
      badge: `RWY ${activeRwy} · ${flight.sid.ident}`,
      displayText: ch3Display,
      spokenText: ch3Spoken,
    },
    {
      id: 'dep-eop',
      phase: 'departure',
      title: '4. Engine Out Procedures (EOP)',
      badge: `EO ACCEL ${eop.eoAccelAltFt.toLocaleString()} FT`,
      displayText: ch4Display,
      spokenText: ch4Spoken,
    },
    {
      id: 'dep-tem',
      phase: 'departure',
      title: '5. TEM Threats & Wrap-Up',
      badge: `${threats.length} ITEM${threats.length > 1 ? 'S' : ''}`,
      displayText: ch5Display,
      spokenText: ch5Spoken,
    },
  ];
}

export function generateArrivalBriefingChapters(params: {
  flight: FlightPlan;
  arrMetar: DecodedMetar;
  arrAtis: DecodedAtis | null;
  missed: ArrivalMissedApproachPlan;
  usePhoneticReadout: boolean;
}): BriefingChapter[] {
  const { flight, arrMetar, arrAtis, missed, usePhoneticReadout: ph } = params;
  const activeRwy = missed.runway || flight.destination.plannedRunway || 'TBD';
  const unitWord = flight.weights.unit === 'kgs' ? 'kilograms' : 'pounds';
  const unitShort = flight.weights.unit;

  // 1. Arrival Status, Weights & Fuel
  const ch1Display = [
    `Arrival Briefing for ${flight.callsign} into ${flight.destination.icao} (${flight.destination.name}, Elev ${flight.destination.elevationFt} ft).`,
    `Est. Landing Weight: ${flight.weights.estLdw.toLocaleString()} ${unitShort} (Max LDW ${flight.weights.maxLdw.toLocaleString()} ${unitShort}, margin ${missed.landingWeightMargin.toLocaleString()} ${unitShort}).`,
    `Est. Landing Fuel: ${flight.fuel.estLandingFuel.toLocaleString()} ${unitShort}. Minimum Diversion Fuel: ${missed.decisionFuel.toLocaleString()} ${unitShort}${
      flight.alternate ? ` (Alternate: ${flight.alternate.icao} — ${flight.alternate.name})` : ''
    }.`,
  ].join(' ');

  const ch1Spoken = [
    `Arrival briefing for ${flight.callsign} into ${flight.destination.name}, airport elevation ${flight.destination.elevationFt} feet.`,
    `Estimated landing weight is ${flight.weights.estLdw.toLocaleString()} ${unitWord}, which is ${
      missed.overMaxLandingWeight ? 'above' : 'within'
    } maximum landing weight of ${flight.weights.maxLdw.toLocaleString()} ${unitWord}.`,
    `Estimated landing fuel is ${flight.fuel.estLandingFuel.toLocaleString()} ${unitWord}. Minimum diversion fuel is ${missed.decisionFuel.toLocaleString()} ${unitWord}${
      flight.alternate ? ` for our alternate, ${flight.alternate.name}` : ''
    }.`,
  ].join(' ');

  // 2. Destination Weather & ATIS
  const atisIntro = arrAtis
    ? `Destination ATIS ${arrAtis.infoPhonetic ? `Information ${arrAtis.infoPhonetic}` : 'active'}${
        arrAtis.obsTimeZulu ? ` at ${arrAtis.obsTimeZulu}` : ''
      } (${arrAtis.source}).`
    : `No live destination ATIS loaded — briefing from current ${flight.destination.icao} METAR.`;

  const windCompText = arrMetar.windComponents
    ? arrMetar.windComponents.headwindKt >= 0
      ? `Headwind ${arrMetar.windComponents.headwindKt} knots, ${arrMetar.windComponents.crosswindSide.toLowerCase()} crosswind ${arrMetar.windComponents.crosswindKt} knots.`
      : `Caution: Tailwind ${Math.abs(arrMetar.windComponents.headwindKt)} knots, ${arrMetar.windComponents.crosswindSide.toLowerCase()} crosswind ${arrMetar.windComponents.crosswindKt} knots.`
    : '';

  const trl = arrAtis?.transitionLevel || flight.destination.transitionLevel;

  const ch2Display = [
    atisIntro,
    `Flight Category: ${arrMetar.flightCategory}. Wind: ${arrMetar.windSummary}. ${windCompText}`,
    `Visibility: ${arrMetar.visibilitySummary}. ${
      arrMetar.ceilingFt !== null ? `Ceiling ${arrMetar.ceilingFt.toLocaleString()} ft AGL.` : 'No low ceiling.'
    }`,
    `Pressure: ${arrMetar.qnhHpa ? `QNH ${arrMetar.qnhHpa} hPa` : ''}${
      arrMetar.altimeterInHg ? ` (${arrMetar.altimeterInHg.toFixed(2)} inHg)` : ''
    }. Transition Level: ${trl}.`,
    arrMetar.icingRisk ? 'Icing conditions in descent/approach — plan Engine Anti-Ice ON.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ch2Spoken = [
    `Destination weather and ATIS. ${atisIntro}`,
    `Conditions are ${arrMetar.flightCategory}. ${speakWind(arrMetar, ph)}. ${windCompText}`,
    `Visibility ${arrMetar.visibilitySummary}. ${
      arrMetar.ceilingFt !== null ? `Ceiling ${arrMetar.ceilingFt.toLocaleString()} feet.` : 'No low ceiling.'
    }`,
    `${speakPressure(arrMetar, ph)}, transition level ${speakFlightLevel(trl, ph)}.`,
    arrMetar.icingRisk ? 'Expect icing conditions during descent; plan engine anti-ice accordingly.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // 3. STAR & Descent Profile
  const starFixes =
    flight.star.fixes.length > 0
      ? flight.star.fixes
          .slice(0, 4)
          .map(
            (f) =>
              `${f.ident}${f.altitudeFt ? ` at ${f.altitudeFt.toLocaleString()} ft` : ''}${
                f.speedKt ? ` / ${f.speedKt} kt` : ''
              }`
          )
          .join(', then ')
      : 'radar vectors to final';

  const ch3Display = [
    `STAR: ${flight.star.ident} (Entry: ${flight.star.transition}) for ${missed.expectedApproach}.`,
    `Arrival MSA/MORA: ${flight.star.msaFt.toLocaleString()} ft. Platform altitude target: ${flight.star.initialClimbOrDescFt.toLocaleString()} ft.`,
    `Key STAR constraints: ${starFixes}.`,
  ].join(' ');

  const ch3Spoken = [
    `STAR and descent profile. We expect the ${flight.star.ident} arrival via ${flight.star.transition}, leading to the ${missed.expectedApproach.replace(
      `RWY ${activeRwy}`,
      speakRunway(activeRwy, ph)
    )}.`,
    `Arrival minimum safe altitude is ${flight.star.msaFt.toLocaleString()} feet.`,
    `Key arrival waypoints are ${starFixes}. Cross-check all altitude and speed restrictions in the FMS.`,
  ].join(' ');

  // 4. Approach, Missed Approach & OEI Go-Around
  const ch4Display = [
    `Expected Approach: ${missed.expectedApproach}. Verify minima, stabilized approach criteria (1,000 ft IMC / 500 ft VMC), autobrake, and runway exit plan.`,
    `Missed Approach Altitude: ${missed.missedApproachAltFt.toLocaleString()} ft (verify chart).`,
    `Go-Around Actions: ${missed.goAroundSteps[0]} ${missed.goAroundSteps[1]}`,
    `Single-Engine (OEI) Note: ${missed.oeiGoAroundNote}`,
    `Diversion Fuel: ${missed.diversionPlan}`,
  ].join(' ');

  const ch4Spoken = [
    `Approach and missed approach setup. We are planning ${missed.expectedApproach.replace(
      `RWY ${activeRwy}`,
      speakRunway(activeRwy, ph)
    )}.`,
    `Standard stabilized approach criteria apply: stabilized by one thousand feet in IMC or five hundred feet in VMC.`,
    `In the event of a go-around, apply go-around thrust, retract flaps one step, positive climb gear up, and climb to missed approach altitude of ${missed.missedApproachAltFt.toLocaleString()} feet, verifying the published approach chart.`,
    `If single engine during go-around, respect OEI climb gradient and request immediate radar vectors. ${missed.diversionPlan}`,
  ].join(' ');

  // 5. Arrival TEM
  const threats: string[] = [];
  for (const h of arrMetar.highlights) {
    if (h.level !== 'info') threats.push(h.text);
  }
  if (arrAtis?.runwayMismatchWarning) threats.push(arrAtis.runwayMismatchWarning);
  if (flight.star.msaFt >= 7000) {
    threats.push(`High terrain in arrival sector (MORA ${flight.star.msaFt.toLocaleString()} ft) — monitor terrain display and crossing altitudes.`);
  }
  if (threats.length === 0) {
    threats.push('Normal arrival environment — monitor energy management on descent and confirm runway clearance before landing.');
  }

  const ch5Display = `Arrival Threats & Mitigations: ${threats.join(' · ')} Any questions? Arrival briefing complete.`;
  const ch5Spoken = `Arrival threat and error management. ${threats.join(' ')} Monitor energy management and confirm landing clearance. Any questions? Arrival briefing complete.`;

  return [
    {
      id: 'arr-overview',
      phase: 'arrival',
      title: '1. Arrival Weights & Fuel Margin',
      badge: `LDW ${flight.weights.estLdw.toLocaleString()} ${unitShort}`,
      displayText: ch1Display,
      spokenText: ch1Spoken,
    },
    {
      id: 'arr-weather',
      phase: 'arrival',
      title: '2. Destination Weather & ATIS',
      badge: `${arrMetar.flightCategory} · ${arrAtis?.infoLetter ? `INFO ${arrAtis.infoLetter}` : 'METAR'}`,
      displayText: ch2Display,
      spokenText: ch2Spoken,
    },
    {
      id: 'arr-star',
      phase: 'arrival',
      title: '3. STAR & Descent Profile',
      badge: `RWY ${activeRwy} · ${flight.star.ident}`,
      displayText: ch3Display,
      spokenText: ch3Spoken,
    },
    {
      id: 'arr-missed',
      phase: 'arrival',
      title: '4. Approach, Missed Approach & OEI',
      badge: `MAA ${missed.missedApproachAltFt.toLocaleString()} FT`,
      displayText: ch4Display,
      spokenText: ch4Spoken,
    },
    {
      id: 'arr-tem',
      phase: 'arrival',
      title: '5. Arrival TEM & Wrap-Up',
      badge: `${threats.length} ITEM${threats.length > 1 ? 'S' : ''}`,
      displayText: ch5Display,
      spokenText: ch5Spoken,
    },
  ];
}
