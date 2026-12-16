import { useState } from 'react';
import { CheckCircle2, Globe, Radio, RefreshCw, Search, Settings } from 'lucide-react';
import type {
  AppSettings,
  WeatherAtisResult,
  WeatherSourceId,
} from '../types/aviation';
import { fetchWeatherAndAtis } from '../engine/apiClient';
import { decodeAtis } from '../engine/atisDecoder';
import { decodeMetar } from '../engine/metarDecoder';

interface SourcesInspectorViewProps {
  settings: AppSettings;
  onSelectSource: (source: WeatherSourceId) => void;
  originIcao: string;
  destIcao: string;
  originFeed: WeatherAtisResult | null;
  destFeed: WeatherAtisResult | null;
  isLoadingWx: boolean;
  onRefreshAll: () => void;
  onOpenSettings: () => void;
}

const SOURCES: {
  id: WeatherSourceId;
  name: string;
  tag: string;
  description: string;
}[] = [
  {
    id: 'realworld',
    name: 'Real World (NOAA + D-ATIS)',
    tag: 'Live Global',
    description:
      'AviationWeather.gov METAR & TAF worldwide + free FAA SWIM D-ATIS for US airports (optional ATIS Relay key for extended global D-ATIS).',
  },
  {
    id: 'vatsim',
    name: 'VATSIM Network',
    tag: 'Live ATC',
    description:
      'Live VATSIM AFV ATIS stations (data.vatsim.net/v3/afv-atis-data.json) + VATSIM METAR feed with NOAA TAF enrichment.',
  },
  {
    id: 'ivao',
    name: 'IVAO Network',
    tag: 'Live ATC',
    description:
      'Live IVAO Whazzup v2 active ATC ATIS broadcasts (api.ivao.aero/v2/tracker/whazzup) paired with live METAR/TAF.',
  },
  {
    id: 'beyondatc',
    name: 'BeyondATC',
    tag: 'Hybrid / Log',
    description:
      'Uses BeyondATC’s exact AviationWeather.gov + VATSIM METAR pipeline and scans local BeyondATC Player.log (plus instant ATIS paste override).',
  },
  {
    id: 'sayintentions',
    name: 'SayIntentions.AI',
    tag: 'Official WX API',
    description:
      'Direct SayIntentions.AI Weather API (portal.sayintentions.ai/api/mep/getWX) returning live pilot METAR, TAF, and ATIS with your Pilot API key.',
  },
  {
    id: 'manual',
    name: 'Manual / Custom Input',
    tag: 'Offline / Override',
    description:
      'Use custom pasted METAR & ATIS text in the Departure and Arrival tabs without auto-overwriting from live networks.',
  },
];

