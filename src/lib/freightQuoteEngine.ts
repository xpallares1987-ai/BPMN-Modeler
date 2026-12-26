/**
 * @fileoverview Zero-cost client-side Freight Quote Builder, Editable Carrier Rate Card Engine,
 * Incoterms® 2020 Cost & Risk Responsibility Matrix, and Demurrage & Detention (D&D) Risk Calculator.
 */

import type { SqliteEquipmentType } from './sqlitePersistence';

export type Incoterm2020Code =
  | 'EXW'
  | 'FCA'
  | 'FAS'
  | 'FOB'
  | 'CFR'
  | 'CIF'
  | 'CPT'
  | 'CIP'
  | 'DAP'
  | 'DPU'
  | 'DDP';

export interface CarrierRateCard {
  id: string;
  carrier: string;
  alliance: string;
  tradeLane: string;
  polCode: string;
  podCode: string;
  base20dcUsd: number;
  base40dcUsd: number;
  base40hcUsd: number;
  lclPerCbmUsd: number;
  bafUsd: number;
  originThcUsd: number;
  destThcUsd: number;
  docsAndSecurityUsd: number;
  transitDays: number;
  reliabilityPct: number;
  freeTimeDemurrageDays: number;
  freeTimeDetentionDays: number;
  co2KgPerTeu: number;
  serviceLoop: string;
}

export interface FreightQuoteRequest {
  quoteRef: string;
  customerName: string;
  tradeLane: string;
  equipmentType: SqliteEquipmentType;
  containerCount: number;
  lclCbm: number;
  incoterm: Incoterm2020Code;
  cargoValueUsd: number;
  markupMode: 'percent' | 'flat_usd';
  markupValue: number;
  disruptionSurchargeUsd: number;
  routeDelayBufferDays: number;
  includeMarineInsurance: boolean;
  validityDays: number;
  notes: string;
}

export interface EvaluatedCarrierOption {
  rateCardId: string;
  carrier: string;
  alliance: string;
  serviceLoop: string;
  tradeLane: string;
  equipmentType: SqliteEquipmentType;
  unitCount: number;
  oceanBaseUsd: number;
  bafAndSurchargesUsd: number;
  originChargesUsd: number;
  destChargesUsd: number;
  insuranceUsd: number;
  customsAndDutyEstimateUsd: number;
  buyTotalUsd: number;
  marginUsd: number;
  marginPct: number;
  sellTotalUsd: number;
  sellPerUnitUsd: number;
  transitDays: number;
  reliabilityPct: number;
  freeTimeDemurrageDays: number;
  freeTimeDetentionDays: number;
  co2KgTotal: number;
  badges: string[];
}

export const RATE_CARDS_STORAGE_KEY = 'seaflow-carrier-rate-cards-v1';

export const TRADE_LANE_OPTIONS = [
  'CNSHA → NLRTM',
  'CNSHA → ESBCN',
  'CNSZX → USNYC',
  'CNSHA → USLAX',
  'SGSIN → DEHAM',
  'INNSA → NLRTM',
] as const;

