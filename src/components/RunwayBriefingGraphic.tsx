import { useMemo, useState } from 'react';
import type { DecodedMetar, FlightPlan } from '../types/aviation';
import { hasMetarPrecipitation } from '../engine/temEngine';

interface RunwayBriefingGraphicProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  metar: DecodedMetar;
}

type SurfaceCondition = 'DRY' | 'WET' | 'CONTAMINATED';

function getReciprocalRunway(rwy: string): string {
  const m = (rwy || '').toUpperCase().match(/^(\d{1,2})([LCR])?$/);
  if (!m) return '--';
  let num = parseInt(m[1], 10);
  num = num > 18 ? num - 18 : num + 18;
  const oppSide: Record<string, string> = { L: 'R', R: 'L', C: 'C' };
  const side = m[2] ? oppSide[m[2]] || '' : '';
  return `${String(num).padStart(2, '0')}${side}`;
}

function normRwy(rwy: string): string {
  return (rwy || '').trim().toUpperCase().replace(/^0(?=\d)/, '');
}

// Authentic WMO/ICAO Meteorological Windbarb SVG centered at (cx, cy)
// Rotated so the shaft points INTO the direction the wind is coming FROM relative to the runway axis (up = headwind)
function MeteorologicalWindbarb({
  cx,
  cy,
  relAngleDeg,
  speedKt,
}: {
  cx: number;
  cy: number;
  relAngleDeg: number | null;
  speedKt: number | null;
}) {
  const spd = speedKt ?? 0;

  if (relAngleDeg === null || spd < 3) {
    return (
      <g>
        <circle cx={cx} cy={cy} r="10" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <circle cx={cx} cy={cy} r="4" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
        <text
          x={cx}
          y={cy + 26}
          textAnchor="middle"
          fontSize="10"
          fontFamily="var(--font-mono)"
          fill="var(--text-2)"
        >
          CALM
        </text>
      </g>
    );
  }

  // Round to nearest 5 kt per WMO convention
  let remaining = Math.round(spd / 5) * 5;
  const pennants = Math.floor(remaining / 50);
  remaining %= 50;
  const fullBarbs = Math.floor(remaining / 10);
  remaining %= 10;
  const halfBarbs = Math.floor(remaining / 5);

  const shaftLen = 44;
  const elements: React.ReactNode[] = [];
  let cursor = -shaftLen; // tip of shaft is at (0, -shaftLen), base is at (0, 0)

  for (let i = 0; i < pennants; i++) {
    elements.push(
      <polygon
        key={`p-${i}`}
        points={`0,${cursor} 16,${cursor + 5} 0,${cursor + 10}`}
        fill="var(--warn)"
      />
    );
    cursor += 12;
  }

  for (let i = 0; i < fullBarbs; i++) {
    elements.push(
      <line
        key={`f-${i}`}
        x1="0"
        y1={cursor}
        x2="16"
        y2={cursor - 5}
        stroke="var(--warn)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    );
    cursor += 7;
  }

  for (let i = 0; i < halfBarbs; i++) {
    // WMO rule: if only a single 5 kt barb, offset slightly inward from tip
    const pos = pennants === 0 && fullBarbs === 0 ? cursor + 6 : cursor;
    elements.push(
      <line
        key={`h-${i}`}
        x1="0"
        y1={pos}
        x2="9"
        y2={pos - 3}
        stroke="var(--warn)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    );
    cursor += 7;
  }

  // Runway runs left -> right (90° in SVG coordinates), so headwind from straight ahead comes from +90° (right side)
  // Relative angle 0° = straight headwind -> shaft should point right (+90° in SVG rotate)
  const svgRot = 90 + relAngleDeg;

  return (
    <g>
      <g transform={`translate(${cx} ${cy}) rotate(${svgRot})`}>
        {/* Shaft from center outward into wind origin */}
        <line
          x1="0"
          y1="0"
          x2="0"
          y2={-shaftLen}
          stroke="var(--warn)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Arrowhead at center pointing downwind */}
        <circle cx="0" cy="0" r="3.5" fill="var(--warn)" />
        {elements}
      </g>
    </g>
  );
}

export function RunwayBriefingGraphic({
  phase,
  flight,
  activeRunway,
  metar,
}: RunwayBriefingGraphicProps) {
  const isDep = phase === 'departure';
  const airport = isDep ? flight.origin : flight.destination;

  const tlrTo = isDep ? flight.tlrTakeoff ?? null : null;
  const tlrLdg = !isDep ? flight.tlrLanding ?? null : null;
  const tlrMatchesRunway = isDep
    ? Boolean(tlrTo && (!tlrTo.runway || normRwy(tlrTo.runway) === normRwy(activeRunway)))
    : Boolean(tlrLdg && (!tlrLdg.runway || normRwy(tlrLdg.runway) === normRwy(activeRunway)));

  const matchedTlrTo = tlrMatchesRunway ? tlrTo : null;
  const matchedTlrLdg = tlrMatchesRunway ? tlrLdg : null;

  const autoWet = hasMetarPrecipitation(metar);
  const initialSurface: SurfaceCondition = matchedTlrTo
    ? matchedTlrTo.surfaceCondition
    : matchedTlrLdg
    ? matchedTlrLdg.surfaceCondition
    : autoWet
    ? 'WET'
    : 'DRY';

  const defaultLenFt =
    matchedTlrTo?.lengthFt || matchedTlrLdg?.lengthFt || airport.runwayLengthFt;
  const defaultLenM = Math.round(defaultLenFt * 0.3048);

  const [surface, setSurface] = useState<SurfaceCondition>(initialSurface);
  const [customLengthM, setCustomLengthM] = useState<number>(defaultLenM);

  const rwyLengthM = customLengthM > 600 ? customLengthM : defaultLenM;
  const rwyLengthFt = Math.round(rwyLengthM * 3.28084);
  const userOverrodeTlr = surface !== initialSurface || Math.abs(rwyLengthM - defaultLenM) > 15;

  const reciprocal = getReciprocalRunway(activeRunway);

  // Compute Takeoff/Stop or Landing roll & safety margins — preferring real SimBrief TLR when active
  const perf = useMemo(() => {
    const hw = metar.windComponents?.headwindKt ?? 0;
    const xw = metar.windComponents?.crosswindKt ?? 0;
    const gustXw = metar.windComponents?.gustCrosswindKt ?? xw;
    const maxXwLimit = surface === 'DRY' ? 35 : surface === 'WET' ? 25 : 15;
    const maxTwLimit = 10;

    // 1) Real SimBrief Takeoff TLR when available & not manually overridden
    if (isDep && matchedTlrTo && !userOverrodeTlr && matchedTlrTo.distanceMarginFt !== null) {
      const marginM = Math.round(matchedTlrTo.distanceMarginFt * 0.3048);
      const asdrM = Math.max(400, rwyLengthM - marginM);
      const torrM = Math.max(350, Math.round(asdrM * 0.84));
      const rollPct = Math.min(95, Math.max(16, (torrM / rwyLengthM) * 100));
      const stopPct = Math.min(98, Math.max(rollPct + 5, (asdrM / rwyLengthM) * 100));

      return {
        source: 'tlr' as const,
        primaryLabel: 'Takeoff Roll (TLR)',
        primaryM: torrM,
        secondaryLabel: 'Stop / Limit Dist (TLR)',
        secondaryM: asdrM,
        marginM,
        rollPct,
        stopPct,
        maxXwLimit,
        maxTwLimit,
        xwUsed: Math.max(xw, gustXw),
        twUsed: hw < 0 ? Math.abs(hw) : 0,
      };
    }

    // 2) Real SimBrief Landing TLR when available & not manually overridden
    if (
      !isDep &&
      matchedTlrLdg &&
      !userOverrodeTlr &&
      (matchedTlrLdg.factoredDistFt !== null || matchedTlrLdg.actualDistFt !== null)
    ) {
      const actualM = Math.round(
        (matchedTlrLdg.actualDistFt ?? Math.round((matchedTlrLdg.factoredDistFt ?? 4500) / 1.15)) *
          0.3048
      );
      const factoredM = Math.round(
        (matchedTlrLdg.factoredDistFt ?? Math.round(actualM * 3.28084 * 1.15)) * 0.3048
      );
      const marginM =
        matchedTlrLdg.distanceMarginFt !== null
          ? Math.round(matchedTlrLdg.distanceMarginFt * 0.3048)
          : rwyLengthM - factoredM;
      const rollPct = Math.min(94, Math.max(16, (actualM / rwyLengthM) * 100));
      const stopPct = Math.min(98, Math.max(rollPct + 4, (factoredM / rwyLengthM) * 100));

      return {
        source: 'tlr' as const,
        primaryLabel: 'Actual LDR (TLR)',
        primaryM: actualM,
        secondaryLabel: 'Factored LDR (TLR)',
        secondaryM: factoredM,
        marginM,
        rollPct,
        stopPct,
        maxXwLimit,
        maxTwLimit,
        xwUsed: Math.max(xw, gustXw),
        twUsed: hw < 0 ? Math.abs(hw) : 0,
      };
    }

    // 3) Fallback engineering estimator (when OFP has no TLR or pilot changed surface/length)
    const weightRatio = isDep
      ? flight.weights.maxTow > 0
        ? flight.weights.estTow / flight.weights.maxTow
        : 0.85
      : flight.weights.maxLdw > 0
      ? flight.weights.estLdw / flight.weights.maxLdw
      : 0.85;

    const surfFactor = surface === 'DRY' ? 1.0 : surface === 'WET' ? 1.18 : 1.42;
    const windFactor = hw >= 0 ? Math.max(0.84, 1 - hw * 0.008) : 1 + Math.abs(hw) * 0.025;

    if (isDep) {
      const baseTorrM = 1350 + weightRatio * 720;
      const torrM = Math.round(baseTorrM * windFactor * (surface === 'DRY' ? 1 : 1.04));
      const asdrM = Math.round((baseTorrM + 360) * windFactor * surfFactor);
      const marginM = rwyLengthM - asdrM;
      const rollPct = Math.min(96, Math.max(18, (torrM / rwyLengthM) * 100));
      const stopPct = Math.min(98, Math.max(rollPct + 6, (asdrM / rwyLengthM) * 100));

      return {
        source: 'est' as const,
        primaryLabel: 'Est. Takeoff Roll',
        primaryM: torrM,
        secondaryLabel: 'V1 Stop Distance (ASDR)',
        secondaryM: asdrM,
        marginM,
        rollPct,
        stopPct,
        maxXwLimit,
        maxTwLimit,
        xwUsed: Math.max(xw, gustXw),
        twUsed: hw < 0 ? Math.abs(hw) : 0,
      };
    } else {
      const baseLdrM = 1100 + weightRatio * 520;
      const ldrM = Math.round(baseLdrM * windFactor * surfFactor);
      const factoredLdrM = Math.round(ldrM * 1.15);
      const marginM = rwyLengthM - factoredLdrM;
      const rollPct = Math.min(94, Math.max(18, (ldrM / rwyLengthM) * 100));
      const stopPct = Math.min(98, Math.max(rollPct + 5, (factoredLdrM / rwyLengthM) * 100));

      return {
        source: 'est' as const,
        primaryLabel: 'Est. Landing Roll',
        primaryM: ldrM,
        secondaryLabel: 'Factored LDR (+15%)',
        secondaryM: factoredLdrM,
        marginM,
        rollPct,
        stopPct,
        maxXwLimit,
        maxTwLimit,
        xwUsed: Math.max(xw, gustXw),
        twUsed: hw < 0 ? Math.abs(hw) : 0,
      };
    }
  }, [
    isDep,
    flight.weights,
    metar.windComponents,
    surface,
    rwyLengthM,
    matchedTlrTo,
    matchedTlrLdg,
    userOverrodeTlr,
  ]);

  // Relative wind angle against active runway heading
  const relWindAngle = useMemo(() => {
    const rwyHeading = metar.windComponents?.runwayHeading;
    if (typeof metar.windDirDeg !== 'number' || rwyHeading === undefined) {
      return null;
    }
    let diff = metar.windDirDeg - rwyHeading;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return diff;
  }, [metar.windDirDeg, metar.windComponents]);

  const marginStatus =
    perf.marginM < 250 ? 'danger' : perf.marginM < 600 ? 'warn' : 'ok';
  const xwExceeded = perf.xwUsed > perf.maxXwLimit;
  const twExceeded = perf.twUsed > perf.maxTwLimit;

  // Runway geometry inside 860x224 viewBox
  const rwyX = 56;
  const rwyW = 550;
  const rwyY = 66;
  const rwyH = 74;
  const rollX = rwyX + (rwyW * perf.rollPct) / 100;
  const stopX = rwyX + (rwyW * perf.stopPct) / 100;

  return (
    <section className="panel">
      <div className="panel-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 className="panel-bar-title">
            Runway Briefing & Windbarb — {airport.icao} RWY {activeRunway || '--'}
          </h2>
          <span className={`tag tag-${marginStatus}`}>
            {perf.marginM >= 0
              ? `+${perf.marginM.toLocaleString()} M MARGIN`
              : `${perf.marginM.toLocaleString()} M DEFICIT`}
          </span>
          <span className={`tag ${perf.source === 'tlr' ? 'tag-accent' : 'tag-muted'}`}>
            {perf.source === 'tlr' ? 'SIMBRIEF TLR' : 'ESTIMATED'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="field-label">Length (m)</span>
            <input
              type="number"
              className="input mono"
              style={{ width: 92, padding: '5px 8px' }}
              min={800}
              max={5500}
              step={50}
              value={rwyLengthM}
              onChange={(e) => setCustomLengthM(Number(e.target.value) || defaultLenM)}
            />
          </div>
          <div style={{ display: 'inline-flex', gap: 4 }}>
            {(['DRY', 'WET', 'CONTAMINATED'] as SurfaceCondition[]).map((cond) => (
              <button
                key={cond}
                type="button"
                className={`btn btn-sm ${surface === cond ? 'btn-accent' : ''}`}
                onClick={() => setSurface(cond)}
              >
                {cond === 'CONTAMINATED' ? 'CONTAM' : cond}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Compact SimBrief TLR V-Speeds / Config Strip (only rendered when OFP includes TLR for this runway) */}
        {isDep && matchedTlrTo && (matchedTlrTo.v1 || matchedTlrTo.vr || matchedTlrTo.v2 || matchedTlrTo.flaps) && (
          <div className="tlr-strip" aria-label="SimBrief Takeoff Performance TLR">
            <span className="tlr-badge">TLR TAKEOFF</span>
            {matchedTlrTo.v1 !== null && (
              <span className="tlr-item">
                <span className="tlr-k">V1</span>
                <strong className="mono tlr-v">{matchedTlrTo.v1}</strong>
              </span>
            )}
            {matchedTlrTo.vr !== null && (
              <span className="tlr-item">
                <span className="tlr-k">VR</span>
                <strong className="mono tlr-v">{matchedTlrTo.vr}</strong>
              </span>
            )}
            {matchedTlrTo.v2 !== null && (
              <span className="tlr-item">
                <span className="tlr-k">V2</span>
                <strong className="mono tlr-v">{matchedTlrTo.v2}</strong>
              </span>
            )}
            {(matchedTlrTo.thrustSetting || matchedTlrTo.flexTempC !== null) && (
              <span className="tlr-item">
                <span className="tlr-k">THRUST</span>
                <strong className="mono tlr-v" style={{ color: 'var(--accent)' }}>
                  {matchedTlrTo.flexTempC !== null
                    ? `${matchedTlrTo.thrustSetting || 'FLEX'} ${matchedTlrTo.flexTempC}°C`
                    : matchedTlrTo.thrustSetting}
                </strong>
              </span>
            )}
            {matchedTlrTo.flaps && (
              <span className="tlr-item">
                <span className="tlr-k">FLAPS</span>
                <strong className="mono tlr-v">{matchedTlrTo.flaps}</strong>
              </span>
            )}
            {matchedTlrTo.limitCode && (
              <span className="tlr-item" style={{ marginLeft: 'auto' }}>
                <span className="tlr-k">LIMIT</span>
                <strong className="mono tlr-v">{matchedTlrTo.limitCode}</strong>
              </span>
            )}
          </div>
        )}

        {!isDep && matchedTlrLdg && (matchedTlrLdg.vref || matchedTlrLdg.flaps || matchedTlrLdg.brakeSetting) && (
          <div className="tlr-strip" aria-label="SimBrief Landing Performance TLR">
            <span className="tlr-badge">TLR LANDING</span>
            {matchedTlrLdg.vref !== null && (
              <span className="tlr-item">
                <span className="tlr-k">VREF</span>
                <strong className="mono tlr-v" style={{ color: 'var(--accent)' }}>
                  {matchedTlrLdg.vref} KT
                </strong>
              </span>
            )}
            {matchedTlrLdg.flaps && (
              <span className="tlr-item">
                <span className="tlr-k">FLAPS</span>
                <strong className="mono tlr-v">{matchedTlrLdg.flaps}</strong>
              </span>
            )}
            {matchedTlrLdg.brakeSetting && (
              <span className="tlr-item">
                <span className="tlr-k">BRAKE</span>
                <strong className="mono tlr-v">{matchedTlrLdg.brakeSetting}</strong>
              </span>
            )}
            {matchedTlrLdg.factoredDistFt !== null && (
              <span className="tlr-item" style={{ marginLeft: 'auto' }}>
                <span className="tlr-k">FACTORED LDR</span>
                <strong className="mono tlr-v">
                  {Math.round(matchedTlrLdg.factoredDistFt * 0.3048).toLocaleString()} M
                </strong>
              </span>
            )}
          </div>
        )}

        {/* Precision SVG Graphical Runway + Margins + True Meteorological Windbarb */}
        <div
          style={{
            background: 'var(--bg-inset)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius)',
            padding: '12px 14px',
            overflowX: 'auto',
          }}
        >
          <svg
            viewBox="0 0 860 224"
            width="100%"
            style={{ minWidth: 680, display: 'block' }}
            role="img"
            aria-label={`Graphical runway ${activeRunway} briefing diagram with margins and windbarb`}
          >
            {/* Dimension Header Bar above Runway */}
            <line x1={rwyX} y1="26" x2={rwyX + rwyW} y2="26" stroke="var(--line-strong)" strokeWidth="1" />
            <line x1={rwyX} y1="20" x2={rwyX} y2="32" stroke="var(--line-strong)" strokeWidth="1.2" />
            <line x1={rwyX + rwyW} y1="20" x2={rwyX + rwyW} y2="32" stroke="var(--line-strong)" strokeWidth="1.2" />
            <text
              x={rwyX + rwyW / 2}
              y="19"
              textAnchor="middle"
              fontSize="11"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill="var(--text-2)"
            >
              {isDep ? 'TORA / ASDA' : 'LDA'} · {rwyLengthM.toLocaleString()} M ({rwyLengthFt.toLocaleString()} FT) · {surface}
            </text>

            {/* Clearway / Stopway Shoulder */}
            <rect
              x={rwyX - 16}
              y={rwyY - 8}
              width={rwyW + 32}
              height={rwyH + 16}
              rx="2"
              fill="var(--bg-panel)"
              stroke="var(--line)"
            />

            {/* Main Asphalt Runway Surface */}
            <rect
              x={rwyX}
              y={rwyY}
              width={rwyW}
              height={rwyH}
              fill="#1e2530"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1.2"
            />

            {/* Performance Roll Overlay (Teal) */}
            <rect
              x={rwyX}
              y={rwyY + 1}
              width={Math.max(0, rollX - rwyX)}
              height={rwyH - 2}
              fill="rgba(0, 196, 212, 0.22)"
            />

            {/* Stop / Factored Buffer Zone (Amber) */}
            <rect
              x={rollX}
              y={rwyY + 1}
              width={Math.max(0, stopX - rollX)}
              height={rwyH - 2}
              fill="rgba(245, 158, 11, 0.24)"
            />

            {/* Remaining Safety Margin Zone (Emerald or Danger) */}
            <rect
              x={stopX}
              y={rwyY + 1}
              width={Math.max(0, rwyX + rwyW - stopX)}
              height={rwyH - 2}
              fill={
                marginStatus === 'danger'
                  ? 'rgba(244, 63, 94, 0.24)'
                  : 'rgba(34, 197, 94, 0.18)'
              }
            />

            {/* Left Piano Keys (Active Threshold) */}
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <rect
                key={`lk-${k}`}
                x={rwyX + 6}
                y={rwyY + 7 + k * 10.5}
                width="18"
                height="4.5"
                fill="rgba(255,255,255,0.82)"
              />
            ))}

            {/* Right Piano Keys (Opposite Threshold) */}
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <rect
                key={`rk-${k}`}
                x={rwyX + rwyW - 24}
                y={rwyY + 7 + k * 10.5}
                width="18"
                height="4.5"
                fill="rgba(255,255,255,0.45)"
              />
            ))}

            {/* Aiming Point Markers */}
            <rect x={rwyX + 94} y={rwyY + 12} width="26" height="8" fill="rgba(255,255,255,0.75)" />
            <rect x={rwyX + 94} y={rwyY + rwyH - 20} width="26" height="8" fill="rgba(255,255,255,0.75)" />

            {/* Runway Centerline Dashes */}
            <line
              x1={rwyX + 78}
              y1={rwyY + rwyH / 2}
              x2={rwyX + rwyW - 78}
              y2={rwyY + rwyH / 2}
              stroke="rgba(255,255,255,0.72)"
              strokeWidth="2"
              strokeDasharray="16 12"
            />

            {/* Active Runway Designator (Left, oriented) */}
            <text
              x={rwyX + 49}
              y={rwyY + rwyH / 2 + 5}
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fontFamily="var(--font-mono)"
              fill="#ffffff"
            >
              {activeRunway || '--'}
            </text>

            {/* Reciprocal Designator (Right) */}
            <text
              x={rwyX + rwyW - 49}
              y={rwyY + rwyH / 2 + 5}
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fontFamily="var(--font-mono)"
              fill="rgba(255,255,255,0.55)"
            >
              {reciprocal}
            </text>

            {/* Direction of Movement Arrow */}
            <path
              d={`M ${rwyX - 38} ${rwyY + rwyH / 2} L ${rwyX - 18} ${rwyY + rwyH / 2}`}
              stroke="var(--accent)"
              strokeWidth="2.4"
            />
            <polygon
              points={`${rwyX - 14},${rwyY + rwyH / 2} ${rwyX - 22},${rwyY + rwyH / 2 - 5} ${rwyX - 22},${rwyY + rwyH / 2 + 5}`}
              fill="var(--accent)"
            />

            {/* Vertical Marker Lines for Roll & Stop/Factored Distance */}
            <line x1={rollX} y1={rwyY - 12} x2={rollX} y2={rwyY + rwyH + 16} stroke="#00c4d4" strokeWidth="1.8" strokeDasharray="3 3" />
            <text x={rollX} y={rwyY - 17} textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700" fill="#00c4d4">
              {isDep ? 'LIFTOFF' : 'ROLLOUT'} {perf.primaryM}m
            </text>

            <line x1={stopX} y1={rwyY} x2={stopX} y2={rwyY + rwyH + 28} stroke="#f59e0b" strokeWidth="1.8" />
            <text x={stopX} y={rwyY + rwyH + 41} textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fontWeight="700" fill="#f59e0b">
              {isDep ? 'ASDR (RTO)' : 'FACTORED LDR'} {perf.secondaryM}m
            </text>

            {/* Remaining Margin Callout under right end */}
            <text
              x={Math.min(rwyX + rwyW - 10, (stopX + rwyX + rwyW) / 2)}
              y={rwyY + rwyH + 22}
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill={marginStatus === 'danger' ? '#f43f5e' : '#22c55e'}
            >
              {perf.marginM >= 0 ? `REM +${perf.marginM}m` : `SHORT ${perf.marginM}m`}
            </text>

            {/* Right Panel: Meteorological Windbarb Station */}
            <line x1="646" y1="16" x2="646" y2="204" stroke="var(--line)" />

            <text
              x="752"
              y="24"
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill="var(--text-3)"
            >
              WINDBARB (REL. TO RWY {activeRunway || '--'})
            </text>

            {/* Compass Ring for Windbarb */}
            <circle cx="752" cy="102" r="54" fill="var(--bg-panel)" stroke="var(--line-strong)" strokeWidth="1.2" />
            {/* Miniature Runway Reference inside Windbarb Ring (horizontal = active runway left -> right) */}
            <line x1="708" y1="102" x2="796" y2="102" stroke="var(--line-strong)" strokeWidth="6" />
            <polygon points="798,102 790,98 790,106" fill="var(--accent)" />

            <MeteorologicalWindbarb
              cx={752}
              cy={102}
              relAngleDeg={relWindAngle}
              speedKt={metar.windSpeedKt}
            />

            <text
              x="752"
              y="179"
              textAnchor="middle"
              fontSize="12"
              fontFamily="var(--font-mono)"
              fontWeight="700"
              fill="var(--text)"
            >
              {metar.windSpeedKt === null
                ? 'NO WIND'
                : metar.windSpeedKt === 0
                ? 'CALM'
                : (
                  <>
                    {metar.windDirDeg === 'VRB'
                      ? 'VRB'
                      : `${String(metar.windDirDeg ?? 0).padStart(3, '0')}°`}
                    {' / '}
                    {metar.windSpeedKt}
                    {metar.windGustKt ? (
                      <tspan fill="var(--danger)">G{metar.windGustKt}</tspan>
                    ) : null}
                    {' KT'}
                  </>
                )}
            </text>
            {metar.windVariableRange && (
              <text
                x="752"
                y="195"
                textAnchor="middle"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fontWeight="600"
                fill="var(--warn)"
              >
                VRB {metar.windVariableRange}
              </text>
            )}
            <text
              x="752"
              y={metar.windVariableRange ? '211' : '198'}
              textAnchor="middle"
              fontSize="9.5"
              fontFamily="var(--font-mono)"
              fill="var(--text-3)"
            >
              50KT ▲ · 10KT ━ · 5KT ╸
            </text>
          </svg>
        </div>

        {/* Runway Margin & Wind Limit Strip */}
        <div className="split-4">
          <div className="grid-cell">
            <span className="k-label">{perf.primaryLabel}</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {perf.primaryM.toLocaleString()} m
            </span>
            <span className="k-note">
              {Math.round(perf.primaryM * 3.28084).toLocaleString()} ft est.
            </span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Runway Margin</span>
            <span
              className="k-value"
              style={{
                fontSize: 16,
                color:
                  marginStatus === 'danger'
                    ? 'var(--danger)'
                    : marginStatus === 'warn'
                    ? 'var(--warn)'
                    : 'var(--ok)',
              }}
            >
              {perf.marginM >= 0 ? '+' : ''}
              {perf.marginM.toLocaleString()} m
            </span>
            <span className="k-note">
              After {isDep ? 'RTO stop (ASDR)' : 'factored LDR'}
            </span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Crosswind Margin</span>
            <span
              className="k-value"
              style={{
                fontSize: 16,
                color: xwExceeded ? 'var(--danger)' : 'var(--text)',
              }}
            >
              {perf.xwUsed} / {perf.maxXwLimit} kt
            </span>
            <span className="k-note">
              {metar.windComponents
                ? `${metar.windComponents.crosswindSide} (${surface} limit)`
                : `${surface} limit`}
            </span>
          </div>
          <div className="grid-cell">
            <span className="k-label">Head / Tailwind</span>
            <span
              className="k-value"
              style={{
                fontSize: 16,
                color: twExceeded ? 'var(--danger)' : 'var(--ok)',
              }}
            >
              {metar.windComponents
                ? metar.windComponents.headwindKt >= 0
                  ? `HW ${metar.windComponents.headwindKt} kt`
                  : `TW ${Math.abs(metar.windComponents.headwindKt)} / ${perf.maxTwLimit} kt`
                : 'CALM / VRB'}
            </span>
            <span className="k-note">Max tailwind 10 kt</span>
          </div>
        </div>
      </div>
    </section>
  );
}
