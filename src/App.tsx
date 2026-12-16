import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  DownloadCloud,
  Pause,
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Square,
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
  isElectronEnv,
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
import { ArrivalBriefingView } from './components/ArrivalBriefingView';
import { DepartureBriefingView } from './components/DepartureBriefingView';
import { SettingsModal } from './components/SettingsModal';
import { SourcesInspectorView } from './components/SourcesInspectorView';
import { SpokenBriefingView } from './components/SpokenBriefingView';

const STORAGE_KEY = 'briefingx_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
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
    const raw = localStorage.getItem(STORAGE_KEY);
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

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

type ActiveTab = 'departure' | 'arrival' | 'spoken' | 'sources';

export function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const [activeTab, setActiveTab] = useState<ActiveTab>('departure');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Active flight state
  const [flight, setFlight] = useState<FlightPlan>(DEMO_FLIGHTS.EDDF_EGLL);
  const [simbriefInput, setSimbriefInput] = useState(settings.simbriefUsername);
  const [isImportingOfp, setIsImportingOfp] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Editable operational parameters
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
  const [spokenPhaseTab, setSpokenPhaseTab] = useState<'departure' | 'arrival'>('departure');
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number | null>(null);
  const [activePhasePlaying, setActivePhasePlaying] = useState<'departure' | 'arrival' | null>(null);
  const [lastAudioDownload, setLastAudioDownload] = useState<{ url: string; filename: string } | null>(null);

  // Simulator bridge & auto-updater status
  const [simBridge, setSimBridge] = useState<SimBridgeStatus | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota error
      }
      return next;
    });
  }, []);

  // Load browser TTS voices, sim bridge & auto-updater events on mount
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

  // Refresh live weather & ATIS for origin & destination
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
          note: 'Manual mode active — use Paste ATIS/METAR to supply custom weather or switch to a live source.',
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
          note: 'Manual mode active — use Paste ATIS/METAR to supply custom weather or switch to a live source.',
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
            note: `Live feed unavailable (${err.message}). Using SimBrief OFP weather.`,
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
            note: `Live feed unavailable (${err.message}). Using SimBrief OFP weather.`,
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

  // Trigger weather refresh when flight or weather source changes
  useEffect(() => {
    refreshWeatherFeeds(flight);
  }, [flight.id, settings.weatherSource]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle SimBrief OFP Import
  const handleSimbriefImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = simbriefInput.trim();
    if (!cleaned) {
      setImportError('Enter your SimBrief Username or numeric Pilot ID to import your latest OFP.');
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
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to fetch SimBrief OFP.');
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

  // Effective METAR & ATIS strings (manual override > live feed > SimBrief OFP)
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

  // Decoded briefings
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

  // TTS Playback Helpers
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
      onAudioReady: (url: string, filename: string) =>
        setLastAudioDownload({ url, filename }),
    }),
    []
  );

  const handlePlayAll = (phase: 'departure' | 'arrival', startIndex = 0) => {
    const chapters = phase === 'departure' ? depChapters : arrChapters;
    setActivePhasePlaying(phase);
    setSpokenPhaseTab(phase);
    ttsController.playChapters(chapters, startIndex, settings, ttsCallbacks, false);
  };

  const handlePlaySingleChapter = (phase: 'departure' | 'arrival', index: number) => {
    const chapters = phase === 'departure' ? depChapters : arrChapters;
    setActivePhasePlaying(phase);
    setSpokenPhaseTab(phase);
    ttsController.playChapters(chapters, index, settings, ttsCallbacks, true);
  };

  const handleStopTts = () => {
    ttsController.stop();
    setTtsStatus('idle');
    setActiveChapterIdx(null);
    setActivePhasePlaying(null);
  };

  const currentlyPlayingChapters =
    activePhasePlaying === 'arrival' ? arrChapters : depChapters;
  const activeChapterObj =
    activeChapterIdx !== null ? currentlyPlayingChapters[activeChapterIdx] : null;

  return (
    <div className="app-shell">
      {/* Top Avionics Header */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-group">
            <div className="brand-mark">
              <Plane size={19} />
            </div>
            <div>
              <div className="brand-title">
                BriefingX
                <span className="badge badge-neutral" style={{ fontSize: 10 }}>
                  {isElectronEnv() ? 'DESKTOP EFB' : 'EFB SUITE'}
                </span>
              </div>
              <div className="brand-subtitle">
                MSFS 2024 & X-Plane 12 Flight Deck Briefings
              </div>
            </div>
          </div>

          {/* SimBrief Import Form */}
          <form className="simbrief-bar" onSubmit={handleSimbriefImport}>
            <input
              id="simbrief-user-input"
              className="input-field"
              style={{ width: 195 }}
              value={simbriefInput}
              onChange={(e) => setSimbriefInput(e.target.value)}
              placeholder="SimBrief Username / ID"
              aria-label="SimBrief Username or Pilot ID"
            />
            <button
              id="simbrief-import-btn"
              type="submit"
              className="btn btn-primary"
              disabled={isImportingOfp}
            >
              <DownloadCloud size={15} />
              {isImportingOfp ? 'Importing...' : 'Import OFP'}
            </button>
            <select
              id="demo-flight-select"
              className="select-field"
              aria-label="Load Demo Flight"
              value={
                flight.id === 'demo-eddf-egll'
                  ? 'EDDF_EGLL'
                  : flight.id === 'demo-kjfk-klax'
                  ? 'KJFK_KLAX'
                  : ''
              }
              onChange={(e) => {
                if (e.target.value === 'EDDF_EGLL' || e.target.value === 'KJFK_KLAX') {
                  handleLoadDemo(e.target.value);
                }
              }}
            >
              {!flight.isDemo && <option value="">Live SimBrief OFP</option>}
              <option value="EDDF_EGLL">Demo: DLH904 EDDF→EGLL (A20N)</option>
              <option value="KJFK_KLAX">Demo: AAL182 KJFK→KLAX (B738)</option>
            </select>
          </form>

          {/* Right Controls: Sim Target, Weather Source, Settings */}
          <div className="header-controls">
            <div className="sim-toggle" role="group" aria-label="Target Simulator">
              <button
                type="button"
                className={settings.simTarget === 'MSFS2024' ? 'active' : ''}
                onClick={() => updateSettings({ simTarget: 'MSFS2024' })}
              >
                MSFS 2024
              </button>
              <button
                type="button"
                className={settings.simTarget === 'XPLANE12' ? 'active' : ''}
                onClick={() => updateSettings({ simTarget: 'XPLANE12' })}
              >
                X-Plane 12
              </button>
            </div>

            <select
              id="global-weather-source"
              className="select-field"
              aria-label="Weather and ATIS Source"
              value={settings.weatherSource}
              onChange={(e) =>
                updateSettings({ weatherSource: e.target.value as WeatherSourceId })
              }
            >
              <option value="realworld">WX/ATIS: Real World (NOAA/D-ATIS)</option>
              <option value="vatsim">WX/ATIS: VATSIM Live</option>
              <option value="ivao">WX/ATIS: IVAO Live</option>
              <option value="beyondatc">WX/ATIS: BeyondATC</option>
              <option value="sayintentions">WX/ATIS: SayIntentions.AI</option>
              <option value="manual">WX/ATIS: Manual Override</option>
            </select>

            <button
              id="open-settings-btn"
              type="button"
              className="btn"
              onClick={() => setSettingsOpen(true)}
              title="Settings & API Keys"
            >
              <Settings size={15} />
              Settings
            </button>
          </div>
        </div>

        {updaterState &&
          (updaterState.status === 'available' ||
            updaterState.status === 'downloading' ||
            updaterState.status === 'downloaded') && (
            <div style={{ maxWidth: 1440, margin: '0 auto', padding: '0 24px 12px' }}>
              <div
                className={`alert-bar ${
                  updaterState.status === 'downloaded' ? 'alert-success' : 'alert-info'
                }`}
                style={{
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  {updaterState.status === 'downloaded' ? (
                    <Download size={15} />
                  ) : (
                    <RefreshCw size={15} className="spin" />
                  )}
                  <span>
                    <strong>
                      {updaterState.status === 'downloaded'
                        ? `BriefingX v${updaterState.availableVersion} ready!`
                        : `Updating BriefingX to v${updaterState.availableVersion}...`}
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
                    Restart & Install Now
                  </button>
                )}
              </div>
            </div>
          )}

        {importError && (
          <div style={{ maxWidth: 1440, margin: '0 auto', padding: '0 24px 12px' }}>
            <div className="alert-bar alert-warning">{importError}</div>
          </div>
        )}
      </header>

      {/* Flight Strip Summary Bar */}
      <div className="flight-strip">
        <div className="flight-strip-inner">
          <div className="flight-route-hero">
            <span className="callsign-pill">{flight.callsign}</span>
            <div className="route-pair">
              <span>{flight.origin.icao}</span>
              <span className="route-arrow">
                <ArrowRight size={17} />
              </span>
              <span>{flight.destination.icao}</span>
            </div>
            {flight.isDemo && <span className="badge badge-amber">DEMO OFP</span>}
          </div>

          <div className="flight-meta-grid">
            <div className="meta-datum">
              <span className="meta-label">Aircraft</span>
              <span className="meta-value">
                {flight.aircraftIcao} · {flight.registration}
              </span>
            </div>
            <div className="meta-datum">
              <span className="meta-label">Cruise / CI</span>
              <span className="meta-value">
                {flight.cruiseFl} · CI {flight.costIndex}
              </span>
            </div>
            <div className="meta-datum">
              <span className="meta-label">Distance / ETE</span>
              <span className="meta-value">
                {flight.routeDistanceNm} NM · {formatMinutes(flight.estTimeEnrouteMin)}
              </span>
            </div>
            <div className="meta-datum">
              <span className="meta-label">PAX / Block Fuel</span>
              <span className="meta-value">
                {flight.weights.paxCount} PAX · {flight.fuel.blockFuel.toLocaleString()}{' '}
                {flight.fuel.unit}
              </span>
            </div>
            <div className="meta-datum">
              <span className="meta-label">AIRAC</span>
              <span className="meta-value">{flight.airac}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Primary Workspace Navigation Tabs */}
      <nav className="nav-tabs-bar" aria-label="Briefing Workspace Navigation">
        <div className="nav-tabs-inner">
          <div className="nav-tabs">
            <button
              id="tab-departure"
              type="button"
              className={`nav-tab ${activeTab === 'departure' ? 'active' : ''}`}
              onClick={() => setActiveTab('departure')}
            >
              <PlaneTakeoff size={16} />
              Departure Briefing
            </button>
            <button
              id="tab-arrival"
              type="button"
              className={`nav-tab ${activeTab === 'arrival' ? 'active' : ''}`}
              onClick={() => setActiveTab('arrival')}
            >
              <PlaneLanding size={16} />
              Arrival Briefing
            </button>
            <button
              id="tab-spoken"
              type="button"
              className={`nav-tab ${activeTab === 'spoken' ? 'active' : ''}`}
              onClick={() => setActiveTab('spoken')}
            >
              <Volume2 size={16} />
              Spoken Briefing (TTS)
            </button>
            <button
              id="tab-sources"
              type="button"
              className={`nav-tab ${activeTab === 'sources' ? 'active' : ''}`}
              onClick={() => setActiveTab('sources')}
            >
              <Radio size={16} />
              Weather & ATIS Sources
            </button>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            Target: <strong style={{ color: 'var(--text-secondary)' }}>{settings.simTarget}</strong>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="main-content">
        {activeTab === 'departure' && (
          <DepartureBriefingView
            flight={flight}
            activeRunway={depRunway}
            onActiveRunwayChange={setDepRunway}
            depMetar={depMetar}
            depAtis={depAtis}
            weatherFeed={originFeed}
            tafRaw={originFeed?.taf || flight.origin.tafRaw}
            isLoadingWx={isLoadingWx}
            onRefreshWx={() => refreshWeatherFeeds(flight)}
            manualMetar={manualDepMetar}
            manualAtis={manualDepAtis}
            onManualOverride={(m, a) => {
              setManualDepMetar(m);
              setManualDepAtis(a);
            }}
            eop={depEop}
            eoAccelAgl={eoAccelAgl}
            onEoAccelAglChange={setEoAccelAgl}
            customEosidNotes={customEosidNotes}
            onCustomEosidNotesChange={setCustomEosidNotes}
            onPlayDepartureBriefing={() => {
              setActiveTab('spoken');
              handlePlayAll('departure', 0);
            }}
          />
        )}

        {activeTab === 'arrival' && (
          <ArrivalBriefingView
            flight={flight}
            activeRunway={arrRunway}
            onActiveRunwayChange={setArrRunway}
            arrMetar={arrMetar}
            arrAtis={arrAtis}
            weatherFeed={destFeed}
            tafRaw={destFeed?.taf || flight.destination.tafRaw}
            isLoadingWx={isLoadingWx}
            onRefreshWx={() => refreshWeatherFeeds(flight)}
            manualMetar={manualArrMetar}
            manualAtis={manualArrAtis}
            onManualOverride={(m, a) => {
              setManualArrMetar(m);
              setManualArrAtis(a);
            }}
            missed={arrMissed}
            onPlayArrivalBriefing={() => {
              setActiveTab('spoken');
              handlePlayAll('arrival', 0);
            }}
          />
        )}

        {activeTab === 'spoken' && (
          <SpokenBriefingView
            phase={spokenPhaseTab}
            onPhaseChange={setSpokenPhaseTab}
            chapters={spokenPhaseTab === 'departure' ? depChapters : arrChapters}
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

        {activeTab === 'sources' && (
          <SourcesInspectorView
            settings={settings}
            onSelectSource={(src) => updateSettings({ weatherSource: src })}
            originIcao={flight.origin.icao}
            destIcao={flight.destination.icao}
            originFeed={originFeed}
            destFeed={destFeed}
            isLoadingWx={isLoadingWx}
            onRefreshAll={() => refreshWeatherFeeds(flight)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {/* Persistent Audio Dock when TTS is active */}
      {ttsStatus !== 'idle' && activePhasePlaying && (
        <aside className="audio-dock" aria-label="Briefing Audio Player">
          <div className="audio-dock-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="badge badge-sky">
                <Volume2 size={12} />
                {activePhasePlaying === 'departure' ? 'DEP BRIEFING' : 'ARR BRIEFING'}
              </span>
              <div style={{ fontSize: 13 }}>
                <strong>{activeChapterObj?.title || 'Synthesizing audio...'}</strong>
                <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>
                  ({settings.ttsProvider.toUpperCase()} · {ttsStatus.toUpperCase()})
                </span>
              </div>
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
          </div>
        </aside>
      )}

      {/* Settings Modal */}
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
