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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div className="section-head">
          <div>
            <h1 className="section-title">
              Missed Approach & OEI Go-Around —{' '}
              <span style={{ color: 'var(--accent)' }}>RWY {missed.runway}</span>
            </h1>
            <div className="section-sub">
              {flight.destination.icao} · Expected {missed.expectedApproach} · {eop.familyLabel} SOP
            </div>
          </div>
          <span className="tag tag-warn">MAA ~{missed.missedApproachAltFt.toLocaleString()} FT</span>
        </div>

        <div className="split-4" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="grid-cell">
            <span className="k-label">Stabilized Gate</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              1,000 / 500 ft
            </span>
            <span className="k-note">IMC / VMC criteria</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Missed Approach Alt</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {missed.missedApproachAltFt.toLocaleString()} ft
            </span>
            <span className="k-note">Verify chart altitude</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Min Diversion Fuel</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {missed.decisionFuel.toLocaleString()} {missed.weightUnit}
            </span>
            <span className="k-note">Alternate + Final Reserve</span>
          </div>
        </div>

        <section className="panel">
          <div className="panel-bar">
            <h2 className="panel-bar-title">Go-Around Execution Sequence</h2>
          </div>
          <div className="panel-pad">
            <ol className="checklist">
              {missed.goAroundSteps.map((step, i) => (
                <li key={i}>
                  <span className="checklist-idx">0{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="notice notice-warn">
          <span>{missed.oeiGoAroundNote}</span>
        </div>

        <div className="notice">
          <span>{missed.diversionPlan}</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            Engine Out Procedures —{' '}
            <span style={{ color: 'var(--accent)' }}>RWY {eop.runway}</span>
          </h1>
          <div className="section-sub">
            {eop.familyLabel} SOP ({flight.aircraftName}) · Departure {flight.origin.icao}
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

      {eop.overweightLanding && (
        <div className="notice notice-danger">
          <span>
            <strong>Overweight Landing Alert:</strong> {eop.returnOrDivertPlan}
          </span>
          <span className="tag tag-danger">OVER MLW</span>
        </div>
      )}

      <div className="split-4" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="grid-cell">
          <span className="k-label">EO Accel Altitude</span>
          <span className="k-value">{eop.eoAccelAltFt.toLocaleString()} ft</span>
          <span className="k-note">MSL ({eoAccelAgl.toLocaleString()} ft AGL)</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Departure MSA</span>
          <span className="k-value">{eop.msaFt.toLocaleString()} ft</span>
          <span className="k-note">Minimum Safe Altitude</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Immediate Return</span>
          <span
            className="k-value"
            style={{ color: eop.overweightLanding ? 'var(--danger)' : 'var(--ok)' }}
          >
            {eop.overweightLanding ? 'OVERWEIGHT' : 'WITHIN MLW'}
          </span>
          <span className="k-note">
            {eop.overweightLanding
              ? `+${eop.overweightMargin.toLocaleString()} ${eop.weightUnit} over MLW`
              : 'Immediate return within limits'}
          </span>
        </div>
      </div>

      {/* Clean Two-Column Flight Deck Checklist */}
      <div className="split-2">
        <section className="panel">
          <div className="panel-bar">
            <h2 className="panel-bar-title" style={{ color: 'var(--danger)' }}>
              Before V1 — Rejected Takeoff (RTO)
            </h2>
          </div>
          <div className="panel-pad">
            <ol className="checklist">
              {eop.rtoBeforeV1.map((step, i) => (
                <li key={i}>
                  <span className="checklist-idx" style={{ color: 'var(--danger)' }}>
                    0{i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="panel">
          <div className="panel-bar">
            <h2 className="panel-bar-title" style={{ color: 'var(--warn)' }}>
              At / After V1 — OEI Climb
            </h2>
          </div>
          <div className="panel-pad">
            <ol className="checklist">
              {eop.afterV1Immediate.map((step, i) => (
                <li key={i}>
                  <span className="checklist-idx" style={{ color: 'var(--warn)' }}>
                    0{i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">EOSID Profile & Flap Retraction</h2>
        </div>
        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="split-2">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="k-label">Lateral & Vertical EOSID</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{eop.eosidLateral}</div>
              <div className="k-note">{eop.eosidVertical}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="k-label">Flap Retraction & Return</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{eop.flapRetractionGuidance}</div>
              {!eop.overweightLanding && (
                <div style={{ fontSize: 12.5, color: 'var(--ok)' }}>{eop.returnOrDivertPlan}</div>
              )}
            </div>
          </div>

          <div className="rule" />

          <div className="field">
            <label className="field-label" htmlFor="eosid-custom-notes">
              Airport-Specific EOSID Notes (Spoken in Audio Briefing)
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
