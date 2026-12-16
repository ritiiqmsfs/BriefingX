import { ChevronRight, Volume2 } from 'lucide-react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  DecodedMetar,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

export type NavSection =
  | 'overview'
  | 'weather'
  | 'procedures'
  | 'eop'
  | 'weights'
  | 'spoken';

interface OverviewViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  depRunway: string;
  arrRunway: string;
  depMetar: DecodedMetar;
  arrMetar: DecodedMetar;
  depAtis: DecodedAtis | null;
  arrAtis: DecodedAtis | null;
  eop: EngineOutPlan;
  missed: ArrivalMissedApproachPlan;
  onNavigate: (section: NavSection) => void;
  onPlayBriefing: (phase: 'departure' | 'arrival') => void;
  onOpenImport: () => void;
}

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function VerticalFlightProfileSvg({
  cruiseFl,
  distanceNm,
  eteMin,
  sidIdent,
  starIdent,
}: {
  cruiseFl: string;
  distanceNm: number;
  eteMin: number;
  sidIdent: string;
  starIdent: string;
}) {
  return (
    <svg
      viewBox="0 0 360 88"
      width="100%"
      height="88"
      role="img"
      aria-label="Vertical flight profile"
      style={{ display: 'block', overflow: 'visible' }}
    >
      {/* Subtle altitude grid lines */}
      <line x1="12" y1="22" x2="348" y2="22" stroke="var(--line)" strokeDasharray="3 4" />
      <line x1="12" y1="68" x2="348" y2="68" stroke="var(--line-strong)" />

      {/* Subtle area fill under flight trajectory */}
      <path
        d="M 18 68 L 88 22 L 268 22 L 342 68 Z"
        fill="var(--accent-dim)"
      />

      {/* Trajectory polyline: Origin -> TOC -> TOD -> Destination */}
      <polyline
        points="18,68 88,22 268,22 342,68"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.2"
        strokeLinejoin="miter"
      />

      {/* Nodes */}
      <circle cx="18" cy="68" r="3.5" fill="var(--accent)" />
      <circle cx="88" cy="22" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="268" cy="22" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="342" cy="68" r="3.5" fill="var(--accent)" />

      {/* Technical labels */}
      <text
        x="178"
        y="14"
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fontFamily="var(--font-mono)"
        fill="var(--accent)"
      >
        {cruiseFl} · {distanceNm} NM · ETE {formatDuration(eteMin)}
      </text>
      <text
        x="114"
        y="40"
        textAnchor="start"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
        fill="var(--text-3)"
      >
        TOC · {sidIdent}
      </text>
      <text
        x="246"
        y="40"
        textAnchor="end"
        fontSize="9.5"
        fontFamily="var(--font-mono)"
        fill="var(--text-3)"
      >
        TOD · {starIdent}
      </text>
    </svg>
  );
}

