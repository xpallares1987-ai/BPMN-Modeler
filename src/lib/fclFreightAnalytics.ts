import type { FclMonteCarloConfig, FclMonteCarloResult } from './fclMonteCarloConfig';
import {
  FCL_CONTAINER_SPECS,
  type FclContainerSize,
  type FclLandedCostBreakdown,
  type FclRateInputs,
} from './fclFreightCalculator';
import {
  calculateImoCarbonMetrics,
  getDefaultCarrierCarbonProfile,
  type ImoCarbonMetrics,
  type ImoFuelTypeId,
  type ImoVesselClassId,
} from './imoCarbonCalculator';

/* ============================================================================
 * 1. DEMURRAGE & DETENTION (D&D) RISK COUPLING
 * ========================================================================== */

export type DdRiskPercentile = 'p50' | 'p90' | 'p95';

export interface DemurrageDetentionConfig {
  /** Include selected percentile D&D risk inside the headline Risk-Adjusted Landed Cost */
  includeInLandedCost: boolean;
  /** Which percentile to fold into risk-adjusted landed cost */
  selectedPercentile: DdRiskPercentile;
  /** Combined port demurrage + detention free days granted by carrier */
  freeDays: number;
  /** Number of chargeable days in Tier 1 before escalating to Tier 2 */
  tier1DurationDays: number;
  /** Tier 1 daily rate per 20' container (auto-scaled by container size) */
  tier1DailyRate20Usd: number;
  /** Tier 2 escalated daily rate per 20' container (auto-scaled by container size) */
  tier2DailyRate20Usd: number;
}

export interface DdPercentileExposure {
  percentile: DdRiskPercentile;
  label: string;
  portDwellDays: number;
  customsDelayDays: number;
  totalTerminalDays: number;
  chargeableDays: number;
  tier1Days: number;
  tier2Days: number;
  ddPerContainerUsd: number;
  ddTotalShipmentUsd: number;
  riskAdjustedLandedUsd: number;
}

export interface DemurrageDetentionRiskSummary {
  source: 'monte-carlo-live' | 'analytical-estimate';
  sampleCount: number;
  slaOnTimePct: number;
  tier1RatePerContainerUsd: number;
  tier2RatePerContainerUsd: number;
  exposures: Record<DdRiskPercentile, DdPercentileExposure>;
  activeExposure: DdPercentileExposure;
}

const DD_SIZE_MULTIPLIER: Record<FclContainerSize, number> = {
  '20DC': 1.0,
  '40DC': 1.45,
  '40HC': 1.48,
  '40RF': 2.35,
  '45HC': 1.62,
};

export function createDefaultDdConfig(): DemurrageDetentionConfig {
  return {
    includeInLandedCost: false,
    selectedPercentile: 'p90',
    freeDays: 5,
    tier1DurationDays: 4,
    tier1DailyRate20Usd: 145,
    tier2DailyRate20Usd: 245,
  };
}

function computeTieredDdPerContainer(
  totalTerminalDays: number,
  freeDays: number,
  tier1DurationDays: number,
  tier1Rate: number,
  tier2Rate: number
): { chargeableDays: number; tier1Days: number; tier2Days: number; ddPerContainerUsd: number } {
  const chargeableDays = Math.max(0, totalTerminalDays - freeDays);
  const tier1Days = Math.min(chargeableDays, Math.max(0, tier1DurationDays));
  const tier2Days = Math.max(0, chargeableDays - tier1Days);
  const ddPerContainerUsd = tier1Days * tier1Rate + tier2Days * tier2Rate;
  return {
    chargeableDays: Number(chargeableDays.toFixed(1)),
    tier1Days: Number(tier1Days.toFixed(1)),
    tier2Days: Number(tier2Days.toFixed(1)),
    ddPerContainerUsd: Math.round(ddPerContainerUsd),
  };
}

/**
 * Couples Monte Carlo port dwell and customs delay percentiles (P50 / P90 / P95)
 * into tiered carrier Demurrage & Detention financial exposure.
 */
export function calculateDemurrageDetentionRisk(
  ddConfig: DemurrageDetentionConfig,
  containerSize: FclContainerSize,
  containerCount: number,
  baseTotalLandedUsd: number,
  monteCarloResult?: FclMonteCarloResult | null,
  monteCarloConfig?: FclMonteCarloConfig | null
): DemurrageDetentionRiskSummary {
  const sizeMult = DD_SIZE_MULTIPLIER[containerSize] ?? 1.45;
  const tier1Rate = Math.round(ddConfig.tier1DailyRate20Usd * sizeMult);
  const tier2Rate = Math.round(ddConfig.tier2DailyRate20Usd * sizeMult);
  const count = Math.max(1, Math.round(containerCount));

  // Baseline terminal pickup / port dwell before bottlenecks (typically 2.5 days)
  const baseTerminalDays = 2.5;

  let portDwellMean = 2.4;
  let customsMean = 1.1;
  let p50Spread = 0.85;
  let p90Spread = 2.05;
  let p95Spread = 2.55;
  let source: 'monte-carlo-live' | 'analytical-estimate' = 'analytical-estimate';
  let sampleCount = 0;
  let slaOnTimePct = 78;

  if (monteCarloResult && monteCarloResult.samplesCount > 0) {
    source = 'monte-carlo-live';
    sampleCount = monteCarloResult.samplesCount;
    slaOnTimePct = monteCarloResult.onTimePercentage;

    const destStats = monteCarloResult.bottleneckBreakdown.filter(
      (b) => b.category === 'destination'
    );
    const customsStats = monteCarloResult.bottleneckBreakdown.filter(
      (b) => b.category === 'customs'
    );

    const mcDestMean = destStats.reduce((sum, b) => sum + b.avgContributionDays, 0);
    const mcCustomsMean = customsStats.reduce((sum, b) => sum + b.avgContributionDays, 0);

    // Derive tail scaling from actual simulated P50 / P90 / P95 excess over deterministic baseline
    const baseExpected = Math.max(0.5, monteCarloResult.expectedBottleneckDelayDays);
    const p50Excess = Math.max(0, monteCarloResult.p50 - monteCarloResult.deterministicBaselineDays);
    const p90Excess = Math.max(p50Excess, monteCarloResult.p90 - monteCarloResult.deterministicBaselineDays);
    const p95Excess = Math.max(p90Excess, monteCarloResult.p95 - monteCarloResult.deterministicBaselineDays);

    portDwellMean = mcDestMean > 0 ? mcDestMean : Math.max(1.2, baseExpected * 0.36);
    customsMean = mcCustomsMean > 0 ? mcCustomsMean : Math.max(0.6, baseExpected * 0.18);

    p50Spread = Math.max(0.55, Math.min(1.4, p50Excess / baseExpected));
    p90Spread = Math.max(1.35, Math.min(3.2, p90Excess / baseExpected));
    p95Spread = Math.max(p90Spread + 0.25, Math.min(3.8, p95Excess / baseExpected));
  } else if (monteCarloConfig) {
    const enabled = monteCarloConfig.bottlenecks.filter((b) => b.enabled);
    const destEst = enabled
      .filter((b) => b.category === 'destination')
      .reduce((s, b) => s + (b.probabilityPct / 100) * b.modeDelayDays, 0);
    const customsEst = enabled
      .filter((b) => b.category === 'customs')
      .reduce((s, b) => s + (b.probabilityPct / 100) * b.modeDelayDays, 0);
    if (destEst > 0) portDwellMean = destEst;
    if (customsEst > 0) customsMean = customsEst;
  }

  const makeExposure = (
    percentile: DdRiskPercentile,
    label: string,
    spreadFactor: number
  ): DdPercentileExposure => {
    const portDwellDays = Number((baseTerminalDays + portDwellMean * spreadFactor).toFixed(1));
    const customsDelayDays = Number((customsMean * spreadFactor).toFixed(1));
    const totalTerminalDays = Number((portDwellDays + customsDelayDays).toFixed(1));
    const tiered = computeTieredDdPerContainer(
      totalTerminalDays,
      ddConfig.freeDays,
      ddConfig.tier1DurationDays,
      tier1Rate,
      tier2Rate
    );
    const ddTotalShipmentUsd = tiered.ddPerContainerUsd * count;
    return {
      percentile,
      label,
      portDwellDays,
      customsDelayDays,
      totalTerminalDays,
      chargeableDays: tiered.chargeableDays,
      tier1Days: tiered.tier1Days,
      tier2Days: tiered.tier2Days,
      ddPerContainerUsd: tiered.ddPerContainerUsd,
      ddTotalShipmentUsd,
      riskAdjustedLandedUsd: baseTotalLandedUsd + ddTotalShipmentUsd,
    };
  };

  const exposures: Record<DdRiskPercentile, DdPercentileExposure> = {
    p50: makeExposure('p50', 'P50 Median', p50Spread),
    p90: makeExposure('p90', 'P90 High Congestion', p90Spread),
    p95: makeExposure('p95', 'P95 Severe Tail', p95Spread),
  };

  return {
    source,
    sampleCount,
    slaOnTimePct,
    tier1RatePerContainerUsd: tier1Rate,
    tier2RatePerContainerUsd: tier2Rate,
    exposures,
    activeExposure: exposures[ddConfig.selectedPercentile],
  };
}

