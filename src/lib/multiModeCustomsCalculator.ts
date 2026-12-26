/**
 * @fileoverview Multi-Mode Freight Costing (LCL Consolidation + Air Freight)
 * and HS Code / Customs Duty / Import VAT Landed Cost Engine.
 *
 * Pure TypeScript, zero external dependencies, deterministic offline calculations.
 */

export type FreightTransportMode = 'fcl' | 'lcl' | 'air';

export interface HsTariffPreset {
  code: string;
  description: string;
  category: string;
  defaultDutyRatePercent: number;
  isHazmat?: boolean;
  isColdChain?: boolean;
}

export const HS_TARIFF_PRESETS: HsTariffPreset[] = [
  {
    code: '8471.30',
    description: 'Portable Computers & Electronics',
    category: 'Electronics',
    defaultDutyRatePercent: 0.0,
  },
  {
    code: '8517.62',
    description: 'Telecom Routers & Network Hardware',
    category: 'Electronics',
    defaultDutyRatePercent: 0.0,
  },
  {
    code: '8708.99',
    description: 'Automotive Parts & Assemblies',
    category: 'Automotive',
    defaultDutyRatePercent: 3.5,
  },
  {
    code: '6204.62',
    description: 'Cotton Apparel & Woven Garments',
    category: 'Textiles',
    defaultDutyRatePercent: 12.0,
  },
  {
    code: '3004.90',
    description: 'Pharmaceuticals & Biologics',
    category: 'Cold Chain',
    defaultDutyRatePercent: 0.0,
    isColdChain: true,
  },
  {
    code: '8507.60',
    description: 'Lithium-Ion Batteries (UN3480)',
    category: 'Dangerous Goods',
    defaultDutyRatePercent: 3.4,
    isHazmat: true,
  },
  {
    code: '9403.60',
    description: 'Furniture & Wooden Fixtures',
    category: 'Consumer Goods',
    defaultDutyRatePercent: 2.7,
  },
  {
    code: '8481.80',
    description: 'Industrial Valves & Machinery',
    category: 'Industrial',
    defaultDutyRatePercent: 2.2,
  },
];

export interface DestinationTaxPreset {
  id: string;
  label: string;
  podCodes: string[];
  vatRatePercent: number;
  isUsCustoms: boolean;
  defaultBrokerageUsd: number;
}

export const DESTINATION_TAX_PRESETS: DestinationTaxPreset[] = [
  {
    id: 'EU-NL',
    label: 'Netherlands / EU (21% BTW)',
    podCodes: ['NLRTM'],
    vatRatePercent: 21,
    isUsCustoms: false,
    defaultBrokerageUsd: 145,
  },
  {
    id: 'EU-ES',
    label: 'Spain / EU (21% IVA)',
    podCodes: ['ESBCN'],
    vatRatePercent: 21,
    isUsCustoms: false,
    defaultBrokerageUsd: 150,
  },
  {
    id: 'EU-DE',
    label: 'Germany / EU (19% MwSt)',
    podCodes: ['DEHAM'],
    vatRatePercent: 19,
    isUsCustoms: false,
    defaultBrokerageUsd: 155,
  },
  {
    id: 'US',
    label: 'United States (0% VAT · MPF/HMF)',
    podCodes: ['USLAX', 'USNYC'],
    vatRatePercent: 0,
    isUsCustoms: true,
    defaultBrokerageUsd: 175,
  },
  {
    id: 'UK',
    label: 'United Kingdom (20% VAT)',
    podCodes: ['GBFXT', 'GBSOU'],
    vatRatePercent: 20,
    isUsCustoms: false,
    defaultBrokerageUsd: 150,
  },
  {
    id: 'SG',
    label: 'Singapore (9% GST)',
    podCodes: ['SGSIN'],
    vatRatePercent: 9,
    isUsCustoms: false,
    defaultBrokerageUsd: 110,
  },
  {
    id: 'CUSTOM',
    label: 'Custom Destination Tax Profile',
    podCodes: [],
    vatRatePercent: 15,
    isUsCustoms: false,
    defaultBrokerageUsd: 140,
  },
];

export function inferDestinationTaxPresetId(podCode: string): string {
  const upper = (podCode || '').toUpperCase();
  const match = DESTINATION_TAX_PRESETS.find((p) => p.podCodes.some((c) => upper.includes(c)));
  return match ? match.id : 'EU-NL';
}

export interface CustomsDutyVatInputs {
  enabled: boolean;
  hsCode: string;
  hsDescription: string;
  commercialInvoiceUsd: number;
  dutyRatePercent: number;
  vatRatePercent: number;
  destinationTaxPresetId: string;
  customsBrokerageUsd: number;
  freightCostUsd: number;
  insuranceCostUsd: number;
  transportMode: FreightTransportMode;
}

