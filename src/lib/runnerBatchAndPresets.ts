/**
 * @fileoverview Scenario Presets (built-in + localStorage custom presets) and CSV Batch
 * Evaluation Engine for the Form → DMN → BPMN Simulation Runner.
 */

import {
  evaluateDmnDecisionTable,
  type DmnDecisionTableDef,
} from './dmn/dmnEvaluator';
import {
  calculateFclLandedCost,
  createDefaultFclRateInputs,
  lookupDmnOceanRate,
  type FclContainerSize,
} from './fclFreightCalculator';
import {
  HS_TARIFF_PRESETS,
  DESTINATION_TAX_PRESETS,
  inferDestinationTaxPresetId,
  calculateCustomsAndVat,
} from './multiModeCustomsCalculator';

export interface RunnerScenarioPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  polCode: string;
  podCode: string;
  containerType: '20DC' | '40DC' | '40HC';
  incoterm: string;
  weightKg: number;
  cargoVolumeCbm: number;
  isHazardous: boolean;
  commercialInvoiceUsd: number;
  hsCode: string;
  shipperName?: string;
  consigneeName?: string;
}

export const BUILT_IN_RUNNER_PRESETS: RunnerScenarioPreset[] = [
  {
    id: 'preset-asia-rtm-std',
    name: "Shanghai → Rotterdam 40'HC Auto Parts",
    builtIn: true,
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    containerType: '40HC',
    incoterm: 'CIF',
    weightKg: 18500,
    cargoVolumeCbm: 58,
    isHazardous: false,
    commercialInvoiceUsd: 84000,
    hsCode: '8708.99',
    shipperName: 'Yangtze Automotive Precision Ltd.',
    consigneeName: 'EuroDrive Logistics B.V.',
  },
  {
    id: 'preset-szx-nyc-dg',
    name: "Shenzhen → New York 40'DC Hazmat Battery",
    builtIn: true,
    polCode: 'CNSZX',
    podCode: 'USNYC',
    containerType: '40DC',
    incoterm: 'FOB',
    weightKg: 21200,
    cargoVolumeCbm: 48,
    isHazardous: true,
    commercialInvoiceUsd: 165000,
    hsCode: '8507.60',
    shipperName: 'Pearl River Energy Systems Co.',
    consigneeName: 'Atlantic Grid Storage Inc.',
  },
  {
    id: 'preset-sha-bcn-elec',
    name: "Shanghai → Barcelona 20'DC Electronics",
    builtIn: true,
    polCode: 'CNSHA',
    podCode: 'ESBCN',
    containerType: '20DC',
    incoterm: 'CIF',
    weightKg: 11400,
    cargoVolumeCbm: 26,
    isHazardous: false,
    commercialInvoiceUsd: 128000,
    hsCode: '8471.30',
    shipperName: 'EastSea Microelectronics Ltd.',
    consigneeName: 'Iberia Tech Distribuciones S.L.',
  },
  {
    id: 'preset-sin-ham-ind',
    name: "Singapore → Hamburg 40'HC Machinery",
    builtIn: true,
    polCode: 'SGSIN',
    podCode: 'DEHAM',
    containerType: '40HC',
    incoterm: 'DDP',
    weightKg: 23800,
    cargoVolumeCbm: 64,
    isHazardous: false,
    commercialInvoiceUsd: 210000,
    hsCode: '8481.80',
    shipperName: 'Straits Precision Hydraulics Pte.',
    consigneeName: 'NordWerk Industrie GmbH',
  },
];

const CUSTOM_PRESETS_KEY = 'seaflow-runner-presets-v1';