/* ============================================================================
 * 2. INCOTERMS 2020 COST RESPONSIBILITY SPLIT
 * ========================================================================== */

export type Incoterm2020Code = 'EXW' | 'FOB' | 'CIF' | 'DAP' | 'DDP';

export interface Incoterm2020Spec {
  code: Incoterm2020Code;
  name: string;
  shortRule: string;
  riskTransferMilestone: string;
  riskTransferStageIndex: number; // 0=Factory, 1=Vessel Rail POL, 2=Port POD, 3=Named Place
  costTransferStageIndex: number; // Differs from riskTransferStageIndex on C-rules like CIF
  costTransferNote: string;
}

export const INCOTERMS_2020_SPECS: Record<Incoterm2020Code, Incoterm2020Spec> = {
  EXW: {
    code: 'EXW',
    name: 'Ex Works',
    shortRule: 'Buyer assumes all export, ocean, and import transport costs from seller premises.',
    riskTransferMilestone: 'Risk transfers to Buyer at Seller premises / warehouse gate before loading.',
    riskTransferStageIndex: 0,
    costTransferStageIndex: 0,
    costTransferNote: 'Buyer bears all freight costs from Seller warehouse gate.',
  },
  FOB: {
    code: 'FOB',
    name: 'Free On Board',
    shortRule: 'Seller clears export & loads vessel at POL; Buyer pays ocean freight, bunker & destination.',
    riskTransferMilestone: 'Risk transfers to Buyer once containers are loaded on board vessel at POL.',
    riskTransferStageIndex: 1,
    costTransferStageIndex: 1,
    costTransferNote: 'Seller pays through POL loading; Buyer pays main ocean carriage & destination.',
  },
  CIF: {
    code: 'CIF',
    name: 'Cost, Insurance & Freight',
    shortRule: 'Seller pays origin, ocean freight, bunker & marine insurance to POD; Buyer handles import.',
    riskTransferMilestone: 'Risk transfers on board vessel at POL, though Seller pays ocean freight & insurance to POD.',
    riskTransferStageIndex: 1,
    costTransferStageIndex: 2,
    costTransferNote: 'Two-point rule: risk transfers at POL vessel rail while cost transfers at POD arrival.',
  },
  DAP: {
    code: 'DAP',
    name: 'Delivered at Place',
    shortRule: 'Seller pays all transport through destination drayage; Buyer clears import customs & duties.',
    riskTransferMilestone: 'Risk transfers to Buyer when goods arrive ready for unloading at named destination.',
    riskTransferStageIndex: 3,
    costTransferStageIndex: 3,
    costTransferNote: 'Seller pays door-to-door carriage; Buyer covers import customs clearance & duties.',
  },
  DDP: {
    code: 'DDP',
    name: 'Delivered Duty Paid',
    shortRule: 'Seller bears full door-to-door landed cost including import customs clearance and delivery.',
    riskTransferMilestone: 'Risk transfers to Buyer upon cleared delivery at final named destination.',
    riskTransferStageIndex: 3,
    costTransferStageIndex: 3,
    costTransferNote: 'Maximum Seller obligation: Seller bears all transport, customs clearance, and delivery.',
  },
};

export const INCOTERMS_2020_ORDER: Incoterm2020Code[] = ['EXW', 'FOB', 'CIF', 'DAP', 'DDP'];

export type IncotermLedgerStage =
  | 'origin'
  | 'ocean'
  | 'insurance'
  | 'dest-port'
  | 'import-customs'
  | 'dest-inland'
  | 'dd-risk';

export interface IncotermLineSplit {
  id: string;
  label: string;
  stage: IncotermLedgerStage;
  responsibleParty: 'seller' | 'buyer';
  perContainerUsd: number;
  amountUsd: number;
  sharePercent: number;
  note: string;
}

export interface IncotermResponsibilityBreakdown {
  spec: Incoterm2020Spec;
  sellerTotalUsd: number;
  buyerTotalUsd: number;
  sellerPerContainerUsd: number;
  buyerPerContainerUsd: number;
  sellerSharePct: number;
  buyerSharePct: number;
  /** Index in `lines` right before which the Transfer-of-Risk milestone occurs */
  riskTransferInsertIndex: number;
  lines: IncotermLineSplit[];
}

export interface IncotermMatrixRow {
  code: Incoterm2020Code;
  spec: Incoterm2020Spec;
  sellerTotalUsd: number;
  buyerTotalUsd: number;
  sellerSharePct: number;
  buyerSharePct: number;
}

function isSellerResponsible(incoterm: Incoterm2020Code, stage: IncotermLedgerStage): boolean {
  switch (incoterm) {
    case 'EXW':
      return false;
    case 'FOB':
      return stage === 'origin';
    case 'CIF':
      return stage === 'origin' || stage === 'ocean' || stage === 'insurance';
    case 'DAP':
      return stage !== 'import-customs' && stage !== 'dd-risk';
    case 'DDP':
      return true;
  }
}

/**
 * Splits every itemized landed cost component into Seller vs. Buyer responsibilities
 * under the selected Incoterms 2020 rule, preserving exact totals with zero rounding drift
 * and computing the chronological index where transfer-of-risk occurs in the ledger.
 */
