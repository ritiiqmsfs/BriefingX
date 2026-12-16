import { useState } from 'react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  FlightPlan,
} from '../types/aviation';
import { ProcedureMapSnippet } from './ProcedureMapSnippet';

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
  const [selectedFixIdent, setSelectedFixIdent] = useState<string | null>(null);
  const isDep = phase === 'departure';
  const proc = isDep ? flight.sid : flight.star;
  const airport = isDep ? flight.origin : flight.destination;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep ? 'SID & Initial Climb' : 'STAR & Descent'} —{' '}
            <span style={{ color: 'var(--accent)' }}>{proc.ident}</span>
          </h1>
          <div className="section-sub">
            {airport.icao} ({airport.name}) · {isDep ? 'Departure' : 'Arrival'} RWY{' '}
            {activeRunway || '--'}
          </div>
        </div>
        <span className={`tag ${isDep ? 'tag-accent' : 'tag-warn'}`}>
          RWY {activeRunway || '--'} · {proc.ident}
        </span>
      </div>

      {/* Visualized SID / STAR Chart Map Snippet with Altitude & Speed Restrictions */}
      <ProcedureMapSnippet
        phase={phase}
        airport={airport}
        procedure={proc}
        activeRunway={activeRunway}
        selectedFixIdent={selectedFixIdent}
        onSelectFix={setSelectedFixIdent}
      />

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
            {isDep
              ? 'Confirm ATC clearance'
              : `Platform ${proc.initialClimbOrDescFt.toLocaleString()} ft`}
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
            {isDep ? 'Published SID Waypoints & Constraints' : 'Published STAR Waypoints & Constraints'}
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
                  <th>Alt Constraint</th>
                  <th>Speed Limit</th>
                  <th>Track</th>
                  <th>Dist</th>
                  <th>MORA</th>
                </tr>
              </thead>
              <tbody className="mono">
                {proc.fixes.map((fix, idx) => {
                  const active = selectedFixIdent === fix.ident;
                  return (
                    <tr
                      key={`${fix.ident}-${idx}`}
                      onClick={() => setSelectedFixIdent(active ? null : fix.ident)}
                      style={{
                        cursor: 'pointer',
                        background: active ? 'var(--accent-dim)' : undefined,
                      }}
                    >
                      <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{fix.ident}</td>
                      <td>{fix.viaAirway}</td>
                      <td style={{ fontWeight: 700 }}>
                        {fix.altRestriction ||
                          (fix.altitudeFt ? `${fix.altitudeFt.toLocaleString()} ft` : '—')}
                      </td>
                      <td style={{ color: 'var(--warn)', fontWeight: 600 }}>
                        {fix.speedRestriction || (fix.speedKt ? `${fix.speedKt} KT` : '—')}
                      </td>
                      <td>{String(fix.trackTrue).padStart(3, '0')}°</td>
                      <td>{fix.distanceNm} NM</td>
                      <td>{fix.moraFt ? `${fix.moraFt.toLocaleString()} ft` : '—'}</td>
                    </tr>
                  );
                })}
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
