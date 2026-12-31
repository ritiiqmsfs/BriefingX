import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ClipboardCheck,
  CloudRain,
  Compass,
  Download,
  DownloadCloud,
  Gauge,
  Map,
  Moon,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import type {
  AirportChartItem,
  AirportChartsResponse,
  AppSettings,
  ApproachMinimaConfig,
  ArrivalOpsPlan,
  AtisBroadcast,
  BriefingChecklistState,
  DepartureOpsPlan,
  FlightPlan,
  PendingChangelog,
  SecretsStatus,
  ThreatItem,
  UiScaleMode,
  UpdaterState,
  WeatherAtisResult,
  WeatherSourceId,
} from './types/aviation';
import {
  applyUiScale,
  consumePendingChangelog,
  fetchAirportCharts,
  fetchSimbriefRaw,
  fetchWeatherAndAtis,
  getSecretsStatus,
  getUpdaterState,
  isElectronEnv,
  saveSecureSecret,
  subscribeUiScaleChanges,
  subscribeUpdaterEvents,
  triggerCheckForUpdates,
  triggerQuitAndInstallUpdate,
  type SecretKeyName,
} from './engine/apiClient';
import { decodeAtis } from './engine/atisDecoder';
import { matchChartsToOfp } from './engine/chartMatcher';
import { buildArrivalMissedApproach, buildDepartureEop } from './engine/eopEngine';
import { decodeMetar } from './engine/metarDecoder';
import { parseSimbriefOfp } from './engine/simbriefParser';
import {
  buildAutoThreats,
  buildDefaultArrivalOps,
  buildDefaultDepartureOps,
  inferApproachFromAtis,
} from './engine/temEngine';
import { APP_VERSION } from './data/changelog';
import { AirlineLogo } from './components/AirlineLogo';
import { ChangelogModal } from './components/ChangelogModal';
import { ChartsViewerPane } from './components/ChartsViewerPane';
import { EngineOutView } from './components/EngineOutView';
import { FlightImportModal } from './components/FlightImportModal';
import { OpsTemView } from './components/OpsTemView';
import { OverviewView, type NavSection } from './components/OverviewView';
import { ProceduresView } from './components/ProceduresView';
import { SettingsModal } from './components/SettingsModal';
import { TutorialOverlay } from './components/TutorialOverlay';
import { WeatherAtisView } from './components/WeatherAtisView';
import { WeightsFuelView } from './components/WeightsFuelView';

const STORAGE_KEY = 'briefingx_settings_v4';
const LAST_SEEN_VERSION_KEY = 'briefingx_last_seen_version';
const TUTORIAL_SEEN_KEY = 'briefingx_tutorial_completed_v1';
const VALID_SOURCES: WeatherSourceId[] = ['realworld', 'vatsim', 'ivao', 'sayintentions'];
const VALID_SCALES: UiScaleMode[] = ['auto', '0.85', '0.95', '1', '1.1', '1.25', '1.4'];

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  simTarget: 'MSFS2024',
  simbriefUsername: '',
  weatherSource: 'realworld',
  sayIntentionsApiKey: '',
  atisRelayApiKey: '',
  uiScale: 'auto',
};

