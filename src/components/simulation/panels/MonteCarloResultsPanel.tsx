import React from 'react';
import { TrendingUp } from 'lucide-react';
import type { FclMonteCarloResult } from '../../../lib/fclMonteCarloConfig';
import { TornadoSensitivityChart } from '../../charts/TornadoSensitivityChart';

interface MonteCarloResultsPanelProps {
  monteCarloResults: FclMonteCarloResult;
}

export function MonteCarloResultsPanel({ monteCarloResults }: MonteCarloResultsPanelProps) {
  if (!monteCarloResults) return null;
  const topDriver = monteCarloResults.bottleneckBreakdown[0];
  const isHighRisk = monteCarloResults.riskPercentage >= 25;

  return (
    <div className="bg-slate-50 dark:bg-slate-900/70 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 animate-fade-in">
      <div className="flex justify-between items-center gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>Monte Carlo Summary</span>
        </span>
        <span
          className={`text-xs font-semibold font-mono tabular-nums ${
            isHighRisk
              ? 'text-red-700 dark:text-red-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          SLA Breach: {monteCarloResults.riskPercentage.toFixed(1)}%
        </span>
      </div>

      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
        {monteCarloResults.samplesCount.toLocaleString()} runs · {monteCarloResults.distributionModel} · SLA {monteCarloResults.slaTargetDays}d
      </div>

      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
        <div className="py-1.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">P50 Median</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {monteCarloResults.p50.toFixed(1)}d
          </div>
        </div>
        <div className="py-1.5 border-x border-slate-200 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">P90 Risk</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {monteCarloResults.p90.toFixed(1)}d
          </div>
        </div>
        <div className="py-1.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">P99 Tail</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-red-700 dark:text-red-400">
            {monteCarloResults.p99.toFixed(1)}d
          </div>
        </div>
      </div>

      {topDriver && topDriver.avgContributionDays > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
          <span className="truncate">Top driver: {topDriver.name}</span>
          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
            +{topDriver.avgContributionDays.toFixed(1)}d ({topDriver.shareOfAddedDelayPct.toFixed(0)}%)
          </span>
        </div>
      )}

      {monteCarloResults.tornadoSensitivity && monteCarloResults.tornadoSensitivity.length > 0 && (
        <TornadoSensitivityChart drivers={monteCarloResults.tornadoSensitivity} compact />
      )}
    </div>
  );
}
