import type { AircraftFamily, WeightUnit } from '../types/aviation';

export type AvionicsStyle = 'airbus_mcdu' | 'boeing_cdu' | 'universal_fms';
export type TrimFormat = 'airbus_ths' | 'boeing_units' | 'generic_deg';

export interface EnvelopePoint {
  mac: number; // % MAC on X-axis
  weightNorm: number; // 0 = OEW (bottom), 1 = MTOW (top)
}

export interface AircraftWeightProfile {
  id: string;
  label: string;
  avionicsStyle: AvionicsStyle;
  family: AircraftFamily;
  isWidebody: boolean;
  trimFormat: TrimFormat;
  /** X-axis chart domain for CG / MAC Envelope */
  macAxisMin: number;
  macAxisMax: number;
  macTicks: number[];
  /** Polygon vertices clockwise/counter-clockwise defining the certified CG envelope */
  envelope: EnvelopePoint[];
  /** Realistic typical ZFW %MAC range [lightPayloadMac, heavyPayloadMac] */
  zfwMacBase: number;
  zfwMacSpan: number;
  /** Typical fuel CG shift from ZFW to TOW (%MAC) */
  fuelCgShift: number;
  /** Trim calibration parameters */
  trimNeutralMac: number;
  trimSlopePerMac: number;
  trimBaseUnits: number; // Used for Boeing stab trim units (e.g. 5.0 units at neutral MAC)
  trimMin: number;
  trimMax: number;
  /** Realistic airline LMC max without re-issue */
  lmcMaxKgs: number;
  cargoStepKgs: number;
}

export interface ComputedBalanceResult {
  profile: AircraftWeightProfile;
  zfwCg: number;
  towCg: number;
  zfwWeightNorm: number;
  towWeightNorm: number;
  withinEnvelope: boolean;
  trimLabel: string; // e.g. "UP 0.8" (Airbus) or "5.15 UNITS" (Boeing)
  trimCompact: string; // e.g. "UP0.8" (Airbus) or "5.15" (Boeing)
  trimShortTitle: string; // "STAB TRIM (THS)" vs "STAB TRIM (UNITS)"
  lmcMaxAllowed: number;
  cargoStep: number;
}

