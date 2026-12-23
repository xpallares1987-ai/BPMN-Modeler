/**
 * @fileoverview Compiles live FCL Landed Cost breakdowns, IMO EEOI / CII carbon emission
 * ratings, and DMN decision audit trails into a boardroom-ready multi-section Executive Summary PDF.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { VersionSnapshot } from './storage';
import {
  calculateFclLandedCost,
  createDefaultFclRateInputs,
  formatUsd,
  type FclLandedCostBreakdown,
  type FclRateInputs,
} from './fclFreightCalculator';
import {
  calculateDemurrageDetentionRisk,
  calculateIncotermSplit,
  createDefaultDdConfig,
  evaluateQuotesForComparisonMatrix,
  loadSavedFreightQuotes,
  type DemurrageDetentionConfig,
  type EvaluatedComparisonQuote,
  type Incoterm2020Code,
  type IncotermResponsibilityBreakdown,
} from './fclFreightAnalytics';
import {
  calculateImoCarbonMetrics,
  type ImoCarbonMetrics,
  type ImoFuelTypeId,
  type ImoVesselClassId,
} from './imoCarbonCalculator';
import { getInitialFclMonteCarloConfig } from './fclMonteCarloConfig';
import {
  evaluateDmnDecisionTable,
  parseDmnDecisionTables,
  type DmnDecisionTableDef,
  type DmnEvaluationSummary,
} from './dmn/dmnEvaluator';

const ACTIVE_FCL_SNAPSHOT_KEY = 'seaflow-fcl-active-executive-snapshot-v1';

export interface ActiveFclExecutiveSnapshot {
  inputs: FclRateInputs;
  carrierName: string;
  transitDays: number;
  incoterm: Incoterm2020Code;
  vesselClass: ImoVesselClassId;
  fuelType: ImoFuelTypeId;
  ddConfig: DemurrageDetentionConfig;
  updatedAt: number;
}

export function persistActiveFclExecutiveSnapshot(snapshot: ActiveFclExecutiveSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_FCL_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveFclExecutiveSnapshot(dmnXml?: string): ActiveFclExecutiveSnapshot {
  const fallback: ActiveFclExecutiveSnapshot = {
    inputs: createDefaultFclRateInputs('CNSHA', 'ESBCN', '40HC', 2, dmnXml),
    carrierName: 'MSC',
    transitDays: 32,
    incoterm: 'CIF',
    vesselClass: 'NEO_PANAMAX_14K',
    fuelType: 'VLSFO',
    ddConfig: createDefaultDdConfig(),
    updatedAt: Date.now(),
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(ACTIVE_FCL_SNAPSHOT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ActiveFclExecutiveSnapshot>;
    if (!parsed || !parsed.inputs) return fallback;
    return {
      inputs: { ...fallback.inputs, ...parsed.inputs },
      carrierName: parsed.carrierName || fallback.carrierName,
      transitDays:
        typeof parsed.transitDays === 'number' && parsed.transitDays > 0
          ? parsed.transitDays
          : fallback.transitDays,
      incoterm: parsed.incoterm || fallback.incoterm,
      vesselClass: parsed.vesselClass || fallback.vesselClass,
      fuelType: parsed.fuelType || fallback.fuelType,
      ddConfig: parsed.ddConfig ? { ...fallback.ddConfig, ...parsed.ddConfig } : fallback.ddConfig,
      updatedAt: parsed.updatedAt || Date.now(),
    };
  } catch {
    return fallback;
  }
}

export interface DmnAuditVerificationRun {
  tableName: string;
  decisionId: string;
  hitPolicy: string;
  testInputs: Record<string, string>;
  status: DmnEvaluationSummary['status'];
  matchedRuleNumbers: number[];
  outputs: Record<string, any>;
}

export interface ExecutiveSummaryReportData {
  generatedAt: string;
  generatedBy: string;
  activeSnapshot: ActiveFclExecutiveSnapshot;
  landedBreakdown: FclLandedCostBreakdown;
  effectiveTotalLandedUsd: number;
  effectiveCostPerTeuUsd: number;
  p90DdExposureUsd: number;
  incotermSplit: IncotermResponsibilityBreakdown;
  activeCarbon: ImoCarbonMetrics;
  comparedQuotes: EvaluatedComparisonQuote[];
  dmnTables: DmnDecisionTableDef[];
  dmnVerificationRuns: DmnAuditVerificationRun[];
  dmnVersionHistory: VersionSnapshot[];
  bpmnVersionCount: number;
  slaTargetDays: number;
}

/**
 * Compiles live workspace FCL landed cost breakdowns, IMO EEOI/CII carbon ratings,
 * and DMN decision tables & audit history into a single structured report object.
 */