export function SourcesInspectorView({
  settings,
  onSelectSource,
  originIcao,
  destIcao,
  originFeed,
  destFeed,
  isLoadingWx,
  onRefreshAll,
  onOpenSettings,
}: SourcesInspectorViewProps) {
  const [probeIcao, setProbeIcao] = useState('KJFK');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<WeatherAtisResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = probeIcao.trim().toUpperCase();
    if (!clean) return;
    setProbeLoading(true);
    setProbeError(null);
    try {
      const res = await fetchWeatherAndAtis({
        icao: clean,
        source: settings.weatherSource === 'manual' ? 'realworld' : settings.weatherSource,
        sayIntentionsKey: settings.sayIntentionsApiKey,
        atisRelayKey: settings.atisRelayApiKey,
        beyondAtcLogPath: settings.beyondAtcLogPath,
      });
      setProbeResult(res);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : String(err));
    } finally {
      setProbeLoading(false);
    }
  };

  const probeMetar = probeResult?.metar ? decodeMetar(probeResult.metar) : null;
  const probeAtis =
    probeResult && probeResult.atisBroadcasts.length > 0
      ? decodeAtis(probeResult.atisBroadcasts[0])
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            Weather & ATIS Sources
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            Switch seamlessly between Real World NOAA/D-ATIS, VATSIM, IVAO, BeyondATC, and SayIntentions.AI
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn" onClick={onOpenSettings}>
            <Settings size={14} />
            Configure Keys & Log Paths
          </button>
          <button type="button" className="btn btn-primary" onClick={onRefreshAll} disabled={isLoadingWx}>
            <RefreshCw size={14} className={isLoadingWx ? 'spin' : ''} />
            Refresh {originIcao} & {destIcao}
          </button>
        </div>
      </div>

      {/* Source Cards */}
      <div className="grid-3">
        {SOURCES.map((src) => {
          const active = settings.weatherSource === src.id;
          return (
            <button
              key={src.id}
              type="button"
              className={`source-card ${active ? 'active' : ''}`}
              onClick={() => onSelectSource(src.id)}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>
                  {src.name}
                </span>
                {active ? (
                  <span className="badge badge-sky">
                    <CheckCircle2 size={11} /> Active
                  </span>
                ) : (
                  <span className="badge badge-neutral">{src.tag}</span>
                )}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {src.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Current Flight Live Feed Status */}
      <div className="grid-2">
        {[
          { label: 'Origin Feed', icao: originIcao, feed: originFeed },
          { label: 'Destination Feed', icao: destIcao, feed: destFeed },
        ].map((item) => (
          <section key={item.label} className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <Radio size={16} color="#38bdf8" />
                <h2 className="panel-title">
                  {item.label}: <span className="mono">{item.icao}</span>
                </h2>
              </div>
              <span
                className={`badge ${
                  item.feed?.status === 'live'
                    ? 'badge-emerald'
                    : item.feed?.status === 'metar_only'
                    ? 'badge-sky'
                    : 'badge-amber'
                }`}
              >
                {item.feed?.status || 'SimBrief OFP'}
              </span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {item.feed?.note || 'Click Refresh to pull live data from the selected source.'}
              </div>
              <div>
                <span className="meta-label">METAR</span>
                <div className="raw-strip" style={{ marginTop: 4, fontSize: 12 }}>
                  {item.feed?.metar || 'No live METAR fetched yet.'}
                </div>
              </div>
              <div>
                <span className="meta-label">
                  ATIS Broadcasts ({item.feed?.atisBroadcasts.length || 0})
                </span>
                {item.feed && item.feed.atisBroadcasts.length > 0 ? (
                  item.feed.atisBroadcasts.map((b, i) => (
                    <div key={i} className="raw-strip" style={{ marginTop: 6, fontSize: 12 }}>
                      <strong style={{ color: '#fbbf24' }}>
                        [{b.callsign} · {b.type.toUpperCase()} {b.code ? `INFO ${b.code}` : ''}]
                      </strong>{' '}
                      {b.text}
                    </div>
                  ))
                ) : (
                  <div className="raw-strip" style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)' }}>
                    No live ATIS broadcast active on this source for {item.icao}.
                  </div>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>

      {/* Quick ICAO Station Tester */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <Globe size={16} color="#38bdf8" />
            <div>
              <h2 className="panel-title">Live Airport METAR & ATIS Tester</h2>
              <div className="panel-subtitle">
                Query any 4-letter ICAO airport (e.g. KJFK, KLAX, EDDF, EGLL) against your active source
              </div>
            </div>
          </div>
          <form onSubmit={handleProbe} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input-field mono"
              style={{ width: 96, textTransform: 'uppercase' }}
              maxLength={4}
              value={probeIcao}
              onChange={(e) => setProbeIcao(e.target.value.toUpperCase())}
              placeholder="KJFK"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={probeLoading}>
              <Search size={13} />
              {probeLoading ? 'Fetching...' : 'Query Station'}
            </button>
          </form>
        </div>

        {(probeResult || probeError) && (
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {probeError && <div className="alert-bar alert-warning">{probeError}</div>}
            {probeResult && (
              <>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <strong className="mono">{probeResult.icao}</strong> ({probeResult.sourceLabel}):{' '}
                  {probeResult.note}
                </div>
                {probeMetar && (
                  <div className="raw-strip">
                    <span className="badge badge-sky" style={{ marginRight: 8 }}>
                      {probeMetar.flightCategory}
                    </span>
                    {probeMetar.raw}
                    <div style={{ marginTop: 6, fontFamily: 'var(--font-sans)', color: 'var(--text-secondary)' }}>
                      Wind: {probeMetar.windSummary} · Vis: {probeMetar.visibilitySummary} · QNH:{' '}
                      {probeMetar.qnhHpa ?? '--'} hPa ({probeMetar.altimeterInHg?.toFixed(2) ?? '--'} inHg)
                    </div>
                  </div>
                )}
                {probeAtis && (
                  <div className="raw-strip">
                    <span className="badge badge-amber" style={{ marginRight: 8 }}>
                      ATIS {probeAtis.infoLetter || 'LIVE'}
                    </span>
                    {probeAtis.raw}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
