import type {
  AirportChartsResponse,
  AtisBroadcast,
  ChartCategory,
  ChartDocumentPayload,
  EmbeddedChartViewBounds,
  EmbeddedChartViewState,
  PendingChangelog,
  SecretsStatus,
  SimBridgeStatus,
  UiScaleMode,
  UpdaterState,
  WeatherAtisResult,
  WeatherSourceId,
} from '../types/aviation';

export type SecretKeyName =
  | 'sayIntentionsApiKey'
  | 'atisRelayApiKey'
  | 'chartfoxToken'
  | 'chartfoxClientId';

export interface ChartViewActionPayload {
  action: 'back' | 'forward' | 'reload' | 'navigate' | 'applyOfpFilter';
  url?: string;
  category?: ChartCategory | 'ALL';
  query?: string;
  highlightTerms?: string[];
  clear?: boolean;
}

export interface ChartViewFilterResult {
  applied: boolean;
  matchCount: number;
  tabClicked?: string;
  searchApplied?: boolean;
}

interface ElectronBridge {
  isElectron: boolean;
  platform: string;
  fetchSimbrief: (params: { username?: string; userid?: string }) => Promise<Record<string, unknown>>;
  fetchWeatherAtis: (params: {
    icao: string;
    source: WeatherSourceId;
    sayIntentionsKey?: string;
    atisRelayKey?: string;
  }) => Promise<WeatherAtisResult>;
  fetchAirportCharts?: (params: {
    icao: string;
    chartfoxToken?: string;
  }) => Promise<AirportChartsResponse>;
  fetchChartDocument?: (params: {
    url: string;
    chartfoxToken?: string;
  }) => Promise<ChartDocumentPayload>;
  openChartfoxWindow?: (icao: string) => Promise<{ opened: boolean; url: string }>;
  chartViewSync?: (payload: {
    visible: boolean;
    bounds?: EmbeddedChartViewBounds | null;
    url?: string;
    icao?: string;
    forceNavigate?: boolean;
  }) => Promise<{ visible: boolean; url: string }>;
  chartViewAction?: (payload: ChartViewActionPayload) => Promise<ChartViewFilterResult | { ok: boolean }>;
  onChartViewState?: (callback: (state: EmbeddedChartViewState) => void) => () => void;
  startChartfoxOAuth?: (clientId?: string) => Promise<SecretsStatus>;
  getSecretsStatus: () => Promise<SecretsStatus>;
  setSecret: (keyName: SecretKeyName, value: string) => Promise<SecretsStatus>;
  getSimBridgeStatus: () => Promise<SimBridgeStatus>;
  probeXPlane: () => Promise<{ detected: boolean; details: string }>;
  getUpdaterState: () => Promise<UpdaterState>;
  checkForUpdates: () => Promise<UpdaterState>;
  quitAndInstallUpdate: () => Promise<boolean>;
  consumePendingChangelog: () => Promise<PendingChangelog | null>;
  copyToClipboard?: (text: string) => Promise<boolean>;
  setUiScale?: (mode: UiScaleMode) => Promise<{ mode: UiScaleMode; factor: number }>;
  onUiScaleChanged?: (callback: (payload: { mode: UiScaleMode; factor: number }) => void) => () => void;
  onUpdaterEvent: (callback: (state: UpdaterState) => void) => () => void;
}

declare global {
  interface Window {
    briefingX?: ElectronBridge;
  }
}

export function isElectronEnv(): boolean {
  return Boolean(window.briefingX?.isElectron);
}

function isStandaloneArtifact(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return (
    proto === 'file:' ||
    proto === 'blob:' ||
    proto === 'data:' ||
    (!host && proto !== 'http:' && proto !== 'https:') ||
    (host !== 'localhost' && host !== '127.0.0.1')
  );
}

async function postApi<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function directFetchSimbrief(params: {
  username?: string;
  userid?: string;
}): Promise<Record<string, unknown>> {
  const cleanUser = (params.username || '').trim();
  const cleanId = (params.userid || '').trim();
  if (!cleanUser && !cleanId) {
    throw new Error('Please enter a SimBrief Username or Pilot ID.');
  }
  const query =
    cleanId && /^\d+$/.test(cleanId)
      ? `userid=${encodeURIComponent(cleanId)}&json=1`
      : `username=${encodeURIComponent(cleanUser || cleanId)}&json=1`;

  const res = await fetch(`https://www.simbrief.com/api/xml.fetcher.php?${query}`);
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const fetchObj = data?.fetch as { status?: string } | undefined;
  if (fetchObj?.status && fetchObj.status.toLowerCase().includes('error')) {
    throw new Error(fetchObj.status);
  }
  if (!res.ok || !data) {
    throw new Error(`SimBrief returned HTTP ${res.status}. Verify your Username or Pilot ID.`);
  }
  return data;
}

