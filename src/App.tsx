import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  CloudRain,
  Compass,
  Download,
  Gauge,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  Square,
  Sun,
  Volume2,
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

const STORAGE_KEY = 'briefingx_settings_v3';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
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
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('briefingx_settings_v2') ||
      localStorage.getItem('briefingx_settings_v1');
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

function BriefingXEmblem() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M4 21L16 5L28 21H22.2L16 12.6L9.8 21H4Z" fill="currentColor" />
      <path d="M11.5 25L16 19L20.5 25H11.5Z" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const [phase, setPhase] = useState<'departure' | 'arrival'>('departure');
  const [section, setSection] = useState<NavSection>('overview');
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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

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
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const isDep = phase === 'departure';
  const currentMetar = isDep ? depMetar : arrMetar;
  const activeRunway = isDep ? depRunway : arrRunway;

  const playingChapters = activePhasePlaying === 'arrival' ? arrChapters : depChapters;
  const activeChapterObj = activeChapterIdx !== null ? playingChapters[activeChapterIdx] : null;

  return (
    <div className="bx-shell">
      {/* Far-Left Aerospace Icon Rail (FBW Installer-inspired precision rail) */}
      <aside className="bx-rail" aria-label="Workspace Rail">
        <div className="rail-logo" title="BriefingX">
          <BriefingXEmblem />
        </div>

        <nav className="rail-nav">
          <button
            id="nav-overview"
            type="button"
            className={`rail-btn ${section === 'overview' ? 'active' : ''}`}
            onClick={() => navigateTo('overview')}
            title="Flight Overview"
          >
            <Gauge size={19} />
            <span className="rail-btn-label">Deck</span>
          </button>

          <button
            id="nav-weather"
            type="button"
            className={`rail-btn ${section === 'weather' ? 'active' : ''}`}
            onClick={() => navigateTo('weather')}
            title="Weather & ATIS"
          >
            <CloudRain size={19} />
            <span className="rail-btn-label">WX</span>
          </button>

          <button
            id="nav-procedures"
            type="button"
            className={`rail-btn ${section === 'procedures' ? 'active' : ''}`}
            onClick={() => navigateTo('procedures')}
            title="SID / STAR & Route"
          >
            <Compass size={19} />
            <span className="rail-btn-label">{isDep ? 'SID' : 'STAR'}</span>
          </button>

          <button
            id="nav-eop"
            type="button"
            className={`rail-btn ${section === 'eop' ? 'active' : ''}`}
            onClick={() => navigateTo('eop')}
            title="Engine Out & Abnormal"
          >
            <ShieldAlert size={19} />
            <span className="rail-btn-label">EOP</span>
          </button>

          <button
            id="nav-weights"
            type="button"
            className={`rail-btn ${section === 'weights' ? 'active' : ''}`}
            onClick={() => navigateTo('weights')}
            title="Weights, PAX & Fuel"
          >
            <Scale size={19} />
            <span className="rail-btn-label">Load</span>
          </button>

          <button
            id="nav-spoken"
            type="button"
            className={`rail-btn ${section === 'spoken' ? 'active' : ''}`}
            onClick={() => navigateTo('spoken')}
            title="Spoken Briefing (TTS)"
          >
            <Volume2 size={19} />
            <span className="rail-btn-label">Voice</span>
          </button>
        </nav>

        <div className="rail-bottom">
          <button
            id="theme-toggle-btn"
            type="button"
            className="rail-btn"
            style={{ height: 44 }}
            onClick={() =>
              updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
            }
            title={settings.theme === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle Bright or Dark Mode"
          >
            {settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            id="open-settings-btn"
            type="button"
            className="rail-btn"
            style={{ height: 44 }}
            onClick={() => setSettingsOpen(true)}
            title="Settings & Auto-Updates"
            aria-label="Open Settings"
          >
            <Settings size={18} />
            {updaterState?.status === 'downloaded' && <span className="rail-update-dot" />}
          </button>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="bx-workspace">
        {/* Crisp Single-Row Top Bar */}
        <header className="bx-topbar">
          <div className="topbar-left">
            <button
              id="open-import-btn"
              type="button"
              className="flight-trigger"
              onClick={() => setImportOpen(true)}
              title="Import SimBrief OFP or switch demo flight"
            >
              <span className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                {flight.callsign}
              </span>
              <span className="mono" style={{ fontWeight: 700 }}>
                {flight.origin.icao} / {flight.destination.icao}
              </span>
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                {flight.aircraftIcao}
              </span>
              <ChevronDown size={14} color="var(--text-3)" />
            </button>

            <div className="topbar-phase-tabs" role="tablist" aria-label="Flight Phase">
              <button
                id="phase-departure-btn"
                type="button"
                className={`phase-tab ${phase === 'departure' ? 'active' : ''}`}
                onClick={() => setPhase('departure')}
              >
                Departure
              </button>
              <button
                id="phase-arrival-btn"
                type="button"
                className={`phase-tab ${phase === 'arrival' ? 'active' : ''}`}
                onClick={() => setPhase('arrival')}
              >
                Arrival
              </button>
            </div>
          </div>

          <div className="topbar-right">
            <span className="topbar-meta-chip">
              {settings.simTarget} · {settings.weatherSource.toUpperCase()}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-accent"
              onClick={() => {
                setSection('spoken');
                handlePlayAll(phase, 0);
              }}
            >
              <Volume2 size={14} />
              Speak {isDep ? 'Dep' : 'Arr'}
            </button>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="bx-content">
          {/* Auto-Update Strip (silent automatic download & install) */}
          {updaterState &&
            (updaterState.status === 'available' ||
              updaterState.status === 'downloading' ||
              updaterState.status === 'downloaded') && (
              <div
                className={`notice ${
                  updaterState.status === 'downloaded' ? 'notice-ok' : ''
                }`}
                style={{ alignItems: 'center' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {updaterState.status === 'downloaded' ? (
                    <Download size={16} color="var(--ok)" />
                  ) : (
                    <RefreshCw size={16} color="var(--accent)" className="spin" />
                  )}
                  <span>
                    <strong>
                      {updaterState.status === 'downloaded'
                        ? `Installing BriefingX v${updaterState.availableVersion}...`
                        : `Auto-Updating to v${updaterState.availableVersion}`}
                    </strong>{' '}
                    — {updaterState.message}
                  </span>
                </div>
                {updaterState.status === 'downloaded' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    onClick={() => triggerQuitAndInstallUpdate()}
                  >
                    Restart Now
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
              flight={flight}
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

      {/* Bottom Audio Transport Bar */}
      {ttsStatus !== 'idle' && activePhasePlaying && (
        <aside className="audio-transport" aria-label="Briefing Audio Transport">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="tag tag-accent">
              {activePhasePlaying === 'departure' ? 'DEP AUDIO' : 'ARR AUDIO'}
            </span>
            <strong className="display" style={{ fontSize: 13.5 }}>
              {activeChapterObj?.title || 'Synthesizing audio...'}
            </strong>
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
