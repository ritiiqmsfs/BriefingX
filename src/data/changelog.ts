export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: {
    tag: 'NEW' | 'IMPROVED' | 'FIXED';
    text: string;
  }[];
}

export const APP_VERSION = '2.2.0';

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.2.0',
    date: '2026-12-28',
    title: 'In-App Docked ChartFox Viewer & Overhauled OFP Procedure Matching',
    changes: [
      {
        tag: 'NEW',
        text: 'Embedded ChartFox directly inside the BriefingX side-by-side Charts pane using Electron WebContentsView — VATSIM login, chart navigation, and AIP PDFs now stay 100% inside the app with zero external browser popups.',
      },
      {
        tag: 'FIXED',
        text: 'Completely overhauled OFP Procedure Matching & Filtering for European (DFS, Eurocontrol, NATS, SIA, ENAIRE) and US FAA charts: parses slashed parallel runways (25L/C/R, 07C/07R/18), FAA spoken procedure names, transitions/IAFs, excludes wrong-runway charts, and fixes misclassified GEN plates.',
      },
      {
        tag: 'NEW',
        text: 'Added 1-click OFP Quick-Filter Chips (SID, STAR, Planned Approach, Runway, Taxi/GND) that automatically filter & highlight matching charts in both the Native Night-Invert PDF Viewer and live inside the docked ChartFox view.',
      },
    ],
  },
  {
    version: '2.1.1',
    date: '2026-12-28',
    title: 'Improved Numeric Readability Across All Flight Deck Views',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Switched all numeric readouts, KPIs, runway graphics, V-speeds, weight tables, CG envelope labels, and Final Loadsheet figures from narrow dotted-zero monospace to crisp tabular Inter numerals for instant cockpit legibility.',
      },
      {
        tag: 'IMPROVED',
        text: 'Updated raw METAR, ATIS, and NOTAM teletype blocks to clean zero-dot-free Noto Sans Mono.',
      },
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-28',
    title: 'Side-by-Side Procedure Charts Viewer (ChartFox + OFP Auto-Filter)',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a docked side-by-side Procedure Charts Viewer right next to your Departure and Arrival Briefing — with native PDF/PNG canvas rendering, Dark Cockpit Night-Invert, 90° rotation, multi-page navigation, zoom, and Expand/Split toggle.',
      },
      {
        tag: 'NEW',
        text: 'Built an intelligent OFP Procedure Auto-Filter that automatically matches and prioritizes only the charts relevant to your active SimBrief flight plan (Departure SID + Taxi Diagram; Arrival STAR + planned ILS/RNP Approach + Taxi-In Diagram), with instant SID/STAR/APP/GND/All toggles.',
      },
      {
        tag: 'NEW',
        text: 'Added ChartFox integration (OS-encrypted API Token & VATSIM OAuth2 PKCE login in Settings, plus a dedicated persistent ChartFox Companion Window), automatic free US FAA d-TPP charts without login, and drag-and-drop local PDF/PNG import.',
      },
    ],
  },
  {
    version: '2.0.1',
    date: '2026-12-27',
    title: 'Adaptive Window Auto-Scaler & True-Centered Airline Logo',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a native Electron Display Auto-Scaler that automatically scales the entire EFB smoothly to fit your window and monitor resolution (split-screen, 1080p, 1440p, Ultrawide, and 4K) without breaking maps or overlapping controls — plus manual Display Scale presets (Auto, 85%–140%) in Settings.',
      },
      {
        tag: 'FIXED',
        text: 'Switched the top header to an equal-wing 3-column grid and centered the sequential briefing tabs so the Operator Airline Logo, Briefing Navigation, and Flight Profile align cleanly on the exact horizontal center axis.',
      },
      {
        tag: 'IMPROVED',
        text: 'Expanded the workspace container width fluidly (up to 94% viewport width) to eliminate excessive side margins in fullscreen on QHD, Ultrawide, and 4K displays.',
      },
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-27',
    title: 'v2.0 Cockpit Top-Navigation Architecture & Unified 1:1 Briefing Sequence',
    changes: [
      {
        tag: 'NEW',
        text: 'Replaced the left sidebar with a sleek 2-row Aerospace EFB Top Header: Flight context, Departure/Arrival switch, centered operator Airline Logo, and Theme/Settings on Row 1, with full-width sequential Briefing Tabs (Brief · 01 WX & RWY · 02 SID/STAR · 03 Load/Landing & Fuel · 04 Emergency/Go-Around · 05 Ops & TEM) on Row 2.',
      },
      {
        tag: 'IMPROVED',
        text: 'Unified Top-Navigation, Briefing Flow (01–05), and Detailed Briefing (01–05) into an exact 1:1 real-world cockpit speaking order with live briefed indicators on each tab and zero duplicated sections.',
      },
      {
        tag: 'NEW',
        text: 'Added a dedicated Arrival Landing Weight & Fuel Decision strip (Est. LDW vs. MLW margin, Est. Landing Fuel, Min Diversion Fuel, and Extra/Holding Fuel & Time) at the top of 03 Landing & Fuel in Arrival mode.',
      },
      {
        tag: 'IMPROVED',
        text: 'Updated the interactive Tutorial walkthrough and responsive layout breakpoints for split-screen through 4K displays.',
      },
    ],
  },
  {
    version: '1.0.3',
    date: '2026-12-27',
    title: 'Airline PF / PM Briefing Card Parity — Intersection, Stop Margins, Non-Standard Ops & Misc',
    changes: [
      {
        tag: 'NEW',
        text: 'Added T.O. Runway Intersection (Full Length or custom intersection), separated Special Operations vs. Non-Standard Ops chip groups, and added an optional Miscellaneous (MEL/Cabin/Crew) note field in Ops.',
      },
      {
        tag: 'NEW',
        text: 'Enhanced Detailed Briefing with PF / PM role badges, a "Set Distraction Free Environment" bar, Take Off Emergency Briefing highlight, always-computed RTO & Landing Stop Margins (SimBrief TLR or live estimate), Arrival Extra Fuel & Time, and Miscellaneous.',
      },
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-27',
    title: 'Dynamic SimBrief Operator Airline Logo in Top Bar',
    changes: [
      {
        tag: 'NEW',
        text: 'Displays the active SimBrief operator airline logo centered in the Top Bar — powered by calibrated dark/light-aware vector SVGs for 226 major worldwide airlines (Soaring Symbols) with automatic fallback across thousands of additional ICAO operators.',
      },
      {
        tag: 'IMPROVED',
        text: 'Fades in smoothly once loaded and hides cleanly on private GA callsigns, offline sessions, or narrow split-screen layouts without overlapping navigation controls.',
      },
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-27',
    title: 'Detailed PF / PM Briefing View & One-Click Briefing Copy',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a Detailed Briefing sub-tab inside Brief presenting all 5 Departure & Arrival briefing sections on one scannable page with concise Aviation English bullet points, live telemetry chips (SimBrief TLR, METAR/ATIS, SID/STAR constraints, Enroute profile, Ops, EOP/Missed Approach, NOTAMs & TEM), and synced check-off progress.',
      },
      {
        tag: 'NEW',
        text: 'Added a one-click Copy Briefing button to copy the complete structured PF/PM briefing as clean plaintext for kneeboards, notes, or shared-cockpit sessions.',
      },
      {
        tag: 'FIXED',
        text: 'Fixed SimBrief Landing TLR parsing when an OFP includes only a wet-runway distance block (distance_wet) without a dry block.',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-21',
    title: 'Initial Release — Flight Deck Departure & Arrival Briefing Suite',
    changes: [
      {
        tag: 'NEW',
        text: 'Structured 5-Step PF/PM Departure & Arrival Briefing Flow with automatic SimBrief OFP sync on launch.',
      },
      {
        tag: 'NEW',
        text: 'Graphical Runway Briefing with real SimBrief TLR Performance (V1/VR/V2, FLEX, VREF, flaps, autobrake & stop margins), ICAO windbarb, interactive METAR decoder, live ATIS (Real World, VATSIM, IVAO, SayIntentions.AI), and Airport NOTAMs & Dispatch Remarks.',
      },
      {
        tag: 'NEW',
        text: 'Interactive Leaflet SID/STAR Charts (Clean & Topo layers, DME rings, fullscreen expand, synced waypoints) with Approach Minima and Enroute Weather & Step Climbs profile.',
      },
      {
        tag: 'NEW',
        text: 'Ops & Threat and Error Management (TEM) covering departure automation, taxi hotspots, landing configuration, RTO/Engine-Out & Missed Approach briefings, plus auto-detected flight & NOTAM threats.',
      },
      {
        tag: 'NEW',
        text: 'Final Loadsheet with interactive LMC, aircraft-specific Airbus & Boeing CG/MAC Envelopes (narrowbody & widebody), Quick FMS Copy, Copy ACARS, OS-encrypted API key vault, and silent auto-updates.',
      },
    ],
  },
];