async function directFetchWeatherAtis(params: {
  icao: string;
  source: WeatherSourceId;
  sayIntentionsKey?: string;
}): Promise<WeatherAtisResult> {
  const icao = params.icao.trim().toUpperCase();
  const fetchedAt = new Date().toISOString();

  const tryVatsimMetar = async () => {
    try {
      const r = await fetch(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(icao)}`);
      if (!r.ok) return '';
      return (await r.text()).trim();
    } catch {
      return '';
    }
  };

  if (params.source === 'vatsim') {
    const [metar, atisList] = await Promise.all([
      tryVatsimMetar(),
      fetch('https://data.vatsim.net/v3/afv-atis-data.json')
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ]);
    const prefix = `${icao}_`;
    const broadcasts: AtisBroadcast[] = Array.isArray(atisList)
      ? atisList
          .filter(
            (e: { callsign?: string }) =>
              typeof e.callsign === 'string' && e.callsign.toUpperCase().startsWith(prefix)
          )
          .map(
            (m: {
              callsign: string;
              atis_code?: string;
              frequency?: string;
              text_atis?: string[];
            }) => {
              const cs = m.callsign.toUpperCase();
              const type =
                cs.includes('_D_') || cs.includes('DEP')
                  ? 'departure'
                  : cs.includes('_A_') || cs.includes('ARR')
                  ? 'arrival'
                  : 'combined';
              return {
                type,
                code: m.atis_code || '',
                callsign: m.callsign,
                frequency: m.frequency || '',
                text: Array.isArray(m.text_atis) ? m.text_atis.join(' ') : '',
                source: 'VATSIM Live ATIS',
              };
            }
          )
      : [];
    return {
      icao,
      source: 'vatsim',
      sourceLabel: 'VATSIM Network',
      status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
      note:
        broadcasts.length > 0
          ? `Found ${broadcasts.length} active VATSIM ATIS station(s) for ${icao}.`
          : metar
          ? `No active VATSIM ATIS online at ${icao}. Live VATSIM METAR loaded.`
          : 'Using SimBrief OFP weather.',
      metar,
      taf: '',
      atisBroadcasts: broadcasts,
      fetchedAt,
    };
  }

  if (params.source === 'ivao') {
    const [metar, whazzup] = await Promise.all([
      tryVatsimMetar(),
      fetch('https://api.ivao.aero/v2/tracker/whazzup')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    const atcs = whazzup?.clients?.atcs || [];
    const prefix = `${icao}_`;
    const broadcasts: AtisBroadcast[] = Array.isArray(atcs)
      ? atcs
          .filter(
            (a: { callsign?: string; atis?: { lines?: string[] } }) =>
              typeof a.callsign === 'string' &&
              a.callsign.toUpperCase().startsWith(prefix) &&
              a.atis?.lines?.length
          )
          .map(
            (m: {
              callsign: string;
              frequency?: number;
              atis: { revision?: string; lines: string[] };
            }) => ({
              type: 'combined',
              code: m.atis.revision || '',
              callsign: m.callsign,
              frequency: m.frequency ? String(m.frequency) : '',
              text: m.atis.lines.join(' '),
              source: 'IVAO Live ATC ATIS',
            })
          )
      : [];
    return {
      icao,
      source: 'ivao',
      sourceLabel: 'IVAO Network',
      status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
      note:
        broadcasts.length > 0
          ? `Found ${broadcasts.length} active IVAO ATC ATIS broadcast(s) at ${icao}.`
          : 'No active IVAO ATIS at this station. Loaded live METAR fallback.',
      metar,
      taf: '',
      atisBroadcasts: broadcasts,
      fetchedAt,
    };
  }

  if (params.source === 'sayintentions') {
    if (params.sayIntentionsKey?.trim()) {
      try {
        const res = await fetch(
          `https://portal.sayintentions.ai/api/mep/getWX?key=${encodeURIComponent(
            params.sayIntentionsKey.trim()
          )}&icao=${encodeURIComponent(icao)}`
        );
        if (res.ok) {
          const si = await res.json();
          const broadcasts: AtisBroadcast[] = si?.atis
            ? [
                {
                  type: 'combined',
                  code: '',
                  callsign: `${icao} SAYINTENTIONS`,
                  frequency: 'SI WX API',
                  text: si.atis,
                  source: 'SayIntentions.AI',
                },
              ]
            : [];
          return {
            icao,
            source: 'sayintentions',
            sourceLabel: 'SayIntentions.AI',
            status: broadcasts.length > 0 ? 'live' : 'metar_only',
            note: 'Live SayIntentions.AI weather loaded.',
            metar: si?.metar || '',
            taf: si?.taf || '',
            atisBroadcasts: broadcasts,
            fetchedAt,
          };
        }
      } catch {
        // Fall through
      }
    }
    const metar = await tryVatsimMetar();
    return {
      icao,
      source: 'sayintentions',
      sourceLabel: 'SayIntentions.AI',
      status: 'needs_key',
      note: 'Add your SayIntentions.AI Pilot API key in Settings to fetch live SayIntentions WX & ATIS.',
      metar,
      taf: '',
      atisBroadcasts: [],
      fetchedAt,
    };
  }

  // Real World (VATSIM METAR + FAA D-ATIS fallback)
  const [metar, datisRaw] = await Promise.all([
    tryVatsimMetar(),
    fetch(`https://datis.clowd.io/api/${encodeURIComponent(icao)}`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);

  const broadcasts: AtisBroadcast[] = Array.isArray(datisRaw)
    ? datisRaw
        .filter((e: { datis?: string }) => Boolean(e?.datis))
        .map((e: { type?: string; code?: string; datis: string }) => ({
          type: e.type || 'combined',
          code: e.code || '',
          callsign: `${icao} ${(e.type || 'ATIS').toUpperCase()}`,
          frequency: 'D-ATIS',
          text: e.datis,
          source: 'Real World (FAA D-ATIS)',
        }))
    : [];

  return {
    icao,
    source: 'realworld',
    sourceLabel: 'Real World (NOAA / D-ATIS)',
    status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
    note:
      broadcasts.length > 0
        ? `Live FAA D-ATIS and METAR loaded for ${icao}.`
        : metar
        ? `Live METAR loaded for ${icao}. No public D-ATIS feed for this airport — switch to VATSIM, IVAO, or SayIntentions.AI.`
        : 'Using embedded SimBrief OFP weather.',
    metar,
    taf: '',
    atisBroadcasts: broadcasts,
    fetchedAt,
  };
}

