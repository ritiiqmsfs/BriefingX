import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { FlightPlan } from '../types/aviation';
import { copyTextToClipboard } from '../engine/apiClient';

interface WeightsFuelViewProps {
  flight: FlightPlan;
}

type McduPageId = 'initb' | 'load' | 'fuel';
type McduColor = 'cyan' | 'green' | 'amber' | 'danger' | 'white' | 'muted';

interface McduSideSpec {
  label: string;
  value: string;
  color: McduColor;
  copyValue?: string;
  onPress?: () => void;
  hint?: string;
}

interface McduRowSpec {
  left: McduSideSpec;
  right: McduSideSpec;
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

function formatMinutesHHMM(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;
}

function signedNum(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toLocaleString()}`;
}

const MCDU_PAGE_ORDER: McduPageId[] = ['initb', 'load', 'fuel'];

export function WeightsFuelView({ flight }: WeightsFuelViewProps) {
  const [viewMode, setViewMode] = useState<'paper' | 'mcdu'>('paper');
  const [mcduPage, setMcduPage] = useState<McduPageId>('initb');
  const [mcduDim, setMcduDim] = useState(false);
  const [aocAccepted, setAocAccepted] = useState(true);
  const [scratchpadMsg, setScratchpadMsg] = useState<{
    text: string;
    tone: 'amber' | 'cyan' | 'green' | 'danger';
  } | null>(null);
  const [hoveredLsk, setHoveredLsk] = useState<string | null>(null);

  const [copiedAcars, setCopiedAcars] = useState(false);
  const [copiedChipId, setCopiedChipId] = useState<string | null>(null);

  // Optional Last Minute Changes (LMC) — defaults cleanly to NIL (0)
  const [lmcPaxDelta, setLmcPaxDelta] = useState(0);
  const [lmcCargoDelta, setLmcCargoDelta] = useState(0);

  useEffect(() => {
    setLmcPaxDelta(0);
    setLmcCargoDelta(0);
    setScratchpadMsg(null);
    setAocAccepted(true);
  }, [flight.id]);

  const w = flight.weights;
  const f = flight.fuel;
  const u = w.unit.toUpperCase();
  const shortUnit = w.unit === 'kgs' ? 'KG' : 'LB';
  const cargoStep = w.unit === 'kgs' ? 100 : 200;
  const lmcMaxAllowed = w.unit === 'kgs' ? 500 : 1100;

  // Derived airline loadsheet figures (including live LMC adjustments)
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

    // Realistic %MAC CG estimation based on payload & fuel ratio
    const payloadRatio = w.maxZfw > w.oew ? (effZfw - w.oew) / (w.maxZfw - w.oew) : 0.7;
    const zfwCg = Math.round((25.5 + payloadRatio * 4.2) * 10) / 10;
    const towCg = Math.round((zfwCg - 0.6) * 10) / 10;
    const trimDeg = Math.round((28.0 - towCg) * 0.35 * 10) / 10;
    const trimLabel =
      trimDeg >= 0 ? `UP ${Math.abs(trimDeg).toFixed(1)}` : `DN ${Math.abs(trimDeg).toFixed(1)}`;
    const trimCompact =
      trimDeg >= 0 ? `UP${Math.abs(trimDeg).toFixed(1)}` : `DN${Math.abs(trimDeg).toFixed(1)}`;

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
      lmcPaxWeight,
      lmcTotalWeight,
      lmcExceedsThreshold: Math.abs(lmcTotalWeight) > lmcMaxAllowed,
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
      zfwCg,
      towCg,
      trimLabel,
      trimCompact,
      minDiversion,
      holdingMargin,
      contPct,
      dateStr,
      timeStr,
    };
  }, [w, f, lmcPaxDelta, lmcCargoDelta, lmcMaxAllowed]);

  // Authentic ACARS plaintext dispatch loadsheet for Copy ACARS
  const acarsText = useMemo(() => {
    const line = '--------------------------------------------------------------';
    const dbl = '==============================================================';
    const lmcSummary =
      stats.lmcTotalWeight === 0
        ? 'NIL'
        : `PAX ${lmcPaxDelta >= 0 ? '+' : ''}${lmcPaxDelta} / CGO ${lmcCargoDelta >= 0 ? '+' : ''}${lmcCargoDelta}${shortUnit} (NET ${stats.lmcTotalWeight >= 0 ? '+' : ''}${stats.lmcTotalWeight}${shortUnit})`;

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
      `LOAD IN COMPARTMENTS .... ${padL(String(stats.compartmentsTotal), 7)}   BAGS ${w.bagWeightTotal} / CGO ${stats.effCargoWeight}`,
      `PASSENGER / CABIN BAG ... ${padL(String(stats.paxWeightTotal), 7)}   PAX ${stats.effPaxCount} (${w.paxWeightEach}${shortUnit}/EA) · ${w.bagCount} BAGS`,
      `TOTAL TRAFFIC LOAD ...... ${padL(String(stats.effPayload), 7)}`,
      `DRY OPERATING WEIGHT .... ${padL(String(w.oew), 7)}`,
      line,
      `ZERO FUEL WEIGHT ACTUAL   ${padL(String(stats.effZfw), 7)}   MAX ${padL(
        String(w.maxZfw),
        7
      )}   [${stats.zfwMargin >= 0 ? '+' : ''}${stats.zfwMargin}]`,
      `TAKE OFF FUEL ........... ${padL(String(stats.takeoffFuel), 7)}   BLOCK ${f.blockFuel} / TAXI ${f.taxiFuel}`,
      `TAKE OFF WEIGHT ACTUAL    ${padL(String(stats.effTow), 7)}   MAX ${padL(
        String(w.maxTow),
        7
      )}   [${stats.towMargin >= 0 ? '+' : ''}${stats.towMargin}]`,
      `TRIP FUEL ............... ${padL(String(f.tripFuel), 7)}   CONT ${f.contingencyFuel} / EXTRA ${f.extraFuel}`,
      `LANDING WEIGHT ACTUAL     ${padL(String(stats.effLdw), 7)}   MAX ${padL(
        String(w.maxLdw),
        7
      )}   [${stats.ldwMargin >= 0 ? '+' : ''}${stats.ldwMargin}]`,
      line,
      `UNDERLOAD BEFORE LMC .... ${padL(String(stats.minMargin), 7)}   LIMITING: ${stats.limiting}`,
      `LMC ..................... ${lmcSummary}`,
      `BALANCE & TRIM .......... MACZFW ${stats.zfwCg.toFixed(1)}%   MACTOW ${stats.towCg.toFixed(1)}%   THS ${stats.trimLabel}`,
      `ALTN ${flight.alternate?.icao || 'NONE'} FUEL ${f.alternateFuel} · FINRES ${f.finalReserveFuel} · EST LDG FUEL ${f.estLandingFuel}`,
      dbl,
    ].join('\n');
  }, [flight, w, f, stats, shortUnit, lmcPaxDelta, lmcCargoDelta]);

  const toK = (val: number) => (val / 1000).toFixed(1);

  const flashScratchpad = (text: string, tone: 'amber' | 'cyan' | 'green' | 'danger' = 'cyan') => {
    setScratchpadMsg({ text, tone });
  };

  const handleCopyAcars = async () => {
    const ok = await copyTextToClipboard(acarsText);
    if (ok) {
      setCopiedAcars(true);
      flashScratchpad('ACARS LOADSHEET COPIED TO CLIPBOARD', 'green');
      window.setTimeout(() => setCopiedAcars(false), 2200);
    } else {
      flashScratchpad('CLIPBOARD UNAVAILABLE', 'danger');
    }
  };

  const handleCopyFmsValue = async (value: string, label: string, chipId?: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      flashScratchpad(`COPIED ${label}: ${value}`, 'cyan');
      if (chipId) {
        setCopiedChipId(chipId);
        window.setTimeout(() => {
          setCopiedChipId((curr) => (curr === chipId ? null : curr));
        }, 1600);
      }
    } else {
      flashScratchpad('CLIPBOARD UNAVAILABLE', 'danger');
    }
  };

  const cycleMcduPage = (dir: -1 | 1) => {
    const idx = MCDU_PAGE_ORDER.indexOf(mcduPage);
    const next = MCDU_PAGE_ORDER[(idx + dir + MCDU_PAGE_ORDER.length) % MCDU_PAGE_ORDER.length];
    setMcduPage(next);
  };

  // Authentic 6-row MCDU pages (every row aligned 1:1 with LSK 1L-6L & 1R-6R)
  const mcduRows: McduRowSpec[] = useMemo(() => {
    if (mcduPage === 'initb') {
      return [
        {
          left: {
            label: 'TAXI',
            value: toK(f.taxiFuel),
            color: 'cyan',
            copyValue: toK(f.taxiFuel),
            hint: 'Copy TAXI fuel',
          },
          right: {
            label: 'ZFW / ZFWCG',
            value: `${toK(stats.effZfw)} / ${stats.zfwCg.toFixed(1)}`,
            color: 'cyan',
            copyValue: `${toK(stats.effZfw)}/${stats.zfwCg.toFixed(1)}`,
            hint: 'Copy ZFW/ZFWCG for INIT B 1R',
          },
        },
        {
          left: {
            label: 'TRIP / TIME',
            value: `${toK(f.tripFuel)} / ${formatFuelTime(f.tripFuel, f.avgFuelFlow)}`,
            color: 'green',
            copyValue: toK(f.tripFuel),
            hint: 'Copy TRIP fuel',
          },
          right: {
            label: 'BLOCK',
            value: toK(f.blockFuel),
            color: 'cyan',
            copyValue: toK(f.blockFuel),
            hint: 'Copy BLOCK fuel for INIT B 2R',
          },
        },
        {
          left: {
            label: 'RTE RSV / %',
            value: `${toK(f.contingencyFuel)} / ${stats.contPct}`,
            color: 'cyan',
            copyValue: `${toK(f.contingencyFuel)}/${stats.contPct}`,
            hint: 'Copy Route Reserve',
          },
          right: {
            label: 'TOW / LW',
            value: `${toK(stats.effTow)} / ${toK(stats.effLdw)}`,
            color: stats.towMargin < 0 || stats.ldwMargin < 0 ? 'danger' : 'green',
            copyValue: `${toK(stats.effTow)}/${toK(stats.effLdw)}`,
            hint: 'Copy TOW/LW',
          },
        },
        {
          left: {
            label: `ALTN ${flight.alternate?.icao || '----'} / TIME`,
            value: `${toK(f.alternateFuel)} / ${formatFuelTime(f.alternateFuel, f.avgFuelFlow)}`,
            color: 'green',
            copyValue: toK(f.alternateFuel),
            hint: 'Copy Alternate fuel',
          },
          right: {
            label: 'MACTOW / THS',
            value: `${stats.towCg.toFixed(1)}% / ${stats.trimCompact}`,
            color: 'green',
            copyValue: `${stats.towCg.toFixed(1)}/${stats.trimCompact}`,
            hint: 'Copy Takeoff CG & THS Trim',
          },
        },
        {
          left: {
            label: 'FINAL / TIME',
            value: `${toK(f.finalReserveFuel)} / ${formatFuelTime(f.finalReserveFuel, f.avgFuelFlow)}`,
            color: 'cyan',
            copyValue: toK(f.finalReserveFuel),
            hint: 'Copy Final Reserve fuel',
          },
          right: {
            label: 'EXTRA / TIME',
            value: `${toK(f.extraFuel)} / ${formatFuelTime(f.extraFuel, f.avgFuelFlow)}`,
            color: 'green',
            copyValue: toK(f.extraFuel),
            hint: 'Copy Extra fuel',
          },
        },
        {
          left: {
            label: 'MIN DEST FOB',
            value: toK(stats.minDiversion),
            color: 'amber',
            copyValue: toK(stats.minDiversion),
            hint: 'Copy Min Dest FOB',
          },
          right: {
            label: 'AOC UPLINK',
            value: 'COPY ACARS >',
            color: 'white',
            onPress: handleCopyAcars,
            hint: 'Copy full ACARS Loadsheet to clipboard',
          },
        },
      ];
    }

    if (mcduPage === 'load') {
      return [
        {
          left: {
            label: 'FLT NBR',
            value: flight.callsign,
            color: 'green',
            copyValue: flight.callsign,
            hint: 'Copy Callsign',
          },
          right: {
            label: 'FROM / TO',
            value: `${flight.origin.icao}/${flight.destination.icao}`,
            color: 'green',
            copyValue: `${flight.origin.icao}/${flight.destination.icao}`,
            hint: 'Copy City Pair',
          },
        },
        {
          left: {
            label: 'PAX TTL',
            value: `${stats.effPaxCount} PAX`,
            color: 'cyan',
            copyValue: String(stats.effPaxCount),
            hint: 'Copy PAX count',
          },
          right: {
            label: 'PAX WT',
            value: `${stats.paxWeightTotal.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.paxWeightTotal),
            hint: 'Copy PAX weight',
          },
        },
        {
          left: {
            label: 'HOLD BAGS',
            value: `${w.bagCount} / ${w.bagWeightTotal}`,
            color: 'cyan',
            copyValue: String(w.bagWeightTotal),
            hint: 'Copy Baggage weight',
          },
          right: {
            label: 'FREIGHT / CGO',
            value: `${stats.effCargoWeight.toLocaleString()} ${shortUnit}`,
            color: 'cyan',
            copyValue: String(stats.effCargoWeight),
            hint: 'Copy Cargo weight',
          },
        },
        {
          left: {
            label: 'TRAFFIC LOAD',
            value: `${stats.effPayload.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.effPayload),
            hint: 'Copy Total Payload',
          },
          right: {
            label: 'DOW / OEW',
            value: `${w.oew.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(w.oew),
            hint: 'Copy Dry Operating Weight',
          },
        },
        {
          left: {
            label: 'MAX ZFW / TOW',
            value: `${toK(w.maxZfw)} / ${toK(w.maxTow)}`,
            color: 'muted',
            copyValue: `${toK(w.maxZfw)}/${toK(w.maxTow)}`,
            hint: 'Copy Structural Limits',
          },
          right: {
            label: 'UNDERLOAD',
            value: `${signedNum(stats.minMargin)} ${stats.limiting}`,
            color: stats.minMargin >= 0 ? 'green' : 'danger',
            copyValue: String(stats.minMargin),
            hint: 'Copy Underload margin',
          },
        },
        {
          left: {
            label: 'STATUS',
            value: aocAccepted ? '< ACCEPTED' : '< ACCEPT?',
            color: aocAccepted ? 'green' : 'amber',
            onPress: () => {
              setAocAccepted((prev) => {
                const next = !prev;
                flashScratchpad(
                  next ? 'LOADSHEET ACCEPTED BY CAPT' : 'LOADSHEET ACCEPTANCE CLEARED',
                  next ? 'green' : 'amber'
                );
                return next;
              });
            },
            hint: 'Toggle Captain Loadsheet Acceptance',
          },
          right: {
            label: 'PRINTER / ACARS',
            value: 'PRINT / COPY >',
            color: 'white',
            onPress: handleCopyAcars,
            hint: 'Copy full ACARS Loadsheet to clipboard',
          },
        },
      ];
    }

    // FUEL PRED (3/3)
    return [
      {
        left: {
          label: 'DEST',
          value: flight.destination.icao,
          color: 'green',
          copyValue: flight.destination.icao,
        },
        right: {
          label: 'EST LDG EFOB',
          value: `${toK(f.estLandingFuel)} (${shortUnit}x1K)`,
          color: stats.holdingMargin >= 0 ? 'green' : 'danger',
          copyValue: toK(f.estLandingFuel),
        },
      },
      {
        left: {
          label: 'ALTN',
          value: flight.alternate?.icao || 'NONE',
          color: 'cyan',
          copyValue: flight.alternate?.icao || '',
        },
        right: {
          label: 'ALTN FUEL / TIME',
          value: `${toK(f.alternateFuel)} / ${formatFuelTime(f.alternateFuel, f.avgFuelFlow)}`,
          color: 'green',
          copyValue: toK(f.alternateFuel),
        },
      },
      {
        left: {
          label: 'RTE RSV',
          value: `${toK(f.contingencyFuel)} (${stats.contPct}%)`,
          color: 'cyan',
          copyValue: toK(f.contingencyFuel),
        },
        right: {
          label: 'FINAL RSV',
          value: `${toK(f.finalReserveFuel)} / ${formatFuelTime(f.finalReserveFuel, f.avgFuelFlow)}`,
          color: 'cyan',
          copyValue: toK(f.finalReserveFuel),
        },
      },
      {
        left: {
          label: 'MIN DIV FUEL',
          value: toK(stats.minDiversion),
          color: 'amber',
          copyValue: toK(stats.minDiversion),
        },
        right: {
          label: 'HOLD MARGIN',
          value: `${stats.holdingMargin >= 0 ? '+' : ''}${toK(stats.holdingMargin)}`,
          color: stats.holdingMargin >= 0 ? 'green' : 'danger',
          copyValue: toK(stats.holdingMargin),
        },
      },
      {
        left: {
          label: 'AVG FLOW / HR',
          value: f.avgFuelFlow > 0 ? `${toK(f.avgFuelFlow)} /HR` : '—',
          color: 'muted',
          copyValue: f.avgFuelFlow > 0 ? toK(f.avgFuelFlow) : undefined,
        },
        right: {
          label: 'PLANNED ETE',
          value: formatMinutesHHMM(flight.estTimeEnrouteMin),
          color: 'green',
          copyValue: formatMinutesHHMM(flight.estTimeEnrouteMin),
        },
      },
      {
        left: {
          label: 'CRZ FL / CI',
          value: `${flight.cruiseFl} / CI ${flight.costIndex}`,
          color: 'cyan',
          copyValue: `${flight.cruiseFl}/${flight.costIndex}`,
        },
        right: {
          label: 'PAGE',
          value: 'INIT B >',
          color: 'white',
          onPress: () => setMcduPage('initb'),
          hint: 'Return to INIT B',
        },
      },
    ];
  }, [mcduPage, f, w, stats, flight, shortUnit, aocAccepted, acarsText]);

  const handleLskAction = (side: McduSideSpec) => {
    if (side.onPress) {
      side.onPress();
      return;
    }
    if (side.copyValue) {
      void handleCopyFmsValue(side.copyValue, side.label);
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

  const pageMeta: Record<McduPageId, { title: string; index: string }> = {
    initb: { title: 'INIT FUEL PREDICTION', index: '1/3 →' },
    load: { title: 'AOC FINAL LOADSHEET', index: '← 2/3 →' },
    fuel: { title: 'FUEL PREDICTION', index: '← 3/3' },
  };

  const defaultScratchpad =
    stats.minMargin < 0
      ? { text: 'CHECK WEIGHT — EXCEEDS STRUCTURAL LIMIT', tone: 'danger' as const }
      : { text: `CLICK ANY LSK TO COPY · UNITS ${shortUnit} x1000`, tone: 'amber' as const };

  const activeScratchpad = scratchpadMsg ?? defaultScratchpad;
  const scratchpadColor =
    activeScratchpad.tone === 'danger'
      ? '#fb7185'
      : activeScratchpad.tone === 'green'
      ? '#34d399'
      : activeScratchpad.tone === 'cyan'
      ? '#22e5ff'
      : '#fbbf24';

  const quickFmsItems = [
    {
      id: 'zfw',
      label: 'ZFW / ZFWCG',
      lsk: 'INIT B · 1R',
      value: `${toK(stats.effZfw)}/${stats.zfwCg.toFixed(1)}`,
      display: `${toK(stats.effZfw)} / ${stats.zfwCg.toFixed(1)}%`,
    },
    {
      id: 'block',
      label: 'BLOCK FUEL',
      lsk: 'INIT B · 2R',
      value: toK(f.blockFuel),
      display: `${toK(f.blockFuel)} (${f.blockFuel.toLocaleString()} ${shortUnit})`,
    },
    {
      id: 'tow',
      label: 'TOW / LDW',
      lsk: 'INIT B · 3R',
      value: `${toK(stats.effTow)}/${toK(stats.effLdw)}`,
      display: `${toK(stats.effTow)} / ${toK(stats.effLdw)}`,
    },
    {
      id: 'ths',
      label: 'TAKEOFF TRIM',
      lsk: 'PERF T/O',
      value: `${stats.towCg.toFixed(1)}/${stats.trimCompact}`,
      display: `${stats.towCg.toFixed(1)}% · ${stats.trimLabel}`,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">Loadsheet — Weight, Balance & Fuel</h1>
          <div className="section-sub">
            {flight.callsign} · {flight.aircraftName} ({flight.registration}) · {stats.effPaxCount} PAX · Units {u}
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
      </div>

      {viewMode === 'paper' ? (
        /* Structured Airline IATA AHM 517 Loadmaster Paper Loadsheet */
        <div className="ls-layout">
          <section className="ls-paper" aria-label="Loadmaster Paper Loadsheet">
            <div className="ls-perforation" />

            <div className="ls-paper-body">
              {/* Top Dispatch Header */}
              <div className="ls-header">
                <div>
                  <div className="ls-doc-title">FINAL LOADSHEET</div>
                  <div className="ls-doc-sub">
                    BRIEFINGX LOAD CONTROL · IATA AHM 517 · WEIGHTS IN {u}
                  </div>
                </div>
                <div className="ls-header-right">
                  <span className="ls-edno">EDNO 01</span>
                  <span className={`ls-stamp ${stats.minMargin < 0 ? 'overweight' : ''}`}>
                    {stats.minMargin >= 0 ? 'APPROVED · IN LIMITS' : 'OVERWEIGHT · CHECK'}
                  </span>
                </div>
              </div>

              {/* Flight & Aircraft 6-Box Strip */}
              <div className="ls-meta-grid">
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">FROM / TO</span>
                  <span className="ls-cell-v">
                    {flight.origin.icao}/{flight.destination.icao}
                  </span>
                </div>
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">FLIGHT</span>
                  <span className="ls-cell-v">{flight.callsign}</span>
                </div>
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">A/C REG</span>
                  <span className="ls-cell-v">{flight.registration}</span>
                </div>
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">TYPE</span>
                  <span className="ls-cell-v">{flight.aircraftIcao}</span>
                </div>
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">AIRAC</span>
                  <span className="ls-cell-v">{flight.airac}</span>
                </div>
                <div className="ls-meta-cell">
                  <span className="ls-cell-k">DATE / UTC</span>
                  <span className="ls-cell-v">
                    {stats.dateStr} {stats.timeStr}
                  </span>
                </div>
              </div>

              {/* Cabin & Compartment Load Distribution */}
              <div className="ls-load-split">
                <div className="ls-subbox">
                  <div className="ls-subbox-head">PASSENGER & CABIN LOAD</div>
                  <div className="ls-kv-row">
                    <span>Total Passengers</span>
                    <strong>{stats.effPaxCount} PAX</strong>
                  </div>
                  <div className="ls-kv-row">
                    <span>Avg Weight / PAX</span>
                    <strong>
                      {w.paxWeightEach} {shortUnit}
                    </strong>
                  </div>
                  <div className="ls-kv-row total">
                    <span>PAX Total Weight</span>
                    <strong>
                      {stats.paxWeightTotal.toLocaleString()} {shortUnit}
                    </strong>
                  </div>
                </div>

                <div className="ls-subbox">
                  <div className="ls-subbox-head">COMPARTMENTS & TRAFFIC LOAD</div>
                  <div className="ls-kv-row">
                    <span>Hold Bags ({w.bagCount} pcs)</span>
                    <strong>
                      {w.bagWeightTotal.toLocaleString()} {shortUnit}
                    </strong>
                  </div>
                  <div className="ls-kv-row">
                    <span>Freight / Cargo</span>
                    <strong>
                      {stats.effCargoWeight.toLocaleString()} {shortUnit}
                    </strong>
                  </div>
                  <div className="ls-kv-row total">
                    <span>Total Traffic Load</span>
                    <strong>
                      {stats.effPayload.toLocaleString()} {shortUnit}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Ruled Weight Summary Table */}
              <div className="ls-table-wrap">
                <table className="ls-weight-table">
                  <thead>
                    <tr>
                      <th>Weight Distribution ({shortUnit})</th>
                      <th>Actual</th>
                      <th>Max Limit</th>
                      <th>Margin</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Dry Operating Weight (DOW / OEW)</td>
                      <td>{w.oew.toLocaleString()}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td>+ Total Traffic Load (Payload)</td>
                      <td>{stats.effPayload.toLocaleString()}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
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
                    <tr>
                      <td>
                        + Takeoff Fuel{' '}
                        <span style={{ color: '#5a6472', fontSize: 10.5 }}>
                          (Block {f.blockFuel.toLocaleString()} − Taxi {f.taxiFuel.toLocaleString()})
                        </span>
                      </td>
                      <td>{stats.takeoffFuel.toLocaleString()}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>—</td>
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
                    <tr>
                      <td>
                        − Trip Fuel{' '}
                        <span style={{ color: '#5a6472', fontSize: 10.5 }}>
                          (Cont {f.contingencyFuel.toLocaleString()} · Extra {f.extraFuel.toLocaleString()})
                        </span>
                      </td>
                      <td>−{f.tripFuel.toLocaleString()}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>—</td>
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

              {/* Underload, Limiting Weight & Trim Strip */}
              <div className="ls-summary-strip">
                <div className="ls-summary-cell">
                  <span className="ls-cell-k">UNDERLOAD</span>
                  <span
                    className="ls-cell-v"
                    style={{ color: stats.minMargin >= 0 ? '#15803d' : '#b91c1c' }}
                  >
                    {signedNum(stats.minMargin)} {shortUnit}
                  </span>
                </div>
                <div className="ls-summary-cell">
                  <span className="ls-cell-k">LIMITING</span>
                  <span className="ls-cell-v">{stats.limiting}</span>
                </div>
                <div className="ls-summary-cell">
                  <span className="ls-cell-k">MACZFW / MACTOW</span>
                  <span className="ls-cell-v">
                    {stats.zfwCg.toFixed(1)}% / {stats.towCg.toFixed(1)}%
                  </span>
                </div>
                <div className="ls-summary-cell">
                  <span className="ls-cell-k">STAB TRIM (THS)</span>
                  <span className="ls-cell-v">{stats.trimLabel}</span>
                </div>
              </div>

              {/* Interactive LMC — Last Minute Changes */}
              <div className="ls-lmc-box">
                <div className="ls-lmc-head">
                  <span className="ls-lmc-title">
                    LMC — LAST MINUTE CHANGES (MAX ±{lmcMaxAllowed} {shortUnit} WITHOUT RE-ISSUE)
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
                      onClick={() => setLmcCargoDelta((v) => v + cargoStep)}
                    >
                      +{cargoStep} CGO
                    </button>
                    {(lmcPaxDelta !== 0 || lmcCargoDelta !== 0) && (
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

                <div>
                  <div className="ls-lmc-grid head">
                    <span>DEST</span>
                    <span>SPEC</span>
                    <span>CL / CPT</span>
                    <span style={{ textAlign: 'right' }}>+/− WT</span>
                  </div>
                  {lmcPaxDelta === 0 && lmcCargoDelta === 0 ? (
                    <div className="ls-lmc-grid" style={{ color: '#6b7280' }}>
                      <span>{flight.destination.icao}</span>
                      <span>NIL</span>
                      <span>—</span>
                      <span style={{ textAlign: 'right' }}>0 {shortUnit}</span>
                    </div>
                  ) : (
                    <>
                      {lmcPaxDelta !== 0 && (
                        <div className="ls-lmc-grid">
                          <span>{flight.destination.icao}</span>
                          <span>
                            PAX {lmcPaxDelta > 0 ? `+${lmcPaxDelta}` : lmcPaxDelta} ({w.paxWeightEach}{' '}
                            {shortUnit})
                          </span>
                          <span>CABIN</span>
                          <span style={{ textAlign: 'right', fontWeight: 700 }}>
                            {signedNum(stats.lmcPaxWeight)} {shortUnit}
                          </span>
                        </div>
                      )}
                      {lmcCargoDelta !== 0 && (
                        <div className="ls-lmc-grid">
                          <span>{flight.destination.icao}</span>
                          <span>CARGO ADJUST</span>
                          <span>CPT 3/4</span>
                          <span style={{ textAlign: 'right', fontWeight: 700 }}>
                            {signedNum(lmcCargoDelta)} {shortUnit}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                  {stats.lmcExceedsThreshold && (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: '#b91c1c',
                      }}
                    >
                      LMC TOTAL ({signedNum(stats.lmcTotalWeight)} {shortUnit}) EXCEEDS ±{lmcMaxAllowed}{' '}
                      {shortUnit} — REVISED LOADSHEET REQUIRED
                    </div>
                  )}
                </div>
              </div>

              {/* Dispatch Sign-Off Footer */}
              <div className="ls-footer">
                <span>
                  ALTN {flight.alternate?.icao || 'NONE'} {f.alternateFuel.toLocaleString()} · FINRES{' '}
                  {f.finalReserveFuel.toLocaleString()} · EFOB {f.estLandingFuel.toLocaleString()} {shortUnit}
                </span>
                <span>PREPARED: SIMBRIEF LOAD CONTROL · CAPT: {aocAccepted ? 'ACCEPTED' : 'PENDING'}</span>
              </div>
            </div>

            <div className="ls-perforation bottom" />
          </section>

          {/* Right Companion Column: CG Trim Envelope + Structural Margins */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <CgEnvelopeCard
              zfwCg={stats.zfwCg}
              towCg={stats.towCg}
              trimLabel={stats.trimLabel}
            />

            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">Structural Utilization</h2>
                <span className="tag tag-muted">Limiting: {stats.limiting}</span>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { label: 'ZFW', act: stats.effZfw, max: w.maxZfw },
                  { label: 'TOW', act: stats.effTow, max: w.maxTow },
                  { label: 'LDW', act: stats.effLdw, max: w.maxLdw },
                ].map((item) => {
                  const pct = item.max > 0 ? Math.min(100, Math.round((item.act / item.max) * 100)) : 0;
                  const over = item.act > item.max;
                  return (
                    <div key={item.label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12.5,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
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
        /* Authentic Interactive Airbus-Style Cockpit MCDU Unit */
        <div className="mcdu-layout">
          <section className="mcdu-unit" aria-label="Cockpit MCDU Weight and Fuel Display">
            {/* 4 Corner Dzuz Cockpit Fasteners */}
            <span className="mcdu-screw tl" aria-hidden="true" />
            <span className="mcdu-screw tr" aria-hidden="true" />
            <span className="mcdu-screw bl" aria-hidden="true" />
            <span className="mcdu-screw br" aria-hidden="true" />

            {/* Top Hardware Annunciator Bar */}
            <div className="mcdu-top-strip">
              <div className="mcdu-id-group">
                <span className="mcdu-plate">MCDU 1 · {flight.aircraftIcao}</span>
                <span className="mcdu-annunc lit-ok">FMGC</span>
                <span className={`mcdu-annunc ${aocAccepted ? 'lit-cyan' : ''}`}>AOC</span>
              </div>
              <button
                type="button"
                className="mcdu-brt-btn"
                onClick={() => setMcduDim((v) => !v)}
                title="Toggle CRT display brightness"
              >
                {mcduDim ? 'DIM' : 'BRT'}
              </button>
            </div>

            {/* Row-Locked Left LSKs + Recessed CRT Screen + Right LSKs */}
            <div className="mcdu-stage">
              {/* Left Clickable LSK Buttons (1L - 6L) */}
              <div className="mcdu-lsk-col">
                {mcduRows.map((row, idx) => {
                  const keyId = `L${idx + 1}`;
                  const enabled = Boolean(row.left.onPress || row.left.copyValue);
                  return (
                    <button
                      key={keyId}
                      id={`mcdu-lsk-${keyId}`}
                      type="button"
                      className="mcdu-lsk-btn"
                      disabled={!enabled}
                      title={row.left.hint || `${keyId}: Copy ${row.left.label}`}
                      aria-label={`LSK ${keyId} ${row.left.label}`}
                      onMouseEnter={() => setHoveredLsk(keyId)}
                      onMouseLeave={() => setHoveredLsk(null)}
                      onClick={() => handleLskAction(row.left)}
                    >
                      <span className="mcdu-lsk-bar" />
                    </button>
                  );
                })}
              </div>

              {/* Recessed Matte-Black CRT Glass */}
              <div className="mcdu-crt-bezel">
                <div className={`mcdu-crt ${mcduDim ? 'is-dim' : ''}`}>
                  {/* Line 0: Page Header */}
                  <div className="mcdu-crt-title">
                    <span>{pageMeta[mcduPage].title}</span>
                    <span style={{ color: '#94a3b8' }}>{pageMeta[mcduPage].index}</span>
                  </div>

                  {/* Lines 1-6: Synchronized LSK Data Rows */}
                  {mcduRows.map((row, idx) => {
                    const leftId = `L${idx + 1}`;
                    const rightId = `R${idx + 1}`;
                    const leftClickable = Boolean(row.left.onPress || row.left.copyValue);
                    const rightClickable = Boolean(row.right.onPress || row.right.copyValue);

                    return (
                      <div key={idx} className="mcdu-crt-row">
                        <div
                          className={`mcdu-cell ${leftClickable ? 'is-clickable' : ''} ${
                            hoveredLsk === leftId ? 'is-hl' : ''
                          }`}
                          onClick={() => leftClickable && handleLskAction(row.left)}
                          title={row.left.hint}
                        >
                          <span className="mcdu-lbl">{row.left.label}</span>
                          <span className={`mcdu-val ${row.left.color}`}>{row.left.value}</span>
                        </div>

                        <div
                          className={`mcdu-cell right ${rightClickable ? 'is-clickable' : ''} ${
                            hoveredLsk === rightId ? 'is-hl' : ''
                          }`}
                          onClick={() => rightClickable && handleLskAction(row.right)}
                          title={row.right.hint}
                        >
                          <span className="mcdu-lbl">{row.right.label}</span>
                          <span className={`mcdu-val ${row.right.color}`}>{row.right.value}</span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Line 14: Interactive Scratchpad */}
                  <div className="mcdu-scratchpad" style={{ color: scratchpadColor }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {activeScratchpad.text}
                    </span>
                    <span style={{ color: '#94a3b8', flexShrink: 0 }}>←→</span>
                  </div>
                </div>
              </div>

              {/* Right Clickable LSK Buttons (1R - 6R) */}
              <div className="mcdu-lsk-col">
                {mcduRows.map((row, idx) => {
                  const keyId = `R${idx + 1}`;
                  const enabled = Boolean(row.right.onPress || row.right.copyValue);
                  return (
                    <button
                      key={keyId}
                      id={`mcdu-lsk-${keyId}`}
                      type="button"
                      className="mcdu-lsk-btn"
                      disabled={!enabled}
                      title={row.right.hint || `${keyId}: Copy ${row.right.label}`}
                      aria-label={`LSK ${keyId} ${row.right.label}`}
                      onMouseEnter={() => setHoveredLsk(keyId)}
                      onMouseLeave={() => setHoveredLsk(null)}
                      onClick={() => handleLskAction(row.right)}
                    >
                      <span className="mcdu-lsk-bar" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lower Tactile Cockpit Function Key Deck */}
            <div className="mcdu-keydeck">
              <button
                id="mcdu-key-initb"
                type="button"
                className={`mcdu-hw-key ${mcduPage === 'initb' ? 'active' : ''}`}
                onClick={() => setMcduPage('initb')}
              >
                INIT B
              </button>
              <button
                id="mcdu-key-load"
                type="button"
                className={`mcdu-hw-key ${mcduPage === 'load' ? 'active' : ''}`}
                onClick={() => setMcduPage('load')}
              >
                AOC LOAD
              </button>
              <button
                id="mcdu-key-fuel"
                type="button"
                className={`mcdu-hw-key ${mcduPage === 'fuel' ? 'active' : ''}`}
                onClick={() => setMcduPage('fuel')}
              >
                FUEL PRED
              </button>
              <button
                type="button"
                className="mcdu-hw-key"
                title="Previous MCDU Page"
                onClick={() => cycleMcduPage(-1)}
              >
                ←
              </button>
              <button
                type="button"
                className="mcdu-hw-key"
                title="Next MCDU Page"
                onClick={() => cycleMcduPage(1)}
              >
                →
              </button>
              <button
                type="button"
                className="mcdu-hw-key clr"
                title="Clear MCDU Scratchpad"
                onClick={() => setScratchpadMsg(null)}
              >
                CLR
              </button>
              <button
                type="button"
                className="mcdu-hw-key"
                title="Copy ACARS Loadsheet"
                onClick={handleCopyAcars}
              >
                PRINT
              </button>
            </div>
          </section>

          {/* Companion Column: One-Click FMS Copy Chips + CG Trim Envelope */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">Quick FMS Entry Copy</h2>
                <span className="tag tag-accent">Click LSK or Row</span>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {quickFmsItems.map((item) => {
                  const isCopied = copiedChipId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="fms-copy-row"
                      onClick={() => handleCopyFmsValue(item.value, item.label, item.id)}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>{item.label}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{item.lsk}</span>
                      </div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <strong className="mono" style={{ fontSize: 13, color: 'var(--accent)' }}>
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

            <CgEnvelopeCard
              zfwCg={stats.zfwCg}
              towCg={stats.towCg}
              trimLabel={stats.trimLabel}
            />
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
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 18,
              fontSize: 12.5,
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
  zfwCg,
  towCg,
  trimLabel,
}: {
  zfwCg: number;
  towCg: number;
  trimLabel: string;
}) {
  // CG marker X position inside SVG envelope (16% .. 40% MAC -> x 36 .. 244)
  const cgToX = (mac: number) => Math.max(40, Math.min(240, 36 + ((mac - 16) / 24) * 208));
  const zfwX = cgToX(zfwCg);
  const towX = cgToX(towCg);
  const labelAlignLeft = Math.max(zfwX, towX) > 175;

  return (
    <section className="panel">
      <div className="panel-bar">
        <h2 className="panel-bar-title">CG / MAC Trim Envelope</h2>
        <span className="tag tag-accent">THS {trimLabel}</span>
      </div>
      <div className="panel-pad">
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

          {/* Burn vector line from TOW to ZFW */}
          <line
            x1={towX}
            y1="48"
            x2={zfwX}
            y2="86"
            stroke="var(--text-2)"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />

          {/* ZFW CG Point */}
          <circle cx={zfwX} cy="86" r="5" fill="#22c55e" stroke="#ffffff" strokeWidth="1.5" />
          <text
            x={labelAlignLeft ? zfwX - 9 : zfwX + 9}
            y="90"
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="10"
            fontFamily="var(--font-mono)"
            fontWeight="700"
            fill="#22c55e"
          >
            ZFW {zfwCg.toFixed(1)}%
          </text>

          {/* TOW CG Point */}
          <circle cx={towX} cy="48" r="5" fill="#00c4d4" stroke="#ffffff" strokeWidth="1.5" />
          <text
            x={labelAlignLeft ? towX - 9 : towX + 9}
            y="52"
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="10"
            fontFamily="var(--font-mono)"
            fontWeight="700"
            fill="#00c4d4"
          >
            TOW {towCg.toFixed(1)}%
          </text>
        </svg>
      </div>
    </section>
  );
}
