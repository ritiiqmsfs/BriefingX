// Shared Node.js backend service for BriefingX
// Used by both Electron main process IPC and Vite dev server middleware (no CORS issues)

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

  const query =
    cleanId && /^\d+$/.test(cleanId)
      ? `userid=${encodeURIComponent(cleanId)}&json=1`
      : `username=${encodeURIComponent(cleanUser || cleanId)}&json=1`;

  const url = `https://www.simbrief.com/api/xml.fetcher.php?${query}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    const data = await res.json().catch(() => null);
    if (data?.fetch?.status && data.fetch.status.toLowerCase().includes('error')) {
      throw new Error(data.fetch.status);
    }
    if (!res.ok) {
      throw new Error(`SimBrief returned HTTP ${res.status}. Verify your Username or Pilot ID.`);
    }
    if (!data) {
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

async function fetchWeatherAtis({
  icao,
  source = 'realworld',
  sayIntentionsKey = '',
  atisRelayKey = '',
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
