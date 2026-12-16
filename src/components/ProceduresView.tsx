import { Compass, Fuel } from 'lucide-react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  FlightPlan,
} from '../types/aviation';

interface ProceduresViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  arrAtis: DecodedAtis | null;
  missed: ArrivalMissedApproachPlan;
}

export function ProceduresView({
  phase,
  flight,
  activeRunway,
  arrAtis,
  missed,
}: ProceduresViewProps) {
  const isDep = phase === 'departure';
  const proc = isDep ? flight.sid : flight.star;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Compass size={17} color="var(--accent)" />
              {isDep ? 'SID & Initial Departure Profile' : 'STAR & Descent Profile'}
            </h2>
            <div className="card-desc">
              {isDep
                ? `${flight.origin.icao} (${flight.origin.name}) · Runway ${activeRunway || '--'}`
                : `${flight.destination.icao} (${flight.destination.name}) · Runway ${activeRunway || '--'}`}
            </div>
          </div>
          <span className="pill pill-accent" style={{ fontSize: 12.5 }}>
            {proc.ident}
          </span>
        </div>

        <div className="card-body">
          <div className="grid-4">
            <div className="stat-tile">
              <span className="stat-label">{isDep ? 'SID / Exit Fix' : 'STAR / Entry Fix'}</span>
              <span className="stat-value" style={{ fontSize: 16 }}>
                {proc.ident}
              </span>
              <span className="stat-sub">Transition: {proc.transition}</span>
            </div>

            <div className="stat-tile">
              <span className="stat-label">{isDep ? 'Initial Climb' : 'Expected Approach'}</span>
              <span className="stat-value" style={{ fontSize: 16 }}>
                {isDep
                  ? `${proc.initialClimbOrDescFt.toLocaleString()} ft`
                  : missed.expectedApproach}
              </span>
              <span className="stat-sub">
                {isDep ? 'Verify ATC clearance' : `Platform ~${proc.initialClimbOrDescFt.toLocaleString()} ft`}
              </span>
            </div>

            <div className="stat-tile">
              <span className="stat-label">{isDep ? 'Transition Alt' : 'Transition Level'}</span>
              <span className="stat-value" style={{ fontSize: 16 }}>
                {isDep
                  ? `${flight.origin.transitionAltFt.toLocaleString()} ft`
                  : arrAtis?.transitionLevel || flight.destination.transitionLevel}
              </span>
              <span className="stat-sub">Altimeter STD ↔ QNH</span>
            </div>

            <div className="stat-tile">
              <span className="stat-label">Minimum Safe Alt</span>
              <span className="stat-value" style={{ fontSize: 16 }}>
                {proc.msaFt.toLocaleString()} ft
              </span>
              <span className="stat-sub">Sector MORA / Terrain</span>
            </div>
          </div>

          <div className="callout callout-info">
            <span>{proc.summary}</span>
          </div>

          {proc.fixes.length > 0 ? (
            <div className="table-wrap">
              <table className="efb-table">
                <thead>
                  <tr>
                    <th>Waypoint</th>
                    <th>Procedure</th>
                    <th>Est. Altitude</th>
                    <th>Speed (IAS)</th>
                    <th>Track</th>
                    <th>Leg Dist</th>
                    <th>Terrain MORA</th>
                  </tr>
                </thead>
                <tbody className="mono">
                  {proc.fixes.map((fix, idx) => (
                    <tr key={`${fix.ident}-${idx}`}>
                      <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{fix.ident}</td>
                      <td>{fix.viaAirway}</td>
                      <td>{fix.altitudeFt ? `${fix.altitudeFt.toLocaleString()} ft` : '—'}</td>
                      <td>{fix.speedKt ? `${fix.speedKt} kt` : '—'}</td>
                      <td>{String(fix.trackTrue).padStart(3, '0')}°</td>
                      <td>{fix.distanceNm} NM</td>
                      <td>{fix.moraFt ? `${fix.moraFt.toLocaleString()} ft` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="code-strip">
              No discrete {isDep ? 'SID' : 'STAR'} waypoints in OFP navlog — expect radar vectors.
            </div>
          )}
        </div>
      </section>

      {/* Full Filed ATC Route */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Filed ATC Route</h2>
            <div className="card-desc">
              {flight.origin.icao} → {flight.destination.icao} · {flight.routeDistanceNm} NM ·
              Cruise {flight.cruiseFl} · Cost Index {flight.costIndex}
            </div>
          </div>
          <span className="pill pill-muted">AIRAC {flight.airac}</span>
        </div>
        <div className="card-body">
          <div className="code-strip">{flight.routeString || 'Direct'}</div>
        </div>
      </section>

      {/* Alternate Airport Card (shown on Arrival) */}
      {!isDep && flight.alternate && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Fuel size={16} color="var(--warn)" />
              Filed Alternate: <span className="mono">{flight.alternate.icao}</span> ({flight.alternate.name})
            </h2>
            <span className="pill pill-warn">
              ALTN FUEL {flight.fuel.alternateFuel.toLocaleString()} {flight.fuel.unit}
            </span>
          </div>
          <div className="card-body">
            <div className="code-strip">
              {flight.alternate.metarRaw || 'Alternate METAR not included in OFP.'}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