export const DEFAULT_CARRIER_RATE_CARDS: CarrierRateCard[] = [
  // CNSHA -> NLRTM
  {
    id: 'rc-maersk-sha-rtm',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    base20dcUsd: 2180,
    base40dcUsd: 3580,
    base40hcUsd: 3740,
    lclPerCbmUsd: 112,
    bafUsd: 340,
    originThcUsd: 245,
    destThcUsd: 310,
    docsAndSecurityUsd: 135,
    transitDays: 33,
    reliabilityPct: 86,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 890,
    serviceLoop: 'AE7 Direct Shuttle',
  },
  {
    id: 'rc-msc-sha-rtm',
    carrier: 'MSC',
    alliance: 'Independent Network',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    base20dcUsd: 2040,
    base40dcUsd: 3390,
    base40hcUsd: 3520,
    lclPerCbmUsd: 104,
    bafUsd: 360,
    originThcUsd: 240,
    destThcUsd: 325,
    docsAndSecurityUsd: 140,
    transitDays: 36,
    reliabilityPct: 79,
    freeTimeDemurrageDays: 6,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 940,
    serviceLoop: 'Lion Loop',
  },
  {
    id: 'rc-cmacgm-sha-rtm',
    carrier: 'CMA CGM',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    base20dcUsd: 2110,
    base40dcUsd: 3490,
    base40hcUsd: 3640,
    lclPerCbmUsd: 108,
    bafUsd: 315,
    originThcUsd: 235,
    destThcUsd: 315,
    docsAndSecurityUsd: 130,
    transitDays: 34,
    reliabilityPct: 83,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 6,
    co2KgPerTeu: 820,
    serviceLoop: 'FAL1 LNG Eco',
  },
  {
    id: 'rc-hapag-sha-rtm',
    carrier: 'Hapag-Lloyd',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    base20dcUsd: 2230,
    base40dcUsd: 3640,
    base40hcUsd: 3810,
    lclPerCbmUsd: 116,
    bafUsd: 325,
    originThcUsd: 250,
    destThcUsd: 305,
    docsAndSecurityUsd: 130,
    transitDays: 32,
    reliabilityPct: 88,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 860,
    serviceLoop: 'FE2 Express',
  },
  {
    id: 'rc-cosco-sha-rtm',
    carrier: 'COSCO',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    base20dcUsd: 1960,
    base40dcUsd: 3260,
    base40hcUsd: 3390,
    lclPerCbmUsd: 98,
    bafUsd: 350,
    originThcUsd: 230,
    destThcUsd: 320,
    docsAndSecurityUsd: 125,
    transitDays: 38,
    reliabilityPct: 76,
    freeTimeDemurrageDays: 7,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 970,
    serviceLoop: 'AEU1 Standard',
  },

  // CNSHA -> ESBCN
  {
    id: 'rc-maersk-sha-bcn',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSHA → ESBCN',
    polCode: 'CNSHA',
    podCode: 'ESBCN',
    base20dcUsd: 2240,
    base40dcUsd: 3650,
    base40hcUsd: 3820,
    lclPerCbmUsd: 118,
    bafUsd: 345,
    originThcUsd: 245,
    destThcUsd: 295,
    docsAndSecurityUsd: 135,
    transitDays: 31,
    reliabilityPct: 85,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 870,
    serviceLoop: 'AE11 WestMed',
  },
  {
    id: 'rc-msc-sha-bcn',
    carrier: 'MSC',
    alliance: 'Independent Network',
    tradeLane: 'CNSHA → ESBCN',
    polCode: 'CNSHA',
    podCode: 'ESBCN',
    base20dcUsd: 2090,
    base40dcUsd: 3440,
    base40hcUsd: 3590,
    lclPerCbmUsd: 109,
    bafUsd: 360,
    originThcUsd: 240,
    destThcUsd: 310,
    docsAndSecurityUsd: 140,
    transitDays: 33,
    reliabilityPct: 81,
    freeTimeDemurrageDays: 7,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 920,
    serviceLoop: 'Dragon Express',
  },
  {
    id: 'rc-cmacgm-sha-bcn',
    carrier: 'CMA CGM',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → ESBCN',
    polCode: 'CNSHA',
    podCode: 'ESBCN',
    base20dcUsd: 2150,
    base40dcUsd: 3520,
    base40hcUsd: 3680,
    lclPerCbmUsd: 114,
    bafUsd: 320,
    originThcUsd: 235,
    destThcUsd: 290,
    docsAndSecurityUsd: 130,
    transitDays: 30,
    reliabilityPct: 84,
    freeTimeDemurrageDays: 6,
    freeTimeDetentionDays: 6,
    co2KgPerTeu: 805,
    serviceLoop: 'MEX1 LNG Med',
  },
  {
    id: 'rc-cosco-sha-bcn',
    carrier: 'COSCO',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → ESBCN',
    polCode: 'CNSHA',
    podCode: 'ESBCN',
    base20dcUsd: 2010,
    base40dcUsd: 3310,
    base40hcUsd: 3450,
    lclPerCbmUsd: 102,
    bafUsd: 340,
    originThcUsd: 230,
    destThcUsd: 300,
    docsAndSecurityUsd: 125,
    transitDays: 34,
    reliabilityPct: 78,
    freeTimeDemurrageDays: 7,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 945,
    serviceLoop: 'AEM1 Med',
  },

  // CNSZX -> USNYC
  {
    id: 'rc-maersk-szx-nyc',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSZX → USNYC',
    polCode: 'CNSZX',
    podCode: 'USNYC',
    base20dcUsd: 2890,
    base40dcUsd: 4480,
    base40hcUsd: 4690,
    lclPerCbmUsd: 136,
    bafUsd: 420,
    originThcUsd: 255,
    destThcUsd: 485,
    docsAndSecurityUsd: 165,
    transitDays: 34,
    reliabilityPct: 84,
    freeTimeDemurrageDays: 4,
    freeTimeDetentionDays: 5,
    co2KgPerTeu: 1120,
    serviceLoop: 'TP11 East Coast',
  },
  {
    id: 'rc-cmacgm-szx-nyc',
    carrier: 'CMA CGM',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSZX → USNYC',
    polCode: 'CNSZX',
    podCode: 'USNYC',
    base20dcUsd: 2790,
    base40dcUsd: 4320,
    base40hcUsd: 4510,
    lclPerCbmUsd: 129,
    bafUsd: 405,
    originThcUsd: 250,
    destThcUsd: 475,
    docsAndSecurityUsd: 160,
    transitDays: 33,
    reliabilityPct: 82,
    freeTimeDemurrageDays: 4,
    freeTimeDetentionDays: 5,
    co2KgPerTeu: 1040,
    serviceLoop: 'PEX3 Panama',
  },
  {
    id: 'rc-hapag-szx-nyc',
    carrier: 'Hapag-Lloyd',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSZX → USNYC',
    polCode: 'CNSZX',
    podCode: 'USNYC',
    base20dcUsd: 2940,
    base40dcUsd: 4560,
    base40hcUsd: 4780,
    lclPerCbmUsd: 140,
    bafUsd: 410,
    originThcUsd: 255,
    destThcUsd: 480,
    docsAndSecurityUsd: 165,
    transitDays: 32,
    reliabilityPct: 87,
    freeTimeDemurrageDays: 4,
    freeTimeDetentionDays: 6,
    co2KgPerTeu: 1080,
    serviceLoop: 'EC1 Express',
  },
  {
    id: 'rc-msc-szx-nyc',
    carrier: 'MSC',
    alliance: 'Independent Network',
    tradeLane: 'CNSZX → USNYC',
    polCode: 'CNSZX',
    podCode: 'USNYC',
    base20dcUsd: 2720,
    base40dcUsd: 4240,
    base40hcUsd: 4410,
    lclPerCbmUsd: 125,
    bafUsd: 435,
    originThcUsd: 245,
    destThcUsd: 495,
    docsAndSecurityUsd: 160,
    transitDays: 36,
    reliabilityPct: 79,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 5,
    co2KgPerTeu: 1170,
    serviceLoop: 'America Loop',
  },

  // CNSHA -> USLAX
  {
    id: 'rc-maersk-sha-lax',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'CNSHA → USLAX',
    polCode: 'CNSHA',
    podCode: 'USLAX',
    base20dcUsd: 2150,
    base40dcUsd: 3320,
    base40hcUsd: 3490,
    lclPerCbmUsd: 105,
    bafUsd: 290,
    originThcUsd: 245,
    destThcUsd: 460,
    docsAndSecurityUsd: 155,
    transitDays: 16,
    reliabilityPct: 86,
    freeTimeDemurrageDays: 4,
    freeTimeDetentionDays: 4,
    co2KgPerTeu: 760,
    serviceLoop: 'TP6 Transpacific',
  },
  {
    id: 'rc-cmacgm-sha-lax',
    carrier: 'CMA CGM',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → USLAX',
    polCode: 'CNSHA',
    podCode: 'USLAX',
    base20dcUsd: 2090,
    base40dcUsd: 3250,
    base40hcUsd: 3420,
    lclPerCbmUsd: 102,
    bafUsd: 280,
    originThcUsd: 235,
    destThcUsd: 455,
    docsAndSecurityUsd: 150,
    transitDays: 14,
    reliabilityPct: 88,
    freeTimeDemurrageDays: 4,
    freeTimeDetentionDays: 4,
    co2KgPerTeu: 710,
    serviceLoop: 'EXX Priority',
  },
  {
    id: 'rc-cosco-sha-lax',
    carrier: 'COSCO',
    alliance: 'Ocean Alliance',
    tradeLane: 'CNSHA → USLAX',
    polCode: 'CNSHA',
    podCode: 'USLAX',
    base20dcUsd: 1940,
    base40dcUsd: 3060,
    base40hcUsd: 3210,
    lclPerCbmUsd: 96,
    bafUsd: 295,
    originThcUsd: 230,
    destThcUsd: 465,
    docsAndSecurityUsd: 145,
    transitDays: 18,
    reliabilityPct: 80,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 5,
    co2KgPerTeu: 805,
    serviceLoop: 'AAS2 Pacific',
  },

  // SGSIN -> DEHAM
  {
    id: 'rc-hapag-sin-ham',
    carrier: 'Hapag-Lloyd',
    alliance: 'Gemini Cooperation',
    tradeLane: 'SGSIN → DEHAM',
    polCode: 'SGSIN',
    podCode: 'DEHAM',
    base20dcUsd: 1890,
    base40dcUsd: 3140,
    base40hcUsd: 3290,
    lclPerCbmUsd: 98,
    bafUsd: 295,
    originThcUsd: 210,
    destThcUsd: 315,
    docsAndSecurityUsd: 125,
    transitDays: 27,
    reliabilityPct: 89,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 740,
    serviceLoop: 'FE3 Direct',
  },
  {
    id: 'rc-maersk-sin-ham',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'SGSIN → DEHAM',
    polCode: 'SGSIN',
    podCode: 'DEHAM',
    base20dcUsd: 1920,
    base40dcUsd: 3180,
    base40hcUsd: 3340,
    lclPerCbmUsd: 100,
    bafUsd: 300,
    originThcUsd: 215,
    destThcUsd: 320,
    docsAndSecurityUsd: 130,
    transitDays: 28,
    reliabilityPct: 87,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 755,
    serviceLoop: 'AE5 North Europe',
  },
  {
    id: 'rc-msc-sin-ham',
    carrier: 'MSC',
    alliance: 'Independent Network',
    tradeLane: 'SGSIN → DEHAM',
    polCode: 'SGSIN',
    podCode: 'DEHAM',
    base20dcUsd: 1790,
    base40dcUsd: 2990,
    base40hcUsd: 3120,
    lclPerCbmUsd: 93,
    bafUsd: 315,
    originThcUsd: 205,
    destThcUsd: 330,
    docsAndSecurityUsd: 130,
    transitDays: 31,
    reliabilityPct: 80,
    freeTimeDemurrageDays: 6,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 805,
    serviceLoop: 'Swan Loop',
  },

  // INNSA -> NLRTM
  {
    id: 'rc-maersk-nsa-rtm',
    carrier: 'Maersk',
    alliance: 'Gemini Cooperation',
    tradeLane: 'INNSA → NLRTM',
    polCode: 'INNSA',
    podCode: 'NLRTM',
    base20dcUsd: 1580,
    base40dcUsd: 2620,
    base40hcUsd: 2760,
    lclPerCbmUsd: 88,
    bafUsd: 260,
    originThcUsd: 195,
    destThcUsd: 310,
    docsAndSecurityUsd: 120,
    transitDays: 24,
    reliabilityPct: 85,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 640,
    serviceLoop: 'MECL Euro',
  },
  {
    id: 'rc-cmacgm-nsa-rtm',
    carrier: 'CMA CGM',
    alliance: 'Ocean Alliance',
    tradeLane: 'INNSA → NLRTM',
    polCode: 'INNSA',
    podCode: 'NLRTM',
    base20dcUsd: 1520,
    base40dcUsd: 2540,
    base40hcUsd: 2680,
    lclPerCbmUsd: 84,
    bafUsd: 250,
    originThcUsd: 190,
    destThcUsd: 305,
    docsAndSecurityUsd: 118,
    transitDays: 23,
    reliabilityPct: 83,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 6,
    co2KgPerTeu: 615,
    serviceLoop: 'EPIC LNG',
  },
  {
    id: 'rc-hapag-nsa-rtm',
    carrier: 'Hapag-Lloyd',
    alliance: 'Gemini Cooperation',
    tradeLane: 'INNSA → NLRTM',
    polCode: 'INNSA',
    podCode: 'NLRTM',
    base20dcUsd: 1610,
    base40dcUsd: 2690,
    base40hcUsd: 2820,
    lclPerCbmUsd: 90,
    bafUsd: 255,
    originThcUsd: 198,
    destThcUsd: 305,
    docsAndSecurityUsd: 120,
    transitDays: 22,
    reliabilityPct: 88,
    freeTimeDemurrageDays: 5,
    freeTimeDetentionDays: 7,
    co2KgPerTeu: 630,
    serviceLoop: 'IOS Express',
  },
];

