import type {
  DecodedMetar,
  FlightCategory,
  MetarToken,
  WindComponents,
} from '../types/aviation';

const WX_DESCRIPTORS: Record<string, string> = {
  MI: 'Shallow',
  PR: 'Partial',
  BC: 'Patches of',
  DR: 'Low Drifting',
  BL: 'Blowing',
  SH: 'Showers of',
  TS: 'Thunderstorm with',
  FZ: 'Freezing',
};

const WX_PHENOMENA: Record<string, string> = {
  DZ: 'Drizzle',
  RA: 'Rain',
  SN: 'Snow',
  SG: 'Snow Grains',
  IC: 'Ice Crystals',
  PL: 'Ice Pellets',
  GR: 'Hail',
  GS: 'Small Hail / Snow Pellets',
  UP: 'Unknown Precipitation',
  BR: 'Mist',
  FG: 'Fog',
  FU: 'Smoke',
  VA: 'Volcanic Ash',
  DU: 'Widespread Dust',
  SA: 'Sand',
  HZ: 'Haze',
  PY: 'Spray',
  PO: 'Dust/Sand Whirls',
  SQ: 'Squalls',
  FC: 'Funnel Cloud',
  SS: 'Sandstorm',
  DS: 'Duststorm',
};

const CLOUD_MAP: Record<string, string> = {
  FEW: 'Few (1–2 oktas)',
  SCT: 'Scattered (3–4 oktas)',
  BKN: 'Broken (5–7 oktas — Ceiling)',
  OVC: 'Overcast (8 oktas — Ceiling)',
  VV: 'Vertical Visibility (Obscured Sky)',
};

export function parseRunwayHeading(runway: string): number | null {
  const m = (runway || '').toUpperCase().match(/(\d{1,2})[LCR]?/);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  if (Number.isNaN(num) || num < 1 || num > 36) return null;
  return num * 10;
}

export function calculateWindComponents(
  runway: string,
  windDir: number | 'VRB' | null,
  windSpd: number | null,
  windGust: number | null
): WindComponents | null {
  const rwyHdg = parseRunwayHeading(runway);
  if (rwyHdg === null || windDir === null || windDir === 'VRB' || windSpd === null) {
    return null;
  }

  let diff = windDir - rwyHdg;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  const rad = (diff * Math.PI) / 180;

  const headwindKt = Math.round(windSpd * Math.cos(rad));
  const rawCross = windSpd * Math.sin(rad);
  const crosswindKt = Math.round(Math.abs(rawCross));
  const crosswindSide: 'LEFT' | 'RIGHT' | 'ALIGNED' =
    crosswindKt <= 1 ? 'ALIGNED' : rawCross > 0 ? 'RIGHT' : 'LEFT';
  const gustCrosswindKt =
    windGust !== null ? Math.round(Math.abs(windGust * Math.sin(rad))) : null;

  return {
    runwayDesignator: runway.toUpperCase(),
    runwayHeading: rwyHdg,
    headwindKt,
    crosswindKt,
    crosswindSide,
    gustCrosswindKt,
  };
}

function decodeWeatherToken(token: string): string | null {
  if (token === 'NSW') return 'No Significant Weather';
  let rest = token;
  const parts: string[] = [];

  if (rest.startsWith('+')) {
    parts.push('Heavy');
    rest = rest.slice(1);
  } else if (rest.startsWith('-')) {
    parts.push('Light');
    rest = rest.slice(1);
  } else if (rest.startsWith('VC')) {
    parts.push('In Vicinity:');
    rest = rest.slice(2);
  } else if (rest.startsWith('RE')) {
    parts.push('Recent');
    rest = rest.slice(2);
  }

  const desc = WX_DESCRIPTORS[rest.slice(0, 2)];
  if (desc) {
    if (rest.length === 2 && rest === 'TS') {
      parts.push('Thunderstorm');
      return parts.join(' ');
    }
    parts.push(desc);
    rest = rest.slice(2);
  }

  if (rest.length === 0 || rest.length % 2 !== 0) return null;
  const phens: string[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    const code = rest.slice(i, i + 2);
    if (!WX_PHENOMENA[code]) return null;
    phens.push(WX_PHENOMENA[code]);
  }
  if (phens.length === 0) return null;
  parts.push(phens.join(' & '));
  return parts.join(' ');
}

