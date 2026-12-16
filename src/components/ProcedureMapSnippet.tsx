import { useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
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

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlacedCallout {
  point: ProjectedPoint;
  fix: ProcedureFix;
  mode: 'full' | 'compact' | 'dot';
  box: Rect | null;
  alt: { text: string; above: boolean; below: boolean };
  spd: string;
  isHighlighted: boolean;
}

function formatCoord(val: number, pos: string, neg: string): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = Math.round((abs - deg) * 60);
  return `${dir}${String(deg).padStart(2, '0')}°${String(min).padStart(2, '0')}'`;
}

// Parse altitude constraint: '+5,000' / '5000A' -> underbar, '-FL150' / 'FL150B' -> overbar, '=5,000' -> both bars, plain 'FL100' -> planned crossing
function parseAltBadge(raw: string | undefined, altFt: number): {
  text: string;
  above: boolean;
  below: boolean;
} {
  const s = (raw || '').trim();
  if (s.startsWith('+')) return { text: s.slice(1), above: true, below: false };
  if (s.startsWith('-')) return { text: s.slice(1), above: false, below: true };
  if (s.startsWith('=')) return { text: s.slice(1), above: true, below: true };
  if (s.endsWith('A') && /\d/.test(s)) return { text: s.slice(0, -1), above: true, below: false };
  if (s.endsWith('B') && /\d/.test(s)) return { text: s.slice(0, -1), above: false, below: true };
  if (s) return { text: s, above: false, below: false };
  if (altFt > 0) return { text: `${altFt.toLocaleString()} ft`, above: false, below: false };
  return { text: '', above: false, below: false };
}

function rectsOverlap(a: Rect, b: Rect, pad = 4): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