export function loadCarrierRateCards(): CarrierRateCard[] {
  if (typeof window === 'undefined') return DEFAULT_CARRIER_RATE_CARDS;
  try {
    const raw = window.localStorage.getItem(RATE_CARDS_STORAGE_KEY);
    if (!raw) return DEFAULT_CARRIER_RATE_CARDS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as CarrierRateCard[];
    }
    return DEFAULT_CARRIER_RATE_CARDS;
  } catch {
    return DEFAULT_CARRIER_RATE_CARDS;
  }
}

export function saveCarrierRateCards(cards: CarrierRateCard[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RATE_CARDS_STORAGE_KEY, JSON.stringify(cards));
  } catch (err) {
    console.warn('[freightQuoteEngine] Failed to persist carrier rate cards:', err);
  }
}

export function resetCarrierRateCards(): CarrierRateCard[] {
  saveCarrierRateCards(DEFAULT_CARRIER_RATE_CARDS);
  return DEFAULT_CARRIER_RATE_CARDS;
}

// ---------------------------------------------------------------------------
// Incoterms® 2020 Cost & Risk Responsibility Matrix
// ---------------------------------------------------------------------------

export type ResponsibilityParty = 'Seller' | 'Buyer' | 'Shared';

export type IncotermMilestoneKey =
  | 'exportPacking'
  | 'originInland'
  | 'exportCustoms'
  | 'originThc'
  | 'mainCarriage'
  | 'marineInsurance'
  | 'destThc'
  | 'importCustoms'
  | 'dutiesAndVat'
  | 'finalDelivery';

