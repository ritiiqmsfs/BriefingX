import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { FlightPlan } from '../types/aviation';
import { copyTextToClipboard } from '../engine/apiClient';
import {
  computeAircraftBalance,
  type ComputedBalanceResult,
} from '../engine/aircraftProfiles';

interface WeightsFuelViewProps {
  flight: FlightPlan;
}

type CduPageSlot = 'page1' | 'page2' | 'page3';
type McduColor = 'cyan' | 'green' | 'amber' | 'danger' | 'white' | 'muted' | 'magenta';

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

const PAGE_SLOTS: CduPageSlot[] = ['page1', 'page2', 'page3'];

export function WeightsFuelView({ flight }: WeightsFuelViewProps) {
  const [viewMode, setViewMode] = useState<'paper' | 'mcdu'>('paper');
  const [pageSlot, setPageSlot] = useState<CduPageSlot>('page1');
  const [mcduDim, setMcduDim] = useState(false);
  const [aocAccepted, setAocAccepted] = useState(true);
  const [boeingExecLit, setBoeingExecLit] = useState(false);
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
    setBoeingExecLit(false);
    setPageSlot('page1');
  }, [flight.id, flight.aircraftIcao]);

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
      contPct,
      dateStr,
      timeStr,
    };
  }, [w, f, flight.aircraftIcao, lmcPaxDelta, lmcCargoDelta]);

  const avionicsStyle = stats.balance.profile.avionicsStyle;
  const isBoeing = avionicsStyle === 'boeing_cdu';
  const isAirbus = avionicsStyle === 'airbus_mcdu';

  const cduTabLabel = isBoeing
    ? 'Boeing FMC CDU'
    : isAirbus
    ? 'Airbus MCDU'
    : 'FMS CDU Display';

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
      `BALANCE & TRIM .......... MACZFW ${stats.zfwCg.toFixed(1)}%   MACTOW ${stats.towCg.toFixed(1)}%   ${isBoeing ? 'STAB TRIM' : 'THS'} ${stats.trimLabel}`,
      `ALTN ${flight.alternate?.icao || 'NONE'} FUEL ${f.alternateFuel} · FINRES ${f.finalReserveFuel} · EST LDG FUEL ${f.estLandingFuel}`,
      dbl,
    ].join('\n');
  }, [flight, w, f, stats, shortUnit, lmcPaxDelta, lmcCargoDelta, isBoeing]);

  const toK = (val: number) => (val / 1000).toFixed(1);

  const flashScratchpad = (text: string, tone: 'amber' | 'cyan' | 'green' | 'danger' = 'cyan') => {
    setScratchpadMsg({ text, tone });
  };

  const handleLmcAdjust = (paxDelta: number, cargoDelta: number) => {
    setLmcPaxDelta((v) => v + paxDelta);
    setLmcCargoDelta((v) => v + cargoDelta);
    if (isBoeing) setBoeingExecLit(true);
  };

  const handleLmcReset = () => {
    setLmcPaxDelta(0);
    setLmcCargoDelta(0);
    setBoeingExecLit(false);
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

  const cyclePage = (dir: -1 | 1) => {
    const idx = PAGE_SLOTS.indexOf(pageSlot);
    const next = PAGE_SLOTS[(idx + dir + PAGE_SLOTS.length) % PAGE_SLOTS.length];
    setPageSlot(next);
  };

  const handleBoeingExec = () => {
    setAocAccepted(true);
    setBoeingExecLit(false);
    flashScratchpad('EXEC — PERF INIT / LOADSHEET CONFIRMED', 'green');
  };

  // Authentic 6-row Avionics pages adapted automatically to Boeing FMC CDU vs Airbus MCDU vs Universal FMS
  const cduRows: McduRowSpec[] = useMemo(() => {
    if (isBoeing) {
      if (pageSlot === 'page1') {
        // BOEING PERF INIT (1/3)
        return [
          {
            left: {
              label: 'GR WT',
              value: toK(stats.effTow),
              color: 'white',
              copyValue: toK(stats.effTow),
              hint: 'Copy Gross Weight',
            },
            right: {
              label: 'CRZ ALT',
              value: flight.cruiseFl,
              color: 'magenta',
              copyValue: flight.cruiseFl,
              hint: 'Copy Cruise Flight Level (PERF INIT 1R)',
            },
          },
          {
            left: {
              label: 'PLAN / FUEL',
              value: `${toK(f.blockFuel)} / ${toK(stats.takeoffFuel)}`,
              color: 'green',
              copyValue: toK(f.blockFuel),
              hint: 'Copy Block Fuel',
            },
            right: {
              label: 'CRZ CG',
              value: `${stats.towCg.toFixed(1)}%`,
              color: 'cyan',
              copyValue: stats.towCg.toFixed(1),
              hint: 'Copy Cruise / Takeoff CG %MAC',
            },
          },
          {
            left: {
              label: 'ZFW',
              value: toK(stats.effZfw),
              color: 'cyan',
              copyValue: toK(stats.effZfw),
              hint: 'Copy ZFW for PERF INIT 3L',
            },
            right: {
              label: 'TRANS ALT',
              value: `${flight.origin.transitionAltFt}`,
              color: 'white',
              copyValue: String(flight.origin.transitionAltFt),
              hint: 'Copy Transition Altitude',
            },
          },
          {
            left: {
              label: 'RESERVES',
              value: toK(stats.minDiversion),
              color: 'cyan',
              copyValue: toK(stats.minDiversion),
              hint: 'Copy Reserves (ALTN + FINRES) for PERF INIT 4L',
            },
            right: {
              label: 'TRIP / TIME',
              value: `${toK(f.tripFuel)} / ${formatFuelTime(f.tripFuel, f.avgFuelFlow)}`,
              color: 'green',
              copyValue: toK(f.tripFuel),
              hint: 'Copy Trip Fuel',
            },
          },
          {
            left: {
              label: 'COST INDEX',
              value: flight.costIndex,
              color: 'cyan',
              copyValue: flight.costIndex,
              hint: 'Copy Cost Index for PERF INIT 5L',
            },
            right: {
              label: 'EST LDG EFOB',
              value: toK(f.estLandingFuel),
              color: stats.holdingMargin >= 0 ? 'green' : 'danger',
              copyValue: toK(f.estLandingFuel),
              hint: 'Copy Estimated Landing Fuel',
            },
          },
          {
            left: {
              label: 'DISPATCH',
              value: '< ACARS LOAD',
              color: 'white',
              onPress: () => setPageSlot('page3'),
              hint: 'Open ACARS Final Loadsheet page',
            },
            right: {
              label: 'NEXT PAGE',
              value: 'TAKEOFF >',
              color: 'magenta',
              onPress: () => setPageSlot('page2'),
              hint: 'Open TAKEOFF REF page',
            },
          },
        ];
      }

      if (pageSlot === 'page2') {
        // BOEING TAKEOFF REF (2/3)
        return [
          {
            left: {
              label: 'TOW / MAX TOW',
              value: `${toK(stats.effTow)} / ${toK(w.maxTow)}`,
              color: stats.towMargin < 0 ? 'danger' : 'green',
              copyValue: toK(stats.effTow),
              hint: 'Copy Takeoff Weight',
            },
            right: {
              label: 'LDW / MAX LDW',
              value: `${toK(stats.effLdw)} / ${toK(w.maxLdw)}`,
              color: stats.ldwMargin < 0 ? 'danger' : 'green',
              copyValue: toK(stats.effLdw),
              hint: 'Copy Landing Weight',
            },
          },
          {
            left: {
              label: 'CG %MAC',
              value: `${stats.towCg.toFixed(1)}%`,
              color: 'cyan',
              copyValue: stats.towCg.toFixed(1),
              hint: 'Copy Takeoff CG %MAC for TAKEOFF REF 3L',
            },
            right: {
              label: 'STAB TRIM',
              value: stats.trimLabel,
              color: 'magenta',
              copyValue: stats.trimCompact,
              hint: 'Copy Boeing Stab Trim Units',
            },
          },
          {
            left: {
              label: 'ZFW / ZFWCG',
              value: `${toK(stats.effZfw)} / ${stats.zfwCg.toFixed(1)}%`,
              color: 'white',
              copyValue: `${toK(stats.effZfw)}/${stats.zfwCg.toFixed(1)}`,
              hint: 'Copy ZFW & ZFWCG',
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
              label: `ALTN ${flight.alternate?.icao || '----'}`,
              value: `${toK(f.alternateFuel)} / ${formatFuelTime(f.alternateFuel, f.avgFuelFlow)}`,
              color: 'green',
              copyValue: toK(f.alternateFuel),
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
              label: 'MIN DEST FOB',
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
              label: 'PREV PAGE',
              value: '< PERF INIT',
              color: 'white',
              onPress: () => setPageSlot('page1'),
              hint: 'Return to PERF INIT',
            },
            right: {
              label: 'ACARS UPLINK',
              value: 'COPY ACARS >',
              color: 'white',
              onPress: handleCopyAcars,
              hint: 'Copy full ACARS Loadsheet to clipboard',
            },
          },
        ];
      }

      // BOEING ACARS LOAD (3/3)
      return [
        {
          left: {
            label: 'FLT NBR',
            value: flight.callsign,
            color: 'white',
            copyValue: flight.callsign,
          },
          right: {
            label: 'ORIG / DEST',
            value: `${flight.origin.icao}/${flight.destination.icao}`,
            color: 'green',
            copyValue: `${flight.origin.icao}/${flight.destination.icao}`,
          },
        },
        {
          left: {
            label: 'PAX TTL',
            value: `${stats.effPaxCount} PAX`,
            color: 'cyan',
            copyValue: String(stats.effPaxCount),
          },
          right: {
            label: 'PAX WT',
            value: `${stats.paxWeightTotal.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.paxWeightTotal),
          },
        },
        {
          left: {
            label: 'HOLD BAGS',
            value: `${w.bagCount} / ${w.bagWeightTotal}`,
            color: 'cyan',
            copyValue: String(w.bagWeightTotal),
          },
          right: {
            label: 'FREIGHT / CGO',
            value: `${stats.effCargoWeight.toLocaleString()} ${shortUnit}`,
            color: 'cyan',
            copyValue: String(stats.effCargoWeight),
          },
        },
        {
          left: {
            label: 'TRAFFIC LOAD',
            value: `${stats.effPayload.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.effPayload),
          },
          right: {
            label: 'DOW / OEW',
            value: `${w.oew.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(w.oew),
          },
        },
        {
          left: {
            label: 'MAX ZFW / TOW',
            value: `${toK(w.maxZfw)} / ${toK(w.maxTow)}`,
            color: 'muted',
            copyValue: `${toK(w.maxZfw)}/${toK(w.maxTow)}`,
          },
          right: {
            label: 'PROFILE',
            value: stats.balance.profile.isWidebody ? 'WIDEBODY' : 'NARROWBODY',
            color: 'magenta',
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
                setBoeingExecLit(!next);
                flashScratchpad(
                  next ? 'ACARS LOADSHEET ACCEPTED' : 'PRESS EXEC OR <ACCEPT TO CONFIRM',
                  next ? 'green' : 'amber'
                );
                return next;
              });
            },
          },
          right: {
            label: 'PRINTER / ACARS',
            value: 'PRINT / COPY >',
            color: 'white',
            onPress: handleCopyAcars,
          },
        },
      ];
    }

    // AIRBUS MCDU & UNIVERSAL FMS (INIT B / AOC LOAD / FUEL PRED)
    if (pageSlot === 'page1') {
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

    if (pageSlot === 'page2') {
      return [
        {
          left: {
            label: 'FLT NBR',
            value: flight.callsign,
            color: 'green',
            copyValue: flight.callsign,
          },
          right: {
            label: 'FROM / TO',
            value: `${flight.origin.icao}/${flight.destination.icao}`,
            color: 'green',
            copyValue: `${flight.origin.icao}/${flight.destination.icao}`,
          },
        },
        {
          left: {
            label: 'PAX TTL',
            value: `${stats.effPaxCount} PAX`,
            color: 'cyan',
            copyValue: String(stats.effPaxCount),
          },
          right: {
            label: 'PAX WT',
            value: `${stats.paxWeightTotal.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.paxWeightTotal),
          },
        },
        {
          left: {
            label: 'HOLD BAGS',
            value: `${w.bagCount} / ${w.bagWeightTotal}`,
            color: 'cyan',
            copyValue: String(w.bagWeightTotal),
          },
          right: {
            label: 'FREIGHT / CGO',
            value: `${stats.effCargoWeight.toLocaleString()} ${shortUnit}`,
            color: 'cyan',
            copyValue: String(stats.effCargoWeight),
          },
        },
        {
          left: {
            label: 'TRAFFIC LOAD',
            value: `${stats.effPayload.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(stats.effPayload),
          },
          right: {
            label: 'DOW / OEW',
            value: `${w.oew.toLocaleString()} ${shortUnit}`,
            color: 'green',
            copyValue: String(w.oew),
          },
        },
        {
          left: {
            label: 'MAX ZFW / TOW',
            value: `${toK(w.maxZfw)} / ${toK(w.maxTow)}`,
            color: 'muted',
            copyValue: `${toK(w.maxZfw)}/${toK(w.maxTow)}`,
          },
          right: {
            label: 'UNDERLOAD',
            value: `${signedNum(stats.minMargin)} ${stats.limiting}`,
            color: stats.minMargin >= 0 ? 'green' : 'danger',
            copyValue: String(stats.minMargin),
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
          },
          right: {
            label: 'PRINTER / ACARS',
            value: 'PRINT / COPY >',
            color: 'white',
            onPress: handleCopyAcars,
          },
        },
      ];
    }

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
          onPress: () => setPageSlot('page1'),
        },
      },
    ];
  }, [isBoeing, pageSlot, f, w, stats, flight, shortUnit, aocAccepted, acarsText]);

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

  const pageMeta: Record<CduPageSlot, { title: string; index: string; keyLabel: string }> = isBoeing
    ? {
        page1: { title: 'PERF INIT', index: '1/3 →', keyLabel: 'PERF INIT' },
        page2: { title: 'TAKEOFF REF', index: '← 2/3 →', keyLabel: 'TAKEOFF' },
        page3: { title: 'ACARS FINAL LOADSHEET', index: '← 3/3', keyLabel: 'ACARS' },
      }
    : {
        page1: { title: 'INIT FUEL PREDICTION', index: '1/3 →', keyLabel: 'INIT B' },
        page2: { title: 'AOC FINAL LOADSHEET', index: '← 2/3 →', keyLabel: 'AOC LOAD' },
        page3: { title: 'FUEL PREDICTION', index: '← 3/3', keyLabel: 'FUEL PRED' },
      };

  const defaultScratchpad =
    stats.minMargin < 0
      ? { text: 'CHECK WEIGHT — EXCEEDS STRUCTURAL LIMIT', tone: 'danger' as const }
      : boeingExecLit
      ? { text: 'LMC MODIFIED — PRESS EXEC TO CONFIRM', tone: 'amber' as const }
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

  const quickFmsItems = isBoeing
    ? [
        {
          id: 'zfw',
          label: 'ZFW',
          lsk: 'PERF INIT · 3L',
          value: toK(stats.effZfw),
          display: `${toK(stats.effZfw)} (${stats.effZfw.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'reserves',
          label: 'RESERVES (ALTN + FINRES)',
          lsk: 'PERF INIT · 4L',
          value: toK(stats.minDiversion),
          display: `${toK(stats.minDiversion)} (${stats.minDiversion.toLocaleString()} ${shortUnit})`,
        },
        {
          id: 'crz',
          label: 'CRZ ALT / COST INDEX',
          lsk: 'PERF INIT · 1R / 5L',
          value: `${flight.cruiseFl}/${flight.costIndex}`,
          display: `${flight.cruiseFl} · CI ${flight.costIndex}`,
        },
        {
          id: 'trim',
          label: 'CG %MAC / STAB TRIM',
          lsk: 'TAKEOFF REF · 2L / 2R',
          value: `${stats.towCg.toFixed(1)}/${stats.trimCompact}`,
          display: `${stats.towCg.toFixed(1)}% · ${stats.trimLabel}`,
        },
      ]
    : [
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

  const cduUnitClass = isBoeing
    ? 'mcdu-unit is-boeing'
    : isAirbus
    ? 'mcdu-unit'
    : 'mcdu-unit is-universal';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">Loadsheet — Weight, Balance & Fuel</h1>
          <div className="section-sub">
            {flight.callsign} · {flight.aircraftName} ({flight.registration}) ·{' '}
            {stats.balance.profile.label} · {stats.effPaxCount} PAX · Units {u}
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
              {cduTabLabel}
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

              {/* Underload, Limiting Weight & Aircraft-Specific Trim Strip */}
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
                  <span className="ls-cell-k">{stats.trimShortTitle}</span>
                  <span className="ls-cell-v">{stats.trimLabel}</span>
                </div>
              </div>

              {/* Interactive LMC — Last Minute Changes (Narrowbody / Widebody scaled) */}
              <div className="ls-lmc-box">
                <div className="ls-lmc-head">
                  <span className="ls-lmc-title">
                    LMC — LAST MINUTE CHANGES (MAX ±{stats.balance.lmcMaxAllowed.toLocaleString()}{' '}
                    {shortUnit} WITHOUT RE-ISSUE)
                  </span>
                  <div className="ls-lmc-actions">
                    <button
                      type="button"
                      className="ls-lmc-btn"
                      onClick={() => handleLmcAdjust(-1, 0)}
                    >
                      −1 PAX
                    </button>
                    <button
                      type="button"
                      className="ls-lmc-btn"
                      onClick={() => handleLmcAdjust(1, 0)}
                    >
                      +1 PAX
                    </button>
                    <button
                      type="button"
                      className="ls-lmc-btn"
                      onClick={() => handleLmcAdjust(0, stats.balance.cargoStep)}
                    >
                      +{stats.balance.cargoStep} CGO
                    </button>
                    {(lmcPaxDelta !== 0 || lmcCargoDelta !== 0) && (
                      <button type="button" className="ls-lmc-btn reset" onClick={handleLmcReset}>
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
                          <span>{stats.balance.profile.isWidebody ? 'AFT BULK' : 'CPT 3/4'}</span>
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
                      LMC TOTAL ({signedNum(stats.lmcTotalWeight)} {shortUnit}) EXCEEDS ±
                      {stats.balance.lmcMaxAllowed.toLocaleString()} {shortUnit} — REVISED LOADSHEET
                      REQUIRED
                    </div>
                  )}
                </div>
              </div>

              {/* Dispatch Sign-Off Footer */}
              <div className="ls-footer">
                <span>
                  ALTN {flight.alternate?.icao || 'NONE'} {f.alternateFuel.toLocaleString()} · FINRES{' '}
                  {f.finalReserveFuel.toLocaleString()} · EFOB {f.estLandingFuel.toLocaleString()}{' '}
                  {shortUnit}
                </span>
                <span>
                  PREPARED: SIMBRIEF LOAD CONTROL · CAPT: {aocAccepted ? 'ACCEPTED' : 'PENDING'}
                </span>
              </div>
            </div>

            <div className="ls-perforation bottom" />
          </section>

          {/* Right Companion Column: Aircraft-Specific CG Trim Envelope + Structural Margins */}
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
                <h2 className="panel-bar-title">Structural Utilization</h2>
                <span className="tag tag-muted">Limiting: {stats.limiting}</span>
              </div>
              <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { label: 'ZFW', act: stats.effZfw, max: w.maxZfw },
                  { label: 'TOW', act: stats.effTow, max: w.maxTow },
                  { label: 'LDW', act: stats.effLdw, max: w.maxLdw },
                ].map((item) => {
                  const pct =
                    item.max > 0 ? Math.min(100, Math.round((item.act / item.max) * 100)) : 0;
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
        /* Authentic Interactive Cockpit CDU (Auto-Switches: Airbus MCDU / Boeing FMC CDU / Universal FMS) */
        <div className="mcdu-layout">
          <section
            className={cduUnitClass}
            aria-label={`${cduTabLabel} Weight and Fuel Display`}
          >
            {/* 4 Corner Dzuz Cockpit Fasteners */}
            <span className="mcdu-screw tl" aria-hidden="true" />
            <span className="mcdu-screw tr" aria-hidden="true" />
            <span className="mcdu-screw bl" aria-hidden="true" />
            <span className="mcdu-screw br" aria-hidden="true" />

            {/* Top Hardware Annunciator Bar (Airbus vs Boeing Authentic Legends) */}
            <div className="mcdu-top-strip">
              <div className="mcdu-id-group">
                <span className="mcdu-plate">
                  {isBoeing ? 'FMC CDU 1' : isAirbus ? 'MCDU 1' : 'FMS CDU'} · {flight.aircraftIcao}
                </span>
                {isBoeing ? (
                  <>
                    <span className={`mcdu-annunc ${aocAccepted ? 'lit-ok' : ''}`}>CALL</span>
                    <span className={`mcdu-annunc ${scratchpadMsg || stats.minMargin < 0 ? 'lit-amber' : ''}`}>
                      MSG
                    </span>
                    <span className="mcdu-annunc">OFST</span>
                  </>
                ) : (
                  <>
                    <span className="mcdu-annunc lit-ok">FMGC</span>
                    <span className={`mcdu-annunc ${aocAccepted ? 'lit-cyan' : ''}`}>AOC</span>
                  </>
                )}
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
                {cduRows.map((row, idx) => {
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
                    <span>{pageMeta[pageSlot].title}</span>
                    <span style={{ color: '#94a3b8' }}>{pageMeta[pageSlot].index}</span>
                  </div>

                  {/* Lines 1-6: Synchronized LSK Data Rows */}
                  {cduRows.map((row, idx) => {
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
                {cduRows.map((row, idx) => {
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
                id="mcdu-key-page1"
                type="button"
                className={`mcdu-hw-key ${pageSlot === 'page1' ? 'active' : ''}`}
                onClick={() => setPageSlot('page1')}
              >
                {pageMeta.page1.keyLabel}
              </button>
              <button
                id="mcdu-key-page2"
                type="button"
                className={`mcdu-hw-key ${pageSlot === 'page2' ? 'active' : ''}`}
                onClick={() => setPageSlot('page2')}
              >
                {pageMeta.page2.keyLabel}
              </button>
              <button
                id="mcdu-key-page3"
                type="button"
                className={`mcdu-hw-key ${pageSlot === 'page3' ? 'active' : ''}`}
                onClick={() => setPageSlot('page3')}
              >
                {pageMeta.page3.keyLabel}
              </button>
              <button
                type="button"
                className="mcdu-hw-key"
                title="Previous Page"
                onClick={() => cyclePage(-1)}
              >
                ←
              </button>
              <button
                type="button"
                className="mcdu-hw-key"
                title="Next Page"
                onClick={() => cyclePage(1)}
              >
                →
              </button>
              <button
                type="button"
                className="mcdu-hw-key clr"
                title="Clear Scratchpad"
                onClick={() => setScratchpadMsg(null)}
              >
                CLR
              </button>
              {isBoeing ? (
                <button
                  id="mcdu-key-exec"
                  type="button"
                  className={`mcdu-hw-key exec ${boeingExecLit || !aocAccepted ? 'lit' : ''}`}
                  title="Execute / Confirm FMC Loadsheet"
                  onClick={handleBoeingExec}
                >
                  EXEC
                </button>
              ) : (
                <button
                  type="button"
                  className="mcdu-hw-key"
                  title="Copy ACARS Loadsheet"
                  onClick={handleCopyAcars}
                >
                  PRINT
                </button>
              )}
            </div>
          </section>

          {/* Companion Column: Manufacturer-Matched Quick FMS Copy + Dynamic CG Envelope */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="panel">
              <div className="panel-bar">
                <h2 className="panel-bar-title">
                  {isBoeing ? 'Quick Boeing FMC Entry' : 'Quick FMS Entry Copy'}
                </h2>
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
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 1,
                        }}
                      >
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
              balance={stats.balance}
              oew={w.oew}
              maxZfw={w.maxZfw}
              maxTow={w.maxTow}
              shortUnit={shortUnit}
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

  // Chart viewport bounds (left margin reserved for weight axis labels)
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
          {/* Horizontal Weight Reference Lines (MTOW, MZFW, OEW) */}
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
                fontFamily="var(--font-mono)"
                fill="var(--text-3)"
              >
                {row.label}
              </text>
            </g>
          ))}

          {/* Vertical MAC Grid Ticks */}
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
                  fontFamily="var(--font-mono)"
                  fill="var(--text-3)"
                >
                  {mac}%
                </text>
              </g>
            );
          })}

          {/* Aircraft-Specific Certified CG Envelope Polygon */}
          <polygon
            points={polygonPoints}
            fill={envelopeFill}
            stroke={envelopeStroke}
            strokeWidth="1.5"
          />

          {/* Fuel Burn CG Vector (TOW -> ZFW) */}
          <line
            x1={towX}
            y1={towY}
            x2={zfwX}
            y2={zfwY}
            stroke="var(--text-2)"
            strokeWidth="1.3"
            strokeDasharray="3 2"
          />

          {/* ZFW CG Point */}
          <circle cx={zfwX} cy={zfwY} r="4.8" fill="#22c55e" stroke="#ffffff" strokeWidth="1.4" />
          <text
            x={labelAlignLeft ? zfwX - 8 : zfwX + 8}
            y={zfwLabelY}
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="9.5"
            fontFamily="var(--font-mono)"
            fontWeight="700"
            fill="#22c55e"
          >
            ZFW {zfwCg.toFixed(1)}%
          </text>

          {/* TOW CG Point */}
          <circle cx={towX} cy={towY} r="4.8" fill={towColor} stroke="#ffffff" strokeWidth="1.4" />
          <text
            x={labelAlignLeft ? towX - 8 : towX + 8}
            y={towLabelY}
            textAnchor={labelAlignLeft ? 'end' : 'start'}
            fontSize="9.5"
            fontFamily="var(--font-mono)"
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
            fontSize: 11.5,
            color: 'var(--text-3)',
          }}
        >
          <span>
            {profile.label} ({profile.isWidebody ? 'Widebody' : 'Narrowbody'})
          </span>
          <span className="mono" style={{ fontSize: 10.5 }}>
            EST. CG · {shortUnit}×1K
          </span>
        </div>
      </div>
    </section>
  );
}
