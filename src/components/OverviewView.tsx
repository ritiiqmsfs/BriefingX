import { useMemo, useState } from 'react';
import { Check, ChevronRight, Copy, Scale, ShieldAlert } from 'lucide-react';
import type {
  ApproachMinimaConfig,
  ArrivalMissedApproachPlan,
  ArrivalOpsPlan,
  DecodedAtis,
  DecodedMetar,
  DepartureOpsPlan,
  EngineOutPlan,
  FlightPlan,
  ThreatItem,
} from '../types/aviation';
import { copyTextToClipboard } from '../engine/apiClient';
import {
  buildDetailedBriefing,
  formatDetailedBriefingAsText,
} from '../engine/detailedBriefingBuilder';

export type NavSection = 'overview' | 'weather' | 'procedures' | 'ops' | 'eop' | 'weights';

interface OverviewViewProps {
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
  checkedSteps: Record<string, boolean>;
  onToggleStep: (stepKey: string) => void;
  onNavigate: (section: NavSection) => void;
}

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function VerticalFlightProfileSvg({
  cruiseFl,
  distanceNm,
  eteMin,
}: {
  cruiseFl: string;
  distanceNm: number;
  eteMin: number;
}) {
  return (
    <svg
      viewBox="0 0 360 72"
      width="100%"
      height="72"
      role="img"
      aria-label="Vertical flight profile"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <line x1="12" y1="22" x2="348" y2="22" stroke="var(--line)" strokeDasharray="3 4" />
      <line x1="12" y1="58" x2="348" y2="58" stroke="var(--line-strong)" />

      <path d="M 18 58 L 88 22 L 268 22 L 342 58 Z" fill="var(--accent-dim)" />

      <polyline
        points="18,58 88,22 268,22 342,58"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.2"
        strokeLinejoin="miter"
      />

      <circle cx="18" cy="58" r="3.5" fill="var(--accent)" />
      <circle cx="88" cy="22" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="268" cy="22" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="342" cy="58" r="3.5" fill="var(--accent)" />

      <text
        x="178"
        y="13"
        textAnchor="middle"
        fontSize="11"
        fontWeight="600"
        fontFamily="var(--font-mono)"
        fill="var(--accent)"
      >
        {cruiseFl} · {distanceNm} NM · ETE {formatDuration(eteMin)}
      </text>
    </svg>
  );
}

interface BriefingFlowItem {
  key: string;
  idx: string;
  title: string;
  badge: string;
  badgeTone: 'tag-ok' | 'tag-accent' | 'tag-warn' | 'tag-danger' | 'tag-muted';
  summary: string;
  target: NavSection;
}

