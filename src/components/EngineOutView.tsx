import { AlertOctagon, AlertTriangle, ShieldAlert } from 'lucide-react';
import type {
  ArrivalMissedApproachPlan,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

interface EngineOutViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  eop: EngineOutPlan;
  missed: ArrivalMissedApproachPlan;
  eoAccelAgl: number;
  onEoAccelAglChange: (val: number) => void;
  customEosidNotes: string;
  onCustomEosidNotesChange: (notes: string) => void;
}

export function EngineOutView({
  phase,
  flight,
  eop,
  missed,
  eoAccelAgl,
  onEoAccelAglChange,
  customEosidNotes,
  onCustomEosidNotesChange,
}: EngineOutViewProps) {
  if (phase === 'arrival') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <ShieldAlert size={17} color="var(--warn)" />
                Missed Approach & OEI Go-Around — RWY <span className="mono">{missed.runway}</span>
              </h2>
              <div className="card-desc">
                {flight.destination.icao} · Expected {missed.expectedApproach} · Aircraft SOP:{' '}
                {eop.familyLabel}
              </div>
            </div>
            <span className="pill pill-warn">
              MAA ~{missed.missedApproachAltFt.toLocaleString()} FT
            </span>
          </div>

          <div className="card-body">
            <div className="grid-3">
              <div className="stat-tile">
                <span className="stat-label">Stabilized Criteria</span>
                <span className="stat-value" style={{ fontSize: 15 }}>
                  1,000 / 500 ft
                </span>
                <span className="stat-sub">IMC / VMC gates</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Missed Approach Alt</span>
                <span className="stat-value" style={{ fontSize: 15 }}>
                  {missed.missedApproachAltFt.toLocaleString()} ft
                </span>
                <span className="stat-sub">Cross-check approach plate</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Min Diversion Fuel</span>
                <span className="stat-value" style={{ fontSize: 15 }}>
                  {missed.decisionFuel.toLocaleString()} {missed.weightUnit}
                </span>
                <span className="stat-sub">Altn + Final Reserve</span>
              </div>
            </div>

            <ol className="step-list">
              {missed.goAroundSteps.map((step, i) => (
                <li key={i}>
                  <span
                    className="step-num"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="callout callout-warn">
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{missed.oeiGoAroundNote}</span>
            </div>

            <div className="callout callout-info">
              <span>{missed.diversionPlan}</span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {eop.overweightLanding && (
        <div className="callout callout-danger">
          <AlertOctagon size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Overweight Landing Alert:</strong> {eop.returnOrDivertPlan}
          </div>
        </div>
      )}

      {/* Key EOP Parameters */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <ShieldAlert size={17} color="var(--warn)" />
              Engine Out Procedures (EOP / EOSID) — RWY <span className="mono">{eop.runway}</span>
            </h2>
            <div className="card-desc">
              Tailored for {eop.familyLabel} ({flight.aircraftName})
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="field-label">EO Accel Height</span>
            <select
              className="select mono"
              style={{ width: 190, padding: '6px 10px' }}
              value={eoAccelAgl}
              onChange={(e) => onEoAccelAglChange(Number(e.target.value))}
            >
              <option value={1000}>1,000 ft AGL</option>
              <option value={1500}>1,500 ft AGL (Std)</option>
              <option value={2000}>2,000 ft AGL</option>
              <option value={3000}>3,000 ft AGL</option>
            </select>
          </div>
        </div>

        <div className="card-body">
          <div className="grid-3">
            <div className="stat-tile">
              <span className="stat-label">EO Acceleration Alt</span>
              <span className="stat-value">{eop.eoAccelAltFt.toLocaleString()} ft</span>
              <span className="stat-sub">MSL ({eoAccelAgl.toLocaleString()} ft AGL)</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Departure MSA</span>
              <span className="stat-value">{eop.msaFt.toLocaleString()} ft</span>
              <span className="stat-sub">Minimum Safe Altitude</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Early Return Weight</span>
              <span
                className="stat-value"
                style={{ color: eop.overweightLanding ? 'var(--danger)' : 'var(--ok)' }}
              >
                {eop.overweightLanding ? 'OVER MLW' : 'WITHIN MLW'}
              </span>
              <span className="stat-sub">
                {eop.overweightLanding
                  ? `+${eop.overweightMargin.toLocaleString()} ${eop.weightUnit} over`
                  : 'Immediate return permitted'}
              </span>
            </div>
          </div>

          <div className="grid-2">
            <div>
              <div
                className="stat-label"
                style={{ color: 'var(--danger)', marginBottom: 10, fontSize: 11.5 }}
              >
                Before V1 — Rejected Takeoff (RTO)
              </div>
              <ol className="step-list">
                {eop.rtoBeforeV1.map((step, i) => (
                  <li key={i}>
                    <span
                      className="step-num"
                      style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
                    >
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <div
                className="stat-label"
                style={{ color: 'var(--warn)', marginBottom: 10, fontSize: 11.5 }}
              >
                At or After V1 — Continue & OEI Climb
              </div>
              <ol className="step-list">
                {eop.afterV1Immediate.map((step, i) => (
                  <li key={i}>
                    <span
                      className="step-num"
                      style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}
                    >
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* EOSID Routing & Flap Retraction */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">EOSID Lateral Track, Flap Retraction & Return Plan</h2>
        </div>
        <div className="card-body">
          <div className="grid-2">
            <div className="stat-tile" style={{ gap: 6 }}>
              <span className="stat-label">EOSID Lateral & Vertical</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{eop.eosidLateral}</div>
              <div className="stat-sub">{eop.eosidVertical}</div>
            </div>
            <div className="stat-tile" style={{ gap: 6 }}>
              <span className="stat-label">Flap Retraction & Clean-Up</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{eop.flapRetractionGuidance}</div>
              {!eop.overweightLanding && (
                <div style={{ fontSize: 12.5, color: 'var(--ok)', marginTop: 4 }}>
                  {eop.returnOrDivertPlan}
                </div>
              )}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="eosid-custom-notes">
              Airport-Specific EOSID Notes (automatically spoken in Audio Briefing)
            </label>
            <input
              id="eosid-custom-notes"
              className="input"
              value={customEosidNotes}
              onChange={(e) => onCustomEosidNotesChange(e.target.value)}
              placeholder={`e.g., At D2.5 ${flight.origin.icao} turn left HDG 180 to holding fix, climb 4,000 ft...`}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
