import React from 'react';
import { Play, ShieldAlert } from 'lucide-react';
import { formatUsd, type FclContainerSize } from '../../../../lib/fclFreightCalculator';
import type {
  DemurrageDetentionConfig,
  DdRiskPercentile,
  DemurrageDetentionRiskSummary,
} from '../../../../lib/fclFreightAnalytics';

interface FclDdRiskPanelProps {
  containerSize: FclContainerSize;
  ddConfig: DemurrageDetentionConfig;
  setDdConfig: React.Dispatch<React.SetStateAction<DemurrageDetentionConfig>>;
  ddRisk: DemurrageDetentionRiskSummary;
  onRunMonteCarlo?: () => void;
  isSimulatingMonteCarlo?: boolean;
}

export const FclDdRiskPanel: React.FC<FclDdRiskPanelProps> = ({
  containerSize,
  ddConfig,
  setDdConfig,
  ddRisk,
  onRunMonteCarlo,
  isSimulatingMonteCarlo,
}) => {
  return (
    <div className="space-y-4">
      {/* Source Banner & Live Monte Carlo Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 bg-slate-50/60 dark:bg-slate-900/40">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {ddRisk.source === 'monte-carlo-live'
                ? `Coupled to Live Monte Carlo (${ddRisk.sampleCount.toLocaleString()} runs)`
                : 'Analytical Port Dwell & Customs Estimate'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Scaled for {containerSize}: Tier 1 {formatUsd(ddRisk.tier1RatePerContainerUsd)}/day ·
              Tier 2 {formatUsd(ddRisk.tier2RatePerContainerUsd)}/day
            </div>
          </div>
        </div>

        {onRunMonteCarlo && (
          <button
            id="fcl-dd-run-mc-btn"
            type="button"
            disabled={isSimulatingMonteCarlo}
            onClick={onRunMonteCarlo}
            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>
              {isSimulatingMonteCarlo
                ? 'Running...'
                : ddRisk.source === 'monte-carlo-live'
                ? 'Re-run Monte Carlo'
                : 'Run Monte Carlo'}
            </span>
          </button>
        )}
      </div>

      {/* D&D Tariff & Free-Time Parameters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label
            htmlFor="fcl-dd-free-days-input"
            className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
          >
            Free Time (days)
          </label>
          <input
            id="fcl-dd-free-days-input"
            type="number"
            min={0}
            max={21}
            value={ddConfig.freeDays}
            onChange={(e) =>
              setDdConfig((prev) => ({
                ...prev,
                freeDays: Math.max(0, parseInt(e.target.value, 10) || 0),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label
            htmlFor="fcl-dd-tier1-days-input"
            className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
          >
            Tier 1 Window (d)
          </label>
          <input
            id="fcl-dd-tier1-days-input"
            type="number"
            min={1}
            max={14}
            value={ddConfig.tier1DurationDays}
            onChange={(e) =>
              setDdConfig((prev) => ({
                ...prev,
                tier1DurationDays: Math.max(1, parseInt(e.target.value, 10) || 1),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label
            htmlFor="fcl-dd-tier1-rate-input"
            className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
          >
            Tier 1 ($/20&apos;/d)
          </label>
          <input
            id="fcl-dd-tier1-rate-input"
            type="number"
            min={0}
            step={10}
            value={ddConfig.tier1DailyRate20Usd}
            onChange={(e) =>
              setDdConfig((prev) => ({
                ...prev,
                tier1DailyRate20Usd: Math.max(0, parseFloat(e.target.value) || 0),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label
            htmlFor="fcl-dd-tier2-rate-input"
            className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
          >
            Tier 2 ($/20&apos;/d)
          </label>
          <input
            id="fcl-dd-tier2-rate-input"
            type="number"
            min={0}
            step={10}
            value={ddConfig.tier2DailyRate20Usd}
            onChange={(e) =>
              setDdConfig((prev) => ({
                ...prev,
                tier2DailyRate20Usd: Math.max(0, parseFloat(e.target.value) || 0),
              }))
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Include D&D in Headline Landed Cost Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            id="fcl-dd-include-toggle"
            type="checkbox"
            checked={ddConfig.includeInLandedCost}
            onChange={(e) =>
              setDdConfig((prev) => ({
                ...prev,
                includeInLandedCost: e.target.checked,
              }))
            }
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>
            Fold {ddConfig.selectedPercentile.toUpperCase()} D&amp;D Exposure into Total Landed Cost
          </span>
        </label>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
          {(['p50', 'p90', 'p95'] as DdRiskPercentile[]).map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => setDdConfig((prev) => ({ ...prev, selectedPercentile: pct }))}
              className={`px-2 py-1 text-[11px] font-medium uppercase rounded transition-colors cursor-pointer ${
                ddConfig.selectedPercentile === pct
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {pct}
            </button>
          ))}
        </div>
      </div>

      {/* P50 / P90 / P95 Percentile Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[480px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
              <th className="py-2 pr-2 font-medium">Percentile</th>
              <th className="py-2 px-2 font-medium text-right">Dwell + Customs</th>
              <th className="py-2 px-2 font-medium text-right">Billable</th>
              <th className="py-2 px-2 font-medium text-right">D&amp;D Exposure</th>
              <th className="py-2 pl-2 font-medium text-right">Risk-Adj. Landed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {(['p50', 'p90', 'p95'] as DdRiskPercentile[]).map((key) => {
              const row = ddRisk.exposures[key];
              const selected = ddConfig.selectedPercentile === key;
              return (
                <tr
                  key={key}
                  onClick={() =>
                    setDdConfig((prev) => ({ ...prev, selectedPercentile: key }))
                  }
                  className={`cursor-pointer transition-colors ${
                    selected
                      ? 'bg-blue-50/60 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-2.5 pr-2">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {row.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Port {row.portDwellDays}d + Customs {row.customsDelayDays}d
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.totalTerminalDays}d
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.chargeableDays > 0
                      ? `${row.chargeableDays}d (${row.tier1Days}T1/${row.tier2Days}T2)`
                      : 'Within free'}
                  </td>
                  <td
                    className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                      row.ddTotalShipmentUsd > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {row.ddTotalShipmentUsd > 0
                      ? `+${formatUsd(row.ddTotalShipmentUsd)}`
                      : '$0'}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatUsd(row.riskAdjustedLandedUsd)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
