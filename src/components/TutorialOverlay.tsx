import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  DownloadCloud,
  Gauge,
  Scale,
  Settings,
  X,
} from 'lucide-react';
import type { NavSection } from './OverviewView';

interface TutorialOverlayProps {
  open: boolean;
  hasFlight: boolean;
  onNavigate: (section: NavSection) => void;
  onClose: () => void;
}

interface TourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  bullets: string[];
  targetSelector?: string;
  navSection?: NavSection;
  icon: React.ReactNode;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    badge: 'STEP 1 · STRUCTURED PF / PM FLOW',
    title: 'Welcome to BriefingX',
    description:
      'BriefingX follows real airline Departure & Arrival Briefing SOPs — step by step from Weather & Fuel through SID/STAR, Ops & TEM, Abnormal/Go-Around, and Loadsheet.',
    bullets: [
      'Left Icon Rail: Brief (5-Step Flow & Detailed Briefing), WX (Weather, TLR, Runway & NOTAMs), SID/STAR (Map, Minima & Enroute), Ops (Taxi, Config & TEM), EOP/G/A (Abnormal), and Load (Final Loadsheet).',
      'Top Bar: Switch Departure ↔ Arrival anytime, change your SimBrief Pilot ID, or sync a new OFP in one click.',
    ],
    targetSelector: '.bx-rail',
    navSection: 'overview',
    icon: <Gauge size={18} color="var(--accent)" />,
  },
  {
    id: 'simbrief',
    badge: 'STEP 2 · AUTOMATIC DISPATCH',
    title: 'Automatic SimBrief OFP Import',
    description:
      'Enter your SimBrief Username or numeric Pilot ID once — BriefingX saves it locally and automatically loads your latest flight plan every time the app starts.',
    bullets: [
      'Generates Departure & Arrival briefings directly from your active SimBrief OFP.',
      'Click "Refresh OFP" in the top-right bar anytime after generating a new flight plan in SimBrief.',
    ],
    targetSelector: '#topbar-refresh-ofp-btn',
    navSection: 'overview',
    icon: <DownloadCloud size={18} color="var(--accent)" />,
  },
  {
    id: 'weather',
    badge: 'STEP 3 · WEATHER, RUNWAY & NOTAMS',
    title: 'SimBrief TLR, METAR, Live ATIS & NOTAMs',
    description:
      'Review live decoded weather, real SimBrief TLR runway performance, meteorological windbarbs, extra fuel buffer, and airport NOTAMs.',
    bullets: [
      'Runway Briefing & TLR: Reads SimBrief V1/VR/V2, FLEX, VREF, flaps, autobrake & stop margins automatically (SIMBRIEF TLR vs. ESTIMATED), with DRY/WET/CONTAM & windbarb.',
      'METAR, ATIS & NOTAMs: Click any METAR token for a plain-English decode across Real World, VATSIM, IVAO, or SayIntentions.AI, plus collapsible Airport NOTAMs & Dispatch Remarks.',
    ],
    targetSelector: '#nav-weather',
    navSection: 'weather',
    icon: <CloudRain size={18} color="var(--accent)" />,
  },
  {
    id: 'procedures',
    badge: 'STEP 4 · SID / STAR, MINIMA & ENROUTE',
    title: 'Interactive Map, Safe Altitudes & Enroute Profile',
    description:
      'Inspect your departure SID (Init Stop Alt, TA, MSA/MORA) or arrival STAR with Approach Minima (ILS CAT I–III / RNP / LOC) and your Enroute Profile.',
    bullets: [
      'Zoom & Pan smoothly, toggle 10/20/30 NM DME rings, switch Clean Map / Topo terrain, or click ⤢ to expand fullscreen.',
      'Hover or click any waypoint for crossing altitudes, speeds, tracks & distances, and check Avg Wind, ISA Dev, Tropopause & Step Climbs under Filed Route.',
    ],
    targetSelector: '#nav-procedures',
    navSection: 'procedures',
    icon: <Compass size={18} color="var(--accent)" />,
  },
  {
    id: 'ops-loadsheet',
    badge: 'STEP 5 · OPS, TEM & FINAL LOADSHEET',
    title: 'Taxi, Landing Config, Threats & Loadsheet',
    description:
      'Brief automation, taxi hotspots, landing flaps/autobrake/reverse, auto-detected TEM Threats & Mitigations, and review your lean Final Loadsheet.',
    bullets: [
      'Ops & TEM: Auto-detected weather, wind, runway, terrain, fuel & critical NOTAM threats with mitigations + custom crew threats.',
      'Final Loadsheet: Essential PAX, ZFW/TOW/LDW limits, interactive LMC, aircraft-specific CG/MAC Envelope, and one-click FMS & ACARS copy.',
    ],
    targetSelector: '#nav-ops',
    navSection: 'ops',
    icon: <Scale size={18} color="var(--accent)" />,
  },
  {
    id: 'settings',
    badge: 'STEP 6 · SETTINGS, SECURITY & UPDATES',
    title: 'Preferences, Encrypted Keys & Auto-Updates',
    description:
      'Customize Dark/Bright mode, connect optional API keys securely, and stay up to date automatically.',
    bullets: [
      'OS Credential Vault: Optional SayIntentions.AI & ATIS Relay keys are encrypted with Windows DPAPI (never stored in plaintext).',
      'Silent Auto-Updates: New builds download automatically on launch, show a 5-second restart countdown, and open the Changelog after relaunch.',
      'Need a refresher? You can restart this Tutorial anytime from Settings.',
    ],
    targetSelector: '#open-settings-btn',
    icon: <Settings size={18} color="var(--accent)" />,
  },
];

