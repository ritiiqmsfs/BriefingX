import { DownloadCloud, X } from 'lucide-react';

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
      className="modal-scrim"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Import SimBrief Flight Plan"
    >
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 className="panel-bar-title" style={{ fontSize: 16 }}>
              Import SimBrief OFP
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 3 }}>
              Load your latest SimBrief flight plan or switch between built-in demo flights
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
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
                Imports route, SID/STAR fixes, weights, passengers, fuel, and airport METAR/TAF.
              </span>
            </div>

            {importError && <div className="notice notice-danger">{importError}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                id="modal-simbrief-submit"
                type="submit"
                className="btn btn-accent"
                disabled={isImporting}
              >
                <DownloadCloud size={15} />
                {isImporting ? 'Fetching OFP...' : 'Import Latest OFP'}
              </button>
            </div>
          </form>

          <div className="rule" />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="field-label">Demo Flights</span>
            <div className="split-2">
              <button
                type="button"
                className={`source-tile ${activeFlightId === 'demo-eddf-egll' ? 'active' : ''}`}
                onClick={() => {
                  onSelectDemo('EDDF_EGLL');
                  onClose();
                }}
              >
                <strong className="mono">DLH904 · EDDF → EGLL</strong>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  Airbus A320neo · MARUN5F / LOGAN2H · 162 PAX
                </span>
              </button>

              <button
                type="button"
                className={`source-tile ${activeFlightId === 'demo-kjfk-klax' ? 'active' : ''}`}
                onClick={() => {
                  onSelectDemo('KJFK_KLAX');
                  onClose();
                }}
              >
                <strong className="mono">AAL182 · KJFK → KLAX</strong>
                <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  Boeing 737-800 · JFK5 / IRNMN2 · Overweight Return
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
