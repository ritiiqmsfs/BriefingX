import { useEffect, useState } from 'react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  FlightPlan,
} from '../types/aviation';
import { ProcedureMapSnippet } from './ProcedureMapSnippet';

interface ProceduresViewProps {
  phase: 'departure' | 'arrival';
  theme: 'light' | 'dark';
  flight: FlightPlan;
  activeRunway: string;
  arrAtis: DecodedAtis | null;
  missed: ArrivalMissedApproachPlan;
}

export function ProceduresView({
  phase,
  theme,
  flight,
  activeRunway,
  arrAtis,
  missed,
}: ProceduresViewProps) {
  const [selectedFixIdent, setSelectedFixIdent] = useState<string | null>(null);
  const [hoveredFixIdent, setHoveredFixIdent] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const isDep = phase === 'departure';
  const proc = isDep ? flight.sid : flight.star;
  const airport = isDep ? flight.origin : flight.destination;
  const activeIdent = hoveredFixIdent || selectedFixIdent;

  // Close expanded fullscreen map cleanly with Escape key
  useEffect(() => {
    if (!isMapExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMapExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMapExpanded]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Single Clean Header */}
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep ? 'SID' : 'STAR'} — <span style={{ color: 'var(--accent)' }}>{proc.ident}</span>
          </h1>
          <div className="section-sub">
            {airport.icao} · RWY {activeRunway || '--'} ·{' '}
            {isDep
              ? `Init Climb ${proc.initialClimbOrDescFt.toLocaleString()} ft · TA ${flight.origin.transitionAltFt.toLocaleString()} ft`
              : `${missed.expectedApproach} · TRL ${arrAtis?.transitionLevel || flight.destination.transitionLevel}`}{' '}
            · MSA {proc.msaFt.toLocaleString()} ft
          </div>
        </div>
        <span className={`tag ${isDep ? 'tag-accent' : 'tag-warn'}`}>
          {proc.fixes.length} WAYPOINTS · {proc.transition}
        </span>
      </div>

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

      {/* Compact Filed Route + Alternate (Arrival) */}
      <section className="panel">
        <div className="panel-bar" style={{ padding: '11px 18px' }}>
          <h2 className="panel-bar-title">Filed Route</h2>
          <span className="k-label">
            {flight.routeDistanceNm} NM · {flight.cruiseFl}
            {!isDep && flight.alternate ? ` · ALTN ${flight.alternate.icao}` : ''}
          </span>
        </div>
        <div className="panel-pad" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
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
