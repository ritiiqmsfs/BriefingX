# BriefingX — Flight Deck Departure & Arrival Briefing Suite

Desktop EFB application (Electron + React + TypeScript) designed for **Microsoft Flight Simulator 2024** and **X-Plane 12**.

## Features

- **SimBrief OFP Import**: Load your latest flight plan by SimBrief Username or Pilot ID (or test instantly with built-in European `EDDF → EGLL` A320neo and US `KJFK → KLAX` B738 demo flights).
- **Decoded METAR & ATIS**:
  - Token-by-token plain-English METAR breakdown (Wind, Runway Headwind/Tailwind & Crosswind components, Visibility, RVR, Present Weather, Cloud Ceiling, Temperature/Dewpoint, QNH/inHg, Icing Risk, Flight Category).
  - Structured ATIS parsing (Info letter & phonetic, Active Departure/Arrival runways, Expected Approaches, Transition Level, Operational Notices/NOTAMs, and automatic SimBrief Runway Mismatch alerts).
- **Switchable Live Weather & ATIS Sources**:
  - **Real World**: NOAA AviationWeather.gov METAR/TAF + FAA SWIM D-ATIS (`datis.clowd.io`) + optional ATIS Relay API key.
  - **VATSIM**: Live AFV ATIS stations (`data.vatsim.net/v3/afv-atis-data.json`) + VATSIM METAR.
  - **IVAO**: Live Whazzup v2 ATC ATIS (`api.ivao.aero/v2/tracker/whazzup`) + live METAR/TAF.
  - **BeyondATC**: Matching AviationWeather.gov + VATSIM METAR pipeline, local `Player.log` ATIS scanner on Windows, plus one-click paste override.
  - **SayIntentions.AI**: Official Weather API (`portal.sayintentions.ai/api/mep/getWX`) with your Pilot API Key.
  - **Manual Override**: Paste any custom METAR or ATIS text directly.
- **SID / STAR & Engine Out Procedures (EOP / EOSID)**:
  - Waypoint tables with altitudes, speeds, tracks, distances, and terrain MORA/MSA.
  - Aircraft-family tailored SOPs (Airbus Fly-By-Wire, Boeing Jet, Regional, Turboprop) covering Before V1 (RTO), At/After V1, customizable EO Acceleration Height & airport EOSID notes, and Overweight Landing checks.
- **Weights, Passengers & Fuel**: Full loadsheet with PAX, baggage, cargo, payload, structural limit bars (ZFW, TOW, LDW), and fuel breakdown / diversion margin.
- **Spoken Briefings (Text-to-Speech)**:
  - Standard Aviation English Captain briefings with optional aviation phonetics (*"runway two five center"*, *"QNH one zero zero eight"*).
  - Free built-in **Browser TTS (Web Speech API)** out of the box, plus optional **OpenAI TTS** and **ElevenLabs** AI voices with MP3 export.

## Running Locally

```bash
npm install

# Run as a Desktop App (Electron + Vite)
npm run electron:dev

# Or run in a browser (ideal for second monitor / iPad EFB)
npm run dev
```

## Building Desktop Installers (Windows / macOS / Linux)

```bash
npm run electron:dist
```

Installers and portable binaries are generated in the `release/` directory.
