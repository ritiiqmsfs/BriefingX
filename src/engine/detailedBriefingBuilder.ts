import type {
  ApproachMinimaConfig,
  ArrivalMissedApproachPlan,
  ArrivalOpsPlan,
  DecodedAtis,
  DecodedMetar,
  DepartureOpsPlan,
  EngineOutPlan,
  FlightPlan,
  ProcedureFix,
  ThreatItem,
} from '../types/aviation';
import type { NavSection } from '../components/OverviewView';
import { computeAircraftBalance } from './aircraftProfiles';
import { hasMetarPrecipitation } from './temEngine';

export interface BriefingChip {
  label: string;
  value: string;
  tone?: 'default' | 'accent' | 'ok' | 'warn' | 'danger';
}

export interface BriefingBullet {
  label: string;
  text: string;
  tone?: 'default' | 'ok' | 'warn' | 'danger';
}

export interface DetailedBriefingSection {
  stepKey: string;
  idx: string;
  title: string;
  target: NavSection;
  targetLabel: string;
  chips: BriefingChip[];
  bullets: BriefingBullet[];
}

export interface DetailedBriefingInput {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  depRunway: string;
  arrRunway: string;
  depMetar: DecodedMetar;
  arrMetar: DecodedMetar;
  depAtis: DecodedAtis | null;
  arrAtis: DecodedAtis | null;
  eop: EngineOutPlan;
  missed: ArrivalMissedApproachPlan;
  depOps: DepartureOpsPlan;
  arrOps: ArrivalOpsPlan;
  approachMinima: ApproachMinimaConfig;
  missedApproachAltFt: number;
  missedApproachRouteNotes: string;
  threats: ThreatItem[];
  mitigatedIds: Record<string, boolean>;
}

function normRwy(rwy: string): string {
  return (rwy || '').trim().toUpperCase().replace(/^0(?=\d)/, '');
}

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatBufferMin(fuelVal: number, avgFlow: number): string {
  if (!avgFlow || avgFlow <= 0 || fuelVal <= 0) return '0 min';
  return `+${Math.round((fuelVal / avgFlow) * 60)} min`;
}

function formatWindLine(metar: DecodedMetar): string {
  const comp = metar.windComponents;
  if (!comp) return metar.windSummary;
  const hwPart =
    comp.headwindKt >= 0 ? `HW ${comp.headwindKt} kt` : `TW ${Math.abs(comp.headwindKt)} kt`;
  const xwPart =
    comp.crosswindKt > 0
      ? `XW ${comp.crosswindKt} kt ${comp.crosswindSide}`
      : 'XW 0 kt';
  return `${metar.windSummary} (${hwPart}, ${xwPart})`;
}

function formatConstraintsSummary(fixes: ProcedureFix[], procLabel: 'SID' | 'STAR'): string {
  const constrained = fixes.filter((f) => f.altRestriction || f.speedRestriction);
  if (constrained.length === 0) {
    return `No published ${procLabel} altitude/speed restrictions in OFP — follow FMS profile & ATC clearances.`;
  }
  const top = constrained.slice(0, 6).map((f) => {
    const parts = [f.altRestriction, f.speedRestriction].filter(Boolean).join(' / ');
    return `${f.ident} (${parts})`;
  });
  const suffix = constrained.length > 6 ? ` (+${constrained.length - 6} more)` : '';
  return `${top.join(' · ')}${suffix}`;
}

function buildThreatBullets(
  threats: ThreatItem[],
  mitigatedIds: Record<string, boolean>
): BriefingBullet[] {
  if (threats.length === 0) {
    return [
      {
        label: 'Status',
        text: 'No elevated automated threats detected — maintain standard PF/PM cross-check and vigilance.',
        tone: 'ok',
      },
    ];
  }
  return threats.map((t) => {
    const done = Boolean(mitigatedIds[t.id]);
    return {
      label: `${t.category}${done ? ' ✓' : ''}`,
      text: `${t.threat} — Mitigation: ${t.mitigation}`,
      tone: done ? 'ok' : t.severity === 'high' ? 'danger' : t.severity === 'moderate' ? 'warn' : 'default',
    };
  });
}