export interface Incoterm2020Rule {
  code: Incoterm2020Code;
  name: string;
  group: 'E' | 'F' | 'C' | 'D';
  transportMode: 'Any Mode' | 'Sea & Inland Waterway';
  riskTransferPoint: string;
  costTransferPoint: string;
  /** 0-based index (0..9) of the last stage where Seller bears transit risk before transfer to Buyer */
  riskTransferStageIndex: number;
  /** 0-based index (0..9) of the main freight/cost transfer boundary */
  costTransferStageIndex: number;
  /** True for C-group rules (CFR, CIF, CPT, CIP) where risk transfers at origin/POL while Seller pays main carriage to destination */
  hasSplitRiskAndCost: boolean;
  insuranceClause: 'None' | 'ICC(C) Minimum' | 'ICC(A) All-Risk 110%' | 'Optional (Seller Risk)';
  insuranceRequired: string;
  containerRecommendedAlternative?: Incoterm2020Code;
  summary: string;
  /** Which cost components are included in Seller's freight quotation */
  sellerPaysOrigin: boolean;
  sellerPaysMainCarriage: boolean;
  sellerPaysInsurance: boolean;
  sellerPaysDestThc: boolean;
  sellerPaysImportDuty: boolean;
  milestones: Record<IncotermMilestoneKey, ResponsibilityParty>;
}

export const INCOTERM_MILESTONE_LABELS: Array<{
  key: IncotermMilestoneKey;
  label: string;
  shortLabel: string;
  locationTag: string;
}> = [
  { key: 'exportPacking', label: 'Export Packing', shortLabel: 'Packing', locationTag: 'Factory' },
  { key: 'originInland', label: 'Origin Inland', shortLabel: 'Origin Dray', locationTag: 'Origin' },
  { key: 'exportCustoms', label: 'Export Customs', shortLabel: 'Exp. Customs', locationTag: 'Origin' },
  { key: 'originThc', label: 'Origin THC', shortLabel: 'POL THC', locationTag: 'POL' },
  { key: 'mainCarriage', label: 'Main Carriage', shortLabel: 'Ocean Leg', locationTag: 'Sea' },
  { key: 'marineInsurance', label: 'Marine Insurance', shortLabel: 'Insurance', locationTag: 'Transit' },
  { key: 'destThc', label: 'Dest. THC', shortLabel: 'POD THC', locationTag: 'POD' },
  { key: 'importCustoms', label: 'Import Customs', shortLabel: 'Imp. Customs', locationTag: 'Dest.' },
  { key: 'dutiesAndVat', label: 'Duties & VAT', shortLabel: 'Duty & VAT', locationTag: 'Dest.' },
  { key: 'finalDelivery', label: 'Final Delivery', shortLabel: 'Final Mile', locationTag: 'Buyer Site' },
];