export interface CustomsDutyVatBreakdown {
  enabled: boolean;
  hsCode: string;
  hsDescription: string;
  cifValuationBaseUsd: number;
  customsDutyUsd: number;
  mpfUsd: number;
  hmfUsd: number;
  customsBrokerageUsd: number;
  vatTaxableBaseUsd: number;
  importVatUsd: number;
  totalCustomsAndTaxUsd: number;
  effectiveTaxRateOnCargoPercent: number;
  notes: string[];
}

export function calculateCustomsAndVat(inputs: CustomsDutyVatInputs): CustomsDutyVatBreakdown {
  const cargoVal = Math.max(0, Number(inputs.commercialInvoiceUsd) || 0);
  const freightVal = Math.max(0, Number(inputs.freightCostUsd) || 0);
  const insuranceVal = Math.max(0, Number(inputs.insuranceCostUsd) || 0);
  const dutyPct = Math.max(0, Math.min(100, Number(inputs.dutyRatePercent) || 0));
  const vatPct = Math.max(0, Math.min(50, Number(inputs.vatRatePercent) || 0));
  const brokerage = Math.max(0, Number(inputs.customsBrokerageUsd) || 0);

  if (!inputs.enabled) {
    return {
      enabled: false,
      hsCode: inputs.hsCode,
      hsDescription: inputs.hsDescription,
      cifValuationBaseUsd: cargoVal + freightVal + insuranceVal,
      customsDutyUsd: 0,
      mpfUsd: 0,
      hmfUsd: 0,
      customsBrokerageUsd: 0,
      vatTaxableBaseUsd: 0,
      importVatUsd: 0,
      totalCustomsAndTaxUsd: 0,
      effectiveTaxRateOnCargoPercent: 0,
      notes: ['Customs duty and import VAT line items are disabled.'],
    };
  }

  const preset = DESTINATION_TAX_PRESETS.find((p) => p.id === inputs.destinationTaxPresetId);
  const isUs = Boolean(preset?.isUsCustoms);

  // WTO Customs Valuation: EU/global uses CIF value; US uses FOB (commercial invoice)
  const customsValuationBase = isUs ? cargoVal : cargoVal + freightVal + insuranceVal;
  const customsDutyUsd = customsValuationBase * (dutyPct / 100);

  // US Merchandise Processing Fee (0.3464%, min $32.71, max $634.62) & Harbor Maintenance Fee (0.125% ocean only)
  let mpfUsd = 0;
  let hmfUsd = 0;
  if (isUs && cargoVal > 0) {
    mpfUsd = Math.min(634.62, Math.max(32.71, cargoVal * 0.003464));
    if (inputs.transportMode !== 'air') {
      hmfUsd = cargoVal * 0.00125;
    }
  }

  const vatTaxableBaseUsd = cargoVal + freightVal + insuranceVal + customsDutyUsd + mpfUsd + hmfUsd + brokerage;
  const importVatUsd = vatTaxableBaseUsd * (vatPct / 100);
  const totalCustomsAndTaxUsd = customsDutyUsd + mpfUsd + hmfUsd + brokerage + importVatUsd;
  const effectiveTaxRateOnCargoPercent = cargoVal > 0 ? (totalCustomsAndTaxUsd / cargoVal) * 100 : 0;

  const notes: string[] = [
    isUs
      ? 'US CBP valuation applied on FOB commercial value with statutory MPF (0.3464%) and Ocean HMF (0.125%).'
      : 'CIF customs valuation applied (Commercial Invoice + International Freight + Marine Insurance).',
    vatPct > 0
      ? `Import VAT (${vatPct}%) assessed on CIF + Duty + Brokerage (typically recoverable by VAT-registered importers).`
      : 'No federal import VAT applied for selected destination.',
  ];

  return {
    enabled: true,
    hsCode: inputs.hsCode || '8471.30',
    hsDescription: inputs.hsDescription || 'General Cargo',
    cifValuationBaseUsd: customsValuationBase,
    customsDutyUsd,
    mpfUsd,
    hmfUsd,
    customsBrokerageUsd: brokerage,
    vatTaxableBaseUsd,
    importVatUsd,
    totalCustomsAndTaxUsd,
    effectiveTaxRateOnCargoPercent,
    notes,
  };
}

// ============================================================================
// LCL CONSOLIDATION CALCULATOR
// ============================================================================

export interface LclRateInputs {
  volumeCbm: number;
  grossWeightKg: number;
  oceanRatePerWmUsd: number;
  lclBafPerWmUsd: number;
  originCfsPerWmUsd: number;
  destCfsPerWmUsd: number;
  docAndBlFeeUsd: number;
  pickupAndDeliveryUsd: number;
  transitDays: number;
  fcl20DcBenchmarkTotalUsd: number;
}

