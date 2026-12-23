import { parseDmnDecisionTables, evaluateDmnDecisionTable } from './dmn/dmnEvaluator';

export type FclContainerSize = '20DC' | '40DC' | '40HC' | '40RF' | '45HC';

export type BafCalculationMode = 'vlsfo-index' | 'fixed-usd' | 'percent-base';

export interface FclContainerSpec {
  code: FclContainerSize;
  name: string;
  shortLabel: string;
  teu: number;
  maxPayloadKg: number;
  volumeCbm: number;
  /** Multiplier relative to 20DC base ocean freight when scaling a benchmark rate */
  oceanRateMultiplier: number;
  /** Bunker fuel consumption multiplier relative to 1 TEU (40RF includes reefer power draw) */
  bafMultiplier: number;
  /** Terminal handling multiplier relative to 20DC */
  thcMultiplier: number;
  /** Extra reefer monitoring / genset fee per container (USD) */
  reeferPowerFeeUsd: number;
}

export const FCL_CONTAINER_SPECS: Record<FclContainerSize, FclContainerSpec> = {
  '20DC': {
    code: '20DC',
    name: "20' Standard Dry",
    shortLabel: "20' Dry",
    teu: 1.0,
    maxPayloadKg: 21700,
    volumeCbm: 33.2,
    oceanRateMultiplier: 1.0,
    bafMultiplier: 1.0,
    thcMultiplier: 1.0,
    reeferPowerFeeUsd: 0,
  },
  '40DC': {
    code: '40DC',
    name: "40' Standard Dry",
    shortLabel: "40' Dry",
    teu: 2.0,
    maxPayloadKg: 26500,
    volumeCbm: 67.7,
    oceanRateMultiplier: 1.68,
    bafMultiplier: 1.85,
    thcMultiplier: 1.42,
    reeferPowerFeeUsd: 0,
  },
  '40HC': {
    code: '40HC',
    name: "40' High Cube",
    shortLabel: "40' HC",
    teu: 2.0,
    maxPayloadKg: 26300,
    volumeCbm: 76.4,
    oceanRateMultiplier: 1.78,
    bafMultiplier: 1.92,
    thcMultiplier: 1.45,
    reeferPowerFeeUsd: 0,
  },
  '40RF': {
    code: '40RF',
    name: "40' Reefer",
    shortLabel: "40' Reefer",
    teu: 2.0,
    maxPayloadKg: 27700,
    volumeCbm: 59.3,
    oceanRateMultiplier: 2.48,
    bafMultiplier: 2.35,
    thcMultiplier: 1.68,
    reeferPowerFeeUsd: 260,
  },
  '45HC': {
    code: '45HC',
    name: "45' High Cube",
    shortLabel: "45' HC",
    teu: 2.25,
    maxPayloadKg: 25600,
    volumeCbm: 86.0,
    oceanRateMultiplier: 2.04,
    bafMultiplier: 2.15,
    thcMultiplier: 1.55,
    reeferPowerFeeUsd: 0,
  },
};

export const FCL_CONTAINER_ORDER: FclContainerSize[] = ['20DC', '40DC', '40HC', '40RF', '45HC'];

export interface TradeLaneBenchmark {
  id: string;
  polCode: string;
  polLabel: string;
  podCode: string;
  podLabel: string;
  distanceNm: number;
  /** Metric tons of VLSFO bunker fuel allocated per TEU on this trade lane */
  tradeFactorMtPerTeu: number;
  /** Benchmark 20DC base ocean freight (USD) when no DMN rule matches */
  benchmarkBase20DcUsd: number;
  defaultTransitDays: number;
  /** True if origin or destination is in the EU (triggers EU ETS carbon surcharge) */
  isEuLane: boolean;
  defaultOriginThc20Usd: number;
  defaultDestThc20Usd: number;
}

