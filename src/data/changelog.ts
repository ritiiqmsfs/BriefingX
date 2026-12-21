export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: {
    tag: 'NEW' | 'IMPROVED' | 'FIXED';
    text: string;
  }[];
}

export const APP_VERSION = '1.0.0';

export const APP_CHANGELOG: ChangelogEntry[] = [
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
