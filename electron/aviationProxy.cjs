// Hardened Node.js backend service for BriefingX
// Enforces strict HTTPS host allowlist, response size caps, input validation, and secret redaction.

const USER_AGENT = 'BriefingX-EFB/1.0 (MSFS2024 & X-Plane Briefing Suite)';
const MAX_JSON_BYTES = 12 * 1024 * 1024; // 12 MB cap (covers full IVAO Whazzup & large SimBrief OFPs)
const MAX_TEXT_BYTES = 512 * 1024; // 512 KB cap for METAR text responses

const ALLOWED_UPSTREAM_HOSTS = new Set([
  'www.simbrief.com',
  'aviationweather.gov',
  'metar.vatsim.net',
  'data.vatsim.net',
  'api.ivao.aero',
  'datis.clowd.io',
  'atisrelay.com',
  'portal.sayintentions.ai',
]);

const VALID_SOURCES = new Set(['realworld', 'vatsim', 'ivao', 'sayintentions']);

// Lightweight in-memory caches for network feeds
const cache = {
  vatsimAtis: { fetchedAt: 0, data: null },
  ivaoWhazzup: { fetchedAt: 0, data: null },
};

function assertAllowedUpstreamUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS upstream request.');
  }
  if (!ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Blocked request to non-allowlisted host: ${parsed.hostname}`);
  }
  return parsed;
}

function redactSecrets(text, secrets = []) {
  let out = String(text || '');
  out = out.replace(/([?&](?:key|api_key|apikey|token)=)[^&\s]+/gi, '$1[REDACTED]');
  for (const s of secrets) {
    if (typeof s === 'string' && s.trim().length >= 4) {
      out = out.split(s.trim()).join('[REDACTED]');
    }
  }
  return out;
}

async function readResponseWithLimit(res, maxBytes) {
  const contentLen = Number(res.headers.get('content-length') || '0');
  if (contentLen > maxBytes) {
    throw new Error(`Upstream response exceeded size limit (${maxBytes} bytes).`);
  }

  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) {
      throw new Error(`Upstream response exceeded size limit (${maxBytes} bytes).`);
    }
    return buf.toString('utf8');
  }

  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // Ignore
      }
      throw new Error(`Upstream response exceeded size limit (${maxBytes} bytes).`);
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks, total).toString('utf8');
}

async function fetchJson(url, options = {}, timeoutMs = 12000, secretsToRedact = []) {
  const parsed = assertAllowedUpstreamUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(redactSecrets(`HTTP ${res.status} from ${parsed.hostname}`, secretsToRedact));
    }
    if (res.status === 204) return null;
    const raw = await readResponseWithLimit(res, MAX_JSON_BYTES);
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(redactSecrets(err?.message || 'Network request failed', secretsToRedact));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, options = {}, timeoutMs = 12000) {
  const parsed = assertAllowedUpstreamUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${parsed.hostname}`);
    }
    return await readResponseWithLimit(res, MAX_TEXT_BYTES);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSimbrief({ username, userid } = {}) {
  const cleanUser = typeof username === 'string' ? username.trim().slice(0, 64) : '';
  const cleanId = typeof userid === 'string' ? userid.trim().slice(0, 32) : '';
  if (!cleanUser && !cleanId) {
    throw new Error('Please enter a SimBrief Username or Pilot ID.');
  }

  if (cleanId && !/^[A-Za-z0-9._@-]+$/.test(cleanId)) {
    throw new Error('Invalid SimBrief Pilot ID format.');
  }
  if (cleanUser && !/^[A-Za-z0-9._@\s-]+$/.test(cleanUser)) {
    throw new Error('Invalid SimBrief Username format.');
  }

  const query =
    cleanId && /^\d+$/.test(cleanId)
      ? `userid=${encodeURIComponent(cleanId)}&json=1`
      : `username=${encodeURIComponent(cleanUser || cleanId)}&json=1`;

  const url = `https://www.simbrief.com/api/xml.fetcher.php?${query}`;
  assertAllowedUpstreamUrl(url);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      redirect: 'error',
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    const raw = await readResponseWithLimit(res, MAX_JSON_BYTES);
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
    if (data?.fetch?.status && String(data.fetch.status).toLowerCase().includes('error')) {
      throw new Error(String(data.fetch.status).slice(0, 160));
    }
    if (!res.ok) {
      throw new Error(`SimBrief returned HTTP ${res.status}. Verify your Username or Pilot ID.`);
    }
    if (!data || typeof data !== 'object') {
      throw new Error('SimBrief returned an empty OFP.');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNoaaMetarTaf(icao) {
  try {
    const url = `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(icao)}&format=json&taf=true`;
    const list = await fetchJson(url, {}, 10000);
    if (Array.isArray(list) && list.length > 0) {
      const item = list[0];
      return {
        metar: typeof item.rawOb === 'string' ? item.rawOb : '',
        taf: typeof item.rawTaf === 'string' ? item.rawTaf : '',
        stationName: typeof item.name === 'string' ? item.name : '',
        elevationFt: typeof item.elev === 'number' ? Math.round(item.elev * 3.28084) : null,
      };
    }
  } catch {
    // Fallback below
  }

  try {
    const raw = (
      await fetchText(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(icao)}`, {}, 8000)
    ).trim();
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
        if (entry && typeof entry.datis === 'string' && entry.datis) {
          broadcasts.push({
            type: String(entry.type || 'combined'),
            code: String(entry.code || ''),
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
  if (broadcasts.length === 0 && typeof atisRelayKey === 'string' && atisRelayKey.trim()) {
    const cleanKey = atisRelayKey.trim().slice(0, 256);
    try {
      const data = await fetchJson(
        `https://atisrelay.com/api/atis?icao=${encodeURIComponent(icao)}`,
        { headers: { 'X-Api-Key': cleanKey } },
        8000,
        [cleanKey]
      );
      if (data && typeof data === 'object') {
        providerUsed = 'ATIS Relay';
        for (const kind of ['combined', 'departure', 'arrival']) {
          if (data[kind]?.text || typeof data[kind] === 'string') {
            broadcasts.push({
              type: kind,
              code: String(data[kind]?.code || ''),
              callsign: `${icao} ${kind.toUpperCase()}`,
              frequency: 'D-ATIS',
              text: typeof data[kind] === 'string' ? data[kind] : String(data[kind].text),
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
      code: String(m.atis_code || ''),
      callsign: m.callsign,
      frequency: String(m.frequency || ''),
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
      code: String(m.atis.revision || ''),
      callsign: m.callsign,
      frequency: m.frequency ? String(m.frequency) : '',
      text: m.atis.lines.join(' '),
      source: 'IVAO Live ATC ATIS',
    };
  });
}

async function fetchWeatherAtis({
  icao,
  source = 'realworld',
  sayIntentionsKey = '',
  atisRelayKey = '',
} = {}) {
  const cleanIcao = typeof icao === 'string' ? icao.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{4}$/.test(cleanIcao)) {
    throw new Error('Invalid ICAO code.');
  }

  const safeSource = typeof source === 'string' && VALID_SOURCES.has(source) ? source : 'realworld';
  const fetchedAt = new Date().toISOString();

  if (safeSource === 'sayintentions') {
    const cleanKey = typeof sayIntentionsKey === 'string' ? sayIntentionsKey.trim().slice(0, 256) : '';
    if (cleanKey) {
      try {
        const url = `https://portal.sayintentions.ai/api/mep/getWX?key=${encodeURIComponent(
          cleanKey
        )}&icao=${encodeURIComponent(cleanIcao)}`;
        const si = await fetchJson(url, {}, 12000, [cleanKey]);
        const broadcasts =
          si && typeof si.atis === 'string' && si.atis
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
          source: safeSource,
          sourceLabel: 'SayIntentions.AI',
          status: broadcasts.length > 0 ? 'live' : 'metar_only',
          note:
            broadcasts.length > 0
              ? 'Live METAR, TAF, and ATIS fetched via SayIntentions.AI Weather API.'
              : 'SayIntentions.AI returned weather without an ATIS string.',
          metar: typeof si?.metar === 'string' ? si.metar : '',
          taf: typeof si?.taf === 'string' ? si.taf : '',
          atisBroadcasts: broadcasts,
          fetchedAt,
        };
      } catch (err) {
        const fallback = await fetchNoaaMetarTaf(cleanIcao);
        return {
          icao: cleanIcao,
          source: safeSource,
          sourceLabel: 'SayIntentions.AI',
          status: 'fallback',
          note: `SayIntentions.AI API error (${redactSecrets(err.message, [cleanKey])}). Showing NOAA live METAR/TAF fallback.`,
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
      source: safeSource,
      sourceLabel: 'SayIntentions.AI',
      status: 'needs_key',
      note: 'Add your SayIntentions.AI Pilot API key in Settings to pull live SayIntentions ATIS & WX directly. Showing NOAA METAR/TAF meanwhile.',
      metar: fallback.metar,
      taf: fallback.taf,
      atisBroadcasts: [],
      fetchedAt,
    };
  }

  if (safeSource === 'vatsim') {
    const [noaa, vatsimMetarRaw, vatsimAtis] = await Promise.all([
      fetchNoaaMetarTaf(cleanIcao),
      fetchText(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(cleanIcao)}`, {}, 8000)
        .then((t) => t.trim())
        .catch(() => ''),
      fetchVatsimAtis(cleanIcao).catch(() => []),
    ]);

    return {
      icao: cleanIcao,
      source: safeSource,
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

  if (safeSource === 'ivao') {
    const [noaa, ivaoAtis] = await Promise.all([
      fetchNoaaMetarTaf(cleanIcao),
      fetchIvaoAtis(cleanIcao).catch(() => []),
    ]);

    return {
      icao: cleanIcao,
      source: safeSource,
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

module.exports = {
  fetchSimbrief,
  fetchWeatherAtis,
};
