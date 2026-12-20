import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Layers, Maximize2, Minimize2, Radio, ZoomIn, ZoomOut } from 'lucide-react';
import type { AirportInfo, ProcedureFix, ProcedureInfo } from '../types/aviation';
import { parseRunwayHeading } from '../engine/metarDecoder';

interface ProcedureMapSnippetProps {
  phase: 'departure' | 'arrival';
  theme: 'light' | 'dark';
  airport: AirportInfo;
  procedure: ProcedureInfo;
  activeRunway: string;
  selectedFixIdent: string | null;
  hoveredFixIdent: string | null;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSelectFix: (ident: string | null) => void;
  onHoverFix: (ident: string | null) => void;
}

interface ResolvedNode {
  id: string;
  isAirport: boolean;
  lat: number;
  lon: number;
  fix?: ProcedureFix;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortAlt(fix: ProcedureFix): string {
  if (fix.altRestriction) {
    return fix.altRestriction.replace(/\s*ft$/i, "'");
  }
  if (!fix.altitudeFt) return '';
  return fix.altitudeFt >= 10000
    ? `FL${Math.round(fix.altitudeFt / 100)}`
    : `${fix.altitudeFt.toLocaleString()}'`;
}

function formatShortSpd(fix: ProcedureFix): string {
  return fix.speedRestriction || (fix.speedKt ? `${fix.speedKt}KT` : '');
}

export function ProcedureMapSnippet({
  phase,
  theme,
  airport,
  procedure,
  activeRunway,
  selectedFixIdent,
  hoveredFixIdent,
  isExpanded,
  onToggleExpand,
  onSelectFix,
  onHoverFix,
}: ProcedureMapSnippetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const ringsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [showDme, setShowDme] = useState(true);
  const [mapStyle, setMapStyle] = useState<'clean' | 'topo'>('clean');
  const [zoomLevel, setZoomLevel] = useState(9);

  const isSid = phase === 'departure';
  const strokeColor = isSid ? '#00c4d4' : '#f59e0b';
  const rwyHdg = parseRunwayHeading(activeRunway) ?? 0;
  const activeIdent = hoveredFixIdent || selectedFixIdent;

  // Resolve real geographic coordinates for airport + all procedure fixes
  const nodes = useMemo<ResolvedNode[]>(() => {
    const baseLat = airport.posLat || 50.0333;
    const baseLon = airport.posLon || 8.5706;
    const cosBase = Math.max(0.25, Math.cos((baseLat * Math.PI) / 180));

    let curLat = baseLat;
    let curLon = baseLon;

    const resolvedFixes: ProcedureFix[] = procedure.fixes.map((f) => {
      if (f.posLat && f.posLon) {
        curLat = f.posLat;
        curLon = f.posLon;
        return f;
      }
      const distDeg = Math.max(3, f.distanceNm || 8) / 60;
      const rad = ((f.trackTrue || rwyHdg) * Math.PI) / 180;
      curLat += distDeg * Math.cos(rad);
      curLon += (distDeg * Math.sin(rad)) / cosBase;
      return { ...f, posLat: curLat, posLon: curLon };
    });

    const aptNode: ResolvedNode = {
      id: airport.icao,
      isAirport: true,
      lat: baseLat,
      lon: baseLon,
    };
    const fixNodes: ResolvedNode[] = resolvedFixes.map((f) => ({
      id: f.ident,
      isAirport: false,
      lat: f.posLat,
      lon: f.posLon,
      fix: f,
    }));

    return isSid ? [aptNode, ...fixNodes] : [...fixNodes, aptNode];
  }, [airport.icao, airport.posLat, airport.posLon, procedure.fixes, isSid, rwyHdg]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      minZoom: 5,
      maxZoom: 15,
    });

    tileGroupRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    ringsLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      routeLayerRef.current = null;
      ringsLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Swap free zero-key Esri aviation-clean basemap tiles when theme or mapStyle changes
  useEffect(() => {
    const tileGroup = tileGroupRef.current;
    if (!tileGroup) return;

    tileGroup.clearLayers();

    if (mapStyle === 'topo') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
          opacity: theme === 'dark' ? 0.72 : 0.95,
        }
      ).addTo(tileGroup);
    } else if (theme === 'dark') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16 }
      ).addTo(tileGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16, opacity: 0.65 }
      ).addTo(tileGroup);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16 }
      ).addTo(tileGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16, opacity: 0.75 }
      ).addTo(tileGroup);
    }
  }, [theme, mapStyle]);

  // Fit bounds whenever procedure or airport changes + render geodesic track
  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;

    routeLayer.clearLayers();
    const latLngs = nodes.map((n) => L.latLng(n.lat, n.lon));

    if (latLngs.length > 1) {
      // Subtle glow + crisp aviation route track
      L.polyline(latLngs, {
        color: strokeColor,
        weight: 8,
        opacity: 0.18,
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeLayer);

      L.polyline(latLngs, {
        color: strokeColor,
        weight: 2.8,
        opacity: 0.95,
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeLayer);

      // Fit viewport cleanly to procedure with generous breathing room
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [46, 54], maxZoom: 12, animate: false });
      setZoomLevel(map.getZoom());
    } else if (latLngs.length === 1) {
      map.setView(latLngs[0], 11, { animate: false });
      setZoomLevel(11);
    }
  }, [nodes, strokeColor]);

  // True nautical-mile DME range rings centered on airport
  useEffect(() => {
    const ringsLayer = ringsLayerRef.current;
    if (!ringsLayer) return;
    ringsLayer.clearLayers();
    if (!showDme) return;

    const apt = nodes.find((n) => n.isAirport);
    if (!apt) return;

    const ringColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.28)' : 'rgba(71, 85, 105, 0.25)';
    [10, 20, 30].forEach((nm) => {
      L.circle([apt.lat, apt.lon], {
        radius: nm * 1852,
        color: ringColor,
        weight: 1,
        dashArray: '4 5',
        fill: false,
        interactive: false,
      }).addTo(ringsLayer);
    });
  }, [nodes, showDme, theme]);

  // Smoothly pan to waypoint when user selects one from the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedFixIdent) return;
    const node = nodes.find((n) => !n.isAirport && n.id === selectedFixIdent);
    if (!node) return;
    if (!map.getBounds().pad(-0.12).contains([node.lat, node.lon])) {
      map.panTo([node.lat, node.lon], { animate: true, duration: 0.35 });
    }
  }, [selectedFixIdent, nodes]);

  // Render crisp zoom-aware, collision-free aviation markers & labels
  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();

    const apt = nodes.find((n) => n.isAirport);
    const fixNodes = nodes.filter((n) => !n.isAirport && n.fix);
    const placedPoints: { x: number; y: number }[] = [];

    // 1. Airport marker with oriented runway icon
    if (apt) {
      const pt = map.latLngToContainerPoint([apt.lat, apt.lon]);
      placedPoints.push({ x: pt.x, y: pt.y });

      const safeHdg = Number.isFinite(rwyHdg) ? Math.round(rwyHdg) % 360 : 0;
      const aptIcon = L.divIcon({
        className: 'bx-map-divicon',
        iconSize: [0, 0],
        html: `
          <div class="bx-map-apt">
            <div class="bx-map-apt-ring">
              <span class="bx-map-apt-rwy" style="transform: rotate(${safeHdg}deg)"></span>
            </div>
            <span class="bx-map-apt-code">${escapeHtml(apt.id)}</span>
          </div>
        `,
      });
      L.marker([apt.lat, apt.lon], { icon: aptIcon, interactive: false, zIndexOffset: 200 }).addTo(
        markersLayer
      );
    }

    // 2. Prioritize waypoints so key fixes + highlighted fix always get crisp non-overlapping labels
    const prioritized = fixNodes
      .map((node, idx) => {
        const isHi = activeIdent === node.id;
        const isEdge = idx === 0 || idx === fixNodes.length - 1;
        return { node, idx, priority: isHi ? 100 : isEdge ? 50 : 10 };
      })
      .sort((a, b) => b.priority - a.priority || a.idx - b.idx);

    for (const { node } of prioritized) {
      const fix = node.fix!;
      const isHi = activeIdent === fix.ident;
      const pt = map.latLngToContainerPoint([node.lat, node.lon]);

      const minDist = placedPoints.reduce(
        (m, p) => Math.min(m, Math.hypot(p.x - pt.x, p.y - pt.y)),
        Infinity
      );

      // Show clean borderless text label only when unobstructed at current zoom (or highlighted)
      const showLabel = isHi || minDist >= 56;
      const showMeta = isHi || minDist >= 82;

      if (showLabel) {
        placedPoints.push({ x: pt.x, y: pt.y });
      }

      const altStr = formatShortAlt(fix);
      const spdStr = formatShortSpd(fix);
      const metaText = [altStr, spdStr].filter(Boolean).join(' · ');

      const html = `
        <div class="bx-map-fix ${isHi ? 'is-active' : ''}" style="--fix-color: ${strokeColor}">
          <span class="bx-map-star"></span>
          ${
            showLabel
              ? `<div class="bx-map-label">
                   <span class="bx-map-ident">${escapeHtml(fix.ident)}</span>
                   ${showMeta && metaText ? `<span class="bx-map-meta">${escapeHtml(metaText)}</span>` : ''}
                 </div>`
              : ''
          }
        </div>
      `;

      const icon = L.divIcon({
        className: 'bx-map-divicon',
        iconSize: [0, 0],
        html,
      });

      const marker = L.marker([node.lat, node.lon], {
        icon,
        zIndexOffset: isHi ? 500 : showLabel ? 100 : 10,
      }).addTo(markersLayer);

      marker.on('click', () => {
        onSelectFix(selectedFixIdent === fix.ident ? null : fix.ident);
      });
      marker.on('mouseover', () => {
        onHoverFix(fix.ident);
      });
      marker.on('mouseout', () => {
        onHoverFix(null);
      });
    }
  }, [nodes, activeIdent, selectedFixIdent, strokeColor, rwyHdg, zoomLevel, onSelectFix, onHoverFix]);

  const handleFit = () => {
    const map = mapRef.current;
    if (!map || nodes.length === 0) return;
    const bounds = L.latLngBounds(nodes.map((n) => L.latLng(n.lat, n.lon)));
    map.fitBounds(bounds, { padding: [46, 54], maxZoom: 12, animate: true });
  };

  // Re-measure Leaflet canvas and re-fit smoothly whenever Expanded Mode toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const raf = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
      if (nodes.length > 1) {
        const bounds = L.latLngBounds(nodes.map((n) => L.latLng(n.lat, n.lon)));
        map.fitBounds(bounds, { padding: [54, 62], maxZoom: 12, animate: false });
        setZoomLevel(map.getZoom());
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isExpanded, nodes]);

  return (
    <div className={`bx-leaflet-wrap ${isExpanded ? 'is-expanded' : ''}`}>
      <div
        ref={containerRef}
        className="bx-leaflet-canvas"
        aria-label={`Interactive ${isSid ? 'SID' : 'STAR'} map for ${procedure.ident}`}
      />

      {/* Minimal Floating Aviation Map Controls (Top-Right) */}
      <div className="bx-map-controls">
        <button
          id="map-style-toggle"
          type="button"
          className={`btn btn-sm ${mapStyle === 'topo' ? 'btn-accent' : ''}`}
          onClick={() => setMapStyle((s) => (s === 'clean' ? 'topo' : 'clean'))}
          title="Toggle Terrain / Clean Map"
        >
          <Layers size={13} />
          {mapStyle === 'topo' ? 'Topo' : 'Map'}
        </button>
        <button
          id="map-dme-toggle"
          type="button"
          className={`btn btn-sm ${showDme ? 'btn-accent' : ''}`}
          onClick={() => setShowDme((v) => !v)}
          title="Toggle 10/20/30 NM DME Rings"
        >
          <Radio size={13} />
          DME
        </button>
        <div className="bx-map-zoom-group">
          <button
            id="map-zoom-in"
            type="button"
            className="btn btn-sm"
            style={{ padding: '5px 8px' }}
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn size={14} />
          </button>
          <button
            id="map-zoom-out"
            type="button"
            className="btn btn-sm"
            style={{ padding: '5px 8px' }}
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            id="map-zoom-fit"
            type="button"
            className="btn btn-sm"
            style={{ padding: '5px 8px' }}
            onClick={handleFit}
            title="Center & Fit Procedure"
            aria-label="Fit Map"
          >
            <Crosshair size={14} />
          </button>
          <button
            id="map-expand-btn"
            type="button"
            className={`btn btn-sm ${isExpanded ? 'btn-accent' : ''}`}
            style={{ padding: '5px 8px' }}
            onClick={onToggleExpand}
            title={isExpanded ? 'Exit Fullscreen Map (Esc)' : 'Expand Map Fullscreen'}
            aria-label={isExpanded ? 'Collapse Map' : 'Expand Map'}
          >
            {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Subtle Bottom-Left Scale / Hint Pill */}
      <div className="bx-map-footnote">
        <span>
          {isExpanded
            ? 'Expanded Map · Press Esc or click Collapse to exit'
            : 'Scroll to zoom · Drag to pan · Click ⤢ to expand'}
        </span>
      </div>
    </div>
  );
}
