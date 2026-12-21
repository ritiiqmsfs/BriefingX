import { useEffect } from 'react';
import { DownloadCloud, X } from 'lucide-react';

interface FlightImportModalProps {
  open: boolean;
  onClose: () => void;
  simbriefInput: string;
  onSimbriefInputChange: (val: string) => void;
  isImporting: boolean;
  importError: string | null;
  onImportSubmit: (e: React.FormEvent) => void;
}

export function FlightImportModal({
  open,
  onClose,
  simbriefInput,
  onSimbriefInputChange,
  isImporting,
  importError,
  onImportSubmit,
}: FlightImportModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
            <h2 className="panel-bar-title" style={{ fontSize: 15 }}>
              SimBrief OFP Import
            </h2>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 3 }}>
              Your SimBrief ID is saved and automatically fetched every time BriefingX launches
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
                Imports route, SID/STAR fixes & constraints, weights, passengers, fuel, and airport weather.
              </span>
            </div>

            {importError && <div className="notice notice-danger">{importError}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button
                id="modal-simbrief-submit"
                type="submit"
                className="btn btn-accent"
                disabled={isImporting}
              >
                <DownloadCloud size={15} />
                {isImporting ? 'Fetching OFP...' : 'Fetch Latest OFP'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
