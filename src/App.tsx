import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  CloudRain,
  Compass,
  Download,
  DownloadCloud,
  Gauge,
  Moon,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  Sun,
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
import { buildArrivalMissedApproach, buildDepartureEop } from './engine/eopEngine';
import { decodeMetar } from './engine/metarDecoder';
import { parseSimbriefOfp } from './engine/simbriefParser';
import { EngineOutView } from './components/EngineOutView';
import { FlightImportModal } from './components/FlightImportModal';
import { OverviewView, type NavSection } from './components/OverviewView';
import { ProceduresView } from './components/ProceduresView';
import { SettingsModal } from './components/SettingsModal';
import { WeatherAtisView } from './components/WeatherAtisView';
import { WeightsFuelView } from './components/WeightsFuelView';

const STORAGE_KEY = 'briefingx_settings_v4';
const VALID_SOURCES: WeatherSourceId[] = ['realworld', 'vatsim', 'ivao', 'sayintentions'];

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  simTarget: 'MSFS2024',
  simbriefUsername: '',
  weatherSource: 'realworld',
  sayIntentionsApiKey: '',
  atisRelayApiKey: '',
};

function loadSavedSettings(): AppSettings {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('briefingx_settings_v3') ||
      localStorage.getItem('briefingx_settings_v2') ||
      localStorage.getItem('briefingx_settings_v1');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const safeSource: WeatherSourceId =
      parsed.weatherSource && VALID_SOURCES.includes(parsed.weatherSource)
        ? parsed.weatherSource
        : 'realworld';
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      simTarget: parsed.simTarget === 'XPLANE12' ? 'XPLANE12' : 'MSFS2024',
      simbriefUsername: typeof parsed.simbriefUsername === 'string' ? parsed.simbriefUsername : '',
      weatherSource: safeSource,
      sayIntentionsApiKey:
        typeof parsed.sayIntentionsApiKey === 'string' ? parsed.sayIntentionsApiKey : '',
      atisRelayApiKey: typeof parsed.atisRelayApiKey === 'string' ? parsed.atisRelayApiKey : '',
    };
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

