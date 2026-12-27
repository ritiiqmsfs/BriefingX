import { useState } from 'react';
import { Check, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type {
  ArrivalOpsPlan,
  DepartureOpsPlan,
  FlightPlan,
  ThreatItem,
} from '../types/aviation';
import { getAircraftOpsPresets } from '../engine/temEngine';

interface OpsTemViewProps {
  phase: 'departure' | 'arrival';
  flight: FlightPlan;
  activeRunway: string;
  depOps: DepartureOpsPlan;
  onDepOpsChange: (next: DepartureOpsPlan) => void;
  arrOps: ArrivalOpsPlan;
  onArrOpsChange: (next: ArrivalOpsPlan) => void;
  threats: ThreatItem[];
  mitigatedIds: Record<string, boolean>;
  onToggleMitigated: (id: string) => void;
  onAddCustomThreat: (item: Omit<ThreatItem, 'id' | 'phase' | 'isCustom'>) => void;
  onRemoveCustomThreat: (id: string) => void;
}

const THREAT_CATEGORIES: ThreatItem['category'][] = [
  'WEATHER',
  'WIND',
  'RUNWAY',
  'TERRAIN',
  'WEIGHT / FUEL',
  'TRAFFIC / ATC',
  'SPECIAL OPS',
];

export function OpsTemView({
  phase,
  flight,
  activeRunway,
  depOps,
  onDepOpsChange,
  arrOps,
  onArrOpsChange,
  threats,
  mitigatedIds,
  onToggleMitigated,
  onAddCustomThreat,
  onRemoveCustomThreat,
}: OpsTemViewProps) {
  const [addingThreat, setAddingThreat] = useState(false);
  const [newCategory, setNewCategory] = useState<ThreatItem['category']>('TRAFFIC / ATC');
  const [newSeverity, setNewSeverity] = useState<ThreatItem['severity']>('moderate');
  const [newThreatText, setNewThreatText] = useState('');
  const [newMitigationText, setNewMitigationText] = useState('');

  const isDep = phase === 'departure';
  const presets = getAircraftOpsPresets(flight.aircraftIcao);
  const airport = isDep ? flight.origin : flight.destination;

  const toggleSpecial = (label: string) => {
    if (isDep) {
      const exists = depOps.specialProcedures.includes(label);
      onDepOpsChange({
        ...depOps,
        specialProcedures: exists
          ? depOps.specialProcedures.filter((x) => x !== label)
          : [...depOps.specialProcedures, label],
      });
    } else {
      const exists = arrOps.specialProcedures.includes(label);
      onArrOpsChange({
        ...arrOps,
        specialProcedures: exists
          ? arrOps.specialProcedures.filter((x) => x !== label)
          : [...arrOps.specialProcedures, label],
      });
    }
  };

  const toggleNonStandard = (label: string) => {
    if (isDep) {
      const exists = depOps.nonStandardOps.includes(label);
      onDepOpsChange({
        ...depOps,
        nonStandardOps: exists
          ? depOps.nonStandardOps.filter((x) => x !== label)
          : [...depOps.nonStandardOps, label],
      });
    } else {
      const exists = arrOps.nonStandardOps.includes(label);
      onArrOpsChange({
        ...arrOps,
        nonStandardOps: exists
          ? arrOps.nonStandardOps.filter((x) => x !== label)
          : [...arrOps.nonStandardOps, label],
      });
    }
  };

  const handleSubmitThreat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreatText.trim() || !newMitigationText.trim()) return;
    onAddCustomThreat({
      category: newCategory,
      severity: newSeverity,
      threat: newThreatText.trim(),
      mitigation: newMitigationText.trim(),
    });
    setNewThreatText('');
    setNewMitigationText('');
    setAddingThreat(false);
  };

  const mitigatedCount = threats.filter((t) => mitigatedIds[t.id]).length;
  const activeDepSpecialCount = depOps.specialProcedures.length + depOps.nonStandardOps.length;
  const activeArrSpecialCount = arrOps.specialProcedures.length + arrOps.nonStandardOps.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-head">
        <div>
          <h1 className="section-title">
            {isDep
              ? 'Taxi, Automation & Threats (TEM)'
              : 'Landing Config, Taxi-In & Threats (TEM)'}{' '}
            — <span style={{ color: 'var(--accent)' }}>{airport.icao}</span>
          </h1>
          <div className="section-sub">
            RWY {activeRunway || '--'} · {flight.aircraftName} ·{' '}
            {isDep
              ? 'T.O. intersection, ground routing, special/non-standard ops & crew threat mitigation'
              : 'Flaps, braking, rollout exit, special/non-standard ops & approach threat mitigation'}
          </div>
        </div>
        <span className={`tag ${mitigatedCount === threats.length ? 'tag-ok' : 'tag-accent'}`}>
          TEM {mitigatedCount} / {threats.length} BRIEFED
        </span>
      </div>

      {isDep ? (
        /* DEPARTURE: T.O. Intersection, Automation, Climb Profile, Taxi-Out, Special & Non-Standard Ops */
        <div className="split-2">
          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Takeoff Setup & Automation</h2>
              <span className="tag tag-muted">{presets.isBoeing ? 'BOEING SOP' : 'AIRBUS SOP'}</span>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <label className="field-label" htmlFor="dep-intersection-input">
                    T.O. Runway Intersection (RWY {activeRunway || '--'})
                  </label>
                  {depOps.takeoffIntersection !== 'Full Length' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      onClick={() => onDepOpsChange({ ...depOps, takeoffIntersection: 'Full Length' })}
                    >
                      Reset Full Length
                    </button>
                  )}
                </div>
                <input
                  id="dep-intersection-input"
                  className="input"
                  value={depOps.takeoffIntersection}
                  onChange={(e) =>
                    onDepOpsChange({ ...depOps, takeoffIntersection: e.target.value })
                  }
                  placeholder="Full Length (or e.g. INT N1 / TWY B4)"
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="dep-automation-select">
                  Post-Takeoff Automation Level
                </label>
                <select
                  id="dep-automation-select"
                  className="select"
                  value={depOps.automationLevel}
                  onChange={(e) =>
                    onDepOpsChange({ ...depOps, automationLevel: e.target.value })
                  }
                >
                  {presets.depAutomationOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="split-2" style={{ gap: 12 }}>
                <div className="field">
                  <span className="field-label">Noise Abatement</span>
                  <div className="ops-seg-group">
                    {(['NADP 1', 'NADP 2', 'STANDARD'] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`ops-chip ${depOps.noiseAbatement === n ? 'active' : ''}`}
                        onClick={() => onDepOpsChange({ ...depOps, noiseAbatement: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Takeoff Thrust</span>
                  <div className="ops-seg-group">
                    {(['FLEX / DERATE', 'TOGA'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`ops-chip ${depOps.thrustSetting === t ? 'active' : ''}`}
                        onClick={() => onDepOpsChange({ ...depOps, thrustSetting: t })}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Taxi Hotspots, Special & Non-Standard Ops</h2>
              <span className="tag tag-muted">
                {activeDepSpecialCount > 0 ? `${activeDepSpecialCount} ACTIVE` : 'STANDARD'}
              </span>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label className="field-label" htmlFor="dep-taxi-hotspots">
                  Planned Taxi Route & Hotspots
                </label>
                <input
                  id="dep-taxi-hotspots"
                  className="input"
                  value={depOps.taxiRouteHotspots}
                  onChange={(e) =>
                    onDepOpsChange({ ...depOps, taxiRouteHotspots: e.target.value })
                  }
                  placeholder={`e.g. Push facing West, Taxi N → N7 → RWY ${activeRunway || '25C'}; Watch HS1 crossing`}
                />
              </div>

              <div className="field">
                <span className="field-label">Special Operations</span>
                <div className="ops-chip-wrap">
                  {presets.depSpecialChips.map((chip) => {
                    const active = depOps.specialProcedures.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`ops-chip ${active ? 'active warn' : ''}`}
                        onClick={() => toggleSpecial(chip)}
                      >
                        {active && <Check size={12} />}
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field">
                <span className="field-label">Non-Standard Ops</span>
                <div className="ops-chip-wrap">
                  {presets.depNonStandardChips.map((chip) => {
                    const active = depOps.nonStandardOps.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`ops-chip ${active ? 'active warn' : ''}`}
                        onClick={() => toggleNonStandard(chip)}
                      >
                        {active && <Check size={12} />}
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* ARRIVAL: Landing Config, Rollout, Vacate, Taxi-In, Special & Non-Standard Ops */
        <div className="split-2">
          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Landing & Rollout Configuration</h2>
              <span className="tag tag-accent">
                {arrOps.flapsSetting} · {arrOps.autobrake}
              </span>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="split-2" style={{ gap: 12 }}>
                <div className="field">
                  <span className="field-label">Landing Flaps</span>
                  <div className="ops-seg-group">
                    {presets.arrFlapsOptions.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        className={`ops-chip ${arrOps.flapsSetting === fl ? 'active' : ''}`}
                        onClick={() => onArrOpsChange({ ...arrOps, flapsSetting: fl })}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Reverse Thrust</span>
                  <div className="ops-seg-group">
                    {(['IDLE REV', 'MAX REV'] as const).map((rev) => (
                      <button
                        key={rev}
                        type="button"
                        className={`ops-chip ${arrOps.reverseThrust === rev ? 'active' : ''}`}
                        onClick={() => onArrOpsChange({ ...arrOps, reverseThrust: rev })}
                      >
                        {rev}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="field">
                <span className="field-label">Autobrake Selection</span>
                <div className="ops-seg-group">
                  {presets.arrAutobrakeOptions.map((ab) => (
                    <button
                      key={ab}
                      type="button"
                      className={`ops-chip ${arrOps.autobrake === ab ? 'active' : ''}`}
                      onClick={() => onArrOpsChange({ ...arrOps, autobrake: ab })}
                    >
                      {ab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="arr-guidance-select">
                  Approach Guidance & Automation
                </label>
                <select
                  id="arr-guidance-select"
                  className="select"
                  value={arrOps.automationGuidance}
                  onChange={(e) =>
                    onArrOpsChange({ ...arrOps, automationGuidance: e.target.value })
                  }
                >
                  {presets.arrGuidanceOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-bar">
              <h2 className="panel-bar-title">Exit, Taxi-In, Special & Non-Standard Ops</h2>
              <span className="tag tag-muted">
                {activeArrSpecialCount > 0 ? `${activeArrSpecialCount} ACTIVE` : 'STANDARD'}
              </span>
            </div>
            <div className="panel-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="split-2" style={{ gap: 12 }}>
                <div className="field">
                  <label className="field-label" htmlFor="arr-vacate-input">
                    Planned RWY Exit
                  </label>
                  <input
                    id="arr-vacate-input"
                    className="input"
                    value={arrOps.plannedVacate}
                    onChange={(e) =>
                      onArrOpsChange({ ...arrOps, plannedVacate: e.target.value })
                    }
                    placeholder="e.g. Left via M11 / M13"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="arr-taxi-gate-input">
                    Hotspots for Taxi-In & Gate
                  </label>
                  <input
                    id="arr-taxi-gate-input"
                    className="input"
                    value={arrOps.taxiInGateHotspots}
                    onChange={(e) =>
                      onArrOpsChange({ ...arrOps, taxiInGateHotspots: e.target.value })
                    }
                    placeholder="e.g. Stand A22 via N → A; Watch RWY crossing"
                  />
                </div>
              </div>

              <div className="field">
                <span className="field-label">Special Operations</span>
                <div className="ops-chip-wrap">
                  {presets.arrSpecialChips.map((chip) => {
                    const active = arrOps.specialProcedures.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`ops-chip ${active ? 'active warn' : ''}`}
                        onClick={() => toggleSpecial(chip)}
                      >
                        {active && <Check size={12} />}
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field">
                <span className="field-label">Non-Standard Ops</span>
                <div className="ops-chip-wrap">
                  {presets.arrNonStandardChips.map((chip) => {
                    const active = arrOps.nonStandardOps.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`ops-chip ${active ? 'active warn' : ''}`}
                        onClick={() => toggleNonStandard(chip)}
                      >
                        {active && <Check size={12} />}
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Compact Miscellaneous Crew / Cabin / MEL Notes (Both Phases) */}
      <section className="panel">
        <div className="panel-bar" style={{ padding: '10px 18px' }}>
          <h2 className="panel-bar-title">Miscellaneous (MEL / Cabin / Crew Notes)</h2>
          <span className="k-label">Optional · Included in Detailed Briefing</span>
        </div>
        <div className="panel-pad" style={{ padding: '12px 18px' }}>
          <input
            id={`${phase}-misc-notes`}
            className="input"
            value={isDep ? depOps.miscellaneousNotes : arrOps.miscellaneousNotes}
            onChange={(e) =>
              isDep
                ? onDepOpsChange({ ...depOps, miscellaneousNotes: e.target.value })
                : onArrOpsChange({ ...arrOps, miscellaneousNotes: e.target.value })
            }
            placeholder="e.g. No open MEL/CDL · Cabin ready signal · Expect short final vectoring · Any PF/PM questions?"
          />
        </div>
      </section>

      {/* TEM — Threats & Mitigation Engine (Both Phases) */}
      <section className="panel">
        <div className="panel-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={16} color="var(--warn)" />
            <h2 className="panel-bar-title">
              Threats & Mitigation (TEM) — {isDep ? 'Departure' : 'Arrival'}
            </h2>
          </div>
          <button
            id="btn-add-custom-threat"
            type="button"
            className="btn btn-sm"
            onClick={() => setAddingThreat((v) => !v)}
          >
            <Plus size={13} />
            {addingThreat ? 'Cancel' : 'Add Threat'}
          </button>
        </div>

        {addingThreat && (
          <form
            onSubmit={handleSubmitThreat}
            className="panel-pad"
            style={{
              borderBottom: '1px solid var(--line)',
              background: 'var(--bg-inset)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div className="split-2" style={{ gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="tem-cat-select">
                  Category
                </label>
                <select
                  id="tem-cat-select"
                  className="select"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ThreatItem['category'])}
                >
                  {THREAT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="tem-sev-select">
                  Severity
                </label>
                <select
                  id="tem-sev-select"
                  className="select"
                  value={newSeverity}
                  onChange={(e) => setNewSeverity(e.target.value as ThreatItem['severity'])}
                >
                  <option value="high">High Risk</option>
                  <option value="moderate">Moderate / Caution</option>
                  <option value="info">Operational Reminder</option>
                </select>
              </div>
            </div>

            <div className="split-2" style={{ gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="tem-threat-input">
                  Identified Threat
                </label>
                <input
                  id="tem-threat-input"
                  className="input"
                  value={newThreatText}
                  onChange={(e) => setNewThreatText(e.target.value)}
                  placeholder="e.g. Busy VATSIM event traffic — expect speed control"
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="tem-mitigation-input">
                  Crew Mitigation
                </label>
                <input
                  id="tem-mitigation-input"
                  className="input"
                  value={newMitigationText}
                  onChange={(e) => setNewMitigationText(e.target.value)}
                  placeholder="e.g. Plan early descent, brief speedbrakes & holding fuel"
                  required
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-sm btn-accent">
                Save Threat & Mitigation
              </button>
            </div>
          </form>
        )}

        <div className="tem-list">
          {threats.map((item) => {
            const done = Boolean(mitigatedIds[item.id]);
            const sevTag =
              item.severity === 'high'
                ? 'tag-danger'
                : item.severity === 'moderate'
                ? 'tag-warn'
                : 'tag-muted';

            return (
              <div key={item.id} className={`tem-card ${done ? 'is-briefed' : ''}`}>
                <button
                  type="button"
                  className={`brief-check ${done ? 'checked' : ''}`}
                  onClick={() => onToggleMitigated(item.id)}
                  aria-label={`Mark ${item.category} threat briefed`}
                  title={done ? 'Briefed / Mitigated' : 'Mark as Briefed'}
                >
                  {done && <Check size={13} strokeWidth={3} />}
                </button>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className={`tag ${sevTag}`}>{item.category}</span>
                    {item.isCustom && <span className="tag tag-accent">CREW NOTE</span>}
                    <strong style={{ fontSize: 13.5, fontWeight: 600 }}>{item.threat}</strong>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
                    <strong style={{ color: 'var(--text)', fontWeight: 600 }}>Mitigation:</strong>{' '}
                    {item.mitigation}
                  </div>
                </div>

                {item.isCustom && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onRemoveCustomThreat(item.id)}
                    aria-label="Remove custom threat"
                    title="Remove custom threat"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