export const TRADE_LANE_BENCHMARKS: TradeLaneBenchmark[] = [
  {
    id: 'CNSHA-ESBCN',
    polCode: 'CNSHA',
    polLabel: 'Shanghai (CNSHA)',
    podCode: 'ESBCN',
    podLabel: 'Barcelona (ESBCN)',
    distanceNm: 9850,
    tradeFactorMtPerTeu: 0.56,
    benchmarkBase20DcUsd: 1800,
    defaultTransitDays: 32,
    isEuLane: true,
    defaultOriginThc20Usd: 165,
    defaultDestThc20Usd: 245,
  },
  {
    id: 'CNSHA-NLRTM',
    polCode: 'CNSHA',
    polLabel: 'Shanghai (CNSHA)',
    podCode: 'NLRTM',
    podLabel: 'Rotterdam (NLRTM)',
    distanceNm: 10525,
    tradeFactorMtPerTeu: 0.62,
    benchmarkBase20DcUsd: 1920,
    defaultTransitDays: 33,
    isEuLane: true,
    defaultOriginThc20Usd: 165,
    defaultDestThc20Usd: 265,
  },
  {
    id: 'CNSHA-USLAX',
    polCode: 'CNSHA',
    polLabel: 'Shanghai (CNSHA)',
    podCode: 'USLAX',
    podLabel: 'Los Angeles (USLAX)',
    distanceNm: 5710,
    tradeFactorMtPerTeu: 0.44,
    benchmarkBase20DcUsd: 1680,
    defaultTransitDays: 18,
    isEuLane: false,
    defaultOriginThc20Usd: 165,
    defaultDestThc20Usd: 390,
  },
  {
    id: 'SGSIN-NLRTM',
    polCode: 'SGSIN',
    polLabel: 'Singapore (SGSIN)',
    podCode: 'NLRTM',
    podLabel: 'Rotterdam (NLRTM)',
    distanceNm: 8290,
    tradeFactorMtPerTeu: 0.51,
    benchmarkBase20DcUsd: 1580,
    defaultTransitDays: 28,
    isEuLane: true,
    defaultOriginThc20Usd: 175,
    defaultDestThc20Usd: 265,
  },
  {
    id: 'DEHAM-USNYC',
    polCode: 'DEHAM',
    polLabel: 'Hamburg (DEHAM)',
    podCode: 'USNYC',
    podLabel: 'New York (USNYC)',
    distanceNm: 3680,
    tradeFactorMtPerTeu: 0.31,
    benchmarkBase20DcUsd: 1220,
    defaultTransitDays: 14,
    isEuLane: true,
    defaultOriginThc20Usd: 255,
    defaultDestThc20Usd: 410,
  },
  {
    id: 'CNSZX-DEHAM',
    polCode: 'CNSZX',
    polLabel: 'Shenzhen (CNSZX)',
    podCode: 'DEHAM',
    podLabel: 'Hamburg (DEHAM)',
    distanceNm: 10110,
    tradeFactorMtPerTeu: 0.60,
    benchmarkBase20DcUsd: 1890,
    defaultTransitDays: 34,
    isEuLane: true,
    defaultOriginThc20Usd: 170,
    defaultDestThc20Usd: 270,
  },
];

export interface BunkerMarketPreset {
  id: string;
  label: string;
  description: string;
  vlsfoPricePerMt: number;
  lowSulphurPerTeu: number;
  euEtsPerTeu: number;
  pssPerContainer: number;
}

export const BUNKER_MARKET_PRESETS: BunkerMarketPreset[] = [
  {
    id: 'normal',
    label: 'Normal Bunker',
    description: 'VLSFO $590/MT · Standard surcharges',
    vlsfoPricePerMt: 590,
    lowSulphurPerTeu: 45,
    euEtsPerTeu: 58,
    pssPerContainer: 0,
  },
  {
    id: 'high-fuel',
    label: 'High VLSFO Spike',
    description: 'VLSFO $780/MT · Elevated fuel + Q4 peak',
    vlsfoPricePerMt: 780,
    lowSulphurPerTeu: 65,
    euEtsPerTeu: 72,
    pssPerContainer: 350,
  },
  {
    id: 'red-sea',
    label: 'Cape Reroute',
    description: 'VLSFO $740/MT · Extended steaming + PSS',
    vlsfoPricePerMt: 740,
    lowSulphurPerTeu: 80,
    euEtsPerTeu: 95,
    pssPerContainer: 650,
  },
];

export interface DmnMatchedRate {
  matched: boolean;
  ruleNumber?: number;
  tableName?: string;
  carrierName?: string;
  transitDays?: number;
  baseRateUsd?: number;
  matchedContainerSize?: FclContainerSize;
  /** True when the matched rule was for a different container size and was scaled */
  scaledFromOtherSize?: boolean;
}