export const INCOTERMS_2020_MATRIX: Incoterm2020Rule[] = [
  {
    code: 'EXW',
    name: 'Ex Works',
    group: 'E',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Seller premises / factory floor',
    costTransferPoint: 'Seller premises (after export packing)',
    riskTransferStageIndex: 0,
    costTransferStageIndex: 0,
    hasSplitRiskAndCost: false,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer advised)',
    summary: 'Minimum seller obligation. Buyer arranges export clearance, drayage, ocean freight, and import.',
    sellerPaysOrigin: false,
    sellerPaysMainCarriage: false,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Buyer',
      exportCustoms: 'Buyer',
      originThc: 'Buyer',
      mainCarriage: 'Buyer',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'FCA',
    name: 'Free Carrier',
    group: 'F',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Named place or first carrier handoff',
    costTransferPoint: 'First carrier / CFS handoff at origin',
    riskTransferStageIndex: 2,
    costTransferStageIndex: 2,
    hasSplitRiskAndCost: false,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer advised)',
    summary: 'Preferred for containerized freight over FOB. Seller clears export and delivers to carrier/CFS.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: false,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Buyer',
      mainCarriage: 'Buyer',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'FAS',
    name: 'Free Alongside Ship',
    group: 'F',
    transportMode: 'Sea & Inland Waterway',
    riskTransferPoint: 'Alongside vessel at port of loading',
    costTransferPoint: 'Quayside alongside vessel at POL',
    riskTransferStageIndex: 2,
    costTransferStageIndex: 3,
    hasSplitRiskAndCost: false,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer advised)',
    containerRecommendedAlternative: 'FCA',
    summary: 'Used for breakbulk/bulk cargo placed alongside vessel quay; buyer loads and charters main leg.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: false,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Shared',
      mainCarriage: 'Buyer',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'FOB',
    name: 'Free On Board',
    group: 'F',
    transportMode: 'Sea & Inland Waterway',
    riskTransferPoint: 'Goods placed on board vessel at POL',
    costTransferPoint: 'Loaded on board vessel at POL',
    riskTransferStageIndex: 3,
    costTransferStageIndex: 3,
    hasSplitRiskAndCost: false,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer advised)',
    containerRecommendedAlternative: 'FCA',
    summary: 'Seller covers origin inland, export customs, and loading onto vessel; buyer controls ocean freight.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: false,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Buyer',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'CFR',
    name: 'Cost and Freight',
    group: 'C',
    transportMode: 'Sea & Inland Waterway',
    riskTransferPoint: 'On board vessel at POL',
    costTransferPoint: 'Named Port of Destination (POD)',
    riskTransferStageIndex: 3,
    costTransferStageIndex: 4,
    hasSplitRiskAndCost: true,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer bears sea transit risk)',
    containerRecommendedAlternative: 'CPT',
    summary: 'Seller pays main ocean freight to POD, while transit risk transfers once loaded at POL.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'CIF',
    name: 'Cost, Insurance and Freight',
    group: 'C',
    transportMode: 'Sea & Inland Waterway',
    riskTransferPoint: 'On board vessel at POL',
    costTransferPoint: 'Named Port of Destination (POD) + ICC(C)',
    riskTransferStageIndex: 3,
    costTransferStageIndex: 5,
    hasSplitRiskAndCost: true,
    insuranceClause: 'ICC(C) Minimum',
    insuranceRequired: 'Seller: ICC Clause C minimum',
    containerRecommendedAlternative: 'CIP',
    summary: 'Most common FCL quote basis. Seller pays origin, ocean freight, and minimum marine insurance to POD.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: true,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Seller',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'CPT',
    name: 'Carriage Paid To',
    group: 'C',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Handoff to first carrier at origin',
    costTransferPoint: 'Named place of destination',
    riskTransferStageIndex: 2,
    costTransferStageIndex: 4,
    hasSplitRiskAndCost: true,
    insuranceClause: 'None',
    insuranceRequired: 'None (Buyer advised)',
    summary: 'Multimodal equivalent of CFR. Seller pays carriage to named destination; risk transfers at origin.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: false,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Buyer',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'CIP',
    name: 'Carriage and Insurance Paid To',
    group: 'C',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Handoff to first carrier at origin',
    costTransferPoint: 'Named destination + ICC(A) All-Risk',
    riskTransferStageIndex: 2,
    costTransferStageIndex: 5,
    hasSplitRiskAndCost: true,
    insuranceClause: 'ICC(A) All-Risk 110%',
    insuranceRequired: 'Seller: ICC Clause A (All-Risk 110%)',
    summary: 'Multimodal CIF with upgraded Incoterms 2020 all-risk ICC(A) insurance mandatory for seller.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: true,
    sellerPaysDestThc: false,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Seller',
      destThc: 'Buyer',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Buyer',
    },
  },
  {
    code: 'DAP',
    name: 'Delivered at Place',
    group: 'D',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Ready for unloading at buyer destination',
    costTransferPoint: 'Buyer destination (excl. import customs & unloading)',
    riskTransferStageIndex: 9,
    costTransferStageIndex: 9,
    hasSplitRiskAndCost: false,
    insuranceClause: 'Optional (Seller Risk)',
    insuranceRequired: 'Optional (Seller bears transit risk)',
    summary: 'Door-to-door minus import customs & duties. Seller covers ocean, destination THC, and on-carriage.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: true,
    sellerPaysDestThc: true,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Seller',
      destThc: 'Seller',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Shared',
    },
  },
  {
    code: 'DPU',
    name: 'Delivered at Place Unloaded',
    group: 'D',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Unloaded at named destination terminal/site',
    costTransferPoint: 'Unloaded at destination (excl. import customs/duty)',
    riskTransferStageIndex: 9,
    costTransferStageIndex: 9,
    hasSplitRiskAndCost: false,
    insuranceClause: 'Optional (Seller Risk)',
    insuranceRequired: 'Optional (Seller bears transit risk)',
    summary: 'Only Incoterm requiring Seller to unload cargo at destination; buyer still handles import customs.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: true,
    sellerPaysDestThc: true,
    sellerPaysImportDuty: false,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Seller',
      destThc: 'Seller',
      importCustoms: 'Buyer',
      dutiesAndVat: 'Buyer',
      finalDelivery: 'Seller',
    },
  },
  {
    code: 'DDP',
    name: 'Delivered Duty Paid',
    group: 'D',
    transportMode: 'Any Mode',
    riskTransferPoint: 'Delivered cleared at buyer premises (ready to unload)',
    costTransferPoint: 'Delivered duty-paid at buyer premises',
    riskTransferStageIndex: 9,
    costTransferStageIndex: 9,
    hasSplitRiskAndCost: false,
    insuranceClause: 'Optional (Seller Risk)',
    insuranceRequired: 'Optional (Seller bears full risk)',
    summary: 'Maximum seller obligation: full landed cost including import customs brokerage, duties, and VAT.',
    sellerPaysOrigin: true,
    sellerPaysMainCarriage: true,
    sellerPaysInsurance: true,
    sellerPaysDestThc: true,
    sellerPaysImportDuty: true,
    milestones: {
      exportPacking: 'Seller',
      originInland: 'Seller',
      exportCustoms: 'Seller',
      originThc: 'Seller',
      mainCarriage: 'Seller',
      marineInsurance: 'Seller',
      destThc: 'Seller',
      importCustoms: 'Seller',
      dutiesAndVat: 'Seller',
      finalDelivery: 'Shared',
    },
  },
];

export function getIncotermRule(code: Incoterm2020Code): Incoterm2020Rule {
  return INCOTERMS_2020_MATRIX.find((r) => r.code === code) ?? INCOTERMS_2020_MATRIX[5];
}

// ---------------------------------------------------------------------------
// Interactive Incoterms® 2020 Cost Breakdown & Risk-Transfer Calculator
// ---------------------------------------------------------------------------

export interface IncotermLocalCostAssumptions {
  exportPackingUsd: number;
  originInlandDrayageUsd: number;
  exportCustomsUsd: number;
  importCustomsBrokerageUsd: number;
  importDutyRatePct: number;
  importVatRatePct: number;
  finalDeliveryDrayageUsd: number;
  destUnloadingUsd: number;
}

export interface IncotermStageCostItem {
  index: number;
  key: IncotermMilestoneKey;
  label: string;
  shortLabel: string;
  locationTag: string;
  costParty: ResponsibilityParty;
  riskBearer: 'Seller' | 'Buyer';
  isSplitGapStage: boolean;
  isRiskTransferPoint: boolean;
  isCostTransferPoint: boolean;
  totalUsd: number;
  sellerUsd: number;
  buyerUsd: number;
  note: string;
}

export interface IncotermCostBreakdownResult {
  rule: Incoterm2020Rule;
  stages: IncotermStageCostItem[];
  cargoValueUsd: number;
  customsValuationBasisUsd: number;
  importDutyUsd: number;
  importVatUsd: number;
  totalLogisticsAndTaxUsd: number;
  sellerLogisticsUsd: number;
  buyerLogisticsUsd: number;
  sellerSharePct: number;
  buyerSharePct: number;
  /** Seller's total invoice value (Commercial Cargo Value + Seller Logistics/Insurance/Duties) */
  sellerCommercialInvoiceUsd: number;
  /** Total Door-to-Door Landed Cost (Cargo Value + All Logistics + Duties & VAT) */
  totalLandedCostUsd: number;
  containerAdvisory: string | null;
}

export function getDefaultIncotermCostAssumptions(
  equipmentType: SqliteEquipmentType,
  unitCount: number
): IncotermLocalCostAssumptions {
  const isLcl = equipmentType === 'LCL';
  const units = Math.max(1, unitCount);
  return {
    exportPackingUsd: isLcl ? Math.round(110 + units * 16) : Math.round(280 * units),
    originInlandDrayageUsd: isLcl ? Math.round(185 + units * 12) : Math.round(420 * units),
    exportCustomsUsd: 165,
    importCustomsBrokerageUsd: 245,
    importDutyRatePct: 4.5,
    importVatRatePct: 19.0,
    finalDeliveryDrayageUsd: isLcl ? Math.round(215 + units * 14) : Math.round(560 * units),
    destUnloadingUsd: isLcl ? 95 : Math.round(180 * units),
  };
}

