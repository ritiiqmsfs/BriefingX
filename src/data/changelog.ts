export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: {
    tag: 'NEW' | 'IMPROVED' | 'FIXED';
    text: string;
  }[];
}

export const APP_VERSION = '1.2.0';

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.2.0',
    date: '2026-12-21',
    title: 'SimBrief TLR Performance, Airport NOTAMs, Enroute Profile & Audit Hardening',
    changes: [
      {
        tag: 'NEW',
        text: 'SimBrief TLR Performance Integration: Automatically reads real SimBrief Takeoff & Landing TLR data (V1, VR, V2, FLEX/TOGA thrust, Flaps, Autobrake, VREF, real runway length, surface condition & actual/factored stop margins) inside Runway Briefing — clearly badged SIMBRIEF TLR vs. ESTIMATED.',
      },
      {
        tag: 'NEW',
        text: 'Airport NOTAMs & Dispatch Remarks: Parses SimBrief origin/destination NOTAMs (prioritizing runway closures, ILS/PAPI outages, taxiway closures, LVP & WIP) and dispatcher remarks into a collapsible panel in Weather & ATIS, automatically surfacing critical NOTAMs into TEM Threats.',
      },
      {
        tag: 'NEW',
        text: 'Enroute Weather & Step Climbs Strip: Displays SimBrief average wind component, ISA temperature deviation, tropopause level, and planned step climbs right inside the Filed Route panel.',
      },
      {
        tag: 'FIXED',
        text: 'Fixed wet-runway false positives caused by METAR station codes/remarks containing RA/SN substrings (e.g. LIRA, EDFZ), fixed 2-digit ATIS Transition Level padding (TL 70 → FL070), raised SID/STAR waypoint cap from 14 to 40 fixes, and eliminated weather-feed race conditions.',
      },
      {
        tag: 'IMPROVED',
        text: 'Resolved all linter warnings (0 errors, 0 warnings), removed unused template assets & placeholder bridge cards from Settings, and cleaned up dead stylesheet rules.',
      },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-12-21',
    title: 'Overlay Z-Index Fix, Unified Typography, Lean Final Loadsheet & Multi-Screen Scaling',
    changes: [
      {
        tag: 'FIXED',
        text: 'Fixed SID/STAR Leaflet map controls and footnotes bleeding on top of the Settings, SimBrief Import, Changelog, and Tutorial overlays by isolating map stacking contexts and enforcing a strict global z-index hierarchy (plus Escape-to-close and mutually exclusive modals).',
      },
      {
        tag: 'IMPROVED',
        text: 'Removed the separate MCDU screen and streamlined the Final Loadsheet to essential operational data only (PAX/Bags/Cargo/DOW/Payload, ZFW/TOW/LDW limits, Underload, CG/Trim, compact LMC, aircraft-specific CG Envelope, Quick FMS Copy & Copy ACARS).',
      },
      {
        tag: 'IMPROVED',
        text: 'Unified typography scale and font usage (Inter for all UI chrome & KPIs; JetBrains Mono strictly for raw aviation blocks, Loadsheet & map coordinates) and improved fluid scaling across split-screen (860px), laptop, 1080p, 1440p, and 4K fullscreen displays.',
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-21',
    title: 'Structured PF / PM Airline Briefing Flow, Ops & TEM Engine & Deduplication',
    changes: [
      {
        tag: 'NEW',
        text: 'Rebuilt the Departure & Arrival Overview into an interactive 5-step PF/PM Briefing Flow with live check-off progress (0/5 → 5/5 Briefed) mirroring real Airbus & Boeing cockpit briefing sequence.',
      },
      {
        tag: 'NEW',
        text: 'Added dedicated Ops & TEM module: Departure Automation/NADP/Thrust, Taxi-Out Hotspots & Non-Standard Ops (e.g. Crossbleed, Packs Off, Anti-Ice); Arrival Landing Config (Flaps, Autobrake, Reverse Thrust, Guidance, Vacate Point, Gate/SETI); plus auto-generated flight-specific Threats & Mitigation (TEM) with custom crew threats.',
      },
      {
        tag: 'NEW',
        text: 'Added interactive Approach Type & Minima setup (ILS CAT I/II/III, RNP, LOC, VOR, Visual with DA/MDA & RVR) in Arrival Procedures, editable Missed Approach Altitude & Chart Routing in Go-Around, and Extra Fuel / Time Buffer in Departure Weather.',
      },
      {
        tag: 'IMPROVED',
        text: 'Eliminated duplicated weather alert banners, redundant ATIS fields, and repeated Loadsheet telemetry so every briefing item has one clear authoritative home.',
      },
    ],
  },
  {
    version: '1.0.11',
    date: '2026-12-20',
    title: 'Auto-Switching Boeing FMC CDU & Narrowbody / Widebody CG Envelopes',
    changes: [
      {
        tag: 'NEW',
        text: 'Automatic Boeing FMC CDU mode whenever a Boeing or MD-11 flight plan is loaded (B737 NG/MAX, B757, B767, B777/777X, B787 Dreamliner, B747-400/8, MD-11) — featuring charcoal-bronze hardware bezel, CALL/MSG/OFST annunciators, glowing green EXEC key, PERF INIT, TAKEOFF REF, ACARS LOAD, and Boeing Stab Trim Units.',
      },
      {
        tag: 'NEW',
        text: 'Dedicated aircraft-specific CG / MAC Trim Envelopes and weight-axis scaling for all popular narrowbodies and widebodies (A320 family, A330/A340, A350 XWB, A380, A300/A310, B737 NG/MAX, B757/B767, B777, B787, B747, MD-11, and Regional Jets).',
      },
      {
        tag: 'IMPROVED',
        text: 'Scaled Loadmaster Paper LMC limits and cargo step increments automatically for narrowbodies (±500 kg), widebodies (±1,000 kg), and super-heavy aircraft (±1,500 kg on B747 / A380).',
      },
    ],
  },
  {
    version: '1.0.10',
    date: '2026-12-20',
    title: 'Redesigned Loadmaster Loadsheet, Interactive Cockpit MCDU & Copy ACARS Fix',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Redesigned the Loadmaster Paper Loadsheet into a crisp, structured IATA AHM 517 airline dispatch sheet with boxed flight metadata, ruled Weight/Limit/Margin status table, and interactive LMC (Last Minute Changes) adjustments.',
      },
      {
        tag: 'IMPROVED',
        text: 'Rebuilt the Cockpit MCDU Display as an authentic Airbus-style metallic avionics unit with row-locked clickable LSK buttons (1L–6L / 1R–6R), 3 switchable pages (INIT B, AOC LOAD, FUEL PRED), hardware key deck, BRT/DIM toggle, and live scratchpad copy feedback.',
      },
      {
        tag: 'FIXED',
        text: 'Fixed the Copy ACARS button (and one-click FMS value copying) by routing clipboard writes through a hardened native Electron clipboard IPC bridge instead of the sandbox-blocked web clipboard API.',
      },
    ],
  },
  {
    version: '1.0.9',
    date: '2026-12-20',
    title: 'Interactive First-Run Tutorial & Fullscreen Expand Map Fix',
    changes: [
      {
        tag: 'NEW',
        text: 'Added an interactive 6-step First-Run Guided Tutorial with live UI spotlight highlighting that walks through every briefing module on first launch — and can be restarted anytime from Settings.',
      },
      {
        tag: 'FIXED',
        text: 'Fixed the Expand Map button (⤢) on SID/STAR charts so it now expands the interactive map and synced Waypoints sidebar into full-viewport mode (press Esc or click Collapse to exit), alongside a dedicated Center/Fit Procedure crosshair button.',
      },
      {
        tag: 'FIXED',
        text: 'Reset runway length, DRY/WET surface detection, and active waypoint/METAR selections automatically when switching between Departure and Arrival or loading a new SimBrief OFP.',
      },
    ],
  },
  {
    version: '1.0.8',
    date: '2026-12-20',
    title: 'Desktop Security Hardening & OS-Encrypted Credential Vault',
    changes: [
      {
        tag: 'NEW',
        text: 'Encrypted API key storage using Electron safeStorage (Windows DPAPI / OS Credential Vault) — API keys are automatically migrated out of plaintext localStorage and kept strictly inside the Electron main process.',
      },
      {
        tag: 'IMPROVED',
        text: 'Enabled Chromium process sandboxing (sandbox: true), strict Content Security Policy (CSP), OS permission denial, IPC caller verification, and HTTPS allowlisting for external links & upstream aviation APIs.',
      },
      {
        tag: 'FIXED',
        text: 'Added upstream response size caps, redirect blocking, automatic secret redaction in error logs, and patched transitive semver dependency (0 production audit vulnerabilities).',
      },
    ],
  },
  {
    version: '1.0.7',
    date: '2026-12-20',
    title: 'Windbarb Readout Fix, Waypoint Contrast & METAR Temp Logic',
    changes: [
      {
        tag: 'FIXED',
        text: 'Replaced verbose wind strings under the Windbarb with compact aviation format (e.g. 270° / 18G30 KT + separate VRB range line) so gusting/variable winds never overflow or overlap.',
      },
      {
        tag: 'IMPROVED',
        text: 'Significantly increased contrast and font size for Track, Distance, and Speed numbers in the SID/STAR Waypoints panel for effortless cockpit readability.',
      },
      {
        tag: 'FIXED',
        text: 'Refined METAR Temp/Dewpoint caution underline to only trigger on actual freezing (≤ 0°C) or fog/mist spread (≤ 2°C) instead of mild CAVOK conditions (e.g. 10/07), and added instant hover tooltips on every METAR token.',
      },
    ],
  },
  {
    version: '1.0.6',
    date: '2026-12-20',
    title: 'Real Interactive SID/STAR Map & Streamlined Briefing Views',
    changes: [
      {
        tag: 'NEW',
        text: 'Replaced the static SVG diagram with a real interactive Leaflet map (Dark & Bright CartoDB basemaps + optional Topo terrain layer) showing real geography, true nautical-mile DME rings, and zoom-aware non-overlapping waypoint labels.',
      },
      {
        tag: 'IMPROVED',
        text: 'Redesigned SID/STAR into a side-by-side cockpit split: interactive map on the left synced directly with a clean, scrollable waypoint list on the right (hover or click any waypoint to focus it on the map).',
      },
      {
        tag: 'IMPROVED',
        text: 'Removed redundant data blocks, duplicate buttons, and repeated badges across Deck, Procedures, Weather/Runway, EOP, and Loadsheet for a cleaner, faster-to-scan briefing.',
      },
    ],
  },
  {
    version: '1.0.5',
    date: '2026-12-16',
    title: 'Dense SID/STAR Chart Engine, 5s Update Countdown & Changelog',
    changes: [
      {
        tag: 'NEW',
        text: 'Collision-free 2D SID/STAR chart layout engine that automatically fans waypoint callouts into empty space — zero overlapping boxes even on dense trombone STARs (e.g. EDDF EMPA6B).',
      },
      {
        tag: 'NEW',
        text: 'Interactive scale-invariant Zoom (+ / − / mouse wheel) and Drag-to-Pan on SID/STAR maps, plus a synchronized Vertical Climb & Descent Profile ribbon across all waypoints.',
      },
      {
        tag: 'NEW',
        text: '5-second visible countdown timer before silent auto-updates restart BriefingX, followed by this automatic What\'s New Changelog dialog on relaunch.',
      },
      {
        tag: 'FIXED',
        text: 'Normalized SimBrief Transition Level formatting (e.g. 06000 → FL060) and cleaned up planned vs. constrained crossing altitude badges.',
      },
    ],
  },
  {
    version: '1.0.4',
    date: '2026-12-16',
    title: 'Unified Typography, Auto-Fetch SimBrief & Streamlined Sources',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Unified UI typography on Inter across all menus, headers, KPIs, and controls — reserving JetBrains Mono strictly for raw METAR/ATIS blocks, Loadmaster paper, MCDU, and vector charts.',
      },
      {
        tag: 'NEW',
        text: 'Automatic SimBrief OFP fetch immediately on app startup using your saved Username or Pilot ID.',
      },
      {
        tag: 'IMPROVED',
        text: 'Streamlined weather & ATIS networks to Real World (NOAA / D-ATIS), VATSIM, IVAO, and SayIntentions.AI; removed demo flights and Voice Briefing.',
      },
    ],
  },
  {
    version: '1.0.3',
    date: '2026-12-16',
    title: 'Loadmaster Paper & MCDU Loadsheet, Runway Windbarb & Silent Updates',
    changes: [
      {
        tag: 'NEW',
        text: 'Switchable Loadmaster ACARS Thermal Paper Loadsheet (with CG/MAC Trim Envelope) and Cockpit MCDU Display (INIT B & AOC LOAD).',
      },
      {
        tag: 'NEW',
        text: 'Graphical Runway Briefing with takeoff/landing safety margins, DRY/WET/CONTAM surface selector, and true ICAO/WMO meteorological windbarb.',
      },
      {
        tag: 'NEW',
        text: 'Silent zero-click startup auto-updates using per-user oneClick NSIS installation.',
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-16',
    title: 'Aerospace Flight Deck UI Redesign (Dark & Bright Modes)',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Complete desktop architecture redesign with 68px Icon Rail, single-row Top Bar, 4px aerospace geometry, and Dark / Bright Mode toggle.',
      },
    ],
  },
];
