// Shared Node.js backend service for BriefingX
// Used by both Electron main process IPC and Vite dev server middleware (no CORS issues)

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const USER_AGENT = 'BriefingX-EFB/1.0 (MSFS2024 & X-Plane Briefing Suite)';

// Lightweight in-memory caches for network feeds
const cache = {
  vatsimAtis: { fetchedAt: 0, data: null },
  ivaoWhazzup: { fetchedAt: 0, data: null },
};

async function fetchJson(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}: ${body.slice(0, 180)}`);
    }
    if (res.status === 204) return null;
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSimbrief({ username, userid }) {
  const cleanUser = (username || '').trim();
  const cleanId = (userid || '').trim();
  if (!cleanUser && !cleanId) {
    throw new Error('Please enter a SimBrief Username or Pilot ID.');
  }

  const query = cleanId && /^\d+$/.test(cleanId)
    ? `userid=${encodeURIComponent(cleanId)}&json=1`
    : `username=${encodeURIComponent(cleanUser || cleanId)}&json=1`;

  const url = `https://www.simbrief.com/api/xml.fetcher.php?${query}`;
  const data = await fetchJson(url, {}, 15000);
  if (!data || data.fetch?.status?.toLowerCase().includes('error')) {
    throw new Error(data?.fetch?.status || 'SimBrief returned an empty or invalid OFP.');
  }
  return data;
}

