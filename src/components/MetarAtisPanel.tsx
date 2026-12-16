import { useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Edit3,
  Info,
  Radio,
  RefreshCw,
  Wind,
} from 'lucide-react';
import type {
  DecodedAtis,
  DecodedMetar,
  WeatherAtisResult,
} from '../types/aviation';

interface MetarAtisPanelProps {
  title: string;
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
}

function flightCatBadgeClass(cat: DecodedMetar['flightCategory']): string {
  switch (cat) {
    case 'VFR':
      return 'badge-emerald';
    case 'MVFR':
      return 'badge-sky';
    case 'IFR':
      return 'badge-amber';
    case 'LIFR':
      return 'badge-crimson';
  }
}

export function MetarAtisPanel({
  title,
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
}: MetarAtisPanelProps) {
  const [selectedTokenIdx, setSelectedTokenIdx] = useState<number | null>(null);
  const [showAllTokens, setShowAllTokens] = useState(true);
  const [showManualEditor, setShowManualEditor] = useState(false);
  const [draftMetar, setDraftMetar] = useState(manualMetar);
  const [draftAtis, setDraftAtis] = useState(manualAtis);

  const selectedToken =
    selectedTokenIdx !== null && metar.tokens[selectedTokenIdx]
      ? metar.tokens[selectedTokenIdx]
      : null;

  const handleOpenEditor = () => {
    setDraftMetar(manualMetar || metar.raw);
    setDraftAtis(manualAtis || atis?.raw || '');
    setShowManualEditor((prev) => !prev);
  };

  const handleSaveManual = () => {
    onManualOverride(draftMetar.trim(), draftAtis.trim());
    setShowManualEditor(false);
  };

  const handleClearManual = () => {
    setDraftMetar('');
    setDraftAtis('');
    onManualOverride('', '');
    setShowManualEditor(false);
  };

  return (
    <section className="panel" aria-label={title}>
      <div className="panel-header">
        <div className="panel-title-group">
          <CloudRain size={17} color="#38bdf8" />
          <div>
            <h2 className="panel-title">
              {title} — <span className="mono">{icao}</span>{' '}
              <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>
                ({airportName}, Elev {elevationFt.toLocaleString()} ft)
              </span>
            </h2>
            <div className="panel-subtitle">
              Source: {weatherFeed?.sourceLabel || 'SimBrief OFP'} · Obs {metar.obsTimeZulu}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            Active RWY
            <input
              id={`${phase}-active-rwy`}
              className="input-field mono"
              style={{ width: 68, padding: '4px 8px', textTransform: 'uppercase' }}
              value={activeRunway}
              onChange={(e) => onActiveRunwayChange(e.target.value.toUpperCase())}
              placeholder="25C"
            />
          </label>
          <span className={`badge ${flightCatBadgeClass(metar.flightCategory)}`}>
            {metar.flightCategory}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleOpenEditor}
            title="Paste custom METAR or ATIS (e.g. from BeyondATC)"
          >
            <Edit3 size={13} />
            {manualMetar || manualAtis ? 'Manual Override Active' : 'Paste ATIS/METAR'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onRefresh}
            disabled={isLoading}
          >
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
            Refresh WX
          </button>
        </div>
      </div>

      <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Manual Override Drawer */}
        {showManualEditor && (
          <div
            style={{
              padding: 14,
              background: 'var(--bg-recessed)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent-sky)' }}>
              Manual / BeyondATC / Custom METAR & ATIS Override ({icao})
            </div>
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-field">
                <label className="form-label">Custom METAR</label>
                <textarea
                  className="textarea-field"
                  value={draftMetar}
                  onChange={(e) => setDraftMetar(e.target.value)}
                  placeholder="EDDF 161050Z 21014G23KT 4500 -RA BKN014 06/05 Q1008 NOSIG"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Custom ATIS Broadcast Text</label>
                <textarea
                  className="textarea-field"
                  value={draftAtis}
                  onChange={(e) => setDraftAtis(e.target.value)}
                  placeholder="FRANKFURT INFORMATION KILO 1050Z. DEP RWY 25C, ARR RWY 25L 25R. EXPECT ILS APPROACH. TRL 60. QNH 1008..."
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" onClick={handleClearManual}>
                Reset to Live Feed
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveManual}>
                Apply & Decode
              </button>
            </div>
          </div>
        )}

        {/* Source Status Note & Runway Mismatch Warning */}
        {atis?.runwayMismatchWarning && (
          <div className="alert-bar alert-warning">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Runway Discrepancy:</strong> {atis.runwayMismatchWarning}
            </div>
          </div>
        )}

        {weatherFeed?.note && (
          <div
            className={`alert-bar ${
              weatherFeed.status === 'live'
                ? 'alert-success'
                : weatherFeed.status === 'needs_key'
                ? 'alert-caution'
                : 'alert-info'
            }`}
          >
            <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{weatherFeed.note}</span>
          </div>
        )}

        {/* Key Weather Telemetry Strip */}
        <div className="grid-4">
          <div className="metric-box">
            <span className="metric-box-label">Surface Wind & RWY {activeRunway || '--'}</span>
            <span className="metric-box-value">{metar.windSummary}</span>
            <span className="metric-box-sub">
              {metar.windComponents ? (
                <>
                  {metar.windComponents.headwindKt >= 0
                    ? `HW ${metar.windComponents.headwindKt} kt`
                    : `TW ${Math.abs(metar.windComponents.headwindKt)} kt`}
                  {' · '}
                  X-Wind {metar.windComponents.crosswindKt} kt (
                  {metar.windComponents.crosswindSide})
                </>
              ) : (
                'Enter runway heading for wind components'
              )}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-box-label">Visibility & Weather</span>
            <span className="metric-box-value">{metar.visibilitySummary}</span>
            <span className="metric-box-sub">
              {metar.weatherPhenomena.length > 0
                ? metar.weatherPhenomena.join(', ')
                : metar.isCavok
                ? 'CAVOK — Clear skies & good vis'
                : 'No significant weather'}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-box-label">Clouds & Ceiling</span>
            <span className="metric-box-value">
              {metar.ceilingFt !== null
                ? `Ceiling ${metar.ceilingFt.toLocaleString()} ft`
                : metar.isCavok
                ? 'CAVOK'
                : 'No Ceiling'}
            </span>
            <span className="metric-box-sub">
              {metar.cloudLayers.length > 0
                ? metar.cloudLayers
                    .map((c) => `${c.code} ${c.baseFt !== null ? `${c.baseFt}ft` : ''}${c.type || ''}`)
                    .join(' · ')
                : 'No significant cloud reported'}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-box-label">QNH / Altimeter & Temp</span>
            <span className="metric-box-value">
              {metar.qnhHpa !== null ? `QNH ${metar.qnhHpa}` : 'QNH ----'}
              {metar.altimeterInHg !== null ? ` / ${metar.altimeterInHg.toFixed(2)}"` : ''}
            </span>
            <span className="metric-box-sub">
              {metar.temperatureC !== null
                ? `OAT ${metar.temperatureC}°C / DP ${metar.dewpointC ?? '--'}°C${
                    metar.icingRisk ? ' · ICING RISK' : ''
                  }`
                : 'Temp unavailable'}
            </span>
          </div>
        </div>

        {/* Operational Weather Highlights */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {metar.highlights.map((h, i) => (
            <div
              key={i}
              className={`alert-bar ${
                h.level === 'warning'
                  ? 'alert-warning'
                  : h.level === 'caution'
                  ? 'alert-caution'
                  : 'alert-info'
              }`}
            >
              <Wind size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{h.text}</span>
            </div>
          ))}
        </div>

        {/* Raw METAR + Interactive Token-by-Token Decoder */}
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <span className="meta-label">METAR Decoded Breakdown (Click any group to inspect)</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowAllTokens((v) => !v)}
            >
              {showAllTokens ? 'Compact View' : 'Show Full Line-by-Line Explanation'}
            </button>
          </div>

          <div className="raw-strip">{metar.raw || 'No METAR available.'}</div>

          <div className="metar-tokens-wrap">
            {metar.tokens.map((tok, idx) => (
              <button
                key={`${tok.raw}-${idx}`}
                type="button"
                onClick={() => setSelectedTokenIdx(selectedTokenIdx === idx ? null : idx)}
                className={`metar-token-btn ${selectedTokenIdx === idx ? 'selected' : ''} ${
                  tok.severity === 'caution'
                    ? 'sev-caution'
                    : tok.severity === 'warning'
                    ? 'sev-warning'
                    : ''
                }`}
              >
                <span className="token-raw">{tok.raw}</span>
                <span className="token-cat">{tok.label}</span>
              </button>
            ))}
          </div>

          {selectedToken && (
            <div className="token-explanation-box">
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-sky)' }}>
                <span className="mono">{selectedToken.raw}</span> — {selectedToken.label}
              </div>
              <div style={{ fontSize: 13, marginTop: 3, color: 'var(--text-primary)' }}>
                {selectedToken.explanation}
              </div>
            </div>
          )}

          {showAllTokens && metar.tokens.length > 0 && (
            <div className="token-explanation-list">
              {metar.tokens.map((tok, idx) => (
                <div key={`exp-${idx}`} className="token-row-item">
                  <span className="token-row-code">{tok.raw}</span>
                  <span className="token-row-desc">
                    <strong style={{ color: 'var(--text-primary)' }}>{tok.label}:</strong>{' '}
                    {tok.explanation}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ATIS Breakdown Card */}
        <div className="divider" />
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Radio size={15} color="#f59e0b" />
              <span className="meta-label" style={{ color: 'var(--text-primary)' }}>
                ATIS Broadcast Breakdown
              </span>
              {atis?.infoLetter && (
                <span className="badge badge-amber">
                  INFO {atis.infoLetter} · {atis.infoPhonetic}
                </span>
              )}
              {atis?.frequency && <span className="badge badge-neutral">{atis.frequency}</span>}
            </div>
            {atis && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {atis.callsign} ({atis.source})
              </span>
            )}
          </div>

          {atis ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-4">
                <div className="metric-box">
                  <span className="metric-box-label">ATIS Info & Time</span>
                  <span className="metric-box-value">
                    {atis.infoLetter ? `${atis.infoLetter} (${atis.infoPhonetic})` : 'Active'}
                  </span>
                  <span className="metric-box-sub">{atis.obsTimeZulu || 'Live broadcast'}</span>
                </div>
                <div className="metric-box">
                  <span className="metric-box-label">Active Runways</span>
                  <span className="metric-box-value">
                    {phase === 'departure'
                      ? atis.departureRunways.length
                        ? `DEP ${atis.departureRunways.join(', ')}`
                        : 'See ATIS text'
                      : atis.arrivalRunways.length
                      ? `ARR ${atis.arrivalRunways.join(', ')}`
                      : 'See ATIS text'}
                  </span>
                  <span className="metric-box-sub">
                    {phase === 'departure' && atis.arrivalRunways.length
                      ? `ARR: ${atis.arrivalRunways.join(', ')}`
                      : phase === 'arrival' && atis.departureRunways.length
                      ? `DEP: ${atis.departureRunways.join(', ')}`
                      : 'Parsed from broadcast'}
                  </span>
                </div>
                <div className="metric-box">
                  <span className="metric-box-label">Expected Approach</span>
                  <span className="metric-box-value">
                    {atis.expectedApproaches.length > 0
                      ? atis.expectedApproaches.join(' / ')
                      : 'Standard IFR'}
                  </span>
                  <span className="metric-box-sub">
                    {atis.transitionLevel ? `TRL ${atis.transitionLevel}` : 'Verify chart TRL'}
                  </span>
                </div>
                <div className="metric-box">
                  <span className="metric-box-label">ATIS Pressure</span>
                  <span className="metric-box-value">{atis.qnhText || 'Per METAR'}</span>
                  <span className="metric-box-sub">Cross-check standby altimeter</span>
                </div>
              </div>

              {atis.notices.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {atis.notices.map((notice, idx) => (
                    <span key={idx} className="badge badge-amber" style={{ textTransform: 'none' }}>
                      {notice}
                    </span>
                  ))}
                </div>
              )}

              <div className="raw-strip">{atis.raw}</div>
            </div>
          ) : (
            <div
              className="raw-strip"
              style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-sans)' }}
            >
              No live ATIS broadcast received for <strong className="mono">{icao}</strong> from{' '}
              <strong>{weatherFeed?.sourceLabel || 'selected source'}</strong>. You can switch sources
              in the header (Real World D-ATIS, VATSIM, IVAO, BeyondATC, SayIntentions.AI) or click{' '}
              <strong>Paste ATIS/METAR</strong> above to decode any ATIS text immediately.
            </div>
          )}
        </div>

        {/* TAF Strip if available */}
        {tafRaw && (
          <div>
            <span className="meta-label" style={{ display: 'block', marginBottom: 6 }}>
              Terminal Aerodrome Forecast (TAF)
            </span>
            <div className="raw-strip" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {tafRaw}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
