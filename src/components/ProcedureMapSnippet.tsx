import { useMemo, useState } from 'react';
import type { AirportInfo, ProcedureFix, ProcedureInfo } from '../types/aviation';
import { parseRunwayHeading } from '../engine/metarDecoder';

interface ProcedureMapSnippetProps {
  phase: 'departure' | 'arrival';
  airport: AirportInfo;
  procedure: ProcedureInfo;
  activeRunway: string;
  selectedFixIdent: string | null;
  onSelectFix: (ident: string | null) => void;
}

interface ProjectedPoint {
  id: string;
  isAirport: boolean;
  lat: number;
  lon: number;
  x: number;
  y: number;
  fix?: ProcedureFix;
}

function formatCoord(val: number, pos: string, neg: string): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = Math.round((abs - deg) * 60);
  return `${dir}${String(deg).padStart(2, '0')}°${String(min).padStart(2, '0')}'`;
}

// Parse altitude constraint style: '+5,000' -> at-or-above (bar below), '-FL150' -> at-or-below (bar above), '5,000' -> exact (both bars)
function parseAltBadge(raw: string | undefined, altFt: number): {
  text: string;
  above: boolean;
  below: boolean;
} {
  const s = (raw || '').trim();
  if (s.startsWith('+')) return { text: s.slice(1), above: true, below: false };
  if (s.startsWith('-')) return { text: s.slice(1), above: false, below: true };
  if (s.endsWith('A')) return { text: s.slice(0, -1), above: true, below: false };
  if (s.endsWith('B')) return { text: s.slice(0, -1), above: false, below: true };
  if (s) return { text: s, above: true, below: true };
  if (altFt > 0) return { text: `${altFt.toLocaleString()}`, above: false, below: false };
  return { text: '', above: false, below: false };
}