export interface FclRateInputs {
  polCode: string;
  podCode: string;
  containerSize: FclContainerSize;
  containerCount: number;
  /** Base ocean freight per container (USD) */
  baseOceanRateUsd: number;
  /** Whether base ocean rate tracks the live DMN decision table match automatically */
  syncBaseRateWithDmn: boolean;
  bafMode: BafCalculationMode;
  /** VLSFO 0.5% bunker fuel price (USD / Metric Ton) */
  vlsfoPricePerMt: number;
  /** Trade lane bunker consumption factor (MT / TEU) */
  tradeFactorMtPerTeu: number;
  /** Used when bafMode === 'fixed-usd' */
  fixedBafPerContainerUsd: number;
  /** Used when bafMode === 'percent-base' */
  bafPercentOfBase: number;
  /** Low Sulphur Fuel Surcharge (USD / TEU) */
  lowSulphurPerTeuUsd: number;
  /** EU ETS / Carbon Compliance Surcharge (USD / TEU, applied on EU lanes or when enabled) */
  includeEuEts: boolean;
  euEtsPerTeuUsd: number;
  /** Currency Adjustment Factor (% of Base Ocean Freight) */
  cafPercent: number;
  /** Peak Season / Congestion Surcharge (USD / container) */
  pssPerContainerUsd: number;
  /** Origin THC per container (USD) */
  originThcPerContainerUsd: number;
  /** Destination THC per container (USD) */
  destThcPerContainerUsd: number;
  /** Documentation, B/L, ISF & Customs Clearance (USD per shipment) */
  docAndCustomsFlatUsd: number;
  /** Inland drayage (origin + destination combined, USD per container) */
  inlandDrayagePerContainerUsd: number;
  /** Optional marine cargo insurance */
  includeInsurance: boolean;
  declaredCargoValueUsd: number;
  insuranceRatePercent: number;
}

export interface CostLineItem {
  id: string;
  label: string;
  category: 'ocean' | 'bunker' | 'port' | 'customs' | 'inland';
  perContainerUsd: number;
  totalUsd: number;
  sharePercent: number;
  formulaNote: string;
}

export interface FclLandedCostBreakdown {
  containerSpec: FclContainerSpec;
  containerCount: number;
  totalTeu: number;
  baseOceanPerContainer: number;
  bafPerContainer: number;
  lssPerContainer: number;
  euEtsPerContainer: number;
  reeferPowerPerContainer: number;
  cafPerContainer: number;
  pssPerContainer: number;
  thcPerContainer: number;
  drayagePerContainer: number;
  docAndCustomsTotal: number;
  insuranceTotal: number;
  totalBunkerAndFuelPerContainer: number;
  totalBunkerAndFuelShipment: number;
  bunkerSharePercent: number;
  totalPerContainerUsd: number;
  totalLandedUsd: number;
  costPerTeuUsd: number;
  costPerCbmUsd: number;
  lineItems: CostLineItem[];
  categoryTotals: {
    ocean: number;
    bunker: number;
    port: number;
    customs: number;
    inland: number;
  };
}

export interface ContainerComparisonRow {
  size: FclContainerSize;
  spec: FclContainerSpec;
  baseOceanPerBox: number;
  bunkerAndFuelPerBox: number;
  portAndLocalPerBox: number;
  allInPerBox: number;
  totalShipmentUsd: number;
  costPerTeuUsd: number;
  isLowestPerTeu: boolean;
}

export interface BunkerSensitivityPoint {
  label: string;
  deltaPercent: number;
  vlsfoPricePerMt: number;
  bafPerContainerUsd: number;
  totalLandedUsd: number;
  deltaTotalUsd: number;
}

const PORT_LABEL_TO_CODE: Record<string, string> = {
  'Shanghai (CNSHA)': 'CNSHA',
  'Shenzhen (CNSZX)': 'CNSZX',
  'Singapore (SGSIN)': 'SGSIN',
  'Rotterdam (NLRTM)': 'NLRTM',
  'Los Angeles (USLAX)': 'USLAX',
  'Hamburg (DEHAM)': 'DEHAM',
  'Barcelona (ESBCN)': 'ESBCN',
  'New York (USNYC)': 'USNYC',
};

export function extractPortCode(portLabelOrCode: string): string {
  if (!portLabelOrCode) return 'CNSHA';
  const trimmed = portLabelOrCode.trim();
  if (PORT_LABEL_TO_CODE[trimmed]) return PORT_LABEL_TO_CODE[trimmed];
  const parenMatch = trimmed.match(/\(([A-Z]{5})\)/);
  if (parenMatch) return parenMatch[1];
  if (/^[A-Z]{5}$/.test(trimmed)) return trimmed;
  return trimmed.slice(0, 5).toUpperCase();
}