const PROFILES: Record<string, AircraftWeightProfile> = {
  A320_FAM: {
    id: 'A320_FAM',
    label: 'Airbus A320 Family',
    avionicsStyle: 'airbus_mcdu',
    family: 'AIRBUS_FBW',
    isWidebody: false,
    trimFormat: 'airbus_ths',
    macAxisMin: 14,
    macAxisMax: 44,
    macTicks: [17, 22, 27, 32, 37, 40],
    envelope: [
      { mac: 17, weightNorm: 0.0 },
      { mac: 17, weightNorm: 0.55 },
      { mac: 21, weightNorm: 1.0 },
      { mac: 38.5, weightNorm: 1.0 },
      { mac: 40, weightNorm: 0.6 },
      { mac: 40, weightNorm: 0.0 },
    ],
    zfwMacBase: 25.4,
    zfwMacSpan: 4.4,
    fuelCgShift: -0.7,
    trimNeutralMac: 28.0,
    trimSlopePerMac: 0.28,
    trimBaseUnits: 0,
    trimMin: -2.5,
    trimMax: 4.2,
    lmcMaxKgs: 500,
    cargoStepKgs: 100,
  },

  A330_A340: {
    id: 'A330_A340',
    label: 'Airbus A330 / A340',
    avionicsStyle: 'airbus_mcdu',
    family: 'AIRBUS_FBW',
    isWidebody: true,
    trimFormat: 'airbus_ths',
    macAxisMin: 12,
    macAxisMax: 44,
    macTicks: [15, 20, 25, 30, 35, 40],
    envelope: [
      { mac: 15, weightNorm: 0.0 },
      { mac: 15, weightNorm: 0.5 },
      { mac: 19, weightNorm: 1.0 },
      { mac: 39, weightNorm: 1.0 },
      { mac: 41, weightNorm: 0.55 },
      { mac: 40, weightNorm: 0.0 },
    ],
    zfwMacBase: 24.8,
    zfwMacSpan: 5.2,
    fuelCgShift: -0.9,
    trimNeutralMac: 29.0,
    trimSlopePerMac: 0.3,
    trimBaseUnits: 0,
    trimMin: -2.0,
    trimMax: 5.5,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  A350_XWB: {
    id: 'A350_XWB',
    label: 'Airbus A350 XWB',
    avionicsStyle: 'airbus_mcdu',
    family: 'AIRBUS_FBW',
    isWidebody: true,
    trimFormat: 'airbus_ths',
    macAxisMin: 14,
    macAxisMax: 44,
    macTicks: [17, 22, 27, 32, 37, 40],
    envelope: [
      { mac: 17, weightNorm: 0.0 },
      { mac: 17.5, weightNorm: 0.58 },
      { mac: 21.5, weightNorm: 1.0 },
      { mac: 38.5, weightNorm: 1.0 },
      { mac: 40.5, weightNorm: 0.5 },
      { mac: 39.5, weightNorm: 0.0 },
    ],
    zfwMacBase: 26.2,
    zfwMacSpan: 4.6,
    fuelCgShift: -0.8,
    trimNeutralMac: 29.5,
    trimSlopePerMac: 0.28,
    trimBaseUnits: 0,
    trimMin: -2.0,
    trimMax: 5.0,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  A380_SUPER: {
    id: 'A380_SUPER',
    label: 'Airbus A380 Super Heavy',
    avionicsStyle: 'airbus_mcdu',
    family: 'AIRBUS_FBW',
    isWidebody: true,
    trimFormat: 'airbus_ths',
    macAxisMin: 20,
    macAxisMax: 46,
    macTicks: [24, 28, 32, 36, 40, 43],
    envelope: [
      { mac: 24, weightNorm: 0.0 },
      { mac: 25, weightNorm: 0.55 },
      { mac: 28, weightNorm: 1.0 },
      { mac: 42, weightNorm: 1.0 },
      { mac: 43, weightNorm: 0.55 },
      { mac: 42, weightNorm: 0.0 },
    ],
    zfwMacBase: 32.5,
    zfwMacSpan: 4.5,
    fuelCgShift: -1.1,
    trimNeutralMac: 35.0,
    trimSlopePerMac: 0.25,
    trimBaseUnits: 0,
    trimMin: -1.5,
    trimMax: 5.0,
    lmcMaxKgs: 1500,
    cargoStepKgs: 500,
  },

  A300_A310: {
    id: 'A300_A310',
    label: 'Airbus A300 / A310',
    avionicsStyle: 'airbus_mcdu',
    family: 'AIRBUS_FBW',
    isWidebody: true,
    trimFormat: 'airbus_ths',
    macAxisMin: 12,
    macAxisMax: 40,
    macTicks: [15, 20, 25, 30, 35],
    envelope: [
      { mac: 15, weightNorm: 0.0 },
      { mac: 16, weightNorm: 0.55 },
      { mac: 19, weightNorm: 1.0 },
      { mac: 34, weightNorm: 1.0 },
      { mac: 36, weightNorm: 0.5 },
      { mac: 35, weightNorm: 0.0 },
    ],
    zfwMacBase: 23.5,
    zfwMacSpan: 4.5,
    fuelCgShift: -0.7,
    trimNeutralMac: 26.5,
    trimSlopePerMac: 0.28,
    trimBaseUnits: 0,
    trimMin: -2.0,
    trimMax: 5.0,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  B737_FAM: {
    id: 'B737_FAM',
    label: 'Boeing 737 NG / MAX',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: false,
    trimFormat: 'boeing_units',
    macAxisMin: 4,
    macAxisMax: 38,
    macTicks: [8, 14, 20, 26, 32, 36],
    envelope: [
      { mac: 7, weightNorm: 0.0 },
      { mac: 7.5, weightNorm: 0.45 },
      { mac: 12.5, weightNorm: 1.0 },
      { mac: 32, weightNorm: 1.0 },
      { mac: 36, weightNorm: 0.62 },
      { mac: 34, weightNorm: 0.0 },
    ],
    zfwMacBase: 19.2,
    zfwMacSpan: 4.8,
    fuelCgShift: -1.1,
    trimNeutralMac: 22.0,
    trimSlopePerMac: 0.14,
    trimBaseUnits: 5.15,
    trimMin: 3.25,
    trimMax: 7.25,
    lmcMaxKgs: 500,
    cargoStepKgs: 100,
  },

  B757_B767: {
    id: 'B757_B767',
    label: 'Boeing 757 / 767',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: true,
    trimFormat: 'boeing_units',
    macAxisMin: 8,
    macAxisMax: 42,
    macTicks: [12, 18, 24, 30, 36],
    envelope: [
      { mac: 11, weightNorm: 0.0 },
      { mac: 12, weightNorm: 0.5 },
      { mac: 16, weightNorm: 1.0 },
      { mac: 35, weightNorm: 1.0 },
      { mac: 38, weightNorm: 0.55 },
      { mac: 37, weightNorm: 0.0 },
    ],
    zfwMacBase: 22.0,
    zfwMacSpan: 5.0,
    fuelCgShift: -0.9,
    trimNeutralMac: 24.5,
    trimSlopePerMac: 0.14,
    trimBaseUnits: 4.85,
    trimMin: 3.0,
    trimMax: 7.0,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  B777_FAM: {
    id: 'B777_FAM',
    label: 'Boeing 777',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: true,
    trimFormat: 'boeing_units',
    macAxisMin: 10,
    macAxisMax: 46,
    macTicks: [14, 20, 26, 32, 38, 44],
    envelope: [
      { mac: 14, weightNorm: 0.0 },
      { mac: 15, weightNorm: 0.5 },
      { mac: 20, weightNorm: 1.0 },
      { mac: 41.5, weightNorm: 1.0 },
      { mac: 44, weightNorm: 0.55 },
      { mac: 43, weightNorm: 0.0 },
    ],
    zfwMacBase: 26.8,
    zfwMacSpan: 6.2,
    fuelCgShift: -1.2,
    trimNeutralMac: 29.5,
    trimSlopePerMac: 0.13,
    trimBaseUnits: 4.75,
    trimMin: 2.75,
    trimMax: 7.25,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  B787_FAM: {
    id: 'B787_FAM',
    label: 'Boeing 787 Dreamliner',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: true,
    trimFormat: 'boeing_units',
    macAxisMin: 10,
    macAxisMax: 44,
    macTicks: [14, 20, 26, 32, 38, 41],
    envelope: [
      { mac: 14, weightNorm: 0.0 },
      { mac: 15, weightNorm: 0.52 },
      { mac: 19, weightNorm: 1.0 },
      { mac: 39, weightNorm: 1.0 },
      { mac: 41, weightNorm: 0.55 },
      { mac: 40, weightNorm: 0.0 },
    ],
    zfwMacBase: 25.5,
    zfwMacSpan: 5.5,
    fuelCgShift: -1.0,
    trimNeutralMac: 28.0,
    trimSlopePerMac: 0.13,
    trimBaseUnits: 5.0,
    trimMin: 3.0,
    trimMax: 7.0,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  B747_FAM: {
    id: 'B747_FAM',
    label: 'Boeing 747 Heavy',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: true,
    trimFormat: 'boeing_units',
    macAxisMin: 8,
    macAxisMax: 36,
    macTicks: [11, 16, 21, 26, 31, 33],
    envelope: [
      { mac: 11, weightNorm: 0.0 },
      { mac: 12, weightNorm: 0.5 },
      { mac: 16.5, weightNorm: 1.0 },
      { mac: 31.5, weightNorm: 1.0 },
      { mac: 33, weightNorm: 0.5 },
      { mac: 32, weightNorm: 0.0 },
    ],
    zfwMacBase: 20.4,
    zfwMacSpan: 4.8,
    fuelCgShift: -1.0,
    trimNeutralMac: 22.5,
    trimSlopePerMac: 0.16,
    trimBaseUnits: 5.75,
    trimMin: 3.5,
    trimMax: 8.0,
    lmcMaxKgs: 1500,
    cargoStepKgs: 500,
  },

  MD11_WIDE: {
    id: 'MD11_WIDE',
    label: 'McDonnell Douglas MD-11',
    avionicsStyle: 'boeing_cdu',
    family: 'BOEING_JET',
    isWidebody: true,
    trimFormat: 'boeing_units',
    macAxisMin: 9,
    macAxisMax: 37,
    macTicks: [12, 17, 22, 27, 32, 34],
    envelope: [
      { mac: 12, weightNorm: 0.0 },
      { mac: 13.5, weightNorm: 0.52 },
      { mac: 18, weightNorm: 1.0 },
      { mac: 32.5, weightNorm: 1.0 },
      { mac: 34, weightNorm: 0.55 },
      { mac: 33, weightNorm: 0.0 },
    ],
    zfwMacBase: 22.2,
    zfwMacSpan: 4.8,
    fuelCgShift: -0.9,
    trimNeutralMac: 24.0,
    trimSlopePerMac: 0.16,
    trimBaseUnits: 5.8,
    trimMin: 3.5,
    trimMax: 8.5,
    lmcMaxKgs: 1000,
    cargoStepKgs: 500,
  },

  REGIONAL_UNIVERSAL: {
    id: 'REGIONAL_UNIVERSAL',
    label: 'Regional / Business Jet FMS',
    avionicsStyle: 'universal_fms',
    family: 'REGIONAL_JET',
    isWidebody: false,
    trimFormat: 'generic_deg',
    macAxisMin: 10,
    macAxisMax: 40,
    macTicks: [14, 20, 26, 32, 38],
    envelope: [
      { mac: 13, weightNorm: 0.0 },
      { mac: 14, weightNorm: 0.55 },
      { mac: 17, weightNorm: 1.0 },
      { mac: 35, weightNorm: 1.0 },
      { mac: 37, weightNorm: 0.55 },
      { mac: 36, weightNorm: 0.0 },
    ],
    zfwMacBase: 22.5,
    zfwMacSpan: 4.5,
    fuelCgShift: -0.6,
    trimNeutralMac: 25.0,
    trimSlopePerMac: 0.25,
    trimBaseUnits: 4.0,
    trimMin: -2.0,
    trimMax: 5.0,
    lmcMaxKgs: 300,
    cargoStepKgs: 50,
  },
};

export function getAircraftWeightProfile(icao: string): AircraftWeightProfile {
  const code = (icao || '').trim().toUpperCase();

  // Airbus Widebodies
  if (/^A38[08]/.test(code)) return PROFILES.A380_SUPER;
  if (/^A35[9K]/.test(code)) return PROFILES.A350_XWB;
  if (/^A3(3[2389]|4[2356])/.test(code)) return PROFILES.A330_A340;
  if (/^A3(0[6B]|10|3F)/.test(code)) return PROFILES.A300_A310;
  // Airbus Narrowbodies (A318/319/320/321 + neo)
  if (/^A(19N|20N|21N|31[89]|32[01])/.test(code)) return PROFILES.A320_FAM;

  // Boeing Widebodies & Heavy
  if (/^B74[248]/.test(code)) return PROFILES.B747_FAM;
  if (/^B77[2389LW]/.test(code)) return PROFILES.B777_FAM;
  if (/^B78[89X]/.test(code)) return PROFILES.B787_FAM;
  if (/^B7[56][234]/.test(code)) {
    // B757 is narrowbody, B767 is widebody — share Boeing 757/767 CDU/Envelope family
    if (code.startsWith('B75')) {
      return { ...PROFILES.B757_B767, id: 'B757', label: 'Boeing 757', isWidebody: false, lmcMaxKgs: 500, cargoStepKgs: 100 };
    }
    return { ...PROFILES.B757_B767, id: 'B767', label: 'Boeing 767', isWidebody: true };
  }
  // Boeing 737 Classic / NG / MAX
  if (/^B(3[789X]M|73[2-9]|712)/.test(code)) return PROFILES.B737_FAM;

  // MD-11 Widebody Trijet
  if (/^MD11/.test(code)) return PROFILES.MD11_WIDE;
  // MD-80 / MD-90
  if (/^MD(8[1-8]|90)/.test(code)) {
    return { ...PROFILES.B737_FAM, id: 'MD80', label: 'McDonnell Douglas MD-80/90' };
  }

  return PROFILES.REGIONAL_UNIVERSAL;
}

/** Ray-casting point-in-polygon test in (mac, weightNorm) space */
function isPointInEnvelope(mac: number, weightNorm: number, poly: EnvelopePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].mac;
    const yi = poly[i].weightNorm;
    const xj = poly[j].mac;
    const yj = poly[j].weightNorm;
    const intersect =
      yi > weightNorm !== yj > weightNorm &&
      mac < ((xj - xi) * (weightNorm - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function computeAircraftBalance(params: {
  aircraftIcao: string;
  unit: WeightUnit;
  oew: number;
  effZfw: number;
  maxZfw: number;
  effTow: number;
  maxTow: number;
}): ComputedBalanceResult {
  const profile = getAircraftWeightProfile(params.aircraftIcao);
  const { oew, effZfw, maxZfw, effTow, maxTow, unit } = params;

  const payloadSpan = Math.max(1, maxZfw - oew);
  const payloadRatio = Math.max(0, Math.min(1.15, (effZfw - oew) / payloadSpan));

  const zfwCg = Math.round((profile.zfwMacBase + payloadRatio * profile.zfwMacSpan) * 10) / 10;
  const towCg = Math.round((zfwCg + profile.fuelCgShift) * 10) / 10;

  const weightSpan = Math.max(1, maxTow - oew);
  const zfwWeightNorm = Math.max(0.05, Math.min(1.05, (effZfw - oew) / weightSpan));
  const towWeightNorm = Math.max(0.08, Math.min(1.05, (effTow - oew) / weightSpan));

  const withinEnvelope =
    effZfw <= maxZfw &&
    effTow <= maxTow &&
    isPointInEnvelope(zfwCg, Math.min(0.99, zfwWeightNorm), profile.envelope) &&
    isPointInEnvelope(towCg, Math.min(0.99, towWeightNorm), profile.envelope);

  let trimLabel: string;
  let trimCompact: string;
  let trimShortTitle: string;

  if (profile.trimFormat === 'boeing_units') {
    const rawUnits =
      profile.trimBaseUnits + (profile.trimNeutralMac - towCg) * profile.trimSlopePerMac;
    const clampedUnits = Math.max(profile.trimMin, Math.min(profile.trimMax, rawUnits));
    const roundedUnits = Math.round(clampedUnits * 20) / 20; // 0.05 unit increments like Boeing FMC
    trimLabel = `${roundedUnits.toFixed(2)} UNITS`;
    trimCompact = roundedUnits.toFixed(2);
    trimShortTitle = 'STAB TRIM (UNITS)';
  } else {
    const rawDeg = (profile.trimNeutralMac - towCg) * profile.trimSlopePerMac;
    const clampedDeg = Math.max(profile.trimMin, Math.min(profile.trimMax, rawDeg));
    const roundedDeg = Math.round(clampedDeg * 10) / 10;
    const dir = roundedDeg >= 0 ? 'UP' : 'DN';
    trimLabel = `${dir} ${Math.abs(roundedDeg).toFixed(1)}`;
    trimCompact = `${dir}${Math.abs(roundedDeg).toFixed(1)}`;
    trimShortTitle = profile.trimFormat === 'airbus_ths' ? 'STAB TRIM (THS)' : 'PITCH TRIM';
  }

  const lmcMaxAllowed =
    unit === 'kgs' ? profile.lmcMaxKgs : Math.round((profile.lmcMaxKgs * 2.20462) / 100) * 100;
  const cargoStep =
    unit === 'kgs' ? profile.cargoStepKgs : Math.round((profile.cargoStepKgs * 2.20462) / 50) * 50;

  return {
    profile,
    zfwCg,
    towCg,
    zfwWeightNorm,
    towWeightNorm,
    withinEnvelope,
    trimLabel,
    trimCompact,
    trimShortTitle,
    lmcMaxAllowed,
    cargoStep,
  };
}
