import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { FlightPlan } from '../types/aviation';

interface WeightsFuelViewProps {
  flight: FlightPlan;
}

function padR(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
}

function padL(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : ' '.repeat(len - str.length) + str;
}

function formatFuelTime(fuelVal: number, avgFlow: number): string {
  if (!avgFlow || avgFlow <= 0 || fuelVal <= 0) return '0000';
  const totalMin = Math.round((fuelVal / avgFlow) * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;
}

export function WeightsFuelView({ flight }: WeightsFuelViewProps) {
  const [viewMode, setViewMode] = useState<'paper' | 'mcdu'>('paper');
  const [mcduPage, setMcduPage] = useState<'initb' | 'load'>('initb');
  const [copied, setCopied] = useState(false);

  const w = flight.weights;
  const f = flight.fuel;
  const u = w.unit.toUpperCase();
  const shortUnit = w.unit === 'kgs' ? 'KG' : 'LB';

  // Derived airline loadsheet figures
  const stats = useMemo(() => {
    const paxWeightTotal = w.paxCount * w.paxWeightEach;
    const compartmentsTotal = w.bagWeightTotal + w.cargoWeight;
    const takeoffFuel = Math.max(0, f.blockFuel - f.taxiFuel);
    const zfwMargin = w.maxZfw - w.estZfw;
    const towMargin = w.maxTow - w.estTow;
    const ldwMargin = w.maxLdw - w.estLdw;

    const minMargin = Math.min(zfwMargin, towMargin, ldwMargin);
    const limiting =
      minMargin === zfwMargin ? 'ZFW' : minMargin === ldwMargin ? 'LDW' : 'TOW';

    // Realistic %MAC CG estimation based on payload & fuel ratio
    const payloadRatio = w.maxZfw > w.oew ? (w.estZfw - w.oew) / (w.maxZfw - w.oew) : 0.7;
    const zfwCg = Math.round((25.5 + payloadRatio * 4.2) * 10) / 10;
    const towCg = Math.round((zfwCg - 0.6) * 10) / 10;
    const trimDeg = Math.round((28.0 - towCg) * 0.35 * 10) / 10;
    const trimLabel =
      trimDeg >= 0 ? `UP ${Math.abs(trimDeg).toFixed(1)}` : `DN ${Math.abs(trimDeg).toFixed(1)}`;

    const minDiversion = f.alternateFuel + f.finalReserveFuel;
    const holdingMargin = f.estLandingFuel - minDiversion;
    const contPct = f.tripFuel > 0 ? ((f.contingencyFuel / f.tripFuel) * 100).toFixed(1) : '5.0';

    const now = new Date();
    const dateStr = now
      .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })
      .replace(/\s+/g, '')
      .toUpperCase();
    const timeStr = `${String(now.getUTCHours()).padStart(2, '0')}${String(
      now.getUTCMinutes()
    ).padStart(2, '0')}Z`;

    return {
      paxWeightTotal,
      compartmentsTotal,
      takeoffFuel,
      zfwMargin,
      towMargin,
      ldwMargin,
      minMargin,
      limiting,
      zfwCg,
      towCg,
      trimLabel,
      minDiversion,
      holdingMargin,
      contPct,
      dateStr,
      timeStr,
    };
  }, [w, f]);

  // Authentic ACARS / Loadmaster plaintext block for paper sheet & clipboard copy
  const paperLines = useMemo(() => {
    const line = '--------------------------------------------------------------';
    const dbl = '==============================================================';
    return [
      dbl,
      `LOADSHEET              FINAL             EDNO 01   OPS DISPATCH`,
      dbl,
      `FROM/TO   FLIGHT    A/C REG   TYPE   AIRAC   DATE       TIME`,
      `${padR(`${flight.origin.icao}/${flight.destination.icao}`, 10)}${padR(
        flight.callsign,
        10
      )}${padR(flight.registration, 10)}${padR(flight.aircraftIcao, 7)}${padR(
        flight.airac,
        8
      )}${padR(stats.dateStr, 11)}${stats.timeStr}`,
      line,
      `WEIGHT DISTRIBUTION (${shortUnit})`,
      `LOAD IN COMPARTMENTS .... ${padL(String(stats.compartmentsTotal), 7)}   BAGS ${w.bagWeightTotal} / CGO ${w.cargoWeight}`,
      `PASSENGER / CABIN BAG ... ${padL(String(stats.paxWeightTotal), 7)}   PAX ${w.paxCount} (${w.paxWeightEach}${shortUnit}/EA) · ${w.bagCount} BAGS`,
      `TOTAL TRAFFIC LOAD ...... ${padL(String(w.payloadTotal), 7)}`,
      `DRY OPERATING WEIGHT .... ${padL(String(w.oew), 7)}`,
      line,
      `ZERO FUEL WEIGHT ACTUAL   ${padL(String(w.estZfw), 7)}   MAX ${padL(
        String(w.maxZfw),
        7
      )}   [${stats.zfwMargin >= 0 ? '+' : ''}${stats.zfwMargin}]`,
      `TAKE OFF FUEL ........... ${padL(String(stats.takeoffFuel), 7)}   BLOCK ${f.blockFuel} / TAXI ${f.taxiFuel}`,
      `TAKE OFF WEIGHT ACTUAL    ${padL(String(w.estTow), 7)}   MAX ${padL(
        String(w.maxTow),
        7
      )}   [${stats.towMargin >= 0 ? '+' : ''}${stats.towMargin}]`,
      `TRIP FUEL ............... ${padL(String(f.tripFuel), 7)}   CONT ${f.contingencyFuel} / EXTRA ${f.extraFuel}`,
      `LANDING WEIGHT ACTUAL     ${padL(String(w.estLdw), 7)}   MAX ${padL(
        String(w.maxLdw),
        7
      )}   [${stats.ldwMargin >= 0 ? '+' : ''}${stats.ldwMargin}]`,
      line,
      `UNDERLOAD BEFORE LMC .... ${padL(String(stats.minMargin), 7)}   LIMITING: ${stats.limiting}`,
      `BALANCE & TRIM .......... MACZFW ${stats.zfwCg.toFixed(1)}%   MACTOW ${stats.towCg.toFixed(1)}%   THS ${stats.trimLabel}`,
      `ALTN ${flight.alternate?.icao || 'NONE'} FUEL ${f.alternateFuel} · FINRES ${f.finalReserveFuel} · EST LDG FUEL ${f.estLandingFuel}`,
      dbl,
    ].join('\n');
  }, [flight, w, f, stats, shortUnit]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(paperLines);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  // Tonnes formatting for Airbus/Boeing MCDU (e.g. 62118 kg -> 62.1, or 168480 lb -> 168.5)
  const toK = (val: number) => (val / 1000).toFixed(1);
  const totalFuel = Math.max(1, f.blockFuel);
  const fuelSegments = [
    { label: 'Trip', value: f.tripFuel, color: '#00c4d4' },
    { label: 'Cont', value: f.contingencyFuel, color: '#38bdf8' },
    { label: 'Altn', value: f.alternateFuel, color: '#f59e0b' },
    { label: 'FinRes', value: f.finalReserveFuel, color: '#f43f5e' },
    { label: 'Extra+Taxi', value: f.extraFuel + f.taxiFuel, color: '#22c55e' },
  ];

  // CG marker X position inside SVG envelope (16% .. 40% MAC -> x 36 .. 244)
  const cgToX = (mac: number) => Math.max(40, Math.min(240, 36 + ((mac - 16) / 24) * 208));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">Loadsheet — Weight, Balance & Fuel</h1>
          <div className="section-sub">
            {flight.callsign} · {flight.aircraftName} ({flight.registration}) · {w.paxCount} PAX · Units {u}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="subtabs" style={{ borderBottom: 'none' }}>
            <button
              id="loadsheet-mode-paper"
              type="button"
              className={`subtab ${viewMode === 'paper' ? 'active' : ''}`}
              onClick={() => setViewMode('paper')}
            >
              Loadmaster Paper
            </button>
            <button
              id="loadsheet-mode-mcdu"
              type="button"
              className={`subtab ${viewMode === 'mcdu' ? 'active' : ''}`}
              onClick={() => setViewMode('mcdu')}
            >
              MCDU Display
            </button>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy ACARS'}
          </button>
        </div>
      </div>

      {viewMode === 'paper' ? (
        /* Authentic Loadmaster / ACARS Paper Dispatch Loadsheet */
        <div className="split-2" style={{ gridTemplateColumns: 'minmax(0, 1.55fr) minmax(280px, 1fr)', alignItems: 'start' }}>
          <section
            aria-label="Loadmaster Paper Loadsheet"
            style={{
              background: '#f7f5ee',
              color: '#171a20',
              border: '1px solid #d5d0c3',
              borderRadius: '2px',
              boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            {/* Thermal Paper Perforation Strip Top */}
            <div
              style={{
                height: 8,
                background:
                  'repeating-linear-gradient(90deg, #d8d3c5 0 8px, transparent 8px 14px)',
                opacity: 0.7,
              }}
            />

            <div style={{ padding: '22px 24px 24px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 14,
                  borderBottom: '2px solid #171a20',
                  paddingBottom: 10,
                }}
              >
                <div>
                  <div
                    className="mono"
                    style={{ fontSize: 15, fontWeight: 700, letterSpacing: '0.08em' }}
                  >
                    ACARS / LOADMASTER FINAL LOADSHEET
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: '#555c68', marginTop: 2 }}>
                    BRIEFINGX DISPATCH · ALL WEIGHTS IN {u}
                  </div>
                </div>
                <div
                  className="mono"
                  style={{
                    border: '2px solid #15803d',
                    color: '#15803d',
                    padding: '3px 9px',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    transform: 'rotate(-2deg)',
                  }}
                >
                  {stats.minMargin >= 0 ? 'APPROVED · IN LIMITS' : 'CHECK WEIGHT LIMITS'}
                </div>
              </div>

              <pre
                className="mono"
                style={{
                  margin: 0,
                  fontSize: 12,
                  lineHeight: 1.62,
                  whiteSpace: 'pre',
                  overflowX: 'auto',
                  color: '#171a20',
                }}
              >
                {paperLines}
              </pre>

              {/* LMC (Last Minute Changes) Dispatch Box */}
              <div
                className="mono"
                style={{
                  marginTop: 18,
                  borderTop: '1px dashed #9ca3af',
                  paddingTop: 12,
                  fontSize: 11,
                  color: '#374151',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  LMC — LAST MINUTE CHANGES (MAX +/- 500 {shortUnit} WITHOUT RE-ISSUE)
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr 1fr',
                    gap: 8,
                    borderBottom: '1px solid #cbd5e1',
                    paddingBottom: 4,
                    fontWeight: 700,
                  }}
                >
                  <span>DEST</span>
                  <span>SPEC</span>
                  <span>CL/CPT</span>
                  <span>+/- WT</span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr 1fr',
                    gap: 8,
                    padding: '7px 0',
                    borderBottom: '1px dotted #cbd5e1',
                    color: '#6b7280',
                  }}
                >
                  <span>{flight.destination.icao}</span>
                  <span>NIL</span>
                  <span>—</span>
                  <span>0 {shortUnit}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 12,
                    fontSize: 10.5,
                    color: '#4b5563',
                  }}
                >
                  <span>PREPARED BY: SIMBRIEF / LOAD CONTROL</span>
                  <span>CAPTAIN ACCEPTANCE: _______________</span>
                </div>
              </div>
            </div>
          </section>

          {/* Right Column: CG Trim Envelope + Weight Margins */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">CG / MAC Trim Envelope</h2>
                <span className="tag tag-accent">THS {stats.trimLabel}</span>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <svg
                  viewBox="0 0 280 148"
                  width="100%"
                  role="img"
                  aria-label="Center of Gravity MAC trim envelope"
                  style={{
                    background: 'var(--bg-inset)',
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--radius)',
                    display: 'block',
                  }}
                >
                  {/* Envelope Polygon */}
                  <polygon
                    points="64,122 86,28 214,28 226,122"
                    fill="var(--accent-dim)"
                    stroke="var(--accent)"
                    strokeWidth="1.5"
                  />
                  {/* Grid ticks */}
                  {[20, 25, 30, 35].map((mac) => {
                    const x = cgToX(mac);
                    return (
                      <g key={mac}>
                        <line x1={x} y1="22" x2={x} y2="122" stroke="var(--line)" strokeDasharray="2 3" />
                        <text
                          x={x}
                          y="138"
                          textAnchor="middle"
                          fontSize="9.5"
                          fontFamily="var(--font-mono)"
                          fill="var(--text-3)"
                        >
                          {mac}%
                        </text>
                      </g>
                    );
                  })}

                  {/* ZFW CG Point */}
                  <circle cx={cgToX(stats.zfwCg)} cy="84" r="5" fill="#22c55e" stroke="#ffffff" strokeWidth="1.5" />
                  <text
                    x={cgToX(stats.zfwCg) + 9}
                    y="88"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                    fontWeight="700"
                    fill="#22c55e"
                  >
                    ZFW {stats.zfwCg.toFixed(1)}%
                  </text>

                  {/* TOW CG Point */}
                  <circle cx={cgToX(stats.towCg)} cy="48" r="5" fill="#00c4d4" stroke="#ffffff" strokeWidth="1.5" />
                  <text
                    x={cgToX(stats.towCg) + 9}
                    y="52"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                    fontWeight="700"
                    fill="#00c4d4"
                  >
                    TOW {stats.towCg.toFixed(1)}%
                  </text>

                  {/* Burn line from TOW to ZFW */}
                  <line
                    x1={cgToX(stats.towCg)}
                    y1="48"
                    x2={cgToX(stats.zfwCg)}
                    y2="84"
                    stroke="var(--text-2)"
                    strokeWidth="1.2"
                    strokeDasharray="3 2"
                  />
                </svg>

                <div className="split-2" style={{ gap: 10 }}>
                  <div className="info-box" style={{ padding: '10px 12px' }}>
                    <div className="k-label">MACZFW / MACTOW</div>
                    <div style={{ fontWeight: 600, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                      {stats.zfwCg.toFixed(1)}% / {stats.towCg.toFixed(1)}%
                    </div>
                  </div>
                  <div className="info-box" style={{ padding: '10px 12px' }}>
                    <div className="k-label">Underload ({stats.limiting})</div>
                    <div
                      style={{
                        fontWeight: 600,
                        marginTop: 2,
                        fontVariantNumeric: 'tabular-nums',
                        color: stats.minMargin < 0 ? 'var(--danger)' : 'var(--ok)',
                      }}
                    >
                      {stats.minMargin >= 0 ? '+' : ''}
                      {stats.minMargin.toLocaleString()} {shortUnit}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Structural Margin Bars */}
            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">Structural Margins</h2>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { label: 'ZFW', act: w.estZfw, max: w.maxZfw },
                  { label: 'TOW', act: w.estTow, max: w.maxTow },
                  { label: 'LDW', act: w.estLdw, max: w.maxLdw },
                ].map((item) => {
                  const pct = item.max > 0 ? Math.min(100, Math.round((item.act / item.max) * 100)) : 0;
                  const over = item.act > item.max;
                  return (
                    <div key={item.label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                        <strong>{item.label}</strong>
                        <span style={{ color: 'var(--text-2)' }}>
                          {item.act.toLocaleString()} / {item.max.toLocaleString()} ({pct}%)
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: over ? 'var(--danger)' : pct > 94 ? 'var(--warn)' : 'var(--ok)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* Authentic Airbus/Boeing Cockpit MCDU Screen */
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 560px) minmax(0, 1fr)',
            gap: 22,
            alignItems: 'start',
          }}
        >
          <section
            aria-label="MCDU Weight and Fuel Display"
            style={{
              background: '#1c222d',
              border: '2px solid #2e3848',
              borderRadius: '8px',
              padding: '18px 14px',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 12px 32px rgba(0,0,0,0.4)',
            }}
          >
            {/* MCDU Bezel Top */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
                padding: '0 8px',
              }}
            >
              <span className="mono" style={{ fontSize: 11, color: '#8b99ae', letterSpacing: '0.1em' }}>
                MCDU 1 · {flight.aircraftIcao}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setMcduPage('initb')}
                  className="mono"
                  style={{
                    padding: '3px 9px',
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 3,
                    cursor: 'pointer',
                    background: mcduPage === 'initb' ? '#00c4d4' : '#11161f',
                    color: mcduPage === 'initb' ? '#061217' : '#94a3b8',
                    border: '1px solid #334155',
                  }}
                >
                  INIT B
                </button>
                <button
                  type="button"
                  onClick={() => setMcduPage('load')}
                  className="mono"
                  style={{
                    padding: '3px 9px',
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 3,
                    cursor: 'pointer',
                    background: mcduPage === 'load' ? '#00c4d4' : '#11161f',
                    color: mcduPage === 'load' ? '#061217' : '#94a3b8',
                    border: '1px solid #334155',
                  }}
                >
                  AOC LOAD
                </button>
              </div>
            </div>

            {/* CRT Screen + LSK Side Columns */}
            <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr 28px', gap: 8, alignItems: 'stretch' }}>
              {/* Left LSK Buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', paddingTop: 28, paddingBottom: 24 }}>
                {[1, 2, 3, 4, 5, 6].map((k) => (
                  <div
                    key={`l-${k}`}
                    style={{
                      height: 16,
                      background: '#0f131a',
                      border: '1px solid #3c4759',
                      borderRadius: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span style={{ width: 12, height: 2, background: '#94a3b8' }} />
                  </div>
                ))}
              </div>

              {/* Black CRT Avionics Display */}
              <div
                className="mono"
                style={{
                  background: '#070a0f',
                  border: '2px solid #0d131d',
                  borderRadius: 4,
                  padding: '14px 16px',
                  color: '#f8fafc',
                  fontSize: 13.5,
                  lineHeight: 1.35,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {/* Page Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                  <span style={{ color: '#ffffff' }}>
                    {mcduPage === 'initb' ? 'INIT FUEL PREDICTION' : 'AOC FINAL LOADSHEET'}
                  </span>
                  <span style={{ color: '#94a3b8' }}>{mcduPage === 'initb' ? '1/2 →' : '← 2/2'}</span>
                </div>

                {mcduPage === 'initb' ? (
                  <>
                    <McduRow
                      lLabel="TAXI"
                      lVal={toK(f.taxiFuel)}
                      lColor="#00e5ff"
                      rLabel="ZFW / ZFWCG"
                      rVal={`${toK(w.estZfw)} / ${stats.zfwCg.toFixed(1)}`}
                      rColor="#00e5ff"
                    />
                    <McduRow
                      lLabel="TRIP / TIME"
                      lVal={`${toK(f.tripFuel)} / ${formatFuelTime(f.tripFuel, f.avgFuelFlow)}`}
                      lColor="#22c55e"
                      rLabel="BLOCK"
                      rVal={toK(f.blockFuel)}
                      rColor="#00e5ff"
                    />
                    <McduRow
                      lLabel="RTE RSV / %"
                      lVal={`${toK(f.contingencyFuel)} / ${stats.contPct}`}
                      lColor="#00e5ff"
                      rLabel="TOW / LW"
                      rVal={`${toK(w.estTow)} / ${toK(w.estLdw)}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel={`ALTN ${flight.alternate?.icao || '----'} / TIME`}
                      lVal={`${toK(f.alternateFuel)} / ${formatFuelTime(f.alternateFuel, f.avgFuelFlow)}`}
                      lColor="#22c55e"
                      rLabel="MACTOW / THS"
                      rVal={`${stats.towCg.toFixed(1)}% / ${stats.trimLabel}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel="FINAL / TIME"
                      lVal={`${toK(f.finalReserveFuel)} / ${formatFuelTime(f.finalReserveFuel, f.avgFuelFlow)}`}
                      lColor="#00e5ff"
                      rLabel="EXTRA / TIME"
                      rVal={`${toK(f.extraFuel)} / ${formatFuelTime(f.extraFuel, f.avgFuelFlow)}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel="MIN DEST FOB"
                      lVal={toK(stats.minDiversion)}
                      lColor="#f59e0b"
                      rLabel="EST LDG FOB"
                      rVal={toK(f.estLandingFuel)}
                      rColor="#22c55e"
                    />
                  </>
                ) : (
                  <>
                    <McduRow
                      lLabel="FLT NBR"
                      lVal={flight.callsign}
                      lColor="#22c55e"
                      rLabel="FROM / TO"
                      rVal={`${flight.origin.icao}/${flight.destination.icao}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel="PAX TTL"
                      lVal={`${w.paxCount} PAX`}
                      lColor="#00e5ff"
                      rLabel="PAX WT"
                      rVal={`${stats.paxWeightTotal} ${shortUnit}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel="BAGS"
                      lVal={`${w.bagCount} PCS / ${w.bagWeightTotal}`}
                      lColor="#00e5ff"
                      rLabel="CARGO"
                      rVal={`${w.cargoWeight} ${shortUnit}`}
                      rColor="#00e5ff"
                    />
                    <McduRow
                      lLabel="PAYLOAD"
                      lVal={`${w.payloadTotal} ${shortUnit}`}
                      lColor="#22c55e"
                      rLabel="DOW / OEW"
                      rVal={`${w.oew} ${shortUnit}`}
                      rColor="#22c55e"
                    />
                    <McduRow
                      lLabel="MAX ZFW / TOW"
                      lVal={`${toK(w.maxZfw)} / ${toK(w.maxTow)}`}
                      lColor="#94a3b8"
                      rLabel="MAX LDW"
                      rVal={toK(w.maxLdw)}
                      rColor="#94a3b8"
                    />
                    <McduRow
                      lLabel="UNDERLOAD"
                      lVal={`${stats.minMargin} ${shortUnit}`}
                      lColor={stats.minMargin >= 0 ? '#22c55e' : '#f43f5e'}
                      rLabel="LIMITING"
                      rVal={stats.limiting}
                      rColor="#f59e0b"
                    />
                  </>
                )}

                {/* MCDU Scratchpad Line */}
                <div
                  style={{
                    borderTop: '1px solid #1e293b',
                    paddingTop: 8,
                    fontSize: 12,
                    color: stats.minMargin >= 0 ? '#f59e0b' : '#f43f5e',
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>
                    {stats.minMargin >= 0
                      ? 'LOADSHEET ACCEPTED · UNITS ' + shortUnit + ' x1000'
                      : 'CHECK WEIGHT — EXCEEDS STRUCTURAL LIMIT'}
                  </span>
                  <span>↓↑</span>
                </div>
              </div>

              {/* Right LSK Buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', paddingTop: 28, paddingBottom: 24 }}>
                {[1, 2, 3, 4, 5, 6].map((k) => (
                  <div
                    key={`r-${k}`}
                    style={{
                      height: 16,
                      background: '#0f131a',
                      border: '1px solid #3c4759',
                      borderRadius: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span style={{ width: 12, height: 2, background: '#94a3b8' }} />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* MCDU Companion Operational Legend */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">FMS / MCDU Entry Summary</h2>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
                  <span style={{ color: 'var(--text-2)' }}>ZFW / ZFWCG (INIT B 1R)</span>
                  <strong style={{ color: 'var(--accent)', fontWeight: 600 }}>
                    {toK(w.estZfw)} / {stats.zfwCg.toFixed(1)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
                  <span style={{ color: 'var(--text-2)' }}>BLOCK FUEL (INIT B 2R)</span>
                  <strong style={{ color: 'var(--accent)', fontWeight: 600 }}>
                    {toK(f.blockFuel)} ({f.blockFuel.toLocaleString()} {shortUnit})
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
                  <span style={{ color: 'var(--text-2)' }}>THS TRIM SETTING</span>
                  <strong style={{ fontWeight: 600 }}>{stats.trimLabel}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-2)' }}>HOLDING FUEL MARGIN</span>
                  <strong
                    style={{ fontWeight: 600, color: stats.holdingMargin >= 0 ? 'var(--ok)' : 'var(--danger)' }}
                  >
                    {stats.holdingMargin >= 0 ? '+' : ''}
                    {stats.holdingMargin.toLocaleString()} {shortUnit}
                  </strong>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Compact Fuel Allocation Ribbon below both modes */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            Fuel Allocation — Block {f.blockFuel.toLocaleString()} {shortUnit}
          </h2>
          <span className={`tag ${stats.holdingMargin >= 0 ? 'tag-ok' : 'tag-danger'}`}>
            Holding Margin {stats.holdingMargin >= 0 ? '+' : ''}
            {stats.holdingMargin.toLocaleString()} {shortUnit}
          </span>
        </div>
        <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="fuel-ribbon">
            {fuelSegments.map((seg) => {
              const pct = (seg.value / totalFuel) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={seg.label}
                  title={`${seg.label}: ${seg.value.toLocaleString()} ${shortUnit}`}
                  style={{ width: `${pct}%`, background: seg.color }}
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
            {fuelSegments.map((seg) => (
              <div key={seg.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: seg.color }} />
                <span style={{ color: 'var(--text-2)' }}>{seg.label}:</span>
                <strong style={{ fontWeight: 600 }}>
                  {seg.value.toLocaleString()} {shortUnit}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function McduRow({
  lLabel,
  lVal,
  lColor,
  rLabel,
  rVal,
  rColor,
}: {
  lLabel: string;
  lVal: string;
  lColor: string;
  rLabel: string;
  rVal: string;
  rColor: string;
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
      <div>
        <div style={{ fontSize: 10, color: '#94a3b8', letterSpacing: '0.04em' }}>{lLabel}</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: lColor }}>{lVal}</div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: 10, color: '#94a3b8', letterSpacing: '0.04em' }}>{rLabel}</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: rColor }}>{rVal}</div>
      </div>
    </div>
  );
}
