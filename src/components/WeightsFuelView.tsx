import { Fuel, Scale, Users } from 'lucide-react';
import type { FlightPlan } from '../types/aviation';

interface WeightsFuelViewProps {
  flight: FlightPlan;
}

function WeightMeter({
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{label}</span>
        <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>{actual.toLocaleString()}</strong> /{' '}
          {max.toLocaleString()} {unit}{' '}
          <span style={{ color }}>
            ({over ? `OVER ${Math.abs(margin).toLocaleString()}` : `${margin.toLocaleString()} margin · ${pct}%`})
          </span>
        </span>
      </div>
      <div className="meter-track">
        <div className="meter-fill" style={{ width: `${pct}%`, background: color }} />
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
    { label: 'Trip', value: f.tripFuel, color: '#2563eb' },
    { label: 'Contingency', value: f.contingencyFuel, color: '#0ea5e9' },
    { label: 'Alternate', value: f.alternateFuel, color: '#f59e0b' },
    { label: 'Final Reserve', value: f.finalReserveFuel, color: '#ef4444' },
    { label: 'Extra + Taxi', value: f.extraFuel + f.taxiFuel, color: '#22c55e' },
  ];

  const minDiversion = f.alternateFuel + f.finalReserveFuel;
  const holdingMargin = f.estLandingFuel - minDiversion;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Passengers & Payload */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Users size={17} color="var(--accent)" />
              Passengers, Baggage & Payload
            </h2>
            <div className="card-desc">
              SimBrief Loadsheet · Units in {u.toUpperCase()}
            </div>
          </div>
          <span className="pill pill-accent">{w.paxCount} PAX ON BOARD</span>
        </div>

        <div className="card-body">
          <div className="grid-4">
            <div className="stat-tile">
              <span className="stat-label">Passengers</span>
              <span className="stat-value">{w.paxCount}</span>
              <span className="stat-sub">
                {w.paxWeightEach} {u} avg / pax
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Baggage</span>
              <span className="stat-value">{w.bagCount} pcs</span>
              <span className="stat-sub">
                {w.bagWeightTotal.toLocaleString()} {u} total
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Cargo / Freight</span>
              <span className="stat-value">{w.cargoWeight.toLocaleString()}</span>
              <span className="stat-sub">{u} belly cargo</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Total Payload</span>
              <span className="stat-value">{w.payloadTotal.toLocaleString()}</span>
              <span className="stat-sub">
                OEW {w.oew.toLocaleString()} {u}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Structural Weight Limits */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Scale size={17} color="var(--ok)" />
              Structural Weight Limits
            </h2>
            <div className="card-desc">
              Real-time structural margin verification against aircraft certified limits
            </div>
          </div>
        </div>

        <div className="card-body" style={{ gap: 16 }}>
          <WeightMeter label="Zero Fuel Weight (ZFW)" actual={w.estZfw} max={w.maxZfw} unit={u} />
          <WeightMeter label="Takeoff Weight (TOW)" actual={w.estTow} max={w.maxTow} unit={u} />
          <WeightMeter label="Estimated Landing Weight (LDW)" actual={w.estLdw} max={w.maxLdw} unit={u} />
        </div>
      </section>

      {/* Visual Fuel Allocation */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Fuel size={17} color="var(--accent)" />
              Fuel Plan & Diversion Margin
            </h2>
            <div className="card-desc">
              Block Fuel {f.blockFuel.toLocaleString()} {u} · Avg Flow {f.avgFuelFlow.toLocaleString()} {u}/hr
            </div>
          </div>
          <span className={`pill ${holdingMargin >= 0 ? 'pill-ok' : 'pill-danger'}`}>
            Holding Margin {holdingMargin >= 0 ? '+' : ''}
            {holdingMargin.toLocaleString()} {u}
          </span>
        </div>

        <div className="card-body">
          {/* Stacked Fuel Bar */}
          <div className="fuel-stacked-bar" aria-label="Fuel breakdown bar">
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12.5 }}>
            {fuelSegments.map((seg) => (
              <div key={seg.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: seg.color,
                    display: 'inline-block',
                  }}
                />
                <span style={{ color: 'var(--text-secondary)' }}>{seg.label}:</span>
                <strong className="mono">
                  {seg.value.toLocaleString()} {u}
                </strong>
              </div>
            ))}
          </div>

          <div className="grid-4">
            <div className="stat-tile">
              <span className="stat-label">Block / Ramp</span>
              <span className="stat-value" style={{ color: 'var(--accent)' }}>
                {f.blockFuel.toLocaleString()}
              </span>
              <span className="stat-sub">Taxi: {f.taxiFuel.toLocaleString()} {u}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Min Takeoff Fuel</span>
              <span className="stat-value">{f.minTakeoffFuel.toLocaleString()}</span>
              <span className="stat-sub">{u} legal minimum</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Est. Landing Fuel</span>
              <span className="stat-value">{f.estLandingFuel.toLocaleString()}</span>
              <span className="stat-sub">At {flight.destination.icao}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Min Diversion Fuel</span>
              <span className="stat-value" style={{ color: 'var(--warn)' }}>
                {minDiversion.toLocaleString()}
              </span>
              <span className="stat-sub">
                {flight.alternate ? `Altn ${flight.alternate.icao} + Res` : 'Final Reserve'}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