export function calculateIncotermCostBreakdown(params: {
  incoterm: Incoterm2020Code;
  cargoValueUsd: number;
  equipmentType: SqliteEquipmentType;
  unitCount: number;
  oceanAndSurchargesUsd: number;
  originThcUsd: number;
  destThcUsd: number;
  assumptions: IncotermLocalCostAssumptions;
}): IncotermCostBreakdownResult {
  const {
    incoterm,
    cargoValueUsd,
    equipmentType,
    oceanAndSurchargesUsd,
    originThcUsd,
    destThcUsd,
    assumptions,
  } = params;

  const rule = getIncotermRule(incoterm);
  const safeCargoValue = Math.max(0, cargoValueUsd);

  // Insurance rate reflects ICC Clause A (110% All-Risk) for CIP vs ICC Clause C / standard marine cover
  const insuranceRate = incoterm === 'CIP' ? 0.0055 : 0.0035;
  const marineInsuranceUsd = Math.max(
    85,
    Math.round((safeCargoValue + oceanAndSurchargesUsd) * 1.1 * insuranceRate)
  );

  // Standard WTO/WCO CIF customs valuation basis
  const customsValuationBasisUsd = Math.round(
    safeCargoValue + oceanAndSurchargesUsd + marineInsuranceUsd
  );
  const importDutyUsd = Math.round(
    customsValuationBasisUsd * (Math.max(0, assumptions.importDutyRatePct) / 100)
  );
  const importVatUsd = Math.round(
    (customsValuationBasisUsd + importDutyUsd) * (Math.max(0, assumptions.importVatRatePct) / 100)
  );
  const dutiesAndVatTotalUsd = importDutyUsd + importVatUsd;

  const finalDeliveryTotalUsd =
    Math.max(0, assumptions.finalDeliveryDrayageUsd) + Math.max(0, assumptions.destUnloadingUsd);

  const stageAmounts: Record<IncotermMilestoneKey, number> = {
    exportPacking: Math.max(0, Math.round(assumptions.exportPackingUsd)),
    originInland: Math.max(0, Math.round(assumptions.originInlandDrayageUsd)),
    exportCustoms: Math.max(0, Math.round(assumptions.exportCustomsUsd)),
    originThc: Math.max(0, Math.round(originThcUsd)),
    mainCarriage: Math.max(0, Math.round(oceanAndSurchargesUsd)),
    marineInsurance: marineInsuranceUsd,
    destThc: Math.max(0, Math.round(destThcUsd)),
    importCustoms: Math.max(0, Math.round(assumptions.importCustomsBrokerageUsd)),
    dutiesAndVat: dutiesAndVatTotalUsd,
    finalDelivery: Math.round(finalDeliveryTotalUsd),
  };

  const stages: IncotermStageCostItem[] = INCOTERM_MILESTONE_LABELS.map((meta, index) => {
    const costParty = rule.milestones[meta.key];
    const totalUsd = stageAmounts[meta.key];

    // Determine exact Seller vs Buyer USD split per leg
    let sellerUsd = 0;
    let buyerUsd = 0;
    let note = '';

    if (meta.key === 'originThc' && incoterm === 'FAS') {
      sellerUsd = Math.round(totalUsd * 0.5);
      buyerUsd = totalUsd - sellerUsd;
      note = 'Seller delivers alongside quay; Buyer pays vessel crane loading.';
    } else if (meta.key === 'finalDelivery' && (incoterm === 'DAP' || incoterm === 'DDP')) {
      sellerUsd = Math.max(0, Math.round(assumptions.finalDeliveryDrayageUsd));
      buyerUsd = Math.max(0, Math.round(assumptions.destUnloadingUsd));
      note = 'Seller pays final-mile drayage to site; Buyer unloads cargo.';
    } else if (meta.key === 'finalDelivery' && incoterm === 'DPU') {
      sellerUsd = totalUsd;
      buyerUsd = 0;
      note = 'Only Incoterm where Seller pays & bears risk of unloading at destination.';
    } else if (costParty === 'Seller') {
      sellerUsd = totalUsd;
      buyerUsd = 0;
    } else if (costParty === 'Buyer') {
      sellerUsd = 0;
      buyerUsd = totalUsd;
    } else {
      sellerUsd = Math.round(totalUsd * 0.5);
      buyerUsd = totalUsd - sellerUsd;
    }

    // Determine transit Risk Bearer for this leg under Incoterms 2020
    let riskBearer: 'Seller' | 'Buyer';
    if (rule.group === 'D') {
      if (meta.key === 'importCustoms' || meta.key === 'dutiesAndVat') {
        riskBearer = incoterm === 'DDP' ? 'Seller' : 'Buyer';
      } else {
        riskBearer = 'Seller';
      }
    } else {
      riskBearer = index <= rule.riskTransferStageIndex ? 'Seller' : 'Buyer';
    }

    const isSplitGapStage =
      rule.hasSplitRiskAndCost && costParty === 'Seller' && riskBearer === 'Buyer';

    if (!note) {
      if (isSplitGapStage && meta.key === 'mainCarriage') {
        note = `C-Group Split: Seller pays ocean freight, but Buyer bears loss/damage risk from ${rule.code === 'CFR' || rule.code === 'CIF' ? 'POL vessel rail' : 'origin carrier handoff'}.`;
      } else if (meta.key === 'marineInsurance') {
        if (incoterm === 'CIP') {
          note = 'Mandatory Seller-funded ICC(A) All-Risk cover (110% of contract value) for Buyer.';
        } else if (incoterm === 'CIF') {
          note = 'Mandatory Seller-funded ICC(C) minimum cover (110%) while Buyer bears transit risk.';
        } else if (rule.group === 'D') {
          note = 'Optional but strongly advised — Seller bears physical transit risk to destination.';
        } else {
          note = 'Optional — Buyer bears transit risk from transfer point and arranges own cover.';
        }
      } else if (meta.key === 'dutiesAndVat') {
        note = `Duty ${assumptions.importDutyRatePct}% ($${importDutyUsd.toLocaleString()}) + VAT ${assumptions.importVatRatePct}% ($${importVatUsd.toLocaleString()}) on CIF valuation.`;
      } else if (costParty === 'Seller') {
        note = 'Paid and arranged by Seller under active Incoterm.';
      } else {
        note = 'Paid and arranged by Buyer under active Incoterm.';
      }
    }

    return {
      index,
      key: meta.key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      locationTag: meta.locationTag,
      costParty,
      riskBearer,
      isSplitGapStage,
      isRiskTransferPoint: index === rule.riskTransferStageIndex,
      isCostTransferPoint: index === rule.costTransferStageIndex,
      totalUsd,
      sellerUsd,
      buyerUsd,
      note,
    };
  });

  const sellerLogisticsUsd = stages.reduce((acc, s) => acc + s.sellerUsd, 0);
  const buyerLogisticsUsd = stages.reduce((acc, s) => acc + s.buyerUsd, 0);
  const totalLogisticsAndTaxUsd = sellerLogisticsUsd + buyerLogisticsUsd;

  const sellerSharePct =
    totalLogisticsAndTaxUsd > 0
      ? Number(((sellerLogisticsUsd / totalLogisticsAndTaxUsd) * 100).toFixed(1))
      : 0;
  const buyerSharePct =
    totalLogisticsAndTaxUsd > 0
      ? Number((100 - sellerSharePct).toFixed(1))
      : 0;

  const isContainerized =
    equipmentType === '20DC' ||
    equipmentType === '40DC' ||
    equipmentType === '40HC' ||
    equipmentType === 'LCL';

  const containerAdvisory =
    isContainerized && rule.containerRecommendedAlternative
      ? `ICC 2020 Advisory: ${rule.code} is designated for non-containerized sea/bulk cargo. For containerized ${equipmentType} shipments handed over at a CY/CFS terminal before vessel loading, ICC recommends ${rule.containerRecommendedAlternative} to align risk transfer with physical custody.`
      : null;

  return {
    rule,
    stages,
    cargoValueUsd: safeCargoValue,
    customsValuationBasisUsd,
    importDutyUsd,
    importVatUsd,
    totalLogisticsAndTaxUsd,
    sellerLogisticsUsd,
    buyerLogisticsUsd,
    sellerSharePct,
    buyerSharePct,
    sellerCommercialInvoiceUsd: safeCargoValue + sellerLogisticsUsd,
    totalLandedCostUsd: safeCargoValue + totalLogisticsAndTaxUsd,
    containerAdvisory,
  };
}