export interface LclCostBreakdown {
  volumeCbm: number;
  grossWeightMt: number;
  chargeableWm: number;
  pricingBasis: 'Volume (CBM)' | 'Weight (MT)' | 'Minimum (1 W/M)';
  oceanFreightUsd: number;
  bunkerSurchargeUsd: number;
  originCfsUsd: number;
  destCfsUsd: number;
  docAndBlUsd: number;
  pickupDeliveryUsd: number;
  totalFreightUsd: number;
  costPerWmUsd: number;
  fclBreakEvenWm: number;
  recommendSwitchToFcl: boolean;
  fclSavingsIfSwitchedUsd: number;
  estimatedCo2Kg: number;
}

export function calculateLclFreight(inputs: LclRateInputs, distanceNm = 9500): LclCostBreakdown {
  const volumeCbm = Math.max(0.5, Number(inputs.volumeCbm) || 1);
  const grossWeightMt = Math.max(0.05, (Number(inputs.grossWeightKg) || 100) / 1000);
  const chargeableWm = Math.max(1, volumeCbm, grossWeightMt);

  let pricingBasis: LclCostBreakdown['pricingBasis'] = 'Volume (CBM)';
  if (chargeableWm === 1 && volumeCbm < 1 && grossWeightMt < 1) {
    pricingBasis = 'Minimum (1 W/M)';
  } else if (grossWeightMt > volumeCbm) {
    pricingBasis = 'Weight (MT)';
  }

  const oceanFreightUsd = chargeableWm * Math.max(0, inputs.oceanRatePerWmUsd);
  const bunkerSurchargeUsd = chargeableWm * Math.max(0, inputs.lclBafPerWmUsd);
  const originCfsUsd = chargeableWm * Math.max(0, inputs.originCfsPerWmUsd);
  const destCfsUsd = chargeableWm * Math.max(0, inputs.destCfsPerWmUsd);
  const docAndBlUsd = Math.max(0, inputs.docAndBlFeeUsd);
  const pickupDeliveryUsd = Math.max(0, inputs.pickupAndDeliveryUsd);

  const totalFreightUsd =
    oceanFreightUsd + bunkerSurchargeUsd + originCfsUsd + destCfsUsd + docAndBlUsd + pickupDeliveryUsd;

  const variablePerWm =
    Math.max(1, inputs.oceanRatePerWmUsd + inputs.lclBafPerWmUsd + inputs.originCfsPerWmUsd + inputs.destCfsPerWmUsd);
  const fixedLcl = docAndBlUsd + pickupDeliveryUsd;
  const fclBenchmark = Math.max(1200, inputs.fcl20DcBenchmarkTotalUsd || 3200);
  const fclBreakEvenWm = Math.max(1, Number(((fclBenchmark - fixedLcl) / variablePerWm).toFixed(1)));
  const recommendSwitchToFcl = totalFreightUsd >= fclBenchmark;
  const fclSavingsIfSwitchedUsd = recommendSwitchToFcl ? totalFreightUsd - fclBenchmark : 0;

  // GLEC ocean LCL intensity (~0.018 kg CO2e per tonne-km)
  const distanceKm = Math.max(500, distanceNm * 1.852);
  const estimatedCo2Kg = Math.round(Math.max(grossWeightMt, volumeCbm * 0.35) * distanceKm * 0.018);

  return {
    volumeCbm,
    grossWeightMt,
    chargeableWm: Number(chargeableWm.toFixed(2)),
    pricingBasis,
    oceanFreightUsd,
    bunkerSurchargeUsd,
    originCfsUsd,
    destCfsUsd,
    docAndBlUsd,
    pickupDeliveryUsd,
    totalFreightUsd,
    costPerWmUsd: totalFreightUsd / chargeableWm,
    fclBreakEvenWm,
    recommendSwitchToFcl,
    fclSavingsIfSwitchedUsd,
    estimatedCo2Kg,
  };
}

// ============================================================================
// AIR FREIGHT CALCULATOR (IATA VOLUMETRIC 1:6000 / 166.67 KG/CBM)
// ============================================================================

export type AirServiceTier = 'consolidated' | 'express' | 'priority-next-flight';

export interface AirRateInputs {
  grossWeightKg: number;
  volumeCbm: number;
  serviceTier: AirServiceTier;
  baseRatePerKgUsd: number;
  fuelSurchargePerKgUsd: number;
  securitySurchargePerKgUsd: number;
  awbAndHandlingUsd: number;
  originDestTransferUsd: number;
}