export async function fetchSimbriefRaw(params: {
  username?: string;
  userid?: string;
}): Promise<Record<string, unknown>> {
  if (window.briefingX) {
    return window.briefingX.fetchSimbrief(params);
  }
  if (isStandaloneArtifact()) {
    return directFetchSimbrief(params);
  }
  try {
    return await postApi<Record<string, unknown>>('/api/simbrief', params);
  } catch {
    return directFetchSimbrief(params);
  }
}

export async function fetchWeatherAndAtis(params: {
  icao: string;
  source: WeatherSourceId;
  sayIntentionsKey?: string;
  atisRelayKey?: string;
}): Promise<WeatherAtisResult> {
  if (window.briefingX) {
    return window.briefingX.fetchWeatherAtis(params);
  }
  if (isStandaloneArtifact()) {
    return directFetchWeatherAtis(params);
  }
  try {
    return await postApi<WeatherAtisResult>('/api/weather-atis', params);
  } catch {
    return directFetchWeatherAtis(params);
  }
}

export async function fetchSimBridgeStatus(): Promise<SimBridgeStatus | null> {
  try {
    if (window.briefingX) {
      return await window.briefingX.getSimBridgeStatus();
    }
    if (isStandaloneArtifact()) return null;
    const res = await fetch('/api/sim-bridge');
    if (!res.ok) return null;
    return (await res.json()) as SimBridgeStatus;
  } catch {
    return null;
  }
}

export async function getUpdaterState(): Promise<UpdaterState | null> {
  if (!window.briefingX?.getUpdaterState) return null;
  return window.briefingX.getUpdaterState();
}

export async function triggerCheckForUpdates(): Promise<UpdaterState | null> {
  if (!window.briefingX?.checkForUpdates) return null;
  return window.briefingX.checkForUpdates();
}

