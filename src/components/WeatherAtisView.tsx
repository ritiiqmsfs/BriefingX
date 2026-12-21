import { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type {
  AppSettings,
  DecodedAtis,
  DecodedMetar,
  FlightPlan,
  WeatherAtisResult,
  WeatherSourceId,
} from '../types/aviation';
import { fetchWeatherAndAtis } from '../engine/apiClient';
import { decodeMetar } from '../engine/metarDecoder';
import { RunwayBriefingGraphic } from './RunwayBriefingGraphic';

interface WeatherAtisViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  icao: string;
  airportName: string;
  elevationFt: number;
  activeRunway: string;
  onActiveRunwayChange: (rwy: string) => void;
  metar: DecodedMetar;
  destMetarPreview?: DecodedMetar;
  atis: DecodedAtis | null;
  weatherFeed: WeatherAtisResult | null;
  tafRaw: string;
  isLoading: boolean;
  onRefresh: () => void;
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
    id: 'sayintentions',
    name: 'SayIntentions.AI',
    tag: 'WX API',
    desc: 'Official SayIntentions.AI Weather API using your Pilot API Key.',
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

function formatBufferMin(fuelVal: number, avgFlow: number): string {
  if (!avgFlow || avgFlow <= 0 || fuelVal <= 0) return '0 min';
  const min = Math.round((fuelVal / avgFlow) * 60);
  return `+${min} min`;
}

export function WeatherAtisView({
  phase,
  flight,
  icao,
  airportName,
  elevationFt,
  activeRunway,
  onActiveRunwayChange,
  metar,
  destMetarPreview,
  atis,
  weatherFeed,
  tafRaw,
  isLoading,
  onRefresh,
  settings,
  onSelectSource,
  onOpenSettings,
}: WeatherAtisViewProps) {
  const [subTab, setSubTab] = useState<'brief' | 'sources'>('brief');
  const [selectedTokIdx, setSelectedTokIdx] = useState<number | null>(null);
  const [showFullTable, setShowFullTable] = useState(false);
  const [showAllNotams, setShowAllNotams] = useState(false);
  const [probeIcao, setProbeIcao] = useState('KJFK');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<WeatherAtisResult | null>(null);

  const isDep = phase === 'departure';
  const airport = isDep ? flight.origin : flight.destination;
  const notams = airport.notams || [];
  const highNotamCount = notams.filter((n) => n.severity === 'high').length;
  const visibleNotams = showAllNotams ? notams : notams.slice(0, 3);
  const f = flight.fuel;
  const shortUnit = f.unit === 'kgs' ? 'KG' : 'LB';

  const selectedTok =
    selectedTokIdx !== null && metar.tokens[selectedTokIdx]
      ? metar.tokens[selectedTokIdx]
      : null;

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = probeIcao.trim().toUpperCase();
    if (!clean) return;
    setProbeLoading(true);
    try {
      const res = await fetchWeatherAndAtis({
        icao: clean,
        source: settings.weatherSource,
        sayIntentionsKey: settings.sayIntentionsApiKey,
        atisRelayKey: settings.atisRelayApiKey,
      });
      setProbeResult(res);
    } catch {
      // Ignore
    } finally {
      setProbeLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Clean Page Title Header */}
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep ? 'Weather, Runway & Fuel Buffer' : 'Destination Weather, ATIS & Runway'} —{' '}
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
          Runway, METAR & ATIS
        </button>
        <button
          type="button"
          className={`subtab ${subTab === 'sources' ? 'active' : ''}`}
          onClick={() => setSubTab('sources')}
        >
          Weather Sources & Lookup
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

          {/* Graphical Runway Briefing with Margins & True Meteorological Windbarb */}
          <RunwayBriefingGraphic
            key={`${flight.id}-${phase}-${activeRunway}`}
            phase={phase}
            flight={flight}
            activeRunway={activeRunway}
            metar={metar}
          />

          {/* Departure Extra Fuel & Time Buffer Strip (part of Weather, Condition & Fuel briefing step) */}
          {isDep && (
            <div className="split-4">
              <div className="grid-cell">
                <span className="k-label">Extra Fuel</span>
                <span
                  className="k-value"
                  style={{ color: f.extraFuel > 0 ? 'var(--ok)' : 'var(--text)' }}
                >
                  {f.extraFuel.toLocaleString()} {shortUnit}
                </span>
                <span className="k-note">
                  Time buffer: {formatBufferMin(f.extraFuel, f.avgFuelFlow)}
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">Contingency</span>
                <span className="k-value">
                  {f.contingencyFuel.toLocaleString()} {shortUnit}
                </span>
                <span className="k-note">
                  Route reserve ({formatBufferMin(f.contingencyFuel, f.avgFuelFlow)})
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">Block / Min T/O</span>
                <span className="k-value">
                  {f.blockFuel.toLocaleString()} {shortUnit}
                </span>
                <span className="k-note">
                  Min T/O {f.minTakeoffFuel.toLocaleString()} · Taxi {f.taxiFuel}
                </span>
              </div>
              <div className="grid-cell">
                <span className="k-label">Destination WX ({flight.destination.icao})</span>
                <span className="k-value">
                  {destMetarPreview ? destMetarPreview.flightCategory : 'OFP'}
                </span>
                <span
                  className="k-note"
                  style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {destMetarPreview
                    ? `${destMetarPreview.windSummary} · QNH ${destMetarPreview.qnhHpa ?? '--'}`
                    : 'Check Arrival phase'}
                </span>
              </div>
            </div>
          )}

          {/* 4-Cell Flat Weather Telemetry Band */}
          <div className="split-4">
            <div className="grid-cell">
              <span className="k-label">Visibility & WX</span>
              <span className="k-value">{metar.visibilitySummary}</span>
              <span className="k-note">
                {metar.weatherPhenomena.join(', ') || (metar.isCavok ? 'CAVOK' : 'No sig WX')}
              </span>
            </div>
            <div className="grid-cell">
              <span className="k-label">Clouds & Ceiling</span>
              <span className="k-value">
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
              <span className="k-value">
                {metar.qnhHpa ? `QNH ${metar.qnhHpa}` : '----'}
              </span>
              <span className="k-note">
                {metar.altimeterInHg ? `${metar.altimeterInHg.toFixed(2)} inHg` : 'Set below TA'}
              </span>
            </div>
            <div className="grid-cell">
              <span className="k-label">OAT / Dewpoint</span>
              <span className="k-value">
                {metar.temperatureC !== null
                  ? `${metar.temperatureC}° / ${metar.dewpointC ?? '--'}°C`
                  : '-- / --'}
              </span>
              <span className="k-note">
                {metar.icingRisk ? 'Anti-Ice advised' : 'No icing risk'}
              </span>
            </div>
          </div>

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
                    title={`${tok.label}: ${tok.explanation}`}
                    onClick={() => setSelectedTokIdx(selectedTokIdx === idx ? null : idx)}
                    className={`metar-tok ${selectedTokIdx === idx ? 'active' : ''} ${
                      tok.severity === 'caution'
                        ? 'sev-caution'
                        : tok.severity === 'warning'
                        ? 'sev-warning'
                        : ''
                    }`}
                  >
                    <span className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {tok.raw}
                    </span>
                    <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>{tok.label}</span>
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
                          <td className="mono" style={{ fontWeight: 600, color: 'var(--accent)' }}>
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

          {/* Streamlined ATIS Broadcast Panel (no redundant INFO repetition) */}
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
              <button type="button" className="btn btn-sm" onClick={() => setSubTab('sources')}>
                Switch Source
              </button>
            </div>

            {atis ? (
              <>
                <div
                  className="split-4"
                  style={{
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    border: 'none',
                    borderBottom: '1px solid var(--line)',
                    borderRadius: 0,
                  }}
                >
                  <div className="grid-cell">
                    <span className="k-label">ATIS Active Runways</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {isDep
                        ? atis.departureRunways.join(', ') || 'See ATIS'
                        : atis.arrivalRunways.join(', ') || 'See ATIS'}
                    </span>
                    <span className="k-note">
                      {atis.callsign} {atis.obsTimeZulu ? `· ${atis.obsTimeZulu}` : ''}
                    </span>
                  </div>
                  <div className="grid-cell">
                    <span className="k-label">Expected Approach / TRL</span>
                    <span className="k-value" style={{ fontSize: 15 }}>
                      {atis.expectedApproaches.join(' / ') || 'Standard IFR'}
                    </span>
                    <span className="k-note">
                      {atis.transitionLevel ? `TRL ${atis.transitionLevel}` : 'Verify chart TRL'}
                    </span>
                  </div>
                  <div className="grid-cell">
                    <span className="k-label">ATIS Altimeter</span>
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
                    `No live ATIS broadcast active for ${icao}. Switch to Weather Sources to select Real World, VATSIM, IVAO, or SayIntentions.AI.`}
                </div>
              </div>
            )}
          </section>

          {/* Compact Collapsible Airport NOTAMs & Dispatch Remarks (SimBrief OFP) */}
          {(notams.length > 0 || flight.remarks.length > 0) && (
            <section className="panel">
              <div className="panel-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 className="panel-bar-title">
                    Airport NOTAMs & Dispatch Remarks — {icao}
                  </h2>
                  {highNotamCount > 0 ? (
                    <span className="tag tag-danger">{highNotamCount} CRITICAL</span>
                  ) : notams.length > 0 ? (
                    <span className="tag tag-warn">{notams.length} NOTAM{notams.length === 1 ? '' : 'S'}</span>
                  ) : null}
                  {flight.remarks.length > 0 && (
                    <span className="tag tag-muted">
                      {flight.remarks.length} RMK
                    </span>
                  )}
                </div>
                {notams.length > 3 && (
                  <button
                    id="toggle-all-notams-btn"
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowAllNotams((v) => !v)}
                  >
                    {showAllNotams ? 'Show Top 3' : `Show All (${notams.length})`}
                  </button>
                )}
              </div>

              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {visibleNotams.length > 0 && (
                  <div className="notam-list">
                    {visibleNotams.map((notam) => (
                      <div key={notam.id} className="notam-row">
                        <div className="notam-head">
                          <span
                            className={`tag ${
                              notam.severity === 'high'
                                ? 'tag-danger'
                                : notam.severity === 'moderate'
                                ? 'tag-warn'
                                : 'tag-muted'
                            }`}
                          >
                            {notam.category}
                          </span>
                          <span className="mono" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>
                            {notam.id}
                          </span>
                        </div>
                        <div className="mono notam-text">{notam.headline}</div>
                      </div>
                    ))}
                  </div>
                )}

                {flight.remarks.length > 0 && (
                  <div className="field" style={{ gap: 5 }}>
                    <span className="field-label">Dispatcher Remarks</span>
                    <div className="raw-block" style={{ padding: '10px 12px', fontSize: 'var(--fs-xs)' }}>
                      {flight.remarks.join('\n')}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      ) : (
        /* Sub-Tab 2: Weather Sources (4 Clean Sources) + Station Lookup */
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
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 14, fontWeight: 600 }}>{src.name}</strong>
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
