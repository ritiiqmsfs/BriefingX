import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CloudRain,
  Compass,
  Download,
  DownloadCloud,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  Play,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  Square,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AtisBroadcast,
  FlightPlan,
  SimBridgeStatus,
  UpdaterState,
  WeatherAtisResult,
  WeatherSourceId,
} from './types/aviation';
import {
  fetchSimBridgeStatus,
  fetchSimbriefRaw,
  fetchWeatherAndAtis,
  getUpdaterState,
  subscribeUpdaterEvents,
  triggerCheckForUpdates,
  triggerQuitAndInstallUpdate,
} from './engine/apiClient';
import { decodeAtis } from './engine/atisDecoder';
import {
  generateArrivalBriefingChapters,
  generateDepartureBriefingChapters,
} from './engine/briefingScriptGenerator';
import { buildArrivalMissedApproach, buildDepartureEop } from './engine/eopEngine';
import { decodeMetar } from './engine/metarDecoder';
import { DEMO_FLIGHTS, parseSimbriefOfp } from './engine/simbriefParser';
import { ttsController } from './engine/ttsService';
import { EngineOutView } from './components/EngineOutView';
import { FlightImportModal } from './components/FlightImportModal';
import { OverviewView, type NavSection } from './components/OverviewView';
import { ProceduresView } from './components/ProceduresView';
import { SettingsModal } from './components/SettingsModal';
import { SpokenBriefingView } from './components/SpokenBriefingView';
import { WeatherAtisView } from './components/WeatherAtisView';
import { WeightsFuelView } from './components/WeightsFuelView';

