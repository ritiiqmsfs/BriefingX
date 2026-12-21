<div align="center">
  <img src="assets/briefingx-logo.png" alt="BriefingX Logo" width="120" height="120" />
  <h1>BriefingX</h1>
  <p><strong>Structured Flight Deck Departure &amp; Arrival Briefing Suite for MSFS 2024 and X-Plane 12.</strong></p>
  <p>
    <a href="https://github.com/ritiiqmsfs/BriefingX/releases/latest">
      <img src="https://img.shields.io/github/v/release/ritiiqmsfs/BriefingX?label=Download&color=00c4d4" alt="Latest Release" />
    </a>
  </p>
</div>

BriefingX turns your active **SimBrief OFP** into a clean, airline-style **5-Step PF/PM Departure & Arrival Briefing** — built for desktop flight simulation without clutter.

---

## Download & Installation (Windows)

1. Download **`BriefingX-Setup-1.0.0-x64.exe`** from the [**Releases page**](https://github.com/ritiiqmsfs/BriefingX/releases/latest).
2. Run the installer — BriefingX installs per-user and checks automatically for future updates via GitHub Releases (with a 5-second restart countdown and changelog).
3. Enter your **SimBrief Username or Pilot ID** once — BriefingX automatically loads your latest OFP on every startup.

> **Note on Windows SmartScreen:** BriefingX is a free, open-source community project without a paid code-signing certificate. Windows Defender SmartScreen may show a warning on first run (*"More info" → "Run anyway"*). Every Windows installer is built transparently from this public repository via GitHub Actions (`.github/workflows/release.yml`).

---

## What BriefingX Includes

### 1. Structured 5-Step PF / PM Briefing Flow (`Brief`)
- Mirrors real airline Departure & Arrival briefing order with interactive check-off progress (`0/5` → `5/5`).
- Dedicated **Departure** and **Arrival** workspace modes with Dark & Bright cockpit themes and a built-in 6-step Guided Tutorial (restartable anytime from Settings).

### 2. Weather, Runway Briefing, TLR & NOTAMs (`WX`)
- **Graphical Runway Briefing & ICAO Windbarb**: Visual runway with takeoff/landing distances, stop margins, `DRY / WET / CONTAM` toggles, editable runway length, crosswind/tailwind limits, and relative meteorological windbarb.
- **SimBrief TLR Performance**: Automatically parses real SimBrief Takeoff (`V1`, `VR`, `V2`, `FLEX / TOGA`, `Flaps`, `Limit`, runway length & stop margin) and Landing TLR (`VREF`, `Flaps`, `Autobrake`, `Actual / Factored LDR`) — clearly badged `SIMBRIEF TLR` vs. `ESTIMATED`.
- **Interactive METAR Decoder & Live ATIS**: Token-by-token plain-English METAR breakdown, runway wind components, flight category, TAF, and automatic ATIS runway-mismatch alerts across **Real World (NOAA / FAA D-ATIS)**, **VATSIM**, **IVAO**, and **SayIntentions.AI**.
- **Airport NOTAMs & Dispatch Remarks**: Collapsible OFP NOTAM summary (prioritizing runway closures, ILS/PAPI outages, taxiway closures, LVP & WIP) plus Dispatcher Remarks (`dx_rmk` / `section18`).
- **Extra Fuel & Time Buffer** overview directly on Departure WX.

### 3. Interactive SID / STAR Charts, Minima & Enroute Profile (`SID` / `STAR`)
- Real interactive **Leaflet** map (Dark/Bright Clean Map + Topo terrain layer, 10/20/30 NM DME rings, fullscreen expand) synchronized with the clickable waypoint list (altitude & speed restrictions, track, distance, MSA/MORA).
- Departure clearance strip (`RWY`, `SID`, `Initial Stop Alt`, `TA`, `MSA/MORA`) and Arrival **Approach & Minima Setup** (`ILS CAT I–III`, `RNP`, `LOC`, `VOR`, `VISUAL`, editable DA/MDA & RVR).
- **Enroute Weather & Step Climbs** strip inside *Filed Route & Enroute Profile* (Avg Wind Comp, ISA Deviation, Tropopause, Step Climbs).

### 4. Ops & Threat and Error Management (`Ops`)
- **Departure**: Automation/NADP/Thrust setup, Taxi-Out route & hotspots, Non-Standard Ops (e.g. Crossbleed, Packs Off, Anti-Ice, De-Icing).
- **Arrival**: Planned Flaps, Autobrake, Reverse Thrust, Guidance/Autoland, Vacate point & Taxi-In / Gate notes.
- **TEM (Threats & Mitigation)**: Auto-detects flight-specific threats from weather, crosswinds, runway margins, terrain, fuel margins, and **critical airport NOTAMs**, plus custom crew threats.

### 5. RTO, Engine Out & Missed Approach (`EOP` / `G/A`)
- Aircraft-family tailored SOPs (Airbus FBW, Boeing Jet, Regional, Turboprop) for Rejected Takeoff (RTO), Engine Failure at/after V1, customizable EO Acceleration Altitude, custom EOSID notes, and editable Missed Approach Altitude & routing.

### 6. Final Loadsheet & Aircraft-Specific CG/MAC (`Load`)
- Lean airline-style **Final Loadsheet** showing essential operational data only (PAX/Bags/Cargo/DOW/Payload, ZFW/TOW/LDW limits & margins, Underload, CG/Trim, interactive LMC).
- Aircraft-specific **CG / MAC Envelope** and trim scaling across popular Airbus & Boeing narrowbodies and widebodies (`A320`, `A330/A340`, `A350`, `A380`, `A300/A310`, `B737`, `B757/B767`, `B777`, `B787`, `B747`, `MD-11`, Regional).
- One-click **Quick FMS Copy** and **Copy ACARS** plaintext dispatch loadsheet.

---

## What BriefingX Is *Not*

- **Not a chart viewer or Navigraph replacement** — BriefingX visualizes OFP SID/STAR waypoints for situational awareness, not certified IFR approach plates.
- **Not a standalone flight-planning or performance calculator** — it consumes your SimBrief OFP & TLR directly (with simple engineering estimates only as a fallback when no TLR is present).
- **For flight simulation use only** — never for real-world aviation.

---

## Security & Privacy

BriefingX is built with desktop security hardening in mind:
- **Zero telemetry, zero accounts, zero tracking** — runs entirely locally on your machine and only contacts official aviation data APIs (SimBrief, AviationWeather.gov, VATSIM, IVAO, FAA D-ATIS, SayIntentions.AI) plus GitHub Releases for updates.
- **OS-Encrypted Credential Vault**: Optional API keys (SayIntentions.AI / ATIS Relay) are encrypted via Electron `safeStorage` (**Windows DPAPI**) and kept strictly inside the main process — never saved in plaintext.
- **Hardened Electron Sandbox**: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict Content Security Policy (CSP), IPC sender verification, HTTPS host allowlisting, redirect blocking, and response size caps.
- **Open Source & Reproducible CI Builds**: All source code is publicly auditable and every release binary is built automatically by GitHub Actions.

---

## Development & Building Locally

```bash
npm install

# Run Desktop App in dev mode (Electron + Vite)
npm run electron:dev

# Lint, type-check & build frontend
npm run lint
npm run build

# Build local Windows installer
npm run electron:dist:win
```