export function OverviewView({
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
  checkedSteps,
  onToggleStep,
  onNavigate,
}: OverviewViewProps) {
  const [briefTab, setBriefTab] = useState<'flow' | 'detailed'>('flow');
  const [copiedBrief, setCopiedBrief] = useState(false);

  const isDep = phase === 'departure';
  const metar = isDep ? depMetar : arrMetar;
  const atis = isDep ? depAtis : arrAtis;
  const activeRwy = isDep ? depRunway : arrRunway;
  const unit = flight.weights.unit.toUpperCase();
  const highThreats = threats.filter((t) => t.severity === 'high');
  const briefedThreatsCount = threats.filter((t) => mitigatedIds[t.id]).length;
  const holdMargin = flight.fuel.estLandingFuel - missed.decisionFuel;

  const detailedSections = useMemo(
    () =>
      buildDetailedBriefing({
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
      }),
    [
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
    ]
  );

  const handleCopyBriefing = async () => {
    const text = formatDetailedBriefingAsText(phase, flight, detailedSections);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedBrief(true);
      window.setTimeout(() => setCopiedBrief(false), 2200);
    }
  };

  const catBadgeTone: BriefingFlowItem['badgeTone'] =
    metar.flightCategory === 'VFR'
      ? 'tag-ok'
      : metar.flightCategory === 'MVFR'
      ? 'tag-accent'
      : metar.flightCategory === 'IFR'
      ? 'tag-warn'
      : 'tag-danger';

  const steps: BriefingFlowItem[] = isDep
    ? [
        {
          key: 'dep-wx',
          idx: '01',
          title: `Weather, Runway & Fuel Buffer (${flight.origin.icao})`,
          badge: metar.flightCategory,
          badgeTone: catBadgeTone,
          summary: `${metar.windSummary} · QNH ${metar.qnhHpa ?? '----'} hPa${
            atis?.infoLetter ? ` · Info ${atis.infoLetter}` : ''
          } · Extra Fuel ${flight.fuel.extraFuel.toLocaleString()} ${unit}`,
          target: 'weather',
        },
        {
          key: 'dep-sid',
          idx: '02',
          title: `Runway, SID & Safe Altitudes (${flight.sid.ident})`,
          badge: `RWY ${activeRwy || '--'}${
            depOps.takeoffIntersection && depOps.takeoffIntersection !== 'Full Length'
              ? ` · ${depOps.takeoffIntersection}`
              : ''
          }`,
          badgeTone: 'tag-accent',
          summary: `Init Stop ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft · TA ${flight.origin.transitionAltFt.toLocaleString()} ft · MSA ${flight.sid.msaFt.toLocaleString()} ft · ${flight.sid.fixes.length} waypoints`,
          target: 'procedures',
        },
        {
          key: 'dep-ops',
          idx: '03',
          title: 'Taxi-Out, Automation, Special & Non-Standard Ops',
          badge:
            depOps.specialProcedures.length + depOps.nonStandardOps.length > 0
              ? `${depOps.specialProcedures.length + depOps.nonStandardOps.length} SPECIAL`
              : depOps.noiseAbatement,
          badgeTone:
            depOps.specialProcedures.length + depOps.nonStandardOps.length > 0
              ? 'tag-warn'
              : 'tag-muted',
          summary: `${depOps.thrustSetting} · ${depOps.automationLevel}${
            depOps.specialProcedures.length + depOps.nonStandardOps.length > 0
              ? ` · ${[...depOps.specialProcedures, ...depOps.nonStandardOps].slice(0, 2).join(', ')}`
              : ''
          }`,
          target: 'ops',
        },
        {
          key: 'dep-eop',
          idx: '04',
          title: 'RTO, Engine Out & Return Plan',
          badge: eop.overweightLanding ? 'OVERWEIGHT' : `EO ACCEL ${eop.eoAccelAltFt.toLocaleString()} FT`,
          badgeTone: eop.overweightLanding ? 'tag-danger' : 'tag-warn',
          summary: `${eop.familyLabel} SOP · ${
            eop.overweightLanding
              ? `Overweight return (+${eop.overweightMargin.toLocaleString()} ${unit})`
              : 'Immediate return within MLW'
          }`,
          target: 'eop',
        },
        {
          key: 'dep-tem',
          idx: '05',
          title: 'Threats & Mitigation (TEM)',
          badge: `${briefedThreatsCount}/${threats.length} BRIEFED`,
          badgeTone:
            highThreats.length > 0 && briefedThreatsCount < threats.length
              ? 'tag-danger'
              : briefedThreatsCount === threats.length
              ? 'tag-ok'
              : 'tag-warn',
          summary:
            highThreats.length > 0
              ? `${highThreats.length} high-priority threat(s) detected — review crew mitigations`
              : `${threats.length} operational item(s) ready for PF / PM threat review`,
          target: 'ops',
        },
      ]
    : [
        {
          key: 'arr-wx',
          idx: '01',
          title: `Weather, ATIS & Runway Condition (${flight.destination.icao})`,
          badge: metar.flightCategory,
          badgeTone: catBadgeTone,
          summary: `${metar.windSummary} · Vis ${metar.visibilitySummary} · QNH ${
            metar.qnhHpa ?? '----'
          } hPa${atis?.infoLetter ? ` · Info ${atis.infoLetter}` : ''}`,
          target: 'weather',
        },
        {
          key: 'arr-star',
          idx: '02',
          title: `STAR, Approach & Minima (${flight.star.ident})`,
          badge: `${approachMinima.approachType} · ${approachMinima.minimaType} ${approachMinima.minimaFt}`,
          badgeTone: 'tag-accent',
          summary: `RWY ${activeRwy || '--'} · ${approachMinima.visMinLabel} · TRL ${
            arrAtis?.transitionLevel || flight.destination.transitionLevel
          } · MSA ${flight.star.msaFt.toLocaleString()} ft`,
          target: 'procedures',
        },
        {
          key: 'arr-ops',
          idx: '03',
          title: 'Landing Config, Rollout & Taxi-In',
          badge: `${arrOps.flapsSetting} · ${arrOps.autobrake}`,
          badgeTone: 'tag-muted',
          summary: `${arrOps.reverseThrust} · ${arrOps.plannedVacate}${
            arrOps.specialProcedures.length + arrOps.nonStandardOps.length > 0
              ? ` · ${[...arrOps.specialProcedures, ...arrOps.nonStandardOps].slice(0, 2).join(', ')}`
              : ''
          }`,
          target: 'ops',
        },
        {
          key: 'arr-ga',
          idx: '04',
          title: 'Missed Approach & Diversion Fuel',
          badge: `MAA ${missedApproachAltFt.toLocaleString()} FT`,
          badgeTone: holdMargin < 0 ? 'tag-danger' : 'tag-warn',
          summary: `Stabilized 1,000/500 ft · Min Div ${missed.decisionFuel.toLocaleString()} ${unit} · Buffer ${
            holdMargin >= 0 ? '+' : ''
          }${holdMargin.toLocaleString()} ${unit}`,
          target: 'eop',
        },
        {
          key: 'arr-tem',
          idx: '05',
          title: 'Threats & Go-Around Decision (TEM)',
          badge: `${briefedThreatsCount}/${threats.length} BRIEFED`,
          badgeTone:
            highThreats.length > 0 && briefedThreatsCount < threats.length
              ? 'tag-danger'
              : briefedThreatsCount === threats.length
              ? 'tag-ok'
              : 'tag-warn',
          summary:
            highThreats.length > 0
              ? `${highThreats.length} high-priority arrival threat(s) — confirm Go-Around triggers`
              : `${threats.length} arrival threat / mitigation item(s) ready for crew review`,
          target: 'ops',
        },
      ];

  const completedCount = steps.filter((s) => checkedSteps[s.key]).length;
  const pctDone = Math.round((completedCount / steps.length) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Clean Compact Flight Dispatch Header (no duplicated Loadsheet telemetry) */}
      <section className="hero-band">
        <div className="hero-band-top" style={{ padding: '20px 26px 18px', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div className="hero-eyebrow">
              {isDep ? 'Departure Briefing (PF / PM)' : 'Arrival Briefing (PF / PM)'} ·{' '}
              {flight.aircraftName} ({flight.registration}) · AIRAC {flight.airac}
            </div>
            <span className={`tag ${completedCount === steps.length ? 'tag-ok' : 'tag-accent'}`}>
              {completedCount} / {steps.length} BRIEFED
            </span>
          </div>

          <div className="hero-route-row">
            <div>
              <div className="hero-icao">{flight.origin.icao}</div>
              <div className="hero-airport-name">{flight.origin.name}</div>
              <div className="hero-rwy-line">
                RWY {depRunway || '--'} · {flight.sid.ident}
              </div>
            </div>

            <VerticalFlightProfileSvg
              cruiseFl={flight.cruiseFl}
              distanceNm={flight.routeDistanceNm}
              eteMin={flight.estTimeEnrouteMin}
            />

            <div style={{ textAlign: 'right' }}>
              <div className="hero-icao">{flight.destination.icao}</div>
              <div className="hero-airport-name">{flight.destination.name}</div>
              <div className="hero-rwy-line">
                RWY {arrRunway || '--'} · {flight.star.ident}
              </div>
            </div>
          </div>
        </div>

        {/* Thin Briefing Completion Progress Bar */}
        <div style={{ height: 3, background: 'var(--bg-inset)' }}>
          <div
            style={{
              height: '100%',
              width: `${pctDone}%`,
              background: completedCount === steps.length ? 'var(--ok)' : 'var(--accent)',
              transition: 'width 0.22s ease',
            }}
          />
        </div>
      </section>

      {/* Sub-Tabs: Briefing Flow (5-step index) | Detailed Briefing (Full PF/PM Aviation English Bullets) */}
      <div className="brief-subtab-bar">
        <div className="subtabs" role="tablist" aria-label="Briefing View Mode">
          <button
            id="brief-tab-flow"
            type="button"
            role="tab"
            aria-selected={briefTab === 'flow'}
            className={`subtab ${briefTab === 'flow' ? 'active' : ''}`}
            onClick={() => setBriefTab('flow')}
          >
            Briefing Flow
          </button>
          <button
            id="brief-tab-detailed"
            type="button"
            role="tab"
            aria-selected={briefTab === 'detailed'}
            className={`subtab ${briefTab === 'detailed' ? 'active' : ''}`}
            onClick={() => setBriefTab('detailed')}
          >
            Detailed Briefing
          </button>
        </div>

        {briefTab === 'detailed' && (
          <button
            id="btn-copy-briefing"
            type="button"
            className="btn btn-sm"
            onClick={handleCopyBriefing}
          >
            {copiedBrief ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
            {copiedBrief ? 'Copied Briefing' : 'Copy Briefing'}
          </button>
        )}
      </div>

      {/* High-Priority Active Threat Banner (links straight to Ops & TEM, zero repetition) */}
      {highThreats.length > 0 && briefTab === 'flow' && (
        <div className="notice notice-danger" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={16} color="var(--danger)" style={{ flexShrink: 0 }} />
            <span>
              <strong>
                {highThreats.length} High-Priority {isDep ? 'Departure' : 'Arrival'} Threat
                {highThreats.length > 1 ? 's' : ''}:
              </strong>{' '}
              {highThreats[0].threat}
              {highThreats.length > 1 ? ` (+${highThreats.length - 1} more)` : ''}
            </span>
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => onNavigate('ops')}>
            Open TEM
          </button>
        </div>
      )}

      {briefTab === 'flow' ? (
        <>
          {/* Structured 5-Step Airline Briefing Sequence with Check-Off */}
          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">
                {isDep ? 'Departure Briefing Flow' : 'Arrival Briefing Flow'}
              </h2>
              <span className="k-label">Tick each item once briefed · Click row to open</span>
            </div>

            <div className="ledger" style={{ borderTop: 'none' }}>
              {steps.map((step) => {
                const done = Boolean(checkedSteps[step.key]);
                return (
                  <div
                    key={step.key}
                    className={`brief-step-row ${done ? 'is-done' : ''}`}
                  >
                    <button
                      type="button"
                      className={`brief-check ${done ? 'checked' : ''}`}
                      onClick={() => onToggleStep(step.key)}
                      aria-label={`Mark step ${step.idx} briefed`}
                      title={done ? 'Marked Briefed' : 'Mark Briefed'}
                    >
                      {done && <Check size={13} strokeWidth={3} />}
                    </button>

                    <button
                      type="button"
                      className="brief-step-main"
                      onClick={() => onNavigate(step.target)}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span className="checklist-idx">{step.idx}</span>
                          <strong style={{ fontSize: 14.5, fontWeight: 600 }}>{step.title}</strong>
                          <span className={`tag ${step.badgeTone}`}>{step.badge}</span>
                        </div>
                        <span
                          style={{
                            fontSize: 13,
                            color: 'var(--text-2)',
                            paddingLeft: 34,
                            textAlign: 'left',
                          }}
                        >
                          {step.summary}
                        </span>
                      </div>
                      <ChevronRight size={17} color="var(--text-3)" style={{ flexShrink: 0 }} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Direct Final Loadsheet & Fuel Reference Bar */}
          <button
            type="button"
            className="panel ledger-row clickable"
            style={{ borderRadius: 'var(--radius)', padding: '13px 18px' }}
            onClick={() => onNavigate('weights')}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Scale size={17} color="var(--accent)" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 'var(--fs-base)', fontWeight: 600 }}>
                  Final Loadsheet & Fuel
                </strong>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-2)' }}>
                  {flight.weights.paxCount} PAX · ZFW {flight.weights.estZfw.toLocaleString()} · TOW{' '}
                  {flight.weights.estTow.toLocaleString()} · Block {flight.fuel.blockFuel.toLocaleString()}{' '}
                  {unit}
                </span>
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className="tag tag-muted">LOADSHEET · CG</span>
              <ChevronRight size={17} color="var(--text-3)" />
            </div>
          </button>
        </>
      ) : (
        /* Detailed Briefing: Complete 5-Section Aviation English PF/PM Bullet Sheet */
        <div className="brief-detail-stack" aria-label="Detailed PF PM Briefing">
          <div className="brief-env-bar">
            <span className="brief-role-pill role-pf">PF</span>
            <span className="brief-env-text">Set Distraction Free Environment</span>
            <span className="brief-role-pill role-pm">PM</span>
          </div>

          {detailedSections.map((sec) => {
            const done = Boolean(checkedSteps[sec.stepKey]);
            const roleClass =
              sec.role === 'PF' ? 'role-pf' : sec.role === 'PM' ? 'role-pm' : 'role-both';
            return (
              <section
                key={sec.stepKey}
                className={`panel brief-detail-card ${done ? 'is-done' : ''} ${
                  sec.isEmergency ? 'is-emergency' : ''
                }`}
              >
                <div className="panel-bar" style={{ padding: '11px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`brief-check ${done ? 'checked' : ''}`}
                      onClick={() => onToggleStep(sec.stepKey)}
                      aria-label={`Mark ${sec.idx} briefed`}
                      title={done ? 'Marked Briefed' : 'Mark Briefed'}
                    >
                      {done && <Check size={13} strokeWidth={3} />}
                    </button>
                    <span className="checklist-idx" style={{ paddingTop: 0 }}>
                      {sec.idx}
                    </span>
                    <span className={`brief-role-pill ${roleClass}`}>{sec.role}</span>
                    <h2 className="panel-bar-title" style={{ textTransform: 'none', fontSize: 'var(--fs-md)', letterSpacing: '-0.01em' }}>
                      {sec.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onNavigate(sec.target)}
                  >
                    {sec.targetLabel}
                    <ChevronRight size={14} />
                  </button>
                </div>

                {/* Key Telemetry Chip Strip */}
                <div className="brief-chip-strip">
                  {sec.chips.map((chip) => (
                    <div key={`${sec.stepKey}-${chip.label}`} className="brief-chip">
                      <span className="brief-chip-k">{chip.label}</span>
                      <strong
                        className={`brief-chip-v ${chip.tone ? `tone-${chip.tone}` : ''}`}
                      >
                        {chip.value}
                      </strong>
                    </div>
                  ))}
                </div>

                {/* Scannable Aviation English Bullet List */}
                <ul className="brief-bullet-list">
                  {sec.bullets.map((bullet, idx) => (
                    <li
                      key={`${sec.stepKey}-b-${idx}`}
                      className={`brief-bullet-row ${bullet.tone ? `tone-${bullet.tone}` : ''}`}
                    >
                      <span className="brief-bullet-k">{bullet.label}</span>
                      <span className="brief-bullet-v">{bullet.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