export function compileExecutiveSummaryData(params: {
  dmnXml: string;
  dmnVersions: VersionSnapshot[];
  bpmnVersions: VersionSnapshot[];
  authorName?: string;
}): ExecutiveSummaryReportData {
  const { dmnXml, dmnVersions, bpmnVersions, authorName = 'Logistics Operations' } = params;

  const activeSnapshot = loadActiveFclExecutiveSnapshot(dmnXml);
  const mcConfig = getInitialFclMonteCarloConfig();
  const landedBreakdown = calculateFclLandedCost(activeSnapshot.inputs);
  const ddRisk = calculateDemurrageDetentionRisk(
    activeSnapshot.ddConfig,
    activeSnapshot.inputs.containerSize,
    activeSnapshot.inputs.containerCount,
    landedBreakdown.totalLandedUsd,
    null,
    mcConfig
  );

  const includedDdUsd = activeSnapshot.ddConfig.includeInLandedCost
    ? ddRisk.activeExposure.ddTotalShipmentUsd
    : 0;
  const effectiveTotalLandedUsd = landedBreakdown.totalLandedUsd + includedDdUsd;
  const effectiveCostPerTeuUsd = Math.round(
    effectiveTotalLandedUsd / Math.max(1, landedBreakdown.totalTeu)
  );

  const incotermSplit = calculateIncotermSplit(
    activeSnapshot.incoterm,
    activeSnapshot.inputs,
    landedBreakdown,
    includedDdUsd
  );

  const activeCarbon = calculateImoCarbonMetrics({
    polCode: activeSnapshot.inputs.polCode,
    podCode: activeSnapshot.inputs.podCode,
    containerSize: activeSnapshot.inputs.containerSize,
    containerCount: activeSnapshot.inputs.containerCount,
    transitDays: activeSnapshot.transitDays,
    vesselClass: activeSnapshot.vesselClass,
    fuelType: activeSnapshot.fuelType,
    cargoTonnesPerTeu: 11.5,
    reportingYear: 2026,
  });

  const savedQuotes = loadSavedFreightQuotes();
  const comparedQuotes = evaluateQuotesForComparisonMatrix(
    savedQuotes,
    null,
    mcConfig,
    'balanced'
  );

  const dmnTables = parseDmnDecisionTables(dmnXml);

  // Run deterministic audit verification on each parsed DMN table using active FCL context
  const dmnVerificationRuns: DmnAuditVerificationRun[] = dmnTables.map((table) => {
    const evalInputs: Record<string, any> = {};
    const readableInputs: Record<string, string> = {};

    table.inputs.forEach((inp) => {
      const key = `${inp.expression || ''} ${inp.label || ''}`.toLowerCase();
      let val: any = '';
      if (key.includes('pol') || key.includes('origin')) {
        val = activeSnapshot.inputs.polCode;
      } else if (key.includes('pod') || key.includes('dest')) {
        val = activeSnapshot.inputs.podCode;
      } else if (key.includes('container') || key.includes('equipment') || key.includes('size')) {
        val = activeSnapshot.inputs.containerSize;
      } else if (key.includes('weight') || key.includes('mass') || key.includes('kg')) {
        val = Math.round(landedBreakdown.totalTeu * 11500);
      } else if (key.includes('value') || key.includes('cargo')) {
        val = activeSnapshot.inputs.declaredCargoValueUsd;
      } else if (key.includes('incoterm')) {
        val = activeSnapshot.incoterm;
      } else if (key.includes('temp') || key.includes('reefer')) {
        val = activeSnapshot.inputs.containerSize === '40RF' ? true : false;
      } else if (inp.typeRef === 'number' || inp.typeRef === 'integer' || inp.typeRef === 'double') {
        val = activeSnapshot.inputs.containerCount;
      } else if (inp.typeRef === 'boolean') {
        val = false;
      } else if (inp.allowedValues.length > 0) {
        val = inp.allowedValues[0].replace(/^"|"$/g, '');
      } else {
        val = activeSnapshot.inputs.polCode;
      }
      evalInputs[inp.id] = val;
      readableInputs[inp.label || inp.expression || inp.id] = String(val);
    });

    const result = evaluateDmnDecisionTable(table, evalInputs);
    return {
      tableName: table.decisionName,
      decisionId: table.decisionId,
      hitPolicy: table.hitPolicy,
      testInputs: readableInputs,
      status: result.status,
      matchedRuleNumbers: result.matchedRules.map((m) => m.rule.ruleNumber),
      outputs: result.calculatedOutputs,
    };
  });

  return {
    generatedAt: new Date().toLocaleString(),
    generatedBy: authorName,
    activeSnapshot,
    landedBreakdown,
    effectiveTotalLandedUsd,
    effectiveCostPerTeuUsd,
    p90DdExposureUsd: ddRisk.exposures.p90.ddTotalShipmentUsd,
    incotermSplit,
    activeCarbon,
    comparedQuotes,
    dmnTables,
    dmnVerificationRuns,
    dmnVersionHistory: dmnVersions.slice(0, 12),
    bpmnVersionCount: bpmnVersions.length,
    slaTargetDays: mcConfig.slaTargetDays,
  };
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return anyDoc.lastAutoTable?.finalY ?? fallbackY;
}