export function findTradeLaneBenchmark(polCode: string, podCode: string): TradeLaneBenchmark {
  const exact = TRADE_LANE_BENCHMARKS.find(
    (lane) => lane.polCode === polCode && lane.podCode === podCode
  );
  if (exact) return exact;
  return TRADE_LANE_BENCHMARKS[0];
}

export function parseContainerSize(raw: unknown): FclContainerSize | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/^"|"$/g, '');
  if (cleaned === '20DC' || cleaned === '20FT' || cleaned === '20GP') return '20DC';
  if (cleaned === '40DC' || cleaned === '40FT' || cleaned === '40GP') return '40DC';
  if (cleaned === '40HC' || cleaned === '40HQ') return '40HC';
  if (cleaned === '40RF' || cleaned === '40RE' || cleaned === 'REEFER') return '40RF';
  if (cleaned === '45HC' || cleaned === '45HQ') return '45HC';
  return null;
}

/**
 * Evaluates live DMN decision tables in the workspace XML to find a matching
 * ocean carrier base rate (BaseRateUSD, CarrierName, TransitTime) for the given lane & container size.
 */
export function lookupDmnOceanRate(
  dmnXml: string | undefined,
  polCode: string,
  podCode: string,
  containerSize: FclContainerSize
): DmnMatchedRate {
  if (!dmnXml || !dmnXml.trim()) {
    return { matched: false };
  }

  try {
    const tables = parseDmnDecisionTables(dmnXml);
    for (const table of tables) {
      const hasRateOutput = table.outputs.some((o) =>
        /baserate|rate|freight|cost|price/i.test(o.name || o.label || '')
      );
      if (!hasRateOutput) continue;

      const buildInputsForSize = (size: FclContainerSize): Record<string, any> => {
        const mapped: Record<string, any> = {};
        for (const inp of table.inputs) {
          const key = `${inp.expression || ''} ${inp.label || ''}`.toLowerCase();
          if (key.includes('pol') || key.includes('origin')) {
            mapped[inp.id] = polCode;
          } else if (key.includes('pod') || key.includes('dest')) {
            mapped[inp.id] = podCode;
          } else if (key.includes('container') || key.includes('equipment') || key.includes('size')) {
            mapped[inp.id] = size;
          }
        }
        return mapped;
      };

      const extractRateFromOutputs = (
        outputs: Record<string, any>
      ): { baseRateUsd?: number; carrierName?: string; transitDays?: number } => {
        let baseRateUsd: number | undefined;
        let carrierName: string | undefined;
        let transitDays: number | undefined;

        for (const [k, v] of Object.entries(outputs)) {
          const lower = k.toLowerCase();
          if (lower.includes('rate') || lower.includes('freight') || lower.includes('cost')) {
            const num = typeof v === 'number' ? v : parseFloat(String(v));
            if (Number.isFinite(num) && num > 0) baseRateUsd = num;
          } else if (lower.includes('carrier')) {
            carrierName = String(v);
          } else if (lower.includes('transit') || lower.includes('days') || lower.includes('time')) {
            const num = typeof v === 'number' ? v : parseFloat(String(v));
            if (Number.isFinite(num) && num > 0) transitDays = num;
          }
        }

        return { baseRateUsd, carrierName, transitDays };
      };

      // 1. Try exact POL + POD + ContainerSize match
      const exactEval = evaluateDmnDecisionTable(table, buildInputsForSize(containerSize));
      if (exactEval.matchedRules.length > 0) {
        const extracted = extractRateFromOutputs(exactEval.calculatedOutputs);
        if (extracted.baseRateUsd !== undefined) {
          return {
            matched: true,
            ruleNumber: exactEval.matchedRules[0].rule.ruleNumber,
            tableName: table.decisionName,
            carrierName: extracted.carrierName,
            transitDays: extracted.transitDays,
            baseRateUsd: Math.round(extracted.baseRateUsd),
            matchedContainerSize: containerSize,
            scaledFromOtherSize: false,
          };
        }
      }

      // 2. Try matching the same lane with another container size and scaling proportionally
      for (const fallbackSize of FCL_CONTAINER_ORDER) {
        if (fallbackSize === containerSize) continue;
        const altEval = evaluateDmnDecisionTable(table, buildInputsForSize(fallbackSize));
        if (altEval.matchedRules.length > 0) {
          const extracted = extractRateFromOutputs(altEval.calculatedOutputs);
          if (extracted.baseRateUsd !== undefined) {
            const ratio =
              FCL_CONTAINER_SPECS[containerSize].oceanRateMultiplier /
              FCL_CONTAINER_SPECS[fallbackSize].oceanRateMultiplier;
            return {
              matched: true,
              ruleNumber: altEval.matchedRules[0].rule.ruleNumber,
              tableName: table.decisionName,
              carrierName: extracted.carrierName,
              transitDays: extracted.transitDays,
              baseRateUsd: Math.round(extracted.baseRateUsd * ratio),
              matchedContainerSize: fallbackSize,
              scaledFromOtherSize: true,
            };
          }
        }
      }
    }
  } catch {
    // Gracefully fall back to benchmark rates if DMN XML is incomplete
  }

  return { matched: false };
}

