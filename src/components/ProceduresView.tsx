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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep ? 'SID & Initial Climb' : 'STAR & Descent'} —{' '}
            <span style={{ color: 'var(--accent)' }}>{proc.ident}</span>
          </h1>
          <div className="section-sub">
            {isDep
              ? `${flight.origin.icao} (${flight.origin.name}) · Departure RWY ${activeRunway || '--'}`
              : `${flight.destination.icao} (${flight.destination.name}) · Arrival RWY ${activeRunway || '--'}`}
          </div>
        </div>
        <span className="tag tag-accent">RWY {activeRunway || '--'}</span>
      </div>

      <div className="split-4">
        <div className="grid-cell">
          <span className="k-label">{isDep ? 'SID / Exit Fix' : 'STAR / Entry Fix'}</span>
          <span className="k-value" style={{ fontSize: 16 }}>
            {proc.ident}
          </span>
          <span className="k-note">Transition: {proc.transition}</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">{isDep ? 'Initial Climb' : 'Expected Approach'}</span>
          <span className="k-value" style={{ fontSize: 16 }}>
            {isDep ? `${proc.initialClimbOrDescFt.toLocaleString()} ft` : missed.expectedApproach}
          </span>
          <span className="k-note">
            {isDep ? 'Confirm ATC clearance' : `Platform ${proc.initialClimbOrDescFt.toLocaleString()} ft`}
          </span>
        </div>
        <div className="grid-cell">
          <span className="k-label">{isDep ? 'Transition Alt' : 'Transition Level'}</span>
          <span className="k-value" style={{ fontSize: 16 }}>
            {isDep
              ? `${flight.origin.transitionAltFt.toLocaleString()} ft`
              : arrAtis?.transitionLevel || flight.destination.transitionLevel}
          </span>
          <span className="k-note">STD ↔ QNH</span>
        </div>
        <div className="grid-cell">
          <span className="k-label">Sector MSA / MORA</span>
          <span className="k-value" style={{ fontSize: 16 }}>
            {proc.msaFt.toLocaleString()} ft
          </span>
          <span className="k-note">Minimum Safe Altitude</span>
        </div>
      </div>

      <div className="notice">
        <span>{proc.summary}</span>
      </div>

      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            {isDep ? 'Published SID Waypoints' : 'Published STAR Waypoints'}
          </h2>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            {proc.fixes.length} FIXES
          </span>
        </div>

        {proc.fixes.length > 0 ? (
          <div className="tech-table-wrap">
            <table className="tech-table">
              <thead>
                <tr>
                  <th>Fix</th>
                  <th>Procedure</th>
                  <th>Est. Altitude</th>
                  <th>IAS</th>
                  <th>Track</th>
                  <th>Distance</th>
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
          <div className="panel-pad">
            <div className="raw-block">
              No discrete {isDep ? 'SID' : 'STAR'} fixes in OFP navlog — expect radar vectors.
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">Filed ATC Route</h2>
          <span className="tag tag-muted">
            {flight.routeDistanceNm} NM · {flight.cruiseFl} · AIRAC {flight.airac}
          </span>
        </div>
        <div className="panel-pad">
          <div className="raw-block">{flight.routeString || 'Direct'}</div>
        </div>
      </section>

      {!isDep && flight.alternate && (
        <section className="panel">
          <div className="panel-bar">
            <h2 className="panel-bar-title">
              Filed Alternate — {flight.alternate.icao} ({flight.alternate.name})
            </h2>
            <span className="tag tag-warn">
              ALTN FUEL {flight.fuel.alternateFuel.toLocaleString()} {flight.fuel.unit}
            </span>
          </div>
          <div className="panel-pad">
            <div className="raw-block">
              {flight.alternate.metarRaw || 'Alternate METAR not present in OFP.'}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
