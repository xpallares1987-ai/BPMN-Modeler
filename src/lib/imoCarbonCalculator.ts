/**
 * @fileoverview IMO-compliant Maritime Carbon Emission Calculator.
 * Implements:
 * - EEOI (Energy Efficiency Operational Indicator) per IMO MEPC.1/Circ.684 (gCO2 / tonne-nm)
 * - CII (Carbon Intensity Indicator) Attained, Required, and A-E Rating per
 *   IMO MEPC.352(78), MEPC.353(78), MEPC.354(78), and MEPC.355(78) for Container Ships
 * - Tank-to-Wake / IMO interim fuel emission factors (CF) per MEPC.308(73) & MEPC.364(79)
 */

import {
  FCL_CONTAINER_SPECS,
  findTradeLaneBenchmark,
  type FclContainerSize,
} from './fclFreightCalculator';

export type ImoFuelTypeId =
  | 'VLSFO'
  | 'HFO'
  | 'MGO'
  | 'LNG'
  | 'BIO_VLSFO'
  | 'GREEN_METHANOL';

export type ImoVesselClassId =
  | 'ULCV_24K'
  | 'NEO_PANAMAX_14K'
  | 'POST_PANAMAX_8K'
  | 'FEEDER_3K';

export type ImoCiiGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ImoFuelSpec {
  id: ImoFuelTypeId;
  label: string;
  shortLabel: string;
  /** IMO CF emission factor (tCO2 / t fuel) */
  cfFactor: number;
  /** Relative mass consumption per unit mechanical energy compared to VLSFO (accounts for LCV) */
  energyMassRatio: number;
  description: string;
}

export interface ImoVesselClassSpec {
  id: ImoVesselClassId;
  label: string;
  shortLabel: string;
  nominalTeu: number;
  dwt: number;
  designSpeedKnots: number;
  /** Design daily main + auxiliary fuel burn (MT VLSFO-eq / day at design speed) */
  designDailyFuelMt: number;
  /** Average container slot load utilization factor (0-1) */
  avgLoadFactor: number;
}

export const IMO_FUEL_SPECS: Record<ImoFuelTypeId, ImoFuelSpec> = {
  VLSFO: {
    id: 'VLSFO',
    label: 'VLSFO 0.5% (IMO 2020)',
    shortLabel: 'VLSFO',
    cfFactor: 3.151,
    energyMassRatio: 1.0,
    description: 'Conventional 0.5% sulphur residual blend (CF = 3.151 tCO2/t)',
  },
  HFO: {
    id: 'HFO',
    label: 'HFO + Scrubber',
    shortLabel: 'HFO',
    cfFactor: 3.114,
    energyMassRatio: 1.02,
    description: 'High sulphur fuel oil with exhaust gas scrubber (CF = 3.114 tCO2/t)',
  },
  MGO: {
    id: 'MGO',
    label: 'MGO / Distillate',
    shortLabel: 'MGO',
    cfFactor: 3.206,
    energyMassRatio: 0.96,
    description: 'Marine Gas Oil distillate fuel (CF = 3.206 tCO2/t)',
  },
  LNG: {
    id: 'LNG',
    label: 'LNG Dual-Fuel',
    shortLabel: 'LNG',
    cfFactor: 2.75,
    energyMassRatio: 0.84,
    description: 'Liquefied natural gas dual-fuel propulsion (CF = 2.750 tCO2/t, ~26% lower CO2)',
  },
  BIO_VLSFO: {
    id: 'BIO_VLSFO',
    label: 'B30 Bio-VLSFO Blend',
    shortLabel: 'B30 Bio',
    cfFactor: 2.206,
    energyMassRatio: 1.03,
    description: '30% sustainable FAME biofuel / 70% VLSFO blend (~28% net CO2 reduction)',
  },
  GREEN_METHANOL: {
    id: 'GREEN_METHANOL',
    label: 'Green Methanol',
    shortLabel: 'e-MeOH',
    cfFactor: 0.56,
    energyMassRatio: 2.04,
    description: 'Renewable bio/e-methanol dual-fuel (~64% lifecycle CO2 reduction vs. VLSFO)',
  },
};

export const IMO_FUEL_ORDER: ImoFuelTypeId[] = [
  'VLSFO',
  'LNG',
  'BIO_VLSFO',
  'GREEN_METHANOL',
  'MGO',
  'HFO',
];