export function loadCustomRunnerPresets(): RunnerScenarioPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomRunnerPreset(preset: RunnerScenarioPreset): RunnerScenarioPreset[] {
  const existing = loadCustomRunnerPresets().filter((p) => p.id !== preset.id);
  const next = [{ ...preset, builtIn: false }, ...existing].slice(0, 15);
  try {
    window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function deleteCustomRunnerPreset(id: string): RunnerScenarioPreset[] {
  const next = loadCustomRunnerPresets().filter((p) => p.id !== id);
  try {
    window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export interface BatchShipmentRow {
  gsid: string;
  pol: string;
  pod: string;
  containerType: '20DC' | '40DC' | '40HC';
  volumeCbm: number;
  weightKg: number;
  isHazardous: boolean;
  invoiceUsd: number;
  hsCode: string;
}

export interface EvaluatedBatchRow extends BatchShipmentRow {
  carrier: string;
  routingPath: string;
  matchedRuleNumber?: number;
  status: 'MATCHED' | 'FALLBACK';
  oceanFreightUsd: number;
  customsDutyVatUsd: number;
  allInUsd: number;
}

export interface BatchEvaluationSummary {
  rows: EvaluatedBatchRow[];
  totalShipments: number;
  matchedCount: number;
  fallbackCount: number;
  totalAllInUsd: number;
  avgAllInUsd: number;
  carrierCounts: Array<{ carrier: string; count: number; sharePct: number }>;
}

export const SAMPLE_BATCH_CSV = [
  'GSID,POL,POD,Container_Type,CargoVolumeCBM,CargoWeightKg,IsHazardous,CommercialInvoiceUSD,HSCode',
  'SHP-26-1001,CNSHA,NLRTM,40HC,58,18500,false,84000,8708.99',
  'SHP-26-1002,CNSZX,USNYC,40DC,48,21200,true,165000,8507.60',
  'SHP-26-1003,CNSHA,ESBCN,20DC,25,11200,false,125000,8471.30',
  'SHP-26-1004,SGSIN,DEHAM,40HC,64,23400,false,210000,8481.80',
  'SHP-26-1005,CNSHA,USLAX,40HC,62,19100,false,96000,6109.10',
  'SHP-26-1006,CNSZX,NLRTM,20DC,22,14800,true,72000,8507.60',
  'SHP-26-1007,SGSIN,ESBCN,40DC,52,17600,false,118000,8708.99',
  'SHP-26-1008,CNSHA,DEHAM,40HC,68,24100,false,142000,8471.30',
  'SHP-26-1009,CNSZX,USLAX,20DC,19,9800,false,54000,6109.10',
  'SHP-26-1010,SGSIN,USNYC,40HC,61,20500,true,189000,8507.60',
].join('\n');

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function portToRegion(portCode: string): string {
  const code = String(portCode || '').toUpperCase();
  if (/(CN|SG|JP|KR|TW|HK|VN|MY|TH|IN)/.test(code)) return 'Asia';
  if (/(EU|NL|DE|ES|FR|GB|BE|IT)/.test(code)) return 'Europe';
  if (/(US|CA|MX)/.test(code)) return 'North America';
  return 'Asia';
}

function normalizeBatchContainer(raw: string): '20DC' | '40DC' | '40HC' {
  const u = (raw || '').toUpperCase();
  if (u.includes('40HC') || u.includes('HC')) return '40HC';
  if (u.includes('40')) return '40DC';
  return '20DC';
}

export function parseShipmentBatchCsv(csvText: string): BatchShipmentRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idxOf = (patterns: string[], fallbackIdx: number) => {
    const found = header.findIndex((h) => patterns.some((p) => h.includes(p)));
    return found >= 0 ? found : fallbackIdx;
  };

  const iGsid = idxOf(['gsid', 'id', 'ref', 'shipment'], 0);
  const iPol = idxOf(['pol', 'origin'], 1);
  const iPod = idxOf(['pod', 'dest'], 2);
  const iCont = idxOf(['container', 'equip'], 3);
  const iVol = idxOf(['volume', 'cbm'], 4);
  const iWt = idxOf(['weight', 'kg'], 5);
  const iHaz = idxOf(['hazard', 'dg', 'imdg'], 6);
  const iInv = idxOf(['invoice', 'value', 'usd'], 7);
  const iHs = idxOf(['hs', 'tariff'], 8);

  const rows: BatchShipmentRow[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r]);
    if (cols.length < 3) continue;
    const rawHaz = (cols[iHaz] || '').toLowerCase();
    rows.push({
      gsid: cols[iGsid] || `ROW-${r}`,
      pol: (cols[iPol] || 'CNSHA').toUpperCase(),
      pod: (cols[iPod] || 'NLRTM').toUpperCase(),
      containerType: normalizeBatchContainer(cols[iCont] || '40HC'),
      volumeCbm: Math.max(1, Number(cols[iVol]) || 40),
      weightKg: Math.max(100, Number(cols[iWt]) || 16000),
      isHazardous: rawHaz === 'true' || rawHaz === 'yes' || rawHaz === '1',
      invoiceUsd: Math.max(1000, Number(cols[iInv]) || 65000),
      hsCode: cols[iHs] || '8708.99',
    });
  }
  return rows;
}

export function evaluateShipmentBatch(
  rows: BatchShipmentRow[],
  activeTable: DmnDecisionTableDef | null,
  dmnXmlText: string
): BatchEvaluationSummary {
  const evaluated: EvaluatedBatchRow[] = rows.map((row) => {
    const originRegion = portToRegion(row.pol);
    const destRegion = portToRegion(row.pod);

    let carrier = 'Maersk (Fallback)';
    let routingPath = `${row.pol} → ${row.pod}`;
    let matchedRuleNumber: number | undefined;
    let status: 'MATCHED' | 'FALLBACK' = 'FALLBACK';

    if (activeTable) {
      const inputs: Record<string, any> = {};
      for (const inp of activeTable.inputs) {
        const expr = `${inp.expression} ${inp.label}`.toLowerCase();
        if (expr.includes('origin') && expr.includes('region')) inputs[inp.id] = originRegion;
        else if (expr.includes('dest') && expr.includes('region')) inputs[inp.id] = destRegion;
        else if (expr.includes('pol') || expr.includes('origin')) {
          inputs[inp.id] = inp.allowedValues.includes(originRegion) ? originRegion : row.pol;
        } else if (expr.includes('pod') || expr.includes('dest')) {
          inputs[inp.id] = inp.allowedValues.includes(destRegion) ? destRegion : row.pod;
        } else if (expr.includes('volume') || expr.includes('cbm')) inputs[inp.id] = row.volumeCbm;
        else if (expr.includes('weight') || expr.includes('kg')) inputs[inp.id] = row.weightKg;
        else if (expr.includes('hazard') || expr.includes('dg') || inp.typeRef === 'boolean') {
          inputs[inp.id] = row.isHazardous ? 'true' : 'false';
        } else if (expr.includes('container') || expr.includes('equip')) {
          inputs[inp.id] = row.containerType;
        } else if (expr.includes('value') || expr.includes('invoice')) {
          inputs[inp.id] = row.invoiceUsd;
        } else {
          inputs[inp.id] = inp.allowedValues[0] || 'Standard';
        }
      }

      const evalRes = evaluateDmnDecisionTable(activeTable, inputs);
      if (evalRes.status === 'SUCCESS' && evalRes.matchedRules.length > 0) {
        status = 'MATCHED';
        matchedRuleNumber = evalRes.matchedRules[0].rule.ruleNumber;
        const outputs = evalRes.calculatedOutputs || {};
        for (const [k, v] of Object.entries(outputs)) {
          const kl = k.toLowerCase();
          const sv = Array.isArray(v) ? String(v[0]) : String(v ?? '');
          if (/(carrier|line|provider|vendor)/.test(kl) && sv.trim()) carrier = sv;
          if (/(route|routing|corridor|lane)/.test(kl) && sv.trim()) routingPath = sv;
        }
      }
    }

    const size: FclContainerSize = row.containerType;
    const baseInputs = createDefaultFclRateInputs(row.pol, row.pod, size, 1, dmnXmlText);
    const dmnRate = lookupDmnOceanRate(dmnXmlText, row.pol, row.pod, size);
    const fcl = calculateFclLandedCost({
      ...baseInputs,
      containerSize: size,
      baseOceanRateUsd: dmnRate.matched && dmnRate.baseRateUsd ? dmnRate.baseRateUsd : baseInputs.baseOceanRateUsd,
      declaredCargoValueUsd: row.invoiceUsd,
    });

    const hsPreset = HS_TARIFF_PRESETS.find((h) => h.code === row.hsCode) || HS_TARIFF_PRESETS[2];
    const taxPresetId = inferDestinationTaxPresetId(row.pod);
    const taxPreset = DESTINATION_TAX_PRESETS.find((t) => t.id === taxPresetId) || DESTINATION_TAX_PRESETS[0];

    const customs = calculateCustomsAndVat({
      enabled: true,
      hsCode: hsPreset.code,
      hsDescription: hsPreset.description,
      commercialInvoiceUsd: row.invoiceUsd,
      dutyRatePercent: hsPreset.defaultDutyRatePercent,
      vatRatePercent: taxPreset.vatRatePercent,
      destinationTaxPresetId: taxPreset.id,
      customsBrokerageUsd: taxPreset.defaultBrokerageUsd,
      freightCostUsd: fcl.totalLandedUsd,
      insuranceCostUsd: fcl.insuranceTotal,
      transportMode: 'fcl',
    });

    const allInUsd = fcl.totalLandedUsd + customs.totalCustomsAndTaxUsd;

    return {
      ...row,
      carrier,
      routingPath,
      matchedRuleNumber,
      status,
      oceanFreightUsd: fcl.totalLandedUsd,
      customsDutyVatUsd: customs.totalCustomsAndTaxUsd,
      allInUsd,
    };
  });

  const matchedCount = evaluated.filter((r) => r.status === 'MATCHED').length;
  const fallbackCount = evaluated.length - matchedCount;
  const totalAllInUsd = evaluated.reduce((s, r) => s + r.allInUsd, 0);
  const avgAllInUsd = evaluated.length > 0 ? totalAllInUsd / evaluated.length : 0;

  const carrierMap = new Map<string, number>();
  evaluated.forEach((r) => carrierMap.set(r.carrier, (carrierMap.get(r.carrier) || 0) + 1));
  const carrierCounts = Array.from(carrierMap.entries())
    .map(([carrier, count]) => ({
      carrier,
      count,
      sharePct: evaluated.length > 0 ? (count / evaluated.length) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    rows: evaluated,
    totalShipments: evaluated.length,
    matchedCount,
    fallbackCount,
    totalAllInUsd,
    avgAllInUsd,
    carrierCounts,
  };
}

export function downloadBatchResultsCsv(rows: EvaluatedBatchRow[]): void {
  const header = [
    'GSID',
    'POL',
    'POD',
    'Container_Type',
    'Volume_CBM',
    'Weight_Kg',
    'Hazardous',
    'Invoice_USD',
    'HS_Code',
    'DMN_Status',
    'Matched_Rule',
    'Selected_Carrier',
    'Routing_Path',
    'Ocean_Freight_USD',
    'Customs_Duty_VAT_USD',
    'All_In_Delivered_USD',
  ];
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.gsid,
        r.pol,
        r.pod,
        r.containerType,
        r.volumeCbm,
        r.weightKg,
        r.isHazardous,
        r.invoiceUsd,
        r.hsCode,
        r.status,
        r.matchedRuleNumber ?? '',
        `"${r.carrier.replace(/"/g, '""')}"`,
        `"${r.routingPath.replace(/"/g, '""')}"`,
        r.oceanFreightUsd.toFixed(2),
        r.customsDutyVatUsd.toFixed(2),
        r.allInUsd.toFixed(2),
      ].join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `DMN_Batch_Evaluation_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