async function fetchNoaaMetarTaf(icao) {
  try {
    const url = `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(icao)}&format=json&taf=true`;
    const list = await fetchJson(url, {}, 10000);
    if (Array.isArray(list) && list.length > 0) {
      const item = list[0];
      return {
        metar: item.rawOb || '',
        taf: item.rawTaf || '',
        stationName: item.name || '',
        elevationFt: typeof item.elev === 'number' ? Math.round(item.elev * 3.28084) : null,
      };
    }
  } catch {
    // Fallback below
  }

  try {
    const raw = (await fetchText(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(icao)}`, {}, 8000)).trim();
    if (raw) {
      return { metar: raw, taf: '', stationName: '', elevationFt: null };
    }
  } catch {
    // Ignore
  }

  return { metar: '', taf: '', stationName: '', elevationFt: null };
}

async function fetchRealWorldDatis(icao, atisRelayKey) {
  const broadcasts = [];
  let providerUsed = 'FAA SWIM D-ATIS';

  // 1. Free FAA D-ATIS (US major airports)
  try {
    const data = await fetchJson(`https://datis.clowd.io/api/${encodeURIComponent(icao)}`, {}, 8000);
    if (Array.isArray(data) && data.length > 0 && !data.error) {
      for (const entry of data) {
        if (entry && entry.datis) {
          broadcasts.push({
            type: entry.type || 'combined',
            code: entry.code || '',
            callsign: `${icao} ${String(entry.type || 'ATIS').toUpperCase()}`,
            frequency: 'D-ATIS',
            text: entry.datis,
            source: 'Real World (FAA D-ATIS)',
          });
        }
      }
    }
  } catch {
    // Not a US FAA D-ATIS airport or endpoint unavailable
  }

  // 2. Optional ATIS Relay key for extended global D-ATIS
  if (broadcasts.length === 0 && atisRelayKey) {
    try {
      const data = await fetchJson(
        `https://atisrelay.com/api/atis?icao=${encodeURIComponent(icao)}`,
        { headers: { 'X-Api-Key': atisRelayKey } },
        8000
      );
      if (data) {
        providerUsed = 'ATIS Relay';
        for (const kind of ['combined', 'departure', 'arrival']) {
          if (data[kind]?.text || typeof data[kind] === 'string') {
            broadcasts.push({
              type: kind,
              code: data[kind]?.code || '',
              callsign: `${icao} ${kind.toUpperCase()}`,
              frequency: 'D-ATIS',
              text: typeof data[kind] === 'string' ? data[kind] : data[kind].text,
              source: 'Real World (ATIS Relay)',
            });
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  return { broadcasts, providerUsed };
}

async function fetchVatsimAtis(icao) {
  const now = Date.now();
  if (!cache.vatsimAtis.data || now - cache.vatsimAtis.fetchedAt > 15000) {
    const data = await fetchJson('https://data.vatsim.net/v3/afv-atis-data.json', {}, 12000);
    cache.vatsimAtis = { fetchedAt: now, data: Array.isArray(data) ? data : [] };
  }

  const prefix = `${icao.toUpperCase()}_`;
  const matches = cache.vatsimAtis.data.filter(
    (entry) => typeof entry.callsign === 'string' && entry.callsign.toUpperCase().startsWith(prefix)
  );

  return matches.map((m) => {
    const cs = m.callsign.toUpperCase();
    let type = 'combined';
    if (cs.includes('_D_') || cs.includes('DEP')) type = 'departure';
    else if (cs.includes('_A_') || cs.includes('ARR')) type = 'arrival';
    const text = Array.isArray(m.text_atis) ? m.text_atis.join(' ') : String(m.text_atis || '');
    return {
      type,
      code: m.atis_code || '',
      callsign: m.callsign,
      frequency: m.frequency || '',
      text,
      source: 'VATSIM Live ATIS',
    };
  });
}

async function fetchIvaoAtis(icao) {
  const now = Date.now();
  if (!cache.ivaoWhazzup.data || now - cache.ivaoWhazzup.fetchedAt > 30000) {
    const data = await fetchJson('https://api.ivao.aero/v2/tracker/whazzup', {}, 15000);
    cache.ivaoWhazzup = { fetchedAt: now, data };
  }

  const atcs = cache.ivaoWhazzup.data?.clients?.atcs || [];
  const prefix = `${icao.toUpperCase()}_`;
  const matches = atcs.filter(
    (atc) =>
      typeof atc.callsign === 'string' &&
      atc.callsign.toUpperCase().startsWith(prefix) &&
      atc.atis &&
      Array.isArray(atc.atis.lines) &&
      atc.atis.lines.length > 0
  );

  return matches.map((m) => {
    const cs = m.callsign.toUpperCase();
    let type = 'combined';
    if (cs.includes('DEP') || cs.includes('_DEL') || cs.includes('_GND')) type = 'departure';
    else if (cs.includes('APP') || cs.includes('ARR')) type = 'arrival';
    return {
      type,
      code: m.atis.revision || '',
      callsign: m.callsign,
      frequency: m.frequency ? String(m.frequency) : '',
      text: m.atis.lines.join(' '),
      source: 'IVAO Live ATC ATIS',
    };
  });
}

function tryReadBeyondAtcLog(icao, customPath) {
  const candidates = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim());
  }
  const home = os.homedir();
  candidates.push(
    path.join(home, 'AppData', 'LocalLow', 'SkirmishMode', 'BeyondATC', 'Player.log'),
    path.join(home, 'AppData', 'LocalLow', 'BeyondATC', 'BeyondATC', 'Player.log')
  );

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        const lines = content.split(/\r?\n/).reverse();
        const icaoUpper = icao.toUpperCase();
        for (const line of lines) {
          if (
            line.toUpperCase().includes(icaoUpper) &&
            (line.toUpperCase().includes('ATIS') || line.toUpperCase().includes('INFORMATION'))
          ) {
            return {
              found: true,
              filePath,
              text: line.replace(/^\[[^\]]+\]\s*/, '').trim(),
            };
          }
        }
        return { found: false, filePath, text: '' };
      }
    } catch {
      // Continue trying candidates
    }
  }
  return { found: false, filePath: '', text: '' };
}