export function ProcedureMapSnippet({
  phase,
  airport,
  procedure,
  activeRunway,
  selectedFixIdent,
  onSelectFix,
}: ProcedureMapSnippetProps) {
  const [showRings, setShowRings] = useState(true);
  const [showLegLabels, setShowLegLabels] = useState(true);
  const [showMora, setShowMora] = useState(true);

  const isSid = phase === 'departure';
  const strokeColor = isSid ? '#00c4d4' : '#f59e0b';
  const rwyHdg = parseRunwayHeading(activeRunway) ?? 0;

  // Build ordered geographic path: SID = [Airport, ...fixes], STAR = [...fixes, Airport]
  const mapData = useMemo(() => {
    const W = 900;
    const H = 400;
    const padX = 120;
    const padY = 66;

    const baseLat = airport.posLat || 50.0;
    const baseLon = airport.posLon || 8.5;

    // Synthesize coordinates via track/distance dead-reckoning if any fix lacks lat/lon
    const fixesWithCoords: ProcedureFix[] = [];
    let curLat = baseLat;
    let curLon = baseLon;
    const cosBase = Math.max(0.25, Math.cos((baseLat * Math.PI) / 180));

    for (const f of procedure.fixes) {
      if (f.posLat && f.posLon) {
        fixesWithCoords.push(f);
        curLat = f.posLat;
        curLon = f.posLon;
      } else {
        const distDeg = Math.max(3, f.distanceNm || 8) / 60;
        const rad = ((f.trackTrue || rwyHdg) * Math.PI) / 180;
        curLat += distDeg * Math.cos(rad);
        curLon += (distDeg * Math.sin(rad)) / cosBase;
        fixesWithCoords.push({ ...f, posLat: curLat, posLon: curLon });
      }
    }

    const rawNodes: { id: string; isAirport: boolean; lat: number; lon: number; fix?: ProcedureFix }[] =
      isSid
        ? [
            { id: airport.icao, isAirport: true, lat: baseLat, lon: baseLon },
            ...fixesWithCoords.map((f) => ({
              id: f.ident,
              isAirport: false,
              lat: f.posLat,
              lon: f.posLon,
              fix: f,
            })),
          ]
        : [
            ...fixesWithCoords.map((f) => ({
              id: f.ident,
              isAirport: false,
              lat: f.posLat,
              lon: f.posLon,
              fix: f,
            })),
            { id: airport.icao, isAirport: true, lat: baseLat, lon: baseLon },
          ];

    const avgLat =
      rawNodes.reduce((acc, p) => acc + p.lat, 0) / Math.max(1, rawNodes.length);
    const cosLat = Math.max(0.25, Math.cos((avgLat * Math.PI) / 180));

    // Convert to aspect-corrected NM space centered on bounding box
    const nmPts = rawNodes.map((p) => ({
      ...p,
      nx: p.lon * 60 * cosLat,
      ny: -p.lat * 60,
    }));

    const xs = nmPts.map((p) => p.nx);
    const ys = nmPts.map((p) => p.ny);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const spanX = Math.max(12, maxX - minX);
    const spanY = Math.max(8, maxY - minY);
    const scale = Math.min((W - padX * 2) / spanX, (H - padY * 2) / spanY);

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const projected: ProjectedPoint[] = nmPts.map((p) => ({
      id: p.id,
      isAirport: p.isAirport,
      lat: p.lat,
      lon: p.lon,
      x: W / 2 + (p.nx - cx) * scale,
      y: H / 2 + (p.ny - cy) * scale,
      fix: p.fix,
    }));

    const aptNode = projected.find((p) => p.isAirport) || projected[0];
    const pxPerNm = scale;

    return { W, H, projected, aptNode, pxPerNm, avgLat, minLat: Math.min(...rawNodes.map(n => n.lat)), maxLat: Math.max(...rawNodes.map(n => n.lat)), minLon: Math.min(...rawNodes.map(n => n.lon)), maxLon: Math.max(...rawNodes.map(n => n.lon)) };
  }, [airport, procedure.fixes, isSid, rwyHdg]);

  const { W, H, projected, aptNode, pxPerNm } = mapData;
  const polylineStr = projected.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <section className="panel">
      <div className="panel-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2 className="panel-bar-title">
            {isSid ? 'SID' : 'STAR'} Chart Map Snippet — {procedure.ident}
          </h2>
          <span className={`tag ${isSid ? 'tag-accent' : 'tag-warn'}`}>
            RWY {activeRunway || '--'} · MSA {procedure.msaFt.toLocaleString()} FT
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${showRings ? 'btn-accent' : ''}`}
            onClick={() => setShowRings((v) => !v)}
          >
            DME Rings
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showLegLabels ? 'btn-accent' : ''}`}
            onClick={() => setShowLegLabels((v) => !v)}
          >
            Track / Dist
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showMora ? 'btn-accent' : ''}`}
            onClick={() => setShowMora((v) => !v)}
          >
            MORA
          </button>
        </div>
      </div>

      <div className="panel-pad" style={{ padding: 14 }}>
        <div
          style={{
            background: 'var(--bg-inset)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
          }}
        >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            style={{ display: 'block', maxHeight: 420 }}
            role="img"
            aria-label={`${procedure.ident} ${isSid ? 'SID' : 'STAR'} map snippet with altitude and speed restrictions`}
          >
            <defs>
              <pattern id="chart-grid" width="60" height="60" patternUnits="userSpaceOnUse">
                <path
                  d="M 60 0 L 0 0 0 60"
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>

            {/* Chart Background & Graticule */}
            <rect width={W} height={H} fill="url(#chart-grid)" />

            {/* North Compass Indicator (top-right) */}
            <g transform="translate(856 34)">
              <line x1="0" y1="16" x2="0" y2="-10" stroke="var(--text-3)" strokeWidth="1.4" />
              <polygon points="0,-14 -4,-6 4,-6" fill="var(--accent)" />
              <text x="0" y="28" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700" fill="var(--text-3)">
                N TRUE
              </text>
            </g>

            {/* Coordinate Corner Ticks */}
            <text x="12" y="18" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
              {formatCoord(mapData.maxLat, 'N', 'S')} · {formatCoord(mapData.minLon, 'E', 'W')}
            </text>
            <text x="12" y={H - 10} fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
              {airport.icao} ELEV {airport.elevationFt} FT · TA {airport.transitionAltFt.toLocaleString()} FT / TRL {airport.transitionLevel}
            </text>

            {/* Concentric DME Range Rings centered on Airport */}
            {showRings && aptNode && (
              <g>
                {[10, 20, 30, 45].map((nm) => {
                  const r = nm * pxPerNm;
                  if (r < 24 || r > 620) return null;
                  return (
                    <g key={nm}>
                      <circle
                        cx={aptNode.x}
                        cy={aptNode.y}
                        r={r}
                        fill="none"
                        stroke="var(--line-strong)"
                        strokeWidth="0.9"
                        strokeDasharray="4 5"
                      />
                      <text
                        x={aptNode.x - r * 0.72}
                        y={aptNode.y + r * 0.72}
                        fontSize="9"
                        fontFamily="var(--font-mono)"
                        fill="var(--text-3)"
                      >
                        {nm}NM
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* Sector MORA Badge */}
            {showMora && (
              <g transform="translate(768 340)">
                <rect
                  x="0"
                  y="0"
                  width="116"
                  height="44"
                  rx="3"
                  fill="var(--bg-panel)"
                  stroke="var(--line-strong)"
                />
                <text x="58" y="16" textAnchor="middle" fontSize="9" fontFamily="var(--font-mono)" fill="var(--text-3)">
                  SECTOR MSA
                </text>
                <text x="58" y="34" textAnchor="middle" fontSize="14" fontFamily="var(--font-mono)" fontWeight="800" fill="var(--accent)">
                  {procedure.msaFt.toLocaleString()} FT
                </text>
              </g>
            )}

            {/* Procedure Route Polyline */}
            <polyline
              points={polylineStr}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.8"
              strokeLinejoin="round"
            />

            {/* Leg Arrows + Track/Distance Labels */}
            {projected.slice(0, -1).map((a, i) => {
              const b = projected[i + 1];
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
              const legFix = isSid ? b.fix : a.fix;
              const segLen = Math.hypot(b.x - a.x, b.y - a.y);

              return (
                <g key={`leg-${i}`}>
                  <g transform={`translate(${mx} ${my}) rotate(${angle})`}>
                    <polygon points="5,0 -4,-4 -4,4" fill={strokeColor} />
                  </g>
                  {showLegLabels && legFix && segLen > 88 && (
                    <g transform={`translate(${mx} ${my + (i % 2 === 0 ? 15 : -13)})`}>
                      <rect
                        x="-36"
                        y="-9"
                        width="72"
                        height="15"
                        rx="2"
                        fill="var(--bg-inset)"
                        opacity="0.92"
                      />
                      <text
                        x="0"
                        y="2"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fontWeight="600"
                        fill="var(--text-2)"
                      >
                        {String(legFix.trackTrue).padStart(3, '0')}° · {legFix.distanceNm}NM
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Airport Symbol + Oriented Runway */}
            {aptNode && (
              <g transform={`translate(${aptNode.x} ${aptNode.y})`}>
                <circle r="11" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
                <g transform={`rotate(${rwyHdg})`}>
                  <rect x="-2.2" y="-9" width="4.4" height="18" fill="var(--text)" />
                </g>
                <rect
                  x="-32"
                  y="15"
                  width="64"
                  height="20"
                  rx="2"
                  fill="var(--bg-panel)"
                  stroke="var(--accent)"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="29"
                  textAnchor="middle"
                  fontSize="11"
                  fontFamily="var(--font-mono)"
                  fontWeight="800"
                  fill="var(--accent)"
                >
                  {airport.icao}
                </text>
              </g>
            )}

            {/* Waypoint Symbols & Jeppesen Altitude/Speed Callout Boxes */}
            {projected
              .filter((p) => !p.isAirport && p.fix)
              .map((p, idx) => {
                const fix = p.fix!;
                const isSelected = selectedFixIdent === fix.ident;
                const alt = parseAltBadge(fix.altRestriction, fix.altitudeFt);
                const spd = fix.speedRestriction || (fix.speedKt ? `${fix.speedKt}KT` : '');

                // Alternate above/below with generous 26px vertical clearance so boxes stay crisp & non-overlapping
                const placeAbove = idx % 2 === 0;
                const boxW = 104;
                const boxH = spd ? 46 : 33;
                const nearAirport =
                  aptNode && Math.hypot(p.x - aptNode.x, p.y - aptNode.y) < 110;
                const horizNudge = nearAirport ? (p.x <= aptNode.x ? -32 : 32) : 0;
                const bx = Math.max(8, Math.min(W - boxW - 8, p.x - boxW / 2 + horizNudge));
                const by = placeAbove
                  ? Math.max(24, p.y - boxH - 26)
                  : Math.min(H - boxH - 22, p.y + 26);

                return (
                  <g
                    key={fix.ident}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectFix(isSelected ? null : fix.ident)}
                  >
                    {/* Leader line */}
                    <line
                      x1={p.x}
                      y1={p.y}
                      x2={bx + boxW / 2}
                      y2={placeAbove ? by + boxH : by}
                      stroke={isSelected ? '#ffffff' : 'var(--line-strong)'}
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />

                    {/* RNAV 4-Point Waypoint Star */}
                    <g transform={`translate(${p.x} ${p.y})`}>
                      {isSelected && (
                        <circle r="11" fill="none" stroke={strokeColor} strokeWidth="1.6" />
                      )}
                      <path
                        d="M 0 -7 L 2.2 -2.2 L 7 0 L 2.2 2.2 L 0 7 L -2.2 2.2 L -7 0 L -2.2 -2.2 Z"
                        fill={isSelected ? '#ffffff' : strokeColor}
                        stroke="var(--bg-inset)"
                        strokeWidth="1"
                      />
                    </g>

                    {/* Jeppesen-Style Fix Restriction Box */}
                    <g transform={`translate(${bx} ${by})`}>
                      <rect
                        width={boxW}
                        height={boxH}
                        rx="3"
                        fill="var(--bg-panel)"
                        stroke={isSelected ? strokeColor : 'var(--line-strong)'}
                        strokeWidth={isSelected ? '1.8' : '1'}
                      />
                      {/* Fix Identifier */}
                      <text
                        x="8"
                        y="13"
                        fontSize="10.5"
                        fontFamily="var(--font-mono)"
                        fontWeight="800"
                        fill="var(--text)"
                      >
                        {fix.ident}
                      </text>

                      {/* Altitude Restriction with Aviation Overbar/Underbar */}
                      {alt.text && (
                        <g transform="translate(8 26)">
                          {alt.below && (
                            <line x1="0" y1="-10" x2="54" y2="-10" stroke={strokeColor} strokeWidth="1.4" />
                          )}
                          <text
                            x="0"
                            y="0"
                            fontSize="10"
                            fontFamily="var(--font-mono)"
                            fontWeight="700"
                            fill={strokeColor}
                          >
                            {alt.text}
                          </text>
                          {alt.above && (
                            <line x1="0" y1="3" x2="54" y2="3" stroke={strokeColor} strokeWidth="1.4" />
                          )}
                        </g>
                      )}

                      {/* Speed Restriction */}
                      {spd && (
                        <text
                          x="8"
                          y="41"
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fontWeight="600"
                          fill="var(--warn)"
                        >
                          {spd}
                        </text>
                      )}
                    </g>
                  </g>
                );
              })}
          </svg>
        </div>

        {/* Concise Chart Constraint Legend */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginTop: 10,
            fontSize: 11.5,
            color: 'var(--text-3)',
          }}
          className="mono"
        >
          <span>
            ALT CONSTRAINTS: <u style={{ textDecorationColor: strokeColor }}>UNDERBAR</u> = AT OR ABOVE ·{' '}
            <span style={{ borderTop: `1.5px solid ${strokeColor}`, paddingTop: 1 }}>OVERBAR</span> = AT OR BELOW · BOTH = AT
          </span>
          <span>CLICK ANY FIX TO HIGHLIGHT IN TABLE BELOW</span>
        </div>
      </div>
    </section>
  );
}