export function calculateIncotermSplit(
  incoterm: Incoterm2020Code,
  inputs: FclRateInputs,
  breakdown: FclLandedCostBreakdown,
  includedDdUsd = 0
): IncotermResponsibilityBreakdown {
  const count = Math.max(1, breakdown.containerCount);
  const originThcTotal = Math.max(0, inputs.originThcPerContainerUsd) * count;
  const destThcTotal = Math.max(0, inputs.destThcPerContainerUsd) * count;

  // Split combined inland drayage 45% origin pre-carriage / 55% destination delivery
  const totalDrayage = breakdown.drayagePerContainer * count;
  const originDrayageTotal = Math.round(totalDrayage * 0.45);
  const destDrayageTotal = Math.max(0, totalDrayage - originDrayageTotal);

  // Split customs & docs 35% export docs & B/L / 65% import customs brokerage & ISF
  const exportDocsTotal = Math.round(breakdown.docAndCustomsTotal * 0.35);
  const importCustomsTotal = Math.max(0, breakdown.docAndCustomsTotal - exportDocsTotal);

  const rawLines: Array<{
    id: string;
    label: string;
    stage: IncotermLedgerStage;
    amountUsd: number;
    note: string;
  }> = [
    {
      id: 'origin-drayage',
      label: `Origin Pre-Carriage & Drayage (${inputs.polCode})`,
      stage: 'origin',
      amountUsd: originDrayageTotal,
      note: 'Factory pickup to origin port terminal gate-in (45% of door haulage)',
    },
    {
      id: 'export-docs',
      label: 'Export Customs Clearance & B/L',
      stage: 'origin',
      amountUsd: exportDocsTotal,
      note: 'Export declaration, VGM filing & ocean Bill of Lading',
    },
    {
      id: 'origin-thc',
      label: `Origin Terminal Handling — OTHC (${inputs.polCode})`,
      stage: 'origin',
      amountUsd: originThcTotal,
      note: `$${Math.round(inputs.originThcPerContainerUsd)}/box vessel loading & POL terminal handling`,
    },
  ];

  // Add itemized ocean freight, bunker, surcharges, and insurance from breakdown.lineItems
  for (const item of breakdown.lineItems) {
    if (item.id === 'thc' || item.id === 'drayage' || item.id === 'customs-doc') continue;
    if (item.totalUsd <= 0) continue;
    rawLines.push({
      id: item.id,
      label: item.label,
      stage: item.id === 'insurance' ? 'insurance' : 'ocean',
      amountUsd: item.totalUsd,
      note: item.formulaNote,
    });
  }

  rawLines.push(
    {
      id: 'dest-thc',
      label: `Destination Terminal Handling — DTHC (${inputs.podCode})`,
      stage: 'dest-port',
      amountUsd: destThcTotal,
      note: `$${Math.round(inputs.destThcPerContainerUsd)}/box vessel discharge & POD terminal handling`,
    },
    {
      id: 'import-customs',
      label: `Import Customs Clearance & ISF (${inputs.podCode})`,
      stage: 'import-customs',
      amountUsd: importCustomsTotal,
      note: 'Destination customs entry, brokerage & security filing',
    },
    {
      id: 'dest-drayage',
      label: 'Destination Inland Drayage & Delivery',
      stage: 'dest-inland',
      amountUsd: destDrayageTotal,
      note: 'Port-to-door final mile haulage (55% of door haulage)',
    }
  );

  if (includedDdUsd > 0) {
    rawLines.push({
      id: 'dd-exposure',
      label: 'Demurrage & Detention Risk Exposure',
      stage: 'dd-risk',
      amountUsd: includedDdUsd,
      note: 'Projected container port dwell & customs hold beyond free time',
    });
  }

  const nonZero = rawLines.filter((l) => l.amountUsd > 0);
  const grandTotal = nonZero.reduce((sum, l) => sum + l.amountUsd, 0);
  const safeGrandTotal = grandTotal > 0 ? grandTotal : 1;

  const lines: IncotermLineSplit[] = nonZero.map((l) => ({
    id: l.id,
    label: l.label,
    stage: l.stage,
    responsibleParty: isSellerResponsible(incoterm, l.stage) ? 'seller' : 'buyer',
    perContainerUsd: l.amountUsd / count,
    amountUsd: l.amountUsd,
    sharePercent: (l.amountUsd / safeGrandTotal) * 100,
    note: l.note,
  }));

  const sellerTotalUsd = lines
    .filter((l) => l.responsibleParty === 'seller')
    .reduce((sum, l) => sum + l.amountUsd, 0);
  const buyerTotalUsd = lines
    .filter((l) => l.responsibleParty === 'buyer')
    .reduce((sum, l) => sum + l.amountUsd, 0);

  // Determine exact chronological index in `lines` where Transfer of Risk occurs
  let riskTransferInsertIndex = 0;
  if (incoterm === 'EXW') {
    riskTransferInsertIndex = 0;
  } else if (incoterm === 'FOB' || incoterm === 'CIF') {
    const firstPostOriginIdx = lines.findIndex((l) => l.stage !== 'origin');
    riskTransferInsertIndex = firstPostOriginIdx >= 0 ? firstPostOriginIdx : lines.length;
  } else {
    // DAP & DDP transfer risk at the named final destination (end of carriage)
    riskTransferInsertIndex = lines.length;
  }

  return {
    spec: INCOTERMS_2020_SPECS[incoterm],
    sellerTotalUsd,
    buyerTotalUsd,
    sellerPerContainerUsd: sellerTotalUsd / count,
    buyerPerContainerUsd: buyerTotalUsd / count,
    sellerSharePct: (sellerTotalUsd / safeGrandTotal) * 100,
    buyerSharePct: (buyerTotalUsd / safeGrandTotal) * 100,
    riskTransferInsertIndex,
    lines,
  };
}

/**
 * Builds a side-by-side comparison matrix across all 5 Incoterms 2020 rules
 * (EXW, FOB, CIF, DAP, DDP) for the active FCL shipment.
 */
export function buildIncotermMatrixComparison(
  inputs: FclRateInputs,
  breakdown: FclLandedCostBreakdown,
  includedDdUsd = 0
): IncotermMatrixRow[] {
  return INCOTERMS_2020_ORDER.map((code) => {
    const split = calculateIncotermSplit(code, inputs, breakdown, includedDdUsd);
    return {
      code,
      spec: split.spec,
      sellerTotalUsd: split.sellerTotalUsd,
      buyerTotalUsd: split.buyerTotalUsd,
      sellerSharePct: split.sellerSharePct,
      buyerSharePct: split.buyerSharePct,
    };
  });
}

/* ============================================================================
 * 3. ONE-CLICK WRITEBACK TO DMN DECISION TABLE
 * ========================================================================== */

export type DmnWritebackMode = 'append-new' | 'upsert';

export interface DmnWritebackPayload {
  polCode: string;
  podCode: string;
  containerSize: FclContainerSize;
  carrierName: string;
  transitDays: number;
  baseRateUsd: number;
  /** 'append-new' always appends a new <rule> row; 'upsert' updates an existing matching (POL,POD,Size) rule first */
  mode?: DmnWritebackMode;
  /** Optional DMN 1.3 <description> annotation shown in the Decision Table Annotations column */
  annotation?: string;
}

export interface DmnWritebackResult {
  ok: boolean;
  mode: 'updated' | 'inserted';
  ruleNumber: number;
  ruleId: string;
  tableName: string;
  decisionId: string;
  createdTable: boolean;
  hitPolicyAdjusted?: boolean;
  updatedXml: string;
  error?: string;
}

export interface CarrierSelectionRuleSummary {
  id: string;
  ruleNumber: number;
  pol: string;
  pod: string;
  containerType: string;
  carrierName: string;
  transitDays: string;
  baseRateUsd: string;
  description: string;
}