async function fetchWeatherAtis({
  icao,
  source = 'realworld',
  sayIntentionsKey = '',
  atisRelayKey = '',
  beyondAtcLogPath = '',
}) {
  const cleanIcao = (icao || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(cleanIcao)) {
    throw new Error(`Invalid ICAO code: "${icao}"`);
  }

  const fetchedAt = new Date().toISOString();

  if (source === 'sayintentions') {
    if (sayIntentionsKey && sayIntentionsKey.trim()) {
      try {
        const url = `https://portal.sayintentions.ai/api/mep/getWX?key=${encodeURIComponent(
          sayIntentionsKey.trim()
        )}&icao=${encodeURIComponent(cleanIcao)}`;
        const si = await fetchJson(url, {}, 12000);
        const broadcasts = si?.atis
          ? [
              {
                type: 'combined',
                code: '',
                callsign: `${cleanIcao} SAYINTENTIONS`,
                frequency: 'SI WX API',
                text: si.atis,
                source: 'SayIntentions.AI Live WX API',
              },
            ]
          : [];
        return {
          icao: cleanIcao,
          source,
          sourceLabel: 'SayIntentions.AI',
          status: broadcasts.length > 0 ? 'live' : 'metar_only',
          note:
            broadcasts.length > 0
              ? 'Live METAR, TAF, and ATIS fetched via SayIntentions.AI Weather API.'
              : 'SayIntentions.AI returned weather without an ATIS string.',
          metar: si?.metar || '',
          taf: si?.taf || '',
          atisBroadcasts: broadcasts,
          fetchedAt,
        };
      } catch (err) {
        const fallback = await fetchNoaaMetarTaf(cleanIcao);
        return {
          icao: cleanIcao,
          source,
          sourceLabel: 'SayIntentions.AI',
          status: 'fallback',
          note: `SayIntentions.AI API error (${err.message}). Showing NOAA live METAR/TAF fallback.`,
          metar: fallback.metar,
          taf: fallback.taf,
          atisBroadcasts: [],
          fetchedAt,
        };
      }
    }

    const fallback = await fetchNoaaMetarTaf(cleanIcao);
    return {
      icao: cleanIcao,
      source,
      sourceLabel: 'SayIntentions.AI',
      status: 'needs_key',
      note: 'Add your SayIntentions.AI Pilot API key in Settings to pull live SayIntentions ATIS & WX directly. Showing NOAA METAR/TAF meanwhile.',
      metar: fallback.metar,
      taf: fallback.taf,
      atisBroadcasts: [],
      fetchedAt,
    };
  }

  if (source === 'vatsim') {
    const [noaa, vatsimMetarRaw, vatsimAtis] = await Promise.all([
      fetchNoaaMetarTaf(cleanIcao),
      fetchText(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(cleanIcao)}`, {}, 8000)
        .then((t) => t.trim())
        .catch(() => ''),
      fetchVatsimAtis(cleanIcao).catch(() => []),
    ]);

    return {
      icao: cleanIcao,
      source,
      sourceLabel: 'VATSIM Network',
      status: vatsimAtis.length > 0 ? 'live' : 'metar_only',
      note:
        vatsimAtis.length > 0
          ? `Found ${vatsimAtis.length} active VATSIM ATIS station(s) for ${cleanIcao}.`
          : `No active VATSIM ATIS controller online at ${cleanIcao} right now. Live VATSIM/NOAA METAR loaded.`,
      metar: vatsimMetarRaw || noaa.metar,
      taf: noaa.taf,
      atisBroadcasts: vatsimAtis,
      fetchedAt,
    };
  }

  if (source === 'ivao') {
    const [noaa, ivaoAtis] = await Promise.all([
      fetchNoaaMetarTaf(cleanIcao),
      fetchIvaoAtis(cleanIcao).catch(() => []),
    ]);

    return {
      icao: cleanIcao,
      source,
      sourceLabel: 'IVAO Network',
      status: ivaoAtis.length > 0 ? 'live' : 'metar_only',
      note:
        ivaoAtis.length > 0
          ? `Found ${ivaoAtis.length} active IVAO ATC ATIS broadcast(s) at ${cleanIcao}.`
          : `No active IVAO ATC station with ATIS online at ${cleanIcao}. Live NOAA METAR/TAF loaded.`,
      metar: noaa.metar,
      taf: noaa.taf,
      atisBroadcasts: ivaoAtis,
      fetchedAt,
    };
  }

  if (source === 'beyondatc') {
    const [noaa, vatsimMetarRaw] = await Promise.all([
      fetchNoaaMetarTaf(cleanIcao),
      fetchText(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(cleanIcao)}`, {}, 8000)
        .then((t) => t.trim())
        .catch(() => ''),
    ]);

    const logCheck = tryReadBeyondAtcLog(cleanIcao, beyondAtcLogPath);
    const broadcasts = logCheck.found
      ? [
          {
            type: 'combined',
            code: '',
            callsign: `${cleanIcao} BEYOND-ATC`,
            frequency: 'LOCAL LOG',
            text: logCheck.text,
            source: 'BeyondATC Player.log',
          },
        ]
      : [];

    return {
      icao: cleanIcao,
      source,
      sourceLabel: 'BeyondATC',
      status: broadcasts.length > 0 ? 'live' : 'metar_only',
      note: broadcasts.length > 0
        ? `Extracted BeyondATC ATIS for ${cleanIcao} from local Player.log alongside AviationWeather.gov METAR.`
        : 'BeyondATC generates ATIS internally from AviationWeather.gov (+ VATSIM fallback) without a public web API. Using identical live METAR feed — configure Player.log path in Settings or paste BeyondATC ATIS text.',
      metar: noaa.metar || vatsimMetarRaw,
      taf: noaa.taf,
      atisBroadcasts: broadcasts,
      fetchedAt,
    };
  }

  // Default: Real World (NOAA AviationWeather + FAA D-ATIS / ATIS Relay)
  const [noaa, datis] = await Promise.all([
    fetchNoaaMetarTaf(cleanIcao),
    fetchRealWorldDatis(cleanIcao, atisRelayKey),
  ]);

  return {
    icao: cleanIcao,
    source: 'realworld',
    sourceLabel: 'Real World (NOAA / D-ATIS)',
    status: datis.broadcasts.length > 0 ? 'live' : noaa.metar ? 'metar_only' : 'offline',
    note:
      datis.broadcasts.length > 0
        ? `Live ${datis.providerUsed} and NOAA METAR/TAF loaded for ${cleanIcao}.`
        : `Live NOAA METAR/TAF loaded for ${cleanIcao}. No public D-ATIS feed published for this airport (FAA D-ATIS covers US airports; add an optional ATIS Relay key or switch to VATSIM/IVAO/SayIntentions).`,
    metar: noaa.metar,
    taf: noaa.taf,
    atisBroadcasts: datis.broadcasts,
    fetchedAt,
  };
}

async function synthesizeOpenAITts({ text, apiKey, model = 'gpt-4o-mini-tts', voice = 'onyx', speed = 1.0 }) {
  if (!apiKey) throw new Error('OpenAI API key is required.');
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      speed,
      response_format: 'mp3',
      instructions:
        'Speak as a calm, authoritative airline captain conducting a professional flight deck departure or arrival briefing in Standard Aviation English. Clear diction, crisp cockpit cadence.',
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI TTS error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { mimeType: 'audio/mpeg', base64: buf.toString('base64') };
}

async function synthesizeElevenLabsTts({
  text,
  apiKey,
  voiceId = 'JBFqnCBsd6RMkjVDRZzb',
  modelId = 'eleven_turbo_v2_5',
}) {
  if (!apiKey) throw new Error('ElevenLabs API key is required.');
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: {
        stability: 0.65,
        similarity_boost: 0.78,
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`ElevenLabs TTS error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { mimeType: 'audio/mpeg', base64: buf.toString('base64') };
}

module.exports = {
  fetchSimbrief,
  fetchWeatherAtis,
  synthesizeOpenAITts,
  synthesizeElevenLabsTts,
};