export function createDefaultFclRateInputs(
  polCode = 'CNSHA',
  podCode = 'ESBCN',
  containerSize: FclContainerSize = '40HC',
  containerCount = 2,
  dmnXml?: string
): FclRateInputs {
  const lane = findTradeLaneBenchmark(polCode, podCode);
  const spec = FCL_CONTAINER_SPECS[containerSize];
  const dmnMatch = lookupDmnOceanRate(dmnXml, polCode, podCode, containerSize);
  const baseOceanRateUsd =
    dmnMatch.matched && dmnMatch.baseRateUsd
      ? dmnMatch.baseRateUsd
      : Math.round(lane.benchmarkBase20DcUsd * spec.oceanRateMultiplier);

  return {
    polCode,
    podCode,
    containerSize,
    containerCount: Math.max(1, containerCount),
    baseOceanRateUsd,
    syncBaseRateWithDmn: true,
    bafMode: 'vlsfo-index',
    vlsfoPricePerMt: 590,
    tradeFactorMtPerTeu: lane.tradeFactorMtPerTeu,
    fixedBafPerContainerUsd: Math.round(590 * lane.tradeFactorMtPerTeu * spec.bafMultiplier),
    bafPercentOfBase: 18,
    lowSulphurPerTeuUsd: 45,
    includeEuEts: lane.isEuLane,
    euEtsPerTeuUsd: 58,
    cafPercent: 2.5,
    pssPerContainerUsd: 0,
    originThcPerContainerUsd: Math.round(lane.defaultOriginThc20Usd * spec.thcMultiplier),
    destThcPerContainerUsd: Math.round(lane.defaultDestThc20Usd * spec.thcMultiplier),
    docAndCustomsFlatUsd: 385,
    inlandDrayagePerContainerUsd: 420,
    includeInsurance: true,
    declaredCargoValueUsd: 95000,
    insuranceRatePercent: 0.35,
  };
}

/**
 * Computes the complete itemized Total Landed Ocean Transport Cost breakdown for an FCL shipment.
 */