export interface CarrierSelectionTableSnapshot {
  tableFound: boolean;
  decisionId: string;
  tableName: string;
  hitPolicy: string;
  rules: CarrierSelectionRuleSummary[];
}

const DMN_NS = 'https://www.omg.org/spec/DMN/20191111/MODEL/';
const DMNDI_NS = 'https://www.omg.org/spec/DMN/20191111/DMNDI/';
const DC_NS = 'http://www.omg.org/spec/DMN/20180521/DC/';

function stripFeelQuotes(raw: string): string {
  return raw.trim().replace(/^"+|"+$/g, '');
}

function findCarrierSelectionDecision(doc: Document): {
  decision: Element | null;
  table: Element | null;
  tableName: string;
  decisionId: string;
} {
  const decisions = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'decision'
  );

  for (const dec of decisions) {
    const table = Array.from(dec.children).find((c) => c.localName === 'decisionTable');
    if (!table) continue;
    const decName = (dec.getAttribute('name') || dec.getAttribute('id') || '').toLowerCase();
    const inputs = Array.from(table.children).filter((c) => c.localName === 'input');
    const outputs = Array.from(table.children).filter((c) => c.localName === 'output');

    const hasPortInputs = inputs.some((inp) =>
      /\bpol\b|\bpod\b/i.test(`${inp.getAttribute('label') || ''} ${inp.textContent || ''}`)
    );
    const hasRateOutput = outputs.some((o) =>
      /baserate|rate|freight|cost|price/i.test(
        `${o.getAttribute('name') || ''} ${o.getAttribute('label') || ''}`
      )
    );
    const hasCarrierOutput = outputs.some((o) =>
      /carrier/i.test(`${o.getAttribute('name') || ''} ${o.getAttribute('label') || ''}`)
    );

    if ((hasPortInputs && (hasRateOutput || hasCarrierOutput)) || (decName.includes('carrier') && hasRateOutput)) {
      return {
        decision: dec,
        table,
        tableName: dec.getAttribute('name') || dec.getAttribute('id') || 'Carrier Selection',
        decisionId: dec.getAttribute('id') || 'Decision_CarrierSelection',
      };
    }
  }

  return { decision: null, table: null, tableName: 'Carrier Selection', decisionId: '' };
}

function appendCarrierSelectionDecisionToDoc(doc: Document): {
  decision: Element;
  table: Element;
  decisionId: string;
  tableName: string;
} {
  const root = doc.documentElement;
  const ns = root.namespaceURI || DMN_NS;
  const decisionId = 'Decision_CarrierSelection';
  const tableName = 'Carrier Selection';

  const decision = doc.createElementNS(ns, 'decision');
  decision.setAttribute('id', decisionId);
  decision.setAttribute('name', tableName);

  const table = doc.createElementNS(ns, 'decisionTable');
  table.setAttribute('id', 'DecisionTable_CarrierSelection');
  table.setAttribute('hitPolicy', 'FIRST');

  const inputDefs = [
    { id: 'Input_CS_POL', exprId: 'InputExpr_CS_POL', label: 'POL', text: 'POL', typeRef: 'string' },
    { id: 'Input_CS_POD', exprId: 'InputExpr_CS_POD', label: 'POD', text: 'POD', typeRef: 'string' },
    {
      id: 'Input_CS_Container',
      exprId: 'InputExpr_CS_Container',
      label: 'ContainerType',
      text: 'ContainerType',
      typeRef: 'string',
    },
  ];

  inputDefs.forEach((def) => {
    const inp = doc.createElementNS(ns, 'input');
    inp.setAttribute('id', def.id);
    inp.setAttribute('label', def.label);
    const expr = doc.createElementNS(ns, 'inputExpression');
    expr.setAttribute('id', def.exprId);
    expr.setAttribute('typeRef', def.typeRef);
    const txt = doc.createElementNS(ns, 'text');
    txt.textContent = def.text;
    expr.appendChild(txt);
    inp.appendChild(expr);
    table.appendChild(inp);
  });

  const outputDefs = [
    { id: 'Output_CS_Carrier', label: 'CarrierName', name: 'CarrierName', typeRef: 'string' },
    { id: 'Output_CS_Transit', label: 'TransitTime', name: 'TransitTime', typeRef: 'integer' },
    { id: 'Output_CS_Rate', label: 'BaseRateUSD', name: 'BaseRateUSD', typeRef: 'integer' },
  ];

  outputDefs.forEach((def) => {
    const out = doc.createElementNS(ns, 'output');
    out.setAttribute('id', def.id);
    out.setAttribute('label', def.label);
    out.setAttribute('name', def.name);
    out.setAttribute('typeRef', def.typeRef);
    table.appendChild(out);
  });

  decision.appendChild(table);

  // Insert <decision> before <dmndi:DMNDI> if present so schema order stays valid
  const dmndiEl = Array.from(root.children).find((c) => c.localName === 'DMNDI');
  if (dmndiEl) {
    root.insertBefore(decision, dmndiEl);
    const diagram = Array.from(dmndiEl.children).find((c) => c.localName === 'DMNDiagram');
    if (diagram) {
      const dmndiNs = dmndiEl.namespaceURI || DMNDI_NS;
      const existingBounds = Array.from(doc.getElementsByTagName('*')).filter(
        (el) => el.localName === 'Bounds'
      );
      let maxRightX = 160;
      let baseY = 100;
      existingBounds.forEach((b) => {
        const x = parseFloat(b.getAttribute('x') || '160');
        const w = parseFloat(b.getAttribute('width') || '180');
        const y = parseFloat(b.getAttribute('y') || '100');
        if (x + w > maxRightX) {
          maxRightX = x + w;
          baseY = y;
        }
      });
      const dcNs = existingBounds[0]?.namespaceURI || root.lookupNamespaceURI('dc') || DC_NS;
      const shape = doc.createElementNS(dmndiNs, 'dmndi:DMNShape');
      shape.setAttribute('id', 'DMNShape_CarrierSelection');
      shape.setAttribute('dmnElementRef', decisionId);
      const bounds = doc.createElementNS(dcNs, 'dc:Bounds');
      bounds.setAttribute('height', '80');
      bounds.setAttribute('width', '180');
      bounds.setAttribute('x', String(Math.round(maxRightX + 60)));
      bounds.setAttribute('y', String(Math.round(baseY)));
      shape.appendChild(bounds);
      diagram.appendChild(shape);
    }
  } else {
    root.appendChild(decision);
  }

  return { decision, table, decisionId, tableName };
}

/**
 * Reads the current Carrier Selection rules from the active DMN XML so the UI
 * can preview existing rules and highlight newly appended FCL quote rules.
 */