// Check approximate distance from rect center to a line segment
function distPointToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getBoxAnchor(box: Rect, px: number, py: number): { x: number; y: number } {
  const cx = Math.max(box.x, Math.min(box.x + box.w, px));
  const cy = Math.max(box.y, Math.min(box.y + box.h, py));
  return { x: cx, y: cy };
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
  const [showProfile, setShowProfile] = useState(true);
  const [labelDensity, setLabelDensity] = useState<'auto' | 'all'>('auto');
  const [hoveredFixIdent, setHoveredFixIdent] = useState<string | null>(null);

  // Interactive zoom & pan state (scale-invariant projection: zooming spreads clustered waypoints apart!)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const isSid = phase === 'departure';
  const strokeColor = isSid ? '#00c4d4' : '#f59e0b';
  const rwyHdg = parseRunwayHeading(activeRunway) ?? 0;

  const W = 940;
  const H = 430;

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomStep = (factor: number) => {
    setZoom((z) => {
      const next = Math.max(0.8, Math.min(5, Math.round(z * factor * 100) / 100));
      if (next <= 1.02) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  // Project geographic waypoints to screen coordinates with scale-invariant zoom/pan
  const mapData = useMemo(() => {
    const padX = 150;
    const padY = 64;

    const baseLat = airport.posLat || 50.0;
    const baseLon = airport.posLon || 8.5;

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

    const avgLat = rawNodes.reduce((acc, p) => acc + p.lat, 0) / Math.max(1, rawNodes.length);
    const cosLat = Math.max(0.25, Math.cos((avgLat * Math.PI) / 180));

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
    const baseScale = Math.min((W - padX * 2) / spanX, (H - padY * 2) / spanY);
    const scale = baseScale * zoom;

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const projected: ProjectedPoint[] = nmPts.map((p) => ({
      id: p.id,
      isAirport: p.isAirport,
      lat: p.lat,
      lon: p.lon,
      x: W / 2 + (p.nx - cx) * scale + pan.x,
      y: H / 2 + (p.ny - cy) * scale + pan.y,
      fix: p.fix,
    }));

    const aptNode = projected.find((p) => p.isAirport) || projected[0];

    return {
      projected,
      aptNode,
      pxPerNm: scale,
      maxLat: Math.max(...rawNodes.map((n) => n.lat)),
      minLon: Math.min(...rawNodes.map((n) => n.lon)),
    };
  }, [airport, procedure.fixes, isSid, rwyHdg, zoom, pan]);

  const { projected, aptNode, pxPerNm } = mapData;
  const activeIdent = hoveredFixIdent || selectedFixIdent;

  // 2D Collision-Free Label Placement Engine (fans labels cleanly into empty space around dense tracks)
  const placedCallouts = useMemo<PlacedCallout[]>(() => {
    const fixNodes = projected.filter((p) => !p.isAirport && p.fix);
    const total = fixNodes.length;

    // Static obstacles to never cover
    const occupied: Rect[] = [
      { x: 6, y: 4, w: 190, h: 22 }, // top-left coords
      { x: W - 74, y: 8, w: 68, h: 58 }, // north compass
      { x: 6, y: H - 24, w: 320, h: 22 }, // bottom-left footer
      { x: W - 134, y: H - 56, w: 126, h: 50 }, // bottom-right MSA badge
    ];

    if (aptNode) {
      occupied.push({ x: aptNode.x - 36, y: aptNode.y - 16, w: 72, h: 56 });
    }

    // Also keep a small halo around each waypoint star
    const starRects: Rect[] = fixNodes.map((p) => ({
      x: p.x - 9,
      y: p.y - 9,
      w: 18,
      h: 18,
    }));

    // Prioritize placement order: highlighted fix first, then first/last, then fixes with unique altitudes, then rest
    const order = fixNodes
      .map((p, idx) => {
        const fix = p.fix!;
        const isHi = activeIdent === fix.ident;
        const isEdge = idx === 0 || idx === total - 1;
        const prevAlt = idx > 0 ? fixNodes[idx - 1].fix?.altitudeFt : null;
        const altChanged = prevAlt !== null && Math.abs((fix.altitudeFt || 0) - (prevAlt || 0)) >= 1500;
        const priority = isHi ? 100 : isEdge ? 50 : altChanged ? 30 : 10;
        return { p, idx, priority };
      })
      .sort((a, b) => b.priority - a.priority || a.idx - b.idx);

    // Precompute candidate offset vectors radiating outward (favoring left/right sides for vertical tracks)
    const offsets: [number, number][] = [
      // Ring 1 (tight)
      [26, -18],
      [-26, -18],
      [0, -34],
      [0, 26],
      [28, 18],
      [-28, 18],
      // Ring 2 (medium)
      [76, -24],
      [-76, -24],
      [76, 18],
      [-76, 18],
      [56, -48],
      [-56, -48],
      [56, 42],
      [-56, 42],
      // Ring 3 (wide fan-out for dense vertical trombone STARs like EDDF EMPA6B)
      [130, -32],
      [-130, -32],
      [130, 24],
      [-130, 24],
      [130, -76],
      [-130, -76],
      [130, 68],
      [-130, 68],
      // Ring 4 (outer margin columns)
      [195, -42],
      [-195, -42],
      [195, 36],
      [-195, 36],
      [195, -90],
      [-195, -90],
      [195, 86],
      [-195, 86],
      [255, -24],
      [-255, -24],
      [255, 42],
      [-255, 42],
    ];

    const findBestSlot = (p: ProjectedPoint, w: number, h: number, allowOverlap: boolean): Rect | null => {
      let best: Rect | null = null;
      let bestScore = Infinity;

      for (const [ox, oy] of offsets) {
        // Align left edge for east offsets, right edge for west offsets, center for N/S
        let bx = ox > 10 ? p.x + ox : ox < -10 ? p.x + ox - w : p.x - w / 2;
        let by = oy > 10 ? p.y + oy : oy < -10 ? p.y + oy - h / 2 : p.y - h / 2;

        // Clamp inside safe canvas bounds
        bx = Math.max(10, Math.min(W - w - 10, bx));
        by = Math.max(26, Math.min(H - h - 26, by));

        const cand: Rect = { x: bx, y: by, w, h };

        let overlapCount = 0;
        for (const r of occupied) {
          if (rectsOverlap(cand, r, 5)) overlapCount++;
        }
        if (overlapCount > 0 && !allowOverlap) continue;

        let starHits = 0;
        for (const sr of starRects) {
          if (rectsOverlap(cand, sr, 2)) starHits++;
        }
        if (starHits > 0 && !allowOverlap) continue;

        // Penalize sitting directly on top of route segments
        const cx = bx + w / 2;
        const cy = by + h / 2;
        let segPenalty = 0;
        for (let i = 0; i < projected.length - 1; i++) {
          const a = projected[i];
          const b = projected[i + 1];
          const d = distPointToSeg(cx, cy, a.x, a.y, b.x, b.y);
          if (d < 22) segPenalty += (22 - d) * 14;
        }

        const anchor = getBoxAnchor(cand, p.x, p.y);
        const leaderDist = Math.hypot(anchor.x - p.x, anchor.y - p.y);
        const score = overlapCount * 20000 + starHits * 4000 + segPenalty + leaderDist * 1.1;

        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }

      return best;
    };

    const results: PlacedCallout[] = [];
    const labeledFullCenters: { x: number; y: number }[] = [];

    for (const { p, priority } of order) {
      const fix = p.fix!;
      const isHighlighted = activeIdent === fix.ident;
      const alt = parseAltBadge(fix.altRestriction, fix.altitudeFt);
      const spd = fix.speedRestriction || (fix.speedKt ? `${fix.speedKt}KT` : '');

      // Check if waypoint is off-screen due to zoom/pan
      const onScreen = p.x >= -20 && p.x <= W + 20 && p.y >= -20 && p.y <= H + 20;
      if (!onScreen) {
        results.push({ point: p, fix, mode: 'dot', box: null, alt, spd, isHighlighted });
        continue;
      }

      // Check spatial crowding against already-placed full labels (only in Auto mode)
      const minDistToLabeled = labeledFullCenters.reduce(
        (m, c) => Math.min(m, Math.hypot(c.x - p.x, c.y - p.y)),
        Infinity
      );
      const isCrowded = labelDensity === 'auto' && total > 6 && !isHighlighted && priority < 30 && minDistToLabeled < 34;

      const fullW = 94;
      const fullH = spd ? 40 : 30;
      const compactW = Math.max(48, fix.ident.length * 7.2 + 12);
      const compactH = 18;

      if (!isCrowded) {
        const fullBox = findBestSlot(p, fullW, fullH, isHighlighted);
        if (fullBox) {
          occupied.push(fullBox);
          labeledFullCenters.push({ x: p.x, y: p.y });
          results.push({ point: p, fix, mode: 'full', box: fullBox, alt, spd, isHighlighted });
          continue;
        }
      }

      // Try a sleek non-overlapping compact IDENT pill
      const compactBox = findBestSlot(p, compactW, compactH, false);
      if (compactBox) {
        occupied.push(compactBox);
        results.push({ point: p, fix, mode: 'compact', box: compactBox, alt, spd, isHighlighted });
        continue;
      }

      // Extreme density fallback: clean interactive dot (full box appears instantly on hover/click or zoom-in)
      results.push({ point: p, fix, mode: 'dot', box: null, alt, spd, isHighlighted });
    }

    // Render highlighted item last so it always sits cleanly on top
    return results.sort((a, b) => Number(a.isHighlighted) - Number(b.isHighlighted));
  }, [projected, aptNode, activeIdent, labelDensity]);

  const polylineStr = projected.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const inspectedFix = useMemo(() => {
    if (!activeIdent) return null;
    return procedure.fixes.find((f) => f.ident === activeIdent) || null;
  }, [activeIdent, procedure.fixes]);

  // Synchronized vertical profile data
  const profilePoints = useMemo(() => {
    const list = isSid
      ? [
          { ident: airport.icao, alt: airport.elevationFt, spd: '', isAirport: true },
          ...procedure.fixes.map((f) => ({
            ident: f.ident,
            alt: f.altitudeFt || airport.elevationFt,
            spd: f.speedRestriction || (f.speedKt ? `${f.speedKt}KT` : ''),
            isAirport: false,
          })),
        ]
      : [
          ...procedure.fixes.map((f) => ({
            ident: f.ident,
            alt: f.altitudeFt || airport.elevationFt,
            spd: f.speedRestriction || (f.speedKt ? `${f.speedKt}KT` : ''),
            isAirport: false,
          })),
          { ident: airport.icao, alt: airport.elevationFt, spd: '', isAirport: true },
        ];
    const maxAlt = Math.max(4000, ...list.map((p) => p.alt));
    return { list, maxAlt };
  }, [isSid, airport, procedure.fixes]);

  const hiddenCount = placedCallouts.filter((c) => c.mode !== 'full').length;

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
          {zoom > 1.01 && (
            <span className="tag tag-muted">{zoom.toFixed(1)}x</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${labelDensity === 'auto' ? 'btn-accent' : ''}`}
            onClick={() => setLabelDensity((m) => (m === 'auto' ? 'all' : 'auto'))}
            title="Switch between collision-free smart density and all waypoint labels"
          >
            {labelDensity === 'auto' ? 'Auto Labels' : 'All Labels'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showRings ? 'btn-accent' : ''}`}
            onClick={() => setShowRings((v) => !v)}
          >
            DME
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showLegLabels ? 'btn-accent' : ''}`}
            onClick={() => setShowLegLabels((v) => !v)}
          >
            Track
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showProfile ? 'btn-accent' : ''}`}
            onClick={() => setShowProfile((v) => !v)}
          >
            Profile
          </button>

          <div
            style={{
              display: 'inline-flex',
              gap: 3,
              marginLeft: 4,
              paddingLeft: 8,
              borderLeft: '1px solid var(--line)',
            }}
          >
            <button
              id="map-zoom-in"
              type="button"
              className="btn btn-sm"
              style={{ padding: '6px 8px' }}
              onClick={() => handleZoomStep(1.4)}
              title="Zoom In (spreads clustered waypoints)"
              aria-label="Zoom In"
            >
              <ZoomIn size={14} />
            </button>
            <button
              id="map-zoom-out"
              type="button"
              className="btn btn-sm"
              style={{ padding: '6px 8px' }}
              onClick={() => handleZoomStep(1 / 1.4)}
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut size={14} />
            </button>
            <button
              id="map-zoom-fit"
              type="button"
              className="btn btn-sm"
              style={{ padding: '6px 8px' }}
              onClick={handleResetView}
              title="Reset Fit View"
              aria-label="Fit Map"
            >
              <Maximize2 size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="panel-pad" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Plan-View Vector Map Canvas (Zoomable & Pannable) */}
        <div
          style={{
            background: 'var(--bg-inset)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
            cursor: zoom > 1 ? 'grab' : 'default',
            userSelect: 'none',
          }}
          onWheel={(e) => {
            if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaY) > 0) {
              e.preventDefault();
              handleZoomStep(e.deltaY < 0 ? 1.2 : 1 / 1.2);
            }
          }}
          onMouseDown={(e) => {
            dragRef.current = {
              dragging: true,
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
          }}
          onMouseMove={(e) => {
            if (!dragRef.current.dragging) return;
            const dx = e.clientX - dragRef.current.startX;
            const dy = e.clientY - dragRef.current.startY;
            setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
          }}
          onMouseUp={() => {
            dragRef.current.dragging = false;
          }}
          onMouseLeave={() => {
            dragRef.current.dragging = false;
          }}
        >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            style={{ display: 'block', maxHeight: 450 }}
            role="img"
            aria-label={`${procedure.ident} ${isSid ? 'SID' : 'STAR'} map snippet with altitude and speed restrictions`}
          >
            <defs>
              <pattern id="chart-grid" width="60" height="60" patternUnits="userSpaceOnUse">
                <path d="M 60 0 L 0 0 0 60" fill="none" stroke="var(--line)" strokeWidth="0.7" />
              </pattern>
            </defs>

            <rect width={W} height={H} fill="url(#chart-grid)" />

            {/* North Compass Indicator */}
            <g transform={`translate(${W - 36} 34)`}>
              <line x1="0" y1="16" x2="0" y2="-10" stroke="var(--text-3)" strokeWidth="1.4" />
              <polygon points="0,-14 -4,-6 4,-6" fill="var(--accent)" />
              <text
                x="0"
                y="28"
                textAnchor="middle"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                fill="var(--text-3)"
              >
                N TRUE
              </text>
            </g>

            {/* Coordinate Header & Airport Footer */}
            <text x="12" y="18" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
              {formatCoord(mapData.maxLat, 'N', 'S')} · {formatCoord(mapData.minLon, 'E', 'W')}
            </text>
            <text x="12" y={H - 10} fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
              {airport.icao} ELEV {airport.elevationFt} FT · TA{' '}
              {airport.transitionAltFt.toLocaleString()} FT / TRL {airport.transitionLevel}
            </text>

            {/* Concentric DME Range Rings */}
            {showRings && aptNode && (
              <g>
                {[5, 10, 20, 30, 45].map((nm) => {
                  const r = nm * pxPerNm;
                  if (r < 28 || r > 680) return null;
                  return (
                    <g key={nm}>
                      <circle
                        cx={aptNode.x}
                        cy={aptNode.y}
                        r={r}
                        fill="none"
                        stroke="var(--line-strong)"
                        strokeWidth="0.85"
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

            {/* Sector MSA Badge */}
            <g transform={`translate(${W - 128} ${H - 52})`}>
              <rect
                x="0"
                y="0"
                width="116"
                height="42"
                rx="3"
                fill="var(--bg-panel)"
                stroke="var(--line-strong)"
              />
              <text
                x="58"
                y="15"
                textAnchor="middle"
                fontSize="8.5"
                fontFamily="var(--font-mono)"
                fill="var(--text-3)"
              >
                SECTOR MSA
              </text>
              <text
                x="58"
                y="33"
                textAnchor="middle"
                fontSize="13.5"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                fill="var(--accent)"
              >
                {procedure.msaFt.toLocaleString()} FT
              </text>
            </g>

            {/* Procedure Track Polyline */}
            <polyline
              points={polylineStr}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />

            {/* Leg Direction Arrows & Track/Dist Labels (only on spacious segments) */}
            {projected.slice(0, -1).map((a, i) => {
              const b = projected[i + 1];
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
              const legFix = isSid ? b.fix : a.fix;
              const segLen = Math.hypot(b.x - a.x, b.y - a.y);

              return (
                <g key={`leg-${i}`}>
                  {segLen > 18 && (
                    <g transform={`translate(${mx} ${my}) rotate(${angle})`}>
                      <polygon points="4.5,0 -3.5,-3.5 -3.5,3.5" fill={strokeColor} />
                    </g>
                  )}
                  {showLegLabels && legFix && segLen > 96 && (
                    <g transform={`translate(${mx} ${my - 12})`}>
                      <rect
                        x="-34"
                        y="-8"
                        width="68"
                        height="14"
                        rx="2"
                        fill="var(--bg-inset)"
                        opacity="0.9"
                      />
                      <text
                        x="0"
                        y="2"
                        textAnchor="middle"
                        fontSize="9"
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
                  x="-30"
                  y="14"
                  width="60"
                  height="19"
                  rx="2"
                  fill="var(--bg-panel)"
                  stroke="var(--accent)"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="27"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                  fontWeight="700"
                  fill="var(--accent)"
                >
                  {airport.icao}
                </text>
              </g>
            )}

            {/* Collision-Free Waypoint Markers & Fanning Callout Boxes */}
            {placedCallouts.map(({ point: p, fix, mode, box, alt, spd, isHighlighted }) => {
              const anchor = box ? getBoxAnchor(box, p.x, p.y) : null;
              return (
                <g
                  key={fix.ident}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredFixIdent(fix.ident)}
                  onMouseLeave={() => setHoveredFixIdent(null)}
                  onClick={() => onSelectFix(selectedFixIdent === fix.ident ? null : fix.ident)}
                >
                  {/* Leader Line */}
                  {box && anchor && (
                    <line
                      x1={p.x}
                      y1={p.y}
                      x2={anchor.x}
                      y2={anchor.y}
                      stroke={isHighlighted ? strokeColor : 'var(--line-strong)'}
                      strokeWidth={isHighlighted ? '1.4' : '1'}
                      strokeDasharray={isHighlighted ? undefined : '2 2'}
                    />
                  )}

                  {/* RNAV 4-Point Waypoint Star */}
                  <g transform={`translate(${p.x} ${p.y})`}>
                    {isHighlighted && (
                      <circle r="11" fill="none" stroke={strokeColor} strokeWidth="1.6" />
                    )}
                    <path
                      d={
                        mode === 'dot' && !isHighlighted
                          ? 'M 0 -5 L 1.6 -1.6 L 5 0 L 1.6 1.6 L 0 5 L -1.6 1.6 L -5 0 L -1.6 -1.6 Z'
                          : 'M 0 -6.5 L 2 -2 L 6.5 0 L 2 2 L 0 6.5 L -2 2 L -6.5 0 L -2 -2 Z'
                      }
                      fill={isHighlighted ? '#ffffff' : strokeColor}
                      stroke="var(--bg-inset)"
                      strokeWidth="1"
                    />
                  </g>

                  {/* Full Jeppesen Callout Box */}
                  {mode === 'full' && box && (
                    <g transform={`translate(${box.x} ${box.y})`}>
                      <rect
                        width={box.w}
                        height={box.h}
                        rx="3"
                        fill="var(--bg-panel)"
                        stroke={isHighlighted ? strokeColor : 'var(--line-strong)'}
                        strokeWidth={isHighlighted ? '1.7' : '1'}
                      />
                      <text
                        x="7"
                        y="12"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                        fontWeight="700"
                        fill="var(--text)"
                      >
                        {fix.ident}
                      </text>

                      {alt.text && (
                        <g transform="translate(7 24)">
                          {alt.below && (
                            <line x1="0" y1="-9" x2="48" y2="-9" stroke={strokeColor} strokeWidth="1.3" />
                          )}
                          <text
                            x="0"
                            y="0"
                            fontSize="9.5"
                            fontFamily="var(--font-mono)"
                            fontWeight="600"
                            fill={strokeColor}
                          >
                            {alt.text}
                          </text>
                          {alt.above && (
                            <line x1="0" y1="2.5" x2="48" y2="2.5" stroke={strokeColor} strokeWidth="1.3" />
                          )}
                        </g>
                      )}

                      {spd && (
                        <text
                          x="7"
                          y="35"
                          fontSize="8.8"
                          fontFamily="var(--font-mono)"
                          fontWeight="500"
                          fill="var(--text-2)"
                        >
                          {spd}
                        </text>
                      )}
                    </g>
                  )}

                  {/* Compact Non-Overlapping IDENT Chip */}
                  {mode === 'compact' && box && (
                    <g transform={`translate(${box.x} ${box.y})`}>
                      <rect
                        width={box.w}
                        height={box.h}
                        rx="2"
                        fill="var(--bg-panel)"
                        stroke={isHighlighted ? strokeColor : 'var(--line-strong)'}
                        strokeWidth={isHighlighted ? '1.5' : '0.9'}
                      />
                      <text
                        x={box.w / 2}
                        y="12.5"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="var(--font-mono)"
                        fontWeight="600"
                        fill="var(--text)"
                      >
                        {fix.ident}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Synchronized Vertical Climb / Descent Profile Ribbon (always crystal clear for 10+ waypoints!) */}
        {showProfile && profilePoints.list.length > 1 && (
          <div
            style={{
              background: 'var(--bg-inset)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius)',
              padding: '10px 14px 8px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 6,
              }}
            >
              <span className="k-label">
                Vertical {isSid ? 'Climb' : 'Descent'} Profile ({procedure.fixes.length} Waypoints)
              </span>
              {inspectedFix ? (
                <span className="mono" style={{ fontSize: 11.5, color: strokeColor, fontWeight: 600 }}>
                  {inspectedFix.ident} ·{' '}
                  {inspectedFix.altRestriction ||
                    `${inspectedFix.altitudeFt.toLocaleString()} ft`}{' '}
                  · {inspectedFix.speedRestriction || `${inspectedFix.speedKt}KT`} · TRK{' '}
                  {String(inspectedFix.trackTrue).padStart(3, '0')}° · {inspectedFix.distanceNm} NM
                </span>
              ) : (
                <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                  Hover or click any waypoint to inspect
                </span>
              )}
            </div>

            <svg
              viewBox="0 0 920 96"
              width="100%"
              style={{ display: 'block', overflow: 'visible' }}
              role="img"
              aria-label="Vertical altitude profile along procedure waypoints"
            >
              {(() => {
                const pts = profilePoints.list;
                const count = pts.length;
                const padL = 34;
                const padR = 34;
                const topY = 22;
                const botY = 66;
                const step = (920 - padL - padR) / Math.max(1, count - 1);

                const coords = pts.map((pt, i) => ({
                  ...pt,
                  x: padL + i * step,
                  y: botY - (pt.alt / profilePoints.maxAlt) * (botY - topY),
                }));

                const lineStr = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                const areaStr = `M ${coords[0].x},${botY} L ${lineStr} L ${coords[coords.length - 1].x},${botY} Z`;

                return (
                  <>
                    <line x1={padL} y1={botY} x2={920 - padR} y2={botY} stroke="var(--line-strong)" />
                    <path d={areaStr} fill={isSid ? 'rgba(0,196,212,0.12)' : 'rgba(245,158,11,0.12)'} />
                    <polyline points={lineStr} fill="none" stroke={strokeColor} strokeWidth="2" />
                    {coords.map((c, idx) => {
                      const isHi = activeIdent === c.ident;
                      const showEveryAlt = count <= 8 || idx === 0 || idx === count - 1 || idx % 2 === 0 || isHi;
                      const altLabel =
                        c.alt >= airport.transitionAltFt + 1000
                          ? `FL${Math.round(c.alt / 100)}`
                          : `${Math.round(c.alt / 100) * 100}`;
                      return (
                        <g
                          key={`${c.ident}-${idx}`}
                          style={{ cursor: c.isAirport ? 'default' : 'pointer' }}
                          onMouseEnter={() => !c.isAirport && setHoveredFixIdent(c.ident)}
                          onMouseLeave={() => setHoveredFixIdent(null)}
                          onClick={() =>
                            !c.isAirport &&
                            onSelectFix(selectedFixIdent === c.ident ? null : c.ident)
                          }
                        >
                          <line
                            x1={c.x}
                            y1={c.y}
                            x2={c.x}
                            y2={botY}
                            stroke={isHi ? strokeColor : 'var(--line)'}
                            strokeDasharray="2 2"
                          />
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r={isHi ? 5 : 3.5}
                            fill={isHi ? '#ffffff' : strokeColor}
                            stroke="var(--bg-inset)"
                            strokeWidth="1.2"
                          />
                          {showEveryAlt && (
                            <text
                              x={c.x}
                              y={c.y - 8}
                              textAnchor="middle"
                              fontSize="8.5"
                              fontFamily="var(--font-mono)"
                              fontWeight={isHi ? '700' : '500'}
                              fill={isHi ? 'var(--text)' : strokeColor}
                            >
                              {altLabel}
                            </text>
                          )}
                          <text
                            x={c.x}
                            y={botY + 14}
                            textAnchor="middle"
                            fontSize={count > 10 ? '8' : '9'}
                            fontFamily="var(--font-mono)"
                            fontWeight={isHi || c.isAirport ? '700' : '500'}
                            fill={isHi ? strokeColor : c.isAirport ? 'var(--accent)' : 'var(--text-2)'}
                          >
                            {c.ident}
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>
        )}

        {/* Concise Status Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 12,
            color: 'var(--text-3)',
          }}
        >
          <span>
            Scroll or click <strong>+ / −</strong> to zoom · Drag to pan
            {hiddenCount > 0 && labelDensity === 'auto'
              ? ` · ${hiddenCount} dense fix${hiddenCount > 1 ? 'es' : ''} simplified (hover or zoom in for full box)`
              : ''}
          </span>
          <span>Click any waypoint on map or profile to highlight in table</span>
        </div>
      </div>
    </section>
  );
}
