import { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type {
  AppSettings,
  DecodedAtis,
  DecodedMetar,
  WeatherAtisResult,
  WeatherSourceId,
} from '../types/aviation';
import { fetchWeatherAndAtis } from '../engine/apiClient';
import { decodeMetar } from '../engine/metarDecoder';

interface WeatherAtisViewProps {
  phase: 'departure' | 'arrival';
  icao: string;
  airportName: string;
  elevationFt: number;
  activeRunway: string;
  onActiveRunwayChange: (rwy: string) => void;
  metar: DecodedMetar;
  atis: DecodedAtis | null;
  weatherFeed: WeatherAtisResult | null;
  tafRaw: string;
  isLoading: boolean;
  onRefresh: () => void;
  manualMetar: string;
  manualAtis: string;
  onManualOverride: (metar: string, atis: string) => void;
  settings: AppSettings;
  onSelectSource: (source: WeatherSourceId) => void;
  onOpenSettings: () => void;
}

const SOURCES: { id: WeatherSourceId; name: string; tag: string; desc: string }[] = [
  {
    id: 'realworld',
    name: 'Real World',
    tag: 'NOAA / D-ATIS',
    desc: 'Live AviationWeather.gov METAR & TAF worldwide + FAA SWIM D-ATIS.',
  },
  {
    id: 'vatsim',
    name: 'VATSIM',
    tag: 'LIVE ATC',
    desc: 'Active VATSIM AFV ATIS stations + VATSIM METAR feed.',
  },
  {
    id: 'ivao',
    name: 'IVAO',
    tag: 'LIVE ATC',
    desc: 'Active IVAO Whazzup v2 ATC ATIS + live METAR/TAF.',
  },
  {
    id: 'beyondatc',
    name: 'BeyondATC',
    tag: 'LOG / PASTE',
    desc: 'Same NOAA/VATSIM METAR pipeline + Windows Player.log scan + paste override.',
  },
  {
    id: 'sayintentions',
    name: 'SayIntentions.AI',
    tag: 'WX API',
    desc: 'Official SayIntentions.AI Weather API using your Pilot API Key.',
  },
  {
    id: 'manual',
    name: 'Manual',
    tag: 'CUSTOM',
    desc: 'Decode pasted METAR & ATIS text without overwriting from live networks.',
  },
];

function flightCatTag(cat: DecodedMetar['flightCategory']): string {
  switch (cat) {
    case 'VFR':
      return 'tag-ok';
    case 'MVFR':
      return 'tag-accent';
    case 'IFR':
      return 'tag-warn';
    case 'LIFR':
      return 'tag-danger';
  }
}

function RunwayWindDiagram({ runway, metar }: { runway: string; metar: DecodedMetar }) {
  const rwyHeading = metar.windComponents?.runwayHeading ?? 0;
  const windDeg = typeof metar.windDirDeg === 'number' ? metar.windDirDeg : null;
  const hasWind = windDeg !== null && (metar.windSpeedKt ?? 0) > 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
      <svg
        width="136"
        height="136"
        viewBox="0 0 140 140"
        role="img"
        aria-label={`Runway ${runway} wind vector`}
        style={{ flexShrink: 0 }}
      >
        <circle
          cx="70"
          cy="70"
          r="60"
          fill="var(--bg-inset)"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        <circle
          cx="70"
          cy="70"
          r="42"
          fill="none"
          stroke="var(--line)"
          strokeDasharray="2 4"
        />
        <text x="70" y="21" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700" fill="var(--text-3)">
          360
        </text>
        <text x="70" y="126" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
          180
        </text>
        <text x="122" y="73" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
          090
        </text>
        <text x="18" y="73" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--text-3)">
          270
        </text>

        <g transform={`rotate(${rwyHeading} 70 70)`}>
          <rect x="64" y="32" width="12" height="76" rx="1.5" fill="var(--text)" opacity="0.85" />
          <line x1="70" y1="38" x2="70" y2="102" stroke="var(--bg-panel)" strokeWidth="1.2" strokeDasharray="4 4" />
          <polygon points="70,23 65,31 75,31" fill="var(--accent)" />
        </g>

        {hasWind && (
          <g transform={`rotate(${windDeg} 70 70)`}>
            <line x1="70" y1="14" x2="70" y2="46" stroke="var(--warn)" strokeWidth="2.6" />
            <polygon points="70,53 64,43 76,43" fill="var(--warn)" />
          </g>
        )}
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, flex: 1 }}>
        <div>
          <div className="k-label">Surface Wind · RWY {runway || '--'}</div>
          <div className="k-value" style={{ fontSize: 20, marginTop: 2 }}>
            {metar.windSummary}
          </div>
        </div>
        {metar.windComponents ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span
              className={`tag ${
                metar.windComponents.headwindKt < -5 ? 'tag-danger' : 'tag-ok'
              }`}
            >
              {metar.windComponents.headwindKt >= 0
                ? `HW ${metar.windComponents.headwindKt} KT`
                : `TW ${Math.abs(metar.windComponents.headwindKt)} KT`}
            </span>
            <span
              className={`tag ${
                metar.windComponents.crosswindKt >= 15
                  ? 'tag-danger'
                  : metar.windComponents.crosswindKt >= 10
                  ? 'tag-warn'
                  : 'tag-muted'
              }`}
            >
              {metar.windComponents.crosswindSide} XW {metar.windComponents.crosswindKt} KT
            </span>
          </div>
        ) : (
          <div className="k-note">Enter active runway to compute wind components.</div>
        )}
      </div>
    </div>
  );
}

