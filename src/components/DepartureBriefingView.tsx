import {
  AlertOctagon,
  Compass,
  Fuel,
  Scale,
  ShieldAlert,
  Users,
  Volume2,
} from 'lucide-react';
import type {
  DecodedAtis,
  DecodedMetar,
  EngineOutPlan,
  FlightPlan,
  WeatherAtisResult,
} from '../types/aviation';
import { MetarAtisPanel } from './MetarAtisPanel';

interface DepartureBriefingViewProps {
  flight: FlightPlan;
  activeRunway: string;
  onActiveRunwayChange: (rwy: string) => void;
  depMetar: DecodedMetar;
  depAtis: DecodedAtis | null;
  weatherFeed: WeatherAtisResult | null;
  tafRaw: string;
  isLoadingWx: boolean;
  onRefreshWx: () => void;
  manualMetar: string;
  manualAtis: string;
  onManualOverride: (metar: string, atis: string) => void;
  eop: EngineOutPlan;
  eoAccelAgl: number;
  onEoAccelAglChange: (val: number) => void;
  customEosidNotes: string;
  onCustomEosidNotesChange: (notes: string) => void;
  onPlayDepartureBriefing: () => void;
}

function WeightLimitBar({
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
  const near = !over && pct >= 95;
  const color = over ? '#ef4444' : near ? '#f59e0b' : '#22c55e';
  const margin = max - actual;

  return (
    <div className="weight-bar-group">
      <div className="weight-bar-header">
        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{label}</span>
        <span className="mono" style={{ fontSize: 12, color: over ? '#f87171' : 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>{actual.toLocaleString()}</strong> /{' '}
          {max.toLocaleString()} {unit} ({over ? `OVER ${Math.abs(margin).toLocaleString()}` : `${margin.toLocaleString()} margin`})
        </span>
      </div>
      <div className="weight-bar-track">
        <div className="weight-bar-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

export function DepartureBriefingView({
  flight,
  activeRunway,
  onActiveRunwayChange,
  depMetar,
  depAtis,
  weatherFeed,
  tafRaw,
  isLoadingWx,
  onRefreshWx,
  manualMetar,
  manualAtis,
  onManualOverride,
  eop,
  eoAccelAgl,
  onEoAccelAglChange,
  customEosidNotes,
  onCustomEosidNotesChange,
  onPlayDepartureBriefing,
}: DepartureBriefingViewProps) {
  const u = flight.weights.unit;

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
            Departure Briefing — <span className="mono">{flight.origin.icao}</span> RWY{' '}
            <span className="mono">{activeRunway || flight.origin.plannedRunway || '--'}</span>
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            {flight.aircraftName} ({flight.aircraftIcao}) · SID{' '}
            <span className="mono" style={{ color: 'var(--accent-sky)' }}>
              {flight.sid.ident}
            </span>{' '}
            · Cruise <span className="mono">{flight.cruiseFl}</span>
          </div>
        </div>
        <button
          id="play-departure-briefing-btn"
          type="button"
          className="btn btn-primary"
          onClick={onPlayDepartureBriefing}
        >
          <Volume2 size={16} />
          Play Spoken Departure Briefing
        </button>
      </div>

      {/* 1. Departure METAR & ATIS */}
      <MetarAtisPanel
        title="Departure Weather & ATIS"
        phase="departure"
        icao={flight.origin.icao}
        airportName={flight.origin.name}
        elevationFt={flight.origin.elevationFt}
        activeRunway={activeRunway}
        onActiveRunwayChange={onActiveRunwayChange}
        metar={depMetar}
        atis={depAtis}
        weatherFeed={weatherFeed}
        tafRaw={tafRaw}
        isLoading={isLoadingWx}
        onRefresh={onRefreshWx}
        manualMetar={manualMetar}
        manualAtis={manualAtis}
        onManualOverride={onManualOverride}
      />

      {/* 2. SID & Initial Routing + 3. Weights, PAX & Fuel */}
      <div className="grid-2">
        {/* SID & Route Profile */}
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <Compass size={17} color="#38bdf8" />
              <div>
                <h2 className="panel-title">SID & Initial Climb Profile</h2>
                <div className="panel-subtitle">
                  Published departure waypoints, constraints & minimum safe altitude
                </div>
              </div>
            </div>
            <span className="badge badge-sky">{flight.sid.ident}</span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="grid-3">
              <div className="metric-box">
                <span className="metric-box-label">SID / Exit</span>
                <span className="metric-box-value">{flight.sid.ident}</span>
                <span className="metric-box-sub">Exit Fix: {flight.sid.transition}</span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Init Climb / TA</span>
                <span className="metric-box-value">
                  {flight.sid.initialClimbOrDescFt.toLocaleString()} ft
                </span>
                <span className="metric-box-sub">
                  TA {flight.origin.transitionAltFt.toLocaleString()} ft
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Departure MSA</span>
                <span className="metric-box-value">{flight.sid.msaFt.toLocaleString()} ft</span>
                <span className="metric-box-sub">Navlog MORA / Terrain</span>
              </div>
            </div>

            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {flight.sid.summary}
            </div>

            {flight.sid.fixes.length > 0 ? (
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
                    {flight.sid.fixes.map((fix, idx) => (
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
                No discrete SID fixes in OFP navlog — expect radar vectors after departure.
              </div>
            )}

            <div>
              <span className="meta-label" style={{ display: 'block', marginBottom: 6 }}>
                Filed ATC Route ({flight.routeDistanceNm} NM)
              </span>
              <div className="raw-strip" style={{ fontSize: 12 }}>
                {flight.routeString || 'Direct'}
              </div>
            </div>
          </div>
        </section>

        {/* Weights, Passengers & Fuel */}
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <Scale size={17} color="#22c55e" />
              <div>
                <h2 className="panel-title">Weights, Passengers & Fuel</h2>
                <div className="panel-subtitle">
                  SimBrief loadsheet & structural limits ({u.toUpperCase()})
                </div>
              </div>
            </div>
            <span className="badge badge-emerald">
              <Users size={12} /> {flight.weights.paxCount} PAX
            </span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid-4">
              <div className="metric-box">
                <span className="metric-box-label">Passengers</span>
                <span className="metric-box-value">{flight.weights.paxCount}</span>
                <span className="metric-box-sub">
                  {flight.weights.paxWeightEach} {u}/pax
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Baggage</span>
                <span className="metric-box-value">{flight.weights.bagCount} pcs</span>
                <span className="metric-box-sub">
                  {flight.weights.bagWeightTotal.toLocaleString()} {u}
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Cargo</span>
                <span className="metric-box-value">
                  {flight.weights.cargoWeight.toLocaleString()}
                </span>
                <span className="metric-box-sub">{u} freight</span>
              </div>
              <div className="metric-box">
                <span className="metric-box-label">Total Payload</span>
                <span className="metric-box-value">
                  {flight.weights.payloadTotal.toLocaleString()}
                </span>
                <span className="metric-box-sub">
                  OEW {flight.weights.oew.toLocaleString()} {u}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <WeightLimitBar
                label="Zero Fuel Weight (ZFW)"
                actual={flight.weights.estZfw}
                max={flight.weights.maxZfw}
                unit={u}
              />
              <WeightLimitBar
                label="Takeoff Weight (TOW)"
                actual={flight.weights.estTow}
                max={flight.weights.maxTow}
                unit={u}
              />
              <WeightLimitBar
                label="Est. Landing Weight (LDW)"
                actual={flight.weights.estLdw}
                max={flight.weights.maxLdw}
                unit={u}
              />
            </div>

            <div className="divider" style={{ margin: '4px 0' }} />

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 10,
                }}
              >
                <Fuel size={14} color="#38bdf8" />
                <span className="meta-label">Fuel Breakdown ({u.toUpperCase()})</span>
              </div>
              <div className="grid-3">
                <div className="metric-box">
                  <span className="metric-box-label">Block Fuel</span>
                  <span className="metric-box-value" style={{ color: 'var(--accent-sky)' }}>
                    {flight.fuel.blockFuel.toLocaleString()}
                  </span>
                  <span className="metric-box-sub">Taxi: {flight.fuel.taxiFuel} {u}</span>
                </div>
                <div className="metric-box">
                  <span className="metric-box-label">Trip + Cont</span>
                  <span className="metric-box-value">
                    {flight.fuel.tripFuel.toLocaleString()}
                  </span>
                  <span className="metric-box-sub">
                    Cont: {flight.fuel.contingencyFuel.toLocaleString()} {u}
                  </span>
                </div>
                <div className="metric-box">
                  <span className="metric-box-label">Altn + FinRes</span>
                  <span className="metric-box-value">
                    {(flight.fuel.alternateFuel + flight.fuel.finalReserveFuel).toLocaleString()}
                  </span>
                  <span className="metric-box-sub">
                    Extra: {flight.fuel.extraFuel.toLocaleString()} {u}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 4. Engine Out Procedures (EOP / EOSID) */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <ShieldAlert size={17} color="#f59e0b" />
            <div>
              <h2 className="panel-title">
                Engine Out Procedures (EOP / EOSID) — RWY <span className="mono">{eop.runway}</span>
              </h2>
              <div className="panel-subtitle">
                Aircraft SOP Profile: {eop.familyLabel} ({flight.aircraftIcao})
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--text-secondary)',
              }}
            >
              EO Accel Height (AGL)
              <select
                className="select-field mono"
                style={{ padding: '4px 8px' }}
                value={eoAccelAgl}
                onChange={(e) => onEoAccelAglChange(Number(e.target.value))}
              >
                <option value={1000}>1,000 ft AGL</option>
                <option value={1500}>1,500 ft AGL (Std)</option>
                <option value={2000}>2,000 ft AGL</option>
                <option value={3000}>3,000 ft AGL (High Terrain)</option>
              </select>
            </label>
            <span className="badge badge-amber">
              EO ACCEL {eop.eoAccelAltFt.toLocaleString()} FT MSL
            </span>
          </div>
        </div>

        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {eop.overweightLanding && (
            <div className="alert-bar alert-warning">
              <AlertOctagon size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{eop.returnOrDivertPlan}</span>
            </div>
          )}

          <div className="grid-2">
            <div>
              <span className="meta-label" style={{ display: 'block', marginBottom: 8, color: '#f87171' }}>
                Before V1 — Rejected Takeoff (RTO)
              </span>
              <ol className="sop-list">
                {eop.rtoBeforeV1.map((step, i) => (
                  <li key={i}>
                    <span className="sop-step-num" style={{ color: '#f87171', background: 'var(--accent-crimson-soft)' }}>
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <span className="meta-label" style={{ display: 'block', marginBottom: 8, color: '#fbbf24' }}>
                At or After V1 — Continue Takeoff & OEI Climb
              </span>
              <ol className="sop-list">
                {eop.afterV1Immediate.map((step, i) => (
                  <li key={i}>
                    <span className="sop-step-num" style={{ color: '#fbbf24', background: 'var(--accent-amber-soft)' }}>
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="grid-2">
            <div className="metric-box">
              <span className="metric-box-label">EOSID Lateral & Vertical Profile</span>
              <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 4 }}>
                {eop.eosidLateral}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                {eop.eosidVertical}
              </div>
            </div>

            <div className="metric-box">
              <span className="metric-box-label">Flap Retraction & Return Plan</span>
              <div style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 4 }}>
                {eop.flapRetractionGuidance}
              </div>
              {!eop.overweightLanding && (
                <div style={{ fontSize: 12, color: '#4ade80', marginTop: 6 }}>
                  {eop.returnOrDivertPlan}
                </div>
              )}
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="custom-eosid-input">
              Airport-Specific EOSID / Terrain Notes (included automatically in Spoken Briefing)
            </label>
            <input
              id="custom-eosid-input"
              className="input-field"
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