export function extractCarrierSelectionRules(dmnXml: string): CarrierSelectionTableSnapshot {
  const empty: CarrierSelectionTableSnapshot = {
    tableFound: false,
    decisionId: '',
    tableName: 'Carrier Selection',
    hitPolicy: 'FIRST',
    rules: [],
  };

  if (!dmnXml || !dmnXml.trim()) return empty;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(dmnXml, 'text/xml');
    if (doc.querySelector('parsererror')) return empty;

    const { table, tableName, decisionId } = findCarrierSelectionDecision(doc);
    if (!table) return empty;

    const inputs = Array.from(table.children).filter((c) => c.localName === 'input');
    const outputs = Array.from(table.children).filter((c) => c.localName === 'output');
    const ruleEls = Array.from(table.children).filter((c) => c.localName === 'rule');

    const findIdx = (els: Element[], regex: RegExp, fallback: number): number => {
      const idx = els.findIndex((el) =>
        regex.test(`${el.getAttribute('name') || ''} ${el.getAttribute('label') || ''} ${el.textContent || ''}`)
      );
      return idx >= 0 ? idx : fallback;
    };

    const polIdx = findIdx(inputs, /\bpol\b|origin/i, 0);
    const podIdx = findIdx(inputs, /\bpod\b|dest/i, 1);
    const sizeIdx = findIdx(inputs, /container|equipment|size/i, 2);

    const carrierIdx = findIdx(outputs, /carrier/i, 0);
    const transitIdx = findIdx(outputs, /transit|days|time/i, 1);
    const rateIdx = findIdx(outputs, /rate|freight|cost|price/i, 2);

    const getCell = (entries: Element[], idx: number): string => {
      const el = entries[idx];
      if (!el) return '-';
      const txt = Array.from(el.children).find((c) => c.localName === 'text');
      return stripFeelQuotes(txt?.textContent || '-');
    };

    const rules: CarrierSelectionRuleSummary[] = ruleEls.map((ruleEl, rIdx) => {
      const inEntries = Array.from(ruleEl.children).filter((c) => c.localName === 'inputEntry');
      const outEntries = Array.from(ruleEl.children).filter((c) => c.localName === 'outputEntry');
      const descEl = Array.from(ruleEl.children).find((c) => c.localName === 'description');
      return {
        id: ruleEl.getAttribute('id') || `rule-${rIdx + 1}`,
        ruleNumber: rIdx + 1,
        pol: getCell(inEntries, polIdx),
        pod: getCell(inEntries, podIdx),
        containerType: getCell(inEntries, sizeIdx),
        carrierName: getCell(outEntries, carrierIdx),
        transitDays: getCell(outEntries, transitIdx),
        baseRateUsd: getCell(outEntries, rateIdx),
        description: (descEl?.textContent || '').trim(),
      };
    });

    return {
      tableFound: true,
      decisionId,
      tableName,
      hitPolicy: table.getAttribute('hitPolicy') || 'UNIQUE',
      rules,
    };
  } catch {
    return empty;
  }
}

/**
 * Pushes a finalized FCL lane quote into the active DMN Carrier Selection table
 * as a brand-new `<rule>` (default `mode: 'append-new'`) or updates an existing
 * matching `(POL, POD, ContainerType)` rule (`mode: 'upsert'`).
 *
 * If the active DMN model does not yet include a Carrier Selection table (for example,
 * when the default Routing & Container Selection DRD is active), a standards-compliant
 * Carrier Selection decision table is cleanly appended to the DRD before adding the rule.
 */
export function upsertCarrierSelectionDmnRule(
  dmnXml: string,
  payload: DmnWritebackPayload
): DmnWritebackResult {
  const writeMode: DmnWritebackMode = payload.mode ?? 'append-new';

  if (!dmnXml || !dmnXml.trim()) {
    return {
      ok: false,
      mode: 'inserted',
      ruleNumber: 0,
      ruleId: '',
      tableName: '',
      decisionId: '',
      createdTable: false,
      updatedXml: dmnXml,
      error: 'DMN XML is empty.',
    };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(dmnXml, 'text/xml');
    if (doc.querySelector('parsererror')) {
      return {
        ok: false,
        mode: 'inserted',
        ruleNumber: 0,
        ruleId: '',
        tableName: '',
        decisionId: '',
        createdTable: false,
        updatedXml: dmnXml,
        error: 'Unable to parse DMN XML.',
      };
    }

    const found = findCarrierSelectionDecision(doc);
    let targetTable = found.table;
    let targetTableName = found.tableName;
    let targetDecisionId = found.decisionId;
    let createdTable = false;

    if (!targetTable) {
      const created = appendCarrierSelectionDecisionToDoc(doc);
      targetTable = created.table;
      targetTableName = created.tableName;
      targetDecisionId = created.decisionId;
      createdTable = true;
    }

    const ns = targetTable.namespaceURI || DMN_NS;
    const inputs = Array.from(targetTable.children).filter((c) => c.localName === 'input');
    const outputs = Array.from(targetTable.children).filter((c) => c.localName === 'output');
    const rules = Array.from(targetTable.children).filter((c) => c.localName === 'rule');

    const mapInputCellValue = (inp: Element): string => {
      const label = `${inp.getAttribute('label') || ''} ${inp.textContent || ''}`.toLowerCase();
      if (label.includes('pol') || label.includes('origin')) return `"${payload.polCode}"`;
      if (label.includes('pod') || label.includes('dest')) return `"${payload.podCode}"`;
      if (label.includes('container') || label.includes('equipment') || label.includes('size')) {
        return `"${payload.containerSize}"`;
      }
      return '-';
    };

    const mapOutputCellValue = (out: Element): string => {
      const key = `${out.getAttribute('name') || ''} ${out.getAttribute('label') || ''}`.toLowerCase();
      if (key.includes('carrier')) return `"${payload.carrierName.replace(/"/g, '').trim() || 'Carrier'}"`;
      if (key.includes('transit') || key.includes('days') || key.includes('time')) {
        return String(Math.max(1, Math.round(payload.transitDays)));
      }
      if (key.includes('rate') || key.includes('freight') || key.includes('cost') || key.includes('price')) {
        return String(Math.max(0, Math.round(payload.baseRateUsd)));
      }
      return '""';
    };

    const desiredInputs = inputs.map(mapInputCellValue);
    const desiredOutputs = outputs.map(mapOutputCellValue);

    const setEntryText = (entry: Element, value: string) => {
      let textNode = Array.from(entry.children).find((c) => c.localName === 'text');
      if (!textNode) {
        textNode = doc.createElementNS(ns, 'text');
        entry.appendChild(textNode);
      }
      textNode.textContent = value;
    };

    const setRuleDescription = (ruleEl: Element, text?: string) => {
      const trimmed = (text || '').trim();
      if (!trimmed) return;
      let descNode = Array.from(ruleEl.children).find((c) => c.localName === 'description');
      if (!descNode) {
        descNode = doc.createElementNS(ns, 'description');
        ruleEl.insertBefore(descNode, ruleEl.firstChild);
      }
      descNode.textContent = trimmed;
    };

    const findMatchingRuleIndex = (): number => {
      for (let rIdx = 0; rIdx < rules.length; rIdx++) {
        const rule = rules[rIdx];
        const inputEntries = Array.from(rule.children).filter((c) => c.localName === 'inputEntry');
        const matchesAllInputs =
          inputEntries.length === desiredInputs.length &&
          inputEntries.every((entry, i) => {
            const textEl = Array.from(entry.children).find((c) => c.localName === 'text');
            const cur = (textEl?.textContent || '').trim().toUpperCase();
            return cur === desiredInputs[i].trim().toUpperCase();
          });
        if (matchesAllInputs) return rIdx;
      }
      return -1;
    };

    const existingRuleIdx = findMatchingRuleIndex();

    if (writeMode === 'upsert' && existingRuleIdx >= 0) {
      const rule = rules[existingRuleIdx];
      const outputEntries = Array.from(rule.children).filter((c) => c.localName === 'outputEntry');
      outputEntries.forEach((entry, i) => {
        if (i < desiredOutputs.length) {
          setEntryText(entry, desiredOutputs[i]);
        }
      });
      setRuleDescription(rule, payload.annotation);

      const serializer = new XMLSerializer();
      return {
        ok: true,
        mode: 'updated',
        ruleNumber: existingRuleIdx + 1,
        ruleId: rule.getAttribute('id') || `DecisionRule_${existingRuleIdx + 1}`,
        tableName: targetTableName,
        decisionId: targetDecisionId,
        createdTable,
        updatedXml: serializer.serializeToString(doc),
      };
    }

    // If appending a rule with overlapping (POL, POD, ContainerType) into a UNIQUE table,
    // adjust hitPolicy to FIRST so DMN evaluation remains valid without UNIQUE_VIOLATION.
    let hitPolicyAdjusted = false;
    if (existingRuleIdx >= 0 && (targetTable.getAttribute('hitPolicy') || 'UNIQUE').toUpperCase() === 'UNIQUE') {
      targetTable.setAttribute('hitPolicy', 'FIRST');
      hitPolicyAdjusted = true;
    }

    // Append a brand-new <rule> with a cryptographically secure random suffix
    const randomBytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(randomBytes);
    const uid = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const ruleId = `DecisionRule_fcl_${uid}`;
    const newRule = doc.createElementNS(ns, 'rule');
    newRule.setAttribute('id', ruleId);

    if (payload.annotation && payload.annotation.trim()) {
      const descNode = doc.createElementNS(ns, 'description');
      descNode.textContent = payload.annotation.trim();
      newRule.appendChild(descNode);
    }

    desiredInputs.forEach((val, idx) => {
      const inputEntry = doc.createElementNS(ns, 'inputEntry');
      inputEntry.setAttribute('id', `UnaryTests_fcl_${uid}_${idx + 1}`);
      setEntryText(inputEntry, val);
      newRule.appendChild(inputEntry);
    });

    desiredOutputs.forEach((val, idx) => {
      const outputEntry = doc.createElementNS(ns, 'outputEntry');
      outputEntry.setAttribute('id', `LiteralExpression_fcl_${uid}_${idx + 1}`);
      setEntryText(outputEntry, val);
      newRule.appendChild(outputEntry);
    });

    targetTable.appendChild(newRule);

    const serializer = new XMLSerializer();
    return {
      ok: true,
      mode: 'inserted',
      ruleNumber: rules.length + 1,
      ruleId,
      tableName: targetTableName,
      decisionId: targetDecisionId,
      createdTable,
      hitPolicyAdjusted,
      updatedXml: serializer.serializeToString(doc),
    };
  } catch (err: any) {
    return {
      ok: false,
      mode: 'inserted',
      ruleNumber: 0,
      ruleId: '',
      tableName: '',
      decisionId: '',
      createdTable: false,
      updatedXml: dmnXml,
      error: err?.message || 'Failed to update DMN XML.',
    };
  }
}