function getRtoBullet(eop: EngineOutPlan): string {
  if (eop.aircraftFamily === 'AIRBUS_FBW') {
    return 'Below 100 kt: reject for any ECAM/unsafe condition. 100 kt to V1: reject ONLY for Fire, Engine Failure, Sudden Thrust Loss, Reverser Unlocked, Sidestick Fault, or aircraft unsafe ("STOP", IDLE, MAX REV, Autobrake MAX).';
  }
  if (eop.aircraftFamily === 'BOEING_JET') {
    return 'Below 80 kt: reject for any abnormal/caution. 80 kt to V1: reject ONLY for Fire, Engine Failure, Predictive Windshear, or aircraft unsafe ("REJECT", IDLE, A/T OFF, RTO Autobrake & Speedbrake, MAX REV).';
  }
  return 'Low speed: reject for any abnormal/directional issue. High speed up to V1: reject ONLY for Fire, Engine Failure, or aircraft unsafe (IDLE, max braking/reverse, hold centerline).';
}

function getAfterV1Bullet(eop: EngineOutPlan): string {
  if (eop.aircraftFamily === 'AIRBUS_FBW') {
    return 'Continue takeoff, rudder to center beta target, rotate to SRS (~12.5°), positive climb "GEAR UP", V2 to V2+10 kt; no ECAM engine shutdown/fire PB below 400 ft AGL.';
  }
  if (eop.aircraftFamily === 'BOEING_JET') {
    return 'Continue takeoff, rudder centerline, rotate at VR (~12.5°–13°), positive rate "GEAR UP", hold V2, LNAV/HDG SEL per EOSID; memory items/QRH only above 400 ft AGL.';
  }
  return 'Continue takeoff, counter yaw with rudder, pitch for V2/Vyse, positive rate "GEAR UP", fly EOSID track; memory items & ATC PAN-PAN/MAYDAY above 400 ft AGL.';
}

