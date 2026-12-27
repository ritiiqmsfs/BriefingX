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

export type BriefingRole = 'PM' | 'PF' | 'PF / PM';

export interface DetailedBriefingSection {
  stepKey: string;
  idx: string;
  role: BriefingRole;
  title: string;
  isEmergency?: boolean;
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
    comp.crosswindKt > 0 ? `XW ${comp.crosswindKt} kt ${comp.crosswindSide}` : 'XW 0 kt';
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

function estimateStopMarginM(
  phase: 'departure' | 'arrival',
  flight: FlightPlan,
  metar: DecodedMetar,
  rwyLengthM: number,
  surface: 'DRY' | 'WET' | 'CONTAMINATED'
): { marginM: number; requiredM: number } {
  const hw = metar.windComponents?.headwindKt ?? 0;
  const weightRatio =
    phase === 'departure'
      ? flight.weights.maxTow > 0
        ? flight.weights.estTow / flight.weights.maxTow
        : 0.85
      : flight.weights.maxLdw > 0
      ? flight.weights.estLdw / flight.weights.maxLdw
      : 0.85;
  const surfFactor = surface === 'DRY' ? 1.0 : surface === 'WET' ? 1.18 : 1.42;
  const windFactor = hw >= 0 ? Math.max(0.84, 1 - hw * 0.008) : 1 + Math.abs(hw) * 0.025;

  if (phase === 'departure') {
    const baseTorrM = 1350 + weightRatio * 720;
    const asdrM = Math.round((baseTorrM + 360) * windFactor * surfFactor);
    return { marginM: rwyLengthM - asdrM, requiredM: asdrM };
  }
  const baseLdrM = 1100 + weightRatio * 520;
  const factoredLdrM = Math.round(baseLdrM * windFactor * surfFactor * 1.15);
  return { marginM: rwyLengthM - factoredLdrM, requiredM: factoredLdrM };
}

function buildThreatAndMiscBullets(
  threats: ThreatItem[],
  mitigatedIds: Record<string, boolean>,
  miscNotes: string
): BriefingBullet[] {
  const rows: BriefingBullet[] =
    threats.length === 0
      ? [
          {
            label: 'Threats (TEM)',
            text: 'No elevated automated threats detected — maintain standard PF/PM cross-check and vigilance.',
            tone: 'ok',
          },
        ]
      : threats.map((t) => {
          const done = Boolean(mitigatedIds[t.id]);
          return {
            label: `${t.category}${done ? ' ✓' : ''}`,
            text: `${t.threat} — Mitigation: ${t.mitigation}`,
            tone: done
              ? 'ok'
              : t.severity === 'high'
              ? 'danger'
              : t.severity === 'moderate'
              ? 'warn'
              : 'default',
          };
        });

  rows.push({
    label: 'Miscellaneous',
    text: miscNotes.trim()
      ? miscNotes.trim()
      : 'No open MEL/CDL noted — confirm cabin ready, crew coordination & any PF/PM questions.',
  });

  return rows;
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

  if (isDep) {
    const rwy = depRunway || flight.origin.plannedRunway || '--';
    const intersection = depOps.takeoffIntersection.trim() || 'Full Length';
    const tlr =
      flight.tlrTakeoff &&
      (!flight.tlrTakeoff.runway || normRwy(flight.tlrTakeoff.runway) === normRwy(rwy))
        ? flight.tlrTakeoff
        : null;
    const surface = tlr ? tlr.surfaceCondition : hasMetarPrecipitation(depMetar) ? 'WET' : 'DRY';
    const rwyLenFt = tlr?.lengthFt || flight.origin.runwayLengthFt;
    const rwyLenM = Math.round(rwyLenFt * 0.3048);

    const estStop = estimateStopMarginM('departure', flight, depMetar, rwyLenM, surface);
    const stopMarginM =
      tlr && tlr.distanceMarginFt !== null
        ? Math.round(tlr.distanceMarginFt * 0.3048)
        : estStop.marginM;
    const stopMarginSource = tlr && tlr.distanceMarginFt !== null ? 'TLR' : 'est.';
    const stopMarginTone: BriefingChip['tone'] =
      stopMarginM < 250 ? 'danger' : stopMarginM < 600 ? 'warn' : 'ok';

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
    const extraTimeStr = formatBufferMin(flight.fuel.extraFuel, flight.fuel.avgFuelFlow);

    const wxChips: BriefingChip[] = [
      { label: 'T.O. RWY & Int.', value: `${rwy} · ${intersection}`, tone: 'accent' },
      { label: 'Surface / Len', value: `${surface} · ${rwyLenM.toLocaleString()} m`, tone: surface === 'DRY' ? 'ok' : 'warn' },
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
      {
        label: 'RTO Stop Margin',
        value: `${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m (${stopMarginSource})`,
        tone: stopMarginTone,
      },
    ];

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
      label: tlr ? 'SimBrief TLR' : 'Runway & Stop',
      text: tlr
        ? `RWY ${rwy} (${intersection} · ${rwyLenM.toLocaleString()} m, ${surface}) · V1 ${tlr.v1 ?? '--'} / VR ${tlr.vr ?? '--'} / V2 ${tlr.v2 ?? '--'} · ${
            tlr.flexTempC !== null
              ? `${tlr.thrustSetting || 'FLEX'} ${tlr.flexTempC}°C`
              : tlr.thrustSetting || depOps.thrustSetting
          }${tlr.flaps ? ` · Flaps ${tlr.flaps}` : ''} · RTO Stop Margin ${
            stopMarginM >= 0 ? '+' : ''
          }${stopMarginM.toLocaleString()} m (${stopMarginSource})${tlr.limitCode ? ` [${tlr.limitCode}]` : ''}.`
        : `RWY ${rwy} (${intersection} · ${rwyLenM.toLocaleString()} m, ${surface}) · Est. RTO Stop Margin ${
            stopMarginM >= 0 ? '+' : ''
          }${stopMarginM.toLocaleString()} m (ASDR ~${estStop.requiredM.toLocaleString()} m) — cross-check EFB/FMS takeoff speeds.`,
      tone: stopMarginTone === 'danger' ? 'danger' : stopMarginTone === 'warn' ? 'warn' : 'default',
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
    if ((flight.remarks || []).length > 0) {
      wxBullets.push({
        label: 'Dispatch RMK',
        text: flight.remarks.slice(0, 2).join(' · '),
      });
    }

    const enr = flight.enrouteWeather;
    const sidBullets: BriefingBullet[] = [
      {
        label: 'RWY & SID',
        text: `${flight.origin.icao} RWY ${rwy} (${intersection}) via SID ${flight.sid.ident} (Transition ${flight.sid.transition}) · ${flight.sid.fixes.length} procedure ${flight.sid.fixes.length === 1 ? 'waypoint' : 'waypoints'}.`,
      },
      {
        label: '1st Alt & MSA',
        text: `1st Cleared / Stop Altitude ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft (verify FCU/MCP & clearance) · Transition Altitude ${flight.origin.transitionAltFt.toLocaleString()} ft · Climb MSA ${flight.sid.msaFt.toLocaleString()} ft${
          maxSidMora > 0 ? ` / Max MORA ${maxSidMora.toLocaleString()} ft` : ''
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

    const towMargin = flight.weights.maxTow - flight.weights.estTow;
    const zfwMargin = flight.weights.maxZfw - flight.weights.estZfw;
    const loadBullets: BriefingBullet[] = [
      {
        label: 'PAX & Payload',
        text: `${flight.weights.paxCount} PAX · Bags ${flight.weights.bagCount} (${flight.weights.bagWeightTotal.toLocaleString()} ${shortUnit}) · Cargo ${flight.weights.cargoWeight.toLocaleString()} ${shortUnit} · Total Payload ${flight.weights.payloadTotal.toLocaleString()} ${shortUnit}.`,
      },
      {
        label: 'Weights & Limits',
        text: `ZFW ${flight.weights.estZfw.toLocaleString()} / ${flight.weights.maxZfw.toLocaleString()} (${zfwMargin >= 0 ? '+' : ''}${zfwMargin.toLocaleString()}) · TOW ${flight.weights.estTow.toLocaleString()} / MTOW ${flight.weights.maxTow.toLocaleString()} (${towMargin >= 0 ? '+' : ''}${towMargin.toLocaleString()}) · Est. LDW ${flight.weights.estLdw.toLocaleString()} / MLW ${flight.weights.maxLdw.toLocaleString()} ${shortUnit}.`,
        tone: towMargin < 0 || zfwMargin < 0 ? 'danger' : 'ok',
      },
      {
        label: 'CG & Trim',
        text: `MACZFW ${balance.zfwCg.toFixed(1)}% · MACTOW ${balance.towCg.toFixed(1)}% · ${balance.trimShortTitle} ${balance.trimLabel} (verify against Final Loadsheet & FMS).`,
      },
      {
        label: 'Extra Fuel & Time',
        text: `Block ${flight.fuel.blockFuel.toLocaleString()} ${shortUnit} (Taxi ${flight.fuel.taxiFuel.toLocaleString()} · Trip ${flight.fuel.tripFuel.toLocaleString()} · Min T/O ${flight.fuel.minTakeoffFuel.toLocaleString()}) · Extra Fuel ${flight.fuel.extraFuel.toLocaleString()} ${shortUnit} (${extraTimeStr}).`,
        tone: flight.fuel.extraFuel > 0 ? 'ok' : 'default',
      },
    ];

    const eopBullets: BriefingBullet[] = [
      {
        label: 'RTO Stop Margin',
        text: `RWY ${rwy} (${intersection} · ${surface}): ${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m stop margin (${stopMarginSource}).`,
        tone: stopMarginTone === 'danger' ? 'danger' : stopMarginTone === 'warn' ? 'warn' : 'ok',
      },
      { label: 'Before V1 (RTO)', text: getRtoBullet(eop) },
      { label: 'At / After V1', text: getAfterV1Bullet(eop) },
      { label: 'EOSID', text: eop.eosidLateral },
      { label: 'Accel & Flaps', text: eop.flapRetractionGuidance },
      {
        label: 'Return / Divert',
        text: eop.returnOrDivertPlan,
        tone: eop.overweightLanding ? 'danger' : 'ok',
      },
    ];

    const opsAndTemBullets: BriefingBullet[] = [
      {
        label: 'Taxi Hotspots',
        text: depOps.taxiRouteHotspots.trim()
          ? depOps.taxiRouteHotspots.trim()
          : `Taxi to RWY ${rwy} (${intersection}) per ATC clearance; cross-check airport chart for runway crossings & published hotspots.`,
      },
      {
        label: 'Thrust & Auto',
        text: `Takeoff Thrust: ${depOps.thrustSetting} · Noise Abatement: ${depOps.noiseAbatement} · Automation: ${depOps.automationLevel}.`,
      },
      {
        label: 'Special Ops',
        text:
          depOps.specialProcedures.length > 0
            ? depOps.specialProcedures.join(' · ')
            : 'None — standard departure environment.',
        tone: depOps.specialProcedures.length > 0 ? 'warn' : 'default',
      },
      {
        label: 'Non-Standard',
        text:
          depOps.nonStandardOps.length > 0
            ? depOps.nonStandardOps.join(' · ')
            : 'None — standard SOP configuration.',
        tone: depOps.nonStandardOps.length > 0 ? 'warn' : 'default',
      },
      ...buildThreatAndMiscBullets(threats, mitigatedIds, depOps.miscellaneousNotes),
    ];

    return [
      {
        stepKey: 'dep-wx',
        idx: '01',
        role: 'PM',
        title: `Weather, ATIS & Runway Performance (${flight.origin.icao})`,
        target: 'weather',
        targetLabel: 'Open WX & RWY',
        chips: wxChips,
        bullets: wxBullets,
      },
      {
        stepKey: 'dep-sid',
        idx: '02',
        role: 'PM',
        title: `SID, 1st Cleared Alt, MSA/MORA & Enroute (${flight.sid.ident})`,
        target: 'procedures',
        targetLabel: 'Open SID',
        chips: [
          { label: 'SID', value: flight.sid.ident, tone: 'accent' },
          { label: '1st Cleared Alt', value: `${flight.sid.initialClimbOrDescFt.toLocaleString()} ft`, tone: 'accent' },
          { label: 'TA', value: `${flight.origin.transitionAltFt.toLocaleString()} ft` },
          {
            label: 'MSA / MORA',
            value:
              maxSidMora > flight.sid.msaFt
                ? `${flight.sid.msaFt.toLocaleString()} / ${maxSidMora.toLocaleString()} ft`
                : `${flight.sid.msaFt.toLocaleString()} ft`,
          },
          { label: 'Cruise', value: flight.cruiseFl },
        ],
        bullets: sidBullets,
      },
      {
        stepKey: 'dep-load',
        idx: '03',
        role: 'PM',
        title: 'Loadsheet, Balance & Extra Fuel / Time',
        target: 'weights',
        targetLabel: 'Open Load & Fuel',
        chips: [
          {
            label: 'Est. TOW',
            value: `${flight.weights.estTow.toLocaleString()} ${shortUnit}`,
            tone: towMargin < 0 ? 'danger' : 'accent',
          },
          { label: 'MACTOW / Trim', value: `${balance.towCg.toFixed(1)}% · ${balance.trimCompact}` },
          { label: 'Block Fuel', value: `${flight.fuel.blockFuel.toLocaleString()} ${shortUnit}` },
          {
            label: 'Extra Fuel & Time',
            value: `${flight.fuel.extraFuel.toLocaleString()} ${shortUnit} (${extraTimeStr})`,
            tone: flight.fuel.extraFuel > 0 ? 'ok' : 'default',
          },
        ],
        bullets: loadBullets,
      },
      {
        stepKey: 'dep-eop',
        idx: '04',
        role: 'PF',
        isEmergency: true,
        title: 'Take Off Emergency Briefing (RTO, EOSID & Return)',
        target: 'eop',
        targetLabel: 'Open Emergency',
        chips: [
          {
            label: 'RTO Stop Margin',
            value: `${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m (${stopMarginSource})`,
            tone: stopMarginTone,
          },
          { label: 'EO Accel', value: `${eop.eoAccelAltFt.toLocaleString()} ft`, tone: 'warn' },
          { label: 'Safe MSA', value: `${eop.msaFt.toLocaleString()} ft` },
          {
            label: 'Return / Divert',
            value: eop.overweightLanding ? 'OVERWEIGHT' : 'WITHIN MLW',
            tone: eop.overweightLanding ? 'danger' : 'ok',
          },
        ],
        bullets: eopBullets,
      },
      {
        stepKey: 'dep-ops',
        idx: '05',
        role: 'PF / PM',
        title: 'Taxi, Automation, Special / Non-Standard Ops, TEM & Misc',
        target: 'ops',
        targetLabel: 'Open Ops & TEM',
        chips: [
          { label: 'Thrust / NADP', value: `${depOps.thrustSetting} · ${depOps.noiseAbatement}`, tone: 'accent' },
          {
            label: 'Special / Non-Std',
            value:
              depOps.specialProcedures.length + depOps.nonStandardOps.length > 0
                ? `${depOps.specialProcedures.length + depOps.nonStandardOps.length} ACTIVE`
                : 'STANDARD',
            tone: depOps.specialProcedures.length + depOps.nonStandardOps.length > 0 ? 'warn' : 'ok',
          },
          {
            label: 'TEM Reviewed',
            value: `${briefedThreats} / ${threats.length}`,
            tone: briefedThreats === threats.length ? 'ok' : 'accent',
          },
          {
            label: 'Miscellaneous',
            value: depOps.miscellaneousNotes.trim() ? 'NOTE SET' : 'STANDARD',
          },
        ],
        bullets: opsAndTemBullets,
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

  const estStop = estimateStopMarginM('arrival', flight, arrMetar, rwyLenM, surface);
  const stopMarginM =
    tlr && tlr.distanceMarginFt !== null
      ? Math.round(tlr.distanceMarginFt * 0.3048)
      : estStop.marginM;
  const stopMarginSource = tlr && tlr.distanceMarginFt !== null ? 'TLR' : 'est.';
  const stopMarginTone: BriefingChip['tone'] =
    stopMarginM < 250 ? 'danger' : stopMarginM < 600 ? 'warn' : 'ok';

  const notams = flight.destination.notams || [];
  const criticalNotams = notams.filter((n) => n.severity === 'high' || n.severity === 'moderate');
  const maxStarMora = flight.star.fixes.reduce((acc, f) => Math.max(acc, f.moraFt || 0), 0);
  const trl = arrAtis?.transitionLevel || flight.destination.transitionLevel;
  const holdMargin = flight.fuel.estLandingFuel - missed.decisionFuel;
  const extraDestTimeStr = formatBufferMin(Math.max(0, holdMargin), flight.fuel.avgFuelFlow);
  const ldwMargin = flight.weights.maxLdw - flight.weights.estLdw;

  const arrWxChips: BriefingChip[] = [
    { label: 'RWY & Len', value: `${rwy} · ${rwyLenM.toLocaleString()} m`, tone: 'accent' },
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
    {
      label: 'Stop Margin',
      value: `${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m (${stopMarginSource})`,
      tone: stopMarginTone,
    },
  ];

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
    label: tlr ? 'SimBrief TLR' : 'Landing & Stop',
    text: tlr
      ? `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface})${tlr.vref ? ` · VREF ${tlr.vref} kt` : ''}${
          tlr.flaps ? ` · Flaps ${tlr.flaps}` : ''
        }${tlr.brakeSetting ? ` · Brake ${tlr.brakeSetting}` : ''}${
          tlr.factoredDistFt !== null
            ? ` · Factored LDR ${Math.round(tlr.factoredDistFt * 0.3048).toLocaleString()} m`
            : ''
        } · Stop Margin ${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m (${stopMarginSource}).`
      : `RWY ${rwy} (${rwyLenM.toLocaleString()} m, ${surface}) · Est. Factored LDR ~${estStop.requiredM.toLocaleString()} m · Stop Margin ${
          stopMarginM >= 0 ? '+' : ''
        }${stopMarginM.toLocaleString()} m (${stopMarginSource}).`,
    tone: stopMarginTone === 'danger' ? 'danger' : stopMarginTone === 'warn' ? 'warn' : 'default',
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
  if ((flight.remarks || []).length > 0) {
    arrWxBullets.push({
      label: 'Dispatch RMK',
      text: flight.remarks.slice(0, 2).join(' · '),
    });
  }

  const starBullets: BriefingBullet[] = [
    {
      label: 'Arrival / STAR',
      text: `${flight.destination.icao} RWY ${rwy} via STAR ${flight.star.ident} (Transition ${flight.star.transition}) · ${flight.star.fixes.length} procedure ${flight.star.fixes.length === 1 ? 'waypoint' : 'waypoints'}.`,
    },
    {
      label: 'Appr. & Minima',
      text: `RWY ${rwy} ${approachMinima.approachType} · Approach Minimum ${approachMinima.minimaType} ${approachMinima.minimaFt.toLocaleString()} ft MSL · ${approachMinima.visMinLabel}.`,
    },
    {
      label: 'MORA / MSA / TRL',
      text: `Sector MSA ${flight.star.msaFt.toLocaleString()} ft${
        maxStarMora > 0 ? ` / Max MORA ${maxStarMora.toLocaleString()} ft` : ''
      } · Transition Level ${trl} (set QNH ${arrMetar.qnhHpa ?? '----'} hPa passing TRL).`,
    },
    {
      label: 'Constraints',
      text: formatConstraintsSummary(flight.star.fixes, 'STAR'),
    },
  ];

  const arrLoadBullets: BriefingBullet[] = [
    {
      label: 'Landing Weight',
      text: `Est. LDW ${flight.weights.estLdw.toLocaleString()} ${shortUnit} vs. MLW ${flight.weights.maxLdw.toLocaleString()} ${shortUnit} (${
        ldwMargin >= 0
          ? `within limits by +${ldwMargin.toLocaleString()} ${shortUnit}`
          : `OVERWEIGHT by ${Math.abs(ldwMargin).toLocaleString()} ${shortUnit} — review Overweight Landing Procedure`
      }).`,
      tone: ldwMargin < 0 ? 'danger' : 'ok',
    },
    {
      label: 'Extra Fuel & Time',
      text: `Est. Landing Fuel ${flight.fuel.estLandingFuel.toLocaleString()} ${shortUnit} vs. Min Diversion ${missed.decisionFuel.toLocaleString()} ${shortUnit} (ALTN ${flight.fuel.alternateFuel.toLocaleString()} + FINRES ${flight.fuel.finalReserveFuel.toLocaleString()}) → Extra / Holding Margin ${
        holdMargin >= 0 ? '+' : ''
      }${holdMargin.toLocaleString()} ${shortUnit} (${extraDestTimeStr}).`,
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

  const gaBullets: BriefingBullet[] = [
    {
      label: 'Stabilized Gates',
      text: 'IMC 1,000 ft AGL / VMC 500 ft AGL — landing configuration set, on glidepath & centerline, VAPP stabilized, thrust spooled. Any deviation → mandatory Go-Around.',
    },
    {
      label: 'G/A Trajectory',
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
      label: 'Diversion Trigger',
      text: `Commit to diversion to ${flight.alternate?.icao || 'designated alternate'} before fuel reaches Min Diversion (${missed.decisionFuel.toLocaleString()} ${shortUnit}) — declare MINIMUM FUEL / MAYDAY FUEL as required.`,
      tone: holdMargin < 0 ? 'danger' : 'default',
    },
  ];

  const arrOpsAndTemBullets: BriefingBullet[] = [
    {
      label: 'Guidance & Flaps',
      text: `Approach Guidance: ${arrOps.automationGuidance} · Landing Flaps: ${arrOps.flapsSetting}.`,
    },
    {
      label: 'Stop & Braking',
      text: `Stop Margin ${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m (${stopMarginSource}, ${surface}) · Autobrake ${arrOps.autobrake} · Reverse Thrust: ${arrOps.reverseThrust}.`,
      tone: stopMarginTone === 'danger' ? 'danger' : stopMarginTone === 'warn' ? 'warn' : 'default',
    },
    {
      label: 'Exit & Taxi-In',
      text: `Planned RWY Exit: ${arrOps.plannedVacate}${
        arrOps.taxiInGateHotspots.trim()
          ? ` · Taxi-In Hotspots / Gate: ${arrOps.taxiInGateHotspots.trim()}`
          : ' · Verify chart taxiways, runway crossings & gate hotspots.'
      }`,
    },
    {
      label: 'Special Ops',
      text:
        arrOps.specialProcedures.length > 0
          ? arrOps.specialProcedures.join(' · ')
          : 'None — standard arrival environment.',
      tone: arrOps.specialProcedures.length > 0 ? 'warn' : 'default',
    },
    {
      label: 'Non-Standard',
      text:
        arrOps.nonStandardOps.length > 0
          ? arrOps.nonStandardOps.join(' · ')
          : 'None — standard SOP configuration.',
      tone: arrOps.nonStandardOps.length > 0 ? 'warn' : 'default',
    },
    ...buildThreatAndMiscBullets(threats, mitigatedIds, arrOps.miscellaneousNotes),
  ];

  return [
    {
      stepKey: 'arr-wx',
      idx: '01',
      role: 'PM',
      title: `Weather, ATIS & Runway Condition (${flight.destination.icao})`,
      target: 'weather',
      targetLabel: 'Open WX & RWY',
      chips: arrWxChips,
      bullets: arrWxBullets,
    },
    {
      stepKey: 'arr-star',
      idx: '02',
      role: 'PM',
      title: `Arrival / Transition, STAR, MORA/MSA & Minima (${flight.star.ident})`,
      target: 'procedures',
      targetLabel: 'Open STAR',
      chips: [
        { label: 'STAR', value: flight.star.ident, tone: 'accent' },
        { label: 'Approach', value: `${rwy} · ${approachMinima.approachType}`, tone: 'accent' },
        { label: approachMinima.minimaType, value: `${approachMinima.minimaFt.toLocaleString()} ft`, tone: 'warn' },
        { label: 'TRL', value: trl },
        {
          label: 'MSA / MORA',
          value:
            maxStarMora > flight.star.msaFt
              ? `${flight.star.msaFt.toLocaleString()} / ${maxStarMora.toLocaleString()} ft`
              : `${flight.star.msaFt.toLocaleString()} ft`,
        },
      ],
      bullets: starBullets,
    },
    {
      stepKey: 'arr-load',
      idx: '03',
      role: 'PM',
      title: 'Landing Weight, Diversion & Extra Fuel / Time',
      target: 'weights',
      targetLabel: 'Open Landing & Fuel',
      chips: [
        {
          label: 'Est. LDW',
          value: `${flight.weights.estLdw.toLocaleString()} ${shortUnit}`,
          tone: ldwMargin < 0 ? 'danger' : 'accent',
        },
        {
          label: 'MLW Margin',
          value: `${ldwMargin >= 0 ? '+' : ''}${ldwMargin.toLocaleString()} ${shortUnit}`,
          tone: ldwMargin < 0 ? 'danger' : 'ok',
        },
        { label: 'Min Div Fuel', value: `${missed.decisionFuel.toLocaleString()} ${shortUnit}` },
        {
          label: 'Extra Fuel & Time',
          value: `${holdMargin >= 0 ? '+' : ''}${holdMargin.toLocaleString()} ${shortUnit} (${extraDestTimeStr})`,
          tone: holdMargin < 0 ? 'danger' : holdMargin < 500 ? 'warn' : 'ok',
        },
      ],
      bullets: arrLoadBullets,
    },
    {
      stepKey: 'arr-ga',
      idx: '04',
      role: 'PF',
      title: 'Go-Around Trajectory, Stabilized Gates & Diversion',
      target: 'eop',
      targetLabel: 'Open Go-Around',
      chips: [
        { label: 'MAA', value: `${missedApproachAltFt.toLocaleString()} ft`, tone: 'warn' },
        { label: 'Stabilized', value: '1,000 / 500 ft' },
        { label: 'Min Div', value: `${missed.decisionFuel.toLocaleString()} ${shortUnit}` },
        ...(flight.alternate ? [{ label: 'ALTN', value: flight.alternate.icao }] : []),
      ],
      bullets: gaBullets,
    },
    {
      stepKey: 'arr-ops',
      idx: '05',
      role: 'PF / PM',
      title: 'Landing Config, Taxi-In, Special / Non-Standard Ops, TEM & Misc',
      target: 'ops',
      targetLabel: 'Open Ops & TEM',
      chips: [
        { label: 'Flaps / Brake', value: `${arrOps.flapsSetting} · ${arrOps.autobrake}`, tone: 'accent' },
        {
          label: 'Stop Margin',
          value: `${stopMarginM >= 0 ? '+' : ''}${stopMarginM.toLocaleString()} m`,
          tone: stopMarginTone,
        },
        {
          label: 'TEM Reviewed',
          value: `${briefedThreats} / ${threats.length}`,
          tone: briefedThreats === threats.length ? 'ok' : 'accent',
        },
        {
          label: 'Miscellaneous',
          value: arrOps.miscellaneousNotes.trim() ? 'NOTE SET' : 'STANDARD',
        },
      ],
      bullets: arrOpsAndTemBullets,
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
    `BRIEFINGX — ${phase.toUpperCase()} BRIEFING (SET DISTRACTION FREE ENVIRONMENT)`,
    `${flight.callsign} · ${flight.origin.icao}/${flight.destination.icao} · ${flight.aircraftName} (${flight.registration}) · AIRAC ${flight.airac}`,
    '==============================================================',
  ];

  const body = sections.flatMap((sec) => {
    const chipLine = sec.chips.map((c) => `${c.label}: ${c.value}`).join(' | ');
    return [
      '',
      `[${sec.idx}] (${sec.role}) ${sec.title.toUpperCase()}`,
      chipLine,
      ...sec.bullets.map((b) => `  - ${b.label}: ${b.text}`),
    ];
  });

  return [...header, ...body, ''].join('\n');
}
