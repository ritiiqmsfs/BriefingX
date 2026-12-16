import {
  AlertTriangle,
  Compass,
  Fuel,
  PlaneLanding,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  DecodedMetar,
  FlightPlan,
  WeatherAtisResult,
} from '../types/aviation';
import { MetarAtisPanel } from './MetarAtisPanel';

interface ArrivalBriefingViewProps {
  flight: FlightPlan;
  activeRunway: string;
  onActiveRunwayChange: (rwy: string) => void;
  arrMetar: DecodedMetar;
  arrAtis: DecodedAtis | null;
  weatherFeed: WeatherAtisResult | null;
  tafRaw: string;
  isLoadingWx: boolean;
  onRefreshWx: () => void;
  manualMetar: string;
  manualAtis: string;
  onManualOverride: (metar: string, atis: string) => void;
  missed: ArrivalMissedApproachPlan;
  onPlayArrivalBriefing: () => void;
}

export function ArrivalBriefingView({
  flight,
  activeRunway,
  onActiveRunwayChange,
  arrMetar,
  arrAtis,
  weatherFeed,
  tafRaw,
  isLoadingWx,
  onRefreshWx,
  manualMetar,
  manualAtis,
  onManualOverride,
  missed,
  onPlayArrivalBriefing,
}: ArrivalBriefingViewProps) {
  const u = flight.weights.unit;
  const ldwPct =
    flight.weights.maxLdw > 0
      ? Math.min(100, Math.round((flight.weights.estLdw / flight.weights.maxLdw) * 100))
      : 0;
  const extraAtDest = flight.fuel.estLandingFuel - missed.decisionFuel;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Action Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Arrival Briefing — <span className="mono">{flight.destination.icao}</span> RWY{' '}
            <span className="mono">{activeRunway || flight.destination.plannedRunway || '--'}</span>
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            STAR{' '}
            <span className="mono" style={{ color: 'var(--accent-sky)' }}>
              {flight.star.ident}
            </span>{' '}
            · Expected <span className="mono">{missed.expectedApproach}</span> · TRL{' '}
            <span className="mono">{arrAtis?.transitionLevel || flight.destination.transitionLevel}</span>
          </div>
        </div>
        <button
          id="play-arrival-briefing-btn"
          type="button"
          className="btn btn-primary"
          onClick={onPlayArrivalBriefing}
        >
          <Volume2 size={16} />
          Play Spoken Arrival Briefing
        </button>
      </div>

      {/* 1. Destination Weather & ATIS */}
      <MetarAtisPanel
        title="Destination Weather & ATIS"
        phase="arrival"
        icao={flight.destination.icao}
        airportName={flight.destination.name}
        elevationFt={flight.destination.elevationFt}
        activeRunway={activeRunway}
        onActiveRunwayChange={onActiveRunwayChange}
        metar={arrMetar}
        atis={arrAtis}
        weatherFeed={weatherFeed}
        tafRaw={tafRaw}
        isLoading={isLoadingWx}
        onRefresh={onRefreshWx}
        manualMetar={manualMetar}
        manualAtis={manualAtis}
        onManualOverride={onManualOverride}
      />

      {/* 2. STAR Profile + Landing Weights & Diversion Fuel */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <Compass size={17} color="#38bdf8" />
              <div>
                <h2 className="panel-title">STAR & Descent Constraints</h2>
                <div className="panel-subtitle">
                  Published arrival waypoints, crossing altitudes & arrival MORA
                </div>
              </div>
            </div>
            <span className="badge badge-sky">{flight.star.ident}</span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="grid-3">
              <div className="metric-box">
                <span className="metric-box-label">STAR / Entry</span>
                <span className="metric-box-value">{flight.star.ident}</span>
                <span className="metric-box-sub">Entry Fix: {flight.star.transition}</span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Expected Approach</span>
                <span className="metric-box-value" style={{ fontSize: 14 }}>
                  {missed.expectedApproach}
                </span>
                <span className="metric-box-sub">
                  TRL {arrAtis?.transitionLevel || flight.destination.transitionLevel}
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Arrival MSA</span>
                <span className="metric-box-value">{flight.star.msaFt.toLocaleString()} ft</span>
                <span className="metric-box-sub">Max Sector MORA</span>
              </div>
            </div>

            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {flight.star.summary}
            </div>

            {flight.star.fixes.length > 0 ? (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Waypoint</th>
                      <th>Procedure</th>
                      <th>Est. Alt</th>
                      <th>IAS</th>
                      <th>Track</th>
                      <th>Dist</th>
                      <th>MORA</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {flight.star.fixes.map((fix, idx) => (
                      <tr key={`${fix.ident}-${idx}`}>
                        <td style={{ fontWeight: 700, color: 'var(--accent-sky)' }}>{fix.ident}</td>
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
              <div className="raw-strip" style={{ fontSize: 12 }}>
                No discrete STAR waypoints in OFP navlog — expect radar vectors to final approach.
              </div>
            )}
          </div>
        </section>

        {/* Landing Performance, Fuel Margin & Alternate */}
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <PlaneLanding size={17} color="#22c55e" />
              <div>
                <h2 className="panel-title">Landing Weights, Fuel & Alternate</h2>
                <div className="panel-subtitle">
                  Structural margin, holding capability & diversion trigger
                </div>
              </div>
            </div>
            <span className={`badge ${missed.overMaxLandingWeight ? 'badge-crimson' : 'badge-emerald'}`}>
              {missed.overMaxLandingWeight ? 'OVER MLW' : 'WITHIN MLW'}
            </span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="weight-bar-group">
              <div className="weight-bar-header">
                <span style={{ fontWeight: 600 }}>Estimated Landing Weight (LDW)</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  <strong>{flight.weights.estLdw.toLocaleString()}</strong> /{' '}
                  {flight.weights.maxLdw.toLocaleString()} {u} (
                  {missed.overMaxLandingWeight
                    ? `OVER ${Math.abs(missed.landingWeightMargin).toLocaleString()}`
                    : `${missed.landingWeightMargin.toLocaleString()} margin`}
                  )
                </span>
              </div>
              <div className="weight-bar-track">
                <div
                  className="weight-bar-fill"
                  style={{
                    width: `${ldwPct}%`,
                    backgroundColor: missed.overMaxLandingWeight
                      ? '#ef4444'
                      : ldwPct > 94
                      ? '#f59e0b'
                      : '#22c55e',
                  }}
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="metric-box">
                <span className="metric-box-label">Est. Landing Fuel</span>
                <span className="metric-box-value" style={{ color: 'var(--accent-sky)' }}>
                  {flight.fuel.estLandingFuel.toLocaleString()} {u}
                </span>
                <span className="metric-box-sub">At destination touchdown</span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Min Diversion Fuel</span>
                <span className="metric-box-value" style={{ color: '#fbbf24' }}>
                  {missed.decisionFuel.toLocaleString()} {u}
                </span>
                <span className="metric-box-sub">Altn + Final Reserve</span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Holding Margin</span>
                <span
                  className="metric-box-value"
                  style={{ color: extraAtDest >= 0 ? '#4ade80' : '#f87171' }}
                >
                  {extraAtDest >= 0 ? '+' : ''}
                  {extraAtDest.toLocaleString()} {u}
                </span>
                <span className="metric-box-sub">
                  {flight.fuel.avgFuelFlow > 0 && extraAtDest > 0
                    ? `~${Math.round((extraAtDest / flight.fuel.avgFuelFlow) * 60)} min extra`
                    : 'Above diversion fuel'}
                </span>
              </div>
            </div>

            {flight.alternate ? (
              <div
                style={{
                  padding: 13,
                  background: 'var(--bg-recessed)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Fuel size={14} color="#f59e0b" />
                    Filed Alternate: <span className="mono">{flight.alternate.icao}</span> ({flight.alternate.name})
                  </span>
                  <span className="badge badge-neutral">
                    ALTN FUEL {flight.fuel.alternateFuel.toLocaleString()} {u}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {flight.alternate.metarRaw || 'Alternate METAR not included in OFP.'}
                </div>
              </div>
            ) : (
              <div className="alert-bar alert-info">
                <AlertTriangle size={15} />
                <span>No destination alternate filed on this OFP.</span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. Missed Approach & Single-Engine (OEI) Go-Around */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <ShieldAlert size={17} color="#f59e0b" />
            <div>
              <h2 className="panel-title">
                Missed Approach & OEI Go-Around — RWY <span className="mono">{missed.runway}</span>
              </h2>
              <div className="panel-subtitle">
                Stabilized approach criteria, go-around callouts & single-engine contingency
              </div>
            </div>
          </div>
          <span className="badge badge-amber">
            MAA ~{missed.missedApproachAltFt.toLocaleString()} FT
          </span>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <ol className="sop-list">
            {missed.goAroundSteps.map((step, idx) => (
              <li key={idx}>
                <span className="sop-step-num">{idx + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <div className="alert-bar alert-caution">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{missed.oeiGoAroundNote}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