export async function triggerQuitAndInstallUpdate(): Promise<boolean> {
  if (!window.briefingX?.quitAndInstallUpdate) return false;
  return window.briefingX.quitAndInstallUpdate();
}

export async function getSecretsStatus(): Promise<SecretsStatus | null> {
  if (!window.briefingX?.getSecretsStatus) return null;
  return window.briefingX.getSecretsStatus();
}

export async function fetchAirportCharts(params: {
  icao: string;
  chartfoxToken?: string;
}): Promise<AirportChartsResponse> {
  if (window.briefingX?.fetchAirportCharts) {
    return window.briefingX.fetchAirportCharts(params);
  }
  return postApi<AirportChartsResponse>('/api/charts/list', params);
}

export async function fetchChartDocument(params: {
  url: string;
  chartfoxToken?: string;
}): Promise<ChartDocumentPayload> {
  if (window.briefingX?.fetchChartDocument) {
    return window.briefingX.fetchChartDocument(params);
  }
  return postApi<ChartDocumentPayload>('/api/charts/document', params);
}

export async function openChartfoxWindow(icao: string): Promise<void> {
  const clean = (icao || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (window.briefingX?.openChartfoxWindow) {
    await window.briefingX.openChartfoxWindow(clean);
    return;
  }
  const url = /^[A-Z0-9]{4}$/.test(clean)
    ? `https://chartfox.org/${clean}`
    : 'https://chartfox.org/';
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function supportsEmbeddedChartView(): boolean {
  return Boolean(window.briefingX?.chartViewSync);
}

export async function syncEmbeddedChartView(payload: {
  visible: boolean;
  bounds?: EmbeddedChartViewBounds | null;
  url?: string;
  icao?: string;
  forceNavigate?: boolean;
}): Promise<{ visible: boolean; url: string } | null> {
  if (!window.briefingX?.chartViewSync) return null;
  try {
    return await window.briefingX.chartViewSync(payload);
  } catch {
    return null;
  }
}

export async function runEmbeddedChartViewAction(
  payload: ChartViewActionPayload
): Promise<ChartViewFilterResult | { ok: boolean } | null> {
  if (!window.briefingX?.chartViewAction) return null;
  try {
    return await window.briefingX.chartViewAction(payload);
  } catch {
    return null;
  }
}

export function subscribeEmbeddedChartViewState(
  callback: (state: EmbeddedChartViewState) => void
): () => void {
  if (!window.briefingX?.onChartViewState) return () => {};
  return window.briefingX.onChartViewState(callback);
}

export async function startChartfoxOAuth(clientId?: string): Promise<SecretsStatus | null> {
  if (!window.briefingX?.startChartfoxOAuth) {
    throw new Error('ChartFox OAuth2 sign-in requires the BriefingX Desktop App.');
  }
  return window.briefingX.startChartfoxOAuth(clientId);
}

export async function saveSecureSecret(
  keyName: SecretKeyName,
  value: string
): Promise<SecretsStatus | null> {
  if (!window.briefingX?.setSecret) return null;
  return window.briefingX.setSecret(keyName, value);
}

export async function consumePendingChangelog(): Promise<PendingChangelog | null> {
  if (!window.briefingX?.consumePendingChangelog) return null;
  return window.briefingX.consumePendingChangelog();
}

export function subscribeUpdaterEvents(callback: (state: UpdaterState) => void): () => void {
  if (!window.briefingX?.onUpdaterEvent) return () => {};
  return window.briefingX.onUpdaterEvent(callback);
}

export async function applyUiScale(
  mode: UiScaleMode
): Promise<{ mode: UiScaleMode; factor: number } | null> {
  if (!window.briefingX?.setUiScale) return null;
  try {
    return await window.briefingX.setUiScale(mode);
  } catch {
    return null;
  }
}

export function subscribeUiScaleChanges(
  callback: (payload: { mode: UiScaleMode; factor: number }) => void
): () => void {
  if (!window.briefingX?.onUiScaleChanged) return () => {};
  return window.briefingX.onUiScaleChanged(callback);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (window.briefingX?.copyToClipboard) {
    try {
      const ok = await window.briefingX.copyToClipboard(text);
      if (ok) return true;
    } catch {
      // Fall through to web clipboard fallback
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(ta);
      return copied;
    } catch {
      return false;
    }
  }
  return false;
}
