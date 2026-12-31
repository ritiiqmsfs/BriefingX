export type SimTarget = 'MSFS2024' | 'XPLANE12';

export type WeatherSourceId = 'realworld' | 'vatsim' | 'ivao' | 'sayintentions';

export type WeightUnit = 'kgs' | 'lbs';

export interface NotamItem {
  id: string;
  icao: string;
  category: 'RUNWAY' | 'NAVAID' | 'TAXIWAY' | 'AIRSPACE' | 'GENERAL';
  severity: 'high' | 'moderate' | 'info';
  headline: string;
  raw: string;
}

export interface AirportInfo {
  icao: string;
  iata: string;
  name: string;
  elevationFt: number;
  plannedRunway: string;
  runwayLengthFt: number;
  runwayLengthIsTlr?: boolean;
  posLat: number;
  posLon: number;
  transitionAltFt: number;
  transitionLevel: string;
  metarRaw: string;
  tafRaw: string;
  notams: NotamItem[];
}

export interface TakeoffPerformanceTlr {
  runway: string;
  lengthFt: number;
  surfaceCondition: 'DRY' | 'WET' | 'CONTAMINATED';
  flaps: string;
  thrustSetting: string;
  flexTempC: number | null;
  v1: number | null;
  vr: number | null;
  v2: number | null;
  distanceMarginFt: number | null;
  limitCode: string;
}

export interface LandingPerformanceTlr {
  runway: string;
  lengthFt: number;
  surfaceCondition: 'DRY' | 'WET' | 'CONTAMINATED';
  flaps: string;
  brakeSetting: string;
  vref: number | null;
  actualDistFt: number | null;
  factoredDistFt: number | null;
  distanceMarginFt: number | null;
}

export interface EnrouteWeatherSummary {
  avgWindCompKt: number; // negative = headwind, positive = tailwind
  avgWindDir: number | null;
  avgWindSpdKt: number | null;
  avgTempDevC: number | null;
  tropopauseFt: number | null;
  stepClimbs: string;
}

export interface ProcedureFix {
  ident: string;
  name: string;
  stage: string;
  viaAirway: string;
  altitudeFt: number;
  altRestriction?: string; // e.g. '5000A', 'FL070', '12000B', 'AT 10000'
  speedKt: number;
  speedRestriction?: string; // e.g. 'MAX 220KT', '250KT'
  distanceNm: number;
  trackTrue: number;
  moraFt: number;
  posLat: number;
  posLon: number;
  isSidStar: boolean;
}

export interface ProcedureInfo {
  ident: string;
  runway: string;
  transition: string;
  initialClimbOrDescFt: number;
  msaFt: number;
  fixes: ProcedureFix[];
  summary: string;
}

export interface WeightBalance {
  unit: WeightUnit;
  paxCount: number;
  paxWeightEach: number;
  bagCount: number;
  bagWeightTotal: number;
  cargoWeight: number;
  payloadTotal: number;
  oew: number;
  estZfw: number;
  maxZfw: number;
  estTow: number;
  maxTow: number;
  estLdw: number;
  maxLdw: number;
}

export interface FuelPlan {
  unit: WeightUnit;
  blockFuel: number;
  taxiFuel: number;
  tripFuel: number;
  contingencyFuel: number;
  alternateFuel: number;
  finalReserveFuel: number;
  extraFuel: number;
  minTakeoffFuel: number;
  estLandingFuel: number;
  avgFuelFlow: number;
}

export interface FlightPlan {
  id: string;
  simbriefUser?: string;
  callsign: string;
  airlineIcao: string;
  flightNumber: string;
  aircraftIcao: string;
  aircraftName: string;
  registration: string;
  airac: string;
  cruiseFl: string;
  cruiseAltFt: number;
  costIndex: string;
  routeDistanceNm: number;
  estTimeEnrouteMin: number;
  blockTimeMin: number;
  routeString: string;
  origin: AirportInfo;
  destination: AirportInfo;
  alternate: AirportInfo | null;
  sid: ProcedureInfo;
  star: ProcedureInfo;
  weights: WeightBalance;
  fuel: FuelPlan;
  tlrTakeoff?: TakeoffPerformanceTlr | null;
  tlrLanding?: LandingPerformanceTlr | null;
  enrouteWeather?: EnrouteWeatherSummary | null;
  remarks: string[];
  generatedAt: string;
}

