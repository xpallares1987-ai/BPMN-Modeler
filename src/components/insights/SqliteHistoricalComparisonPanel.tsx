/**
 * @fileoverview Historical Monte Carlo Run Comparator powered by local SQLite WASM.
 *
 * Lets analysts select 2-4 saved simulation runs from `simulation_runs` in SQLite,
 * compare P50/P90/P99 lead times, SLA breach risk, on-time delivery, and top bottleneck
 * drivers side-by-side, and log new scenario benchmarks with zero external backend cost.
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  Database,
  GitCompare,
  Play,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  CheckSquare,
  Square,
  AlertTriangle,
} from 'lucide-react';
import type { SqliteSimulationRunDetail } from '../../lib/sqlitePersistence';
import {
  FCL_SCENARIO_PRESETS,
  type FclMonteCarloConfig,
  type FclMonteCarloResult,
} from '../../lib/fclMonteCarloConfig';
import { runQuickFclMonteCarlo } from '../../lib/insightsMonteCarloHelper';
import { useWorkspaceStore } from '../../store/workspaceStore';

interface SqliteHistoricalComparisonPanelProps {
  runs: SqliteSimulationRunDetail[];
  totalRunCount?: number;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  isLoading: boolean;
  onRefresh: () => void;
}

/**
 * Lightweight local triangular/lognormal Monte Carlo benchmark runner used to quickly
 * log comparison runs straight into SQLite from the Insights dashboard.
 */
function runQuickLocalBenchmark(presetIndex: number, fclVolume: number, _destination: string): {
  config: FclMonteCarloConfig;
  result: FclMonteCarloResult;
} {
  return runQuickFclMonteCarlo({
    presetIndex,
    fclVolume,
    iterations: 600,
    volumeBaseThreshold: 5,
    volumeScaleCap: 0.45,
    minFloorDays: 5,
  });
}