export function calculateFclLandedCost(inputs: FclRateInputs): FclLandedCostBreakdown {
  const spec = FCL_CONTAINER_SPECS[inputs.containerSize];
  const count = Math.max(1, Math.round(inputs.containerCount || 1));
  const totalTeu = Number((count * spec.teu).toFixed(2));

  const baseOceanPerContainer = Math.max(0, inputs.baseOceanRateUsd);

  // Bunker Adjustment Factor (BAF)
  let bafPerContainer = 0;
  let bafNote = '';
  if (inputs.bafMode === 'vlsfo-index') {
    bafPerContainer = inputs.vlsfoPricePerMt * inputs.tradeFactorMtPerTeu * spec.bafMultiplier;
    bafNote = `$${inputs.vlsfoPricePerMt}/MT × ${inputs.tradeFactorMtPerTeu.toFixed(2)} MT/TEU × ${spec.bafMultiplier.toFixed(2)}×`;
  } else if (inputs.bafMode === 'fixed-usd') {
    bafPerContainer = Math.max(0, inputs.fixedBafPerContainerUsd);
    bafNote = `Fixed $${Math.round(bafPerContainer).toLocaleString()}/container`;
  } else {
    bafPerContainer = baseOceanPerContainer * (Math.max(0, inputs.bafPercentOfBase) / 100);
    bafNote = `${inputs.bafPercentOfBase.toFixed(1)}% of base ocean freight`;
  }

  const lssPerContainer = Math.max(0, inputs.lowSulphurPerTeuUsd) * spec.teu;
  const euEtsPerContainer = inputs.includeEuEts
    ? Math.max(0, inputs.euEtsPerTeuUsd) * spec.teu
    : 0;
  const reeferPowerPerContainer = spec.reeferPowerFeeUsd;
  const cafPerContainer = baseOceanPerContainer * (Math.max(0, inputs.cafPercent) / 100);
  const pssPerContainer = Math.max(0, inputs.pssPerContainerUsd);
  const thcPerContainer =
    Math.max(0, inputs.originThcPerContainerUsd) + Math.max(0, inputs.destThcPerContainerUsd);
  const drayagePerContainer = Math.max(0, inputs.inlandDrayagePerContainerUsd);
  const docAndCustomsTotal = Math.max(0, inputs.docAndCustomsFlatUsd);
  const insuranceTotal = inputs.includeInsurance
    ? Math.max(0, inputs.declaredCargoValueUsd) * (Math.max(0, inputs.insuranceRatePercent) / 100)
    : 0;

  const baseOceanTotal = baseOceanPerContainer * count;
  const bafTotal = bafPerContainer * count;
  const lssTotal = lssPerContainer * count;
  const euEtsTotal = euEtsPerContainer * count;
  const reeferPowerTotal = reeferPowerPerContainer * count;
  const cafTotal = cafPerContainer * count;
  const pssTotal = pssPerContainer * count;
  const thcTotal = thcPerContainer * count;
  const drayageTotal = drayagePerContainer * count;

  const totalBunkerAndFuelPerContainer =
    bafPerContainer + lssPerContainer + euEtsPerContainer + reeferPowerPerContainer;
  const totalBunkerAndFuelShipment = totalBunkerAndFuelPerContainer * count;

  const totalLandedUsd =
    baseOceanTotal +
    bafTotal +
    lssTotal +
    euEtsTotal +
    reeferPowerTotal +
    cafTotal +
    pssTotal +
    thcTotal +
    drayageTotal +
    docAndCustomsTotal +
    insuranceTotal;

  const safeTotal = totalLandedUsd > 0 ? totalLandedUsd : 1;

  const rawItems: Array<Omit<CostLineItem, 'sharePercent'>> = [
    {
      id: 'base-ocean',
      label: 'Base Ocean Freight',
      category: 'ocean',
      perContainerUsd: baseOceanPerContainer,
      totalUsd: baseOceanTotal,
      formulaNote: `${count} × ${spec.code} base ocean tariff`,
    },
    {
      id: 'baf',
      label: 'Bunker Adjustment Factor (BAF)',
      category: 'bunker',
      perContainerUsd: bafPerContainer,
      totalUsd: bafTotal,
      formulaNote: bafNote,
    },
    {
      id: 'lss',
      label: 'IMO 2020 Low Sulphur (LSS)',
      category: 'bunker',
      perContainerUsd: lssPerContainer,
      totalUsd: lssTotal,
      formulaNote: `$${inputs.lowSulphurPerTeuUsd}/TEU × ${spec.teu} TEU`,
    },
  ];

  if (inputs.includeEuEts && euEtsTotal > 0) {
    rawItems.push({
      id: 'eu-ets',
      label: 'EU ETS Carbon Surcharge',
      category: 'bunker',
      perContainerUsd: euEtsPerContainer,
      totalUsd: euEtsTotal,
      formulaNote: `$${inputs.euEtsPerTeuUsd}/TEU × ${spec.teu} TEU`,
    });
  }

  if (reeferPowerTotal > 0) {
    rawItems.push({
      id: 'reefer-power',
      label: 'Reefer Power & Monitoring',
      category: 'bunker',
      perContainerUsd: reeferPowerPerContainer,
      totalUsd: reeferPowerTotal,
      formulaNote: `Active refrigeration genset fee ($${spec.reeferPowerFeeUsd}/box)`,
    });
  }

  if (cafTotal > 0) {
    rawItems.push({
      id: 'caf',
      label: 'Currency Adjustment Factor (CAF)',
      category: 'ocean',
      perContainerUsd: cafPerContainer,
      totalUsd: cafTotal,
      formulaNote: `${inputs.cafPercent.toFixed(1)}% FX hedge on base freight`,
    });
  }

  if (pssTotal > 0) {
    rawItems.push({
      id: 'pss',
      label: 'Peak Season / Congestion (PSS)',
      category: 'ocean',
      perContainerUsd: pssPerContainer,
      totalUsd: pssTotal,
      formulaNote: `$${Math.round(inputs.pssPerContainerUsd)}/container seasonal surcharge`,
    });
  }

  rawItems.push({
    id: 'thc',
    label: 'Origin & Dest Terminal Handling (THC)',
    category: 'port',
    perContainerUsd: thcPerContainer,
    totalUsd: thcTotal,
    formulaNote: `OTHC $${Math.round(inputs.originThcPerContainerUsd)} + DTHC $${Math.round(inputs.destThcPerContainerUsd)}`,
  });

  if (drayageTotal > 0) {
    rawItems.push({
      id: 'drayage',
      label: 'Inland Drayage & Chassis',
      category: 'inland',
      perContainerUsd: drayagePerContainer,
      totalUsd: drayageTotal,
      formulaNote: `$${Math.round(inputs.inlandDrayagePerContainerUsd)}/container door haulage`,
    });
  }

  rawItems.push({
    id: 'customs-doc',
    label: 'Customs Brokerage, B/L & ISF',
    category: 'customs',
    perContainerUsd: docAndCustomsTotal / count,
    totalUsd: docAndCustomsTotal,
    formulaNote: 'Flat per-shipment clearance & documentation',
  });

  if (inputs.includeInsurance && insuranceTotal > 0) {
    rawItems.push({
      id: 'insurance',
      label: 'Marine Cargo Insurance',
      category: 'customs',
      perContainerUsd: insuranceTotal / count,
      totalUsd: insuranceTotal,
      formulaNote: `${inputs.insuranceRatePercent.toFixed(2)}% of $${inputs.declaredCargoValueUsd.toLocaleString()} cargo value`,
    });
  }

  const lineItems: CostLineItem[] = rawItems.map((item) => ({
    ...item,
    sharePercent: (item.totalUsd / safeTotal) * 100,
  }));

  const categoryTotals = {
    ocean: baseOceanTotal + cafTotal + pssTotal,
    bunker: bafTotal + lssTotal + euEtsTotal + reeferPowerTotal,
    port: thcTotal,
    customs: docAndCustomsTotal + insuranceTotal,
    inland: drayageTotal,
  };

  return {
    containerSpec: spec,
    containerCount: count,
    totalTeu,
    baseOceanPerContainer,
    bafPerContainer,
    lssPerContainer,
    euEtsPerContainer,
    reeferPowerPerContainer,
    cafPerContainer,
    pssPerContainer,
    thcPerContainer,
    drayagePerContainer,
    docAndCustomsTotal,
    insuranceTotal,
    totalBunkerAndFuelPerContainer,
    totalBunkerAndFuelShipment,
    bunkerSharePercent: (totalBunkerAndFuelShipment / safeTotal) * 100,
    totalPerContainerUsd: totalLandedUsd / count,
    totalLandedUsd,
    costPerTeuUsd: totalTeu > 0 ? totalLandedUsd / totalTeu : 0,
    costPerCbmUsd: count * spec.volumeCbm > 0 ? totalLandedUsd / (count * spec.volumeCbm) : 0,
    lineItems,
    categoryTotals,
  };
}