const STORAGE_KEY = 'briefingx_settings_v2';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  simTarget: 'MSFS2024',
  simbriefUsername: '',
  weatherSource: 'realworld',
  sayIntentionsApiKey: '',
  atisRelayApiKey: '',
  beyondAtcLogPath: '',
  ttsProvider: 'browser',
  browserVoiceName: '',
  ttsRate: 1.0,
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini-tts',
  openaiVoice: 'onyx',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: 'JBFqnCBsd6RMkjVDRZzb',
  usePhoneticReadout: true,
};

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('briefingx_settings_v1');
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function pickAtisBroadcast(
  broadcasts: AtisBroadcast[],
  phase: 'departure' | 'arrival'
): AtisBroadcast | null {
  if (!broadcasts || broadcasts.length === 0) return null;
  const preferred = broadcasts.find((b) => b.type.toLowerCase() === phase);
  if (preferred) return preferred;
  const combined = broadcasts.find((b) => b.type.toLowerCase() === 'combined');
  return combined || broadcasts[0];
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const [phase, setPhase] = useState<'departure' | 'arrival'>('departure');
  const [section, setSection] = useState<NavSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Active flight state
  const [flight, setFlight] = useState<FlightPlan>(DEMO_FLIGHTS.EDDF_EGLL);
  const [simbriefInput, setSimbriefInput] = useState(settings.simbriefUsername);
  const [isImportingOfp, setIsImportingOfp] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Operational overrides
  const [depRunway, setDepRunway] = useState(flight.origin.plannedRunway);
  const [arrRunway, setArrRunway] = useState(flight.destination.plannedRunway);
  const [eoAccelAgl, setEoAccelAgl] = useState(1500);
  const [customEosidNotes, setCustomEosidNotes] = useState('');

  // Live weather & ATIS feeds + manual overrides
  const [originFeed, setOriginFeed] = useState<WeatherAtisResult | null>(null);
  const [destFeed, setDestFeed] = useState<WeatherAtisResult | null>(null);
  const [isLoadingWx, setIsLoadingWx] = useState(false);

  const [manualDepMetar, setManualDepMetar] = useState('');
  const [manualDepAtis, setManualDepAtis] = useState('');
  const [manualArrMetar, setManualArrMetar] = useState('');
  const [manualArrAtis, setManualArrAtis] = useState('');

  // TTS state
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>(
    'idle'
  );
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number | null>(null);
  const [activePhasePlaying, setActivePhasePlaying] = useState<'departure' | 'arrival' | null>(
    null
  );
  const [lastAudioDownload, setLastAudioDownload] = useState<{
    url: string;
    filename: string;
  } | null>(null);

  // Simulator bridge & auto-updater
  const [simBridge, setSimBridge] = useState<SimBridgeStatus | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  // Sync theme attribute on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Mount lifecycle: voices, sim bridge, auto-updater
  useEffect(() => {
    const refreshVoices = () => setBrowserVoices(ttsController.listBrowserVoices());
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    fetchSimBridgeStatus().then(setSimBridge);
    getUpdaterState().then(setUpdaterState);
    const unsubUpdater = subscribeUpdaterEvents(setUpdaterState);

    return () => {
      unsubUpdater();
      ttsController.stop();
    };
  }, []);

  // Fetch live weather & ATIS
  const refreshWeatherFeeds = useCallback(
    async (targetFlight: FlightPlan, sourceOverride?: WeatherSourceId) => {
      const src = sourceOverride ?? settings.weatherSource;
      if (src === 'manual') {
        const now = new Date().toISOString();
        setOriginFeed({
          icao: targetFlight.origin.icao,
          source: 'manual',
          sourceLabel: 'Manual Override',
          status: 'manual',
          note: 'Manual mode active.',
          metar: manualDepMetar || targetFlight.origin.metarRaw,
          taf: targetFlight.origin.tafRaw,
          atisBroadcasts: [],
          fetchedAt: now,
        });
        setDestFeed({
          icao: targetFlight.destination.icao,
          source: 'manual',
          sourceLabel: 'Manual Override',
          status: 'manual',
          note: 'Manual mode active.',
          metar: manualArrMetar || targetFlight.destination.metarRaw,
          taf: targetFlight.destination.tafRaw,
          atisBroadcasts: [],
          fetchedAt: now,
        });
        return;
      }

      setIsLoadingWx(true);
      try {
        const [orig, dest] = await Promise.all([
          fetchWeatherAndAtis({
            icao: targetFlight.origin.icao,
            source: src,
            sayIntentionsKey: settings.sayIntentionsApiKey,
            atisRelayKey: settings.atisRelayApiKey,
            beyondAtcLogPath: settings.beyondAtcLogPath,
          }).catch((err: Error) => ({
            icao: targetFlight.origin.icao,
            source: src,
            sourceLabel: src.toUpperCase(),
            status: 'fallback' as const,
            note: `Live feed unavailable (${err.message}). Showing SimBrief OFP weather.`,
            metar: targetFlight.origin.metarRaw,
            taf: targetFlight.origin.tafRaw,
            atisBroadcasts: [],
            fetchedAt: new Date().toISOString(),
          })),
          fetchWeatherAndAtis({
            icao: targetFlight.destination.icao,
            source: src,
            sayIntentionsKey: settings.sayIntentionsApiKey,
            atisRelayKey: settings.atisRelayApiKey,
            beyondAtcLogPath: settings.beyondAtcLogPath,
          }).catch((err: Error) => ({
            icao: targetFlight.destination.icao,
            source: src,
            sourceLabel: src.toUpperCase(),
            status: 'fallback' as const,
            note: `Live feed unavailable (${err.message}). Showing SimBrief OFP weather.`,
            metar: targetFlight.destination.metarRaw,
            taf: targetFlight.destination.tafRaw,
            atisBroadcasts: [],
            fetchedAt: new Date().toISOString(),
          })),
        ]);
        setOriginFeed(orig);
        setDestFeed(dest);
      } finally {
        setIsLoadingWx(false);
      }
    },
    [
      settings.weatherSource,
      settings.sayIntentionsApiKey,
      settings.atisRelayApiKey,
      settings.beyondAtcLogPath,
      manualDepMetar,
      manualArrMetar,
    ]
  );

  useEffect(() => {
    refreshWeatherFeeds(flight);
  }, [flight.id, settings.weatherSource]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSimbriefImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = simbriefInput.trim();
    if (!cleaned) {
      setImportError('Please enter your SimBrief Username or numeric Pilot ID.');
      return;
    }
    setIsImportingOfp(true);
    setImportError(null);
    updateSettings({ simbriefUsername: cleaned });

    try {
      const raw = await fetchSimbriefRaw(
        /^\d+$/.test(cleaned) ? { userid: cleaned } : { username: cleaned }
      );
      const parsed = parseSimbriefOfp(raw, cleaned);
      ttsController.stop();
      setTtsStatus('idle');
      setFlight(parsed);
      setDepRunway(parsed.origin.plannedRunway);
      setArrRunway(parsed.destination.plannedRunway);
      setManualDepMetar('');
      setManualDepAtis('');
      setManualArrMetar('');
      setManualArrAtis('');
      setCustomEosidNotes('');
      setImportOpen(false);
      setSection('overview');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import SimBrief OFP.');
    } finally {
      setIsImportingOfp(false);
    }
  };

  const handleLoadDemo = (key: keyof typeof DEMO_FLIGHTS) => {
    const demo = DEMO_FLIGHTS[key];
    ttsController.stop();
    setTtsStatus('idle');
    setImportError(null);
    setFlight(demo);
    setDepRunway(demo.origin.plannedRunway);
    setArrRunway(demo.destination.plannedRunway);
    setManualDepMetar('');
    setManualDepAtis('');
    setManualArrMetar('');
    setManualArrAtis('');
    setCustomEosidNotes('');
  };

  // Effective METAR & ATIS
  const effectiveDepMetarRaw =
    manualDepMetar.trim() || originFeed?.metar || flight.origin.metarRaw;
  const effectiveArrMetarRaw =
    manualArrMetar.trim() || destFeed?.metar || flight.destination.metarRaw;

  const effectiveDepBroadcast: AtisBroadcast | null = useMemo(
    () =>
      manualDepAtis.trim()
        ? {
            type: 'departure',
            code: '',
            callsign: `${flight.origin.icao} MANUAL`,
            frequency: 'CUSTOM',
            text: manualDepAtis.trim(),
            source: 'Manual / BeyondATC Paste',
          }
        : pickAtisBroadcast(originFeed?.atisBroadcasts || [], 'departure'),
    [manualDepAtis, flight.origin.icao, originFeed?.atisBroadcasts]
  );

  const effectiveArrBroadcast: AtisBroadcast | null = useMemo(
    () =>
      manualArrAtis.trim()
        ? {
            type: 'arrival',
            code: '',
            callsign: `${flight.destination.icao} MANUAL`,
            frequency: 'CUSTOM',
            text: manualArrAtis.trim(),
            source: 'Manual / BeyondATC Paste',
          }
        : pickAtisBroadcast(destFeed?.atisBroadcasts || [], 'arrival'),
    [manualArrAtis, flight.destination.icao, destFeed?.atisBroadcasts]
  );

  const depMetar = useMemo(
    () => decodeMetar(effectiveDepMetarRaw, depRunway),
    [effectiveDepMetarRaw, depRunway]
  );
  const arrMetar = useMemo(
    () => decodeMetar(effectiveArrMetarRaw, arrRunway),
    [effectiveArrMetarRaw, arrRunway]
  );
  const depAtis = useMemo(
    () => decodeAtis(effectiveDepBroadcast, depRunway, 'departure'),
    [effectiveDepBroadcast, depRunway]
  );
  const arrAtis = useMemo(
    () => decodeAtis(effectiveArrBroadcast, arrRunway, 'arrival'),
    [effectiveArrBroadcast, arrRunway]
  );

  const depEop = useMemo(
    () => buildDepartureEop(flight, depRunway, customEosidNotes, eoAccelAgl),
    [flight, depRunway, customEosidNotes, eoAccelAgl]
  );
  const arrMissed = useMemo(
    () => buildArrivalMissedApproach(flight, arrRunway, arrAtis),
    [flight, arrRunway, arrAtis]
  );

  const depChapters = useMemo(
    () =>
      generateDepartureBriefingChapters({
        flight,
        depMetar,
        depAtis,
        eop: depEop,
        usePhoneticReadout: settings.usePhoneticReadout,
      }),
    [flight, depMetar, depAtis, depEop, settings.usePhoneticReadout]
  );

  const arrChapters = useMemo(
    () =>
      generateArrivalBriefingChapters({
        flight,
        arrMetar,
        arrAtis,
        missed: arrMissed,
        usePhoneticReadout: settings.usePhoneticReadout,
      }),
    [flight, arrMetar, arrAtis, arrMissed, settings.usePhoneticReadout]
  );

  const ttsCallbacks = useMemo(
    () => ({
      onStartChapter: (idx: number) => setActiveChapterIdx(idx),
      onStatusChange: (
        status: 'idle' | 'loading' | 'playing' | 'paused' | 'error',
        error?: string
      ) => {
        setTtsStatus(status);
        setTtsError(error || null);
        if (status === 'idle') {
          setActiveChapterIdx(null);
          setActivePhasePlaying(null);
        }
      },
      onAudioReady: (url: string, filename: string) => setLastAudioDownload({ url, filename }),
    }),
    []
  );

  const handlePlayAll = (targetPhase: 'departure' | 'arrival', startIndex = 0) => {
    const chapters = targetPhase === 'departure' ? depChapters : arrChapters;
    setPhase(targetPhase);
    setActivePhasePlaying(targetPhase);
    ttsController.playChapters(chapters, startIndex, settings, ttsCallbacks, false);
  };

  const handlePlaySingleChapter = (targetPhase: 'departure' | 'arrival', index: number) => {
    const chapters = targetPhase === 'departure' ? depChapters : arrChapters;
    setPhase(targetPhase);
    setActivePhasePlaying(targetPhase);
    ttsController.playChapters(chapters, index, settings, ttsCallbacks, true);
  };

  const handleStopTts = () => {
    ttsController.stop();
    setTtsStatus('idle');
    setActiveChapterIdx(null);
    setActivePhasePlaying(null);
  };

  const navigateTo = (target: NavSection) => {
    setSection(target);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const isDep = phase === 'departure';
  const currentMetar = isDep ? depMetar : arrMetar;
  const activeRunway = isDep ? depRunway : arrRunway;

  const pageMeta: Record<NavSection, { title: string; subtitle: string }> = {
    overview: {
      title: isDep ? 'Departure Overview' : 'Arrival Overview',
      subtitle: `${flight.callsign} · ${flight.origin.icao} → ${flight.destination.icao} · ${flight.aircraftName}`,
    },
    weather: {
      title: isDep ? `Departure Weather & ATIS (${flight.origin.icao})` : `Destination Weather & ATIS (${flight.destination.icao})`,
      subtitle: `Active Runway ${activeRunway || '--'} · ${currentMetar.flightCategory} · Source: ${settings.weatherSource.toUpperCase()}`,
    },
    procedures: {
      title: isDep ? `SID & Initial Routing (${flight.sid.ident})` : `STAR & Descent (${flight.star.ident})`,
      subtitle: `${isDep ? flight.origin.icao : flight.destination.icao} RWY ${activeRunway || '--'} · MSA ${
        isDep ? flight.sid.msaFt.toLocaleString() : flight.star.msaFt.toLocaleString()
      } ft`,
    },
    eop: {
      title: isDep ? 'Engine Out Procedures (EOP / EOSID)' : 'Missed Approach & OEI Go-Around',
      subtitle: `${depEop.familyLabel} SOP · RWY ${activeRunway || '--'}`,
    },
    weights: {
      title: 'Weights, Passengers & Fuel',
      subtitle: `${flight.weights.paxCount} PAX · TOW ${flight.weights.estTow.toLocaleString()} ${flight.weights.unit} · Block Fuel ${flight.fuel.blockFuel.toLocaleString()} ${flight.fuel.unit}`,
    },
    spoken: {
      title: 'Spoken Flight Deck Briefing',
      subtitle: `${isDep ? 'Departure' : 'Arrival'} Captain Briefing · ${settings.ttsProvider.toUpperCase()} TTS`,
    },
  };

  const playingChapters = activePhasePlaying === 'arrival' ? arrChapters : depChapters;
  const activeChapterObj = activeChapterIdx !== null ? playingChapters[activeChapterIdx] : null;

  return (
    <div className="efb-layout">
      {/* Mobile Sidebar Backdrop */}
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Left Sidebar */}
      <aside className={`efb-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-lockup">
            <div className="brand-icon">
              <Plane size={18} />
            </div>
            <div>
              <div className="brand-name">BriefingX</div>
              <div className="brand-ver mono">
                v{updaterState?.currentVersion || '1.0.1'} · {settings.simTarget}
              </div>
            </div>
          </div>

          <button
            id="theme-toggle-btn"
            type="button"
            className="btn btn-icon"
            onClick={() =>
              updateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
            }
            title={settings.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Bright Mode'}
            aria-label="Toggle Dark or Bright Mode"
          >
            {settings.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>

        {/* Active Flight Summary Card */}
        <div className="sidebar-flight-box">
          <div className="sidebar-flight-route">
            <span className="sidebar-route-code">
              {flight.origin.icao}
              <ArrowRight size={13} color="var(--text-muted)" />
              {flight.destination.icao}
            </span>
            <span className="pill pill-accent">{flight.callsign}</span>
          </div>
          <div className="sidebar-flight-sub">
            <span>{flight.aircraftIcao}</span>
            <span className="mono">{flight.cruiseFl}</span>
            <span>{flight.weights.paxCount} PAX</span>
          </div>
          <button
            id="open-import-btn"
            type="button"
            className="btn btn-sm"
            style={{ width: '100%' }}
            onClick={() => {
              setImportOpen(true);
              setSidebarOpen(false);
            }}
          >
            <DownloadCloud size={14} />
            Import / Switch Flight
          </button>
        </div>

        {/* Phase Switcher (Departure vs Arrival) */}
        <div style={{ padding: '4px 14px 8px' }}>
          <div className="segmented" role="tablist" aria-label="Flight Phase">
            <button
              id="phase-departure-btn"
              type="button"
              className={phase === 'departure' ? 'active' : ''}
              onClick={() => setPhase('departure')}
            >
              <PlaneTakeoff size={13} />
              Departure
            </button>
            <button
              id="phase-arrival-btn"
              type="button"
              className={phase === 'arrival' ? 'active' : ''}
              onClick={() => setPhase('arrival')}
            >
              <PlaneLanding size={13} />
              Arrival
            </button>
          </div>
        </div>

        {/* Focused Single-Purpose Sections */}
        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Briefing Sections</div>

          <button
            id="nav-overview"
            type="button"
            className={`nav-item ${section === 'overview' ? 'active' : ''}`}
            onClick={() => navigateTo('overview')}
          >
            <span className="nav-item-left">
              <LayoutDashboard size={16} />
              Overview
            </span>
          </button>

          <button
            id="nav-weather"
            type="button"
            className={`nav-item ${section === 'weather' ? 'active' : ''}`}
            onClick={() => navigateTo('weather')}
          >
            <span className="nav-item-left">
              <CloudRain size={16} />
              Weather & ATIS
            </span>
            <span className="nav-item-pill">{currentMetar.flightCategory}</span>
          </button>

          <button
            id="nav-procedures"
            type="button"
            className={`nav-item ${section === 'procedures' ? 'active' : ''}`}
            onClick={() => navigateTo('procedures')}
          >
            <span className="nav-item-left">
              <Compass size={16} />
              {isDep ? 'SID & Route' : 'STAR & Descent'}
            </span>
            <span className="nav-item-pill">{isDep ? flight.sid.ident : flight.star.ident}</span>
          </button>

          <button
            id="nav-eop"
            type="button"
            className={`nav-item ${section === 'eop' ? 'active' : ''}`}
            onClick={() => navigateTo('eop')}
          >
            <span className="nav-item-left">
              <ShieldAlert size={16} />
              {isDep ? 'Engine Out (EOP)' : 'Missed Approach'}
            </span>
          </button>

          <button
            id="nav-weights"
            type="button"
            className={`nav-item ${section === 'weights' ? 'active' : ''}`}
            onClick={() => navigateTo('weights')}
          >
            <span className="nav-item-left">
              <Scale size={16} />
              Weights & Fuel
            </span>
            <span className="nav-item-pill">{flight.weights.paxCount}</span>
          </button>

          <div className="sidebar-section-label" style={{ marginTop: 8 }}>
            Audio
          </div>

          <button
            id="nav-spoken"
            type="button"
            className={`nav-item ${section === 'spoken' ? 'active' : ''}`}
            onClick={() => navigateTo('spoken')}
          >
            <span className="nav-item-left">
              <Volume2 size={16} />
              Spoken Briefing
            </span>
            <span className="nav-item-pill">TTS</span>
          </button>
        </nav>

        {/* Sidebar Footer */}
        <div className="sidebar-footer">
          <button
            id="open-settings-btn"
            type="button"
            className="btn"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => {
              setSettingsOpen(true);
              setSidebarOpen(false);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Settings size={15} />
              Settings & Updates
            </span>
            {updaterState?.status === 'downloaded' && (
              <span className="pill pill-ok">NEW</span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="efb-main">
        <header className="efb-topbar">
          <div className="topbar-title-area">
            <button
              type="button"
              className="btn btn-icon mobile-menu-btn"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label="Toggle Sidebar"
            >
              {sidebarOpen ? <X size={17} /> : <Menu size={17} />}
            </button>
            <div>
              <h1 className="page-title">{pageMeta[section].title}</h1>
              <div className="page-subtitle">{pageMeta[section].subtitle}</div>
            </div>
          </div>

          <div className="topbar-actions">
            {section !== 'spoken' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setSection('spoken');
                  handlePlayAll(phase, 0);
                }}
              >
                <Volume2 size={14} />
                Speak {isDep ? 'Departure' : 'Arrival'}
              </button>
            )}
          </div>
        </header>

        <main className="efb-stage">
          {/* Live Auto-Update Banner (only shown when downloading or ready) */}
          {updaterState &&
            (updaterState.status === 'available' ||
              updaterState.status === 'downloading' ||
              updaterState.status === 'downloaded') && (
              <div
                className={`callout ${
                  updaterState.status === 'downloaded' ? 'callout-ok' : 'callout-info'
                }`}
                style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {updaterState.status === 'downloaded' ? (
                    <Download size={16} />
                  ) : (
                    <RefreshCw size={16} className="spin" />
                  )}
                  <span>
                    <strong>
                      {updaterState.status === 'downloaded'
                        ? `BriefingX v${updaterState.availableVersion} ready!`
                        : `Updating to v${updaterState.availableVersion}...`}
                    </strong>{' '}
                    {updaterState.message}
                  </span>
                </div>
                {updaterState.status === 'downloaded' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => triggerQuitAndInstallUpdate()}
                  >
                    <Download size={13} />
                    Restart & Install
                  </button>
                )}
              </div>
            )}

          {section === 'overview' && (
            <OverviewView
              phase={phase}
              flight={flight}
              depRunway={depRunway}
              arrRunway={arrRunway}
              depMetar={depMetar}
              arrMetar={arrMetar}
              depAtis={depAtis}
              arrAtis={arrAtis}
              eop={depEop}
              missed={arrMissed}
              onNavigate={navigateTo}
              onPlayBriefing={(p) => {
                setSection('spoken');
                handlePlayAll(p, 0);
              }}
              onOpenImport={() => setImportOpen(true)}
            />
          )}

          {section === 'weather' && (
            <WeatherAtisView
              phase={phase}
              icao={isDep ? flight.origin.icao : flight.destination.icao}
              airportName={isDep ? flight.origin.name : flight.destination.name}
              elevationFt={isDep ? flight.origin.elevationFt : flight.destination.elevationFt}
              activeRunway={activeRunway}
              onActiveRunwayChange={isDep ? setDepRunway : setArrRunway}
              metar={currentMetar}
              atis={isDep ? depAtis : arrAtis}
              weatherFeed={isDep ? originFeed : destFeed}
              tafRaw={
                isDep
                  ? originFeed?.taf || flight.origin.tafRaw
                  : destFeed?.taf || flight.destination.tafRaw
              }
              isLoading={isLoadingWx}
              onRefresh={() => refreshWeatherFeeds(flight)}
              manualMetar={isDep ? manualDepMetar : manualArrMetar}
              manualAtis={isDep ? manualDepAtis : manualArrAtis}
              onManualOverride={(m, a) => {
                if (isDep) {
                  setManualDepMetar(m);
                  setManualDepAtis(a);
                } else {
                  setManualArrMetar(m);
                  setManualArrAtis(a);
                }
              }}
              settings={settings}
              onSelectSource={(src) => updateSettings({ weatherSource: src })}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          {section === 'procedures' && (
            <ProceduresView
              phase={phase}
              flight={flight}
              activeRunway={activeRunway}
              arrAtis={arrAtis}
              missed={arrMissed}
            />
          )}

          {section === 'eop' && (
            <EngineOutView
              phase={phase}
              flight={flight}
              eop={depEop}
              missed={arrMissed}
              eoAccelAgl={eoAccelAgl}
              onEoAccelAglChange={setEoAccelAgl}
              customEosidNotes={customEosidNotes}
              onCustomEosidNotesChange={setCustomEosidNotes}
            />
          )}

          {section === 'weights' && <WeightsFuelView flight={flight} />}

          {section === 'spoken' && (
            <SpokenBriefingView
              phase={phase}
              onPhaseChange={setPhase}
              chapters={isDep ? depChapters : arrChapters}
              settings={settings}
              onUpdateSettings={updateSettings}
              browserVoices={browserVoices}
              ttsStatus={ttsStatus}
              ttsError={ttsError}
              activeChapterIndex={activeChapterIdx}
              activePhasePlaying={activePhasePlaying}
              lastAudioDownload={lastAudioDownload}
              onPlayAll={handlePlayAll}
              onPlaySingleChapter={handlePlaySingleChapter}
              onTogglePause={() => ttsController.togglePause(ttsCallbacks)}
              onStop={handleStopTts}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Persistent Floating Audio Bar */}
      {ttsStatus !== 'idle' && activePhasePlaying && (
        <aside className="audio-bar" aria-label="Briefing Audio Player">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="pill pill-accent">
              <Volume2 size={12} />
              {activePhasePlaying === 'departure' ? 'DEP BRIEFING' : 'ARR BRIEFING'}
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>
              {activeChapterObj?.title || 'Synthesizing...'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => ttsController.togglePause(ttsCallbacks)}
              disabled={ttsStatus === 'loading'}
            >
              {ttsStatus === 'paused' ? <Play size={13} /> : <Pause size={13} />}
              {ttsStatus === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={handleStopTts}>
              <Square size={13} />
              Stop
            </button>
          </div>
        </aside>
      )}

      {/* Modals */}
      <FlightImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        simbriefInput={simbriefInput}
        onSimbriefInputChange={setSimbriefInput}
        isImporting={isImportingOfp}
        importError={importError}
        onImportSubmit={handleSimbriefImport}
        activeFlightId={flight.id}
        onSelectDemo={handleLoadDemo}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        simBridge={simBridge}
        updaterState={updaterState}
        onCheckUpdates={() => {
          triggerCheckForUpdates().then((st) => {
            if (st) setUpdaterState(st);
          });
        }}
        onInstallUpdate={() => {
          triggerQuitAndInstallUpdate();
        }}
      />
    </div>
  );
}

export default App;