// ---------------------------------------------------------------------------
// Multi-Carrier Quote Comparison Evaluator
// ---------------------------------------------------------------------------

export function evaluateCarrierQuotes(
  request: FreightQuoteRequest,
  rateCards: CarrierRateCard[]
): EvaluatedCarrierOption[] {
  const laneCards = rateCards.filter((c) => c.tradeLane === request.tradeLane);
  const cardsToEvaluate = laneCards.length > 0 ? laneCards : rateCards.slice(0, 4);
  const incotermRule = getIncotermRule(request.incoterm);

  const isLcl = request.equipmentType === 'LCL';
  const unitCount = isLcl ? Math.max(1, request.lclCbm) : Math.max(1, request.containerCount);
  const teuMultiplier =
    request.equipmentType === '20DC' ? 1 : request.equipmentType === 'LCL' ? Math.max(0.25, unitCount / 28) : 2;

  const rawOptions: EvaluatedCarrierOption[] = cardsToEvaluate.map((card) => {
    const unitBase =
      request.equipmentType === '20DC'
        ? card.base20dcUsd
        : request.equipmentType === '40DC'
          ? card.base40dcUsd
          : request.equipmentType === '40HC'
            ? card.base40hcUsd
            : card.lclPerCbmUsd;

    // Freight forwarder quotes always show the main freight leg; Incoterm shapes origin/dest/insurance/duty inclusions
    const oceanBaseUsd = Math.round(unitBase * unitCount);
    const bafAndSurchargesUsd = Math.round(
      (isLcl ? card.bafUsd * 0.25 * Math.ceil(unitCount / 5) : card.bafUsd * unitCount) +
        (isLcl
          ? Math.round(request.disruptionSurchargeUsd * 0.35)
          : request.disruptionSurchargeUsd * unitCount)
    );

    const originChargesUsd = incotermRule.sellerPaysOrigin
      ? Math.round(
          (isLcl ? 165 + unitCount * 14 : card.originThcUsd * unitCount) + card.docsAndSecurityUsd
        )
      : Math.round(card.docsAndSecurityUsd);

    const destChargesUsd = incotermRule.sellerPaysDestThc
      ? Math.round(isLcl ? 210 + unitCount * 18 : card.destThcUsd * unitCount + 195 * unitCount)
      : Math.round(isLcl ? 140 : card.destThcUsd * 0.45 * unitCount);

    const insuranceRate = request.incoterm === 'CIP' ? 0.0055 : 0.0035;
    const insuranceUsd =
      incotermRule.sellerPaysInsurance || request.includeMarineInsurance
        ? Math.max(85, Math.round(request.cargoValueUsd * 1.1 * insuranceRate))
        : 0;

    const customsAndDutyEstimateUsd = incotermRule.sellerPaysImportDuty
      ? Math.round(request.cargoValueUsd * 0.065 + 240)
      : 0;

    const buyTotalUsd =
      oceanBaseUsd +
      bafAndSurchargesUsd +
      originChargesUsd +
      destChargesUsd +
      insuranceUsd +
      customsAndDutyEstimateUsd;

    const marginUsd =
      request.markupMode === 'percent'
        ? Math.round(buyTotalUsd * (Math.max(0, request.markupValue) / 100))
        : Math.round(Math.max(0, request.markupValue) * (isLcl ? 1 : unitCount));

    const sellTotalUsd = buyTotalUsd + marginUsd;
    const marginPct = sellTotalUsd > 0 ? Number(((marginUsd / sellTotalUsd) * 100).toFixed(1)) : 0;
    const sellPerUnitUsd = Math.round(sellTotalUsd / Math.max(1, unitCount));
    const transitDays = card.transitDays + Math.max(0, Math.round(request.routeDelayBufferDays));
    const co2KgTotal = Math.round(card.co2KgPerTeu * teuMultiplier * (isLcl ? 1 : unitCount));

    return {
      rateCardId: card.id,
      carrier: card.carrier,
      alliance: card.alliance,
      serviceLoop: card.serviceLoop,
      tradeLane: card.tradeLane,
      equipmentType: request.equipmentType,
      unitCount,
      oceanBaseUsd,
      bafAndSurchargesUsd,
      originChargesUsd,
      destChargesUsd,
      insuranceUsd,
      customsAndDutyEstimateUsd,
      buyTotalUsd,
      marginUsd,
      marginPct,
      sellTotalUsd,
      sellPerUnitUsd,
      transitDays,
      reliabilityPct: card.reliabilityPct,
      freeTimeDemurrageDays: card.freeTimeDemurrageDays,
      freeTimeDetentionDays: card.freeTimeDetentionDays,
      co2KgTotal,
      badges: [],
    };
  });

  if (rawOptions.length > 0) {
    const lowestSell = Math.min(...rawOptions.map((o) => o.sellTotalUsd));
    const fastestDays = Math.min(...rawOptions.map((o) => o.transitDays));
    const lowestCo2 = Math.min(...rawOptions.map((o) => o.co2KgTotal));
    for (const opt of rawOptions) {
      if (opt.sellTotalUsd === lowestSell) opt.badges.push('Lowest Cost');
      if (opt.transitDays === fastestDays) opt.badges.push('Fastest Transit');
      if (opt.co2KgTotal === lowestCo2) opt.badges.push('Lowest CO2');
    }
  }

  return rawOptions.sort((a, b) => a.sellTotalUsd - b.sellTotalUsd);
}