export type FlightCategory = 'VFR' | 'MVFR' | 'IFR' | 'LIFR';

export interface MetarToken {
  raw: string;
  category:
    | 'station'
    | 'time'
    | 'modifier'
    | 'wind'
    | 'visibility'
    | 'rvr'
    | 'weather'
    | 'clouds'
    | 'temp'
    | 'pressure'
    | 'trend'
    | 'remark'
    | 'other';
  label: string;
  explanation: string;
  severity?: 'normal' | 'caution' | 'warning';
}

export interface WindComponents {
  runwayDesignator: string;
  runwayHeading: number;
  headwindKt: number; // negative means tailwind
  crosswindKt: number;
  crosswindSide: 'LEFT' | 'RIGHT' | 'ALIGNED';
  gustCrosswindKt: number | null;
}

export interface DecodedMetar {
  raw: string;
  station: string;
  obsTimeZulu: string;
  isAuto: boolean;
  isCavok: boolean;
  flightCategory: FlightCategory;
  windDirDeg: number | 'VRB' | null;
  windSpeedKt: number | null;
  windGustKt: number | null;
  windVariableRange: string | null;
  windSummary: string;
  windComponents: WindComponents | null;
  visibilityMeters: number | null;
  visibilitySummary: string;
  rvrSummaries: string[];
  weatherPhenomena: string[];
  cloudLayers: { code: string; coverage: string; baseFt: number | null; type?: string }[];
  ceilingFt: number | null;
  temperatureC: number | null;
  dewpointC: number | null;
  qnhHpa: number | null;
  altimeterInHg: number | null;
  trendSummary: string | null;
  remarksRaw: string | null;
  icingRisk: boolean;
  highlights: { level: 'info' | 'caution' | 'warning'; text: string }[];
  tokens: MetarToken[];
}

export interface AtisBroadcast {
  type: 'combined' | 'departure' | 'arrival' | string;
  code: string;
  callsign: string;
  frequency: string;
  text: string;
  source: string;
}

export interface DecodedAtis {
  raw: string;
  source: string;
  callsign: string;
  frequency: string;
  infoLetter: string | null;
  infoPhonetic: string | null;
  obsTimeZulu: string | null;
  departureRunways: string[];
  arrivalRunways: string[];
  expectedApproaches: string[];
  transitionLevel: string | null;
  qnhText: string | null;
  embeddedMetar: string | null;
  notices: string[];
  runwayMismatchWarning: string | null;
}

export interface WeatherAtisResult {
  icao: string;
  source: WeatherSourceId;
  sourceLabel: string;
  status: 'live' | 'metar_only' | 'fallback' | 'needs_key' | 'offline';
  note: string;
  metar: string;
  taf: string;
  atisBroadcasts: AtisBroadcast[];
  fetchedAt: string;
}

export type AircraftFamily =
  | 'AIRBUS_FBW'
  | 'BOEING_JET'
  | 'REGIONAL_JET'
  | 'TURBOPROP'
  | 'GENERAL_AVIATION';

export interface EngineOutPlan {
  aircraftFamily: AircraftFamily;
  familyLabel: string;
  runway: string;
  eoAccelAltFt: number;
  msaFt: number;
  overweightLanding: boolean;
  overweightMargin: number;
  weightUnit: WeightUnit;
  rtoBeforeV1: string[];
  afterV1Immediate: string[];
  eosidLateral: string;
  eosidVertical: string;
  flapRetractionGuidance: string;
  returnOrDivertPlan: string;
  customNotes: string;
}

export interface ArrivalMissedApproachPlan {
  aircraftFamily: AircraftFamily;
  runway: string;
  expectedApproach: string;
  missedApproachAltFt: number;
  decisionFuel: number;
  weightUnit: WeightUnit;
  landingWeightMargin: number;
  overMaxLandingWeight: boolean;
  goAroundSteps: string[];
  oeiGoAroundNote: string;
  diversionPlan: string;
}

export type UiScaleMode = 'auto' | '0.85' | '0.95' | '1' | '1.1' | '1.25' | '1.4';

export interface AppSettings {
  theme: 'light' | 'dark';
  simTarget: SimTarget;
  simbriefUsername: string;
  weatherSource: WeatherSourceId;
  sayIntentionsApiKey: string;
  atisRelayApiKey: string;
  chartfoxToken?: string;
  chartfoxClientId?: string;
  uiScale: UiScaleMode;
}