/**
 * Generates an all-container-size landed cost comparison matrix for the current lane & bunker settings.
 */
export function buildContainerSizeComparison(
  inputs: FclRateInputs,
  dmnXml?: string
): ContainerComparisonRow[] {
  const currentSpec = FCL_CONTAINER_SPECS[inputs.containerSize];
  const implied20DcBase =
    currentSpec.oceanRateMultiplier > 0
      ? inputs.baseOceanRateUsd / currentSpec.oceanRateMultiplier
      : inputs.baseOceanRateUsd;
  const implied20OriginThc =
    currentSpec.thcMultiplier > 0
      ? inputs.originThcPerContainerUsd / currentSpec.thcMultiplier
      : inputs.originThcPerContainerUsd;
  const implied20DestThc =
    currentSpec.thcMultiplier > 0
      ? inputs.destThcPerContainerUsd / currentSpec.thcMultiplier
      : inputs.destThcPerContainerUsd;

  const rows: ContainerComparisonRow[] = FCL_CONTAINER_ORDER.map((size) => {
    const spec = FCL_CONTAINER_SPECS[size];
    let baseOcean = Math.round(implied20DcBase * spec.oceanRateMultiplier);

    if (inputs.syncBaseRateWithDmn && dmnXml) {
      const match = lookupDmnOceanRate(dmnXml, inputs.polCode, inputs.podCode, size);
      if (match.matched && match.baseRateUsd && !match.scaledFromOtherSize) {
        baseOcean = match.baseRateUsd;
      }
    }

    const simulated: FclRateInputs = {
      ...inputs,
      containerSize: size,
      baseOceanRateUsd: baseOcean,
      originThcPerContainerUsd: Math.round(implied20OriginThc * spec.thcMultiplier),
      destThcPerContainerUsd: Math.round(implied20DestThc * spec.thcMultiplier),
      fixedBafPerContainerUsd: Math.round(
        (inputs.fixedBafPerContainerUsd / currentSpec.bafMultiplier) * spec.bafMultiplier
      ),
    };

    const result = calculateFclLandedCost(simulated);
    return {
      size,
      spec,
      baseOceanPerBox: result.baseOceanPerContainer,
      bunkerAndFuelPerBox: result.totalBunkerAndFuelPerContainer,
      portAndLocalPerBox:
        result.thcPerContainer +
        result.drayagePerContainer +
        (result.docAndCustomsTotal + result.insuranceTotal) / result.containerCount,
      allInPerBox: result.totalPerContainerUsd,
      totalShipmentUsd: result.totalLandedUsd,
      costPerTeuUsd: result.costPerTeuUsd,
      isLowestPerTeu: false,
    };
  });

  let minPerTeu = Infinity;
  let bestIdx = -1;
  rows.forEach((row, idx) => {
    if (row.costPerTeuUsd < minPerTeu) {
      minPerTeu = row.costPerTeuUsd;
      bestIdx = idx;
    }
  });
  if (bestIdx >= 0) {
    rows[bestIdx].isLowestPerTeu = true;
  }

  return rows;
}

