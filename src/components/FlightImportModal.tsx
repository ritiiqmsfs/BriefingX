import { DownloadCloud, Plane, X } from 'lucide-react';

interface FlightImportModalProps {
  open: boolean;
  onClose: () => void;
  simbriefInput: string;
  onSimbriefInputChange: (val: string) => void;
  isImporting: boolean;
  importError: string | null;
  onImportSubmit: (e: React.FormEvent) => void;
  activeFlightId: string;
  onSelectDemo: (key: 'EDDF_EGLL' | 'KJFK_KLAX') => void;
}

export function FlightImportModal({
  open,
  onClose,
  simbriefInput,
  onSimbriefInputChange,
  isImporting,
  importError,
  onImportSubmit,
  activeFlightId,
  onSelectDemo,
}: FlightImportModalProps) {
  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Import SimBrief Flight Plan"
    >
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="card-title">
              <DownloadCloud size={18} color="var(--accent)" />
              Import Flight Plan (SimBrief OFP)
            </h2>
            <div className="card-desc">
              Load your latest SimBrief dispatch or switch between built-in demo flights
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          <form onSubmit={onImportSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label className="field-label" htmlFor="modal-simbrief-input">
                SimBrief Username or Pilot ID
              </label>
              <input
                id="modal-simbrief-input"
                className="input"
                value={simbriefInput}
                onChange={(e) => onSimbriefInputChange(e.target.value)}
                placeholder="e.g. your_username or 123456"
                autoFocus
              />
              <span className="field-hint">
                Fetches your latest generated OFP (Route, SID/STAR, Weights, PAX, Fuel, METAR/TAF).
              </span>
            </div>

            {importError && <div className="callout callout-danger">{importError}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                id="modal-simbrief-submit"
                type="submit"
                className="btn btn-primary"
                disabled={isImporting}
              >
                <DownloadCloud size={15} />
                {isImporting ? 'Fetching SimBrief OFP...' : 'Import Latest OFP'}
              </button>
            </div>
          </form>

          <div className="divider" />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="field-label">Or Load a Complete Demo Flight</span>
            <div className="grid-2" style={{ gap: 12 }}>
              <button
                type="button"
                className={`source-btn ${activeFlightId === 'demo-eddf-egll' ? 'active' : ''}`}
                onClick={() => {
                  onSelectDemo('EDDF_EGLL');
                  onClose();
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <strong className="mono">DLH904 · EDDF → EGLL</strong>
                  <Plane size={14} color="var(--accent)" />
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Airbus A320neo · MARUN5F / LOGAN2H · 162 PAX · Rain & Crosswind
                </span>
              </button>

              <button
                type="button"
                className={`source-btn ${activeFlightId === 'demo-kjfk-klax' ? 'active' : ''}`}
                onClick={() => {
                  onSelectDemo('KJFK_KLAX');
                  onClose();
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <strong className="mono">AAL182 · KJFK → KLAX</strong>
                  <Plane size={14} color="var(--accent)" />
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Boeing 737-800 · JFK5 / IRNMN2 · Overweight Return Alert · FAA D-ATIS
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