export const IMO_VESSEL_SPECS: Record<ImoVesselClassId, ImoVesselClassSpec> = {
  ULCV_24K: {
    id: 'ULCV_24K',
    label: 'ULCV (~24,000 TEU)',
    shortLabel: 'ULCV 24k',
    nominalTeu: 23800,
    dwt: 232000,
    designSpeedKnots: 18.0,
    designDailyFuelMt: 196,
    avgLoadFactor: 0.84,
  },
  NEO_PANAMAX_14K: {
    id: 'NEO_PANAMAX_14K',
    label: 'Neo-Panamax (~14,500 TEU)',
    shortLabel: 'Neo-Pmx 14.5k',
    nominalTeu: 14500,
    dwt: 152000,
    designSpeedKnots: 18.5,
    designDailyFuelMt: 148,
    avgLoadFactor: 0.82,
  },
  POST_PANAMAX_8K: {
    id: 'POST_PANAMAX_8K',
    label: 'Post-Panamax (~8,500 TEU)',
    shortLabel: 'Post-Pmx 8.5k',
    nominalTeu: 8500,
    dwt: 98000,
    designSpeedKnots: 18.0,
    designDailyFuelMt: 112,
    avgLoadFactor: 0.8,
  },
  FEEDER_3K: {
    id: 'FEEDER_3K',
    label: 'Regional Feeder (~3,200 TEU)',
    shortLabel: 'Feeder 3.2k',
    nominalTeu: 3200,
    dwt: 41000,
    designSpeedKnots: 16.5,
    designDailyFuelMt: 56,
    avgLoadFactor: 0.78,
  },
};

export const IMO_VESSEL_ORDER: ImoVesselClassId[] = [
  'ULCV_24K',
  'NEO_PANAMAX_14K',
  'POST_PANAMAX_8K',
  'FEEDER_3K',
];

/**
 * IMO MEPC.353(78) G2 Reference Line constants for Container Ships:
 * CII_ref = a * DWT^(-c)
 */
const IMO_CONTAINERSHIP_CII_A = 1984;
const IMO_CONTAINERSHIP_CII_C = 0.489;

/**
 * IMO MEPC.354(78) G4 Rating Boundary dd-vectors for Container Ships
 */
export const IMO_CONTAINERSHIP_CII_BOUNDARIES = {
  d1: 0.83, // A / B boundary
  d2: 0.94, // B / C boundary
  d3: 1.07, // C / D boundary
  d4: 1.19, // D / E boundary
};

/** IMO MEPC.338(76) Annual Reduction Factor Z (%) */
const IMO_CII_Z_BY_YEAR: Record<number, number> = {
  2023: 5,
  2024: 7,
  2025: 9,
  2026: 11,
  2027: 13,
};

export const IMO_CII_GRADE_META: Record<
  ImoCiiGrade,
  { label: string; complianceNote: string }
> = {
  A: {
    label: 'Major Superior',
    complianceNote: 'Exceeds IMO 2026 target; eligible for green port incentives.',
  },
  B: {
    label: 'Minor Superior',
    complianceNote: 'Compliant with comfortable margin ahead of IMO tightening.',
  },
  C: {
    label: 'Moderate',
    complianceNote: 'Meets IMO 2026 baseline; monitor speed & fuel mix.',
  },
  D: {
    label: 'Minor Inferior',
    complianceNote: 'SEEMP Part III corrective action required if D persists 3 years.',
  },
  E: {
    label: 'Inferior',
    complianceNote: 'Non-compliant; mandatory immediate SEEMP corrective action plan.',
  },
};

export interface ImoCarbonInputs {
  polCode: string;
  podCode: string;
  containerSize: FclContainerSize;
  containerCount: number;
  transitDays: number;
  vesselClass: ImoVesselClassId;
  fuelType: ImoFuelTypeId;
  /** Average cargo payload weight per TEU in metric tonnes (IMO/Clean Cargo default ~11.5 t/TEU) */
  cargoTonnesPerTeu?: number;
  /** IMO reporting year for Z% reduction factor (defaults to 2026: Z = 11%) */
  reportingYear?: number;
}