/**
 * Evaluates landed cost sensitivity across VLSFO bunker price shifts (-15%, Current, +15%, +30%).
 */
export function buildBunkerSensitivity(inputs: FclRateInputs): BunkerSensitivityPoint[] {
  const baseline = calculateFclLandedCost(inputs);
  const shifts = [-15, 0, 15, 30];

  return shifts.map((deltaPercent) => {
    const multiplier = 1 + deltaPercent / 100;
    const shiftedInputs: FclRateInputs = {
      ...inputs,
      vlsfoPricePerMt: Math.round(inputs.vlsfoPricePerMt * multiplier),
      fixedBafPerContainerUsd: Math.round(inputs.fixedBafPerContainerUsd * multiplier),
      bafPercentOfBase: Number((inputs.bafPercentOfBase * multiplier).toFixed(2)),
    };
    const res = calculateFclLandedCost(shiftedInputs);
    return {
      label: deltaPercent === 0 ? 'Current' : `${deltaPercent > 0 ? '+' : ''}${deltaPercent}%`,
      deltaPercent,
      vlsfoPricePerMt: shiftedInputs.vlsfoPricePerMt,
      bafPerContainerUsd: res.bafPerContainer,
      totalLandedUsd: res.totalLandedUsd,
      deltaTotalUsd: res.totalLandedUsd - baseline.totalLandedUsd,
    };
  });
}

export function formatUsd(amount: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function buildFreightQuoteCsv(
  inputs: FclRateInputs,
  breakdown: FclLandedCostBreakdown,
  dmnMatch: DmnMatchedRate
): string {
  const headerLines = [
    ['FCL Ocean Landed Cost Quote'],
    ['Trade Lane', `${inputs.polCode} -> ${inputs.podCode}`],
    ['Container', `${inputs.containerCount} x ${breakdown.containerSpec.code} (${breakdown.totalTeu} TEU)`],
    ['Carrier', dmnMatch.matched && dmnMatch.carrierName ? dmnMatch.carrierName : 'Benchmark Carrier'],
    ['BAF Method', inputs.bafMode === 'vlsfo-index' ? `VLSFO Index ($${inputs.vlsfoPricePerMt}/MT)` : inputs.bafMode],
    [],
    ['Cost Component', 'Category', 'Per Container (USD)', 'Total Shipment (USD)', 'Share (%)', 'Basis'],
  ];

  const itemLines = breakdown.lineItems.map((item) => [
    item.label,
    item.category.toUpperCase(),
    item.perContainerUsd.toFixed(2),
    item.totalUsd.toFixed(2),
    item.sharePercent.toFixed(1),
    item.formulaNote,
  ]);

  const footerLines = [
    [],
    [
      'TOTAL LANDED OCEAN COST',
      'ALL-IN',
      breakdown.totalPerContainerUsd.toFixed(2),
      breakdown.totalLandedUsd.toFixed(2),
      '100.0',
      `${formatUsd(breakdown.costPerTeuUsd)} / TEU`,
    ],
  ];

  const escapeCsv = (val: string) =>
    /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;

  return [...headerLines, ...itemLines, ...footerLines]
    .map((row) => row.map((cell) => escapeCsv(String(cell))).join(','))
    .join('\n');
}