export interface SimBridgeStatus {
  platform: string;
  msfs2024: {
    supported: boolean;
    protocol: string;
    connected: boolean;
    note: string;
  };
  xplane12: {
    supported: boolean;
    protocol: string;
    connected: boolean;
    note: string;
  };
}

export interface UpdaterState {
  status:
    | 'idle'
    | 'dev-mode'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'not-available'
    | 'error';
  currentVersion: string;
  availableVersion: string | null;
  releaseNotes: string;
  progressPercent: number;
  bytesPerSecond: number;
  transferredBytes: number;
  totalBytes: number;
  restartCountdownSec?: number | null;
  message: string;
  checkedAt: string | null;
}

export interface PendingChangelog {
  version: string;
  previousVersion?: string;
  releaseNotes?: string;
  updatedAt?: string;
}

export interface SecretsStatus {
  encryptionAvailable: boolean;
  hasSayIntentionsKey: boolean;
  hasAtisRelayKey: boolean;
  hasChartfoxToken?: boolean;
  hasChartfoxClientId?: boolean;
}

export type ChartCategory = 'SID' | 'STAR' | 'IAP' | 'GND' | 'GEN';

export interface AirportChartItem {
  id: string;
  icao: string;
  name: string;
  code: string;
  category: ChartCategory;
  source: 'chartfox' | 'faa' | 'local';
  url: string;
  format: 'pdf' | 'image';
  runwayHint?: string;
  providerName: string;
  localDataUrl?: string;
  localBase64?: string;
  localMimeType?: string;
}

export type ChartMatchBadge =
  | 'OFP SID'
  | 'RWY SID'
  | 'OFP STAR'
  | 'RWY STAR'
  | 'OFP APP'
  | 'RWY APP'
  | 'TAXI / GND'
  | 'LOCAL';

export interface MatchedChartItem extends AirportChartItem {
  ofpMatch: boolean;
  matchScore: number;
  matchBadge?: ChartMatchBadge;
  matchReason?: string;
}

export interface AirportChartsResponse {
  icao: string;
  provider: 'chartfox' | 'faa';
  providerLabel: string;
  status: 'live' | 'needs_auth' | 'empty' | 'error';
  note: string;
  charts: AirportChartItem[];
  chartfoxWebUrl: string;
  fetchedAt: string;
}

export interface ChartDocumentPayload {
  mimeType: string;
  base64: string;
  byteLength: number;
  finalUrl: string;
}

export interface EmbeddedChartViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EmbeddedChartViewState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  isPdf: boolean;
  isChartfoxHost: boolean;
}

export type ThreatSeverity = 'high' | 'moderate' | 'info';

export interface ThreatItem {
  id: string;
  phase: 'departure' | 'arrival';
  category:
    | 'WEATHER'
    | 'WIND'
    | 'RUNWAY'
    | 'TERRAIN'
    | 'WEIGHT / FUEL'
    | 'TRAFFIC / ATC'
    | 'SPECIAL OPS';
  severity: ThreatSeverity;
  threat: string;
  mitigation: string;
  isCustom?: boolean;
}

export interface DepartureOpsPlan {
  takeoffIntersection: string;
  automationLevel: string;
  noiseAbatement: 'NADP 1' | 'NADP 2' | 'STANDARD';
  thrustSetting: 'FLEX / DERATE' | 'TOGA';
  taxiRouteHotspots: string;
  specialProcedures: string[];
  nonStandardOps: string[];
  miscellaneousNotes: string;
}

export type ApproachTypeId =
  | 'ILS CAT I'
  | 'ILS CAT II'
  | 'ILS CAT III'
  | 'RNP (LNAV/VNAV)'
  | 'LOC'
  | 'VOR'
  | 'VISUAL';

export interface ApproachMinimaConfig {
  approachType: ApproachTypeId;
  minimaType: 'DA' | 'MDA';
  minimaFt: number;
  visMinLabel: string;
}

export interface ArrivalOpsPlan {
  flapsSetting: string;
  autobrake: string;
  reverseThrust: 'IDLE REV' | 'MAX REV';
  automationGuidance: string;
  plannedVacate: string;
  taxiInGateHotspots: string;
  specialProcedures: string[];
  nonStandardOps: string[];
  miscellaneousNotes: string;
}

export interface BriefingChecklistState {
  departure: Record<string, boolean>;
  arrival: Record<string, boolean>;
}