export function buildDetailedBriefing(input: DetailedBriefingInput): DetailedBriefingSection[] {
  const {
    phase,
    flight,
    depRunway,
    arrRunway,
    depMetar,
    arrMetar,
    depAtis,
    arrAtis,
    eop,
    missed,
    depOps,
    arrOps,
    approachMinima,
    missedApproachAltFt,
    missedApproachRouteNotes,
    threats,
    mitigatedIds,
  } = input;

  const isDep = phase === 'departure';
  const shortUnit = flight.weights.unit === 'kgs' ? 'KG' : 'LB';
  const briefedThreats = threats.filter((t) => mitigatedIds[t.id]).length;
  const highThreats = threats.filter((t) => t.severity === 'high').length;

  if (isDep) {
    const rwy = depRunway || flight.origin.plannedRunway || '--';
    const tlr =
      flight.tlrTakeoff &&
      (!flight.tlrTakeoff.runway || normRwy(flight.tlrTakeoff.runway) === normRwy(rwy))
        ? flight.tlrTakeoff
        : null;
    const surface = tlr ? tlr.surfaceCondition : hasMetarPrecipitation(depMetar) ? 'WET' : 'DRY';
    const rwyLenFt = tlr?.lengthFt || flight.origin.runwayLengthFt;
    const rwyLenM = Math.round(rwyLenFt * 0.3048);

    const balance = computeAircraftBalance({
      aircraftIcao: flight.aircraftIcao,
      unit: flight.weights.unit,
      oew: flight.weights.oew,
      effZfw: flight.weights.estZfw,
      maxZfw: flight.weights.maxZfw,
      effTow: flight.weights.estTow,
      maxTow: flight.weights.maxTow,
    });

    const notams = flight.origin.notams || [];
    const criticalNotams = notams.filter((n) => n.severity === 'high' || n.severity === 'moderate');
    const maxSidMora = flight.sid.fixes.reduce((acc, f) => Math.max(acc, f.moraFt || 0), 0);

    const wxChips: BriefingChip[] = [
      { label: 'RWY', value: `${rwy} · ${rwyLenM.toLocaleString()} m`, tone: 'accent' },
      { label: 'Surface', value: surface, tone: surface === 'DRY' ? 'ok' : 'warn' },
      {
        label: 'Category',
        value: depMetar.flightCategory,
        tone:
          depMetar.flightCategory === 'VFR'
            ? 'ok'
            : depMetar.flightCategory === 'MVFR'
            ? 'accent'
            : depMetar.flightCategory === 'IFR'
            ? 'warn'
            : 'danger',
      },
      { label: 'QNH', value: depMetar.qnhHpa ? `${depMetar.qnhHpa} hPa` : '----' },
    ];
    if (tlr && (tlr.v1 || tlr.vr || tlr.v2)) {
      wxChips.push({
        label: 'TLR V-Speeds',
        value: `${tlr.v1 ?? '--'} / ${tlr.vr ?? '--'} / ${tlr.v2 ?? '--'}`,
        tone: 'accent',
      });
    } else {
      wxChips.push({
        label: 'Extra Fuel',
        value: `${flight.fuel.extraFuel.toLocaleString()} ${shortUnit}`,
        tone: flight.fuel.extraFuel > 0 ? 'ok' : 'default',
      });
    }

    const wxBullets: BriefingBullet[] = [];
    if (depAtis?.runwayMismatchWarning) {
      wxBullets.push({
        label: 'ATIS Mismatch',
        text: depAtis.runwayMismatchWarning,
        tone: 'danger',
      });
    }
    wxBullets.push({
      label: 'Weather & ATIS',
      text: `${depAtis?.infoLetter ? `ATIS Info ${depAtis.infoLetter} (${depAtis.infoPhonetic}) · ` : ''}${formatWindLine(depMetar)} · Vis ${depMetar.visibilitySummary} · ${
        depMetar.ceilingFt !== null
          ? `Ceiling ${depMetar.ceilingFt.toLocaleString()} ft`
          : depMetar.isCavok
          ? 'CAVOK'
          : 'No Ceiling'
      } · OAT ${depMetar.temperatureC ?? '--'}°/${depMetar.dewpointC ?? '--'}°C${
        depMetar.icingRisk ? ' (Anti-Ice advised)' : ''
      }.`,
      tone: depMetar.icingRisk ? 'warn' : 'default',
    });
    wxBullets.push({
      label: tlr ? 'SimBrief TLR' : 'Runway Perf',
      text: tlr
        ? `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface}) · V1 ${tlr.v1 ?? '--'} / VR ${tlr.vr ?? '--'} / V2 ${tlr.v2 ?? '--'} · ${
            tlr.flexTempC !== null
              ? `${tlr.thrustSetting || 'FLEX'} ${tlr.flexTempC}°C`
              : tlr.thrustSetting || depOps.thrustSetting
          }${tlr.flaps ? ` · Flaps ${tlr.flaps}` : ''}${
            tlr.distanceMarginFt !== null
              ? ` · Margin ${tlr.distanceMarginFt >= 0 ? '+' : ''}${Math.round(tlr.distanceMarginFt * 0.3048).toLocaleString()} m`
              : ''
          }${tlr.limitCode ? ` (${tlr.limitCode})` : ''}.`
        : `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface}) · No SimBrief TLR in OFP — cross-check EFB/FMS takeoff speeds, thrust derate & stop margin.`,
      tone: tlr && tlr.distanceMarginFt !== null && tlr.distanceMarginFt * 0.3048 < 300 ? 'danger' : 'default',
    });
    wxBullets.push({
      label: 'Fuel & Balance',
      text: `Block ${flight.fuel.blockFuel.toLocaleString()} ${shortUnit} (Min T/O ${flight.fuel.minTakeoffFuel.toLocaleString()} · Extra ${flight.fuel.extraFuel.toLocaleString()} / ${formatBufferMin(flight.fuel.extraFuel, flight.fuel.avgFuelFlow)}) · TOW ${flight.weights.estTow.toLocaleString()} / MTOW ${flight.weights.maxTow.toLocaleString()} · MACTOW ${balance.towCg.toFixed(1)}% · ${balance.trimShortTitle} ${balance.trimLabel}.`,
      tone: flight.weights.estTow > flight.weights.maxTow ? 'danger' : 'default',
    });
    if (criticalNotams.length > 0) {
      wxBullets.push({
        label: 'Airport NOTAMs',
        text: criticalNotams
          .slice(0, 3)
          .map((n) => `[${n.category}] ${n.headline}`)
          .join(' · '),
        tone: criticalNotams.some((n) => n.severity === 'high') ? 'danger' : 'warn',
      });
    }
    if (flight.remarks.length > 0) {
      wxBullets.push({
        label: 'Dispatch RMK',
        text: flight.remarks.slice(0, 2).join(' · '),
      });
    }

    const enr = flight.enrouteWeather;
    const sidBullets: BriefingBullet[] = [
      {
        label: 'Departure Route',
        text: `${flight.origin.icao} RWY ${rwy} via ${flight.sid.ident} (Transition ${flight.sid.transition}) · ${flight.sid.fixes.length} procedure ${flight.sid.fixes.length === 1 ? 'waypoint' : 'waypoints'}.`,
      },
      {
        label: 'Altitudes & MSA',
        text: `Initial Stop Altitude ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft (verify FCU/MCP & clearance) · Transition Altitude ${flight.origin.transitionAltFt.toLocaleString()} ft · Sector MSA ${flight.sid.msaFt.toLocaleString()} ft${
          maxSidMora > 0 ? ` (Max MORA ${maxSidMora.toLocaleString()} ft)` : ''
        }.`,
      },
      {
        label: 'Constraints',
        text: formatConstraintsSummary(flight.sid.fixes, 'SID'),
      },
      {
        label: 'Enroute Profile',
        text: enr
          ? `${flight.routeDistanceNm} NM · ETE ${formatDuration(flight.estTimeEnrouteMin)} · ${flight.cruiseFl} · Avg Wind ${
              enr.avgWindCompKt >= 0 ? `TLW +${enr.avgWindCompKt} kt` : `HDW ${Math.abs(enr.avgWindCompKt)} kt`
            }${enr.avgTempDevC !== null ? ` · ISA ${enr.avgTempDevC >= 0 ? '+' : ''}${enr.avgTempDevC}°C` : ''}${
              enr.tropopauseFt ? ` · Tropo FL${Math.round(enr.tropopauseFt / 100)}` : ''
            }${enr.stepClimbs && enr.stepClimbs !== 'None' ? ` · Steps: ${enr.stepClimbs}` : ''}.`
          : `${flight.routeDistanceNm} NM · ETE ${formatDuration(flight.estTimeEnrouteMin)} · Cruise ${flight.cruiseFl} · Cost Index ${flight.costIndex}.`,
      },
    ];

    const opsBullets: BriefingBullet[] = [
      {
        label: 'Thrust & Climb',
        text: `Takeoff Thrust: ${depOps.thrustSetting} · Noise Abatement: ${depOps.noiseAbatement} · Automation: ${depOps.automationLevel}.`,
      },
      {
        label: 'Taxi & Hotspots',
        text: depOps.taxiRouteHotspots.trim()
          ? depOps.taxiRouteHotspots.trim()
          : 'Follow ATC progressive/published taxi routing; cross-check airport chart for runway crossings and active hotspots.',
      },
      {
        label: 'Special Ops',
        text:
          depOps.specialProcedures.length > 0
            ? `Active non-standard procedures: ${depOps.specialProcedures.join(', ')}.`
            : 'Normal departure configuration — no non-standard procedures selected.',
        tone: depOps.specialProcedures.length > 0 ? 'warn' : 'default',
      },
    ];

    const eopBullets: BriefingBullet[] = [
      { label: 'Before V1 (RTO)', text: getRtoBullet(eop) },
      { label: 'At / After V1', text: getAfterV1Bullet(eop) },
      { label: 'EOSID & Lateral', text: eop.eosidLateral },
      { label: 'Accel & Flaps', text: eop.flapRetractionGuidance },
      {
        label: 'Return / MLW',
        text: eop.returnOrDivertPlan,
        tone: eop.overweightLanding ? 'danger' : 'ok',
      },
    ];

    return [
      {
        stepKey: 'dep-wx',
        idx: '01',
        title: `Weather, Runway & Fuel Buffer (${flight.origin.icao})`,
        target: 'weather',
        targetLabel: 'Open WX',
        chips: wxChips,
        bullets: wxBullets,
      },
      {
        stepKey: 'dep-sid',
        idx: '02',
        title: `Runway, SID & Safe Altitudes (${flight.sid.ident})`,
        target: 'procedures',
        targetLabel: 'Open SID',
        chips: [
          { label: 'SID', value: flight.sid.ident, tone: 'accent' },
          { label: 'Init Stop', value: `${flight.sid.initialClimbOrDescFt.toLocaleString()} ft`, tone: 'accent' },
          { label: 'TA', value: `${flight.origin.transitionAltFt.toLocaleString()} ft` },
          { label: 'MSA', value: `${flight.sid.msaFt.toLocaleString()} ft` },
          { label: 'Cruise', value: flight.cruiseFl },
        ],
        bullets: sidBullets,
      },
      {
        stepKey: 'dep-ops',
        idx: '03',
        title: 'Taxi-Out, Automation & Special Ops',
        target: 'ops',
        targetLabel: 'Open Ops',
        chips: [
          { label: 'Thrust', value: depOps.thrustSetting, tone: 'accent' },
          { label: 'NADP', value: depOps.noiseAbatement },
          { label: 'Automation', value: depOps.automationLevel },
          {
            label: 'Special',
            value: depOps.specialProcedures.length > 0 ? `${depOps.specialProcedures.length} ACTIVE` : 'NONE',
            tone: depOps.specialProcedures.length > 0 ? 'warn' : 'ok',
          },
        ],
        bullets: opsBullets,
      },
      {
        stepKey: 'dep-eop',
        idx: '04',
        title: 'RTO, Engine Out & Return Plan',
        target: 'eop',
        targetLabel: 'Open EOP',
        chips: [
          { label: 'SOP', value: eop.familyLabel },
          { label: 'EO Accel', value: `${eop.eoAccelAltFt.toLocaleString()} ft`, tone: 'warn' },
          { label: 'Safe MSA', value: `${eop.msaFt.toLocaleString()} ft` },
          {
            label: 'Return',
            value: eop.overweightLanding ? 'OVERWEIGHT' : 'WITHIN MLW',
            tone: eop.overweightLanding ? 'danger' : 'ok',
          },
        ],
        bullets: eopBullets,
      },
      {
        stepKey: 'dep-tem',
        idx: '05',
        title: 'Threats & Mitigation (TEM)',
        target: 'ops',
        targetLabel: 'Open TEM',
        chips: [
          {
            label: 'Reviewed',
            value: `${briefedThreats} / ${threats.length}`,
            tone: briefedThreats === threats.length ? 'ok' : 'accent',
          },
          {
            label: 'High Priority',
            value: String(highThreats),
            tone: highThreats > 0 ? 'danger' : 'ok',
          },
        ],
        bullets: buildThreatBullets(threats, mitigatedIds),
      },
    ];
  }

  // ================= ARRIVAL DETAILED BRIEFING =================
  const rwy = arrRunway || flight.destination.plannedRunway || '--';
  const tlr =
    flight.tlrLanding &&
    (!flight.tlrLanding.runway || normRwy(flight.tlrLanding.runway) === normRwy(rwy))
      ? flight.tlrLanding
      : null;
  const surface = tlr ? tlr.surfaceCondition : hasMetarPrecipitation(arrMetar) ? 'WET' : 'DRY';
  const rwyLenFt = tlr?.lengthFt || flight.destination.runwayLengthFt;
  const rwyLenM = Math.round(rwyLenFt * 0.3048);

  const notams = flight.destination.notams || [];
  const criticalNotams = notams.filter((n) => n.severity === 'high' || n.severity === 'moderate');
  const maxStarMora = flight.star.fixes.reduce((acc, f) => Math.max(acc, f.moraFt || 0), 0);
  const trl = arrAtis?.transitionLevel || flight.destination.transitionLevel;
  const holdMargin = flight.fuel.estLandingFuel - missed.decisionFuel;

  const arrWxChips: BriefingChip[] = [
    { label: 'RWY', value: `${rwy} · ${rwyLenM.toLocaleString()} m`, tone: 'accent' },
    { label: 'Surface', value: surface, tone: surface === 'DRY' ? 'ok' : 'warn' },
    {
      label: 'Category',
      value: arrMetar.flightCategory,
      tone:
        arrMetar.flightCategory === 'VFR'
          ? 'ok'
          : arrMetar.flightCategory === 'MVFR'
          ? 'accent'
          : arrMetar.flightCategory === 'IFR'
          ? 'warn'
          : 'danger',
    },
    { label: 'QNH', value: arrMetar.qnhHpa ? `${arrMetar.qnhHpa} hPa` : '----' },
  ];
  if (tlr?.vref) {
    arrWxChips.push({ label: 'TLR VREF', value: `${tlr.vref} kt`, tone: 'accent' });
  }

  const arrWxBullets: BriefingBullet[] = [];
  if (arrAtis?.runwayMismatchWarning) {
    arrWxBullets.push({
      label: 'ATIS Mismatch',
      text: arrAtis.runwayMismatchWarning,
      tone: 'danger',
    });
  }
  arrWxBullets.push({
    label: 'Weather & ATIS',
    text: `${arrAtis?.infoLetter ? `ATIS Info ${arrAtis.infoLetter} (${arrAtis.infoPhonetic}) · ` : ''}${formatWindLine(arrMetar)} · Vis ${arrMetar.visibilitySummary} · ${
      arrMetar.ceilingFt !== null
        ? `Ceiling ${arrMetar.ceilingFt.toLocaleString()} ft`
        : arrMetar.isCavok
        ? 'CAVOK'
        : 'No Ceiling'
    } · OAT ${arrMetar.temperatureC ?? '--'}°/${arrMetar.dewpointC ?? '--'}°C${
      arrMetar.icingRisk ? ' (Anti-Ice advised)' : ''
    }.`,
    tone: arrMetar.icingRisk ? 'warn' : 'default',
  });
  arrWxBullets.push({
    label: tlr ? 'SimBrief TLR' : 'Landing Perf',
    text: tlr
      ? `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface})${tlr.vref ? ` · VREF ${tlr.vref} kt` : ''}${
          tlr.flaps ? ` · Flaps ${tlr.flaps}` : ''
        }${tlr.brakeSetting ? ` · Brake ${tlr.brakeSetting}` : ''}${
          tlr.factoredDistFt !== null
            ? ` · Factored LDR ${Math.round(tlr.factoredDistFt * 0.3048).toLocaleString()} m`
            : ''
        }${
          tlr.distanceMarginFt !== null
            ? ` · Margin ${tlr.distanceMarginFt >= 0 ? '+' : ''}${Math.round(tlr.distanceMarginFt * 0.3048).toLocaleString()} m`
            : ''
        }.`
      : `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface}) · Est. LDW ${flight.weights.estLdw.toLocaleString()} / MLW ${flight.weights.maxLdw.toLocaleString()} ${shortUnit} — verify factored landing distance.`,
    tone:
      (tlr && tlr.distanceMarginFt !== null && tlr.distanceMarginFt * 0.3048 < 300) ||
      flight.weights.estLdw > flight.weights.maxLdw
        ? 'danger'
        : 'default',
  });
  if (criticalNotams.length > 0) {
    arrWxBullets.push({
      label: 'Airport NOTAMs',
      text: criticalNotams
        .slice(0, 3)
        .map((n) => `[${n.category}] ${n.headline}`)
        .join(' · '),
      tone: criticalNotams.some((n) => n.severity === 'high') ? 'danger' : 'warn',
    });
  }
  if (flight.remarks.length > 0) {
    arrWxBullets.push({
      label: 'Dispatch RMK',
      text: flight.remarks.slice(0, 2).join(' · '),
    });
  }

  const starBullets: BriefingBullet[] = [
    {
      label: 'Arrival Route',
      text: `${flight.destination.icao} RWY ${rwy} via ${flight.star.ident} (Transition ${flight.star.transition}) · ${flight.star.fixes.length} procedure ${flight.star.fixes.length === 1 ? 'waypoint' : 'waypoints'}.`,
    },
    {
      label: 'Approach & Minima',
      text: `${approachMinima.approachType} · Minima ${approachMinima.minimaType} ${approachMinima.minimaFt.toLocaleString()} ft MSL · ${approachMinima.visMinLabel}.`,
    },
    {
      label: 'TRL & Terrain',
      text: `Transition Level ${trl} (set QNH ${arrMetar.qnhHpa ?? '----'} hPa passing TRL) · Sector MSA ${flight.star.msaFt.toLocaleString()} ft${
        maxStarMora > 0 ? ` (Max MORA ${maxStarMora.toLocaleString()} ft)` : ''
      }.`,
    },
    {
      label: 'Constraints',
      text: formatConstraintsSummary(flight.star.fixes, 'STAR'),
    },
  ];

  const arrOpsBullets: BriefingBullet[] = [
    {
      label: 'Landing Config',
      text: `Flaps ${arrOps.flapsSetting} · Autobrake ${arrOps.autobrake} · Reverse Thrust: ${arrOps.reverseThrust} · Guidance: ${arrOps.automationGuidance}.`,
    },
    {
      label: 'Vacate & Taxi-In',
      text: `Planned Vacate: ${arrOps.plannedVacate}${
        arrOps.taxiInGateHotspots.trim()
          ? ` · Taxi-In / Gate: ${arrOps.taxiInGateHotspots.trim()}`
          : ' · Verify chart taxiways, runway crossings & gate assignment.'
      }`,
    },
    {
      label: 'Special Ops',
      text:
        arrOps.specialProcedures.length > 0
          ? `Active arrival procedures: ${arrOps.specialProcedures.join(', ')}.`
          : 'Normal arrival configuration — no non-standard procedures selected.',
      tone: arrOps.specialProcedures.length > 0 ? 'warn' : 'default',
    },
  ];

  const gaBullets: BriefingBullet[] = [
    {
      label: 'Stabilized Gates',
      text: 'IMC 1,000 ft AGL / VMC 500 ft AGL — landing configuration set, on glidepath & centerline, VAPP stabilized, thrust spooled. Any deviation → mandatory Go-Around.',
    },
    {
      label: 'Missed Approach',
      text: `Set Missed Approach Altitude ${missedApproachAltFt.toLocaleString()} ft MSL once established on glide. ${
        missedApproachRouteNotes.trim()
          ? `Published Routing: ${missedApproachRouteNotes.trim()}`
          : missed.goAroundSteps.slice(0, 2).join(' ')
      }`,
    },
    {
      label: 'OEI Go-Around',
      text: missed.oeiGoAroundNote,
    },
    {
      label: 'Fuel & Holding',
      text: `Est. Landing Fuel ${flight.fuel.estLandingFuel.toLocaleString()} ${shortUnit} vs. Min Diversion ${missed.decisionFuel.toLocaleString()} ${shortUnit} (ALTN ${flight.fuel.alternateFuel.toLocaleString()} + FINRES ${flight.fuel.finalReserveFuel.toLocaleString()}) → Margin ${
        holdMargin >= 0 ? '+' : ''
      }${holdMargin.toLocaleString()} ${shortUnit} (${formatBufferMin(Math.max(0, holdMargin), flight.fuel.avgFuelFlow)}).`,
      tone: holdMargin < 0 ? 'danger' : holdMargin < 500 ? 'warn' : 'ok',
    },
    ...(flight.alternate
      ? [
          {
            label: `Alternate ${flight.alternate.icao}`,
            text: flight.alternate.metarRaw
              ? `${flight.alternate.name} — ${flight.alternate.metarRaw}`
              : `${flight.alternate.name} (RWY ${flight.alternate.plannedRunway || '--'})`,
          },
        ]
      : []),
  ];

  return [
    {
      stepKey: 'arr-wx',
      idx: '01',
      title: `Weather, ATIS & Runway Condition (${flight.destination.icao})`,
      target: 'weather',
      targetLabel: 'Open WX',
      chips: arrWxChips,
      bullets: arrWxBullets,
    },
    {
      stepKey: 'arr-star',
      idx: '02',
      title: `STAR, Approach & Minima (${flight.star.ident})`,
      target: 'procedures',
      targetLabel: 'Open STAR',
      chips: [
        { label: 'STAR', value: flight.star.ident, tone: 'accent' },
        { label: 'Approach', value: approachMinima.approachType, tone: 'accent' },
        { label: approachMinima.minimaType, value: `${approachMinima.minimaFt.toLocaleString()} ft`, tone: 'warn' },
        { label: 'TRL', value: trl },
        { label: 'MSA', value: `${flight.star.msaFt.toLocaleString()} ft` },
      ],
      bullets: starBullets,
    },
    {
      stepKey: 'arr-ops',
      idx: '03',
      title: 'Landing Config, Rollout & Taxi-In',
      target: 'ops',
      targetLabel: 'Open Ops',
      chips: [
        { label: 'Flaps', value: arrOps.flapsSetting, tone: 'accent' },
        { label: 'Autobrake', value: arrOps.autobrake },
        { label: 'Reverse', value: arrOps.reverseThrust },
        { label: 'Vacate', value: arrOps.plannedVacate },
      ],
      bullets: arrOpsBullets,
    },
    {
      stepKey: 'arr-ga',
      idx: '04',
      title: 'Missed Approach & Diversion Fuel',
      target: 'eop',
      targetLabel: 'Open G/A',
      chips: [
        { label: 'MAA', value: `${missedApproachAltFt.toLocaleString()} ft`, tone: 'warn' },
        { label: 'Min Div', value: `${missed.decisionFuel.toLocaleString()} ${shortUnit}` },
        {
          label: 'Hold Margin',
          value: `${holdMargin >= 0 ? '+' : ''}${holdMargin.toLocaleString()} ${shortUnit}`,
          tone: holdMargin < 0 ? 'danger' : holdMargin < 500 ? 'warn' : 'ok',
        },
        ...(flight.alternate ? [{ label: 'ALTN', value: flight.alternate.icao }] : []),
      ],
      bullets: gaBullets,
    },
    {
      stepKey: 'arr-tem',
      idx: '05',
      title: 'Threats & Go-Around Decision (TEM)',
      target: 'ops',
      targetLabel: 'Open TEM',
      chips: [
        {
          label: 'Reviewed',
          value: `${briefedThreats} / ${threats.length}`,
          tone: briefedThreats === threats.length ? 'ok' : 'accent',
        },
        {
          label: 'High Priority',
          value: String(highThreats),
          tone: highThreats > 0 ? 'danger' : 'ok',
        },
      ],
      bullets: buildThreatBullets(threats, mitigatedIds),
    },
  ];
}

export function formatDetailedBriefingAsText(
  phase: 'departure' | 'arrival',
  flight: FlightPlan,
  sections: DetailedBriefingSection[]
): string {
  const header = [
    '==============================================================',
    `BRIEFINGX — ${phase.toUpperCase()} BRIEFING (PF / PM)`,
    `${flight.callsign} · ${flight.origin.icao}/${flight.destination.icao} · ${flight.aircraftName} (${flight.registration}) · AIRAC ${flight.airac}`,
    '==============================================================',
  ];

  const body = sections.flatMap((sec) => {
    const chipLine = sec.chips.map((c) => `${c.label}: ${c.value}`).join(' | ');
    return [
      '',
      `[${sec.idx}] ${sec.title.toUpperCase()}`,
      chipLine,
      ...sec.bullets.map((b) => `  - ${b.label}: ${b.text}`),
    ];
  });

  return [...header, ...body, ''].join('\n');
}
