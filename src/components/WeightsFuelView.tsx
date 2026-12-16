import type { FlightPlan } from '../types/aviation';

interface WeightsFuelViewProps {
  flight: FlightPlan;
}

function WeightLimitRow({
  label,
  actual,
  max,
  unit,
}: {
  label: string;
  actual: number;
  max: number;
  unit: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((actual / max) * 100)) : 0;
  const over = max > 0 && actual > max;
  const near = !over && pct >= 94;
  const color = over ? 'var(--danger)' : near ? 'var(--warn)' : 'var(--ok)';
  const margin = max - actual;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{label}</span>
        <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
          <strong style={{ color: 'var(--text)' }}>{actual.toLocaleString()}</strong> /{' '}
          {max.toLocaleString()} {unit}{' '}
          <span style={{ color }}>
            ({over ? `OVER ${Math.abs(margin).toLocaleString()}` : `${margin.toLocaleString()} margin · ${pct}%`})
          </span>
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export function WeightsFuelView({ flight }: WeightsFuelViewProps) {
  const w = flight.weights;
  const f = flight.fuel;
  const u = w.unit;

  const totalFuel = Math.max(1, f.blockFuel);
  const fuelSegments = [
    { label: 'Trip', value: f.tripFuel, color: '#00c4d4' },
    { label: 'Contingency', value: f.contingencyFuel, color: '#38bdf8' },
    { label: 'Alternate', value: f.alternateFuel, color: '#f59e0b' },
    { label: 'Final Reserve', value: f.finalReserveFuel, color: '#f43f5e' },
    { label: 'Extra + Taxi', value: f.extraFuel + f.taxiFuel, color: '#22c55e' },
  ];

  const minDiversion = f.alternateFuel + f.finalReserveFuel;
  const holdingMargin = f.estLandingFuel - minDiversion;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">Loadsheet — Weights, PAX & Fuel</h1>
          <div className="section-sub">
            {flight.callsign} · {flight.aircraftName} · Units in {u.toUpperCase()}
          </div>
        </div>
        <span className="tag tag-accent">{w.paxCount} PAX ON BOARD</span>
      </div>

      {/* Flat 4-Cell Passenger & Payload Strip */}
      <div className="split-4">
        <div className="grid-cell">
          <span className="k-label">Passengers</span>
          <span className="k-value">{w.paxCount}</span>
          <span className="k-note">
            {w.paxWeightEach} {u} avg / pax
          </span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Baggage</span>
          <span className="k-value">{w.bagCount} pcs</span>
          <span className="k-note">
            {w.bagWeightTotal.toLocaleString()} {u} total
          </span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Belly Cargo</span>
          <span className="k-value">{w.cargoWeight.toLocaleString()}</span>
          <span className="k-note">{u} freight</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Total Payload</span>
          <span className="k-value">{w.payloadTotal.toLocaleString()}</span>
          <span className="k-note">
            OEW {w.oew.toLocaleString()} {u}
          </span>
        </div>
      </div>

      {/* Structural Weight Limits */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">Structural Weight Limits ({u.toUpperCase()})</h2>
        </div>
        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <WeightLimitRow label="Zero Fuel Weight (ZFW)" actual={w.estZfw} max={w.maxZfw} unit={u} />
          <WeightLimitRow label="Takeoff Weight (TOW)" actual={w.estTow} max={w.maxTow} unit={u} />
          <WeightLimitRow
            label="Estimated Landing Weight (LDW)"
            actual={w.estLdw}
            max={w.maxLdw}
            unit={u}
          />
        </div>
      </section>

      {/* Fuel Plan */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            Fuel Allocation — Block {f.blockFuel.toLocaleString()} {u}
          </h2>
          <span className={`tag ${holdingMargin >= 0 ? 'tag-ok' : 'tag-danger'}`}>
            Holding Margin {holdingMargin >= 0 ? '+' : ''}
            {holdingMargin.toLocaleString()} {u}
          </span>
        </div>

        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="fuel-ribbon" aria-label="Fuel breakdown bar">
            {fuelSegments.map((seg) => {
              const pct = (seg.value / totalFuel) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={seg.label}
                  title={`${seg.label}: ${seg.value.toLocaleString()} ${u}`}
                  style={{ width: `${pct}%`, background: seg.color }}
                />
              );
            })}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 12.5 }}>
            {fuelSegments.map((seg) => (
              <div key={seg.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 2,
                    background: seg.color,
                    display: 'inline-block',
                  }}
                />
                <span style={{ color: 'var(--text-2)' }}>{seg.label}:</span>
                <strong className="mono">
                  {seg.value.toLocaleString()} {u}
                </strong>
              </div>
            ))}
          </div>
        </div>

        <div
          className="split-4"
          style={{ border: 'none', borderTop: '1px solid var(--line)', borderRadius: 0 }}
        >
          <div className="grid-cell">
            <span className="k-label">Block / Ramp</span>
            <span className="k-value" style={{ color: 'var(--accent)' }}>
              {f.blockFuel.toLocaleString()}
            </span>
            <span className="k-note">Taxi: {f.taxiFuel.toLocaleString()} {u}</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Min Takeoff Fuel</span>
            <span className="k-value">{f.minTakeoffFuel.toLocaleString()}</span>
            <span className="k-note">Legal minimum ({u})</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Est. Landing Fuel</span>
            <span className="k-value">{f.estLandingFuel.toLocaleString()}</span>
            <span className="k-note">At {flight.destination.icao}</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Min Diversion Fuel</span>
            <span className="k-value" style={{ color: 'var(--warn)' }}>
              {minDiversion.toLocaleString()}
            </span>
            <span className="k-note">
              {flight.alternate ? `${flight.alternate.icao} + Reserve` : 'Final Reserve'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
