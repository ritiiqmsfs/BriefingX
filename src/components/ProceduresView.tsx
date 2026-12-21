import { useEffect, useState } from 'react';
import type {
  ApproachMinimaConfig,
  ApproachTypeId,
  DecodedAtis,
  FlightPlan,
} from '../types/aviation';
import { getDefaultMinimaForApproach } from '../engine/temEngine';
import { ProcedureMapSnippet } from './ProcedureMapSnippet';

interface ProceduresViewProps {
  phase: 'departure' | 'arrival';
  theme: 'light' | 'dark';
  flight: FlightPlan;
  activeRunway: string;
  arrAtis: DecodedAtis | null;
  approachMinima: ApproachMinimaConfig;
  onApproachMinimaChange: (next: ApproachMinimaConfig) => void;
}

const APPROACH_TYPES: ApproachTypeId[] = [
  'ILS CAT I',
  'ILS CAT II',
  'ILS CAT III',
  'RNP (LNAV/VNAV)',
  'LOC',
  'VOR',
  'VISUAL',
];

export function ProceduresView({
  phase,
  theme,
  flight,
  activeRunway,
  arrAtis,
  approachMinima,
  onApproachMinimaChange,
}: ProceduresViewProps) {
  const [selectedFixIdent, setSelectedFixIdent] = useState<string | null>(null);
  const [hoveredFixIdent, setHoveredFixIdent] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const isDep = phase === 'departure';
  const proc = isDep ? flight.sid : flight.star;
  const airport = isDep ? flight.origin : flight.destination;
  const activeIdent = hoveredFixIdent || selectedFixIdent;

  const maxMora = proc.fixes.reduce((acc, f) => Math.max(acc, f.moraFt || 0), 0);
  const safeAltLabel = maxMora > proc.msaFt ? `MSA ${proc.msaFt.toLocaleString()} / MORA ${maxMora.toLocaleString()} ft` : `MSA ${proc.msaFt.toLocaleString()} ft`;

  // Close expanded fullscreen map cleanly with Escape key
  useEffect(() => {
    if (!isMapExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMapExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMapExpanded]);

  const handleApproachTypeChange = (nextType: ApproachTypeId) => {
    onApproachMinimaChange(getDefaultMinimaForApproach(nextType, flight.destination.elevationFt));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Single Clean Header */}
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep ? 'SID & Safe Altitudes' : 'STAR, Approach & Minima'} —{' '}
            <span style={{ color: 'var(--accent)' }}>{proc.ident}</span>
          </h1>
          <div className="section-sub">
            {airport.icao} · RWY {activeRunway || '--'} · Transition {proc.transition}
          </div>
        </div>
        <span className={`tag ${isDep ? 'tag-accent' : 'tag-warn'}`}>
          {proc.fixes.length} WAYPOINTS
        </span>
      </div>

      {/* Phase-Specific Authoritative Clearance / Approach & Minima Strip */}
      {isDep ? (
        <div className="split-4">
          <div className="grid-cell">
            <span className="k-label">Runway & SID</span>
            <span className="k-value">
              RWY {activeRunway || '--'} · {proc.ident}
            </span>
            <span className="k-note">Transition: {proc.transition}</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Initial Stop Alt</span>
            <span className="k-value" style={{ color: 'var(--accent)' }}>
              {proc.initialClimbOrDescFt.toLocaleString()} ft
            </span>
            <span className="k-note">Verify clearance / FCU</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Transition Altitude</span>
            <span className="k-value">
              {flight.origin.transitionAltFt.toLocaleString()} ft
            </span>
            <span className="k-note">Set STD passing TA</span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Safe Terrain Alt</span>
            <span className="k-value">
              {proc.msaFt.toLocaleString()} ft
            </span>
            <span className="k-note">
              {maxMora > 0 ? `Max MORA ${maxMora.toLocaleString()} ft` : 'Departure sector MSA'}
            </span>
          </div>
        </div>
      ) : (
        <section className="panel">
          <div className="panel-bar" style={{ padding: '11px 18px' }}>
            <h2 className="panel-bar-title">Approach & Minima Setup</h2>
            <span className="tag tag-accent">
              {approachMinima.approachType} · {approachMinima.minimaType}{' '}
              {approachMinima.minimaFt.toLocaleString()} FT
            </span>
          </div>
          <div className="panel-pad proc-minima-grid">
            <div className="field">
              <label className="field-label" htmlFor="arr-approach-type">
                Expected Approach
              </label>
              <select
                id="arr-approach-type"
                className="select"
                style={{ padding: '7px 10px' }}
                value={approachMinima.approachType}
                onChange={(e) => handleApproachTypeChange(e.target.value as ApproachTypeId)}
              >
                {APPROACH_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="arr-minima-ft">
                Minima ({approachMinima.minimaType} ft MSL)
              </label>
              <input
                id="arr-minima-ft"
                type="number"
                step={10}
                className="input"
                style={{ padding: '7px 10px', fontVariantNumeric: 'tabular-nums' }}
                value={approachMinima.minimaFt}
                onChange={(e) =>
                  onApproachMinimaChange({
                    ...approachMinima,
                    minimaFt: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>

            <div className="field">
              <span className="field-label">RVR / Vis Min</span>
              <div className="info-box" style={{ padding: '7px 10px', fontVariantNumeric: 'tabular-nums' }}>
                {approachMinima.visMinLabel}
              </div>
            </div>

            <div className="field">
              <span className="field-label">TRL & Sector MSA</span>
              <div className="info-box" style={{ padding: '7px 10px', fontVariantNumeric: 'tabular-nums' }}>
                TRL {arrAtis?.transitionLevel || flight.destination.transitionLevel} · {safeAltLabel}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Backdrop Scrim when Map is Expanded Fullscreen */}
      {isMapExpanded && (
        <div
          className="proc-expand-scrim"
          onClick={() => setIsMapExpanded(false)}
          aria-hidden="true"
        />
      )}

      {/* Side-by-Side EFB Cockpit Split: Real Interactive Map (Left) + Synced Waypoints (Right) */}
      <section className={`panel proc-split-panel ${isMapExpanded ? 'is-expanded' : ''}`}>
        <div className="proc-map-col">
          <ProcedureMapSnippet
            phase={phase}
            theme={theme}
            airport={airport}
            procedure={proc}
            activeRunway={activeRunway}
            selectedFixIdent={selectedFixIdent}
            hoveredFixIdent={hoveredFixIdent}
            isExpanded={isMapExpanded}
            onToggleExpand={() => setIsMapExpanded((v) => !v)}
            onSelectFix={setSelectedFixIdent}
            onHoverFix={setHoveredFixIdent}
          />
        </div>

        <aside className="proc-list-col" aria-label="Procedure Waypoints">
          <div className="panel-bar" style={{ padding: '12px 16px' }}>
            <h2 className="panel-bar-title">
              {isMapExpanded ? `${proc.ident} Waypoints` : 'Waypoints'}
            </h2>
            <span className="k-label">{isDep ? 'Climb' : 'Descent'}</span>
          </div>

          {proc.fixes.length > 0 ? (
            <div className="proc-fix-scroll">
              {proc.fixes.map((fix, idx) => {
                const isActive = activeIdent === fix.ident;
                const altLabel =
                  fix.altRestriction ||
                  (fix.altitudeFt ? `${fix.altitudeFt.toLocaleString()} ft` : '—');
                const spdLabel = fix.speedRestriction || (fix.speedKt ? `${fix.speedKt}KT` : '—');

                return (
                  <button
                    key={`${fix.ident}-${idx}`}
                    type="button"
                    className={`proc-fix-row ${isActive ? 'active' : ''}`}
                    onMouseEnter={() => setHoveredFixIdent(fix.ident)}
                    onMouseLeave={() => setHoveredFixIdent(null)}
                    onClick={() =>
                      setSelectedFixIdent(selectedFixIdent === fix.ident ? null : fix.ident)
                    }
                  >
                    <div className="proc-fix-main">
                      <span className="proc-fix-idx">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="mono proc-fix-ident">{fix.ident}</span>
                      <span className="mono proc-fix-trk">
                        {String(fix.trackTrue).padStart(3, '0')}° · {fix.distanceNm} NM
                      </span>
                    </div>
                    <div className="proc-fix-limits mono">
                      <span style={{ color: isDep ? 'var(--accent)' : 'var(--warn)', fontWeight: 600 }}>
                        {altLabel}
                      </span>
                      <span style={{ color: 'var(--text)', fontWeight: 600 }}>{spdLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="panel-pad" style={{ fontSize: 13, color: 'var(--text-2)' }}>
              No discrete {isDep ? 'SID' : 'STAR'} fixes in OFP — expect radar vectors.
            </div>
          )}
        </aside>
      </section>

      {/* Compact Filed Route + Enroute Weather & Step Climbs + Alternate (Arrival) */}
      <section className="panel">
        <div className="panel-bar" style={{ padding: '11px 18px' }}>
          <h2 className="panel-bar-title">Filed Route & Enroute Profile</h2>
          <span className="k-label">
            {flight.routeDistanceNm} NM · {flight.cruiseFl}
            {!isDep && flight.alternate ? ` · ALTN ${flight.alternate.icao}` : ''}
          </span>
        </div>
        <div
          className="panel-pad"
          style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          {flight.enrouteWeather && (
            <div className="enroute-strip" aria-label="Enroute Weather and Step Climbs">
              <div className="enroute-cell">
                <span className="k-label">Avg Wind Comp</span>
                <strong
                  className="mono"
                  style={{
                    fontSize: 'var(--fs-sm)',
                    color:
                      flight.enrouteWeather.avgWindCompKt >= 0 ? 'var(--ok)' : 'var(--warn)',
                  }}
                >
                  {flight.enrouteWeather.avgWindCompKt >= 0
                    ? `TLW +${flight.enrouteWeather.avgWindCompKt} kt`
                    : `HDW ${Math.abs(flight.enrouteWeather.avgWindCompKt)} kt`}
                  {flight.enrouteWeather.avgWindDir !== null &&
                  flight.enrouteWeather.avgWindSpdKt !== null
                    ? ` (${String(flight.enrouteWeather.avgWindDir).padStart(3, '0')}°/${flight.enrouteWeather.avgWindSpdKt})`
                    : ''}
                </strong>
              </div>
              <div className="enroute-cell">
                <span className="k-label">ISA Deviation</span>
                <strong className="mono" style={{ fontSize: 'var(--fs-sm)' }}>
                  {flight.enrouteWeather.avgTempDevC !== null
                    ? `ISA ${flight.enrouteWeather.avgTempDevC >= 0 ? '+' : ''}${flight.enrouteWeather.avgTempDevC}°C`
                    : 'ISA 0°C'}
                </strong>
              </div>
              <div className="enroute-cell">
                <span className="k-label">Tropopause</span>
                <strong className="mono" style={{ fontSize: 'var(--fs-sm)' }}>
                  {flight.enrouteWeather.tropopauseFt
                    ? `FL${Math.round(flight.enrouteWeather.tropopauseFt / 100)}`
                    : '—'}
                </strong>
              </div>
              <div className="enroute-cell">
                <span className="k-label">Step Climbs</span>
                <strong
                  className="mono"
                  style={{
                    fontSize: 'var(--fs-sm)',
                    color:
                      flight.enrouteWeather.stepClimbs &&
                      flight.enrouteWeather.stepClimbs !== 'None'
                        ? 'var(--accent)'
                        : 'var(--text-2)',
                  }}
                >
                  {flight.enrouteWeather.stepClimbs || 'None'}
                </strong>
              </div>
            </div>
          )}

          <div className="raw-block" style={{ padding: '10px 14px' }}>
            {flight.routeString || 'Direct'}
          </div>
          {!isDep && flight.alternate?.metarRaw && (
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
              <strong style={{ color: 'var(--text)' }}>Alternate {flight.alternate.icao}:</strong>{' '}
              <span className="mono">{flight.alternate.metarRaw}</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