// ---------------------------------------------------------------------------
// Demurrage, Detention & Port Free-Time Risk Calculator
// ---------------------------------------------------------------------------

export interface DemurrageDetentionInput {
  carrier: string;
  portRegion: 'EU_NORTH' | 'EU_MED' | 'US_WEST' | 'US_EAST' | 'ASIA_HUB';
  equipmentType: SqliteEquipmentType;
  containerCount: number;
  demurrageFreeDays: number;
  detentionFreeDays: number;
  actualPortDwellDays: number;
  actualEquipmentOutDays: number;
}

export interface DemurrageDetentionBreakdown {
  chargeableDemurrageDays: number;
  chargeableDetentionDays: number;
  demurrageUsd: number;
  detentionUsd: number;
  totalExposureUsd: number;
  tierRatesDemurrage: [number, number, number];
  tierRatesDetention: [number, number, number];
  riskLevel: 'Low' | 'Elevated' | 'Critical';
  mitigationTip: string;
}

const REGION_BASE_TARIFF: Record<
  DemurrageDetentionInput['portRegion'],
  { label: string; dem: [number, number, number]; det: [number, number, number] }
> = {
  EU_NORTH: { label: 'North Europe (NLRTM / DEHAM)', dem: [115, 165, 225], det: [75, 110, 155] },
  EU_MED: { label: 'Mediterranean (ESBCN / ESVLC)', dem: [95, 140, 195], det: [65, 95, 135] },
  US_WEST: { label: 'US West Coast (USLAX / USLGB)', dem: [245, 330, 440], det: [145, 195, 260] },
  US_EAST: { label: 'US East Coast (USNYC / USSAV)', dem: [215, 295, 390], det: [130, 175, 235] },
  ASIA_HUB: { label: 'Asia Transshipment (SGSIN / CNSHA)', dem: [85, 125, 170], det: [55, 85, 120] },
};

export const PORT_REGION_OPTIONS = Object.entries(REGION_BASE_TARIFF).map(([key, val]) => ({
  id: key as DemurrageDetentionInput['portRegion'],
  label: val.label,
}));

function computeTieredCharge(chargeableDays: number, tiers: [number, number, number]): number {
  if (chargeableDays <= 0) return 0;
  const d1 = Math.min(chargeableDays, 4);
  const d2 = Math.min(Math.max(0, chargeableDays - 4), 5);
  const d3 = Math.max(0, chargeableDays - 9);
  return d1 * tiers[0] + d2 * tiers[1] + d3 * tiers[2];
}

export function calculateDemurrageDetention(
  input: DemurrageDetentionInput
): DemurrageDetentionBreakdown {
  const region = REGION_BASE_TARIFF[input.portRegion];
  const eqFactor =
    input.equipmentType === '20DC' ? 0.85 : input.equipmentType === 'LCL' ? 0.45 : 1.0;

  const tierRatesDemurrage: [number, number, number] = [
    Math.round(region.dem[0] * eqFactor),
    Math.round(region.dem[1] * eqFactor),
    Math.round(region.dem[2] * eqFactor),
  ];
  const tierRatesDetention: [number, number, number] = [
    Math.round(region.det[0] * eqFactor),
    Math.round(region.det[1] * eqFactor),
    Math.round(region.det[2] * eqFactor),
  ];

  const chargeableDemurrageDays = Math.max(0, input.actualPortDwellDays - input.demurrageFreeDays);
  const chargeableDetentionDays = Math.max(0, input.actualEquipmentOutDays - input.detentionFreeDays);
  const units = Math.max(1, input.containerCount);

  const demurrageUsd = computeTieredCharge(chargeableDemurrageDays, tierRatesDemurrage) * units;
  const detentionUsd = computeTieredCharge(chargeableDetentionDays, tierRatesDetention) * units;
  const totalExposureUsd = demurrageUsd + detentionUsd;

  const riskLevel: DemurrageDetentionBreakdown['riskLevel'] =
    totalExposureUsd === 0 ? 'Low' : totalExposureUsd < 1500 ? 'Elevated' : 'Critical';

  const mitigationTip =
    riskLevel === 'Low'
      ? 'Within carrier free-time window. Pre-file import customs 72h prior to ETA to protect free days.'
      : riskLevel === 'Elevated'
        ? `Negotiate +3 combined free days (freetime extension) with ${input.carrier} before vessel arrival or pre-book drayage appointment.`
        : `High D&D escalation triggered ($${totalExposureUsd.toLocaleString()}). Request carrier combined D&D tariff cap, shift to off-dock CY deconsolidation, or escalate customs release.`;

  return {
    chargeableDemurrageDays,
    chargeableDetentionDays,
    demurrageUsd,
    detentionUsd,
    totalExposureUsd,
    tierRatesDemurrage,
    tierRatesDetention,
    riskLevel,
    mitigationTip,
  };
}
