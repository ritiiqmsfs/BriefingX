import type {
  ApproachMinimaConfig,
  ArrivalMissedApproachPlan,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

interface EngineOutViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  eop: EngineOutPlan;
  missed: ArrivalMissedApproachPlan;
  approachMinima: ApproachMinimaConfig;
  eoAccelAgl: number;
  onEoAccelAglChange: (val: number) => void;
  customEosidNotes: string;
  onCustomEosidNotesChange: (notes: string) => void;
  missedApproachAltFt: number;
  onMissedApproachAltChange: (alt: number) => void;
  missedApproachRouteNotes: string;
  onMissedApproachRouteNotesChange: (notes: string) => void;
}

export function EngineOutView({
  phase,
  flight,
  eop,
  missed,
  approachMinima,
  eoAccelAgl,
  onEoAccelAglChange,
  customEosidNotes,
  onCustomEosidNotesChange,
  missedApproachAltFt,
  onMissedApproachAltChange,
  missedApproachRouteNotes,
  onMissedApproachRouteNotesChange,
}: EngineOutViewProps) {
  if (phase === 'arrival') {
    const holdMargin = flight.fuel.estLandingFuel - missed.decisionFuel;
    const shortUnit = missed.weightUnit === 'kgs' ? 'KG' : 'LB';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div className="section-head">
          <div>
            <h1 className="section-title">
              Missed Approach & Go-Around —{' '}
              <span style={{ color: 'var(--accent)' }}>RWY {missed.runway}</span>
            </h1>
            <div className="section-sub">
              {flight.destination.icao} · {approachMinima.approachType} ({approachMinima.minimaType}{' '}
              {approachMinima.minimaFt.toLocaleString()} ft) · {eop.familyLabel} SOP
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label className="field-label" htmlFor="missed-alt-input">
              Missed Appr Alt (ft)
            </label>
            <input
              id="missed-alt-input"
              type="number"
              step={500}
              className="input mono"
              style={{ width: 110, padding: '6px 10px' }}
              value={missedApproachAltFt}
              onChange={(e) => onMissedApproachAltChange(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="split-4">
          <div className="grid-cell">
            <span className="k-label">Stabilized Gate</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              1,000 / 500 ft
            </span>
            <span className="k-note">IMC / VMC · No-fault G/A</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Missed Approach Alt</span>
            <span className="k-value mono" style={{ fontSize: 16, color: 'var(--accent)' }}>
              {missedApproachAltFt.toLocaleString()} ft
            </span>
            <span className="k-note">Set in FCU / MCP on G/S</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Min Diversion Fuel</span>
            <span className="k-value mono" style={{ fontSize: 16 }}>
              {missed.decisionFuel.toLocaleString()} {shortUnit}
            </span>
            <span className="k-note">
              ALTN {flight.alternate?.icao || 'NONE'} + Final Reserve
            </span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Arrival Fuel Buffer</span>
            <span
              className="k-value mono"
              style={{ fontSize: 16, color: holdMargin >= 0 ? 'var(--ok)' : 'var(--danger)' }}
            >
              {holdMargin >= 0 ? '+' : ''}
              {holdMargin.toLocaleString()} {shortUnit}
            </span>
            <span className="k-note">
              Est. EFOB {flight.fuel.estLandingFuel.toLocaleString()} {shortUnit}
            </span>
          </div>
        </div>

        <section className="panel">
          <div className="panel-bar">
            <h2 className="panel-bar-title">Go-Around Execution Sequence</h2>
          </div>
          <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ol className="checklist">
              {missed.goAroundSteps.map((step, i) => (
                <li key={i}>
                  <span className="checklist-idx">0{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="rule" />

            <div className="field">
              <label className="field-label" htmlFor="missed-route-notes">
                Chart Missed Approach Routing (Turns, Headings & Hold Fix)
              </label>
              <input
                id="missed-route-notes"
                className="input"
                value={missedApproachRouteNotes}
                onChange={(e) => onMissedApproachRouteNotesChange(e.target.value)}
                placeholder={`e.g. Climb straight ahead to 3,000 ft, turn right HDG 090 to VOR/Hold at ${missedApproachAltFt.toLocaleString()} ft...`}
              />
            </div>
          </div>
        </section>

        <div className="split-2">
          <div className="notice notice-warn">
            <span>{missed.oeiGoAroundNote}</span>
          </div>
          <div className="notice">
            <span>{missed.diversionPlan}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            RTO & Engine Out Procedures —{' '}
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

      <div className="split-4" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="grid-cell">
          <span className="k-label">EO Accel Altitude</span>
          <span className="k-value mono">{eop.eoAccelAltFt.toLocaleString()} ft</span>
          <span className="k-note">MSL ({eoAccelAgl.toLocaleString()} ft AGL)</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Departure MSA</span>
          <span className="k-value mono">{eop.msaFt.toLocaleString()} ft</span>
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
              : 'Within Max Landing Weight'}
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
          <h2 className="panel-bar-title">EOSID Profile, Flap Retraction & Return</h2>
        </div>
        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="split-2">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="k-label">Lateral & Vertical EOSID</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{eop.eosidLateral}</div>
              <div className="k-note">{eop.eosidVertical}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="k-label">Flap Retraction & Return Scenario</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{eop.flapRetractionGuidance}</div>
              <div
                style={{
                  fontSize: 12.5,
                  color: eop.overweightLanding ? 'var(--danger)' : 'var(--text-2)',
                }}
              >
                {eop.returnOrDivertPlan}
              </div>
            </div>
          </div>

          <div className="rule" />

          <div className="field">
            <label className="field-label" htmlFor="eosid-custom-notes">
              Airport-Specific EOSID Notes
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