export interface ImoCarbonMetrics {
  vesselSpec: ImoVesselClassSpec;
  fuelSpec: ImoFuelSpec;
  distanceNm: number;
  reportingYear: number;
  reductionFactorPct: number;
  estimatedSpeedKnots: number;
  /** Shipment-allocated fuel burned (metric tonnes) */
  shipmentFuelTonnes: number;
  /** Total shipment CO2 emissions (metric tonnes CO2) */
  totalCo2Tonnes: number;
  /** CO2 emissions per TEU (kgCO2 / TEU) */
  co2KgPerTeu: number;
  /** CO2 emissions per container (kgCO2 / container) */
  co2KgPerContainer: number;
  /** IMO MEPC.1/Circ.684 Energy Efficiency Operational Indicator (gCO2 / tonne-nm) */
  eeoiGCo2PerTonneNm: number;
  /** IMO MEPC.352(78) Attained Vessel CII (gCO2 / dwt-nm) */
  attainedCii: number;
  /** IMO MEPC.353(78) Reference Line CII (gCO2 / dwt-nm) */
  referenceCii: number;
  /** IMO Required CII for the reporting year (gCO2 / dwt-nm) */
  requiredCii: number;
  /** Attained / Required CII ratio */
  ciiRatio: number;
  /** IMO MEPC.354(78) CII Grade A-E */
  ciiRating: ImoCiiGrade;
  ciiGradeLabel: string;
  ciiComplianceNote: string;
  /** Indicative EU ETS carbon allowance cost (USD) if EU-linked corridor */
  indicativeEuEtsUsd: number;
  isEuLane: boolean;
}

/**
 * Returns a domain-realistic default vessel class & marine fuel profile for major carriers
 * when a quote does not explicitly specify one.
 */
export function getDefaultCarrierCarbonProfile(carrierName: string): {
  vesselClass: ImoVesselClassId;
  fuelType: ImoFuelTypeId;
} {
  const lower = (carrierName || '').toLowerCase();
  if (lower.includes('cma')) {
    return { vesselClass: 'ULCV_24K', fuelType: 'LNG' };
  }
  if (lower.includes('maersk')) {
    return { vesselClass: 'NEO_PANAMAX_14K', fuelType: 'GREEN_METHANOL' };
  }
  if (lower.includes('hapag')) {
    return { vesselClass: 'ULCV_24K', fuelType: 'BIO_VLSFO' };
  }
  if (lower.includes('msc')) {
    return { vesselClass: 'NEO_PANAMAX_14K', fuelType: 'VLSFO' };
  }
  if (lower.includes('cosco') || lower.includes('evergreen')) {
    return { vesselClass: 'ULCV_24K', fuelType: 'VLSFO' };
  }
  return { vesselClass: 'NEO_PANAMAX_14K', fuelType: 'VLSFO' };
}

/**
 * Maps an Attained/Required CII ratio to official IMO MEPC.354(78) Grade A-E for containerships.
 */
export function classifyContainershipCii(ratio: number): ImoCiiGrade {
  if (ratio <= IMO_CONTAINERSHIP_CII_BOUNDARIES.d1) return 'A';
  if (ratio <= IMO_CONTAINERSHIP_CII_BOUNDARIES.d2) return 'B';
  if (ratio <= IMO_CONTAINERSHIP_CII_BOUNDARIES.d3) return 'C';
  if (ratio <= IMO_CONTAINERSHIP_CII_BOUNDARIES.d4) return 'D';
  return 'E';
}

/**
 * Computes IMO-compliant EEOI (gCO2/tonne-nm), Vessel Attained & Required CII (gCO2/dwt-nm),
 * CII A-E Rating, and shipment CO2 footprint for an FCL ocean corridor.
 */
