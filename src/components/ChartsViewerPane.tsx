import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileUp,
  Filter,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  AirportChartItem,
  AirportChartsResponse,
  ApproachMinimaConfig,
  ChartCategory,
  ChartDocumentPayload,
  FlightPlan,
  MatchedChartItem,
} from '../types/aviation';
import {
  fetchChartDocument,
  openChartfoxWindow,
} from '../engine/apiClient';
import { matchChartsToOfp } from '../engine/chartMatcher';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ChartFilterTab = 'OFP' | ChartCategory | 'ALL';

interface ChartsViewerPaneProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  approachMinima: ApproachMinimaConfig;
  theme: 'light' | 'dark';
  chartsResponse: AirportChartsResponse | null;
  isLoadingCharts: boolean;
  localCharts: AirportChartItem[];
  chartfoxTokenFallback?: string;
  onRefreshCharts: () => void;
  onAddLocalChart: (chart: AirportChartItem) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function ChartsViewerPane({
  phase,
  flight,
  activeRunway,
  approachMinima,
  theme,
  chartsResponse,
  isLoadingCharts,
  localCharts,
  chartfoxTokenFallback,
  onRefreshCharts,
  onAddLocalChart,
  onOpenSettings,
  onClose,
}: ChartsViewerPaneProps) {
  const isDep = phase === 'departure';
  const icao = isDep ? flight.origin.icao : flight.destination.icao;
  const procIdent = isDep ? flight.sid.ident : flight.star.ident;

  const [filterTab, setFilterTab] = useState<ChartFilterTab>('OFP');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [expanded, setExpanded] = useState(false);
  const [nightInvert, setNightInvert] = useState(theme === 'dark');
  const [zoom, setZoom] = useState(1.1);
  const [rotation, setRotation] = useState(0);
  const [pageNum, setPageNum] = useState(1);

  const [remoteDocState, setRemoteDocState] = useState<{
    url: string;
    payload: ChartDocumentPayload | null;
    loading: boolean;
    error: string | null;
  }>({ url: '', payload: null, loading: false, error: null });
  const [pdfMeta, setPdfMeta] = useState<{ url: string; numPages: number; rev: number }>({
    url: '',
    numPages: 1,
    rev: 0,
  });

  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docCache, setDocCache] = useState<Record<string, ChartDocumentPayload>>({});

  // Combine live provider charts + locally added charts for this airport
  const combinedCharts = useMemo(() => {
    const providerCharts = chartsResponse?.icao === icao ? chartsResponse.charts : [];
    const airportLocals = localCharts.filter((c) => c.icao === icao);
    return [...airportLocals, ...providerCharts];
  }, [chartsResponse, icao, localCharts]);

  // Score and match every chart against the active SimBrief OFP phase, SID/STAR, runway & approach
  const matchedCharts: MatchedChartItem[] = useMemo(
    () =>
      matchChartsToOfp(combinedCharts, {
        phase,
        flight,
        activeRunway,
        approachType: approachMinima.approachType,
      }),
    [combinedCharts, phase, flight, activeRunway, approachMinima.approachType]
  );

  const ofpMatchedList = useMemo(
    () => matchedCharts.filter((c) => c.ofpMatch),
    [matchedCharts]
  );

  // Filtered chart list based on active filter tab + search box
  const visibleCharts = useMemo(() => {
    let base = matchedCharts;
    if (filterTab === 'OFP') {
      base = ofpMatchedList.length > 0 ? ofpMatchedList : matchedCharts;
    } else if (filterTab !== 'ALL') {
      base = matchedCharts.filter((c) => c.category === filterTab);
    }

    const q = searchQuery.trim().toUpperCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toUpperCase().includes(q) ||
        c.code.toUpperCase().includes(q) ||
        (c.matchReason && c.matchReason.toUpperCase().includes(q))
    );
  }, [matchedCharts, ofpMatchedList, filterTab, searchQuery]);

  // Auto-select top OFP-matched chart when available
  const selectedChart = useMemo(() => {
    if (selectedChartId) {
      const found = matchedCharts.find((c) => c.id === selectedChartId);
      if (found) return found;
    }
    return visibleCharts[0] || matchedCharts[0] || null;
  }, [selectedChartId, matchedCharts, visibleCharts]);

  const handleSelectChart = useCallback((id: string) => {
    setSelectedChartId(id);
    setPageNum(1);
    setRotation(0);
  }, []);

  // Resolve local or cached document synchronously; fetch uncached remote documents asynchronously
  const docPayload: ChartDocumentPayload | null = useMemo(() => {
    if (!selectedChart) return null;
    if (selectedChart.source === 'local' && selectedChart.localBase64 && selectedChart.localMimeType) {
      return {
        mimeType: selectedChart.localMimeType,
        base64: selectedChart.localBase64,
        byteLength: Math.round((selectedChart.localBase64.length * 3) / 4),
        finalUrl: selectedChart.url,
      };
    }
    if (docCache[selectedChart.url]) return docCache[selectedChart.url];
    if (remoteDocState.url === selectedChart.url) return remoteDocState.payload;
    return null;
  }, [selectedChart, docCache, remoteDocState]);

  const isLoadingDoc = Boolean(
    selectedChart &&
      selectedChart.source !== 'local' &&
      !docCache[selectedChart.url] &&
      remoteDocState.url === selectedChart.url &&
      remoteDocState.loading
  );

  const docError =
    selectedChart &&
    selectedChart.source !== 'local' &&
    !docCache[selectedChart.url] &&
    remoteDocState.url === selectedChart.url
      ? remoteDocState.error
      : null;

  useEffect(() => {
    if (!selectedChart || selectedChart.source === 'local') return;
    const targetUrl = selectedChart.url;
    if (docCache[targetUrl]) return;

    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setRemoteDocState({ url: targetUrl, payload: null, loading: true, error: null });
      try {
        const payload = await fetchChartDocument({
          url: targetUrl,
          chartfoxToken: chartfoxTokenFallback,
        });
        if (cancelled) return;
        setDocCache((prev) => ({ ...prev, [targetUrl]: payload }));
        setRemoteDocState({ url: targetUrl, payload, loading: false, error: null });
      } catch (err) {
        if (!cancelled) {
          setRemoteDocState({
            url: targetUrl,
            payload: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Unable to load chart document.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedChart, docCache, chartfoxTokenFallback]);

  const numPages =
    docPayload?.mimeType === 'application/pdf' && pdfMeta.url === docPayload.finalUrl
      ? pdfMeta.numPages
      : 1;

  // Render PDF document onto canvas via pdfjs-dist
  useEffect(() => {
    if (!docPayload || docPayload.mimeType !== 'application/pdf') {
      pdfDocRef.current = null;
      return;
    }

    let cancelled = false;
    const targetUrl = docPayload.finalUrl;
    const bytes = base64ToUint8Array(docPayload.base64);
    const loadingTask = pdfjsLib.getDocument({ data: bytes });

    loadingTask.promise
      .then((pdf) => {
        if (cancelled) return;
        pdfDocRef.current = pdf;
        const total = pdf.numPages || 1;
        setPdfMeta((prev) => ({ url: targetUrl, numPages: total, rev: prev.rev + 1 }));
        setPageNum((prev) => Math.min(Math.max(1, prev), total));
      })
      .catch((err) => {
        if (!cancelled) {
          setRemoteDocState((prev) => ({
            ...prev,
            error: err instanceof Error ? err.message : 'Failed to parse PDF chart.',
          }));
        }
      });

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      loadingTask.destroy().catch(() => {});
    };
  }, [docPayload]);

  // Draw active PDF page whenever PDF finishes loading (pdfMeta.rev) or pageNum/zoom/rotation changes
  useEffect(() => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || !docPayload || docPayload.mimeType !== 'application/pdf') return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    pdf
      .getPage(pageNum)
      .then((page) => {
        if (cancelled) return;
        const viewport = page.getViewport({ scale: zoom * 1.35, rotation });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({ canvasContext: ctx, canvas, viewport });
        return renderTask.promise;
      })
      .catch(() => {
        // Ignore cancelled render errors
      });

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [docPayload, pdfMeta.rev, pageNum, numPages, zoom, rotation]);

  const imageDataUrl = useMemo(() => {
    if (!docPayload || !docPayload.mimeType.startsWith('image/')) return null;
    return `data:${docPayload.mimeType};base64,${docPayload.base64}`;
  }, [docPayload]);

  const handleImportFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      for (const file of Array.from(files)) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const isImg =
          file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
        if (!isPdf && !isImg) continue;

        const arrayBuf = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        const b64 = btoa(binary);
        const mime = isPdf ? 'application/pdf' : file.type || 'image/png';
        const cleanName = file.name.replace(/\.(pdf|png|jpe?g|webp)$/i, '');
        const newChart: AirportChartItem = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          icao,
          name: cleanName,
          code: isDep ? 'SID' : 'STAR',
          category: isDep ? 'SID' : 'STAR',
          source: 'local',
          url: `local://${file.name}`,
          format: isPdf ? 'pdf' : 'image',
          providerName: 'Local Chart',
          localBase64: b64,
          localMimeType: mime,
        };
        onAddLocalChart(newChart);
        setSelectedChartId(newChart.id);
      }
    },
    [icao, isDep, onAddLocalChart]
  );

  const handleImportUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlDraft.trim();
    if (!cleaned.startsWith('https://')) return;
    const fileLabel = cleaned.split('/').pop()?.split('?')[0] || `${icao} Chart`;
    const isImg = /\.(png|jpe?g|webp)(\?|$)/i.test(cleaned);
    const newChart: AirportChartItem = {
      id: `url-${Date.now()}`,
      icao,
      name: decodeURIComponent(fileLabel).replace(/\.(pdf|png|jpe?g|webp)$/i, ''),
      code: isDep ? 'SID' : 'STAR',
      category: isDep ? 'SID' : 'STAR',
      source: 'chartfox',
      url: cleaned,
      format: isImg ? 'image' : 'pdf',
      providerName: 'Direct URL',
    };
    onAddLocalChart(newChart);
    setSelectedChartId(newChart.id);
    setUrlDraft('');
    setUrlInputOpen(false);
  };

  const countByCat = useMemo(() => {
    const counts: Record<ChartCategory, number> = { SID: 0, STAR: 0, IAP: 0, GND: 0, GEN: 0 };
    for (const c of matchedCharts) counts[c.category] += 1;
    return counts;
  }, [matchedCharts]);

  const statusTag =
    chartsResponse?.provider === 'chartfox' && chartsResponse.status === 'live'
      ? { cls: 'tag-ok', text: 'CHARTFOX LIVE' }
      : chartsResponse?.provider === 'faa' && chartsResponse.status === 'live'
      ? { cls: 'tag-accent', text: 'FAA LIVE (US)' }
      : { cls: 'tag-warn', text: 'CHARTFOX READY' };

  return (
    <aside
      className={`charts-pane ${expanded ? 'is-expanded' : ''}`}
      aria-label="Procedure Charts Viewer"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        handleImportFiles(e.dataTransfer.files);
      }}
    >
      {/* Header Bar */}
      <div className="charts-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="panel-bar-title" style={{ whiteSpace: 'nowrap' }}>
            Charts · <span className="mono">{icao}</span>
          </span>
          <span className={`tag ${statusTag.cls}`}>{statusTag.text}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openChartfoxWindow(icao)}
            title={`Open ${icao} directly in ChartFox (VATSIM login)`}
          >
            <ExternalLink size={12} />
            ChartFox
          </button>

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Import local PDF or PNG chart"
            aria-label="Import local chart"
          >
            <FileUp size={14} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              handleImportFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={() => setUrlInputOpen((v) => !v)}
            title="Load direct PDF/Image chart URL"
            aria-label="Load chart URL"
          >
            <Link2 size={14} />
          </button>

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={onRefreshCharts}
            disabled={isLoadingCharts}
            title="Refresh airport charts"
            aria-label="Refresh charts"
          >
            <RefreshCw size={14} className={isLoadingCharts ? 'spin' : ''} />
          </button>

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Dock side-by-side' : 'Expand chart viewer'}
            aria-label={expanded ? 'Dock viewer' : 'Expand viewer'}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={onClose}
            title="Close Charts panel"
            aria-label="Close Charts"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Active OFP Procedure Filter Context Banner */}
      <div className="charts-ofp-context">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Filter size={12} color="var(--accent)" />
          <span className="k-label" style={{ color: 'var(--accent)' }}>
            OFP FILTER:
          </span>
          <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
            {isDep ? 'DEP' : 'ARR'} {icao} · RWY {activeRunway || '—'} ·{' '}
            {isDep ? `SID ${procIdent || 'NONE'}` : `STAR ${procIdent || 'NONE'}`}
            {!isDep ? ` · ${approachMinima.approachType}` : ''}
          </span>
        </div>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-3)' }}>
          {ofpMatchedList.length} / {matchedCharts.length} matched
        </span>
      </div>

      {/* Optional Direct PDF URL Paste Bar */}
      {urlInputOpen && (
        <form onSubmit={handleImportUrl} className="charts-url-form">
          <input
            type="url"
            className="input mono"
            style={{ padding: '6px 10px', fontSize: 12 }}
            placeholder="https://... direct PDF or PNG chart URL (e.g. from ChartFox)"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-sm btn-accent">
            Load
          </button>
        </form>
      )}

      {/* Filter Tabs & Search */}
      <div className="charts-filter-bar">
        <div className="charts-filter-pills">
          <button
            type="button"
            className={`chart-filter-pill ${filterTab === 'OFP' ? 'active' : ''}`}
            onClick={() => setFilterTab('OFP')}
          >
            OFP Match ({ofpMatchedList.length})
          </button>
          {isDep ? (
            <button
              type="button"
              className={`chart-filter-pill ${filterTab === 'SID' ? 'active' : ''}`}
              onClick={() => setFilterTab('SID')}
            >
              SID ({countByCat.SID})
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`chart-filter-pill ${filterTab === 'STAR' ? 'active' : ''}`}
                onClick={() => setFilterTab('STAR')}
              >
                STAR ({countByCat.STAR})
              </button>
              <button
                type="button"
                className={`chart-filter-pill ${filterTab === 'IAP' ? 'active' : ''}`}
                onClick={() => setFilterTab('IAP')}
              >
                APP ({countByCat.IAP})
              </button>
            </>
          )}
          <button
            type="button"
            className={`chart-filter-pill ${filterTab === 'GND' ? 'active' : ''}`}
            onClick={() => setFilterTab('GND')}
          >
            GND ({countByCat.GND})
          </button>
          <button
            type="button"
            className={`chart-filter-pill ${filterTab === 'ALL' ? 'active' : ''}`}
            onClick={() => setFilterTab('ALL')}
          >
            All ({matchedCharts.length})
          </button>
        </div>

        <div className="charts-search-box">
          <Search size={12} color="var(--text-3)" />
          <input
            type="text"
            placeholder="Filter chart..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Matched Procedure Chart Selector Strip */}
      {visibleCharts.length > 0 && (
        <div className="charts-list-strip" role="listbox" aria-label="Matched Charts">
          {visibleCharts.slice(0, 30).map((chart) => {
            const active = selectedChart?.id === chart.id;
            return (
              <button
                key={chart.id}
                type="button"
                role="option"
                aria-selected={active}
                className={`chart-item-btn ${active ? 'active' : ''} ${
                  chart.ofpMatch ? 'is-matched' : ''
                }`}
                onClick={() => handleSelectChart(chart.id)}
                title={chart.matchReason || chart.name}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span
                    className={`chart-cat-tag cat-${chart.category.toLowerCase()}`}
                  >
                    {chart.matchBadge || chart.category}
                  </span>
                  <span className="chart-item-name">{chart.name}</span>
                </div>
                {chart.matchReason && (
                  <span className="chart-item-reason">{chart.matchReason}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Viewer Controls Toolbar (Zoom, Rotate, Page, Night Invert) */}
      {selectedChart && (
        <div className="charts-viewer-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {selectedChart.name}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            {numPages > 1 && (
              <div className="charts-page-ctl mono">
                <button
                  type="button"
                  className="charts-mini-btn"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={13} />
                </button>
                <span>
                  {pageNum}/{numPages}
                </span>
                <button
                  type="button"
                  className="charts-mini-btn"
                  disabled={pageNum >= numPages}
                  onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}

            <button
              type="button"
              className="charts-mini-btn"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={13} />
            </button>
            <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)', minWidth: 36, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="charts-mini-btn"
              onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={13} />
            </button>

            <button
              type="button"
              className="charts-mini-btn"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              title="Rotate 90°"
              aria-label="Rotate chart"
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              className={`charts-mini-btn ${nightInvert ? 'is-on' : ''}`}
              onClick={() => setNightInvert((v) => !v)}
              title="Toggle Dark Cockpit Night-Invert"
              aria-label="Toggle night invert"
            >
              {nightInvert ? <Moon size={13} /> : <Sun size={13} />}
            </button>
          </div>
        </div>
      )}

      {/* Main Chart Render Canvas / Setup Prompt */}
      <div className={`charts-canvas-stage ${isDragOver ? 'is-drag-over' : ''}`}>
        {isLoadingCharts ? (
          <div className="charts-empty-state">
            <Loader2 size={22} color="var(--accent)" className="spin" />
            <strong>Loading {icao} procedure charts...</strong>
            <span className="k-note">
              Matching {isDep ? `SID ${procIdent}` : `STAR ${procIdent} & ${approachMinima.approachType}`} · RWY {activeRunway}
            </span>
          </div>
        ) : !selectedChart ? (
          <div className="charts-empty-state">
            <strong style={{ fontSize: 14, color: 'var(--text)' }}>
              {chartsResponse?.status === 'needs_auth'
                ? `Connect ChartFox for live ${icao} SID/STAR charts`
                : `No charts loaded for ${icao}`}
            </strong>
            <p className="k-note" style={{ maxWidth: 360, margin: 0, lineHeight: 1.55 }}>
              {chartsResponse?.note ||
                `Connect your free ChartFox (VATSIM) API token in Settings for automatic OFP-filtered ${icao} charts, open ChartFox Browser, or drag & drop PDF charts here.`}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => openChartfoxWindow(icao)}
              >
                <ExternalLink size={13} />
                Open {icao} in ChartFox (VATSIM)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenSettings}
              >
                <Settings size={13} />
                Connect ChartFox API
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp size={13} />
                Drop / Open PDF
              </button>
            </div>
          </div>
        ) : isLoadingDoc ? (
          <div className="charts-empty-state">
            <Loader2 size={22} color="var(--accent)" className="spin" />
            <strong>Loading {selectedChart.name}...</strong>
          </div>
        ) : docError ? (
          <div className="charts-empty-state">
            <strong style={{ color: 'var(--warn)' }}>Unable to render chart inline</strong>
            <p className="k-note" style={{ maxWidth: 360, margin: 0 }}>
              {docError}
            </p>
            <button
              type="button"
              className="btn btn-sm btn-accent"
              onClick={() => openChartfoxWindow(icao)}
            >
              <ExternalLink size={13} />
              Open {icao} in ChartFox Window
            </button>
          </div>
        ) : docPayload?.mimeType === 'application/pdf' ? (
          <div className={`charts-media-wrap ${nightInvert ? 'is-inverted' : ''}`}>
            <canvas ref={canvasRef} className="charts-pdf-canvas" />
          </div>
        ) : imageDataUrl ? (
          <div className={`charts-media-wrap ${nightInvert ? 'is-inverted' : ''}`}>
            <img
              src={imageDataUrl}
              alt={selectedChart.name}
              className="charts-img-render"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transformOrigin: 'top center',
              }}
            />
          </div>
        ) : null}
      </div>
    </aside>
  );
}