function persistNonSecretSettings(next: AppSettings) {
  try {
    const toStore = isElectronEnv()
      ? { ...next, sayIntentionsApiKey: '', atisRelayApiKey: '' }
      : next;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage error
  }
}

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
    const safeScale: UiScaleMode =
      parsed.uiScale && VALID_SCALES.includes(parsed.uiScale) ? parsed.uiScale : 'auto';
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      simTarget: parsed.simTarget === 'XPLANE12' ? 'XPLANE12' : 'MSFS2024',
      simbriefUsername: typeof parsed.simbriefUsername === 'string' ? parsed.simbriefUsername : '',
      weatherSource: safeSource,
      sayIntentionsApiKey:
        typeof parsed.sayIntentionsApiKey === 'string' ? parsed.sayIntentionsApiKey : '',
      atisRelayApiKey: typeof parsed.atisRelayApiKey === 'string' ? parsed.atisRelayApiKey : '',
      uiScale: safeScale,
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
    <img
      src="./icon.png"
      alt="BriefingX"
      width={32}
      height={32}
      style={{ display: 'block', borderRadius: 6 }}
    />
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

  // Operational overrides & structured Departure / Arrival briefing state
  const [depRunway, setDepRunway] = useState('');
  const [arrRunway, setArrRunway] = useState('');
  const [eoAccelAgl, setEoAccelAgl] = useState(1500);
  const [customEosidNotes, setCustomEosidNotes] = useState('');
  const [missedApproachAltFt, setMissedApproachAltFt] = useState(4000);
  const [missedApproachRouteNotes, setMissedApproachRouteNotes] = useState('');
  const [depOps, setDepOps] = useState<DepartureOpsPlan | null>(null);
  const [arrOps, setArrOps] = useState<ArrivalOpsPlan | null>(null);
  const [approachMinima, setApproachMinima] = useState<ApproachMinimaConfig | null>(null);
  const [customThreats, setCustomThreats] = useState<ThreatItem[]>([]);
  const [mitigatedThreats, setMitigatedThreats] = useState<Record<string, boolean>>({});
  const [briefingChecked, setBriefingChecked] = useState<BriefingChecklistState>({
    departure: {},
    arrival: {},
  });

  // Live weather & ATIS feeds
  const [originFeed, setOriginFeed] = useState<WeatherAtisResult | null>(null);
  const [destFeed, setDestFeed] = useState<WeatherAtisResult | null>(null);
  const [isLoadingWx, setIsLoadingWx] = useState(false);

  // Side-by-side Procedure Charts viewer (ChartFox + FAA + Local PDFs)
  const [chartsOpen, setChartsOpen] = useState(false);
  const [chartsCache, setChartsCache] = useState<Record<string, AirportChartsResponse>>({});
  const [localCharts, setLocalCharts] = useState<AirportChartItem[]>([]);
  const [isLoadingCharts, setIsLoadingCharts] = useState(false);

  // Encrypted credentials, auto-updater & post-update changelog
  const [secretsStatus, setSecretsStatus] = useState<SecretsStatus | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [changelogJustUpdated, setChangelogJustUpdated] = useState(false);
  const [pendingChangelog, setPendingChangelog] = useState<PendingChangelog | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [activeScaleFactor, setActiveScaleFactor] = useState(1);

  const startupFetchedRef = useRef(false);
  const weatherReqIdRef = useRef(0);

  const handleCloseTutorial = useCallback(() => {
    setTutorialOpen(false);
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
    } catch {
      // Ignore storage error
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persistNonSecretSettings(next);
      return next;
    });
    if (typeof patch.simbriefUsername === 'string') {
      setSimbriefInput(patch.simbriefUsername);
    }
  }, []);

  const handleSaveSecret = useCallback(
    async (keyName: SecretKeyName, value: string) => {
      if (isElectronEnv()) {
        const nextStatus = await saveSecureSecret(keyName, value);
        if (nextStatus) setSecretsStatus(nextStatus);
        updateSettings({ [keyName]: '' });
      } else {
        updateSettings({ [keyName]: value.trim() });
      }
      if (keyName === 'chartfoxToken') {
        setChartsCache({});
      }
    },
    [updateSettings]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Sync Display Scale mode with Electron native Chromium zoomFactor auto-scaler
  useEffect(() => {
    let active = true;
    applyUiScale(settings.uiScale).then((res) => {
      if (active && res && typeof res.factor === 'number') {
        setActiveScaleFactor(res.factor);
      }
    });
    const unsubScale = subscribeUiScaleChanges((payload) => {
      if (active && typeof payload?.factor === 'number') {
        setActiveScaleFactor(payload.factor);
      }
    });
    return () => {
      active = false;
      unsubScale();
    };
  }, [settings.uiScale]);

  useEffect(() => {
    getUpdaterState().then(setUpdaterState);
    const unsubUpdater = subscribeUpdaterEvents(setUpdaterState);

    // Migrate any legacy plaintext API keys from localStorage into OS-encrypted safeStorage (DPAPI)
    if (isElectronEnv()) {
      (async () => {
        try {
          const initial = loadSavedSettings();
          if (initial.sayIntentionsApiKey) {
            await saveSecureSecret('sayIntentionsApiKey', initial.sayIntentionsApiKey);
          }
          if (initial.atisRelayApiKey) {
            await saveSecureSecret('atisRelayApiKey', initial.atisRelayApiKey);
          }
          if (initial.sayIntentionsApiKey || initial.atisRelayApiKey) {
            const scrubbed = { ...initial, sayIntentionsApiKey: '', atisRelayApiKey: '' };
            persistNonSecretSettings(scrubbed);
            // Also wipe older legacy storage keys that may contain plaintext secrets
            localStorage.removeItem('briefingx_settings_v3');
            localStorage.removeItem('briefingx_settings_v2');
            localStorage.removeItem('briefingx_settings_v1');
            setSettings(scrubbed);
          }
          const st = await getSecretsStatus();
          if (st) setSecretsStatus(st);
        } catch {
          // Ignore migration failure
        }
      })();
    }

    // Check if the app just restarted after an update (show Changelog) or is on first launch (show Tutorial)
    consumePendingChangelog().then((pending) => {
      try {
        const lastSeen = localStorage.getItem(LAST_SEEN_VERSION_KEY);
        const tutorialDone = Boolean(localStorage.getItem(TUTORIAL_SEEN_KEY));
        const hadPriorInstall = Boolean(
          localStorage.getItem('briefingx_settings_v4') ||
            localStorage.getItem('briefingx_settings_v3') ||
            localStorage.getItem('briefingx_settings_v2') ||
            localStorage.getItem('briefingx_settings_v1')
        );

        let showedChangelog = false;
        if (pending) {
          setPendingChangelog(pending);
          setChangelogJustUpdated(true);
          setChangelogOpen(true);
          localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
          showedChangelog = true;
        } else if (lastSeen !== APP_VERSION && (lastSeen !== null || hadPriorInstall)) {
          setPendingChangelog({
            version: APP_VERSION,
            previousVersion: lastSeen || undefined,
          });
          setChangelogJustUpdated(true);
          setChangelogOpen(true);
          localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
          showedChangelog = true;
        } else if (!lastSeen) {
          localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
        }

        if (!showedChangelog && !tutorialDone) {
          setTutorialOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    });

    return () => {
      unsubUpdater();
    };
  }, []);

  const applyParsedFlight = useCallback((parsed: FlightPlan, closeModal: boolean) => {
    setFlight(parsed);
    setDepRunway(parsed.origin.plannedRunway);
    setArrRunway(parsed.destination.plannedRunway);
    setCustomEosidNotes('');
    setMissedApproachAltFt(
      Math.max(parsed.destination.elevationFt + 3000, Math.min(parsed.star.msaFt, 6000))
    );
    setMissedApproachRouteNotes('');
    setDepOps(null);
    setArrOps(null);
    setApproachMinima(null);
    setCustomThreats([]);
    setMitigatedThreats({});
    setBriefingChecked({ departure: {}, arrival: {} });
    if (closeModal) {
      setImportOpen(false);
      setSection('overview');
    }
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
        applyParsedFlight(parsed, closeModal);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to import SimBrief OFP.');
      } finally {
        setIsImportingOfp(false);
      }
    },
    [updateSettings, applyParsedFlight]
  );

  // Automatically fetch latest SimBrief OFP on app launch when a Username / Pilot ID is stored
  useEffect(() => {
    if (startupFetchedRef.current) return;
    startupFetchedRef.current = true;
    const saved = settings.simbriefUsername.trim();
    if (!saved) return;

    let cancelled = false;
    (async () => {
      try {
        const raw = await fetchSimbriefRaw(
          /^\d+$/.test(saved) ? { userid: saved } : { username: saved }
        );
        if (cancelled) return;
        const parsed = parseSimbriefOfp(raw, saved);
        applyParsedFlight(parsed, false);
      } catch (err) {
        if (!cancelled) {
          setImportError(err instanceof Error ? err.message : 'Failed to import SimBrief OFP.');
        }
      } finally {
        if (!cancelled) {
          setIsImportingOfp(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [settings.simbriefUsername, applyParsedFlight]);

  const loadWeatherFeedsForFlight = useCallback(
    async (targetFlight: FlightPlan, src: WeatherSourceId) => {
      const reqId = ++weatherReqIdRef.current;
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
      // Drop stale responses if a newer weather request was started meanwhile
      if (reqId !== weatherReqIdRef.current) return;
      setOriginFeed(orig);
      setDestFeed(dest);
    },
    [settings.sayIntentionsApiKey, settings.atisRelayApiKey]
  );

  const refreshWeatherFeeds = useCallback(
    async (targetFlight: FlightPlan, sourceOverride?: WeatherSourceId) => {
      const src = sourceOverride ?? settings.weatherSource;
      setIsLoadingWx(true);
      try {
        await loadWeatherFeedsForFlight(targetFlight, src);
      } finally {
        setIsLoadingWx(false);
      }
    },
    [settings.weatherSource, loadWeatherFeedsForFlight]
  );

  useEffect(() => {
    if (!flight) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setIsLoadingWx(true);
      try {
        await loadWeatherFeedsForFlight(flight, settings.weatherSource);
      } finally {
        if (!cancelled) {
          setIsLoadingWx(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [flight, settings.weatherSource, loadWeatherFeedsForFlight]);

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
    () => (flight ? buildArrivalMissedApproach(flight, arrRunway, arrAtis, missedApproachAltFt) : null),
    [flight, arrRunway, arrAtis, missedApproachAltFt]
  );

  const effectiveApproachMinima: ApproachMinimaConfig = useMemo(() => {
    if (approachMinima) return approachMinima;
    return inferApproachFromAtis(arrAtis, arrMetar, flight?.destination.elevationFt ?? 0);
  }, [approachMinima, arrAtis, arrMetar, flight?.destination.elevationFt]);

  const effectiveDepOps: DepartureOpsPlan | null = useMemo(() => {
    if (!flight) return null;
    return depOps ?? buildDefaultDepartureOps(flight, depMetar);
  }, [flight, depOps, depMetar]);

  const effectiveArrOps: ArrivalOpsPlan | null = useMemo(() => {
    if (!flight) return null;
    return arrOps ?? buildDefaultArrivalOps(flight, arrMetar, effectiveApproachMinima);
  }, [flight, arrOps, arrMetar, effectiveApproachMinima]);

  const activeThreats: ThreatItem[] = useMemo(() => {
    if (!flight || !depEop || !arrMissed) return [];
    const auto = buildAutoThreats({
      phase,
      flight,
      metar: phase === 'departure' ? depMetar : arrMetar,
      atis: phase === 'departure' ? depAtis : arrAtis,
      eop: depEop,
      missed: arrMissed,
      activeRunway: phase === 'departure' ? depRunway : arrRunway,
    });
    const phaseCustom = customThreats.filter((t) => t.phase === phase);
    return [...auto, ...phaseCustom];
  }, [flight, depEop, arrMissed, phase, depMetar, arrMetar, depAtis, arrAtis, depRunway, arrRunway, customThreats]);

  const handleToggleBriefingStep = useCallback(
    (stepKey: string) => {
      setBriefingChecked((prev) => ({
        ...prev,
        [phase]: {
          ...prev[phase],
          [stepKey]: !prev[phase][stepKey],
        },
      }));
    },
    [phase]
  );

  const handleToggleMitigated = useCallback((id: string) => {
    setMitigatedThreats((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleAddCustomThreat = useCallback(
    (item: Omit<ThreatItem, 'id' | 'phase' | 'isCustom'>) => {
      const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setCustomThreats((prev) => [...prev, { ...item, id, phase, isCustom: true }]);
    },
    [phase]
  );

  const handleRemoveCustomThreat = useCallback((id: string) => {
    setCustomThreats((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigateTo = (target: NavSection) => {
    if (!flight) return;
    setSection(target);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const isDep = phase === 'departure';
  const currentMetar = isDep ? depMetar : arrMetar;
  const activeRunway = isDep ? depRunway : arrRunway;
  const activeIcao = flight ? (isDep ? flight.origin.icao : flight.destination.icao) : '';
  const activeChartsResponse = activeIcao ? chartsCache[activeIcao] ?? null : null;

  const loadChartsForIcao = useCallback(
    async (icao: string, force = false) => {
      if (!icao) return;
      if (!force && chartsCache[icao]) return;
      setIsLoadingCharts(true);
      try {
        const res = await fetchAirportCharts({
          icao,
          chartfoxToken: settings.chartfoxToken,
        });
        setChartsCache((prev) => ({ ...prev, [icao]: res }));
      } catch (err) {
        setChartsCache((prev) => ({
          ...prev,
          [icao]: {
            icao,
            provider: 'chartfox',
            providerLabel: 'ChartFox',
            status: 'error',
            note: err instanceof Error ? err.message : 'Unable to fetch airport charts.',
            charts: [],
            chartfoxWebUrl: `https://chartfox.org/${icao}`,
            fetchedAt: new Date().toISOString(),
          },
        }));
      } finally {
        setIsLoadingCharts(false);
      }
    },
    [chartsCache, settings.chartfoxToken]
  );

  // Load charts automatically when the Charts split viewer is open for the active airport
  useEffect(() => {
    if (!chartsOpen || !activeIcao) return;
    if (chartsCache[activeIcao]) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await loadChartsForIcao(activeIcao, false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chartsOpen, activeIcao, chartsCache, loadChartsForIcao]);

  const activeOfpChartMatchCount = useMemo(() => {
    if (!flight || !activeIcao) return 0;
    const combined = [
      ...localCharts.filter((c) => c.icao === activeIcao),
      ...(activeChartsResponse?.charts || []),
    ];
    if (combined.length === 0) return 0;
    return matchChartsToOfp(combined, {
      phase,
      flight,
      activeRunway,
      approachType: effectiveApproachMinima.approachType,
    }).filter((c) => c.ofpMatch).length;
  }, [flight, activeIcao, localCharts, activeChartsResponse, phase, activeRunway, effectiveApproachMinima.approachType]);

  const handleAddLocalChart = useCallback((chart: AirportChartItem) => {
    setLocalCharts((prev) => [chart, ...prev]);
  }, []);

  const phaseChecked = briefingChecked[phase];
  const phaseStepKeys = isDep
    ? ['dep-wx', 'dep-sid', 'dep-load', 'dep-eop', 'dep-ops']
    : ['arr-wx', 'arr-star', 'arr-load', 'arr-ga', 'arr-ops'];
  const completedStepCount = phaseStepKeys.filter((k) => phaseChecked[k]).length;

  return (
    <div className="bx-shell">
      {/* 2-Row Aerospace EFB Top Header: Row 1 Context + Centered Airline Logo · Row 2 Sequential Briefing Tabs */}
      <div className="bx-header-shell">
        <header className="bx-topbar">
          <div className="topbar-left">
            <button
              id="brand-home-btn"
              type="button"
              className="topbar-brand-btn"
              onClick={() => (flight ? navigateTo('overview') : undefined)}
              title="BriefingX"
              aria-label="BriefingX Home"
            >
              <BriefingXEmblem />
            </button>

            <button
              id="open-import-btn"
              type="button"
              className="flight-trigger"
              onClick={() => {
                setSettingsOpen(false);
                setChangelogOpen(false);
                setTutorialOpen(false);
                setImportOpen(true);
              }}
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

          <div className="topbar-center">
            {flight && (
              <AirlineLogo
                key={`${flight.airlineIcao}-${flight.callsign}-${settings.theme}`}
                airlineIcao={flight.airlineIcao}
                callsign={flight.callsign}
                theme={settings.theme}
              />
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
            <button
              id="theme-toggle-btn"
              type="button"
              className="topbar-icon-btn"
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              title={settings.theme === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle Bright or Dark Mode"
            >
              {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              id="open-settings-btn"
              type="button"
              className="topbar-icon-btn"
              onClick={() => {
                setImportOpen(false);
                setChangelogOpen(false);
                setTutorialOpen(false);
                setSettingsOpen(true);
              }}
              title="Settings & Auto-Updates"
              aria-label="Open Settings"
            >
              <Settings size={16} />
              {updaterState?.status === 'downloaded' && <span className="topbar-update-dot" />}
            </button>
          </div>
        </header>

        {/* Row 2: Horizontal Sequential Briefing Navigation (1:1 Cockpit Speaking Order) */}
        <nav className="bx-subnav" aria-label="Briefing Sections">
          <div className="bx-subnav-inner">
            <button
              id="nav-overview"
              type="button"
              className={`subnav-tab is-master ${section === 'overview' ? 'active' : ''}`}
              onClick={() => navigateTo('overview')}
              disabled={!flight}
              title="Master PF / PM Briefing Flow & Detailed Briefing"
            >
              <Gauge size={15} />
              <span>Brief</span>
              {flight && (
                <span
                  className={`subnav-progress-pill ${completedStepCount === 5 ? 'is-done' : ''}`}
                >
                  {completedStepCount}/5
                </span>
              )}
            </button>

            <span className="subnav-divider" aria-hidden="true" />

            <button
              id="nav-weather"
              type="button"
              className={`subnav-tab ${section === 'weather' ? 'active' : ''} ${
                phaseChecked[isDep ? 'dep-wx' : 'arr-wx'] ? 'is-briefed' : ''
              }`}
              onClick={() => navigateTo('weather')}
              disabled={!flight}
              title="01 — Weather, ATIS, NOTAMs & Runway Performance"
            >
              <span className="subnav-step-num">01</span>
              <CloudRain size={15} />
              <span>WX &amp; RWY</span>
              {phaseChecked[isDep ? 'dep-wx' : 'arr-wx'] && <span className="subnav-done-dot" />}
            </button>

            <button
              id="nav-procedures"
              type="button"
              className={`subnav-tab ${section === 'procedures' ? 'active' : ''} ${
                phaseChecked[isDep ? 'dep-sid' : 'arr-star'] ? 'is-briefed' : ''
              }`}
              onClick={() => navigateTo('procedures')}
              disabled={!flight}
              title={
                isDep
                  ? '02 — SID, Safe Altitudes, Map & Enroute'
                  : '02 — STAR, Approach Minima & Map'
              }
            >
              <span className="subnav-step-num">02</span>
              <Compass size={15} />
              <span>{isDep ? 'SID & Route' : 'STAR & Appr.'}</span>
              {phaseChecked[isDep ? 'dep-sid' : 'arr-star'] && <span className="subnav-done-dot" />}
            </button>

            <button
              id="nav-weights"
              type="button"
              className={`subnav-tab ${section === 'weights' ? 'active' : ''} ${
                phaseChecked[isDep ? 'dep-load' : 'arr-load'] ? 'is-briefed' : ''
              }`}
              onClick={() => navigateTo('weights')}
              disabled={!flight}
              title={
                isDep
                  ? '03 — Final Loadsheet, Balance & Extra Fuel / Time'
                  : '03 — Landing Weight vs MLW, Diversion & Extra Fuel / Time'
              }
            >
              <span className="subnav-step-num">03</span>
              <Scale size={15} />
              <span>{isDep ? 'Load & Fuel' : 'Landing & Fuel'}</span>
              {phaseChecked[isDep ? 'dep-load' : 'arr-load'] && (
                <span className="subnav-done-dot" />
              )}
            </button>

            <button
              id="nav-eop"
              type="button"
              className={`subnav-tab ${section === 'eop' ? 'active' : ''} ${
                phaseChecked[isDep ? 'dep-eop' : 'arr-ga'] ? 'is-briefed' : ''
              }`}
              onClick={() => navigateTo('eop')}
              disabled={!flight}
              title={
                isDep
                  ? '04 — Take Off Emergency Briefing (RTO, EOSID & Return)'
                  : '04 — Go-Around, Missed Approach & Diversion'
              }
            >
              <span className="subnav-step-num">04</span>
              <ShieldAlert size={15} />
              <span>{isDep ? 'Emergency' : 'Go-Around'}</span>
              {phaseChecked[isDep ? 'dep-eop' : 'arr-ga'] && <span className="subnav-done-dot" />}
            </button>

            <button
              id="nav-ops"
              type="button"
              className={`subnav-tab ${section === 'ops' ? 'active' : ''} ${
                phaseChecked[isDep ? 'dep-ops' : 'arr-ops'] ? 'is-briefed' : ''
              }`}
              onClick={() => navigateTo('ops')}
              disabled={!flight}
              title={
                isDep
                  ? '05 — Taxi, Automation, Special/Non-Standard Ops, TEM & Misc'
                  : '05 — Landing Config, Taxi-In, Special/Non-Standard Ops, TEM & Misc'
              }
            >
              <span className="subnav-step-num">05</span>
              <ClipboardCheck size={15} />
              <span>Ops &amp; TEM</span>
              {phaseChecked[isDep ? 'dep-ops' : 'arr-ops'] && <span className="subnav-done-dot" />}
            </button>

            <span className="subnav-divider" aria-hidden="true" />

            <button
              id="nav-charts-toggle"
              type="button"
              className={`subnav-tab is-charts ${chartsOpen ? 'active' : ''}`}
              onClick={() => setChartsOpen((v) => !v)}
              disabled={!flight}
              title={`Toggle Side-by-Side Procedure Charts (${activeIcao || 'OFP'})`}
            >
              <Map size={15} />
              <span>Charts</span>
              {flight && activeOfpChartMatchCount > 0 && (
                <span className="subnav-progress-pill is-done">{activeOfpChartMatchCount}</span>
              )}
            </button>
          </div>
        </nav>
      </div>

      {/* Full-Width or Side-by-Side Split Workspace */}
      <div className="bx-workspace">
        <div className={`bx-split-layout ${flight && chartsOpen ? 'has-charts' : ''}`}>
          {/* Main Content Canvas */}
          <main className="bx-content">
          {/* Auto-Update Strip (downloading progress) */}
          {updaterState &&
            (updaterState.status === 'available' || updaterState.status === 'downloading') && (
              <div className="notice" style={{ alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
                  <RefreshCw size={16} color="var(--accent)" className="spin" />
                  <div style={{ flex: 1 }}>
                    <div>
                      <strong>Auto-Updating to v{updaterState.availableVersion}</strong> —{' '}
                      {updaterState.message}
                    </div>
                    {updaterState.status === 'downloading' && (
                      <div className="bar-track" style={{ marginTop: 6, maxWidth: 360 }}>
                        <div
                          className="bar-fill"
                          style={{
                            width: `${updaterState.progressPercent}%`,
                            background: 'var(--accent)',
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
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
              {section === 'overview' && depEop && arrMissed && effectiveDepOps && effectiveArrOps && (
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
                  depOps={effectiveDepOps}
                  arrOps={effectiveArrOps}
                  approachMinima={effectiveApproachMinima}
                  missedApproachAltFt={missedApproachAltFt}
                  missedApproachRouteNotes={missedApproachRouteNotes}
                  threats={activeThreats}
                  mitigatedIds={mitigatedThreats}
                  checkedSteps={briefingChecked[phase]}
                  onToggleStep={handleToggleBriefingStep}
                  onNavigate={navigateTo}
                />
              )}

              {section === 'weather' && (
                <WeatherAtisView
                  key={`${flight.id}-${phase}`}
                  phase={phase}
                  flight={flight}
                  icao={isDep ? flight.origin.icao : flight.destination.icao}
                  airportName={isDep ? flight.origin.name : flight.destination.name}
                  elevationFt={isDep ? flight.origin.elevationFt : flight.destination.elevationFt}
                  activeRunway={activeRunway}
                  onActiveRunwayChange={isDep ? setDepRunway : setArrRunway}
                  metar={currentMetar}
                  destMetarPreview={arrMetar}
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

              {section === 'procedures' && (
                <ProceduresView
                  key={`${flight.id}-${phase}`}
                  phase={phase}
                  theme={settings.theme}
                  flight={flight}
                  activeRunway={activeRunway}
                  arrAtis={arrAtis}
                  approachMinima={effectiveApproachMinima}
                  onApproachMinimaChange={setApproachMinima}
                />
              )}

              {section === 'ops' && effectiveDepOps && effectiveArrOps && (
                <OpsTemView
                  phase={phase}
                  flight={flight}
                  activeRunway={activeRunway}
                  depOps={effectiveDepOps}
                  onDepOpsChange={setDepOps}
                  arrOps={effectiveArrOps}
                  onArrOpsChange={setArrOps}
                  threats={activeThreats}
                  mitigatedIds={mitigatedThreats}
                  onToggleMitigated={handleToggleMitigated}
                  onAddCustomThreat={handleAddCustomThreat}
                  onRemoveCustomThreat={handleRemoveCustomThreat}
                />
              )}

              {section === 'eop' && depEop && arrMissed && (
                <EngineOutView
                  phase={phase}
                  flight={flight}
                  eop={depEop}
                  missed={arrMissed}
                  approachMinima={effectiveApproachMinima}
                  eoAccelAgl={eoAccelAgl}
                  onEoAccelAglChange={setEoAccelAgl}
                  customEosidNotes={customEosidNotes}
                  onCustomEosidNotesChange={setCustomEosidNotes}
                  missedApproachAltFt={missedApproachAltFt}
                  onMissedApproachAltChange={setMissedApproachAltFt}
                  missedApproachRouteNotes={missedApproachRouteNotes}
                  onMissedApproachRouteNotesChange={setMissedApproachRouteNotes}
                />
              )}

              {section === 'weights' && (
                <WeightsFuelView key={flight.id} phase={phase} flight={flight} />
              )}
            </>
          )}
          </main>

          {flight && chartsOpen && (
            <ChartsViewerPane
              key={`${activeIcao}-${phase}`}
              phase={phase}
              flight={flight}
              activeRunway={activeRunway}
              approachMinima={effectiveApproachMinima}
              theme={settings.theme}
              chartsResponse={activeChartsResponse}
              isLoadingCharts={isLoadingCharts}
              localCharts={localCharts}
              chartfoxTokenFallback={settings.chartfoxToken}
              suspendNativeView={importOpen || settingsOpen || changelogOpen || tutorialOpen}
              onRefreshCharts={() => loadChartsForIcao(activeIcao, true)}
              onAddLocalChart={handleAddLocalChart}
              onOpenSettings={() => setSettingsOpen(true)}
              onClose={() => setChartsOpen(false)}
            />
          )}
        </div>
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
        activeScaleFactor={activeScaleFactor}
        onUpdateSettings={updateSettings}
        secretsStatus={secretsStatus}
        onSaveSecret={handleSaveSecret}
        onSecretsStatusUpdated={(next) => {
          setSecretsStatus(next);
          setChartsCache({});
        }}
        updaterState={updaterState}
        onCheckUpdates={() => {
          triggerCheckForUpdates();
        }}
        onInstallUpdate={() => {
          triggerQuitAndInstallUpdate();
        }}
        onOpenChangelog={() => {
          setChangelogJustUpdated(false);
          setChangelogOpen(true);
        }}
        onStartTutorial={() => {
          setTutorialOpen(true);
        }}
      />

      <ChangelogModal
        open={changelogOpen}
        onClose={() => setChangelogOpen(false)}
        justUpdated={changelogJustUpdated}
        pendingInfo={pendingChangelog}
      />

      {tutorialOpen && (
        <TutorialOverlay
          open={true}
          hasFlight={Boolean(flight)}
          onNavigate={navigateTo}
          onClose={handleCloseTutorial}
        />
      )}

      {/* Visible 5-Second Restart Countdown Dialog before Silent Auto-Update Install */}
      {updaterState?.status === 'downloaded' && (
        <div
          className="modal-scrim"
          role="alertdialog"
          aria-modal="true"
          aria-label="BriefingX Update Restart Countdown"
        >
          <div className="modal-window" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Download size={17} color="var(--ok)" />
                <h2 className="panel-bar-title" style={{ fontSize: 15 }}>
                  Update Ready — v{updaterState.availableVersion}
                </h2>
              </div>
              <span className="tag tag-ok">
                {updaterState.restartCountdownSec !== null &&
                updaterState.restartCountdownSec !== undefined &&
                updaterState.restartCountdownSec > 0
                  ? `RESTARTING IN ${updaterState.restartCountdownSec}S`
                  : 'INSTALLING...'}
              </span>
            </div>

            <div className="modal-body" style={{ gap: 16 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text)', lineHeight: 1.55 }}>
                BriefingX <strong>v{updaterState.availableVersion}</strong> has been downloaded and
                will install silently and restart automatically{' '}
                {updaterState.restartCountdownSec !== null &&
                updaterState.restartCountdownSec !== undefined &&
                updaterState.restartCountdownSec > 0 ? (
                  <>
                    in <strong>{updaterState.restartCountdownSec} seconds</strong>.
                  </>
                ) : (
                  <>now.</>
                )}
              </div>

              <div className="bar-track" style={{ height: 8 }}>
                <div
                  className="bar-fill"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        0,
                        ((5 - (updaterState.restartCountdownSec ?? 0)) / 5) * 100
                      )
                    )}%`,
                    background: 'var(--ok)',
                    transition: 'width 0.9s linear',
                  }}
                />
              </div>

              <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                The full Changelog will open automatically as soon as BriefingX relaunches.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => triggerQuitAndInstallUpdate()}
                >
                  <Download size={14} />
                  Restart Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