function parseTempValue(s: string): number {
  if (s.startsWith('M')) return -parseInt(s.slice(1), 10);
  return parseInt(s, 10);
}

export function decodeMetar(rawInput: string, plannedRunway = ''): DecodedMetar {
  const cleaned = (rawInput || '')
    .replace(/^METAR\s+/i, '')
    .replace(/^SPECI\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      raw: '',
      station: '----',
      obsTimeZulu: '--:--Z',
      isAuto: false,
      isCavok: false,
      flightCategory: 'VFR',
      windDirDeg: null,
      windSpeedKt: null,
      windGustKt: null,
      windVariableRange: null,
      windSummary: 'No METAR data loaded',
      windComponents: null,
      visibilityMeters: null,
      visibilitySummary: 'Unknown',
      rvrSummaries: [],
      weatherPhenomena: [],
      cloudLayers: [],
      ceilingFt: null,
      temperatureC: null,
      dewpointC: null,
      qnhHpa: null,
      altimeterInHg: null,
      trendSummary: null,
      remarksRaw: null,
      icingRisk: false,
      highlights: [],
      tokens: [],
    };
  }

  const parts = cleaned.split(' ');
  const tokens: MetarToken[] = [];

  let station = '----';
  let obsTimeZulu = '--:--Z';
  let isAuto = false;
  let isCavok = false;
  let windDirDeg: number | 'VRB' | null = null;
  let windSpeedKt: number | null = null;
  let windGustKt: number | null = null;
  let windVariableRange: string | null = null;
  let visibilityMeters: number | null = null;
  let visibilitySummary = '10 km+ (Good)';
  const rvrSummaries: string[] = [];
  const weatherPhenomena: string[] = [];
  const cloudLayers: { code: string; coverage: string; baseFt: number | null; type?: string }[] = [];
  let ceilingFt: number | null = null;
  let temperatureC: number | null = null;
  let dewpointC: number | null = null;
  let qnhHpa: number | null = null;
  let altimeterInHg: number | null = null;
  let trendSummary: string | null = null;
  let remarksRaw: string | null = null;

  let inRemarks = false;
  let inTrend = false;
  const trendParts: string[] = [];
  const remarkParts: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const t = parts[i];
    if (!t) continue;

    if (t === 'RMK') {
      inRemarks = true;
      remarkParts.push(t);
      continue;
    }

    if (inRemarks) {
      remarkParts.push(t);
      continue;
    }

    if (['NOSIG', 'BECMG', 'TEMPO'].includes(t)) {
      if (t === 'NOSIG') {
        trendSummary = 'No Significant Change expected in the next 2 hours';
        tokens.push({
          raw: t,
          category: 'trend',
          label: 'Trend',
          explanation: 'No significant weather changes expected within the next 2 hours',
        });
      } else {
        inTrend = true;
        trendParts.push(t);
      }
      continue;
    }

    if (inTrend) {
      trendParts.push(t);
      continue;
    }

    // 1. Station ICAO
    if (i === 0 && /^[A-Z0-9]{4}$/.test(t)) {
      station = t;
      tokens.push({
        raw: t,
        category: 'station',
        label: 'Station',
        explanation: `Reporting Aerodrome ICAO: ${t}`,
      });
      continue;
    }

    // 2. Timestamp DDHHMMZ
    const timeMatch = t.match(/^(\d{2})(\d{2})(\d{2})Z$/);
    if (timeMatch) {
      obsTimeZulu = `${timeMatch[2]}:${timeMatch[3]}Z (Day ${timeMatch[1]})`;
      tokens.push({
        raw: t,
        category: 'time',
        label: 'Observation Time',
        explanation: `Day ${timeMatch[1]} of month at ${timeMatch[2]}:${timeMatch[3]} UTC (Zulu)`,
      });
      continue;
    }

    // 3. Modifiers
    if (t === 'AUTO' || t === 'COR') {
      if (t === 'AUTO') isAuto = true;
      tokens.push({
        raw: t,
        category: 'modifier',
        label: 'Report Type',
        explanation:
          t === 'AUTO'
            ? 'Automated weather observation (no human observer on duty)'
            : 'Corrected METAR report',
      });
      continue;
    }

    // 4. Wind (e.g. 25014G24KT, VRB03KT, 00000KT, 24008MPS)
    const windMatch = t.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/);
    if (windMatch) {
      const unit = windMatch[4];
      const mult = unit === 'MPS' ? 1.94384 : 1;
      windDirDeg = windMatch[1] === 'VRB' ? 'VRB' : parseInt(windMatch[1], 10);
      windSpeedKt = Math.round(parseInt(windMatch[2], 10) * mult);
      windGustKt = windMatch[3] ? Math.round(parseInt(windMatch[3], 10) * mult) : null;

      let exp = '';
      if (windDirDeg === 0 && windSpeedKt === 0) {
        exp = 'Surface wind calm (0 kt)';
      } else if (windDirDeg === 'VRB') {
        exp = `Variable direction at ${windSpeedKt} kt${windGustKt ? `, gusting ${windGustKt} kt` : ''}`;
      } else {
        exp = `From ${String(windDirDeg).padStart(3, '0')}° true at ${windSpeedKt} kt${
          windGustKt ? `, gusting ${windGustKt} kt` : ''
        }`;
      }
      tokens.push({
        raw: t,
        category: 'wind',
        label: 'Surface Wind',
        explanation: exp,
        severity: (windGustKt && windGustKt >= 25) || windSpeedKt >= 20 ? 'caution' : 'normal',
      });
      continue;
    }

    // 5. Variable wind sector (e.g. 210V280)
    const varWindMatch = t.match(/^(\d{3})V(\d{3})$/);
    if (varWindMatch) {
      windVariableRange = `${varWindMatch[1]}°–${varWindMatch[2]}°`;
      tokens.push({
        raw: t,
        category: 'wind',
        label: 'Wind Variability',
        explanation: `Wind direction varying between ${varWindMatch[1]}° and ${varWindMatch[2]}°`,
        severity: 'caution',
      });
      continue;
    }

    // 6. CAVOK
    if (t === 'CAVOK') {
      isCavok = true;
      visibilityMeters = 10000;
      visibilitySummary = '10 km or more (CAVOK)';
      tokens.push({
        raw: t,
        category: 'visibility',
        label: 'CAVOK',
        explanation:
          'Ceiling And Visibility OK: Visibility ≥ 10 km, no cloud below 5,000 ft / MSA, no CB/TCU, no significant weather',
      });
      continue;
    }

    // 7. Visibility in meters (ICAO 4-digit, e.g. 9999, 4500, 0800)
    if (/^\d{4}$/.test(t) && visibilityMeters === null) {
      const m = parseInt(t, 10);
      visibilityMeters = m === 9999 ? 10000 : m;
      visibilitySummary = m === 9999 ? '10 km or more (≥ 6 SM)' : `${m.toLocaleString()} m (${(m / 1609.34).toFixed(1)} SM)`;
      tokens.push({
        raw: t,
        category: 'visibility',
        label: 'Prevailing Visibility',
        explanation:
          m === 9999
            ? '10 kilometers or greater (unrestricted)'
            : `${m.toLocaleString()} meters (${(m / 1609.34).toFixed(1)} statute miles)`,
        severity: m < 1600 ? 'warning' : m < 5000 ? 'caution' : 'normal',
      });
      continue;
    }

    // 8. Visibility in Statute Miles (FAA, e.g. 10SM, 3SM, 1/2SM, M1/4SM, P6SM)
    const smMatch = t.match(/^([MP])?(\d+(?:\/\d+)?)SM$/);
    if (smMatch) {
      let smVal = 10;
      if (smMatch[2].includes('/')) {
        const [num, den] = smMatch[2].split('/').map(Number);
        smVal = num / den;
      } else {
        smVal = parseFloat(smMatch[2]);
      }
      // Check if previous token was a whole number like "1 1/2SM"
      visibilityMeters = Math.round(smVal * 1609.34);
      const prefix = smMatch[1] === 'M' ? 'Less than ' : smMatch[1] === 'P' ? 'More than ' : '';
      visibilitySummary = `${prefix}${smMatch[2]} SM (${Math.round(visibilityMeters / 100) / 10} km)`;
      tokens.push({
        raw: t,
        category: 'visibility',
        label: 'Visibility (SM)',
        explanation: `${prefix}${smMatch[2]} statute miles (~${visibilityMeters.toLocaleString()} m)`,
        severity: smVal < 1 ? 'warning' : smVal < 3 ? 'caution' : 'normal',
      });
      continue;
    }

    // 9. RVR (e.g. R25C/0800U, R09L/P2000N, R27R/1200FT)
    const rvrMatch = t.match(/^R(\d{2}[LCR]?)\/([MP])?(\d{4})(?:V([MP])?(\d{4}))?(FT)?([UDN])?$/);
    if (rvrMatch) {
      const rwy = rvrMatch[1];
      const qual = rvrMatch[2] === 'P' ? 'More than ' : rvrMatch[2] === 'M' ? 'Less than ' : '';
      const val = parseInt(rvrMatch[3], 10);
      const unit = rvrMatch[6] === 'FT' ? 'ft' : 'm';
      const trendMap: Record<string, string> = {
        U: ' (improving)',
        D: ' (deteriorating)',
        N: ' (no change)',
      };
      const tr = rvrMatch[7] ? trendMap[rvrMatch[7]] || '' : '';
      const desc = `Runway ${rwy} RVR: ${qual}${val} ${unit}${tr}`;
      rvrSummaries.push(desc);
      tokens.push({
        raw: t,
        category: 'rvr',
        label: `RVR RWY ${rwy}`,
        explanation: desc,
        severity: (unit === 'm' && val < 800) || (unit === 'ft' && val < 2400) ? 'warning' : 'caution',
      });
      continue;
    }

    // 10. Sky clear / NSC / NCD
    if (['NSC', 'NCD', 'SKC', 'CLR'].includes(t)) {
      const map: Record<string, string> = {
        NSC: 'No Significant Cloud (no clouds below 5,000 ft and no CB/TCU)',
        NCD: 'No Cloud Detected by automated ceilometer',
        SKC: 'Sky Clear',
        CLR: 'Clear below 12,000 ft AGL',
      };
      tokens.push({
        raw: t,
        category: 'clouds',
        label: 'Sky Condition',
        explanation: map[t],
      });
      continue;
    }

    // 11. Cloud layers (FEW025, SCT040, BKN012, OVC008, BKN030CB, VV003)
    const cloudMatch = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/);
    if (cloudMatch) {
      const code = cloudMatch[1];
      const baseFt = cloudMatch[2] === '///' ? null : parseInt(cloudMatch[2], 10) * 100;
      const type = cloudMatch[3];
      const coverage = CLOUD_MAP[code] || code;
      cloudLayers.push({ code, coverage, baseFt, type });

      if (['BKN', 'OVC', 'VV'].includes(code) && baseFt !== null) {
        if (ceilingFt === null || baseFt < ceilingFt) {
          ceilingFt = baseFt;
        }
      }

      const typeNote =
        type === 'CB'
          ? ' — Cumulonimbus (Thunderstorm/Convective hazard!)'
          : type === 'TCU'
          ? ' — Towering Cumulus (Strong updrafts/turbulence)'
          : '';
      tokens.push({
        raw: t,
        category: 'clouds',
        label: `Cloud Layer (${code})`,
        explanation: `${coverage}${baseFt !== null ? ` at ${baseFt.toLocaleString()} ft AGL` : ' (height unmeasured)'}${typeNote}`,
        severity:
          type === 'CB' || (['BKN', 'OVC', 'VV'].includes(code) && baseFt !== null && baseFt < 1000)
            ? 'warning'
            : type === 'TCU' || (['BKN', 'OVC'].includes(code) && baseFt !== null && baseFt < 3000)
            ? 'caution'
            : 'normal',
      });
      continue;
    }

    // 12. Temperature / Dewpoint (e.g. 14/09, M02/M05, 08/M01)
    const tempMatch = t.match(/^(M?\d{2})\/(M?\d{2})?$/);
    if (tempMatch) {
      temperatureC = parseTempValue(tempMatch[1]);
      dewpointC = tempMatch[2] ? parseTempValue(tempMatch[2]) : null;
      const spread = dewpointC !== null ? temperatureC - dewpointC : null;
      tokens.push({
        raw: t,
        category: 'temp',
        label: 'Temp / Dewpoint',
        explanation: `OAT ${temperatureC}°C${
          dewpointC !== null
            ? `, Dewpoint ${dewpointC}°C (Spread ${spread}°C${
                spread !== null && spread <= 2 ? ' — high fog/mist potential' : ''
              })`
            : ''
        }`,
        severity:
          temperatureC <= 0 || (spread !== null && spread <= 2)
            ? 'caution'
            : 'normal',
      });
      continue;
    }

    // 13. Pressure QNH (Q1013) or Altimeter (A2992)
    const qnhMatch = t.match(/^Q(\d{4})$/);
    if (qnhMatch) {
      qnhHpa = parseInt(qnhMatch[1], 10);
      altimeterInHg = Math.round((qnhHpa / 33.8639) * 100) / 100;
      tokens.push({
        raw: t,
        category: 'pressure',
        label: 'QNH Altimeter',
        explanation: `QNH ${qnhHpa} hPa (${altimeterInHg.toFixed(2)} inHg) — set on altimeter below Transition Altitude`,
      });
      continue;
    }

    const altMatch = t.match(/^A(\d{4})$/);
    if (altMatch) {
      altimeterInHg = parseInt(altMatch[1], 10) / 100;
      qnhHpa = Math.round(altimeterInHg * 33.8639);
      tokens.push({
        raw: t,
        category: 'pressure',
        label: 'Altimeter Setting',
        explanation: `Altimeter ${altimeterInHg.toFixed(2)} inHg (${qnhHpa} hPa) — set on altimeter below Transition Altitude`,
      });
      continue;
    }

    // 14. Weather phenomena (e.g. -RA, +TSRA, BCFG, VCTS, BR, FZFG)
    const wxDecoded = decodeWeatherToken(t);
    if (wxDecoded) {
      weatherPhenomena.push(wxDecoded);
      const isSevere = /Thunderstorm|Freezing|Hail|Fog|Squalls|Ash|Snow/.test(wxDecoded);
      tokens.push({
        raw: t,
        category: 'weather',
        label: 'Present Weather',
        explanation: wxDecoded,
        severity: isSevere ? 'warning' : 'caution',
      });
      continue;
    }

    // 15. Wind shear (WS R25C or WS ALL RWY)
    if (t === 'WS') {
      tokens.push({
        raw: t,
        category: 'weather',
        label: 'Wind Shear Alert',
        explanation: 'Low-level wind shear reported on approach or departure!',
        severity: 'warning',
      });
      continue;
    }

    // Fallback token
    tokens.push({
      raw: t,
      category: 'other',
      label: 'Code Group',
      explanation: `Additional METAR group: ${t}`,
    });
  }

  if (trendParts.length > 0) {
    trendSummary = trendParts.join(' ');
    tokens.push({
      raw: trendSummary,
      category: 'trend',
      label: 'Forecast Trend',
      explanation: `Short-term 2-hour landing/takeoff trend: ${trendSummary}`,
      severity: 'caution',
    });
  }

  if (remarkParts.length > 0) {
    remarksRaw = remarkParts.join(' ');
    tokens.push({
      raw: remarksRaw,
      category: 'remark',
      label: 'Remarks',
      explanation: decodeRemarksHint(remarksRaw),
    });
  }

  // Compute Flight Category
  const visSm = visibilityMeters !== null ? visibilityMeters / 1609.34 : 10;
  let flightCategory: FlightCategory = 'VFR';
  if ((ceilingFt !== null && ceilingFt < 500) || visSm < 1) {
    flightCategory = 'LIFR';
  } else if ((ceilingFt !== null && ceilingFt < 1000) || visSm < 3) {
    flightCategory = 'IFR';
  } else if ((ceilingFt !== null && ceilingFt <= 3000) || visSm <= 5) {
    flightCategory = 'MVFR';
  }

  // Wind summary & runway components
  let windSummary = 'Wind not reported';
  if (windDirDeg === 0 && windSpeedKt === 0) {
    windSummary = 'Calm';
  } else if (windDirDeg === 'VRB' && windSpeedKt !== null) {
    windSummary = `Variable at ${windSpeedKt} kt${windGustKt ? ` (G${windGustKt})` : ''}`;
  } else if (typeof windDirDeg === 'number' && windSpeedKt !== null) {
    windSummary = `${String(windDirDeg).padStart(3, '0')}° at ${windSpeedKt} kt${
      windGustKt ? ` gusting ${windGustKt} kt` : ''
    }${windVariableRange ? ` (vrb ${windVariableRange})` : ''}`;
  }

  const windComponents = calculateWindComponents(
    plannedRunway,
    windDirDeg,
    windSpeedKt,
    windGustKt
  );

  // Icing risk: OAT <= 10°C AND visible moisture (precip, fog, mist, or low cloud ceiling / spread <= 3)
  const hasVisibleMoisture =
    weatherPhenomena.length > 0 ||
    (visibilityMeters !== null && visibilityMeters < 5000) ||
    (temperatureC !== null && dewpointC !== null && temperatureC - dewpointC <= 2) ||
    (ceilingFt !== null && ceilingFt <= 5000);
  const icingRisk = temperatureC !== null && temperatureC <= 10 && hasVisibleMoisture;

  // Build pilot-actionable operational highlights
  const highlights: { level: 'info' | 'caution' | 'warning'; text: string }[] = [];

  if (windComponents) {
    if (windComponents.headwindKt < -5) {
      highlights.push({
        level: 'warning',
        text: `Tailwind component of ${Math.abs(windComponents.headwindKt)} kt on RWY ${windComponents.runwayDesignator} — verify runway performance & tailwind limit.`,
      });
    }
    if (windComponents.crosswindKt >= 15 || (windComponents.gustCrosswindKt && windComponents.gustCrosswindKt >= 20)) {
      highlights.push({
        level: 'warning',
        text: `Strong ${windComponents.crosswindSide.toLowerCase()} crosswind ${windComponents.crosswindKt} kt${
          windComponents.gustCrosswindKt ? ` (gusts ${windComponents.gustCrosswindKt} kt)` : ''
        } on RWY ${windComponents.runwayDesignator}.`,
      });
    } else if (windComponents.crosswindKt >= 10) {
      highlights.push({
        level: 'caution',
        text: `Moderate ${windComponents.crosswindSide.toLowerCase()} crosswind ${windComponents.crosswindKt} kt on RWY ${windComponents.runwayDesignator}.`,
      });
    }
  }

  if (flightCategory === 'LIFR' || flightCategory === 'IFR') {
    highlights.push({
      level: 'warning',
      text: `${flightCategory} conditions (${ceilingFt !== null ? `Ceiling ${ceilingFt} ft` : 'Low vis'}). Verify LVP / CAT II-III requirements & departure/approach minima.`,
    });
  }

  if (icingRisk) {
    highlights.push({
      level: 'caution',
      text: `Engine Anti-Ice consideration: OAT ${temperatureC}°C (≤ 10°C) with visible moisture present.`,
    });
  }

  if (cloudLayers.some((c) => c.type === 'CB' || c.type === 'TCU')) {
    highlights.push({
      level: 'warning',
      text: 'Convective clouds (CB/TCU) reported in aerodrome vicinity — anticipate turbulence, microbursts, or weather deviations.',
    });
  }

  if (highlights.length === 0) {
    highlights.push({
      level: 'info',
      text: `${flightCategory} conditions — no major weather threats identified for normal operations.`,
    });
  }

  return {
    raw: cleaned,
    station,
    obsTimeZulu,
    isAuto,
    isCavok,
    flightCategory,
    windDirDeg,
    windSpeedKt,
    windGustKt,
    windVariableRange,
    windSummary,
    windComponents,
    visibilityMeters,
    visibilitySummary,
    rvrSummaries,
    weatherPhenomena,
    cloudLayers,
    ceilingFt,
    temperatureC,
    dewpointC,
    qnhHpa,
    altimeterInHg,
    trendSummary,
    remarksRaw,
    icingRisk,
    highlights,
    tokens,
  };
}

function decodeRemarksHint(rmk: string): string {
  const hints: string[] = [];
  if (/\bAO2\b/.test(rmk)) hints.push('AO2: Automated station with precipitation discriminator');
  if (/\bAO1\b/.test(rmk)) hints.push('AO1: Automated station without precipitation discriminator');
  const slp = rmk.match(/\bSLP(\d{3})\b/);
  if (slp) {
    const val = parseInt(slp[1], 10);
    const hpa = (val >= 500 ? 900 : 1000) + val / 10;
    hints.push(`Sea Level Pressure ${hpa.toFixed(1)} hPa`);
  }
  if (/\bPK WND\b/.test(rmk)) hints.push('Peak wind recorded');
  if (/\bWSHFT\b/.test(rmk)) hints.push('Wind shift occurred');
  if (/\bLTG\b/.test(rmk)) hints.push('Lightning observed');
  return hints.length > 0 ? hints.join(' · ') : `Station remarks: ${rmk.replace(/^RMK\s*/, '')}`;
}
