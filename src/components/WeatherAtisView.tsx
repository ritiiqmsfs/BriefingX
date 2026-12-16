import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Compass,
  Edit3,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Wind,
} from 'lucide-react';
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
    tag: 'NOAA + D-ATIS',
    desc: 'Live AviationWeather.gov METAR/TAF + FAA SWIM D-ATIS (optional ATIS Relay key).',
  },
  {
    id: 'vatsim',
    name: 'VATSIM',
    tag: 'Live ATC',
    desc: 'Live VATSIM AFV ATIS stations + VATSIM METAR feed.',
  },
  {
    id: 'ivao',
    name: 'IVAO',
    tag: 'Live ATC',
    desc: 'Live IVAO Whazzup v2 active ATC ATIS + live METAR/TAF.',
  },
  {
    id: 'beyondatc',
    name: 'BeyondATC',
    tag: 'Log / Paste',
    desc: 'Matches BeyondATC weather pipeline + Windows Player.log scan + instant paste.',
  },
  {
    id: 'sayintentions',
    name: 'SayIntentions.AI',
    tag: 'WX API',
    desc: 'Direct SayIntentions.AI Weather API using your Pilot API Key.',
  },
  {
    id: 'manual',
    name: 'Manual',
    tag: 'Custom',
    desc: 'Use pasted METAR & ATIS text without overwriting from live networks.',
  },
];

function flightCatPill(cat: DecodedMetar['flightCategory']): string {
  switch (cat) {
    case 'VFR':
      return 'pill-ok';
    case 'MVFR':
      return 'pill-accent';
    case 'IFR':
      return 'pill-warn';
    case 'LIFR':
      return 'pill-danger';
  }
}