export interface AirCostBreakdown {
  grossWeightKg: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  pricingBasis: 'Volumetric (1:6000)' | 'Actual Gross Weight' | 'Minimum (45 kg)';
  weightTierLabel: string;
  tierMultiplier: number;
  effectiveRatePerKgUsd: number;
  airFreightUsd: number;
  fuelSurchargeUsd: number;
  securitySurchargeUsd: number;
  awbAndHandlingUsd: number;
  transferUsd: number;
  totalFreightUsd: number;
  transitDays: number;
  airCo2Kg: number;
  oceanEquivalentCo2Kg: number;
  co2MultiplierVsOcean: number;
}

const AIR_TIER_MULTIPLIER: Record<AirServiceTier, { priceMult: number; transitDays: number }> = {
  consolidated: { priceMult: 1.0, transitDays: 5 },
  express: { priceMult: 1.32, transitDays: 3 },
  'priority-next-flight': { priceMult: 1.75, transitDays: 2 },
};

export function calculateAirFreight(inputs: AirRateInputs, distanceNm = 9500): AirCostBreakdown {
  const grossWeightKg = Math.max(1, Number(inputs.grossWeightKg) || 100);
  const volumeCbm = Math.max(0.1, Number(inputs.volumeCbm) || 1);
  // IATA volumetric standard: 1 CBM = 166.67 kg (L*W*H cm / 6000)
  const volumetricWeightKg = Number((volumeCbm * 166.67).toFixed(1));
  const rawChargeable = Math.max(grossWeightKg, volumetricWeightKg);
  const chargeableWeightKg = Number(Math.max(45, rawChargeable).toFixed(1));

  let pricingBasis: AirCostBreakdown['pricingBasis'] = 'Actual Gross Weight';
  if (rawChargeable < 45) {
    pricingBasis = 'Minimum (45 kg)';
  } else if (volumetricWeightKg > grossWeightKg) {
    pricingBasis = 'Volumetric (1:6000)';
  }

  // IATA weight-break discount schedule
  let weightTierLabel = '+45 kg';
  let weightBreakFactor = 1.08;
  if (chargeableWeightKg >= 1000) {
    weightTierLabel = '+1,000 kg';
    weightBreakFactor = 0.82;
  } else if (chargeableWeightKg >= 500) {
    weightTierLabel = '+500 kg';
    weightBreakFactor = 0.88;
  } else if (chargeableWeightKg >= 300) {
    weightTierLabel = '+300 kg';
    weightBreakFactor = 0.94;
  } else if (chargeableWeightKg >= 100) {
    weightTierLabel = '+100 kg';
    weightBreakFactor = 1.0;
  }

  const tierCfg = AIR_TIER_MULTIPLIER[inputs.serviceTier] || AIR_TIER_MULTIPLIER.consolidated;
  const effectiveRatePerKgUsd = Number(
    (Math.max(0.5, inputs.baseRatePerKgUsd) * weightBreakFactor * tierCfg.priceMult).toFixed(2)
  );

  const airFreightUsd = chargeableWeightKg * effectiveRatePerKgUsd;
  const fuelSurchargeUsd = chargeableWeightKg * Math.max(0, inputs.fuelSurchargePerKgUsd);
  const securitySurchargeUsd = chargeableWeightKg * Math.max(0, inputs.securitySurchargePerKgUsd);
  const awbAndHandlingUsd = Math.max(0, inputs.awbAndHandlingUsd);
  const transferUsd = Math.max(0, inputs.originDestTransferUsd);

  const totalFreightUsd =
    airFreightUsd + fuelSurchargeUsd + securitySurchargeUsd + awbAndHandlingUsd + transferUsd;

  // Air great-circle distance is roughly ~62% of ocean sailing distance; GLEC widebody freighter ~0.602 kg CO2e / tonne-km
  const airDistanceKm = Math.max(800, distanceNm * 1.852 * 0.62);
  const oceanDistanceKm = Math.max(800, distanceNm * 1.852);
  const tonnes = Math.max(0.05, grossWeightKg / 1000);
  const airCo2Kg = Math.round(tonnes * airDistanceKm * 0.602);
  const oceanEquivalentCo2Kg = Math.max(1, Math.round(tonnes * oceanDistanceKm * 0.016));
  const co2MultiplierVsOcean = Number((airCo2Kg / oceanEquivalentCo2Kg).toFixed(1));

  return {
    grossWeightKg,
    volumetricWeightKg,
    chargeableWeightKg,
    pricingBasis,
    weightTierLabel,
    tierMultiplier: tierCfg.priceMult,
    effectiveRatePerKgUsd,
    airFreightUsd,
    fuelSurchargeUsd,
    securitySurchargeUsd,
    awbAndHandlingUsd,
    transferUsd,
    totalFreightUsd,
    transitDays: tierCfg.transitDays,
    airCo2Kg,
    oceanEquivalentCo2Kg,
    co2MultiplierVsOcean,
  };
}