export const SqliteHistoricalComparisonPanel: React.FC<SqliteHistoricalComparisonPanelProps> = ({
  runs,
  totalRunCount,
  hasActiveFilters = false,
  onClearFilters,
  isLoading,
  onRefresh,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [presetIdx, setPresetIdx] = useState<number>(0);
  const [isLoggingBenchmark, setIsLoggingBenchmark] = useState<boolean>(false);

  // Auto-select latest 3 runs when user hasn't explicitly picked custom IDs
  const effectiveSelectedIds = useMemo(() => {
    const validSelected = selectedIds.filter((id) => runs.some((r) => r.id === id));
    if (validSelected.length > 0) return validSelected;
    return runs.slice(0, Math.min(3, runs.length)).map((r) => r.id);
  }, [selectedIds, runs]);

  const comparedRuns = useMemo(() => {
    return effectiveSelectedIds
      .map((id) => runs.find((r) => r.id === id))
      .filter((r): r is SqliteSimulationRunDetail => Boolean(r));
  }, [effectiveSelectedIds, runs]);

  const baselineRun = comparedRuns[0] || null;

  const toggleRunSelection = (id: string) => {
    setSelectedIds((prev) => {
      const current = prev.length > 0 ? prev : effectiveSelectedIds;
      if (current.includes(id)) {
        if (current.length <= 1) return current;
        return current.filter((x) => x !== id);
      }
      if (current.length >= 4) {
        return [...current.slice(1), id];
      }
      return [...current, id];
    });
  };

  const handleLogQuickBenchmark = async () => {
    setIsLoggingBenchmark(true);
    try {
      const preset = FCL_SCENARIO_PRESETS[presetIdx] || FCL_SCENARIO_PRESETS[0];
      const lanes = [
        { dest: 'Rotterdam (NLRTM)', lane: 'CNSHA → NLRTM', carrier: 'Maersk', eq: '40HC' as const, vol: 14 },
        { dest: 'Barcelona (ESBCN)', lane: 'CNSHA → ESBCN', carrier: 'MSC', eq: '20DC' as const, vol: 4 },
        { dest: 'Los Angeles (USLAX)', lane: 'CNSHA → USLAX', carrier: 'COSCO', eq: 'LCL' as const, vol: 1 },
        { dest: 'Hamburg (DEHAM)', lane: 'SGSIN → DEHAM', carrier: 'Hapag-Lloyd', eq: '40HC' as const, vol: 16 },
      ];
      const chosen = lanes[presetIdx % lanes.length];
      const { config, result } = runQuickLocalBenchmark(presetIdx, chosen.vol, chosen.dest);

      await useWorkspaceStore.getState().recordSimulationRun({
        runType: 'monte_carlo_fcl',
        priority: preset.name,
        destination: chosen.dest,
        fclVolume: chosen.vol,
        result,
        config,
        carrier: chosen.carrier,
        tradeLane: chosen.lane,
        equipmentType: chosen.eq,
      });
      setPresetIdx((prev) => (prev + 1) % FCL_SCENARIO_PRESETS.length);
      onRefresh();
    } finally {
      setIsLoggingBenchmark(false);
    }
  };

  const chartData = useMemo(() => {
    return comparedRuns.map((run, idx) => ({
      label: `#${idx + 1} ${run.carrier} (${run.equipment_type})`,
      fullTitle: `${run.carrier} · ${run.trade_lane} · ${run.equipment_type}`,
      P50: Number(run.p50_days.toFixed(1)),
      P90: Number(run.p90_days.toFixed(1)),
      P99: Number(run.p99_days.toFixed(1)),
      onTimePct: Number(run.on_time_percentage.toFixed(1)),
      slaRiskPct: Number(run.risk_percentage.toFixed(1)),
    }));
  }, [comparedRuns]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-indigo-600" />
            <span>Historical Monte Carlo Run Comparison (SQLite WASM)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Select up to 4 saved local SQLite runs to benchmark P50/P90/P99 transit percentiles, SLA compliance, and bottleneck deltas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={presetIdx}
            onChange={(e) => setPresetIdx(Number(e.target.value))}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-700 font-medium"
          >
            {FCL_SCENARIO_PRESETS.map((p, idx) => (
              <option key={p.id} value={idx}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={isLoggingBenchmark}
            onClick={() => void handleLogQuickBenchmark()}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isLoggingBenchmark ? 'Logging Run...' : 'Run & Log Benchmark'}</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh SQLite simulation runs"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
        </div>
      </div>

      {runs.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2.5">
          <Database className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            {hasActiveFilters && (totalRunCount ?? 0) > 0
              ? 'No SQLite runs match the active drilldown filters'
              : 'No saved Monte Carlo runs in SQLite yet'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {hasActiveFilters && (totalRunCount ?? 0) > 0
              ? `All ${totalRunCount} recorded runs are currently filtered out by your Carrier, Trade Lane, or Equipment selection.`
              : 'Click Run & Log Benchmark above (or Log Multi-Lane Suite in the drilldown bar) to persist runs into your local SQLite database and compare them side-by-side.'}
          </p>
          {hasActiveFilters && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Clear Drilldown Filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Run Selector Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 tabular-nums">
              <span>
                {hasActiveFilters
                  ? `Filtered SQLite Runs (${runs.length} of ${totalRunCount ?? runs.length}) — pick 2 to 4 to compare`
                  : `Saved SQLite Runs (${runs.length} recorded) — pick 2 to 4 to compare`}
              </span>
              <span>Selected: {comparedRuns.length}/4</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
              {runs.slice(0, 12).map((run) => {
                const isSelected = effectiveSelectedIds.includes(run.id);
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => toggleRunSelection(run.id)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50/70 border-indigo-300 ring-1 ring-indigo-200'
                        : 'bg-slate-50/50 border-slate-200 hover:bg-slate-100/70'
                    }`}
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {run.carrier} · {run.trade_lane}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                        {run.equipment_type} · P90 {run.p90_days.toFixed(1)}d · SLA{' '}
                        {run.on_time_percentage.toFixed(0)}%
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {comparedRuns.length === 1 && (
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Only 1 run is logged so far — click <strong>Run &amp; Log Benchmark</strong> with another scenario preset to unlock delta comparisons!
              </span>
            </div>
          )}

          {/* Side-by-Side Comparison Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
                Transit Lead Time Percentiles (Days)
              </h4>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="P50" fill="#0EA5E9" radius={[3, 3, 0, 0]} name="P50 Median (d)" />
                    <Bar dataKey="P90" fill="#6366F1" radius={[3, 3, 0, 0]} name="P90 Risk (d)" />
                    <Bar dataKey="P99" fill="#F43F5E" radius={[3, 3, 0, 0]} name="P99 Tail (d)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
                On-Time SLA vs. Breach Risk (%)
              </h4>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="onTimePct" fill="#10B981" radius={[3, 3, 0, 0]} name="On-Time SLA (%)" />
                    <Bar dataKey="slaRiskPct" fill="#F59E0B" radius={[3, 3, 0, 0]} name="SLA Breach Risk (%)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Side-by-Side KPI Matrix */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Carrier / Trade Lane</th>
                  <th className="px-3 py-2.5 text-right">Equip / Vol</th>
                  <th className="px-3 py-2.5 text-right">P50 (d)</th>
                  <th className="px-3 py-2.5 text-right">P90 (d)</th>
                  <th className="px-3 py-2.5 text-right">P99 (d)</th>
                  <th className="px-3 py-2.5 text-right">On-Time %</th>
                  <th className="px-3 py-2.5">Top Bottleneck Driver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparedRuns.map((run, idx) => {
                  const p90Delta = baselineRun && idx > 0 ? run.p90_days - baselineRun.p90_days : 0;
                  const isFaster = p90Delta < -0.1;
                  const isSlower = p90Delta > 0.1;
                  return (
                    <tr key={run.id} className={idx === 0 ? 'bg-indigo-50/30' : 'bg-white hover:bg-slate-50/60'}>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">
                          #{idx + 1} · {run.carrier} · {run.trade_lane}
                          {idx === 0 && (
                            <span className="ml-1.5 text-[11px] font-semibold text-indigo-700">
                              (Baseline)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {run.priority} · {new Date(run.created_at).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {run.equipment_type} · {run.fcl_volume} TEU
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {run.p50_days.toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <span>{run.p90_days.toFixed(1)}</span>
                          {idx > 0 && (isFaster || isSlower) && (
                            <span
                              className={`text-[10px] inline-flex items-center px-1 py-0.5 rounded ${
                                isFaster ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {isFaster ? (
                                <TrendingDown className="w-2.5 h-2.5 mr-0.5" />
                              ) : (
                                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                              )}
                              {p90Delta > 0 ? '+' : ''}
                              {p90Delta.toFixed(1)}d
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {run.p99_days.toFixed(1)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            run.on_time_percentage >= 80
                              ? 'text-emerald-700'
                              : run.on_time_percentage >= 60
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }
                        >
                          {run.on_time_percentage.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 truncate max-w-[200px]" title={run.top_bottleneck}>
                        {run.top_bottleneck || 'None'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
