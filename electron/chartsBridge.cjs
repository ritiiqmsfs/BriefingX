// Hardened Aviation Charts Bridge for BriefingX
// Supports ChartFox API v2 (OAuth2 Bearer / Personal Access Token),
// free official US FAA d-TPP charts (via AviationAPI), and safe HTTPS PDF/image fetching.

const dns = require('node:dns').promises;
const net = require('node:net');

const USER_AGENT = 'BriefingX-EFB/2.1 (MSFS2024 & X-Plane Briefing Suite)';
const MAX_JSON_BYTES = 6 * 1024 * 1024; // 6 MB JSON cap
const MAX_DOC_BYTES = 25 * 1024 * 1024; // 25 MB chart PDF/image cap
const TIMEOUT_MS = 18000;

const ICAO_RE = /^[A-Z0-9]{4}$/;
const US_FAA_RE = /^(K[A-Z]{3}|P[AHG][A-Z]{2}|T[JI][A-Z]{2})$/;

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80:')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid chart URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS chart URLs are allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked local or private chart host.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked private IP chart host.');
    return parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Unable to resolve chart host.');
    }
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error('Blocked chart host resolving to private address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Blocked')) throw err;
    // Allow DNS errors to surface naturally from fetch
  }
  return parsed;
}

async function readResponseWithCap(res, maxBytes) {
  const contentLen = Number(res.headers.get('content-length') || '0');
  if (contentLen > maxBytes) {
    throw new Error(`Chart document exceeds size cap (${Math.round(maxBytes / 1024 / 1024)} MB).`);
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('Chart document exceeded size cap.');
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error('Chart document exceeded size cap.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

function normalizeChartCategory(rawType, name) {
  const t = String(rawType ?? '').trim().toUpperCase();
  const n = String(name || '').trim().toUpperCase();

  // ChartFox API v2 numeric type_key mapping (0=GEN, 1=GND, 2=SID, 3=STAR, 4=APP)
  if (t === '2') return 'SID';
  if (t === '3') return 'STAR';
  if (t === '4') return 'IAP';
  if (t === '1') return 'GND';

  if (
    t === 'SID' ||
    t === 'DP' ||
    t.includes('DEPARTURE') ||
    t.includes('DEP') ||
    /\b(SID|STANDARD\s+(?:INSTRUMENT\s+)?DEPARTURE|RNAV\s+DEP|OMNIDIRECTIONAL\s+DEP|ABFLUG)\b/.test(n)
  ) {
    return 'SID';
  }
  if (
    t === 'STAR' ||
    t.includes('ARRIVAL') ||
    t.includes('ARR') ||
    /\b(STAR|STANDARD\s+(?:INSTRUMENT\s+)?ARRIVAL|TRANSITION\s+TO\s+FINAL|RNAV\s+TRANSITION|ANFLUGROUTE)\b/.test(n)
  ) {
    return 'STAR';
  }
  if (
    t === 'IAP' ||
    t === 'APP' ||
    t === 'APCH' ||
    t.includes('APPROACH') ||
    /\b(ILS|LOC|RNAV\s*\(|RNP|VOR\/DME|VOR\s+RWY|NDB\s+RWY|GLS|VISUAL\s+APCH|IAC|INSTRUMENT\s+APPROACH|FINAL\s+APPROACH)\b/.test(n)
  ) {
    return 'IAP';
  }
  if (
    t === 'GND' ||
    t === 'APD' ||
    t === 'APT' ||
    t === 'ADC' ||
    t === 'PDC' ||
    t.includes('GROUND') ||
    t.includes('TAXI') ||
    t.includes('PARKING') ||
    t.includes('AERODROME') ||
    /\b(AIRPORT\s+DIAGRAM|AERODROME\s+CHART|PARKING|DOCKING|TAXI|GROUND\s+MOVEMENT|APRON|HOT\s*SPOT|FLUGHAFENKARTE|ROLLKARTE)\b/.test(n)
  ) {
    return 'GND';
  }
  return 'GEN';
}

function extractChartFoxList(payload, icao) {
  const out = [];
  const seen = new Set();

  const pushRaw = (item, fallbackGroup) => {
    if (!item || typeof item !== 'object') return;
    const rawUrl =
      item.url ||
      item.source_url ||
      item.pdf_url ||
      item.file_url ||
      item.chart_url ||
      item.link ||
      '';
    if (typeof rawUrl !== 'string' || !rawUrl.startsWith('https://')) return;
    const id = String(item.id || item.chart_id || `${icao}-${out.length}-${rawUrl.slice(-16)}`);
    if (seen.has(id)) return;
    seen.add(id);

    const name = String(item.name || item.title || item.chart_name || item.code || 'Chart').trim();
    const typeKey =
      item.type_key ??
      item.chart_type_key ??
      item.type?.key ??
      item.type?.name ??
      item.category ??
      item.chart_type ??
      fallbackGroup ??
      '';
    const category = normalizeChartCategory(typeKey, name);
    const isPdf =
      typeof item.is_pdf === 'boolean'
        ? item.is_pdf
        : rawUrl.toLowerCase().includes('.pdf') || !/\.(png|jpg|jpeg|webp)(\?|$)/i.test(rawUrl);

    const runwayRaw = Array.isArray(item.runways)
      ? item.runways.map((r) => (typeof r === 'string' ? r : r?.name || r?.ident || '')).filter(Boolean).join(' ')
      : String(item.runway || item.runways || '').trim();

    out.push({
      id,
      icao,
      name,
      code: String(item.code || item.chart_code || '').trim(),
      category,
      source: 'chartfox',
      url: rawUrl,
      format: isPdf ? 'pdf' : 'image',
      runwayHint: runwayRaw,
      providerName: String(item.source?.name || item.provider || 'ChartFox AIP').trim(),
    });
  };

  const walk = (node, groupKey) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const el of node) {
        if (el && typeof el === 'object' && (el.url || el.source_url || el.pdf_url || el.file_url || el.chart_url)) {
          pushRaw(el, groupKey);
        } else if (el && typeof el === 'object' && el.chart && typeof el.chart === 'object') {
          pushRaw(el.chart, el.type_key || el.category || groupKey);
        } else if (el && typeof el === 'object' && Array.isArray(el.charts)) {
          walk(el.charts, el.type_key ?? el.name ?? el.key ?? groupKey);
        } else {
          walk(el, groupKey);
        }
      }
      return;
    }
    if (typeof node === 'object') {
      if (node.url || node.source_url || node.pdf_url || node.file_url || node.chart_url) {
        pushRaw(node, groupKey);
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        const nextKey = ['data', 'charts', 'items', 'results'].includes(k.toLowerCase())
          ? groupKey
          : k;
        walk(v, nextKey);
      }
    }
  };

  walk(payload, '');
  return out;
}

async function fetchChartFoxCharts(icao, token) {
  const endpoints = [
    `https://api.chartfox.org/v2/airports/${encodeURIComponent(icao)}/charts/grouped`,
    `https://api.chartfox.org/v2/airports/${encodeURIComponent(icao)}/charts`,
  ];

  let lastStatus = 0;
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(endpoint, {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
      });
      lastStatus = res.status;
      if (res.status === 401 || res.status === 403) {
        throw new Error('ChartFox token expired or rejected (HTTP ' + res.status + '). Please reconnect in Settings.');
      }
      if (!res.ok) continue;
      const buf = await readResponseWithCap(res, MAX_JSON_BYTES);
      const parsed = JSON.parse(buf.toString('utf8'));
      const charts = extractChartFoxList(parsed, icao);
      if (charts.length > 0) {
        return {
          icao,
          provider: 'chartfox',
          providerLabel: 'ChartFox API v2',
          status: 'live',
          note: `Loaded ${charts.length} official AIP charts for ${icao} via ChartFox.`,
          charts,
          chartfoxWebUrl: `https://chartfox.org/${icao}`,
          fetchedAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('token expired')) throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    icao,
    provider: 'chartfox',
    providerLabel: 'ChartFox API v2',
    status: 'empty',
    note:
      lastStatus === 404
        ? `No charts currently indexed on ChartFox for ${icao}.`
        : `ChartFox returned no charts for ${icao}. You can open ChartFox Web or drop local PDFs.`,
    charts: [],
    chartfoxWebUrl: `https://chartfox.org/${icao}`,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchFaaCharts(icao) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://api.aviationapi.com/v1/charts?apt=${encodeURIComponent(icao)}`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
      }
    );
    if (!res.ok) return null;
    const buf = await readResponseWithCap(res, MAX_JSON_BYTES);
    const parsed = JSON.parse(buf.toString('utf8'));
    const list = parsed?.[icao] || parsed?.[icao.slice(1)] || Object.values(parsed || {})[0];
    if (!Array.isArray(list) || list.length === 0) return null;

    const charts = [];
    for (let i = 0; i < list.length; i += 1) {
      const row = list[i];
      const pdfUrl = String(row?.pdf_path || '').trim();
      if (!pdfUrl.startsWith('https://')) continue;
      const chartName = String(row?.chart_name || 'FAA Chart').trim();
      const chartCode = String(row?.chart_code || '').trim().toUpperCase();
      charts.push({
        id: `faa-${icao}-${i}-${row?.pdf_name || i}`,
        icao,
        name: chartName,
        code: chartCode,
        category: normalizeChartCategory(chartCode, chartName),
        source: 'faa',
        url: pdfUrl,
        format: 'pdf',
        runwayHint: '',
        providerName: 'FAA d-TPP (Official US)',
      });
    }

    if (charts.length === 0) return null;
    return {
      icao,
      provider: 'faa',
      providerLabel: 'FAA d-TPP Live (US)',
      status: 'live',
      note: `Loaded ${charts.length} official FAA charts for ${icao} (free, no login required).`,
      charts,
      chartfoxWebUrl: `https://chartfox.org/${icao}`,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAirportCharts({ icao, chartfoxToken }) {
  const cleanIcao = String(icao || '').trim().toUpperCase();
  if (!ICAO_RE.test(cleanIcao)) {
    throw new Error('Invalid ICAO airport code.');
  }

  const cleanToken = typeof chartfoxToken === 'string' ? chartfoxToken.trim() : '';

  // 1. ChartFox Live API when authenticated
  if (cleanToken) {
    try {
      const cfRes = await fetchChartFoxCharts(cleanIcao, cleanToken);
      if (cfRes.charts.length > 0) return cfRes;
      // Fallback to FAA for US airports if ChartFox returned empty
      if (US_FAA_RE.test(cleanIcao)) {
        const faaRes = await fetchFaaCharts(cleanIcao);
        if (faaRes) return faaRes;
      }
      return cfRes;
    } catch (err) {
      return {
        icao: cleanIcao,
        provider: 'chartfox',
        providerLabel: 'ChartFox API v2',
        status: 'error',
        note: err instanceof Error ? err.message : 'ChartFox request failed.',
        charts: [],
        chartfoxWebUrl: `https://chartfox.org/${cleanIcao}`,
        fetchedAt: new Date().toISOString(),
      };
    }
  }

  // 2. Automatic free FAA d-TPP charts for US airports without login
  if (US_FAA_RE.test(cleanIcao)) {
    const faaRes = await fetchFaaCharts(cleanIcao);
    if (faaRes) return faaRes;
  }

  // 3. Worldwide airport without ChartFox API token yet
  return {
    icao: cleanIcao,
    provider: 'chartfox',
    providerLabel: 'ChartFox (VATSIM)',
    status: 'needs_auth',
    note: `Connect ChartFox (VATSIM) in Settings for automatic ${cleanIcao} AIP charts, open ChartFox Browser, or drop local PDFs right into the viewer.`,
    charts: [],
    chartfoxWebUrl: `https://chartfox.org/${cleanIcao}`,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchChartDocument({ url, chartfoxToken }) {
  const parsed = await assertSafePublicHttpsUrl(String(url || '').trim());
  const host = parsed.hostname.toLowerCase();
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/pdf,image/png,image/jpeg,image/webp,*/*;q=0.8',
  };

  // Strictly scope Bearer token ONLY to ChartFox hosts — never leak to national AIP hosts
  if (
    typeof chartfoxToken === 'string' &&
    chartfoxToken.trim() &&
    (host === 'api.chartfox.org' || host === 'chartfox.org')
  ) {
    headers.Authorization = `Bearer ${chartfoxToken.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 24000);
  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers,
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error(`Chart provider returned HTTP ${res.status}.`);
    }
    const buf = await readResponseWithCap(res, MAX_DOC_BYTES);
    let mimeType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();

    // Detect magic bytes if server returned octet-stream
    if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      mimeType = 'application/pdf';
    } else if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      mimeType = 'image/png';
    } else if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      mimeType = 'image/jpeg';
    } else if (!mimeType.startsWith('image/') && mimeType !== 'application/pdf') {
      throw new Error(
        `Source returned unsupported content (${mimeType || 'HTML page'}) instead of a PDF/Image chart.`
      );
    }

    return {
      mimeType,
      base64: buf.toString('base64'),
      byteLength: buf.length,
      finalUrl: res.url || parsed.toString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  fetchAirportCharts,
  fetchChartDocument,
};
