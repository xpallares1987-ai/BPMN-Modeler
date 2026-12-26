import React from 'react';
import { formatUsd } from '../../../../lib/fclFreightCalculator';
import type {
  Incoterm2020Code,
  IncotermMatrixRow,
  IncotermResponsibilityBreakdown,
} from '../../../../lib/fclFreightAnalytics';

interface RiskTransferStage {
  idx: number;
  label: string;
}

interface FclIncotermsMatrixPanelProps {
  incoterm: Incoterm2020Code;
  incotermSplit: IncotermResponsibilityBreakdown;
  incotermMatrix: IncotermMatrixRow[];
  polCode: string;
  podCode: string;
  riskTransferStages: readonly RiskTransferStage[];
  onSelectIncoterm: (code: Incoterm2020Code) => void;
}

export const FclIncotermsMatrixPanel: React.FC<FclIncotermsMatrixPanelProps> = ({
  incoterm,
  incotermSplit,
  incotermMatrix,
  polCode,
  podCode,
  riskTransferStages,
  onSelectIncoterm,
}) => {
  return (
    <div className="space-y-4">
      {/* Seller vs Buyer Proportional Split */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/50 dark:bg-slate-900/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {incotermSplit.spec.code} — {incotermSplit.spec.name}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              {incotermSplit.spec.shortRule}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Seller Pays ({incoterm})
            </div>
            <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
              {formatUsd(incotermSplit.sellerTotalUsd)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {incotermSplit.sellerSharePct.toFixed(1)}% · {formatUsd(incotermSplit.sellerPerContainerUsd)}/box
            </div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Buyer Pays ({incoterm})
            </div>
            <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
              {formatUsd(incotermSplit.buyerTotalUsd)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {incotermSplit.buyerSharePct.toFixed(1)}% · {formatUsd(incotermSplit.buyerPerContainerUsd)}/box
            </div>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
          {incotermSplit.sellerSharePct > 0 && (
            <div
              className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-200"
              style={{ width: `${incotermSplit.sellerSharePct}%` }}
            />
          )}
          {incotermSplit.buyerSharePct > 0 && (
            <div
              className="bg-teal-600 dark:bg-teal-500 h-full transition-all duration-200"
              style={{ width: `${incotermSplit.buyerSharePct}%` }}
            />
          )}
        </div>
      </div>

      {/* Transfer of Risk vs Cost Milestone Strip */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Transfer-of-Risk &amp; Cost Milestones
          </span>
          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
            Risk Stage {incotermSplit.spec.riskTransferStageIndex + 1} · Cost Stage{' '}
            {incotermSplit.spec.costTransferStageIndex + 1}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {riskTransferStages.map((stage) => {
            const isTransferPoint = stage.idx === incotermSplit.spec.riskTransferStageIndex;
            const isCostOnlyPoint =
              stage.idx === incotermSplit.spec.costTransferStageIndex &&
              incotermSplit.spec.costTransferStageIndex !== incotermSplit.spec.riskTransferStageIndex;
            const isSellerRisk = stage.idx < incotermSplit.spec.riskTransferStageIndex;
            const stageLabel =
              stage.idx === 1
                ? `On Board ${polCode}`
                : stage.idx === 2
                ? `Arrival ${podCode}`
                : stage.label;
            return (
              <div
                key={stage.idx}
                className={`p-2 rounded-md border text-center transition-colors ${
                  isTransferPoint
                    ? 'border-amber-400 dark:border-amber-500/80 bg-amber-50/70 dark:bg-amber-950/30'
                    : isCostOnlyPoint
                    ? 'border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/30'
                    : isSellerRisk
                    ? 'border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {stageLabel}
                </div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    isTransferPoint
                      ? 'text-amber-800 dark:text-amber-300 font-semibold'
                      : isCostOnlyPoint
                      ? 'text-blue-700 dark:text-blue-300 font-semibold'
                      : isSellerRisk
                      ? 'text-blue-700 dark:text-blue-400'
                      : 'text-teal-700 dark:text-teal-400'
                  }`}
                >
                  {isTransferPoint
                    ? 'Risk Transfers'
                    : isCostOnlyPoint
                    ? 'Cost Transfers'
                    : isSellerRisk
                    ? 'Seller Risk'
                    : 'Buyer Risk'}
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <p>{incotermSplit.spec.riskTransferMilestone}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {incotermSplit.spec.costTransferNote}
          </p>
        </div>
      </div>

      {/* All-5 Incoterms 2020 Side-by-Side Comparison Matrix */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Compare All Incoterms 2020 Rules
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Click any row to switch active rule
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[460px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                <th className="py-2 pr-2 font-medium">Incoterm</th>
                <th className="py-2 px-2 font-medium text-right">Seller</th>
                <th className="py-2 px-2 font-medium text-right">Buyer</th>
                <th className="py-2 pl-2 font-medium w-28">Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {incotermMatrix.map((row) => {
                const isActive = row.code === incoterm;
                return (
                  <tr
                    key={row.code}
                    onClick={() => onSelectIncoterm(row.code)}
                    className={`cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.code}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          · {row.spec.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {row.spec.riskTransferStageIndex === 0
                          ? 'Risk at Origin Factory'
                          : row.spec.riskTransferStageIndex === 1
                          ? `Risk on Board ${polCode}${row.code === 'CIF' ? ` · Cost to ${podCode}` : ''}`
                          : `Risk at Named Destination (${podCode})`}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap">
                      {formatUsd(row.sellerTotalUsd)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {formatUsd(row.buyerTotalUsd)}
                    </td>
                    <td className="py-2.5 pl-2">
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                        {row.sellerSharePct > 0 && (
                          <div
                            className="bg-blue-600 dark:bg-blue-500 h-full"
                            style={{ width: `${row.sellerSharePct}%` }}
                          />
                        )}
                        {row.buyerSharePct > 0 && (
                          <div
                            className="bg-teal-600 dark:bg-teal-500 h-full"
                            style={{ width: `${row.buyerSharePct}%` }}
                          />
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex justify-between">
                        <span>{row.sellerSharePct.toFixed(0)}%</span>
                        <span>{row.buyerSharePct.toFixed(0)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
