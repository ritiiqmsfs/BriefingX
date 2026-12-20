import { ChevronRight } from 'lucide-react';
import type {
  ArrivalMissedApproachPlan,
  DecodedAtis,
  DecodedMetar,
  EngineOutPlan,
  FlightPlan,
} from '../types/aviation';

export type NavSection = 'overview' | 'weather' | 'procedures' | 'eop' | 'weights';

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
}: {
  cruiseFl: string;
  distanceNm: number;
  eteMin: number;
}) {
  return (
    <svg
      viewBox="0 0 360 76"
      width="100%"
      height="76"
      role="img"
      aria-label="Vertical flight profile"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <line x1="12" y1="24" x2="348" y2="24" stroke="var(--line)" strokeDasharray="3 4" />
      <line x1="12" y1="62" x2="348" y2="62" stroke="var(--line-strong)" />

      <path d="M 18 62 L 88 24 L 268 24 L 342 62 Z" fill="var(--accent-dim)" />

      <polyline
        points="18,62 88,24 268,24 342,62"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.2"
        strokeLinejoin="miter"
      />

      <circle cx="18" cy="62" r="3.5" fill="var(--accent)" />
      <circle cx="88" cy="24" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="268" cy="24" r="3" fill="var(--bg-panel)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="342" cy="62" r="3.5" fill="var(--accent)" />

      <text
        x="178"
        y="15"
        textAnchor="middle"
        fontSize="11"
        fontWeight="600"
        fontFamily="var(--font-mono)"
        fill="var(--accent)"
      >
        {cruiseFl} · {distanceNm} NM · ETE {formatDuration(eteMin)}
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Clean Hero Dispatch Band (no duplicated Top Bar buttons or callsign) */}
      <section className="hero-band">
        <div className="hero-band-top">
          <div className="hero-eyebrow">
            {isDep ? 'Departure Dispatch' : 'Arrival Dispatch'} · {flight.aircraftName} (
            {flight.registration}) · AIRAC {flight.airac}
          </div>

          <div className="hero-route-row">
            <div>
              <div className="hero-icao">{flight.origin.icao}</div>
              <div className="hero-airport-name">{flight.origin.name}</div>
              <div className="hero-rwy-line">
                RWY {depRunway || '--'} · {flight.sid.ident}
              </div>
            </div>

            <VerticalFlightProfileSvg
              cruiseFl={flight.cruiseFl}
              distanceNm={flight.routeDistanceNm}
              eteMin={flight.estTimeEnrouteMin}
            />

            <div style={{ textAlign: 'right' }}>
              <div className="hero-icao">{flight.destination.icao}</div>
              <div className="hero-airport-name">{flight.destination.name}</div>
              <div className="hero-rwy-line">
                RWY {arrRunway || '--'} · {flight.star.ident}
              </div>
            </div>
          </div>
        </div>

        <div className="hero-telemetry-bar" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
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

      {/* Concise 4-Item Briefing Checklist */}
      <section className="panel">
        <div className="panel-bar">
          <h2 className="panel-bar-title">
            {isDep ? 'Departure Briefing' : 'Arrival Briefing'}
          </h2>
          <span className="k-label">4 Sections</span>
        </div>

        <div className="ledger" style={{ borderTop: 'none' }}>
          <button
            type="button"
            className="ledger-row clickable"
            onClick={() => onNavigate('weather')}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="checklist-idx">01</span>
                <strong style={{ fontSize: 14.5, fontWeight: 600 }}>
                  Weather, Runway & ATIS ({isDep ? flight.origin.icao : flight.destination.icao})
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
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 34 }}>
                {metar.windSummary} · Vis {metar.visibilitySummary} · QNH {metar.qnhHpa ?? '----'}{' '}
                hPa{atis?.infoLetter ? ` · Info ${atis.infoLetter}` : ''}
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
                <span className="checklist-idx">02</span>
                <strong style={{ fontSize: 14.5, fontWeight: 600 }}>
                  {isDep ? `SID — ${flight.sid.ident}` : `STAR — ${flight.star.ident}`}
                </strong>
                <span className="tag tag-muted">RWY {activeRwy || '--'}</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 34 }}>
                {isDep
                  ? `${flight.sid.fixes.length} waypoints · Init Climb ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft · TA ${flight.origin.transitionAltFt.toLocaleString()} ft`
                  : `${flight.star.fixes.length} waypoints · ${missed.expectedApproach} · TRL ${flight.destination.transitionLevel}`}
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
                <span className="checklist-idx">03</span>
                <strong style={{ fontSize: 14.5, fontWeight: 600 }}>
                  {isDep ? 'Engine Out Procedures (EOP)' : 'Missed Approach & Go-Around'}
                </strong>
                <span className={`tag ${isDep && eop.overweightLanding ? 'tag-danger' : 'tag-warn'}`}>
                  {isDep
                    ? `EO ACCEL ${eop.eoAccelAltFt.toLocaleString()} FT`
                    : `MAA ${missed.missedApproachAltFt.toLocaleString()} FT`}
                </span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 34 }}>
                {eop.familyLabel} SOP ·{' '}
                {isDep
                  ? eop.overweightLanding
                    ? 'Overweight immediate return'
                    : 'Within Max Landing Weight'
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
                <span className="checklist-idx">04</span>
                <strong style={{ fontSize: 14.5, fontWeight: 600 }}>
                  Loadsheet (Paper & MCDU)
                </strong>
                <span className="tag tag-ok">IN LIMITS</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-2)', paddingLeft: 34 }}>
                ZFW {flight.weights.estZfw.toLocaleString()} · Est. LDW{' '}
                {flight.weights.estLdw.toLocaleString()} {flight.weights.unit} · Loadmaster & MCDU view
              </span>
            </div>
            <ChevronRight size={17} color="var(--text-3)" />
          </button>
        </div>
      </section>
    </div>
  );
}