/* ============================================================================
 * 4. MULTI-CARRIER & MULTI-LANE QUOTE COMPARISON
 * ========================================================================== */

export interface SavedFreightQuote {
  id: string;
  label: string;
  polCode: string;
  podCode: string;
  carrierName: string;
  containerSize: FclContainerSize;
  containerCount: number;
  totalTeu: number;
  baseOceanPerBox: number;
  bunkerPerBox: number;
  totalLandedUsd: number;
  costPerTeuUsd: number;
  transitDays: number;
  /** Estimated or Monte Carlo simulated SLA on-time reliability percentage (0–100) */
  slaOnTimePct: number;
  p90DdExposureUsd: number;
  incoterm: Incoterm2020Code;
  /** Optional IMO vessel class & fuel profile for EEOI / CII carbon evaluation */
  vesselClass?: ImoVesselClassId;
  fuelType?: ImoFuelTypeId;
  cargoTonnesPerTeu?: number;
  savedAt: number;
}

export const MAX_MATRIX_COMPARISON_QUOTES = 3;

export type QuoteTradeoffPriority = 'cost' | 'balanced' | 'reliability' | 'sustainability';

export interface EvaluatedComparisonQuote {
  quote: SavedFreightQuote;
  /** Effective Monte Carlo SLA on-time probability (0-100%) evaluated against active SLA target */
  monteCarloSlaPct: number;
  slaSource: 'monte-carlo-live' | 'analytical-estimate';
  slaTargetDays: number;
  expectedP50Days: number;
  expectedP90Days: number;
  /** Days of buffer between P90 arrival and contractual SLA target (negative = breaches SLA at P90) */
  slaP90BufferDays: number;
  riskAdjustedLandedUsd: number;
  riskAdjustedCostPerTeuUsd: number;
  costDeltaVsBestTeu: number;
  riskAdjDeltaVsBestTeu: number;
  slaDeltaVsBestPct: number;
  /** Additional $/TEU required per +1 percentage point of SLA reliability over the lowest-cost quote */
  marginalUsdPerSlaPoint: number | null;
  /** IMO-compliant EEOI & CII carbon emission metrics */
  carbon: ImoCarbonMetrics;
  isLowestCarbonPerTeu: boolean;
  isBestEeoi: boolean;
  co2DeltaVsBestKgPerTeu: number;
  co2SavingsVsWorstTonnes: number;
  /** Marginal abatement cost ($/tCO2 avoided) relative to the highest-emitting quote in the matrix */
  carbonAbatementUsdPerTonne: number | null;
  isLowestCostPerTeu: boolean;
  isLowestRiskAdjPerTeu: boolean;
  isHighestSla: boolean;
  isParetoOptimal: boolean;
  isRecommended: boolean;
}

const SAVED_QUOTES_STORAGE_KEY = 'seaflow-fcl-saved-quotes-v1';

export const MAJOR_OCEAN_CARRIERS = [
  'MSC',
  'CMA CGM',
  'Maersk',
  'Hapag-Lloyd',
  'COSCO',
  'ONE',
  'Evergreen',
];