function ensureSpace(doc: jsPDF, currentY: number, requiredMm: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + requiredMm > pageHeight - 18) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawSectionHeading(doc: jsPDF, title: string, subtitle: string, y: number): number {
  const startY = ensureSpace(doc, y, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 14, startY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, startY + 5);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, startY + 7.5, doc.internal.pageSize.getWidth() - 14, startY + 7.5);
  return startY + 11.5;
}

function stripQuotes(val: string): string {
  return (val || '-').trim().replace(/^"+|"+$/g, '');
}

/**
 * Generates and downloads an Executive Summary PDF compiling:
 * 1. Executive KPI Overview & 3-Carrier Side-by-Side Comparison Matrix
 * 2. Itemized FCL Landed Cost Breakdown & Incoterms 2020 Seller/Buyer Split
 * 3. IMO-Compliant Maritime Carbon Emission Ratings (EEOI & 2026 CII A-E)
 * 4. DMN Decision Table Audit Trails, Live Verification Results & Governance History
 */
export function exportExecutiveSummaryPdf(report: ExecutiveSummaryReportData): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 28;

  // =========================================================================
  // HEADER BANNER (Clean Navy Slate Executive Header)
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FCL Ocean Freight Executive Summary', 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Landed Cost Breakdowns · IMO EEOI / CII Carbon Ratings · DMN Decision Audit Trails',
    14,
    21
  );

  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const { inputs, carrierName, transitDays, incoterm } = report.activeSnapshot;
  doc.text(
    `Corridor: ${inputs.polCode} -> ${inputs.podCode} (${inputs.containerCount}x ${inputs.containerSize}, ${report.landedBreakdown.totalTeu} TEU) | Carrier: ${carrierName} (${transitDays}d) | Incoterm: ${incoterm}`,
    14,
    28.5
  );

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated: ${report.generatedAt}`, pageWidth - 14, 14, { align: 'right' });
  doc.text(`Prepared by: ${report.generatedBy}`, pageWidth - 14, 19.5, { align: 'right' });

  // =========================================================================
  // EXECUTIVE KPI SUMMARY STRIP (4 Key Metrics)
  // =========================================================================
  let cursorY = 41;
  const cardGap = 3.5;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 20;

  const kpiCards = [
    {
      label: 'Total Landed Cost',
      value: formatUsd(report.effectiveTotalLandedUsd),
      sub: `${formatUsd(report.effectiveCostPerTeuUsd)} / TEU (${incoterm})`,
    },
    {
      label: 'Incoterm Split',
      value: `${report.incotermSplit.sellerSharePct.toFixed(0)}% / ${report.incotermSplit.buyerSharePct.toFixed(0)}%`,
      sub: `Seller ${formatUsd(report.incotermSplit.sellerTotalUsd)} · Buyer ${formatUsd(report.incotermSplit.buyerTotalUsd)}`,
    },
    {
      label: 'IMO CII & EEOI',
      value: `Grade ${report.activeCarbon.ciiRating} (${report.activeCarbon.co2KgPerTeu} kg)`,
      sub: `EEOI ${report.activeCarbon.eeoiGCo2PerTonneNm} g/t-nm · ${report.activeCarbon.totalCo2Tonnes} tCO2`,
    },
    {
      label: 'DMN Audit Scope',
      value: `${report.dmnTables.length} Tables / ${report.dmnTables.reduce((s, t) => s + t.rules.length, 0)} Rules`,
      sub: `${report.dmnVersionHistory.length} DMN snapshots logged`,
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = 14 + i * (cardWidth + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cursorY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 3, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(card.value, x + 3, cursorY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(card.sub, x + 3, cursorY + 17);
  });

  cursorY += cardHeight + 9;

  // =========================================================================
  // SECTION 1: ITEMIZED FCL LANDED COST BREAKDOWN & INCOTERMS 2020 SPLIT
  // =========================================================================
  cursorY = drawSectionHeading(
    doc,
    '1. FCL Landed Cost Breakdown & Incoterms 2020 Allocation',
    `${inputs.polCode} -> ${inputs.podCode} · ${inputs.containerCount} x ${inputs.containerSize} (${report.landedBreakdown.totalTeu} TEU) · ${incoterm} (${report.incotermSplit.spec.name}) · P90 D&D Exposure: +${formatUsd(report.p90DdExposureUsd)}`,
    cursorY
  );

  const ledgerRows = report.incotermSplit.lines.map((line) => [
    line.label,
    line.responsibleParty === 'seller' ? 'Seller' : 'Buyer',
    formatUsd(line.perContainerUsd),
    formatUsd(line.amountUsd),
    `${line.sharePercent.toFixed(1)}%`,
  ]);

  ledgerRows.push(
    [
      `Subtotal — Seller Responsibility (${incoterm})`,
      'Seller',
      formatUsd(report.incotermSplit.sellerPerContainerUsd),
      formatUsd(report.incotermSplit.sellerTotalUsd),
      `${report.incotermSplit.sellerSharePct.toFixed(0)}%`,
    ],
    [
      `Subtotal — Buyer Responsibility (${incoterm})`,
      'Buyer',
      formatUsd(report.incotermSplit.buyerPerContainerUsd),
      formatUsd(report.incotermSplit.buyerTotalUsd),
      `${report.incotermSplit.buyerSharePct.toFixed(0)}%`,
    ],
    [
      `TOTAL LANDED OCEAN TRANSPORT COST (${incoterm})`,
      'All-In',
      formatUsd(report.effectiveTotalLandedUsd / Math.max(1, report.landedBreakdown.containerCount)),
      formatUsd(report.effectiveTotalLandedUsd),
      '100.0%',
    ]
  );

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [['Cost Component', 'Party', 'Per Box', 'Shipment USD', 'Share']],
    body: ledgerRows,
    theme: 'striped',
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 88 },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 26, halign: 'right' },
      3: { cellWidth: 30, halign: 'right' },
      4: { cellWidth: 18, halign: 'right' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const totalIdx = ledgerRows.length - 1;
      const buyerIdx = ledgerRows.length - 2;
      const sellerIdx = ledgerRows.length - 3;
      if (hookData.row.index === totalIdx) {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.textColor = [15, 23, 42];
      } else if (hookData.row.index === sellerIdx || hookData.row.index === buyerIdx) {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fillColor = [248, 250, 252];
      }
    },
  });

  cursorY = getLastTableY(doc, cursorY + 40) + 5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Transfer-of-Risk Milestone (${incoterm}): ${report.incotermSplit.spec.riskTransferMilestone}`,
    14,
    cursorY,
    { maxWidth: contentWidth }
  );
  cursorY += 10;

  // =========================================================================
  // SECTION 2: IMO CARBON EMISSION RATINGS (EEOI / 2026 CII) & CARRIER MATRIX
  // =========================================================================
  cursorY = drawSectionHeading(
    doc,
    '2. IMO Carbon Emission Ratings (EEOI / CII) & Carrier Matrix',
    `IMO MEPC.1/Circ.684 EEOI · IMO MEPC.352-354(78) Containership CII (2026 Z = 11%) · Monte Carlo SLA Target: ${report.slaTargetDays}d`,
    cursorY
  );

  if (report.comparedQuotes.length > 0) {
    const carrierRows = report.comparedQuotes.map((ev) => {
      const q = ev.quote;
      const c = ev.carbon;
      const abatement =
        ev.carbonAbatementUsdPerTonne === null
          ? 'Baseline'
          : ev.carbonAbatementUsdPerTonne <= 0
          ? `Saves $ & ${ev.co2SavingsVsWorstTonnes}t`
          : `${formatUsd(ev.carbonAbatementUsdPerTonne)}/tCO2`;
      return [
        `${q.carrierName}\n${q.polCode} -> ${q.podCode} (${q.containerSize})`,
        `${formatUsd(q.costPerTeuUsd)}\nRisk-Adj ${formatUsd(ev.riskAdjustedCostPerTeuUsd)}`,
        `${ev.monteCarloSlaPct.toFixed(1)}%\nP90 ${ev.expectedP90Days}d`,
        `Grade ${c.ciiRating}\n${c.attainedCii.toFixed(2)} / ${c.requiredCii.toFixed(2)}`,
        `${c.eeoiGCo2PerTonneNm.toFixed(2)} g/t-nm\n${c.co2KgPerTeu} kg/TEU`,
        `${c.fuelSpec.shortLabel}\n${c.vesselSpec.shortLabel}`,
        `${abatement}\n${ev.isRecommended ? 'Recommended' : ev.isParetoOptimal ? 'Pareto Opt.' : 'Dominated'}`,
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 14, right: 14 },
      head: [
        [
          'Carrier & Lane',
          'Cost / TEU',
          'MC SLA',
          'IMO CII (2026)',
          'EEOI & CO2',
          'Fuel & Vessel',
          'Abatement / Status',
        ],
      ],
      body: carrierRows,
      theme: 'grid',
      styles: {
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [13, 148, 136],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 25, halign: 'right' },
        2: { cellWidth: 20, halign: 'right' },
        3: { cellWidth: 25, halign: 'center' },
        4: { cellWidth: 26, halign: 'right' },
        5: { cellWidth: 25 },
        6: { cellWidth: 27 },
      },
    });

    cursorY = getLastTableY(doc, cursorY + 35) + 6;
  }

  // Active Shipment IMO Carbon Telemetry Box
  cursorY = ensureSpace(doc, cursorY, 26);
  const c = report.activeCarbon;
  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [['Active Shipment IMO Carbon Parameter', 'Calculated Value', 'Regulatory / Operational Reference']],
    body: [
      [
        'Attained vs. Required CII (2026)',
        `Grade ${c.ciiRating} (${c.ciiGradeLabel}) — ${c.attainedCii.toFixed(2)} vs ${c.requiredCii.toFixed(2)} gCO2/dwt-nm`,
        `Ratio ${c.ciiRatio.toFixed(2)}x · ${c.ciiComplianceNote}`,
      ],
      [
        'Energy Efficiency Operational Indicator (EEOI)',
        `${c.eeoiGCo2PerTonneNm.toFixed(2)} gCO2 / tonne-nm`,
        `Distance ${c.distanceNm.toLocaleString()} nm · Est. speed ${c.estimatedSpeedKnots} kn`,
      ],
      [
        'Total Shipment CO2 & Fuel Allocated',
        `${c.totalCo2Tonnes.toFixed(2)} tCO2 (${c.co2KgPerTeu} kgCO2/TEU) · ${c.shipmentFuelTonnes.toFixed(2)} MT ${c.fuelSpec.shortLabel}`,
        `Vessel: ${c.vesselSpec.label} · CF = ${c.fuelSpec.cfFactor} tCO2/t · EU ETS est. ${formatUsd(c.indicativeEuEtsUsd)}`,
      ],
    ],
    theme: 'striped',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  cursorY = getLastTableY(doc, cursorY + 28) + 9;

  // =========================================================================
  // SECTION 3: DMN DECISION AUDIT TRAILS & GOVERNANCE HISTORY
  // =========================================================================
  cursorY = drawSectionHeading(
    doc,
    '3. DMN Decision Audit Trails & Governance Log',
    `${report.dmnTables.length} active DMN 1.3 decision tables · Automated verification against active corridor (${inputs.polCode} -> ${inputs.podCode}) · ${report.dmnVersionHistory.length} version snapshots`,
    cursorY
  );

  // 3A. Automated DMN Verification Trace
  if (report.dmnVerificationRuns.length > 0) {
    const verifyRows = report.dmnVerificationRuns.map((run) => [
      `${run.tableName} (${run.hitPolicy})`,
      Object.entries(run.testInputs)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ') || '-',
      run.status,
      run.matchedRuleNumbers.length > 0
        ? run.matchedRuleNumbers.map((n) => `#${n}`).join(', ')
        : 'None',
      Object.entries(run.outputs)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ') || 'No output matched',
    ]);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 14, right: 14 },
      head: [['Decision Table (Hit Policy)', 'Evaluated Inputs', 'Status', 'Matched Rules', 'Calculated Outputs']],
      body: verifyRows,
      theme: 'grid',
      styles: { fontSize: 7.3, cellPadding: 2, textColor: [30, 41, 59] },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 36 },
        1: { cellWidth: 42 },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 64 },
      },
    });

    cursorY = getLastTableY(doc, cursorY + 25) + 7;
  }

  // 3B. Active DMN Rule Ledger per Decision Table
  report.dmnTables.forEach((table) => {
    cursorY = ensureSpace(doc, cursorY, 24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `Decision Table: ${table.decisionName} [${table.decisionId}] · Hit Policy: ${table.hitPolicy} · ${table.rules.length} Rules`,
      14,
      cursorY
    );
    cursorY += 3;

    const headCols = [
      '#',
      ...table.inputs.map((inp) => `IN: ${inp.label || inp.expression}`),
      ...table.outputs.map((out) => `OUT: ${out.label || out.name}`),
      'Annotation',
    ];

    const bodyRows = table.rules.slice(0, 20).map((rule) => [
      String(rule.ruleNumber),
      ...rule.inputs.map((cell) => stripQuotes(cell)),
      ...rule.outputs.map((cell) => stripQuotes(cell)),
      rule.description || '-',
    ]);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 14, right: 14 },
      head: [headCols],
      body: bodyRows.length > 0 ? bodyRows : [['-', 'No rules defined']],
      theme: 'striped',
      styles: { fontSize: 7, cellPadding: 1.8, textColor: [30, 41, 59] },
      headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
    });

    cursorY = getLastTableY(doc, cursorY + 20) + 6;
  });

  // 3C. Chronological DMN Version & Writeback Governance Trail
  cursorY = ensureSpace(doc, cursorY, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text('DMN Change & Writeback Audit History', 14, cursorY);
  cursorY += 3;

  const historyRows =
    report.dmnVersionHistory.length > 0
      ? report.dmnVersionHistory.map((v, idx) => [
          `v${report.dmnVersionHistory.length - idx}`,
          new Date(v.timestamp).toLocaleString(),
          v.author || 'System',
          v.description || 'DMN decision table snapshot saved',
        ])
      : [['v1', report.generatedAt, 'Baseline Schema', 'Default DMN 1.3 maritime logistics decision model active']];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [['Rev', 'Timestamp', 'Author / Source', 'Audit Description']],
    body: historyRows,
    theme: 'striped',
    styles: { fontSize: 7.4, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 38 },
      2: { cellWidth: 38 },
      3: { cellWidth: 92 },
    },
  });

  // =========================================================================
  // PAGE NUMBERS & CONFIDENTIALITY FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Executive Summary · ${inputs.polCode} -> ${inputs.podCode} · IMO MEPC.1/Circ.684 & MEPC.354(78) · DMN 1.3 Audit`,
      14,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 14, pageHeight - 7.5, { align: 'right' });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `FCL-Executive-Summary-${inputs.polCode}-${inputs.podCode}-${stamp}.pdf`;
  doc.save(filename);
  return filename;
}
