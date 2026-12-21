import { useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { APP_CHANGELOG, APP_VERSION } from '../data/changelog';
import type { PendingChangelog } from '../types/aviation';

interface ChangelogModalProps {
  open: boolean;
  onClose: () => void;
  justUpdated: boolean;
  pendingInfo: PendingChangelog | null;
}

function tagClass(tag: 'NEW' | 'IMPROVED' | 'FIXED'): string {
  switch (tag) {
    case 'NEW':
      return 'tag-accent';
    case 'IMPROVED':
      return 'tag-ok';
    case 'FIXED':
      return 'tag-warn';
  }
}

export function ChangelogModal({
  open,
  onClose,
  justUpdated,
  pendingInfo,
}: ChangelogModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const displayVersion = pendingInfo?.version || APP_VERSION;
  const hasMatchingEntry = APP_CHANGELOG.some((e) => e.version === displayVersion);
  const customReleaseNotes = !hasMatchingEntry ? pendingInfo?.releaseNotes?.trim() : '';

  return (
    <div
      className="modal-scrim"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="BriefingX Changelog"
    >
      <div
        className="modal-window"
        style={{
          maxWidth: 640,
          maxHeight: '84vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head" style={{ flexShrink: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Sparkles size={16} color="var(--accent)" />
              <h2 className="panel-bar-title" style={{ fontSize: 15 }}>
                {justUpdated
                  ? `BriefingX Updated to v${displayVersion}`
                  : `BriefingX Release Notes`}
              </h2>
              <span className="tag tag-accent">v{displayVersion}</span>
              {justUpdated && <span className="tag tag-ok">UPDATED</span>}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>
              {justUpdated
                ? pendingInfo?.previousVersion && pendingInfo.previousVersion !== displayVersion
                  ? `Automatically updated from v${pendingInfo.previousVersion} to v${displayVersion}. Here is what changed:`
                  : `BriefingX restarted with the latest release. Here is what changed:`
                : 'Recent updates and improvements across BriefingX releases'}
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

        <div className="modal-body" style={{ gap: 16, overflowY: 'auto', flex: 1 }}>
          {customReleaseNotes && (
            <div className="panel" style={{ borderColor: 'var(--accent)' }}>
              <div className="panel-bar">
                <strong style={{ fontSize: 13.5 }}>v{displayVersion} — Release Notes</strong>
                <span className="tag tag-accent">LATEST</span>
              </div>
              <div
                className="panel-pad"
                style={{ fontSize: 13, color: 'var(--text-2)', whiteSpace: 'pre-line', lineHeight: 1.6 }}
              >
                {customReleaseNotes}
              </div>
            </div>
          )}

          {APP_CHANGELOG.map((entry, idx) => {
            const isCurrent = entry.version === displayVersion || (idx === 0 && !customReleaseNotes);
            return (
              <section
                key={entry.version}
                className="panel"
                style={{
                  borderColor: isCurrent ? 'var(--accent)' : 'var(--line)',
                  background: isCurrent ? 'var(--bg-panel-alt)' : 'var(--bg-inset)',
                }}
              >
                <div className="panel-bar" style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className={`tag ${isCurrent ? 'tag-accent' : 'tag-muted'}`}>
                      v{entry.version}
                    </span>
                    <strong style={{ fontSize: 13.5, fontWeight: 600 }}>{entry.title}</strong>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{entry.date}</span>
                </div>

                <div
                  className="panel-pad"
                  style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  {entry.changes.map((item, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        fontSize: 13,
                        lineHeight: 1.5,
                      }}
                    >
                      <span
                        className={`tag ${tagClass(item.tag)}`}
                        style={{ marginTop: 2, minWidth: 72, justifyContent: 'center' }}
                      >
                        {item.tag}
                      </span>
                      <span style={{ color: 'var(--text)' }}>{item.text}</span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div
          style={{
            padding: '14px 22px',
            borderTop: '1px solid var(--line)',
            display: 'flex',
            justifyContent: 'flex-end',
            flexShrink: 0,
            background: 'var(--bg-panel)',
          }}
        >
          <button
            id="changelog-dismiss-btn"
            type="button"
            className="btn btn-accent"
            onClick={onClose}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