function RunwayWindCompass({
  runway,
  metar,
}: {
  runway: string;
  metar: DecodedMetar;
}) {
  const rwyHeading = metar.windComponents?.runwayHeading ?? 0;
  const windDeg = typeof metar.windDirDeg === 'number' ? metar.windDirDeg : null;
  const hasWind = windDeg !== null && (metar.windSpeedKt ?? 0) > 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <svg
        width="132"
        height="132"
        viewBox="0 0 140 140"
        role="img"
        aria-label={`Runway ${runway} wind diagram`}
        style={{ flexShrink: 0 }}
      >
        <circle
          cx="70"
          cy="70"
          r="58"
          fill="var(--bg-subtle)"
          stroke="var(--border-default)"
          strokeWidth="1.5"
        />
        <circle
          cx="70"
          cy="70"
          r="42"
          fill="none"
          stroke="var(--border-light)"
          strokeDasharray="3 4"
        />
        {/* Cardinal labels */}
        <text x="70" y="22" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-muted)">
          N
        </text>
        <text x="70" y="125" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-muted)">
          S
        </text>
        <text x="122" y="74" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-muted)">
          E
        </text>
        <text x="18" y="74" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-muted)">
          W
        </text>

        {/* Oriented Runway Strip */}
        <g transform={`rotate(${rwyHeading} 70 70)`}>
          <rect
            x="63"
            y="30"
            width="14"
            height="80"
            rx="3"
            fill="var(--text-primary)"
            opacity="0.88"
          />
          <line
            x1="70"
            y1="38"
            x2="70"
            y2="102"
            stroke="var(--bg-surface)"
            strokeWidth="1.5"
            strokeDasharray="5 5"
          />
          {/* Takeoff / Approach direction triangle */}
          <polygon points="70,22 65,30 75,30" fill="var(--accent)" />
        </g>

        {/* Wind vector arrow pointing FROM wind direction toward center */}
        {hasWind && (
          <g transform={`rotate(${windDeg} 70 70)`}>
            <line
              x1="70"
              y1="14"
              x2="70"
              y2="46"
              stroke="var(--warn)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <polygon points="70,52 64,42 76,42" fill="var(--warn)" />
          </g>
        )}
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
        <div>
          <div className="stat-label">Surface Wind</div>
          <div className="stat-value" style={{ fontSize: 17 }}>
            {metar.windSummary}
          </div>
        </div>
        {metar.windComponents ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span
              className={`pill ${
                metar.windComponents.headwindKt < -5 ? 'pill-danger' : 'pill-ok'
              }`}
            >
              {metar.windComponents.headwindKt >= 0
                ? `Headwind ${metar.windComponents.headwindKt} kt`
                : `Tailwind ${Math.abs(metar.windComponents.headwindKt)} kt`}
            </span>
            <span
              className={`pill ${
                metar.windComponents.crosswindKt >= 15
                  ? 'pill-danger'
                  : metar.windComponents.crosswindKt >= 10
                  ? 'pill-warn'
                  : 'pill-muted'
              }`}
            >
              {metar.windComponents.crosswindSide} X-Wind {metar.windComponents.crosswindKt} kt
            </span>
          </div>
        ) : (
          <div className="stat-sub">Set active runway to calculate wind components.</div>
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
  const [subMode, setSubMode] = useState<'brief' | 'sources'>('brief');
  const [selectedTokenIdx, setSelectedTokenIdx] = useState<number | null>(null);
  const [showFullTable, setShowFullTable] = useState(false);
  const [draftMetar, setDraftMetar] = useState(manualMetar);
  const [draftAtis, setDraftAtis] = useState(manualAtis);

  // Station probe inside sources sub-view
  const [probeIcao, setProbeIcao] = useState('KJFK');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeResult, setProbeResult] = useState<WeatherAtisResult | null>(null);

  const selectedToken =
    selectedTokenIdx !== null && metar.tokens[selectedTokenIdx]
      ? metar.tokens[selectedTokenIdx]
      : null;

  const handleOpenSources = () => {
    setDraftMetar(manualMetar || metar.raw);
    setDraftAtis(manualAtis || atis?.raw || '');
    setSubMode('sources');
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Clean Sub-Header Controls */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="segmented" style={{ width: 320, maxWidth: '100%' }}>
          <button
            type="button"
            className={subMode === 'brief' ? 'active' : ''}
            onClick={() => setSubMode('brief')}
          >
            <CloudRain size={14} />
            METAR & ATIS ({icao})
          </button>
          <button
            type="button"
            className={subMode === 'sources' ? 'active' : ''}
            onClick={handleOpenSources}
          >
            <Radio size={14} />
            Sources & Override
          </button>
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
              placeholder="25C"
            />
          </div>
          <span className={`pill ${flightCatPill(metar.flightCategory)}`}>
            {metar.flightCategory}
          </span>
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={isLoading}>
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {subMode === 'brief' ? (
        <>
          {/* Alerts (Runway mismatch or operational weather highlights) */}
          {atis?.runwayMismatchWarning && (
            <div className="callout callout-danger">
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Runway Discrepancy:</strong> {atis.runwayMismatchWarning}
              </div>
            </div>
          )}

          {/* Hero Visual Card: Wind Rose + Key Conditions */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  <Wind size={17} color="var(--accent)" />
                  <span className="mono">{icao}</span> — {airportName}
                </h2>
                <div className="card-desc">
                  Elev {elevationFt.toLocaleString()} ft · Obs {metar.obsTimeZulu} · Source:{' '}
                  {weatherFeed?.sourceLabel || 'SimBrief OFP'}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={handleOpenSources}>
                <Edit3 size={13} />
                Switch Source / Paste ATIS
              </button>
            </div>

            <div className="card-body">
              <div className="grid-2" style={{ alignItems: 'center' }}>
                <RunwayWindCompass runway={activeRunway} metar={metar} />

                <div className="grid-2" style={{ gap: 12 }}>
                  <div className="stat-tile">
                    <span className="stat-label">Visibility & Weather</span>
                    <span className="stat-value" style={{ fontSize: 15 }}>
                      {metar.visibilitySummary}
                    </span>
                    <span className="stat-sub">
                      {metar.weatherPhenomena.length > 0
                        ? metar.weatherPhenomena.join(', ')
                        : metar.isCavok
                        ? 'CAVOK'
                        : 'No significant WX'}
                    </span>
                  </div>

                  <div className="stat-tile">
                    <span className="stat-label">Clouds & Ceiling</span>
                    <span className="stat-value" style={{ fontSize: 15 }}>
                      {metar.ceilingFt !== null
                        ? `${metar.ceilingFt.toLocaleString()} ft`
                        : metar.isCavok
                        ? 'CAVOK'
                        : 'No Ceiling'}
                    </span>
                    <span className="stat-sub">
                      {metar.cloudLayers.length > 0
                        ? metar.cloudLayers
                            .map((c) => `${c.code} ${c.baseFt ?? ''}${c.type || ''}`)
                            .join(' · ')
                        : 'Clear / NSC'}
                    </span>
                  </div>

                  <div className="stat-tile">
                    <span className="stat-label">QNH / Altimeter</span>
                    <span className="stat-value" style={{ fontSize: 15 }}>
                      {metar.qnhHpa !== null ? `${metar.qnhHpa} hPa` : '----'}
                    </span>
                    <span className="stat-sub">
                      {metar.altimeterInHg !== null
                        ? `${metar.altimeterInHg.toFixed(2)} inHg`
                        : 'Set below TA'}
                    </span>
                  </div>

                  <div className="stat-tile">
                    <span className="stat-label">Temp / Dewpoint</span>
                    <span className="stat-value" style={{ fontSize: 15 }}>
                      {metar.temperatureC !== null
                        ? `${metar.temperatureC}° / ${metar.dewpointC ?? '--'}°C`
                        : '-- / --'}
                    </span>
                    <span className="stat-sub">
                      {metar.icingRisk ? 'Engine Anti-Ice advised' : 'No icing risk'}
                    </span>
                  </div>
                </div>
              </div>

              {metar.highlights.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {metar.highlights.map((h, i) => (
                    <div
                      key={i}
                      className={`callout ${
                        h.level === 'warning'
                          ? 'callout-danger'
                          : h.level === 'caution'
                          ? 'callout-warn'
                          : 'callout-info'
                      }`}
                    >
                      <Compass size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{h.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Interactive METAR Decoder Card */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Interactive METAR Decoder</h2>
                <div className="card-desc">
                  Click any code group below for its plain-English aviation explanation
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowFullTable((v) => !v)}
              >
                {showFullTable ? 'Hide Full Breakdown' : 'Show Full Table'}
              </button>
            </div>

            <div className="card-body">
              <div className="code-strip">{metar.raw || 'No METAR data loaded.'}</div>

              <div className="token-strip">
                {metar.tokens.map((tok, idx) => (
                  <button
                    key={`${tok.raw}-${idx}`}
                    type="button"
                    onClick={() => setSelectedTokenIdx(selectedTokenIdx === idx ? null : idx)}
                    className={`token-chip ${selectedTokenIdx === idx ? 'selected' : ''} ${
                      tok.severity === 'caution'
                        ? 'sev-caution'
                        : tok.severity === 'warning'
                        ? 'sev-warning'
                        : ''
                    }`}
                  >
                    <span className="token-chip-raw">{tok.raw}</span>
                    <span className="token-chip-cat">{tok.label}</span>
                  </button>
                ))}
              </div>

              {selectedToken && (
                <div className="callout callout-info">
                  <div>
                    <strong className="mono">{selectedToken.raw}</strong> —{' '}
                    <strong>{selectedToken.label}:</strong> {selectedToken.explanation}
                  </div>
                </div>
              )}

              {showFullTable && metar.tokens.length > 0 && (
                <div className="table-wrap">
                  <table className="efb-table">
                    <thead>
                      <tr>
                        <th style={{ width: 130 }}>Code</th>
                        <th style={{ width: 160 }}>Element</th>
                        <th>Plain-English Meaning</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metar.tokens.map((tok, idx) => (
                        <tr key={idx}>
                          <td className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                            {tok.raw}
                          </td>
                          <td style={{ fontWeight: 600 }}>{tok.label}</td>
                          <td style={{ color: 'var(--text-secondary)' }}>{tok.explanation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tafRaw && (
                <div className="field">
                  <span className="field-label">Terminal Aerodrome Forecast (TAF)</span>
                  <div className="code-strip" style={{ fontSize: 12 }}>
                    {tafRaw}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ATIS Broadcast Card */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  <Radio size={17} color="var(--warn)" />
                  ATIS Breakdown
                  {atis?.infoLetter && (
                    <span className="pill pill-warn">
                      INFO {atis.infoLetter} · {atis.infoPhonetic}
                    </span>
                  )}
                </h2>
                <div className="card-desc">
                  {atis
                    ? `${atis.callsign} (${atis.source})${atis.frequency ? ` · ${atis.frequency}` : ''}`
                    : weatherFeed?.note || 'No live ATIS broadcast active on selected source'}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={handleOpenSources}>
                <Edit3 size={13} />
                Paste ATIS
              </button>
            </div>

            <div className="card-body">
              {atis ? (
                <>
                  <div className="grid-4">
                    <div className="stat-tile">
                      <span className="stat-label">Information</span>
                      <span className="stat-value" style={{ fontSize: 15 }}>
                        {atis.infoLetter ? `${atis.infoLetter} (${atis.infoPhonetic})` : 'Active'}
                      </span>
                      <span className="stat-sub">{atis.obsTimeZulu || 'Live'}</span>
                    </div>
                    <div className="stat-tile">
                      <span className="stat-label">Active Runways</span>
                      <span className="stat-value" style={{ fontSize: 15 }}>
                        {phase === 'departure'
                          ? atis.departureRunways.join(', ') || 'See text'
                          : atis.arrivalRunways.join(', ') || 'See text'}
                      </span>
                      <span className="stat-sub">Parsed from ATIS</span>
                    </div>
                    <div className="stat-tile">
                      <span className="stat-label">Expected Approach</span>
                      <span className="stat-value" style={{ fontSize: 15 }}>
                        {atis.expectedApproaches.join(' / ') || 'Standard IFR'}
                      </span>
                      <span className="stat-sub">
                        {atis.transitionLevel ? `TRL ${atis.transitionLevel}` : 'Verify chart TRL'}
                      </span>
                    </div>
                    <div className="stat-tile">
                      <span className="stat-label">Pressure</span>
                      <span className="stat-value" style={{ fontSize: 15 }}>
                        {atis.qnhText || 'Per METAR'}
                      </span>
                      <span className="stat-sub">Cross-check altimeters</span>
                    </div>
                  </div>

                  {atis.notices.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {atis.notices.map((n, i) => (
                        <span key={i} className="pill pill-warn">
                          {n}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="code-strip">{atis.raw}</div>
                </>
              ) : (
                <div className="callout callout-info">
                  <span>
                    No live ATIS broadcast received for <strong className="mono">{icao}</strong> from{' '}
                    <strong>{weatherFeed?.sourceLabel || 'selected source'}</strong>. Switch to{' '}
                    <strong>Sources & Override</strong> above to pick VATSIM, IVAO, SayIntentions.AI,
                    or paste BeyondATC / manual ATIS text directly.
                  </span>
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        /* Sub-Mode 2: Switchable Weather Sources + Manual Paste + Station Probe */
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Select Weather & ATIS Network Source</h2>
                <div className="card-desc">
                  Applies immediately to both Departure and Arrival briefings
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
                <Settings size={13} />
                API Keys & Log Paths
              </button>
            </div>

            <div className="card-body">
              <div className="source-pill-grid">
                {SOURCES.map((src) => {
                  const active = settings.weatherSource === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      className={`source-btn ${active ? 'active' : ''}`}
                      onClick={() => onSelectSource(src.id)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 13.5 }}>{src.name}</strong>
                        {active ? (
                          <span className="pill pill-accent">
                            <CheckCircle2 size={11} /> Active
                          </span>
                        ) : (
                          <span className="pill pill-muted">{src.tag}</span>
                        )}
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {src.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Manual / BeyondATC Paste Override */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Manual / BeyondATC Override for <span className="mono">{icao}</span>
                </h2>
                <div className="card-desc">
                  Paste any raw METAR or ATIS text to decode and include in your spoken briefing
                </div>
              </div>
            </div>

            <div className="card-body">
              <div className="grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="override-metar-box">
                    Custom METAR
                  </label>
                  <textarea
                    id="override-metar-box"
                    className="textarea"
                    value={draftMetar}
                    onChange={(e) => setDraftMetar(e.target.value)}
                    placeholder="EDDF 161050Z 21014G23KT 4500 -RA BKN014 06/05 Q1008 NOSIG"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="override-atis-box">
                    Custom ATIS Text
                  </label>
                  <textarea
                    id="override-atis-box"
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
                    setSubMode('brief');
                  }}
                >
                  Reset to Live Feed
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onManualOverride(draftMetar.trim(), draftAtis.trim());
                    setSubMode('brief');
                  }}
                >
                  Apply & Decode
                </button>
              </div>
            </div>
          </section>

          {/* Quick Station Tester */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Quick Airport Lookup</h2>
                <div className="card-desc">
                  Test live METAR & ATIS for any 4-letter ICAO on your selected source
                </div>
              </div>
              <form onSubmit={handleProbe} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input mono"
                  style={{ width: 96, textTransform: 'uppercase' }}
                  maxLength={4}
                  value={probeIcao}
                  onChange={(e) => setProbeIcao(e.target.value.toUpperCase())}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={probeLoading}>
                  <Search size={13} />
                  {probeLoading ? 'Fetching...' : 'Lookup'}
                </button>
              </form>
            </div>

            {probeResult && (
              <div className="card-body">
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  <strong className="mono">{probeResult.icao}</strong> ({probeResult.sourceLabel}):{' '}
                  {probeResult.note}
                </div>
                {probeResult.metar && (
                  <div className="code-strip">
                    <strong>[{decodeMetar(probeResult.metar).flightCategory}]</strong>{' '}
                    {probeResult.metar}
                  </div>
                )}
                {probeResult.atisBroadcasts[0] && (
                  <div className="code-strip">{probeResult.atisBroadcasts[0].text}</div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