export function WeatherAtisView({
  phase,
  icao,
  airportName,
  elevationFt,
  activeRunway,
  onActiveRunwayChange,
  metar,
  atis,
  weatherFeed,
  tafRaw,
  isLoading,
  onRefresh,
  manualMetar,
  manualAtis,
  onManualOverride,
  settings,
  onSelectSource,
  onOpenSettings,
}: WeatherAtisViewProps) {
  const [subTab, setSubTab] = useState<'brief' | 'sources'>('brief');
  const [selectedTokIdx, setSelectedTokIdx] = useState<number | null>(null);
  const [showFullTable, setShowFullTable] = useState(false);
  const [draftMetar, setDraftMetar] = useState(manualMetar);
  const [draftAtis, setDraftAtis] = useState(manualAtis);
  const [probeIcao, setProbeIcao] = useState('KJFK');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<WeatherAtisResult | null>(null);

  const selectedTok =
    selectedTokIdx !== null && metar.tokens[selectedTokIdx]
      ? metar.tokens[selectedTokIdx]
      : null;

  const openSources = () => {
    setDraftMetar(manualMetar || metar.raw);
    setDraftAtis(manualAtis || atis?.raw || '');
    setSubTab('sources');
  };

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = probeIcao.trim().toUpperCase();
    if (!clean) return;
    setProbeLoading(true);
    try {
      const res = await fetchWeatherAndAtis({
        icao: clean,
        source: settings.weatherSource === 'manual' ? 'realworld' : settings.weatherSource,
        sayIntentionsKey: settings.sayIntentionsApiKey,
        atisRelayKey: settings.atisRelayApiKey,
        beyondAtcLogPath: settings.beyondAtcLogPath,
      });
      setProbeResult(res);
    } catch {
      // Ignore
    } finally {
      setProbeLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Clean Page Title Header */}
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {phase === 'departure' ? 'Departure' : 'Destination'} Weather & ATIS —{' '}
            <span style={{ color: 'var(--accent)' }}>{icao}</span>
          </h1>
          <div className="section-sub">
            {airportName} · Elev {elevationFt.toLocaleString()} ft · Obs {metar.obsTimeZulu} ·{' '}
            {weatherFeed?.sourceLabel || 'SimBrief OFP'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="field-label">Active RWY</span>
            <input
              id={`${phase}-active-rwy`}
              className="input mono"
              style={{ width: 76, padding: '6px 10px', textTransform: 'uppercase' }}
              value={activeRunway}
              onChange={(e) => onActiveRunwayChange(e.target.value.toUpperCase())}
            />
          </div>
          <span className={`tag ${flightCatTag(metar.flightCategory)}`}>
            {metar.flightCategory}
          </span>
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={isLoading}>
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Crisp Underline Sub-Tabs */}
      <div className="subtabs">
        <button
          type="button"
          className={`subtab ${subTab === 'brief' ? 'active' : ''}`}
          onClick={() => setSubTab('brief')}
        >
          METAR & ATIS Decoder
        </button>
        <button
          type="button"
          className={`subtab ${subTab === 'sources' ? 'active' : ''}`}
          onClick={openSources}
        >
          Weather Sources & Manual Paste
        </button>
      </div>

      {subTab === 'brief' ? (
        <>
          {atis?.runwayMismatchWarning && (
            <div className="notice notice-danger">
              <span>
                <strong>Runway Discrepancy:</strong> {atis.runwayMismatchWarning}
              </span>
              <span className="tag tag-danger">MISMATCH</span>
            </div>
          )}

          {/* Wind Diagram + 4-Cell Flat Telemetry Band */}
          <section className="panel">
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <RunwayWindDiagram runway={activeRunway} metar={metar} />
            </div>
            <div className="split-4" style={{ border: 'none', borderTop: '1px solid var(--line)', borderRadius: 0 }}>
              <div className="grid-cell">
                <span className="k-label">Visibility & WX</span>
                <span className="k-value" style={{ fontSize: 16 }}>
                  {metar.visibilitySummary}
                </span>
                <span className="k-note">
                  {metar.weatherPhenomena.join(', ') || (metar.isCavok ? 'CAVOK' : 'No sig WX')}
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">Clouds & Ceiling</span>
                <span className="k-value" style={{ fontSize: 16 }}>
                  {metar.ceilingFt !== null
                    ? `${metar.ceilingFt.toLocaleString()} ft`
                    : metar.isCavok
                    ? 'CAVOK'
                    : 'No Ceiling'}
                </span>
                <span className="k-note">
                  {metar.cloudLayers.length > 0
                    ? metar.cloudLayers.map((c) => `${c.code} ${c.baseFt ?? ''}${c.type || ''}`).join(' · ')
                    : 'Clear / NSC'}
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">Pressure</span>
                <span className="k-value" style={{ fontSize: 16 }}>
                  {metar.qnhHpa ? `QNH ${metar.qnhHpa}` : '----'}
                </span>
                <span className="k-note">
                  {metar.altimeterInHg ? `${metar.altimeterInHg.toFixed(2)} inHg` : 'Set below TA'}
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">OAT / Dewpoint</span>
                <span className="k-value" style={{ fontSize: 16 }}>
                  {metar.temperatureC !== null
                    ? `${metar.temperatureC}° / ${metar.dewpointC ?? '--'}°C`
                    : '-- / --'}
                </span>
                <span className="k-note">
                  {metar.icingRisk ? 'Anti-Ice advised' : 'No icing risk'}
                </span>
              </div>
            </div>
          </section>

          {metar.highlights.map((h, i) => (
            <div
              key={i}
              className={`notice ${
                h.level === 'warning'
                  ? 'notice-danger'
                  : h.level === 'caution'
                  ? 'notice-warn'
                  : ''
              }`}
            >
              <span>{h.text}</span>
            </div>
          ))}

          {/* Interactive METAR Decoder */}
          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">METAR Breakdown</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowFullTable((v) => !v)}
              >
                {showFullTable ? 'Compact Mode' : 'Full Decode Table'}
              </button>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="raw-block">{metar.raw || 'No METAR loaded.'}</div>

              <div className="metar-tokens">
                {metar.tokens.map((tok, idx) => (
                  <button
                    key={`${tok.raw}-${idx}`}
                    type="button"
                    onClick={() => setSelectedTokIdx(selectedTokIdx === idx ? null : idx)}
                    className={`metar-tok ${selectedTokIdx === idx ? 'active' : ''} ${
                      tok.severity === 'caution'
                        ? 'sev-caution'
                        : tok.severity === 'warning'
                        ? 'sev-warning'
                        : ''
                    }`}
                  >
                    <span className="mono" style={{ fontSize: 12.5, fontWeight: 700 }}>
                      {tok.raw}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-3)' }}>{tok.label}</span>
                  </button>
                ))}
              </div>

              {selectedTok && (
                <div className="notice">
                  <span>
                    <strong className="mono" style={{ color: 'var(--accent)' }}>
                      {selectedTok.raw}
                    </strong>{' '}
                    — <strong>{selectedTok.label}:</strong> {selectedTok.explanation}
                  </span>
                </div>
              )}

              {showFullTable && metar.tokens.length > 0 && (
                <div className="tech-table-wrap" style={{ border: '1px solid var(--line)' }}>
                  <table className="tech-table">
                    <thead>
                      <tr>
                        <th style={{ width: 130 }}>Token</th>
                        <th style={{ width: 160 }}>Element</th>
                        <th>Explanation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metar.tokens.map((tok, idx) => (
                        <tr key={idx}>
                          <td className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                            {tok.raw}
                          </td>
                          <td style={{ fontWeight: 600 }}>{tok.label}</td>
                          <td style={{ color: 'var(--text-2)' }}>{tok.explanation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tafRaw && (
                <div className="field">
                  <span className="field-label">TAF Forecast</span>
                  <div className="raw-block" style={{ fontSize: 12 }}>
                    {tafRaw}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ATIS Broadcast Panel */}
          <section className="panel">
            <div className="panel-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 className="panel-bar-title">ATIS Broadcast</h2>
                {atis?.infoLetter && (
                  <span className="tag tag-warn">
                    INFO {atis.infoLetter} · {atis.infoPhonetic}
                  </span>
                )}
              </div>
              <button type="button" className="btn btn-sm" onClick={openSources}>
                Switch Source / Paste
              </button>
            </div>

            {atis ? (
              <>
                <div
                  className="split-4"
                  style={{ border: 'none', borderBottom: '1px solid var(--line)', borderRadius: 0 }}
                >
                  <div className="grid-cell">
                    <span className="k-label">Information</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {atis.infoLetter ? `${atis.infoLetter} (${atis.infoPhonetic})` : 'Active'}
                    </span>
                    <span className="k-note">{atis.obsTimeZulu || atis.source}</span>
                  </div>
                  <div className="grid-cell">
                    <span className="k-label">Active Runways</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {phase === 'departure'
                        ? atis.departureRunways.join(', ') || 'See ATIS'
                        : atis.arrivalRunways.join(', ') || 'See ATIS'}
                    </span>
                    <span className="k-note">{atis.callsign}</span>
                  </div>
                  <div className="grid-cell">
                    <span className="k-label">Expected Approach</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {atis.expectedApproaches.join(' / ') || 'Standard IFR'}
                    </span>
                    <span className="k-note">
                      {atis.transitionLevel ? `TRL ${atis.transitionLevel}` : 'Verify chart TRL'}
                    </span>
                  </div>
                  <div className="grid-cell">
                    <span className="k-label">Altimeter</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {atis.qnhText || 'Per METAR'}
                    </span>
                    <span className="k-note">Cross-check standby</span>
                  </div>
                </div>
                <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {atis.notices.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {atis.notices.map((n, i) => (
                        <span key={i} className="tag tag-warn">
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="raw-block">{atis.raw}</div>
                </div>
              </>
            ) : (
              <div className="panel-pad">
                <div style={{ fontSize: 13.5, color: 'var(--text-2)' }}>
                  {weatherFeed?.note ||
                    `No live ATIS broadcast active for ${icao}. Switch to Weather Sources & Manual Paste to select VATSIM, IVAO, SayIntentions.AI or paste BeyondATC ATIS text.`}
                </div>
              </div>
            )}
          </section>
        </>
      ) : (
        /* Sub-Tab 2: Weather Sources + Manual Paste + Station Lookup */
        <>
          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Active Weather & ATIS Network</h2>
              <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
                Configure API Keys
              </button>
            </div>
            <div className="panel-pad">
              <div className="source-grid">
                {SOURCES.map((src) => {
                  const active = settings.weatherSource === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      className={`source-tile ${active ? 'active' : ''}`}
                      onClick={() => onSelectSource(src.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong className="display" style={{ fontSize: 14 }}>
                          {src.name}
                        </strong>
                        <span className={`tag ${active ? 'tag-accent' : 'tag-muted'}`}>
                          {active ? 'ACTIVE' : src.tag}
                        </span>
                      </div>
                      <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{src.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Manual / BeyondATC Override — {icao}</h2>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="split-2">
                <div className="field">
                  <label className="field-label" htmlFor="override-metar">
                    Custom METAR
                  </label>
                  <textarea
                    id="override-metar"
                    className="textarea"
                    value={draftMetar}
                    onChange={(e) => setDraftMetar(e.target.value)}
                    placeholder="EDDF 161050Z 21014G23KT 4500 -RA BKN014 06/05 Q1008 NOSIG"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="override-atis">
                    Custom ATIS Broadcast
                  </label>
                  <textarea
                    id="override-atis"
                    className="textarea"
                    value={draftAtis}
                    onChange={(e) => setDraftAtis(e.target.value)}
                    placeholder="FRANKFURT INFO KILO 1050Z. DEP RWY 25C, ARR RWY 25L..."
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setDraftMetar('');
                    setDraftAtis('');
                    onManualOverride('', '');
                    setSubTab('brief');
                  }}
                >
                  Reset to Live
                </button>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={() => {
                    onManualOverride(draftMetar.trim(), draftAtis.trim());
                    setSubTab('brief');
                  }}
                >
                  Apply & Decode
                </button>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Airport Station Lookup</h2>
              <form onSubmit={handleProbe} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input mono"
                  style={{ width: 96, padding: '6px 10px', textTransform: 'uppercase' }}
                  maxLength={4}
                  value={probeIcao}
                  onChange={(e) => setProbeIcao(e.target.value.toUpperCase())}
                />
                <button type="submit" className="btn btn-sm btn-accent" disabled={probeLoading}>
                  <Search size={13} />
                  {probeLoading ? 'Fetching...' : 'Lookup'}
                </button>
              </form>
            </div>
            {probeResult && (
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                  <strong className="mono">{probeResult.icao}</strong> ({probeResult.sourceLabel}) —{' '}
                  {probeResult.note}
                </div>
                {probeResult.metar && (
                  <div className="raw-block">
                    [{decodeMetar(probeResult.metar).flightCategory}] {probeResult.metar}
                  </div>
                )}
                {probeResult.atisBroadcasts[0] && (
                  <div className="raw-block">{probeResult.atisBroadcasts[0].text}</div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