export function loadSavedFreightQuotes(): SavedFreightQuote[] {
  if (typeof window === 'undefined') return createSampleCarrierBenchmarkQuotes();
  try {
    const raw = window.localStorage.getItem(SAVED_QUOTES_STORAGE_KEY);
    if (raw === null) {
      return createSampleCarrierBenchmarkQuotes();
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return createSampleCarrierBenchmarkQuotes();
  }
}

export function persistSavedFreightQuotes(quotes: SavedFreightQuote[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_QUOTES_STORAGE_KEY, JSON.stringify(quotes.slice(0, 6)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createSampleCarrierBenchmarkQuotes(): SavedFreightQuote[] {
  const now = Date.now();
  return [
    {
      id: 'sample-msc-esbcn',
      label: 'MSC · CNSHA → ESBCN',
      polCode: 'CNSHA',
      podCode: 'ESBCN',
      carrierName: 'MSC',
      containerSize: '40HC',
      containerCount: 2,
      totalTeu: 4,
      baseOceanPerBox: 3120,
      bunkerPerBox: 841,
      totalLandedUsd: 11100,
      costPerTeuUsd: 2775,
      transitDays: 33,
      slaOnTimePct: 74.2,
      p90DdExposureUsd: 1480,
      incoterm: 'CIF',
      vesselClass: 'NEO_PANAMAX_14K',
      fuelType: 'VLSFO',
      cargoTonnesPerTeu: 11.5,
      savedAt: now - 3000,
    },
    {
      id: 'sample-cmacgm-esbcn',
      label: 'CMA CGM · CNSHA → ESBCN',
      polCode: 'CNSHA',
      podCode: 'ESBCN',
      carrierName: 'CMA CGM',
      containerSize: '40HC',
      containerCount: 2,
      totalTeu: 4,
      baseOceanPerBox: 3380,
      bunkerPerBox: 825,
      totalLandedUsd: 11580,
      costPerTeuUsd: 2895,
      transitDays: 29,
      slaOnTimePct: 86.8,
      p90DdExposureUsd: 1090,
      incoterm: 'CIF',
      vesselClass: 'ULCV_24K',
      fuelType: 'LNG',
      cargoTonnesPerTeu: 11.5,
      savedAt: now - 2000,
    },
    {
      id: 'sample-maersk-nlrtm',
      label: 'Maersk · SGSIN → NLRTM',
      polCode: 'SGSIN',
      podCode: 'NLRTM',
      carrierName: 'Maersk',
      containerSize: '40HC',
      containerCount: 2,
      totalTeu: 4,
      baseOceanPerBox: 3650,
      bunkerPerBox: 790,
      totalLandedUsd: 12120,
      costPerTeuUsd: 3030,
      transitDays: 26,
      slaOnTimePct: 92.4,
      p90DdExposureUsd: 840,
      incoterm: 'FOB',
      vesselClass: 'NEO_PANAMAX_14K',
      fuelType: 'GREEN_METHANOL',
      cargoTonnesPerTeu: 11.5,
      savedAt: now - 1000,
    },
  ];
}

/**
 * Standard normal cumulative distribution approximation (Abramowitz & Stegun).
 */
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const prob =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - prob : prob;
}

/**
 * Estimates a lane's SLA on-time probability when live Monte Carlo has not yet been executed,
 * or shifts the live Monte Carlo empirical distribution by the carrier's ocean transit delta.
 */
export function estimateSlaOnTimeProbability(
  transitDays: number,
  slaTargetDays = 45,
  liveMonteCarloOnTimePct?: number | null,
  monteCarloResult?: FclMonteCarloResult | null,
  monteCarloConfig?: FclMonteCarloConfig | null
): number {
  if (monteCarloResult && monteCarloResult.samplesCount > 0 && monteCarloResult.bins.length > 0) {
    const baselineOcean =
      monteCarloConfig?.baseOceanTransitDays ??
      Math.max(10, monteCarloResult.deterministicBaselineDays - 7.5);
    const transitDelta = transitDays - baselineOcean;
    const effectiveTarget = monteCarloResult.slaTargetDays || slaTargetDays;

    let onTimeCount = 0;
    let totalCount = 0;
    for (const bin of monteCarloResult.bins) {
      totalCount += bin.count;
      const shiftedMin = bin.minDay + transitDelta;
      const shiftedMax = bin.maxDay + transitDelta;
      if (shiftedMax <= effectiveTarget) {
        onTimeCount += bin.count;
      } else if (shiftedMin < effectiveTarget && shiftedMax > shiftedMin) {
        const fraction = (effectiveTarget - shiftedMin) / (shiftedMax - shiftedMin);
        onTimeCount += bin.count * Math.max(0, Math.min(1, fraction));
      }
    }

    if (totalCount > 0) {
      const pct = (onTimeCount / totalCount) * 100;
      return Number(Math.max(2, Math.min(99.5, pct)).toFixed(1));
    }
  }

  if (
    typeof liveMonteCarloOnTimePct === 'number' &&
    Number.isFinite(liveMonteCarloOnTimePct) &&
    !monteCarloConfig
  ) {
    return Number(Math.max(5, Math.min(99.5, liveMonteCarloOnTimePct)).toFixed(1));
  }

  const landside = monteCarloConfig?.landsideHandlingDays ?? 7.5;
  const enabledBottlenecks = monteCarloConfig
    ? monteCarloConfig.bottlenecks.filter((b) => b.enabled)
    : [];

  let expectedBottleneckDelay = 4.2;
  let variance = 14.5;
  if (enabledBottlenecks.length > 0) {
    expectedBottleneckDelay = 0;
    const vol = monteCarloConfig?.voyageVolatilityDays ?? 2.0;
    variance = vol * vol;
    for (const b of enabledBottlenecks) {
      const p = Math.max(0, Math.min(100, b.probabilityPct)) / 100;
      const min = Math.max(0, b.minDelayDays);
      const max = Math.max(min, b.maxDelayDays);
      const mode = Math.max(min, Math.min(max, b.modeDelayDays));
      const condMean = (min + 4 * mode + max) / 6;
      const condSd = Math.max(0.25, (max - min) / 5.5);
      expectedBottleneckDelay += p * condMean;
      variance += p * (condSd * condSd) + p * (1 - p) * (condMean * condMean);
    }
  }

  const expectedMean = transitDays + landside + expectedBottleneckDelay;
  const stdDev = Math.max(2.0, Math.sqrt(variance));
  const z = (slaTargetDays - expectedMean) / stdDev;
  const pct = normalCdf(z) * 100;
  return Number(Math.max(5, Math.min(99.2, pct)).toFixed(1));
}

/**
 * Evaluates up to 3 carrier quotes side-by-side on landed cost per TEU, risk-adjusted
 * cost per TEU (including P90 D&D), and live Monte Carlo SLA on-time reliability.
 */
export function evaluateQuotesForComparisonMatrix(
  quotes: SavedFreightQuote[],
  monteCarloResult?: FclMonteCarloResult | null,
  monteCarloConfig?: FclMonteCarloConfig | null,
  priority: QuoteTradeoffPriority = 'balanced'
): EvaluatedComparisonQuote[] {
  const limited = quotes.slice(0, MAX_MATRIX_COMPARISON_QUOTES);
  if (limited.length === 0) return [];

  const hasLiveMc = Boolean(monteCarloResult && monteCarloResult.samplesCount > 0);
  const slaTargetDays =
    monteCarloResult?.slaTargetDays ?? monteCarloConfig?.slaTargetDays ?? 45;
  const landside = monteCarloConfig?.landsideHandlingDays ?? 7.5;
  const baselineOcean =
    monteCarloConfig?.baseOceanTransitDays ??
    (monteCarloResult ? Math.max(10, monteCarloResult.deterministicBaselineDays - landside) : 31);

  const prelim = limited.map((quote) => {
    const monteCarloSlaPct = estimateSlaOnTimeProbability(
      quote.transitDays,
      slaTargetDays,
      monteCarloResult?.onTimePercentage,
      monteCarloResult,
      monteCarloConfig
    );

    let expectedP50Days: number;
    let expectedP90Days: number;

    if (hasLiveMc && monteCarloResult) {
      const transitDelta = quote.transitDays - baselineOcean;
      expectedP50Days = Number(Math.max(quote.transitDays, monteCarloResult.p50 + transitDelta).toFixed(1));
      expectedP90Days = Number(
        Math.max(expectedP50Days + 1, monteCarloResult.p90 + transitDelta).toFixed(1)
      );
    } else {
      const enabled = monteCarloConfig?.bottlenecks.filter((b) => b.enabled) ?? [];
      const expectedDelay =
        enabled.length > 0
          ? enabled.reduce((sum, b) => {
              const p = Math.max(0, Math.min(100, b.probabilityPct)) / 100;
              const mean = (b.minDelayDays + 4 * b.modeDelayDays + b.maxDelayDays) / 6;
              return sum + p * mean;
            }, 0)
          : 4.2;
      expectedP50Days = Number((quote.transitDays + landside + expectedDelay * 0.85).toFixed(1));
      expectedP90Days = Number((quote.transitDays + landside + expectedDelay * 2.05).toFixed(1));
    }

    const riskAdjustedLandedUsd = quote.totalLandedUsd + quote.p90DdExposureUsd;
    const riskAdjustedCostPerTeuUsd = Math.round(
      riskAdjustedLandedUsd / Math.max(1, quote.totalTeu)
    );

    const defaultProfile = getDefaultCarrierCarbonProfile(quote.carrierName);
    const carbon = calculateImoCarbonMetrics({
      polCode: quote.polCode,
      podCode: quote.podCode,
      containerSize: quote.containerSize,
      containerCount: quote.containerCount,
      transitDays: quote.transitDays,
      vesselClass: quote.vesselClass ?? defaultProfile.vesselClass,
      fuelType: quote.fuelType ?? defaultProfile.fuelType,
      cargoTonnesPerTeu: quote.cargoTonnesPerTeu ?? 11.5,
      reportingYear: 2026,
    });

    return {
      quote,
      monteCarloSlaPct,
      slaSource: (hasLiveMc ? 'monte-carlo-live' : 'analytical-estimate') as
        | 'monte-carlo-live'
        | 'analytical-estimate',
      slaTargetDays,
      expectedP50Days,
      expectedP90Days,
      slaP90BufferDays: Number((slaTargetDays - expectedP90Days).toFixed(1)),
      riskAdjustedLandedUsd,
      riskAdjustedCostPerTeuUsd,
      carbon,
    };
  });

  const minCostTeu = Math.min(...prelim.map((p) => p.quote.costPerTeuUsd));
  const maxCostTeu = Math.max(...prelim.map((p) => p.quote.costPerTeuUsd));
  const minRiskAdjTeu = Math.min(...prelim.map((p) => p.riskAdjustedCostPerTeuUsd));
  const maxSlaPct = Math.max(...prelim.map((p) => p.monteCarloSlaPct));
  const minSlaPct = Math.min(...prelim.map((p) => p.monteCarloSlaPct));
  const minCo2PerTeu = Math.min(...prelim.map((p) => p.carbon.co2KgPerTeu));
  const maxCo2PerTeu = Math.max(...prelim.map((p) => p.carbon.co2KgPerTeu));
  const minEeoi = Math.min(...prelim.map((p) => p.carbon.eeoiGCo2PerTonneNm));

  const lowestCostQuote = prelim.reduce((best, item) =>
    item.quote.costPerTeuUsd < best.quote.costPerTeuUsd ? item : best
  );
  const highestCarbonQuote = prelim.reduce((worst, item) =>
    item.carbon.totalCo2Tonnes > worst.carbon.totalCo2Tonnes ? item : worst
  );

  // Multi-objective Pareto optimality across Cost/TEU, Monte Carlo SLA %, and Carbon/TEU
  const withPareto = prelim.map((item) => {
    const isDominated = prelim.some(
      (other) =>
        other.quote.id !== item.quote.id &&
        other.quote.costPerTeuUsd <= item.quote.costPerTeuUsd &&
        other.monteCarloSlaPct >= item.monteCarloSlaPct &&
        other.carbon.co2KgPerTeu <= item.carbon.co2KgPerTeu &&
        (other.quote.costPerTeuUsd < item.quote.costPerTeuUsd ||
          other.monteCarloSlaPct > item.monteCarloSlaPct ||
          other.carbon.co2KgPerTeu < item.carbon.co2KgPerTeu)
    );

    const costDiff = item.quote.costPerTeuUsd - lowestCostQuote.quote.costPerTeuUsd;
    const slaGain = item.monteCarloSlaPct - lowestCostQuote.monteCarloSlaPct;
    const marginalUsdPerSlaPoint =
      costDiff > 0 && slaGain > 0.2 ? Math.round(costDiff / slaGain) : null;

    const co2SavingsVsWorstTonnes = Number(
      Math.max(0, highestCarbonQuote.carbon.totalCo2Tonnes - item.carbon.totalCo2Tonnes).toFixed(2)
    );
    const totalCostDiffVsWorstCarbon =
      item.quote.totalLandedUsd - highestCarbonQuote.quote.totalLandedUsd;
    const carbonAbatementUsdPerTonne =
      co2SavingsVsWorstTonnes >= 0.05
        ? Math.round(totalCostDiffVsWorstCarbon / co2SavingsVsWorstTonnes)
        : null;

    // Normalized multi-objective utility strictly for highlighting the recommended column under user priority
    const costRange = Math.max(1, maxCostTeu - minCostTeu);
    const slaRange = Math.max(1, maxSlaPct - minSlaPct);
    const co2Range = Math.max(1, maxCo2PerTeu - minCo2PerTeu);
    const normCost =
      maxCostTeu === minCostTeu ? 1 : 1 - (item.quote.costPerTeuUsd - minCostTeu) / costRange;
    const normSla =
      maxSlaPct === minSlaPct ? 1 : (item.monteCarloSlaPct - minSlaPct) / slaRange;
    const normCarbon =
      maxCo2PerTeu === minCo2PerTeu
        ? 1
        : 1 - (item.carbon.co2KgPerTeu - minCo2PerTeu) / co2Range;

    const weights =
      priority === 'cost'
        ? { cost: 0.72, sla: 0.18, carbon: 0.1 }
        : priority === 'reliability'
        ? { cost: 0.18, sla: 0.72, carbon: 0.1 }
        : priority === 'sustainability'
        ? { cost: 0.22, sla: 0.13, carbon: 0.65 }
        : { cost: 0.4, sla: 0.35, carbon: 0.25 };

    const utility =
      normCost * weights.cost + normSla * weights.sla + normCarbon * weights.carbon;

    return {
      ...item,
      costDeltaVsBestTeu: item.quote.costPerTeuUsd - minCostTeu,
      riskAdjDeltaVsBestTeu: item.riskAdjustedCostPerTeuUsd - minRiskAdjTeu,
      slaDeltaVsBestPct: Number((item.monteCarloSlaPct - maxSlaPct).toFixed(1)),
      marginalUsdPerSlaPoint,
      isLowestCarbonPerTeu: item.carbon.co2KgPerTeu === minCo2PerTeu,
      isBestEeoi: item.carbon.eeoiGCo2PerTonneNm === minEeoi,
      co2DeltaVsBestKgPerTeu: item.carbon.co2KgPerTeu - minCo2PerTeu,
      co2SavingsVsWorstTonnes,
      carbonAbatementUsdPerTonne,
      isLowestCostPerTeu: item.quote.costPerTeuUsd === minCostTeu,
      isLowestRiskAdjPerTeu: item.riskAdjustedCostPerTeuUsd === minRiskAdjTeu,
      isHighestSla: item.monteCarloSlaPct === maxSlaPct,
      isParetoOptimal: !isDominated,
      utility,
    };
  });

  let recommendedId = withPareto[0].quote.id;
  if (withPareto.length > 1) {
    const winner = withPareto.reduce((best, cur) => (cur.utility > best.utility ? cur : best));
    recommendedId = winner.quote.id;
  }

  return withPareto.map(({ utility: _utility, ...rest }) => ({
    ...rest,
    isRecommended: rest.quote.id === recommendedId,
  }));
}

