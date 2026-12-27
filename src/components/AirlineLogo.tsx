import { useMemo, useState } from 'react';
import {
  AIRLINE_CATALOG,
  AIRLINE_LOGOS_FALLBACK_CDN,
  SOARING_SYMBOLS_CDN,
} from '../data/airlineCatalog';

interface AirlineLogoProps {
  airlineIcao: string;
  callsign: string;
  theme: 'light' | 'dark';
}

interface LogoCandidate {
  url: string;
  isRasterFallback: boolean;
}

function resolveOperatorIcao(airlineIcao: string, callsign: string): string {
  const direct = (airlineIcao || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(direct)) return direct;

  const cs = (callsign || '').trim().toUpperCase();
  // Match standard airline callsigns like SAS585, DLH12A, BAW9G (excludes GA tails like D-EABC or N12345)
  const m = cs.match(/^([A-Z]{3})\d/);
  return m ? m[1] : '';
}

function buildCandidates(icao: string, theme: 'light' | 'dark'): LogoCandidate[] {
  if (!icao) return [];
  const out: LogoCandidate[] = [];
  const entry = AIRLINE_CATALOG[icao];

  if (entry) {
    const base = `${SOARING_SYMBOLS_CDN}/${entry.slug}`;
    if (theme === 'dark') {
      if (entry.logoDark) out.push({ url: `${base}/logo-dark.svg`, isRasterFallback: false });
      else if (entry.logo) out.push({ url: `${base}/logo.svg`, isRasterFallback: false });
      if (entry.iconDark) out.push({ url: `${base}/icon-dark.svg`, isRasterFallback: false });
      else if (entry.icon) out.push({ url: `${base}/icon.svg`, isRasterFallback: false });
    } else {
      if (entry.logo) out.push({ url: `${base}/logo.svg`, isRasterFallback: false });
      if (entry.icon) out.push({ url: `${base}/icon.svg`, isRasterFallback: false });
    }
  }

  // Worldwide ICAO fallback chain (thousands of passenger, cargo, regional & charter operators)
  out.push(
    { url: `${AIRLINE_LOGOS_FALLBACK_CDN}/radarbox_banners/${icao}.png`, isRasterFallback: true },
    { url: `${AIRLINE_LOGOS_FALLBACK_CDN}/fr24_banners/${icao}.png`, isRasterFallback: true },
    { url: `${AIRLINE_LOGOS_FALLBACK_CDN}/flightaware_logos/${icao}.png`, isRasterFallback: true }
  );

  return out;
}

export function AirlineLogo({ airlineIcao, callsign, theme }: AirlineLogoProps) {
  const icao = resolveOperatorIcao(airlineIcao, callsign);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const candidates = useMemo(() => buildCandidates(icao, theme), [icao, theme]);
  const active = candidates[candidateIdx];

  if (!icao || !active) return null;

  const entry = AIRLINE_CATALOG[icao];
  const label = entry ? `${entry.name} (${icao})` : `Operator ${icao}`;
  const svgBoxPx = entry?.boxPx ?? 88;

  return (
    <div
      className={`topbar-airline-badge ${active.isRasterFallback ? 'is-raster' : 'is-svg'} ${
        loaded ? 'is-loaded' : 'is-loading'
      }`}
      style={!active.isRasterFallback ? { width: Math.min(144, svgBoxPx + 8) } : undefined}
      title={label}
    >
      <img
        src={active.url}
        alt={label}
        className="topbar-airline-img"
        style={!active.isRasterFallback ? { width: svgBoxPx, height: svgBoxPx } : undefined}
        loading="eager"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          setCandidateIdx((idx) => idx + 1);
        }}
      />
    </div>
  );
}
