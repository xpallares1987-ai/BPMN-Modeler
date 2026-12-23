import React from 'react';
import { FileDown, Check, RefreshCw } from 'lucide-react';
import { formatUsd } from '../../lib/fclFreightCalculator';
import type { ExecutiveSummaryReportData } from '../../lib/executiveSummaryPdf';
import type { ImoCiiGrade } from '../../lib/imoCarbonCalculator';

interface ExecutiveSummaryPreviewProps {
  report: ExecutiveSummaryReportData;
  isExporting: boolean;
  lastExportedFilename: string | null;
  onExportPdf: () => void;
  onRefreshData: () => void;
}

const CII_TEXT_COLOR: Record<ImoCiiGrade, string> = {
  A: 'text-emerald-700 dark:text-emerald-400',
  B: 'text-teal-700 dark:text-teal-400',
  C: 'text-slate-800 dark:text-slate-200',
  D: 'text-amber-700 dark:text-amber-400',
  E: 'text-rose-700 dark:text-rose-400',
};

export const ExecutiveSummaryPreview: React.FC<ExecutiveSummaryPreviewProps> = ({
  report,
  isExporting,
  lastExportedFilename,
  onExportPdf,
  onRefreshData,
}) => {
  const { inputs, carrierName, transitDays, incoterm } = report.activeSnapshot;
  const totalDmnRules = report.dmnTables.reduce((sum, t) => sum + t.rules.length, 0);

  return (
    <div id="insights-executive-summary-panel" className="max-w-5xl w-full space-y-6">
      {/* Executive Report Header & One-Click Export Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Executive Summary Report Preview
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {inputs.polCode} → {inputs.podCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {inputs.containerCount}×{inputs.containerSize} ({report.landedBreakdown.totalTeu} TEU)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {carrierName} ({transitDays}d)
              </span>
              <span aria-hidden="true">·</span>
              <span>Incoterm {incoterm}</span>
              <span aria-hidden="true">·</span>
              <span>Compiled {report.generatedAt}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshData}
              className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="Refresh compiled report data from live workspace state"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>

            <button
              id="insights-panel-export-pdf-btn"
              type="button"
              disabled={isExporting}
              onClick={onExportPdf}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lastExportedFilename ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>PDF Exported</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{isExporting ? 'Generating PDF...' : 'Export Executive PDF'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 4-Column Executive KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/60 dark:bg-slate-900/50">
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Landed Cost</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatUsd(report.effectiveTotalLandedUsd)}
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatUsd(report.effectiveCostPerTeuUsd)}/TEU · P90 D&amp;D +
              {formatUsd(report.p90DdExposureUsd)}
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Incoterm {incoterm} Split
            </div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
              {report.incotermSplit.sellerSharePct.toFixed(0)}% /{' '}
              {report.incotermSplit.buyerSharePct.toFixed(0)}%
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Seller {formatUsd(report.incotermSplit.sellerTotalUsd)} · Buyer{' '}
              {formatUsd(report.incotermSplit.buyerTotalUsd)}
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">IMO 2026 CII &amp; EEOI</div>
            <div
              className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                CII_TEXT_COLOR[report.activeCarbon.ciiRating]
              }`}
            >
              Grade {report.activeCarbon.ciiRating} · {report.activeCarbon.co2KgPerTeu} kg
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              EEOI {report.activeCarbon.eeoiGCo2PerTonneNm} g/t-nm ·{' '}
              {report.activeCarbon.totalCo2Tonnes} tCO₂
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">DMN Decision Audit</div>
            <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {report.dmnTables.length} Tables / {totalDmnRules} Rules
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {report.dmnVersionHistory.length} DMN snapshots · {report.bpmnVersionCount} BPMN
              revisions
            </div>
          </div>
        </div>
      </div>

      {/* Section 1: Landed Cost Breakdown & Incoterms Allocation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Itemized Landed Cost Breakdown ({incoterm})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {report.incotermSplit.spec.riskTransferMilestone}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {report.incotermSplit.lines.length} cost lines
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-left">
                <th className="py-2.5 pl-6 pr-3 font-medium">Component</th>
                <th className="py-2.5 px-3 font-medium w-20">Party</th>
                <th className="py-2.5 px-3 font-medium text-right">Per Box</th>
                <th className="py-2.5 px-3 font-medium text-right">Shipment</th>
                <th className="py-2.5 pr-6 pl-3 font-medium text-right w-16">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {report.incotermSplit.lines.map((line) => (
                <tr
                  key={line.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2.5 pl-6 pr-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {line.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {line.note}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        line.responsibleParty === 'seller'
                          ? 'text-blue-700 dark:text-blue-400'
                          : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      {line.responsibleParty === 'seller' ? 'Seller' : 'Buyer'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatUsd(line.perContainerUsd)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatUsd(line.amountUsd)}
                  </td>
                  <td className="py-2.5 pr-6 pl-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {line.sharePercent.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 dark:border-slate-700">
              <tr className="bg-slate-50/70 dark:bg-slate-900/50 text-blue-700 dark:text-blue-400">
                <td className="py-2 pl-6 pr-3 font-medium" colSpan={2}>
                  Seller Responsibility ({incoterm})
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums">
                  {formatUsd(report.incotermSplit.sellerPerContainerUsd)}
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                  {formatUsd(report.incotermSplit.sellerTotalUsd)}
                </td>
                <td className="py-2 pr-6 pl-3 text-right font-mono tabular-nums">
                  {report.incotermSplit.sellerSharePct.toFixed(0)}%
                </td>
              </tr>
              <tr className="bg-slate-50/70 dark:bg-slate-900/50 text-teal-700 dark:text-teal-400 border-t border-slate-100 dark:border-slate-800">
                <td className="py-2 pl-6 pr-3 font-medium" colSpan={2}>
                  Buyer Responsibility ({incoterm})
                </td>
                <td className="py-2 px-3 text-right font-mono tabular-nums">
                  {formatUsd(report.incotermSplit.buyerPerContainerUsd)}
                </td>
                <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                  {formatUsd(report.incotermSplit.buyerTotalUsd)}
                </td>
                <td className="py-2 pr-6 pl-3 text-right font-mono tabular-nums">
                  {report.incotermSplit.buyerSharePct.toFixed(0)}%
                </td>
              </tr>
              <tr className="border-t border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-slate-100">
                <td className="py-2.5 pl-6 pr-3" colSpan={2}>
                  Total Landed Ocean Transport Cost ({incoterm})
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {formatUsd(
                    report.effectiveTotalLandedUsd /
                      Math.max(1, report.landedBreakdown.containerCount)
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-sm text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatUsd(report.effectiveTotalLandedUsd)}
                </td>
                <td className="py-2.5 pr-6 pl-3 text-right font-mono tabular-nums">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Section 2: IMO Carbon Emission Ratings (EEOI / 2026 CII) & Carrier Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. IMO Carbon Emission Ratings (EEOI / 2026 CII) &amp; Carrier Comparison
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              MEPC.1/Circ.684 EEOI and MEPC.352–354(78) Containership CII (Z = 11%) alongside
              landed cost per TEU and SLA reliability.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {report.comparedQuotes.length} carrier quotes compared
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-left">
                <th className="py-2.5 pl-6 pr-3 font-medium">Carrier &amp; Lane</th>
                <th className="py-2.5 px-3 font-medium text-right">$/TEU</th>
                <th className="py-2.5 px-3 font-medium text-right">MC SLA</th>
                <th className="py-2.5 px-3 font-medium">IMO CII (2026)</th>
                <th className="py-2.5 px-3 font-medium text-right">EEOI (g/t-nm)</th>
                <th className="py-2.5 px-3 font-medium text-right">CO₂ / TEU</th>
                <th className="py-2.5 pr-6 pl-3 font-medium text-right">Abatement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {report.comparedQuotes.map((ev) => {
                const q = ev.quote;
                const c = ev.carbon;
                return (
                  <tr
                    key={q.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 pl-6 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {q.carrierName} · {q.polCode} → {q.podCode}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {c.fuelSpec.shortLabel} · {c.vesselSpec.shortLabel} · {q.transitDays}d
                        {ev.isRecommended ? ' · Recommended' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatUsd(q.costPerTeuUsd)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {ev.monteCarloSlaPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className={`font-mono font-semibold ${CII_TEXT_COLOR[c.ciiRating]}`}>
                        Grade {c.ciiRating} · {c.ciiGradeLabel}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {c.attainedCii.toFixed(2)} / {c.requiredCii.toFixed(2)} req
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {c.eeoiGCo2PerTonneNm.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        ev.isLowestCarbonPerTeu
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {c.co2KgPerTeu} kg
                    </td>
                    <td className="py-2.5 pr-6 pl-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {ev.carbonAbatementUsdPerTonne === null
                        ? 'Baseline'
                        : ev.carbonAbatementUsdPerTonne <= 0
                        ? 'Net savings'
                        : `${formatUsd(ev.carbonAbatementUsdPerTonne)}/t`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: DMN Decision Audit Trails */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              3. DMN Decision Audit Trail &amp; Governance History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automated DMN 1.3 rule verification for {inputs.polCode} → {inputs.podCode} and
              chronological writeback/version history included in the exported PDF.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {report.dmnVerificationRuns.length} tables verified
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-left">
                <th className="py-2.5 pl-6 pr-3 font-medium">Decision Table</th>
                <th className="py-2.5 px-3 font-medium">Evaluated Inputs</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Matched Rule</th>
                <th className="py-2.5 pr-6 pl-3 font-medium">Outputs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {report.dmnVerificationRuns.map((run) => (
                <tr
                  key={run.decisionId}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2.5 pl-6 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {run.tableName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Hit policy {run.hitPolicy}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {Object.entries(run.testInputs)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(', ') || '—'}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        run.status === 'SUCCESS'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : run.status === 'NO_MATCH'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {run.matchedRuleNumbers.length > 0
                      ? run.matchedRuleNumbers.map((n) => `#${n}`).join(', ')
                      : 'None'}
                  </td>
                  <td className="py-2.5 pr-6 pl-3 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {Object.entries(run.outputs)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ') || 'No output'}
                  </td>
                </tr>
              ))}
              {report.dmnVerificationRuns.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-6 px-6 text-center text-slate-500 dark:text-slate-400"
                  >
                    No DMN decision tables detected in the active workspace model.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Recent DMN Change & Writeback Log */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-6 py-3.5 bg-slate-50/50 dark:bg-slate-900/40">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
            Recent DMN Snapshot &amp; Rule Writeback History
          </div>
          {report.dmnVersionHistory.length > 0 ? (
            <div className="space-y-1.5">
              {report.dmnVersionHistory.slice(0, 5).map((v, idx) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      v{report.dmnVersionHistory.length - idx}
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {v.description || 'DMN decision table snapshot saved'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {v.author || 'System'} · {new Date(v.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Baseline DMN 1.3 decision model active (no custom snapshots recorded yet).
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExecutiveSummaryPreview;