export function OverviewView({
  phase,
  flight,
  depRunway,
  arrRunway,
  depMetar,
  arrMetar,
  depAtis,
  arrAtis,
  eop,
  missed,
  onNavigate,
  onPlayBriefing,
  onOpenImport,
}: OverviewViewProps) {
  const isDep = phase === 'departure';
  const metar = isDep ? depMetar : arrMetar;
  const atis = isDep ? depAtis : arrAtis;
  const activeRwy = isDep ? depRunway : arrRunway;

  const warnings: string[] = [];
  if (atis?.runwayMismatchWarning) warnings.push(atis.runwayMismatchWarning);
  if (isDep && eop.overweightLanding) {
    warnings.push(
      `Overweight early return: Est. TOW exceeds Max LDW by ${eop.overweightMargin.toLocaleString()} ${flight.weights.unit}.`
    );
  }
  for (const h of metar.highlights) {
    if (h.level === 'warning') warnings.push(h.text);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Full-Width Architectural Hero Dispatch Band */}
      <section className="hero-band">
        <div className="hero-band-top">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div className="hero-eyebrow">
              {isDep ? 'DEPARTURE DISPATCH' : 'ARRIVAL DISPATCH'} · {flight.aircraftName.toUpperCase()} ({flight.registration}) · AIRAC {flight.airac}
              {flight.isDemo ? ' · DEMO OFP' : ''}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={onOpenImport}>
                Import SimBrief OFP
              </button>
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => onPlayBriefing(phase)}
              >
                <Volume2 size={14} />
                Play {isDep ? 'Departure' : 'Arrival'} Briefing
              </button>
            </div>
          </div>

          <div className="hero-route-row">
            <div>
              <div className="hero-icao">{flight.origin.icao}</div>
              <div className="hero-airport-name">{flight.origin.name}</div>
              <div className="hero-rwy-line">
                RWY {depRunway || '--'} · SID {flight.sid.ident}
              </div>
            </div>

            <VerticalFlightProfileSvg
              cruiseFl={flight.cruiseFl}
              distanceNm={flight.routeDistanceNm}
              eteMin={flight.estTimeEnrouteMin}
              sidIdent={flight.sid.ident}
              starIdent={flight.star.ident}
            />

            <div style={{ textAlign: 'right' }}>
              <div className="hero-icao">{flight.destination.icao}</div>
              <div className="hero-airport-name">{flight.destination.name}</div>
              <div className="hero-rwy-line">
                RWY {arrRunway || '--'} · STAR {flight.star.ident}
              </div>
            </div>
          </div>
        </div>

        <div className="hero-telemetry-bar">
          <div className="hero-tel-cell">
            <span className="k-label">Callsign</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {flight.callsign}
            </span>
          </div>
          <div className="hero-tel-cell">
            <span className="k-label">Passengers</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {flight.weights.paxCount} PAX
            </span>
          </div>
          <div className="hero-tel-cell">
            <span className="k-label">Est. TOW</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {flight.weights.estTow.toLocaleString()} {flight.weights.unit}
            </span>
          </div>
          <div className="hero-tel-cell">
            <span className="k-label">Block Fuel</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              {flight.fuel.blockFuel.toLocaleString()} {flight.fuel.unit}
            </span>
          </div>
          <div className="hero-tel-cell">
            <span className="k-label">Cost Index</span>
            <span className="k-value" style={{ fontSize: 16 }}>
              CI {flight.costIndex}
            </span>
          </div>
        </div>
      </section>

      {/* Active Threats / Advisories (flat left-border strips) */}
      {warnings.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {warnings.map((w, idx) => (
            <div key={idx} className="notice notice-warn">
              <span>{w}</span>
              <span className="tag tag-warn">CAUTION</span>
            </div>
          ))}
        </div>
      )}

      {/* Structured Operational Briefing Ledger (replaces generic 2x2 SaaS cards) */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            {isDep ? 'Departure Briefing Checklist' : 'Arrival Briefing Checklist'}
          </h2>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
            SELECT SECTION TO INSPECT
          </span>
        </div>

        <div className="ledger" style={{ borderTop: 'none' }}>
          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('weather')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>
                  01
                </span>
                <strong className="display" style={{ fontSize: 15 }}>
                  {isDep ? `Departure Weather & ATIS (${flight.origin.icao})` : `Destination Weather & ATIS (${flight.destination.icao})`}
                </strong>
                <span
                  className={`tag ${
                    metar.flightCategory === 'VFR'
                      ? 'tag-ok'
                      : metar.flightCategory === 'MVFR'
                      ? 'tag-accent'
                      : 'tag-warn'
                  }`}
                >
                  {metar.flightCategory}
                </span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 26 }}>
                {metar.windSummary} · Vis {metar.visibilitySummary} · QNH {metar.qnhHpa ?? '----'} hPa
                {atis?.infoLetter ? ` · ATIS Info ${atis.infoLetter} (${atis.infoPhonetic})` : ''}
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>

          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('procedures')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>
                  02
                </span>
                <strong className="display" style={{ fontSize: 15 }}>
                  {isDep ? `SID & Initial Routing — ${flight.sid.ident}` : `STAR & Descent — ${flight.star.ident}`}
                </strong>
                <span className="tag tag-muted">RWY {activeRwy || '--'}</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 26 }}>
                {isDep
                  ? `Exit ${flight.sid.transition} · Init Climb ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft · TA ${flight.origin.transitionAltFt.toLocaleString()} ft · MSA ${flight.sid.msaFt.toLocaleString()} ft`
                  : `Entry ${flight.star.transition} · Expected ${missed.expectedApproach} · TRL ${flight.destination.transitionLevel} · MSA ${flight.star.msaFt.toLocaleString()} ft`}
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>

          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('eop')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>
                  03
                </span>
                <strong className="display" style={{ fontSize: 15 }}>
                  {isDep ? 'Engine Out Procedures (EOP / EOSID)' : 'Missed Approach & OEI Go-Around'}
                </strong>
                <span className={`tag ${isDep && eop.overweightLanding ? 'tag-danger' : 'tag-warn'}`}>
                  {isDep
                    ? `EO ACCEL ${eop.eoAccelAltFt.toLocaleString()} FT`
                    : `MAA ${missed.missedApproachAltFt.toLocaleString()} FT`}
                </span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 26 }}>
                {eop.familyLabel} SOP ({flight.aircraftIcao}) ·{' '}
                {isDep
                  ? eop.overweightLanding
                    ? 'Overweight Landing procedure required on immediate return'
                    : 'Within Max Landing Weight for immediate return'
                  : `Min Diversion Fuel ${missed.decisionFuel.toLocaleString()} ${flight.fuel.unit}`}
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>

          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('weights')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>
                  04
                </span>
                <strong className="display" style={{ fontSize: 15 }}>
                  Loadsheet — Weights, Passengers & Fuel
                </strong>
                <span className="tag tag-ok">{flight.weights.paxCount} PAX</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 26 }}>
                ZFW {flight.weights.estZfw.toLocaleString()} · TOW {flight.weights.estTow.toLocaleString()} · Est. LDW{' '}
                {flight.weights.estLdw.toLocaleString()} · Block Fuel {flight.fuel.blockFuel.toLocaleString()} {flight.weights.unit}
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>

          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('spoken')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>
                  05
                </span>
                <strong className="display" style={{ fontSize: 15 }}>
                  Spoken Flight Deck Briefing (Text-to-Speech)
                </strong>
                <span className="tag tag-accent">AUDIO STUDIO</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 26 }}>
                5-chapter Standard Aviation English captain readout with aviation phonetics
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>
        </div>
      </section>
    </div>
  );
}
