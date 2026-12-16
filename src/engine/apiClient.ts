import type {
  AtisBroadcast,
  SimBridgeStatus,
  UpdaterState,
  WeatherAtisResult,
  WeatherSourceId,
} from '../types/aviation';

interface ElectronBridge {
  isElectron: boolean;
  platform: string;
  fetchSimbrief: (params: { username?: string; userid?: string }) => Promise<Record<string, unknown>>;
  fetchWeatherAtis: (params: {
    icao: string;
    source: WeatherSourceId;
    sayIntentionsKey?: string;
    atisRelayKey?: string;
    beyondAtcLogPath?: string;
  }) => Promise<WeatherAtisResult>;
  synthesizeOpenAITts: (params: {
    text: string;
    apiKey: string;
    model?: string;
    voice?: string;
    speed?: number;
  }) => Promise<{ mimeType: string; base64: string }>;
  synthesizeElevenLabsTts: (params: {
    text: string;
    apiKey: string;
    voiceId?: string;
    modelId?: string;
  }) => Promise<{ mimeType: string; base64: string }>;
  getSimBridgeStatus: () => Promise<SimBridgeStatus>;
  probeXPlane: () => Promise<{ detected: boolean; details: string }>;
  getUpdaterState: () => Promise<UpdaterState>;
  checkForUpdates: () => Promise<UpdaterState>;
  quitAndInstallUpdate: () => Promise<boolean>;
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
  return proto === 'file:' || proto === 'blob:' || proto === 'data:' || (!host && proto !== 'http:' && proto !== 'https:') || (host !== 'localhost' && host !== '127.0.0.1');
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

// Direct browser fallbacks when running as a standalone self-contained HTML artifact (no Node/Electron proxy)
async function directFetchSimbrief(params: { username?: string; userid?: string }): Promise<Record<string, unknown>> {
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
  if (!res.ok) throw new Error(`SimBrief returned HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  const fetchObj = data.fetch as { status?: string } | undefined;
  if (fetchObj?.status && fetchObj.status.toLowerCase().includes('error')) {
    throw new Error(fetchObj.status);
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
          .filter((e: { callsign?: string }) => typeof e.callsign === 'string' && e.callsign.toUpperCase().startsWith(prefix))
          .map((m: { callsign: string; atis_code?: string; frequency?: string; text_atis?: string[] }) => {
            const cs = m.callsign.toUpperCase();
            const type = cs.includes('_D_') || cs.includes('DEP') ? 'departure' : cs.includes('_A_') || cs.includes('ARR') ? 'arrival' : 'combined';
            return {
              type,
              code: m.atis_code || '',
              callsign: m.callsign,
              frequency: m.frequency || '',
              text: Array.isArray(m.text_atis) ? m.text_atis.join(' ') : '',
              source: 'VATSIM Live ATIS',
            };
          })
      : [];
    return {
      icao,
      source: 'vatsim',
      sourceLabel: 'VATSIM Network',
      status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
      note: broadcasts.length > 0
        ? `Found ${broadcasts.length} active VATSIM ATIS station(s) for ${icao}.`
        : metar
        ? `No active VATSIM ATIS online at ${icao}. Live VATSIM METAR loaded.`
        : 'Using SimBrief OFP weather (run Desktop Electron app for unrestricted backend proxy).',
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
          .filter((a: { callsign?: string; atis?: { lines?: string[] } }) => typeof a.callsign === 'string' && a.callsign.toUpperCase().startsWith(prefix) && a.atis?.lines?.length)
          .map((m: { callsign: string; frequency?: number; atis: { revision?: string; lines: string[] } }) => ({
            type: 'combined',
            code: m.atis.revision || '',
            callsign: m.callsign,
            frequency: m.frequency ? String(m.frequency) : '',
            text: m.atis.lines.join(' '),
            source: 'IVAO Live ATC ATIS',
          }))
      : [];
    return {
      icao,
      source: 'ivao',
      sourceLabel: 'IVAO Network',
      status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
      note: broadcasts.length > 0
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
          `https://portal.sayintentions.ai/api/mep/getWX?key=${encodeURIComponent(params.sayIntentionsKey.trim())}&icao=${encodeURIComponent(icao)}`
        );
        if (res.ok) {
          const si = await res.json();
          const broadcasts: AtisBroadcast[] = si?.atis
            ? [{ type: 'combined', code: '', callsign: `${icao} SAYINTENTIONS`, frequency: 'SI WX API', text: si.atis, source: 'SayIntentions.AI' }]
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
      note: 'Add your SayIntentions.AI Pilot API key in Settings (or run the Desktop Electron app to bypass browser CORS).',
      metar,
      taf: '',
      atisBroadcasts: [],
      fetchedAt,
    };
  }

  // Real World & BeyondATC direct preview fallback (VATSIM METAR + FAA D-ATIS)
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
    source: params.source,
    sourceLabel: params.source === 'beyondatc' ? 'BeyondATC' : 'Real World (D-ATIS / METAR)',
    status: broadcasts.length > 0 ? 'live' : metar ? 'metar_only' : 'fallback',
    note:
      params.source === 'beyondatc'
        ? 'Preview Mode: BeyondATC local Player.log scanning runs in the Electron Desktop app. Use Paste ATIS/METAR to decode BeyondATC ATIS immediately.'
        : broadcasts.length > 0
        ? `Live FAA D-ATIS and METAR loaded for ${icao}.`
        : metar
        ? `Live METAR loaded for ${icao}. No public D-ATIS feed for this airport — switch to VATSIM/IVAO or paste custom ATIS.`
        : 'Preview Mode: Using embedded SimBrief OFP weather (full NOAA/D-ATIS proxy runs inside the Electron Desktop app).',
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
  beyondAtcLogPath?: string;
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

export async function requestOpenAITts(params: {
  text: string;
  apiKey: string;
  model?: string;
  voice?: string;
  speed?: number;
}): Promise<{ mimeType: string; base64: string }> {
  if (window.briefingX) {
    return window.briefingX.synthesizeOpenAITts(params);
  }
  if (!isStandaloneArtifact()) {
    return postApi<{ mimeType: string; base64: string }>('/api/tts/openai', params);
  }
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model || 'gpt-4o-mini-tts',
      voice: params.voice || 'onyx',
      input: params.text,
      speed: params.speed || 1.0,
      response_format: 'mp3',
    }),
  });
  if (!res.ok) throw new Error(`OpenAI TTS HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
  return { mimeType: 'audio/mpeg', base64: btoa(binary) };
}

export async function requestElevenLabsTts(params: {
  text: string;
  apiKey: string;
  voiceId?: string;
  modelId?: string;
}): Promise<{ mimeType: string; base64: string }> {
  if (window.briefingX) {
    return window.briefingX.synthesizeElevenLabsTts(params);
  }
  if (!isStandaloneArtifact()) {
    return postApi<{ mimeType: string; base64: string }>('/api/tts/elevenlabs', params);
  }
  const voiceId = params.voiceId || 'JBFqnCBsd6RMkjVDRZzb';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: 'POST',
    headers: {
      'xi-api-key': params.apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: params.text,
      model_id: params.modelId || 'eleven_turbo_v2_5',
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
  return { mimeType: 'audio/mpeg', base64: btoa(binary) };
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

export function subscribeUpdaterEvents(callback: (state: UpdaterState) => void): () => void {
  if (!window.briefingX?.onUpdaterEvent) return () => {};
  return window.briefingX.onUpdaterEvent(callback);
}