export function TutorialOverlay({
  open,
  hasFlight,
  onNavigate,
  onClose,
}: TutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);

  const step = TOUR_STEPS[stepIdx] || TOUR_STEPS[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Navigate to relevant tab when flight is loaded so user sees each section live
  useEffect(() => {
    if (!open || !hasFlight || !step.navSection) return;
    onNavigate(step.navSection);
  }, [open, hasFlight, step.navSection, onNavigate]);

  // Measure target element for crisp spotlight frame
  useEffect(() => {
    if (!open) return;

    const measure = () => {
      if (!step.targetSelector) {
        setSpotlightRect(null);
        return;
      }
      const el = document.querySelector(step.targetSelector);
      if (!el) {
        setSpotlightRect(null);
        return;
      }
      setSpotlightRect(el.getBoundingClientRect());
    };

    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, step.targetSelector]);

  // Keyboard navigation (Esc to close, ArrowLeft/Right to step)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        if (isLast) onClose();
        else setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isLast, onClose]);

  if (!open) return null;

  return (
    <div
      className="bx-tour-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="BriefingX Guided Tutorial"
    >
      {/* Live Spotlight Highlight Frame over Active UI Element */}
      {spotlightRect && (
        <div
          className="bx-tour-spotlight"
          style={{
            top: Math.max(2, spotlightRect.top - 4),
            left: Math.max(2, spotlightRect.left - 4),
            width: spotlightRect.width + 8,
            height: spotlightRect.height + 8,
          }}
        />
      )}

      {/* Aerospace Guided Tour Card */}
      <div className="bx-tour-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head" style={{ padding: '16px 20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {step.icon}
              <span className="tag tag-accent">{step.badge}</span>
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.015em' }}>
              {step.title}
            </h2>
          </div>
          <button
            id="tutorial-close-x"
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Skip Tutorial"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: '18px 20px', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text)', lineHeight: 1.6 }}>
            {step.description}
          </p>

          <ul className="bx-tour-bullets">
            {step.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>

          {/* Progress Dots */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`bx-tour-dot ${idx === stepIdx ? 'active' : idx < stepIdx ? 'done' : ''}`}
                />
              ))}
            </div>
            <span className="k-label">
              {stepIdx + 1} / {TOUR_STEPS.length}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: '13px 20px',
            borderTop: '1px solid var(--line)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            background: 'var(--bg-inset)',
          }}
        >
          <button
            id="tutorial-skip-btn"
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
          >
            Skip Tour
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            {!isFirst && (
              <button
                id="tutorial-prev-btn"
                type="button"
                className="btn btn-sm"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
                Back
              </button>
            )}
            {isLast ? (
              <button
                id="tutorial-finish-btn"
                type="button"
                className="btn btn-sm btn-accent"
                onClick={onClose}
              >
                Finish Tutorial
              </button>
            ) : (
              <button
                id="tutorial-next-btn"
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              >
                Next
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