export function calculateImoCarbonMetrics(input: ImoCarbonInputs): ImoCarbonMetrics {
  const lane = findTradeLaneBenchmark(input.polCode, input.podCode);
  const vesselSpec = IMO_VESSEL_SPECS[input.vesselClass] ?? IMO_VESSEL_SPECS.NEO_PANAMAX_14K;
  const fuelSpec = IMO_FUEL_SPECS[input.fuelType] ?? IMO_FUEL_SPECS.VLSFO;
  const containerSpec = FCL_CONTAINER_SPECS[input.containerSize] ?? FCL_CONTAINER_SPECS['40HC'];

  const count = Math.max(1, Math.round(input.containerCount || 1));
  const totalTeu = Math.max(0.5, count * containerSpec.teu);
  const distanceNm = Math.max(500, lane.distanceNm);
  const reportingYear = input.reportingYear ?? 2026;
  const reductionFactorPct = IMO_CII_Z_BY_YEAR[reportingYear] ?? 11;
  const cargoTonnesPerTeu = Math.max(2, Math.min(24, input.cargoTonnesPerTeu ?? 11.5));

  // Estimate average sailing speed (knots), assuming ~88% of published ocean transit is steaming at sea
  const steamingDays = Math.max(3, Math.max(1, input.transitDays) * 0.88);
  const rawSpeedKnots = distanceNm / (steamingDays * 24);
  const estimatedSpeedKnots = Number(Math.max(11.5, Math.min(22.5, rawSpeedKnots)).toFixed(1));

  // Propulsion power scales roughly with speed^2.65 (admiralty coefficient for container hulls)
  // while ~14% of daily burn is auxiliary hotel/reefer load independent of speed.
  const speedRatio = estimatedSpeedKnots / vesselSpec.designSpeedKnots;
  const propulsionFactor = 0.86 * Math.pow(speedRatio, 2.65) + 0.14;
  const effectiveDailyVlsfoEqMt = vesselSpec.designDailyFuelMt * propulsionFactor;

  // Port & anchorage auxiliary fuel burn (~12% of transit days at 16% of design burn)
  const portDays = Math.max(1, Math.max(1, input.transitDays) * 0.12);
  const vesselVoyageVlsfoEqMt =
    effectiveDailyVlsfoEqMt * steamingDays + vesselSpec.designDailyFuelMt * 0.16 * portDays;

  // Convert to actual chosen marine fuel mass (accounting for lower calorific value)
  const vesselVoyageFuelMt = vesselVoyageVlsfoEqMt * fuelSpec.energyMassRatio;
  const vesselVoyageCo2Tonnes = vesselVoyageFuelMt * fuelSpec.cfFactor;

  // IMO MEPC.352(78) Attained CII = (M * 10^6) / (DWT * Distance_nm)  [gCO2 / dwt-nm]
  const attainedCii = Number(
    ((vesselVoyageCo2Tonnes * 1_000_000) / (vesselSpec.dwt * distanceNm)).toFixed(2)
  );

  // IMO MEPC.353(78) Containership Reference Line & Required CII
  const referenceCii = Number(
    (IMO_CONTAINERSHIP_CII_A * Math.pow(vesselSpec.dwt, -IMO_CONTAINERSHIP_CII_C)).toFixed(2)
  );
  const requiredCii = Number((referenceCii * (1 - reductionFactorPct / 100)).toFixed(2));
  const ciiRatio = Number((attainedCii / Math.max(0.1, requiredCii)).toFixed(2));
  const ciiRating = classifyContainershipCii(ciiRatio);

  // Allocate CO2 & fuel to the specific FCL shipment by utilized TEU share
  // + 22% reefer auxiliary generator penalty for 40RF containers
  const utilizedVesselTeu = vesselSpec.nominalTeu * vesselSpec.avgLoadFactor;
  const reeferFactor = input.containerSize === '40RF' ? 1.22 : 1.0;
  const shipmentShare = (totalTeu / Math.max(100, utilizedVesselTeu)) * reeferFactor;

  const shipmentFuelTonnes = Number((vesselVoyageFuelMt * shipmentShare).toFixed(2));
  const totalCo2Tonnes = Number((vesselVoyageCo2Tonnes * shipmentShare).toFixed(2));
  const co2KgPerTeu = Math.round((totalCo2Tonnes * 1000) / totalTeu);
  const co2KgPerContainer = Math.round((totalCo2Tonnes * 1000) / count);

  // IMO MEPC.1/Circ.684 EEOI = (CO2_grams) / (cargo_tonnes * distance_nm) [gCO2 / tonne-nm]
  const totalCargoTonnes = totalTeu * cargoTonnesPerTeu;
  const eeoiGCo2PerTonneNm = Number(
    ((totalCo2Tonnes * 1_000_000) / Math.max(1, totalCargoTonnes * distanceNm)).toFixed(2)
  );

  // Indicative 2026 EU ETS compliance cost: 100% phase-in from 2026, 50% scope for extra-EU voyages, ~$82/tCO2
  const euScopeFactor = lane.isEuLane ? 0.5 : 0;
  const indicativeEuEtsUsd = Math.round(totalCo2Tonnes * euScopeFactor * 82);

  return {
    vesselSpec,
    fuelSpec,
    distanceNm,
    reportingYear,
    reductionFactorPct,
    estimatedSpeedKnots,
    shipmentFuelTonnes,
    totalCo2Tonnes,
    co2KgPerTeu,
    co2KgPerContainer,
    eeoiGCo2PerTonneNm,
    attainedCii,
    referenceCii,
    requiredCii,
    ciiRatio,
    ciiRating,
    ciiGradeLabel: IMO_CII_GRADE_META[ciiRating].label,
    ciiComplianceNote: IMO_CII_GRADE_META[ciiRating].complianceNote,
    indicativeEuEtsUsd,
    isEuLane: lane.isEuLane,
  };
}
