import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Filter,
  Globe,
  Home,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Sparkles,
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
  EmbeddedChartViewState,
  FlightPlan,
  MatchedChartItem,
} from '../types/aviation';
import {
  fetchChartDocument,
  openChartfoxWindow,
  runEmbeddedChartViewAction,
  subscribeEmbeddedChartViewState,
  supportsEmbeddedChartView,
  syncEmbeddedChartView,
} from '../engine/apiClient';
import {
  buildOfpChartFilterProfile,
  matchChartsToOfp,
  type OfpQuickFilterChip,
} from '../engine/chartMatcher';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ChartFilterTab = 'OFP' | ChartCategory | 'ALL';
type ViewerMode = 'native' | 'chartfox';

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
  suspendNativeView?: boolean;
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
  suspendNativeView = false,
  onRefreshCharts,
  onAddLocalChart,
  onOpenSettings,
  onClose,
}: ChartsViewerPaneProps) {
  const isDep = phase === 'departure';
  const icao = isDep ? flight.origin.icao : flight.destination.icao;
  const procIdent = isDep ? flight.sid.ident : flight.star.ident;
  const hasEmbeddedWeb = supportsEmbeddedChartView();

  const [manualViewMode, setManualViewMode] = useState<ViewerMode | null>(null);
  const [filterTab, setFilterTab] = useState<ChartFilterTab>('OFP');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChipId, setActiveChipId] = useState<string>('');
  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [expanded, setExpanded] = useState(false);
  const [nightInvert, setNightInvert] = useState(theme === 'dark');
  const [zoom, setZoom] = useState(1.1);
  const [rotation, setRotation] = useState(0);
  const [pageNum, setPageNum] = useState(1);

  const [embeddedState, setEmbeddedState] = useState<EmbeddedChartViewState>({
    url: `https://chartfox.org/${icao}`,
    title: `ChartFox · ${icao}`,
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    isPdf: false,
    isChartfoxHost: true,
  });
  const [autoFilterWeb, setAutoFilterWeb] = useState(true);
  const [webFilterFeedback, setWebFilterFeedback] = useState<string>('');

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
  const embeddedHostRef = useRef<HTMLDivElement | null>(null);
  const lastAutoFilteredUrlRef = useRef<string>('');
  const [docCache, setDocCache] = useState<Record<string, ChartDocumentPayload>>({});

  // Single source of truth for OFP procedure profile & clickable quick-filter chips
  const ofpProfile = useMemo(
    () =>
      buildOfpChartFilterProfile({
        phase,
        flight,
        activeRunway,
        approachType: approachMinima.approachType,
      }),
    [phase, flight, activeRunway, approachMinima.approachType]
  );

  // Combine live provider charts + locally added charts for this airport
  const combinedCharts = useMemo(() => {
    const providerCharts = chartsResponse?.icao === icao ? chartsResponse.charts : [];
    const airportLocals = localCharts.filter((c) => c.icao === icao);
    return [...airportLocals, ...providerCharts];
  }, [chartsResponse, icao, localCharts]);

  // Automatically pick Native Viewer when charts are available (FAA US / API Token / Local PDFs),
  // or Docked In-App ChartFox when running in Electron on worldwide airports without an API token
  const effectiveViewMode: ViewerMode =
    manualViewMode ??
    (combinedCharts.length === 0 && !isLoadingCharts && hasEmbeddedWeb ? 'chartfox' : 'native');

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

  // Strict filtered chart list — never silently dumps unrelated charts when OFP Match has 0 hits
  const visibleCharts = useMemo(() => {
    let base = matchedCharts;
    if (filterTab === 'OFP') {
      base = ofpMatchedList;
    } else if (filterTab !== 'ALL') {
      base = matchedCharts.filter((c) => c.category === filterTab);
    }

    const q = searchQuery.trim().toUpperCase();
    if (!q) return base;
    const tokens = q.split(/\s+/).filter(Boolean);
    return base.filter((c) => {
      const hay = `${c.name} ${c.code} ${c.runwayHint || ''} ${c.matchReason || ''}`.toUpperCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [matchedCharts, ofpMatchedList, filterTab, searchQuery]);

  // Auto-select top visible chart whenever selection leaves the active filter set
  const selectedChart = useMemo(() => {
    if (selectedChartId) {
      const found = visibleCharts.find((c) => c.id === selectedChartId);
      if (found) return found;
    }
    return visibleCharts[0] || null;
  }, [selectedChartId, visibleCharts]);

  const handleSelectChart = useCallback((id: string) => {
    setSelectedChartId(id);
    setPageNum(1);
    setRotation(0);
  }, []);

  // Subscribe to live state events from the docked Electron WebContentsView
  useEffect(() => {
    if (!hasEmbeddedWeb) return;
    return subscribeEmbeddedChartViewState((nextState) => {
      setEmbeddedState(nextState);
    });
  }, [hasEmbeddedWeb]);

  // Keep docked Electron WebContentsView pixel-synced to embeddedHostRef (and hidden on modal open or Native mode)
  const syncNativeBounds = useCallback(
    (forceNavigate = false) => {
      if (!hasEmbeddedWeb) return;
      const shouldShow = effectiveViewMode === 'chartfox' && !suspendNativeView;
      if (!shouldShow) {
        void syncEmbeddedChartView({ visible: false });
        return;
      }
      const el = embeddedHostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) {
        void syncEmbeddedChartView({ visible: false });
        return;
      }
      void syncEmbeddedChartView({
        visible: true,
        bounds: {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        },
        url: `https://chartfox.org/${icao}`,
        icao,
        forceNavigate,
      });
    },
    [effectiveViewMode, hasEmbeddedWeb, icao, suspendNativeView]
  );

  useEffect(() => {
    if (!hasEmbeddedWeb) return;
    const rafId = window.requestAnimationFrame(() => syncNativeBounds(false));
    const el = embeddedHostRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => syncNativeBounds(false));
      ro.observe(el);
    }
    const onLayoutChange = () => syncNativeBounds(false);
    window.addEventListener('resize', onLayoutChange);
    window.addEventListener('scroll', onLayoutChange, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onLayoutChange);
      window.removeEventListener('scroll', onLayoutChange, true);
      void syncEmbeddedChartView({ visible: false });
    };
  }, [hasEmbeddedWeb, syncNativeBounds, expanded, urlInputOpen, effectiveViewMode, suspendNativeView]);

  // Apply OFP Quick-Filter inside EITHER Native Viewer OR Docked ChartFox In-App
  const applyChipFilter = useCallback(
    async (chip: OfpQuickFilterChip) => {
      setActiveChipId(chip.id);
      if (effectiveViewMode === 'native') {
        setFilterTab(chip.category);
        setSearchQuery(chip.query);
        setSelectedChartId('');
        return;
      }

      if (!hasEmbeddedWeb) return;
      const terms = [
        chip.query,
        ofpProfile.procFull,
        ofpProfile.procStem,
        ofpProfile.runway.full,
        ...ofpProfile.keyFixes.slice(0, 2),
      ].filter(Boolean);

      const res = await runEmbeddedChartViewAction({
        action: 'applyOfpFilter',
        category: chip.category,
        query: chip.query,
        highlightTerms: terms,
      });
      if (res && 'applied' in res && res.applied) {
        setWebFilterFeedback(
          res.matchCount > 0
            ? `Filtered ${chip.label} · ${res.matchCount} highlighted`
            : `Applied ${chip.label} filter in ChartFox`
        );
      } else {
        setWebFilterFeedback(`Navigate to ${icao} in ChartFox to filter`);
      }
    },
    [effectiveViewMode, hasEmbeddedWeb, icao, ofpProfile]
  );

  const handleResetFilters = useCallback(async () => {
    setActiveChipId('');
    setSearchQuery('');
    setFilterTab('OFP');
    setSelectedChartId('');
    if (effectiveViewMode === 'chartfox' && hasEmbeddedWeb) {
      await runEmbeddedChartViewAction({
        action: 'applyOfpFilter',
        category: 'ALL',
        query: '',
        clear: true,
      });
      setWebFilterFeedback('Filter cleared');
    }
  }, [effectiveViewMode, hasEmbeddedWeb]);

  // Auto-apply primary OFP procedure filter when ChartFox finishes loading the airport page
  useEffect(() => {
    if (
      effectiveViewMode !== 'chartfox' ||
      !hasEmbeddedWeb ||
      !autoFilterWeb ||
      suspendNativeView ||
      embeddedState.isLoading ||
      !embeddedState.isChartfoxHost
    ) {
      return;
    }
    const urlUpper = (embeddedState.url || '').toUpperCase();
    if (!urlUpper.includes(`/${icao}`)) return;
    const filterSignature = `${urlUpper}|${phase}|${activeRunway}|${procIdent}|${approachMinima.approachType}`;
    if (lastAutoFilteredUrlRef.current === filterSignature) return;

    const primaryChip = ofpProfile.quickChips[0];
    if (!primaryChip) return;

    const timer = window.setTimeout(() => {
      lastAutoFilteredUrlRef.current = filterSignature;
      void applyChipFilter(primaryChip);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    effectiveViewMode,
    hasEmbeddedWeb,
    autoFilterWeb,
    suspendNativeView,
    embeddedState.isLoading,
    embeddedState.isChartfoxHost,
    embeddedState.url,
    icao,
    phase,
    activeRunway,
    procIdent,
    approachMinima.approachType,
    ofpProfile.quickChips,
    applyChipFilter,
  ]);

  // Open a PDF currently displayed in ChartFox In-App straight inside the Native Night-Invert PDF Canvas
  const handleHandOffPdfToNative = useCallback(() => {
    const pdfUrl = embeddedState.url;
    if (!pdfUrl || !pdfUrl.startsWith('https://')) return;
    const rawName = decodeURIComponent(pdfUrl.split('/').pop()?.split('?')[0] || `${icao} Chart`).replace(
      /\.pdf$/i,
      ''
    );
    const handoffChart: AirportChartItem = {
      id: `cf-pdf-${Date.now()}`,
      icao,
      name: rawName,
      code: isDep ? 'SID' : 'STAR',
      category: isDep ? 'SID' : 'STAR',
      source: 'chartfox',
      url: pdfUrl,
      format: 'pdf',
      providerName: 'ChartFox PDF',
    };
    onAddLocalChart(handoffChart);
    setSelectedChartId(handoffChart.id);
    setFilterTab('ALL');
    setSearchQuery('');
    setManualViewMode('native');
  }, [embeddedState.url, icao, isDep, onAddLocalChart]);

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
    effectiveViewMode === 'native' &&
      selectedChart &&
      selectedChart.source !== 'local' &&
      !docCache[selectedChart.url] &&
      remoteDocState.url === selectedChart.url &&
      remoteDocState.loading
  );

  const docError =
    effectiveViewMode === 'native' &&
    selectedChart &&
    selectedChart.source !== 'local' &&
    !docCache[selectedChart.url] &&
    remoteDocState.url === selectedChart.url
      ? remoteDocState.error
      : null;

  useEffect(() => {
    if (effectiveViewMode !== 'native' || !selectedChart || selectedChart.source === 'local') return;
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
  }, [effectiveViewMode, selectedChart, docCache, chartfoxTokenFallback]);

  const numPages =
    docPayload?.mimeType === 'application/pdf' && pdfMeta.url === docPayload.finalUrl
      ? pdfMeta.numPages
      : 1;

  // Render PDF document onto canvas via pdfjs-dist
  useEffect(() => {
    if (effectiveViewMode !== 'native' || !docPayload || docPayload.mimeType !== 'application/pdf') {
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
  }, [effectiveViewMode, docPayload]);

  // Draw active PDF page whenever PDF finishes loading (pdfMeta.rev) or pageNum/zoom/rotation changes
  useEffect(() => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (
      effectiveViewMode !== 'native' ||
      !pdf ||
      !canvas ||
      !docPayload ||
      docPayload.mimeType !== 'application/pdf'
    ) {
      return;
    }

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
  }, [effectiveViewMode, docPayload, pdfMeta.rev, pageNum, numPages, zoom, rotation]);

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
        setManualViewMode('native');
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
    setManualViewMode('native');
    setUrlDraft('');
    setUrlInputOpen(false);
  };

  const countByCat = useMemo(() => {
    const counts: Record<ChartCategory, number> = { SID: 0, STAR: 0, IAP: 0, GND: 0, GEN: 0 };
    for (const c of matchedCharts) counts[c.category] += 1;
    return counts;
  }, [matchedCharts]);

  const statusTag =
    effectiveViewMode === 'chartfox'
      ? { cls: 'tag-ok', text: 'CHARTFOX IN-APP' }
      : chartsResponse?.provider === 'chartfox' && chartsResponse.status === 'live'
      ? { cls: 'tag-ok', text: 'CHARTFOX API' }
      : chartsResponse?.provider === 'faa' && chartsResponse.status === 'live'
      ? { cls: 'tag-accent', text: 'FAA LIVE (US)' }
      : { cls: 'tag-warn', text: 'IN-APP VIEWER' };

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
          {/* In-App Mode Switcher: Native OFP PDF Viewer vs Docked ChartFox In-App */}
          <div className="charts-mode-switch" role="tablist" aria-label="Chart Viewer Engine">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveViewMode === 'native'}
              className={`charts-mode-btn ${effectiveViewMode === 'native' ? 'active' : ''}`}
              onClick={() => setManualViewMode('native')}
              title="Native PDF/Image Viewer with OFP Match list & Dark Cockpit Night-Invert"
            >
              OFP Viewer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveViewMode === 'chartfox'}
              className={`charts-mode-btn ${effectiveViewMode === 'chartfox' ? 'active' : ''}`}
              onClick={() => {
                if (hasEmbeddedWeb) {
                  setManualViewMode('chartfox');
                } else {
                  void openChartfoxWindow(icao);
                }
              }}
              title="Keep ChartFox (VATSIM) embedded directly inside BriefingX — no external browser"
            >
              <Globe size={11} />
              ChartFox
            </button>
          </div>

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
            onClick={() => {
              if (effectiveViewMode === 'chartfox' && hasEmbeddedWeb) {
                void runEmbeddedChartViewAction({ action: 'reload' });
              } else {
                onRefreshCharts();
              }
            }}
            disabled={isLoadingCharts}
            title="Refresh airport charts"
            aria-label="Refresh charts"
          >
            <RefreshCw size={14} className={isLoadingCharts || embeddedState.isLoading ? 'spin' : ''} />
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

      {/* Active OFP Procedure Filter Context Banner + Clickable Quick-Filter Chips */}
      <div className="charts-ofp-context">
        <div className="charts-ofp-context-top">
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
            {effectiveViewMode === 'chartfox'
              ? webFilterFeedback || 'Click a procedure chip to filter ChartFox'
              : `${ofpMatchedList.length} / ${matchedCharts.length} matched`}
          </span>
        </div>

        {/* 1-Click OFP Procedure Quick-Filter Chips (works in BOTH Native Viewer & Embedded ChartFox) */}
        <div className="charts-ofp-chips">
          {ofpProfile.quickChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={`charts-ofp-chip ${activeChipId === chip.id ? 'active' : ''}`}
              onClick={() => void applyChipFilter(chip)}
              title={`Filter charts to ${chip.label}`}
            >
              <Sparkles size={10} />
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            className="charts-ofp-chip is-reset"
            onClick={() => void handleResetFilters()}
            title="Reset OFP quick filter"
          >
            <RotateCcw size={10} />
            Reset
          </button>
        </div>
      </div>

      {/* Optional Direct PDF URL Paste Bar */}
      {urlInputOpen && (
        <form onSubmit={handleImportUrl} className="charts-url-form">
          <input
            type="url"
            className="input mono"
            style={{ padding: '6px 10px', fontSize: 12 }}
            placeholder="https://... direct PDF or PNG chart URL"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-sm btn-accent">
            Load
          </button>
        </form>
      )}

      {/* MODE A: DOCKED IN-APP CHARTFOX VIEWER (Zero External Browser) */}
      {effectiveViewMode === 'chartfox' ? (
        <>
          <div className="charts-viewer-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
              <button
                type="button"
                className="charts-mini-btn"
                disabled={!embeddedState.canGoBack}
                onClick={() => void runEmbeddedChartViewAction({ action: 'back' })}
                title="Back"
                aria-label="Back"
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                className="charts-mini-btn"
                disabled={!embeddedState.canGoForward}
                onClick={() => void runEmbeddedChartViewAction({ action: 'forward' })}
                title="Forward"
                aria-label="Forward"
              >
                <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="charts-mini-btn"
                onClick={() => syncNativeBounds(true)}
                title={`Jump to ChartFox ${icao}`}
                aria-label={`Jump to ${icao}`}
              >
                <Home size={13} />
              </button>
              <span
                className="mono"
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-2)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={embeddedState.url}
              >
                {embeddedState.isPdf
                  ? `PDF · ${decodeURIComponent(embeddedState.url.split('/').pop()?.split('?')[0] || icao)}`
                  : embeddedState.title || `chartfox.org/${icao}`}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
              {embeddedState.isPdf && (
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  onClick={handleHandOffPdfToNative}
                  title="Open this PDF in Native Viewer with Dark Cockpit Night-Invert & Rotation"
                >
                  <Moon size={12} />
                  Night Invert
                </button>
              )}
              <button
                type="button"
                className={`chart-filter-pill ${autoFilterWeb ? 'active' : ''}`}
                onClick={() => setAutoFilterWeb((v) => !v)}
                title="Automatically filter & highlight your OFP procedure when ChartFox loads an airport"
              >
                Auto-Filter {autoFilterWeb ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div
            ref={embeddedHostRef}
            className="charts-embedded-host"
            aria-label={`Embedded ChartFox Viewer for ${icao}`}
          >
            {!hasEmbeddedWeb ? (
              <div className="charts-empty-state">
                <strong style={{ fontSize: 14, color: 'var(--text)' }}>
                  In-App ChartFox Browser requires the BriefingX Desktop App
                </strong>
                <p className="k-note" style={{ maxWidth: 360, margin: 0, lineHeight: 1.55 }}>
                  In the Windows Desktop App, ChartFox runs directly docked inside this split pane
                  with persistent VATSIM login and live OFP procedure filtering — without opening an
                  external browser.
                </p>
              </div>
            ) : suspendNativeView ? (
              <div className="charts-empty-state">
                <span className="k-note">ChartFox paused while dialog is open...</span>
              </div>
            ) : (
              <div className="charts-empty-state">
                <Loader2 size={20} color="var(--accent)" className="spin" />
                <span className="k-note">Loading ChartFox ({icao}) inside BriefingX...</span>
              </div>
            )}
          </div>
        </>
      ) : (
        /* MODE B: NATIVE OFP PDF/IMAGE VIEWER (FAA Live US / ChartFox API Token / Local PDFs) */
        <>
          {/* Filter Tabs & Search */}
          <div className="charts-filter-bar">
            <div className="charts-filter-pills">
              <button
                type="button"
                className={`chart-filter-pill ${filterTab === 'OFP' ? 'active' : ''}`}
                onClick={() => {
                  setFilterTab('OFP');
                  setActiveChipId('');
                }}
              >
                OFP Match ({ofpMatchedList.length})
              </button>
              {isDep ? (
                <button
                  type="button"
                  className={`chart-filter-pill ${filterTab === 'SID' ? 'active' : ''}`}
                  onClick={() => {
                    setFilterTab('SID');
                    setActiveChipId('');
                  }}
                >
                  SID ({countByCat.SID})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={`chart-filter-pill ${filterTab === 'STAR' ? 'active' : ''}`}
                    onClick={() => {
                      setFilterTab('STAR');
                      setActiveChipId('');
                    }}
                  >
                    STAR ({countByCat.STAR})
                  </button>
                  <button
                    type="button"
                    className={`chart-filter-pill ${filterTab === 'IAP' ? 'active' : ''}`}
                    onClick={() => {
                      setFilterTab('IAP');
                      setActiveChipId('');
                    }}
                  >
                    APP ({countByCat.IAP})
                  </button>
                </>
              )}
              <button
                type="button"
                className={`chart-filter-pill ${filterTab === 'GND' ? 'active' : ''}`}
                onClick={() => {
                  setFilterTab('GND');
                  setActiveChipId('');
                }}
              >
                GND ({countByCat.GND})
              </button>
              <button
                type="button"
                className={`chart-filter-pill ${filterTab === 'ALL' ? 'active' : ''}`}
                onClick={() => {
                  setFilterTab('ALL');
                  setActiveChipId('');
                }}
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
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveChipId('');
                }}
              />
            </div>
          </div>

          {/* Matched Procedure Chart Selector Strip */}
          {visibleCharts.length > 0 && (
            <div className="charts-list-strip" role="listbox" aria-label="Matched Charts">
              {visibleCharts.slice(0, 40).map((chart) => {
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
                      <span className={`chart-cat-tag cat-${chart.category.toLowerCase()}`}>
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
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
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
                <span
                  className="mono"
                  style={{ fontSize: 11, color: 'var(--text-2)', minWidth: 36, textAlign: 'center' }}
                >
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

          {/* Main Chart Render Canvas / Empty State */}
          <div className={`charts-canvas-stage ${isDragOver ? 'is-drag-over' : ''}`}>
            {isLoadingCharts ? (
              <div className="charts-empty-state">
                <Loader2 size={22} color="var(--accent)" className="spin" />
                <strong>Loading {icao} procedure charts...</strong>
                <span className="k-note">
                  Matching {isDep ? `SID ${procIdent}` : `STAR ${procIdent} & ${approachMinima.approachType}`} · RWY {activeRunway}
                </span>
              </div>
            ) : combinedCharts.length > 0 && visibleCharts.length === 0 ? (
              <div className="charts-empty-state">
                <strong style={{ fontSize: 13.5, color: 'var(--text)' }}>
                  No charts matched this filter
                </strong>
                <p className="k-note" style={{ maxWidth: 360, margin: 0, lineHeight: 1.55 }}>
                  {searchQuery
                    ? `No ${icao} chart contains "${searchQuery}".`
                    : `No exact OFP match found for ${isDep ? `SID ${procIdent || 'NONE'}` : `STAR ${procIdent || 'NONE'} / ${approachMinima.approachType}`} on RWY ${activeRunway || '—'}.`}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    onClick={() => {
                      setFilterTab('ALL');
                      setSearchQuery('');
                      setActiveChipId('');
                    }}
                  >
                    Show All {matchedCharts.length} Charts
                  </button>
                  {searchQuery && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveChipId('');
                      }}
                    >
                      Clear Search
                    </button>
                  )}
                </div>
              </div>
            ) : !selectedChart ? (
              <div className="charts-empty-state">
                <strong style={{ fontSize: 14, color: 'var(--text)' }}>
                  {chartsResponse?.status === 'needs_auth'
                    ? `Open ${icao} Charts inside BriefingX`
                    : `No API charts loaded for ${icao}`}
                </strong>
                <p className="k-note" style={{ maxWidth: 360, margin: 0, lineHeight: 1.55 }}>
                  Use the built-in <strong>ChartFox In-App</strong> viewer right inside this panel
                  (persistent VATSIM login, live OFP filtering, zero external browser), connect a
                  ChartFox API token in Settings, or drag &amp; drop local PDF charts here.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    onClick={() => {
                      if (hasEmbeddedWeb) {
                        setManualViewMode('chartfox');
                      } else {
                        void openChartfoxWindow(icao);
                      }
                    }}
                  >
                    <Globe size={13} />
                    Open {icao} in ChartFox (In-App)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onOpenSettings}
                  >
                    <Settings size={13} />
                    ChartFox API Settings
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
                  onClick={() => {
                    if (hasEmbeddedWeb) {
                      setManualViewMode('chartfox');
                      void runEmbeddedChartViewAction({
                        action: 'navigate',
                        url: selectedChart.url,
                      });
                    } else {
                      void openChartfoxWindow(icao);
                    }
                  }}
                >
                  <Globe size={13} />
                  Open in In-App Viewer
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
        </>
      )}
    </aside>
  );
}
