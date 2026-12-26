/**
 * @fileoverview Zero-cost client-side CSV and PDF exporter for filtered SQLite Insights slices.
 */

import { saveAs } from 'file-saver';
import type { SqliteEquipmentType, SqliteSimulationRunDetail } from './sqlitePersistence';

export interface InsightsSliceFilters {
  carrier: string;
  tradeLane: string;
  equipment: 'ALL' | SqliteEquipmentType;
}

export interface InsightsSliceSummary {
  totalCount: number;
  filteredCount: number;
  avgP50: number;
  avgP90: number;
  avgOnTimePct: number;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportFilteredInsightsToCsv(
  runs: SqliteSimulationRunDetail[],
  filters: InsightsSliceFilters
): string {
  const headers = [
    'Run ID',
    'Timestamp (ISO)',
    'Run Type',
    'Carrier',
    'Trade Lane',
    'Equipment Type',
    'Priority',
    'Volume (FCL/Units)',
    'Samples',
    'SLA Target (Days)',
    'Mean (Days)',
    'P50 Median (Days)',
    'P90 Tail Risk (Days)',
    'P99 Worst-Case (Days)',
    'On-Time SLA (%)',
    'Breach Risk (%)',
    'Top Bottleneck',
  ];

  const rows = runs.map((r) => [
    r.id,
    new Date(r.created_at).toISOString(),
    r.run_type,
    r.carrier,
    r.trade_lane,
    r.equipment_type,
    r.priority,
    r.fcl_volume,
    r.samples_count,
    r.sla_target_days,
    r.mean_days,
    r.p50_days,
    r.p90_days,
    r.p99_days,
    r.on_time_percentage,
    r.risk_percentage,
    r.top_bottleneck,
  ]);

  const filterComment = `# Active Insights Drilldown Filters | Carrier: ${filters.carrier} | Trade Lane: ${filters.tradeLane} | Equipment: ${filters.equipment} | Exported Runs: ${runs.length}`;
  const csvContent = [
    filterComment,
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const eqSlug = filters.equipment.toLowerCase();
  const fileName = `sqlite-insights-slice-${eqSlug}-${dateStamp}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  saveAs(blob, fileName);
  return fileName;
}

export async function exportFilteredInsightsToPdf(
  runs: SqliteSimulationRunDetail[],
  filters: InsightsSliceFilters,
  summary: InsightsSliceSummary
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;

  // Header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 74, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('SQLITE INSIGHTS ANALYTICS — FILTERED DRILLDOWN REPORT', margin, 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC  |  Filters: Carrier=${filters.carrier} · Lane=${filters.tradeLane} · Equipment=${filters.equipment}`,
    margin,
    54
  );

  // KPI summary row
  const kpiY = 92;
  const cardW = (pageWidth - margin * 2 - 36) / 4;
  const kpis = [
    { label: 'FILTERED RUNS', value: `${summary.filteredCount} / ${summary.totalCount}` },
    { label: 'AVG P50 MEDIAN', value: `${summary.avgP50.toFixed(1)} days` },
    { label: 'AVG P90 TAIL RISK', value: `${summary.avgP90.toFixed(1)} days` },
    { label: 'ON-TIME SLA ATTAINMENT', value: `${summary.avgOnTimePct.toFixed(1)}%` },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (cardW + 12);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, kpiY, cardW, 52, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 12, kpiY + 18);

    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 12, kpiY + 39);
  });

  // Table of runs
  autoTable(doc, {
    startY: kpiY + 68,
    margin: { left: margin, right: margin },
    head: [
      [
        'Timestamp',
        'Carrier',
        'Trade Lane',
        'Equip.',
        'Priority',
        'SLA',
        'P50 (d)',
        'P90 (d)',
        'On-Time %',
        'Top Bottleneck',
      ],
    ],
    body: runs.slice(0, 40).map((r) => [
      new Date(r.created_at).toLocaleString([], {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      r.carrier,
      r.trade_lane,
      r.equipment_type,
      r.priority,
      `${r.sla_target_days}d`,
      r.p50_days.toFixed(1),
      r.p90_days.toFixed(1),
      `${r.on_time_percentage.toFixed(1)}%`,
      r.top_bottleneck,
    ]),
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `sqlite-insights-report-${filters.equipment.toLowerCase()}-${dateStamp}.pdf`;
  doc.save(fileName);
  return fileName;
}
