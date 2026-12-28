import { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { FlightPlan } from '../types/aviation';
import { copyTextToClipboard } from '../engine/apiClient';
import {
  computeAircraftBalance,
  type ComputedBalanceResult,
} from '../engine/aircraftProfiles';

interface WeightsFuelViewProps {
  phase?: 'departure' | 'arrival';
  flight: FlightPlan;
}

function padR(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length);
}

function padL(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : ' '.repeat(len - str.length) + str;
}

function signedNum(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toLocaleString()}`;
}

export function WeightsFuelView({ phase = 'departure', flight }: WeightsFuelViewProps) {
  const [copiedAcars, setCopiedAcars] = useState(false);
  const [copiedChipId, setCopiedChipId] = useState<string | null>(null);

  // Optional Last Minute Changes (LMC) — reset cleanly on flight switch via key={flight.id}
  const [lmcPaxDelta, setLmcPaxDelta] = useState(0);
  const [lmcCargoDelta, setLmcCargoDelta] = useState(0);

  const w = flight.weights;
  const f = flight.fuel;
  const u = w.unit.toUpperCase();
  const shortUnit = w.unit === 'kgs' ? 'KG' : 'LB';

  // Derived airline loadsheet + aircraft-specific CG envelope & trim figures
  const stats = useMemo(() => {
    const lmcPaxWeight = lmcPaxDelta * w.paxWeightEach;
    const lmcTotalWeight = lmcPaxWeight + lmcCargoDelta;

    const effPaxCount = Math.max(0, w.paxCount + lmcPaxDelta);
    const paxWeightTotal = Math.max(0, w.paxCount * w.paxWeightEach + lmcPaxWeight);
    const effCargoWeight = Math.max(0, w.cargoWeight + lmcCargoDelta);
    const compartmentsTotal = w.bagWeightTotal + effCargoWeight;
    const effPayload = Math.max(0, w.payloadTotal + lmcTotalWeight);

    const effZfw = Math.max(w.oew, w.estZfw + lmcTotalWeight);
    const effTow = Math.max(effZfw, w.estTow + lmcTotalWeight);
    const effLdw = Math.max(effZfw, w.estLdw + lmcTotalWeight);

    const takeoffFuel = Math.max(0, f.blockFuel - f.taxiFuel);
    const zfwMargin = w.maxZfw - effZfw;
    const towMargin = w.maxTow - effTow;
    const ldwMargin = w.maxLdw - effLdw;

    const minMargin = Math.min(zfwMargin, towMargin, ldwMargin);
    const limiting =
      minMargin === zfwMargin ? 'ZFW' : minMargin === ldwMargin ? 'LDW' : 'TOW';

    const balance = computeAircraftBalance({
      aircraftIcao: flight.aircraftIcao,
      unit: w.unit,
      oew: w.oew,
      effZfw,
      maxZfw: w.maxZfw,
      effTow,
      maxTow: w.maxTow,
    });

    const minDiversion = f.alternateFuel + f.finalReserveFuel;
    const holdingMargin = f.estLandingFuel - minDiversion;

    const parsedDate = new Date(flight.generatedAt);
    const validDate = Number.isNaN(parsedDate.getTime()) ? new Date(0) : parsedDate;
    const dateStr = validDate
      .toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      })
      .replace(/\s+/g, '')
      .toUpperCase();
    const timeStr = `${String(validDate.getUTCHours()).padStart(2, '0')}${String(
      validDate.getUTCMinutes()
    ).padStart(2, '0')}Z`;

    return {
      balance,
      lmcPaxWeight,
      lmcTotalWeight,
      lmcExceedsThreshold: Math.abs(lmcTotalWeight) > balance.lmcMaxAllowed,
      effPaxCount,
      paxWeightTotal,
      effCargoWeight,
      compartmentsTotal,
      effPayload,
      effZfw,
      effTow,
      effLdw,
      takeoffFuel,
      zfwMargin,
      towMargin,
      ldwMargin,
      minMargin,
      limiting,
      zfwCg: balance.zfwCg,
      towCg: balance.towCg,
      trimLabel: balance.trimLabel,
      trimCompact: balance.trimCompact,
      trimShortTitle: balance.trimShortTitle,
      minDiversion,
      holdingMargin,
      dateStr,
      timeStr,
    };
  }, [w, f, flight.aircraftIcao, flight.generatedAt, lmcPaxDelta, lmcCargoDelta]);

  const isBoeing = stats.balance.profile.avionicsStyle === 'boeing_cdu';

  // Clean ACARS plaintext dispatch loadsheet for Copy ACARS
  const acarsText = useMemo(() => {
    const line = '--------------------------------------------------------------';
    const dbl = '==============================================================';
    const lmcSummary =
      stats.lmcTotalWeight === 0
        ? 'NIL'
        : `PAX ${lmcPaxDelta >= 0 ? '+' : ''}${lmcPaxDelta} / CGO ${lmcCargoDelta >= 0 ? '+' : ''}${lmcCargoDelta}${shortUnit} (NET ${stats.lmcTotalWeight >= 0 ? '+' : ''}${stats.lmcTotalWeight}${shortUnit})`;

    return [
      dbl,
      `FINAL LOADSHEET        ${flight.callsign}        ${stats.dateStr} ${stats.timeStr}`,
      dbl,
      `FROM/TO   A/C REG   TYPE   PAX   BAGS/CGO          PAYLOAD`,
      `${padR(`${flight.origin.icao}/${flight.destination.icao}`, 10)}${padR(
        flight.registration,
        10
      )}${padR(flight.aircraftIcao, 7)}${padR(String(stats.effPaxCount), 6)}${padR(
        `${w.bagWeightTotal}/${stats.effCargoWeight}`,
        18
      )}${stats.effPayload} ${shortUnit}`,
      line,
      `ZFW  ACTUAL ${padL(String(stats.effZfw), 7)}   MAX ${padL(String(w.maxZfw), 7)}   [${signedNum(stats.zfwMargin)}]`,
      `TOW  ACTUAL ${padL(String(stats.effTow), 7)}   MAX ${padL(String(w.maxTow), 7)}   [${signedNum(stats.towMargin)}]`,
      `LDW  ACTUAL ${padL(String(stats.effLdw), 7)}   MAX ${padL(String(w.maxLdw), 7)}   [${signedNum(stats.ldwMargin)}]`,
      line,
      `UNDERLOAD: ${signedNum(stats.minMargin)} ${shortUnit} (${stats.limiting})   LMC: ${lmcSummary}`,
      `BALANCE:   MACZFW ${stats.zfwCg.toFixed(1)}%   MACTOW ${stats.towCg.toFixed(1)}%   ${isBoeing ? 'STAB TRIM' : 'THS'} ${stats.trimLabel}`,
      `FUEL:      BLOCK ${f.blockFuel} · TRIP ${f.tripFuel} · ALTN ${f.alternateFuel} · FINRES ${f.finalReserveFuel} ${shortUnit}`,
      dbl,
    ].join('\n');
  }, [flight, w, f, stats, shortUnit, lmcPaxDelta, lmcCargoDelta, isBoeing]);

  const toK = (val: number) => (val / 1000).toFixed(1);

  const handleCopyAcars = async () => {
    const ok = await copyTextToClipboard(acarsText);
    if (ok) {
      setCopiedAcars(true);
      window.setTimeout(() => setCopiedAcars(false), 2200);
    }
  };

  const handleCopyChip = async (value: string, chipId: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedChipId(chipId);
      window.setTimeout(() => {
        setCopiedChipId((curr) => (curr === chipId ? null : curr));
      }, 1600);
    }
  };

  const totalFuel = Math.max(1, f.blockFuel);
  const fuelSegments = [
    { label: 'Trip', value: f.tripFuel, color: '#00c4d4' },
    { label: 'Cont', value: f.contingencyFuel, color: '#38bdf8' },
    { label: 'Altn', value: f.alternateFuel, color: '#f59e0b' },
    { label: 'FinRes', value: f.finalReserveFuel, color: '#f43f5e' },
    { label: 'Extra+Taxi', value: f.extraFuel + f.taxiFuel, color: '#22c55e' },
  ];

  const quickFmsItems = isBoeing
    ? [
        {
          id: 'zfw',
          label: 'ZFW',
          hint: 'PERF INIT · 3L',
          value: toK(stats.effZfw),
          display: `${toK(stats.effZfw)} (${stats.effZfw.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'reserves',
          label: 'RESERVES (ALTN + FINRES)',
          hint: 'PERF INIT · 4L',
          value: toK(stats.minDiversion),
          display: `${toK(stats.minDiversion)} (${stats.minDiversion.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'block',
          label: 'BLOCK FUEL',
          hint: 'PLAN / FUEL',
          value: toK(f.blockFuel),
          display: `${toK(f.blockFuel)} (${f.blockFuel.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'trim',
          label: 'CG %MAC / STAB TRIM',
          hint: 'TAKEOFF REF',
          value: `${stats.towCg.toFixed(1)}/${stats.trimCompact}`,
          display: `${stats.towCg.toFixed(1)}% · ${stats.trimLabel}`,
        },
      ]
    : [
        {
          id: 'zfw',
          label: 'ZFW / ZFWCG',
          hint: 'INIT B · 1R',
          value: `${toK(stats.effZfw)}/${stats.zfwCg.toFixed(1)}`,
          display: `${toK(stats.effZfw)} / ${stats.zfwCg.toFixed(1)}%`,
        },
        {
          id: 'block',
          label: 'BLOCK FUEL',
          hint: 'INIT B · 2R',
          value: toK(f.blockFuel),
          display: `${toK(f.blockFuel)} (${f.blockFuel.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'tow',
          label: 'TOW / LDW',
          hint: 'INIT B · 3R',
          value: `${toK(stats.effTow)}/${toK(stats.effLdw)}`,
          display: `${toK(stats.effTow)} / ${toK(stats.effLdw)}`,
        },
        {
          id: 'trim',
          label: 'TAKEOFF CG / THS',
          hint: 'PERF T/O',
          value: `${stats.towCg.toFixed(1)}/${stats.trimCompact}`,
          display: `${stats.towCg.toFixed(1)}% · ${stats.trimLabel}`,
        },
      ];

  const hasLmc = lmcPaxDelta !== 0 || lmcCargoDelta !== 0;
  const isArr = phase === 'arrival';
  const holdingMin =
    f.avgFuelFlow > 0 && stats.holdingMargin > 0
      ? Math.round((stats.holdingMargin / f.avgFuelFlow) * 60)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isArr
              ? `Landing Weight, Fuel & Loadsheet — ${flight.destination.icao}`
              : 'Final Loadsheet — Weight, Balance & Fuel'}
          </h1>
          <div className="section-sub">
            {flight.callsign} · {flight.aircraftName} ({flight.registration}) ·{' '}
            {stats.balance.profile.label} · Units {u}
          </div>
        </div>

        <button
          id="btn-copy-acars"
          type="button"
          className="btn btn-sm"
          onClick={handleCopyAcars}
        >
          {copiedAcars ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
          {copiedAcars ? 'Copied ACARS' : 'Copy ACARS'}
        </button>
      </div>

      {/* Arrival Mode: Compact Landing Weight vs MLW & Holding/Diversion Fuel Strip */}
      {isArr && (
        <section className="panel" aria-label="Arrival Landing Weight and Fuel Decision">
          <div className="panel-bar">
            <span className="panel-bar-title">
              Arrival Landing Weight &amp; Fuel Decision — {flight.destination.icao}
            </span>
            <span
              className={`tag ${
                stats.ldwMargin < 0 || stats.holdingMargin < 0 ? 'tag-danger' : 'tag-ok'
              }`}
            >
              {stats.ldwMargin < 0
                ? 'OVER MLW'
                : stats.holdingMargin < 0
                ? 'BELOW MIN DIV'
                : 'WITHIN LIMITS'}
            </span>
          </div>
          <div className="split-4" style={{ border: 'none', borderRadius: 0 }}>
            <div className="grid-cell">
              <span className="k-label">Est. Landing Weight</span>
              <span
                className="k-value"
                style={{ color: stats.ldwMargin < 0 ? 'var(--danger)' : 'var(--accent)' }}
              >
                {stats.effLdw.toLocaleString()} {shortUnit}
              </span>
              <span className="k-note">
                MLW {w.maxLdw.toLocaleString()} ({signedNum(stats.ldwMargin)} margin)
              </span>
            </div>
            <div className="grid-cell">
              <span className="k-label">Est. Landing Fuel</span>
              <span className="k-value">
                {f.estLandingFuel.toLocaleString()} {shortUnit}
              </span>
              <span className="k-note">
                Block {f.blockFuel.toLocaleString()} − Trip {f.tripFuel.toLocaleString()}
              </span>
            </div>
            <div className="grid-cell">
              <span className="k-label">Min Diversion Fuel</span>
              <span className="k-value">
                {stats.minDiversion.toLocaleString()} {shortUnit}
              </span>
              <span className="k-note">
                ALTN {f.alternateFuel.toLocaleString()} + FINRES {f.finalReserveFuel.toLocaleString()}
                {flight.alternate ? ` (${flight.alternate.icao})` : ''}
              </span>
            </div>
            <div className="grid-cell">
              <span className="k-label">Extra / Holding Fuel &amp; Time</span>
              <span
                className="k-value"
                style={{
                  color:
                    stats.holdingMargin < 0
                      ? 'var(--danger)'
                      : stats.holdingMargin < 500
                      ? 'var(--warn)'
                      : 'var(--ok)',
                }}
              >
                {signedNum(stats.holdingMargin)} {shortUnit}
              </span>
              <span className="k-note">
                {holdingMin > 0 ? `+${holdingMin} min holding buffer` : 'No holding margin'}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Main Split: Lean Final Loadsheet (Left) + CG Envelope & Quick FMS Copy (Right) */}
      <div className="ls-layout">
        <section className="ls-paper" aria-label="Final Loadsheet">
          <div className="ls-perforation" />

          <div className="ls-paper-body">
            {/* Compact Header */}
            <div className="ls-header">
              <div>
                <div className="ls-doc-title">FINAL LOADSHEET</div>
                <div className="ls-doc-sub">
                  {flight.origin.icao}/{flight.destination.icao} · {flight.callsign} ·{' '}
                  {flight.registration} ({flight.aircraftIcao}) · {stats.timeStr}
                </div>
              </div>
              <span className={`ls-stamp ${stats.minMargin < 0 ? 'overweight' : ''}`}>
                {stats.minMargin >= 0 ? 'IN LIMITS' : 'OVERWEIGHT'}
              </span>
            </div>

            {/* Lean 4-Cell Load Summary Strip */}
            <div className="ls-load-strip">
              <div>
                <span className="ls-cell-k">PAX</span>
                <span className="ls-cell-v">{stats.effPaxCount} PAX</span>
                <span className="ls-cell-sub">
                  {stats.paxWeightTotal.toLocaleString()} {shortUnit}
                </span>
              </div>
              <div>
                <span className="ls-cell-k">BAGS / CARGO</span>
                <span className="ls-cell-v">
                  {stats.compartmentsTotal.toLocaleString()} {shortUnit}
                </span>
                <span className="ls-cell-sub">
                  {w.bagCount} bags · {stats.effCargoWeight.toLocaleString()} cgo
                </span>
              </div>
              <div>
                <span className="ls-cell-k">DOW / OEW</span>
                <span className="ls-cell-v">
                  {w.oew.toLocaleString()} {shortUnit}
                </span>
                <span className="ls-cell-sub">Dry operating wt</span>
              </div>
              <div>
                <span className="ls-cell-k">PAYLOAD</span>
                <span className="ls-cell-v">
                  {stats.effPayload.toLocaleString()} {shortUnit}
                </span>
                <span className="ls-cell-sub">Total traffic load</span>
              </div>
            </div>

            {/* Essential 3-Row Structural Weight Table (ZFW / TOW / LDW only) */}
            <div className="ls-table-wrap">
              <table className="ls-weight-table">
                <thead>
                  <tr>
                    <th>Weight ({shortUnit})</th>
                    <th>Actual</th>
                    <th>Max Limit</th>
                    <th>Margin</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="is-major">
                    <td>ZERO FUEL WEIGHT (ZFW)</td>
                    <td>{stats.effZfw.toLocaleString()}</td>
                    <td>{w.maxZfw.toLocaleString()}</td>
                    <td style={{ color: stats.zfwMargin >= 0 ? '#15803d' : '#b91c1c' }}>
                      {signedNum(stats.zfwMargin)}
                    </td>
                    <td>
                      <span className={stats.zfwMargin >= 0 ? 'ls-pill-ok' : 'ls-pill-over'}>
                        {stats.zfwMargin >= 0 ? 'OK' : 'OVER'}
                      </span>
                    </td>
                  </tr>
                  <tr className="is-major">
                    <td>TAKEOFF WEIGHT (TOW)</td>
                    <td>{stats.effTow.toLocaleString()}</td>
                    <td>{w.maxTow.toLocaleString()}</td>
                    <td style={{ color: stats.towMargin >= 0 ? '#15803d' : '#b91c1c' }}>
                      {signedNum(stats.towMargin)}
                    </td>
                    <td>
                      <span className={stats.towMargin >= 0 ? 'ls-pill-ok' : 'ls-pill-over'}>
                        {stats.towMargin >= 0 ? 'OK' : 'OVER'}
                      </span>
                    </td>
                  </tr>
                  <tr className="is-major">
                    <td>LANDING WEIGHT (LDW)</td>
                    <td>{stats.effLdw.toLocaleString()}</td>
                    <td>{w.maxLdw.toLocaleString()}</td>
                    <td style={{ color: stats.ldwMargin >= 0 ? '#15803d' : '#b91c1c' }}>
                      {signedNum(stats.ldwMargin)}
                    </td>
                    <td>
                      <span className={stats.ldwMargin >= 0 ? 'ls-pill-ok' : 'ls-pill-over'}>
                        {stats.ldwMargin >= 0 ? 'OK' : 'OVER'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Compact 3-Cell Underload, CG & Trim Strip */}
            <div className="ls-summary-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <div className="ls-summary-cell">
                <span className="ls-cell-k">UNDERLOAD ({stats.limiting})</span>
                <span
                  className="ls-cell-v"
                  style={{ color: stats.minMargin >= 0 ? '#15803d' : '#b91c1c' }}
                >
                  {signedNum(stats.minMargin)} {shortUnit}
                </span>
              </div>
              <div className="ls-summary-cell">
                <span className="ls-cell-k">MACZFW / MACTOW</span>
                <span className="ls-cell-v">
                  {stats.zfwCg.toFixed(1)}% / {stats.towCg.toFixed(1)}%
                </span>
              </div>
              <div className="ls-summary-cell">
                <span className="ls-cell-k">{stats.trimShortTitle}</span>
                <span className="ls-cell-v">{stats.trimLabel}</span>
              </div>
            </div>

            {/* Compact Interactive LMC Bar */}
            <div className="ls-lmc-box">
              <div className="ls-lmc-head">
                <span className="ls-lmc-title">
                  LMC (MAX ±{stats.balance.lmcMaxAllowed.toLocaleString()} {shortUnit}):{' '}
                  {hasLmc
                    ? `${signedNum(stats.lmcTotalWeight)} ${shortUnit}`
                    : 'NIL'}
                </span>
                <div className="ls-lmc-actions">
                  <button
                    type="button"
                    className="ls-lmc-btn"
                    onClick={() => setLmcPaxDelta((v) => v - 1)}
                  >
                    −1 PAX
                  </button>
                  <button
                    type="button"
                    className="ls-lmc-btn"
                    onClick={() => setLmcPaxDelta((v) => v + 1)}
                  >
                    +1 PAX
                  </button>
                  <button
                    type="button"
                    className="ls-lmc-btn"
                    onClick={() => setLmcCargoDelta((v) => v + stats.balance.cargoStep)}
                  >
                    +{stats.balance.cargoStep} CGO
                  </button>
                  {hasLmc && (
                    <button
                      type="button"
                      className="ls-lmc-btn reset"
                      onClick={() => {
                        setLmcPaxDelta(0);
                        setLmcCargoDelta(0);
                      }}
                    >
                      <RotateCcw size={10} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                      NIL
                    </button>
                  )}
                </div>
              </div>

              {hasLmc && (
                <div style={{ fontSize: 11, color: '#252d3a' }}>
                  {lmcPaxDelta !== 0 && (
                    <span>
                      PAX {lmcPaxDelta > 0 ? `+${lmcPaxDelta}` : lmcPaxDelta} ({signedNum(stats.lmcPaxWeight)} {shortUnit})
                    </span>
                  )}
                  {lmcPaxDelta !== 0 && lmcCargoDelta !== 0 && ' · '}
                  {lmcCargoDelta !== 0 && (
                    <span>
                      CARGO {signedNum(lmcCargoDelta)} {shortUnit}
                    </span>
                  )}
                </div>
              )}

              {stats.lmcExceedsThreshold && (
                <div style={{ fontSize: 10.5, fontWeight: 700, color: '#b91c1c' }}>
                  LMC EXCEEDS ±{stats.balance.lmcMaxAllowed.toLocaleString()} {shortUnit} — REVISED LOADSHEET REQUIRED
                </div>
              )}
            </div>
          </div>

          <div className="ls-perforation bottom" />
        </section>

        {/* Right Companion Column: Aircraft-Specific CG Envelope + Quick FMS Entry Copy */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <CgEnvelopeCard
            balance={stats.balance}
            oew={w.oew}
            maxZfw={w.maxZfw}
            maxTow={w.maxTow}
            shortUnit={shortUnit}
          />

          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">
                {isBoeing ? 'Quick Boeing FMS Copy' : 'Quick FMS Entry Copy'}
              </h2>
              <span className="k-label">Click to copy</span>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {quickFmsItems.map((item) => {
                const isCopied = copiedChipId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="fms-copy-row"
                    onClick={() => handleCopyChip(item.value, item.id)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: 1,
                      }}
                    >
                      <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>{item.label}</span>
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3)' }}>{item.hint}</span>
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <strong className="mono" style={{ fontSize: 'var(--fs-sm)', color: 'var(--accent)' }}>
                        {item.display}
                      </strong>
                      {isCopied ? (
                        <Check size={14} color="var(--ok)" />
                      ) : (
                        <Copy size={13} color="var(--text-3)" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Compact Fuel Allocation Ribbon */}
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
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 18,
              fontSize: 'var(--fs-sm)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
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

function CgEnvelopeCard({
  balance,
  oew,
  maxZfw,
  maxTow,
  shortUnit,
}: {
  balance: ComputedBalanceResult;
  oew: number;
  maxZfw: number;
  maxTow: number;
  shortUnit: string;
}) {
  const { profile, zfwCg, towCg, zfwWeightNorm, towWeightNorm, trimLabel, withinEnvelope } = balance;
  const isBoeing = profile.avionicsStyle === 'boeing_cdu';

  const plotLeft = 44;
  const plotRight = 266;
  const plotTop = 20;
  const plotBottom = 122;

  const macSpan = Math.max(1, profile.macAxisMax - profile.macAxisMin);
  const macToX = (mac: number) =>
    Math.max(
      plotLeft + 2,
      Math.min(plotRight - 2, plotLeft + ((mac - profile.macAxisMin) / macSpan) * (plotRight - plotLeft))
    );
  const weightToY = (norm: number) =>
    Math.max(
      plotTop - 4,
      Math.min(plotBottom, plotBottom - Math.max(0, Math.min(1.04, norm)) * (plotBottom - plotTop))
    );

  const polygonPoints = profile.envelope
    .map((pt) => `${macToX(pt.mac).toFixed(1)},${weightToY(pt.weightNorm).toFixed(1)}`)
    .join(' ');

  const zfwX = macToX(zfwCg);
  const zfwY = weightToY(zfwWeightNorm);
  const towX = macToX(towCg);
  const towY = weightToY(towWeightNorm);

  const mzfwNorm = maxTow > oew ? Math.max(0.15, Math.min(0.92, (maxZfw - oew) / (maxTow - oew))) : 0.65;
  const mzfwY = weightToY(mzfwNorm);

  const labelAlignLeft = Math.max(zfwX, towX) > 178;
  const tooClose = Math.abs(towY - zfwY) < 16;
  const towLabelY = tooClose ? Math.min(towY, zfwY) - 5 : towY + 3.5;
  const zfwLabelY = tooClose ? Math.max(towY, zfwY) + 12 : zfwY + 3.5;
  const envelopeStroke = isBoeing ? '#f472b6' : 'var(--accent)';
  const envelopeFill = isBoeing ? 'rgba(244, 114, 182, 0.12)' : 'var(--accent-dim)';
  const towColor = isBoeing ? '#f472b6' : '#00c4d4';
  const formatWtK = (wt: number) => `${Math.round(wt / 1000)}${shortUnit === 'KG' ? 'T' : 'K'}`;

  return (
    <section className="panel">
      <div className="panel-bar">
        <h2 className="panel-bar-title">CG / MAC Envelope</h2>
        <span className={`tag ${withinEnvelope ? 'tag-accent' : 'tag-danger'}`}>
          {isBoeing ? `TRIM ${trimLabel}` : `THS ${trimLabel}`}
        </span>
      </div>
      <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <svg
          viewBox="0 0 280 148"
          width="100%"
          role="img"
          aria-label={`${profile.label} Center of Gravity MAC envelope`}
          style={{
            background: 'var(--bg-inset)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            display: 'block',
          }}
        >
          {[
            { y: plotTop, label: formatWtK(maxTow) },
            { y: mzfwY, label: formatWtK(maxZfw) },
            { y: plotBottom, label: formatWtK(oew) },
          ].map((row, idx) => (
            <g key={idx}>
              <line
                x1={plotLeft}
                y1={row.y}
                x2={plotRight}
                y2={row.y}
                stroke="var(--line)"
                strokeDasharray={idx === 1 ? '2 3' : undefined}
              />
              <text
                x={plotLeft - 5}
                y={row.y + 3}
                textAnchor="end"
                fontSize="8.5"
                fontFamily="var(--font-sans)"
                fill="var(--text-3)"
              >
                {row.label}
              </text>
            </g>
          ))}

          {profile.macTicks.map((mac) => {
            const x = macToX(mac);
            return (
              <g key={mac}>
                <line
                  x1={x}
                  y1={plotTop}
                  x2={x}
                  y2={plotBottom}
                  stroke="var(--line)"
                  strokeDasharray="2 3"
                />
                <text
                  x={x}
                  y="138"
                  textAnchor="middle"
                  fontSize="9"
                  fontFamily="var(--font-sans)"
                  fill="var(--text-3)"
                >
                  {mac}%
                </text>
              </g>
            );
          })}

          <polygon
            points={polygonPoints}
            fill={envelopeFill}
            stroke={envelopeStroke}
            strokeWidth="1.5"
          />

          <line
            x1={towX}
            y1={towY}
            x2={zfwX}
            y2={zfwY}
            stroke="var(--text-2)"
            strokeWidth="1.3"
            strokeDasharray="3 2"
          />

          <circle cx={zfwX} cy={zfwY} r="4.8" fill="#22c55e" stroke="#ffffff" strokeWidth="1.4" />
          <text
            x={labelAlignLeft ? zfwX - 8 : zfwX + 8}
            y={zfwLabelY}
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="9.5"
            fontFamily="var(--font-sans)"
            fontWeight="700"
            fill="#22c55e"
          >
            ZFW {zfwCg.toFixed(1)}%
          </text>

          <circle cx={towX} cy={towY} r="4.8" fill={towColor} stroke="#ffffff" strokeWidth="1.4" />
          <text
            x={labelAlignLeft ? towX - 8 : towX + 8}
            y={towLabelY}
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="9.5"
            fontFamily="var(--font-sans)"
            fontWeight="700"
            fill={towColor}
          >
            TOW {towCg.toFixed(1)}%
          </text>
        </svg>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 'var(--fs-xs)',
            color: 'var(--text-3)',
          }}
        >
          <span>
            {profile.label} ({profile.isWidebody ? 'Widebody' : 'Narrowbody'})
          </span>
          <span className="mono">EST. CG · {shortUnit}×1K</span>
        </div>
      </div>
    </section>
  );
}