function sourceShortLabel(src: WeatherSourceId): string {
  switch (src) {
    case 'realworld':
      return 'REAL WORLD';
    case 'vatsim':
      return 'VATSIM';
    case 'ivao':
      return 'IVAO';
    case 'sayintentions':
      return 'SAYINTENTIONS';
  }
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

  // Active SimBrief flight state (no demo fallback — auto-fetched on startup when Pilot ID is saved)
  const [flight, setFlight] = useState<FlightPlan | null>(null);
  const [simbriefInput, setSimbriefInput] = useState(settings.simbriefUsername);
  const [isImportingOfp, setIsImportingOfp] = useState(Boolean(settings.simbriefUsername.trim()));
  const [importError, setImportError] = useState<string | null>(null);

  // Operational overrides
  const [depRunway, setDepRunway] = useState('');
  const [arrRunway, setArrRunway] = useState('');
  const [eoAccelAgl, setEoAccelAgl] = useState(1500);
  const [customEosidNotes, setCustomEosidNotes] = useState('');

  // Live weather & ATIS feeds
  const [originFeed, setOriginFeed] = useState<WeatherAtisResult | null>(null);
  const [destFeed, setDestFeed] = useState<WeatherAtisResult | null>(null);
  const [isLoadingWx, setIsLoadingWx] = useState(false);

  // Simulator bridge & auto-updater
  const [simBridge, setSimBridge] = useState<SimBridgeStatus | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);

  const startupFetchedRef = useRef(false);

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
    fetchSimBridgeStatus().then(setSimBridge);
    getUpdaterState().then(setUpdaterState);
    const unsubUpdater = subscribeUpdaterEvents(setUpdaterState);

    return () => {
      unsubUpdater();
    };
  }, []);

  const fetchAndLoadSimbrief = useCallback(
    async (identifier: string, closeModal = false) => {
      const cleaned = identifier.trim();
      if (!cleaned) {
        setImportError('Please enter your SimBrief Username or numeric Pilot ID.');
        return;
      }

      setIsImportingOfp(true);
      setImportError(null);
      setSimbriefInput(cleaned);
      updateSettings({ simbriefUsername: cleaned });

      try {
        const raw = await fetchSimbriefRaw(
          /^\d+$/.test(cleaned) ? { userid: cleaned } : { username: cleaned }
        );
        const parsed = parseSimbriefOfp(raw, cleaned);
        setFlight(parsed);
        setDepRunway(parsed.origin.plannedRunway);
        setArrRunway(parsed.destination.plannedRunway);
        setCustomEosidNotes('');
        if (closeModal) {
          setImportOpen(false);
          setSection('overview');
        }
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to import SimBrief OFP.');
      } finally {
        setIsImportingOfp(false);
      }
    },
    [updateSettings]
  );

  // Automatically fetch latest SimBrief OFP on app launch when a Username / Pilot ID is stored
  useEffect(() => {
    if (startupFetchedRef.current) return;
    startupFetchedRef.current = true;
    const saved = settings.simbriefUsername.trim();
    if (saved) {
      fetchAndLoadSimbrief(saved, false);
    }
  }, [settings.simbriefUsername, fetchAndLoadSimbrief]);

  const refreshWeatherFeeds = useCallback(
    async (targetFlight: FlightPlan, sourceOverride?: WeatherSourceId) => {
      const src = sourceOverride ?? settings.weatherSource;
      setIsLoadingWx(true);
      try {
        const [orig, dest] = await Promise.all([
          fetchWeatherAndAtis({
            icao: targetFlight.origin.icao,
            source: src,
            sayIntentionsKey: settings.sayIntentionsApiKey,
            atisRelayKey: settings.atisRelayApiKey,
          }).catch((err: Error) => ({
            icao: targetFlight.origin.icao,
            source: src,
            sourceLabel: sourceShortLabel(src),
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
          }).catch((err: Error) => ({
            icao: targetFlight.destination.icao,
            source: src,
            sourceLabel: sourceShortLabel(src),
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
    [settings.weatherSource, settings.sayIntentionsApiKey, settings.atisRelayApiKey]
  );

  useEffect(() => {
    if (!flight) return;
    refreshWeatherFeeds(flight);
  }, [flight?.id, settings.weatherSource]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSimbriefImport = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchAndLoadSimbrief(simbriefInput, true);
  };

  const handleRefreshOfp = async () => {
    const id = settings.simbriefUsername.trim() || simbriefInput.trim();
    if (!id) {
      setImportOpen(true);
      return;
    }
    await fetchAndLoadSimbrief(id, false);
  };

  const effectiveDepMetarRaw = originFeed?.metar || flight?.origin.metarRaw || '';
  const effectiveArrMetarRaw = destFeed?.metar || flight?.destination.metarRaw || '';

  const effectiveDepBroadcast: AtisBroadcast | null = useMemo(
    () => pickAtisBroadcast(originFeed?.atisBroadcasts || [], 'departure'),
    [originFeed?.atisBroadcasts]
  );

  const effectiveArrBroadcast: AtisBroadcast | null = useMemo(
    () => pickAtisBroadcast(destFeed?.atisBroadcasts || [], 'arrival'),
    [destFeed?.atisBroadcasts]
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
    () => (flight ? buildDepartureEop(flight, depRunway, customEosidNotes, eoAccelAgl) : null),
    [flight, depRunway, customEosidNotes, eoAccelAgl]
  );
  const arrMissed = useMemo(
    () => (flight ? buildArrivalMissedApproach(flight, arrRunway, arrAtis) : null),
    [flight, arrRunway, arrAtis]
  );

  const navigateTo = (target: NavSection) => {
    if (!flight) return;
    setSection(target);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const isDep = phase === 'departure';
  const currentMetar = isDep ? depMetar : arrMetar;
  const activeRunway = isDep ? depRunway : arrRunway;

  return (
    <div className="bx-shell">
      {/* Far-Left Aerospace Icon Rail */}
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
            disabled={!flight}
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
            disabled={!flight}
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
            disabled={!flight}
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
            disabled={!flight}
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
            disabled={!flight}
            title="Loadsheet — Weights, PAX & Fuel"
          >
            <Scale size={19} />
            <span className="rail-btn-label">Load</span>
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
        {/* Single-Row Architectural Top Bar */}
        <header className="bx-topbar">
          <div className="topbar-left">
            <button
              id="open-import-btn"
              type="button"
              className="flight-trigger"
              onClick={() => setImportOpen(true)}
              title="Change SimBrief Username / Pilot ID"
            >
              {flight ? (
                <>
                  <span style={{ fontWeight: 700, color: 'var(--accent)' }}>{flight.callsign}</span>
                  <span style={{ fontWeight: 600 }}>
                    {flight.origin.icao} / {flight.destination.icao}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                    {flight.aircraftIcao}
                  </span>
                </>
              ) : (
                <span style={{ fontWeight: 600, color: 'var(--text-2)' }}>SimBrief Dispatch</span>
              )}
              <ChevronDown size={14} color="var(--text-3)" />
            </button>

            {flight && (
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
            )}
          </div>

          <div className="topbar-right">
            <span className="topbar-meta-chip">
              {settings.simTarget} · {sourceShortLabel(settings.weatherSource)}
            </span>
            <button
              id="topbar-refresh-ofp-btn"
              type="button"
              className="btn btn-sm btn-accent"
              onClick={handleRefreshOfp}
              disabled={isImportingOfp}
            >
              <RefreshCw size={13} className={isImportingOfp ? 'spin' : ''} />
              {isImportingOfp ? 'Syncing...' : 'Refresh OFP'}
            </button>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="bx-content">
          {/* Auto-Update Strip */}
          {updaterState &&
            (updaterState.status === 'available' ||
              updaterState.status === 'downloading' ||
              updaterState.status === 'downloaded') && (
              <div
                className={`notice ${updaterState.status === 'downloaded' ? 'notice-ok' : ''}`}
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

          {!flight ? (
            /* SimBrief Startup Auto-Fetch / First-Time Connect View */
            <section
              className="panel"
              style={{ maxWidth: 560, margin: '48px auto 0', width: '100%' }}
            >
              <div className="panel-bar">
                <h1 className="panel-bar-title">SimBrief Dispatch Connection</h1>
                <span className="tag tag-accent">AUTO-FETCH ON START</span>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {isImportingOfp ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 12,
                      padding: '28px 12px',
                      textAlign: 'center',
                    }}
                  >
                    <RefreshCw size={24} color="var(--accent)" className="spin" />
                    <div style={{ fontSize: 15, fontWeight: 600 }}>
                      Fetching latest SimBrief OFP for{' '}
                      <span style={{ color: 'var(--accent)' }}>{simbriefInput}</span>...
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                      Loading route, SID/STAR constraints, weights, fuel, and live weather.
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSimbriefImport}
                    style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                  >
                    <div style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.55 }}>
                      Enter your SimBrief Username or numeric Pilot ID once. BriefingX saves it
                      locally and automatically fetches your latest OFP whenever the app starts.
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="startup-simbrief-input">
                        SimBrief Username or Pilot ID
                      </label>
                      <input
                        id="startup-simbrief-input"
                        className="input"
                        value={simbriefInput}
                        onChange={(e) => setSimbriefInput(e.target.value)}
                        placeholder="e.g. your_username or 123456"
                        autoFocus
                      />
                    </div>

                    {importError && <div className="notice notice-danger">{importError}</div>}

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        id="startup-simbrief-submit"
                        type="submit"
                        className="btn btn-accent"
                        disabled={isImportingOfp}
                      >
                        <DownloadCloud size={15} />
                        Fetch Latest SimBrief OFP
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          ) : (
            <>
              {section === 'overview' && depEop && arrMissed && (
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
                  isRefreshingOfp={isImportingOfp}
                  onNavigate={navigateTo}
                  onRefreshOfp={handleRefreshOfp}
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
                  settings={settings}
                  onSelectSource={(src) => updateSettings({ weatherSource: src })}
                  onOpenSettings={() => setSettingsOpen(true)}
                />
              )}

              {section === 'procedures' && arrMissed && (
                <ProceduresView
                  phase={phase}
                  flight={flight}
                  activeRunway={activeRunway}
                  arrAtis={arrAtis}
                  missed={arrMissed}
                />
              )}

              {section === 'eop' && depEop && arrMissed && (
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
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <FlightImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        simbriefInput={simbriefInput}
        onSimbriefInputChange={setSimbriefInput}
        isImporting={isImportingOfp}
        importError={importError}
        onImportSubmit={handleSimbriefImport}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          const trimmed = settings.simbriefUsername.trim();
          if (trimmed && trimmed !== (flight?.simbriefUser || '')) {
            fetchAndLoadSimbrief(trimmed, false);
          }
        }}
        settings={settings}
        onUpdateSettings={updateSettings}
        simBridge={simBridge}
        updaterState={updaterState}
        onCheckUpdates={() => {
          triggerCheckForUpdates();
        }}
        onInstallUpdate={() => {
          triggerQuitAndInstallUpdate();
        }}
      />
    </div>
  );
}

export default App;
