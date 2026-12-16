import {
  AlertTriangle,
  ArrowRight,
  CloudRain,
  Compass,
  Plane,
  Scale,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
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
  return `${h}h ${String(m).padStart(2, '0')}m`;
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

  const alerts: string[] = [];
  if (atis?.runwayMismatchWarning) alerts.push(atis.runwayMismatchWarning);
  if (isDep && eop.overweightLanding) {
    alerts.push(
      `Overweight early return: TOW exceeds Max LDW by ${eop.overweightMargin.toLocaleString()} ${flight.weights.unit}.`
    );
  }
  for (const h of metar.highlights) {
    if (h.level === 'warning') alerts.push(h.text);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Visual Route Hero Banner */}
      <section className="card">
        <div className="card-body" style={{ gap: 20 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="pill pill-accent" style={{ fontSize: 12.5 }}>
                {flight.callsign}
              </span>
              <span className="pill pill-muted">
                {flight.aircraftName} ({flight.aircraftIcao})
              </span>
              <span className="pill pill-muted">{flight.registration}</span>
              {flight.isDemo && <span className="pill pill-warn">DEMO OFP</span>}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={onOpenImport}>
                Import SimBrief OFP
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onPlayBriefing(phase)}
              >
                <Volume2 size={14} />
                Play {isDep ? 'Departure' : 'Arrival'} Audio
              </button>
            </div>
          </div>

          {/* Visual Route Line */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
              alignItems: 'center',
              gap: 16,
              padding: '16px 18px',
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-light)',
            }}
          >
            <div>
              <div className="stat-label">Origin · RWY {depRunway || '--'}</div>
              <div className="mono" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15 }}>
                {flight.origin.icao}
              </div>
              <div className="stat-sub">{flight.origin.name}</div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                padding: '0 10px',
              }}
            >
              <div className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                {flight.cruiseFl} · {flight.routeDistanceNm} NM
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' }}>
                <span style={{ width: 28, height: 1, background: 'var(--border-default)' }} />
                <Plane size={16} color="var(--accent)" />
                <span style={{ width: 28, height: 1, background: 'var(--border-default)' }} />
              </div>
              <div className="stat-sub">{formatDuration(flight.estTimeEnrouteMin)} ETE</div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div className="stat-label">Destination · RWY {arrRunway || '--'}</div>
              <div className="mono" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15 }}>
                {flight.destination.icao}
              </div>
              <div className="stat-sub">{flight.destination.name}</div>
            </div>
          </div>

          {alerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {alerts.map((msg, i) => (
                <div key={i} className="callout callout-warn">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{msg}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4 Clean Clickable Section Cards */}
      <div className="grid-2">
        <button
          type="button"
          className="card"
          onClick={() => onNavigate('weather')}
          style={{ textAlign: 'left', cursor: 'pointer', padding: 0 }}
        >
          <div className="card-header">
            <span className="card-title">
              <CloudRain size={17} color="var(--accent)" />
              {isDep ? 'Departure' : 'Destination'} Weather & ATIS
            </span>
            <span className="pill pill-accent">{metar.flightCategory}</span>
          </div>
          <div className="card-body" style={{ gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {metar.windSummary} · {metar.visibilitySummary}
            </div>
            <div className="stat-sub">
              {atis?.infoLetter
                ? `ATIS Info ${atis.infoLetter} (${atis.infoPhonetic})`
                : 'Live METAR decoded'}
              {' · '}
              QNH {metar.qnhHpa ?? '----'} hPa · OAT {metar.temperatureC ?? '--'}°C
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              Open Wind Compass & METAR Decoder <ArrowRight size={14} />
            </div>
          </div>
        </button>

        <button
          type="button"
          className="card"
          onClick={() => onNavigate('procedures')}
          style={{ textAlign: 'left', cursor: 'pointer', padding: 0 }}
        >
          <div className="card-header">
            <span className="card-title">
              <Compass size={17} color="var(--accent)" />
              {isDep ? 'SID & Initial Routing' : 'STAR & Descent'}
            </span>
            <span className="pill pill-muted">
              {isDep ? flight.sid.ident : flight.star.ident}
            </span>
          </div>
          <div className="card-body" style={{ gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              RWY {activeRwy || '--'} ·{' '}
              {isDep
                ? `Init Climb ${flight.sid.initialClimbOrDescFt.toLocaleString()} ft`
                : `Expected ${missed.expectedApproach}`}
            </div>
            <div className="stat-sub">
              {isDep
                ? `Exit ${flight.sid.transition} · MSA ${flight.sid.msaFt.toLocaleString()} ft · TA ${flight.origin.transitionAltFt.toLocaleString()} ft`
                : `Entry ${flight.star.transition} · MSA ${flight.star.msaFt.toLocaleString()} ft · TRL ${flight.destination.transitionLevel}`}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              Inspect Waypoints & Constraints <ArrowRight size={14} />
            </div>
          </div>
        </button>

        <button
          type="button"
          className="card"
          onClick={() => onNavigate('eop')}
          style={{ textAlign: 'left', cursor: 'pointer', padding: 0 }}
        >
          <div className="card-header">
            <span className="card-title">
              <ShieldAlert size={17} color="var(--warn)" />
              {isDep ? 'Engine Out Procedures (EOP)' : 'Missed Approach & OEI'}
            </span>
            <span className={`pill ${isDep && eop.overweightLanding ? 'pill-danger' : 'pill-warn'}`}>
              {isDep
                ? `EO ACCEL ${eop.eoAccelAltFt.toLocaleString()} FT`
                : `MAA ${missed.missedApproachAltFt.toLocaleString()} FT`}
            </span>
          </div>
          <div className="card-body" style={{ gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {eop.familyLabel} SOP ({flight.aircraftIcao})
            </div>
            <div className="stat-sub">
              {isDep
                ? eop.overweightLanding
                  ? 'Overweight Landing check required on early return'
                  : 'Within Max Landing Weight for immediate return'
                : `Min Diversion Fuel: ${missed.decisionFuel.toLocaleString()} ${flight.fuel.unit}`}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              Review Abnormal & EOSID Plan <ArrowRight size={14} />
            </div>
          </div>
        </button>

        <button
          type="button"
          className="card"
          onClick={() => onNavigate('weights')}
          style={{ textAlign: 'left', cursor: 'pointer', padding: 0 }}
        >
          <div className="card-header">
            <span className="card-title">
              <Scale size={17} color="var(--ok)" />
              Weights, Passengers & Fuel
            </span>
            <span className="pill pill-ok">{flight.weights.paxCount} PAX</span>
          </div>
          <div className="card-body" style={{ gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              TOW {flight.weights.estTow.toLocaleString()} {flight.weights.unit} · Block Fuel{' '}
              {flight.fuel.blockFuel.toLocaleString()} {flight.fuel.unit}
            </div>
            <div className="stat-sub">
              ZFW {flight.weights.estZfw.toLocaleString()} · Est. LDW{' '}
              {flight.weights.estLdw.toLocaleString()} · Payload{' '}
              {flight.weights.payloadTotal.toLocaleString()} {flight.weights.unit}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              View Loadsheet & Fuel Breakdown <ArrowRight size={14} />
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
