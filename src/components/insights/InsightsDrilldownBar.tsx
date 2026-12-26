/**
 * @fileoverview Interactive SQLite Drilldown Filter Bar & Cross-Filter Breakdown Table
 * for the Insights tab.
 *
 * Enables instant client-side slicing across live SQLite `simulation_runs` by Carrier,
 * Trade Lane, and Equipment Type (20'DC vs 40'DC vs 40'HC vs LCL), with click-to-drill
 * summary rows and a real local multi-lane Monte Carlo benchmark seeder.
 */

import React, { useMemo, useState } from 'react';
import {
  Filter,
  RotateCcw,
  Layers,
  Play,
  SlidersHorizontal,
  Download,
  FileText,
} from 'lucide-react';
import type {
  SqliteEquipmentType,
  SqliteSimulationRunDetail,
} from '../../lib/sqlitePersistence';
import {
  FCL_SCENARIO_PRESETS,
  type FclMonteCarloConfig,
  type FclMonteCarloResult,
} from '../../lib/fclMonteCarloConfig';
import { runQuickFclMonteCarlo } from '../../lib/insightsMonteCarloHelper';
import {
  exportFilteredInsightsToCsv,
  exportFilteredInsightsToPdf,
} from '../../lib/insightsExport';
import { useWorkspaceStore } from '../../store/workspaceStore';

export type EquipmentFilterValue = 'ALL' | SqliteEquipmentType;

export interface InsightsDrilldownFilters {
  carrier: string;
  tradeLane: string;
  equipment: EquipmentFilterValue;
}

interface InsightsDrilldownBarProps {
  allRuns: SqliteSimulationRunDetail[];
  filteredRuns: SqliteSimulationRunDetail[];
  filters: InsightsDrilldownFilters;
  onChangeFilters: (next: InsightsDrilldownFilters) => void;
  onRefreshRuns: () => void;
  isLoading: boolean;
}

const EQUIPMENT_OPTIONS: Array<{ value: EquipmentFilterValue; label: string }> = [
  { value: 'ALL', label: 'All Equipment' },
  { value: '20DC', label: "20'DC" },
  { value: '40DC', label: "40'DC" },
  { value: '40HC', label: "40'HC" },
  { value: 'LCL', label: 'LCL' },
];

interface MultiLaneSeedSpec {
  carrier: string;
  tradeLane: string;
  destination: string;
  equipmentType: SqliteEquipmentType;
  fclVolume: number;
  presetIndex: number;
  baseDeltaDays: number;
}

const MULTI_LANE_BENCHMARKS: MultiLaneSeedSpec[] = [
  {
    carrier: 'Maersk',
    tradeLane: 'CNSHA → NLRTM',
    destination: 'Rotterdam (NLRTM)',
    equipmentType: '40HC',
    fclVolume: 14,
    presetIndex: 0,
    baseDeltaDays: 0,
  },
  {
    carrier: 'MSC',
    tradeLane: 'CNSHA → ESBCN',
    destination: 'Barcelona (ESBCN)',
    equipmentType: '20DC',
    fclVolume: 4,
    presetIndex: 1,
    baseDeltaDays: -2,
  },
  {
    carrier: 'CMA CGM',
    tradeLane: 'CNSZX → USNYC',
    destination: 'New York (USNYC)',
    equipmentType: '40HC',
    fclVolume: 18,
    presetIndex: 2,
    baseDeltaDays: 3,
  },
  {
    carrier: 'Hapag-Lloyd',
    tradeLane: 'SGSIN → DEHAM',
    destination: 'Hamburg (DEHAM)',
    equipmentType: '20DC',
    fclVolume: 5,
    presetIndex: 0,
    baseDeltaDays: -1,
  },
  {
    carrier: 'COSCO',
    tradeLane: 'CNSHA → USLAX',
    destination: 'Los Angeles (USLAX)',
    equipmentType: 'LCL',
    fclVolume: 1,
    presetIndex: 1,
    baseDeltaDays: 4,
  },
  {
    carrier: 'Maersk',
    tradeLane: 'CNSHA → NLRTM',
    destination: 'Rotterdam (NLRTM)',
    equipmentType: 'LCL',
    fclVolume: 1,
    presetIndex: 2,
    baseDeltaDays: 5,
  },
];

function executeLocalMonteCarloSample(spec: MultiLaneSeedSpec): {
  config: FclMonteCarloConfig;
  result: FclMonteCarloResult;
} {
  return runQuickFclMonteCarlo({
    presetIndex: spec.presetIndex,
    fclVolume: spec.fclVolume,
    iterations: 500,
    equipmentType: spec.equipmentType,
    baseDeltaDays: spec.baseDeltaDays,
    volumeBaseThreshold: 4,
    volumeScaleCap: 0.4,
    minFloorDays: 8,
  });
}

interface DimensionSummaryRow {
  key: string;
  label: string;
  count: number;
  avgP50: number;
  avgP90: number;
  avgOnTime: number;
  avgRisk: number;
  topBottleneck: string;
}

function aggregateByDimension(
  runs: SqliteSimulationRunDetail[],
  extractor: (r: SqliteSimulationRunDetail) => string
): DimensionSummaryRow[] {
  const groups = new Map<string, SqliteSimulationRunDetail[]>();
  runs.forEach((run) => {
    const key = extractor(run) || 'Unknown';
    const list = groups.get(key) || [];
    list.push(run);
    groups.set(key, list);
  });

  return Array.from(groups.entries())
    .map(([key, list]) => {
      const count = list.length;
      const avgP50 = list.reduce((s, r) => s + r.p50_days, 0) / count;
      const avgP90 = list.reduce((s, r) => s + r.p90_days, 0) / count;
      const avgOnTime = list.reduce((s, r) => s + r.on_time_percentage, 0) / count;
      const avgRisk = list.reduce((s, r) => s + r.risk_percentage, 0) / count;

      const bnFreq = new Map<string, number>();
      list.forEach((r) => {
        const clean = (r.top_bottleneck || 'None').split(' (+')[0].trim();
        bnFreq.set(clean, (bnFreq.get(clean) || 0) + 1);
      });
      const topBottleneck =
        Array.from(bnFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'None';

      return {
        key,
        label: key === '20DC' ? "20'DC" : key === '40DC' ? "40'DC" : key === '40HC' ? "40'HC" : key,
        count,
        avgP50,
        avgP90,
        avgOnTime,
        avgRisk,
        topBottleneck,
      };
    })
    .sort((a, b) => b.count - a.count || a.avgP90 - b.avgP90);
}

export const InsightsDrilldownBar: React.FC<InsightsDrilldownBarProps> = ({
  allRuns,
  filteredRuns,
  filters,
  onChangeFilters,
  onRefreshRuns,
  isLoading,
}) => {
  const [breakdownDim, setBreakdownDim] = useState<'carrier' | 'tradeLane' | 'equipment'>('equipment');
  const [isSeedingSuite, setIsSeedingSuite] = useState(false);

  const hasActiveFilters =
    filters.carrier !== 'ALL' || filters.tradeLane !== 'ALL' || filters.equipment !== 'ALL';

  // Unique facet options derived from live SQLite runs (sorted by frequency)
  const carrierOptions = useMemo(() => {
    const counts = new Map<string, number>();
    allRuns.forEach((r) => counts.set(r.carrier, (counts.get(r.carrier) || 0) + 1));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [allRuns]);

  const tradeLaneOptions = useMemo(() => {
    const counts = new Map<string, number>();
    allRuns.forEach((r) => counts.set(r.trade_lane, (counts.get(r.trade_lane) || 0) + 1));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [allRuns]);

  const equipmentCounts = useMemo(() => {
    const map: Record<EquipmentFilterValue, number> = {
      ALL: allRuns.length,
      '20DC': 0,
      '40DC': 0,
      '40HC': 0,
      LCL: 0,
    };
    allRuns.forEach((r) => {
      if (r.equipment_type in map) {
        map[r.equipment_type] += 1;
      }
    });
    return map;
  }, [allRuns]);

  // Slice summary KPIs computed from live filtered runs
  const sliceKpis = useMemo(() => {
    if (filteredRuns.length === 0) {
      return { avgP50: 0, avgP90: 0, avgOnTime: 0, avgRisk: 0 };
    }
    const n = filteredRuns.length;
    return {
      avgP50: filteredRuns.reduce((s, r) => s + r.p50_days, 0) / n,
      avgP90: filteredRuns.reduce((s, r) => s + r.p90_days, 0) / n,
      avgOnTime: filteredRuns.reduce((s, r) => s + r.on_time_percentage, 0) / n,
      avgRisk: filteredRuns.reduce((s, r) => s + r.risk_percentage, 0) / n,
    };
  }, [filteredRuns]);

  // Cross-filtered rows for the active breakdown dimension (applies the OTHER two filters)
  const breakdownRows = useMemo(() => {
    const baseRuns = allRuns.filter((r) => {
      if (breakdownDim !== 'carrier' && filters.carrier !== 'ALL' && r.carrier !== filters.carrier) {
        return false;
      }
      if (breakdownDim !== 'tradeLane' && filters.tradeLane !== 'ALL' && r.trade_lane !== filters.tradeLane) {
        return false;
      }
      if (breakdownDim !== 'equipment' && filters.equipment !== 'ALL' && r.equipment_type !== filters.equipment) {
        return false;
      }
      return true;
    });

    if (breakdownDim === 'carrier') {
      return aggregateByDimension(baseRuns, (r) => r.carrier);
    }
    if (breakdownDim === 'tradeLane') {
      return aggregateByDimension(baseRuns, (r) => r.trade_lane);
    }
    return aggregateByDimension(baseRuns, (r) => r.equipment_type);
  }, [allRuns, breakdownDim, filters]);

  const handleRowDrillClick = (key: string) => {
    if (breakdownDim === 'carrier') {
      onChangeFilters({
        ...filters,
        carrier: filters.carrier === key ? 'ALL' : key,
      });
    } else if (breakdownDim === 'tradeLane') {
      onChangeFilters({
        ...filters,
        tradeLane: filters.tradeLane === key ? 'ALL' : key,
      });
    } else {
      const eqKey = key as EquipmentFilterValue;
      onChangeFilters({
        ...filters,
        equipment: filters.equipment === eqKey ? 'ALL' : eqKey,
      });
    }
  };

  const handleSeedMultiLaneBenchmarks = async () => {
    setIsSeedingSuite(true);
    try {
      const store = useWorkspaceStore.getState();
      for (const spec of MULTI_LANE_BENCHMARKS) {
        const { config, result } = executeLocalMonteCarloSample(spec);
        await store.recordSimulationRun({
          runType: 'monte_carlo_fcl',
          priority: `${spec.equipmentType} · ${FCL_SCENARIO_PRESETS[spec.presetIndex % FCL_SCENARIO_PRESETS.length]?.name || 'Standard'}`,
          destination: spec.destination,
          fclVolume: spec.fclVolume,
          result,
          config,
          carrier: spec.carrier,
          tradeLane: spec.tradeLane,
          equipmentType: spec.equipmentType,
        });
      }
      onChangeFilters({ carrier: 'ALL', tradeLane: 'ALL', equipment: 'ALL' });
      onRefreshRuns();
    } finally {
      setIsSeedingSuite(false);
    }
  };

  return (
    <section
      aria-label="SQLite Insights Drilldown Filters"
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Top Bar: Title + Quiet Metadata + Actions */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Interactive SQLite Drilldown Filters
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Showing {filteredRuns.length} of {allRuns.length} recorded SQLite runs
            <span aria-hidden="true"> · </span>
            {filters.carrier === 'ALL' ? 'All Carriers' : filters.carrier}
            <span aria-hidden="true"> · </span>
            {filters.tradeLane === 'ALL' ? 'All Trade Lanes' : filters.tradeLane}
            <span aria-hidden="true"> · </span>
            {filters.equipment === 'ALL' ? 'All Equipment' : EQUIPMENT_OPTIONS.find((e) => e.value === filters.equipment)?.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {filteredRuns.length > 0 && (
            <>
              <button
                id="insights-export-slice-csv-btn"
                type="button"
                onClick={() => exportFilteredInsightsToCsv(filteredRuns, filters)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Download the currently filtered SQLite simulation runs as CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                id="insights-export-slice-pdf-btn"
                type="button"
                onClick={() =>
                  void exportFilteredInsightsToPdf(filteredRuns, filters, {
                    totalCount: allRuns.length,
                    filteredCount: filteredRuns.length,
                    avgP50: sliceKpis.avgP50,
                    avgP90: sliceKpis.avgP90,
                    avgOnTimePct: sliceKpis.avgOnTime,
                  })
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Generate a client-side PDF analytics report for this filtered SQLite slice"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
            </>
          )}
          {hasActiveFilters && (
            <button
              id="insights-reset-drilldown-btn"
              type="button"
              onClick={() => onChangeFilters({ carrier: 'ALL', tradeLane: 'ALL', equipment: 'ALL' })}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
          <button
            id="insights-seed-multilane-btn"
            type="button"
            disabled={isSeedingSuite || isLoading}
            onClick={() => void handleSeedMultiLaneBenchmarks()}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Run and save 6 local Monte Carlo benchmarks across Maersk, MSC, CMA CGM, Hapag-Lloyd, COSCO and 20DC/40HC/LCL"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isSeedingSuite ? 'Logging 6 Runs...' : 'Log Multi-Lane Suite (6 Runs)'}</span>
          </button>
        </div>
      </div>

      {/* Interactive Filter Controls Row */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        {/* Equipment Segmented Control (20DC vs 40DC vs 40HC vs LCL) */}
        <div className="lg:col-span-5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Equipment Type
          </label>
          <div
            role="group"
            aria-label="Filter by equipment type"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-full sm:w-auto"
          >
            {EQUIPMENT_OPTIONS.map((opt) => {
              const active = filters.equipment === opt.value;
              const count = equipmentCounts[opt.value];
              return (
                <button
                  key={opt.value}
                  id={`insights-filter-equip-${opt.value.toLowerCase()}`}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, equipment: opt.value })}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                  <span className="ml-1 text-[11px] opacity-70">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Carrier Dropdown Filter */}
        <div className="lg:col-span-3">
          <label
            htmlFor="insights-filter-carrier"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Ocean Carrier
          </label>
          <select
            id="insights-filter-carrier"
            value={filters.carrier}
            onChange={(e) => onChangeFilters({ ...filters, carrier: e.target.value })}
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Carriers ({allRuns.length})</option>
            {carrierOptions.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.count} {c.count === 1 ? 'run' : 'runs'})
              </option>
            ))}
          </select>
        </div>

        {/* Trade Lane Dropdown Filter */}
        <div className="lg:col-span-4">
          <label
            htmlFor="insights-filter-lane"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Trade Lane (POL → POD)
          </label>
          <select
            id="insights-filter-lane"
            value={filters.tradeLane}
            onChange={(e) => onChangeFilters({ ...filters, tradeLane: e.target.value })}
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Trade Lanes ({allRuns.length})</option>
            {tradeLaneOptions.map((lane) => (
              <option key={lane.name} value={lane.name}>
                {lane.name} ({lane.count} {lane.count === 1 ? 'run' : 'runs'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Slice Metrics Strip (Clean Hairline Grid — No Nested Cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
        <div className="px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Filtered Runs</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {filteredRuns.length}
            <span className="text-xs font-normal text-slate-400 ml-1">/ {allRuns.length}</span>
          </div>
        </div>
        <div className="px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg P50 Median Transit</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {filteredRuns.length > 0 ? `${sliceKpis.avgP50.toFixed(1)}d` : '—'}
          </div>
        </div>
        <div className="px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg P90 Tail Risk</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {filteredRuns.length > 0 ? `${sliceKpis.avgP90.toFixed(1)}d` : '—'}
          </div>
        </div>
        <div className="px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">On-Time SLA Attainment</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              filteredRuns.length === 0
                ? 'text-slate-400'
                : sliceKpis.avgOnTime >= 80
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : sliceKpis.avgOnTime >= 60
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {filteredRuns.length > 0 ? `${sliceKpis.avgOnTime.toFixed(1)}%` : '—'}
          </div>
        </div>
      </div>

      {/* Click-to-Drill Breakdown Table */}
      {allRuns.length > 0 && (
        <div>
          <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <span>Performance Breakdown</span>
              <span className="font-normal text-slate-400">· Click any row to filter charts below</span>
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {([
                { id: 'equipment', label: 'By Equipment' },
                { id: 'carrier', label: 'By Carrier' },
                { id: 'tradeLane', label: 'By Trade Lane' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBreakdownDim(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    breakdownDim === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-2.5 font-semibold">
                    {breakdownDim === 'carrier'
                      ? 'Carrier'
                      : breakdownDim === 'tradeLane'
                        ? 'Trade Lane'
                        : 'Equipment'}
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right">Runs</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Avg P50 (d)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Avg P90 (d)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">On-Time SLA</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Breach Risk</th>
                  <th className="px-6 py-2.5 font-semibold">Primary Bottleneck</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {breakdownRows.map((row) => {
                  const isRowActive =
                    (breakdownDim === 'carrier' && filters.carrier === row.key) ||
                    (breakdownDim === 'tradeLane' && filters.tradeLane === row.key) ||
                    (breakdownDim === 'equipment' && filters.equipment === row.key);

                  return (
                    <tr
                      key={row.key}
                      onClick={() => handleRowDrillClick(row.key)}
                      className={`cursor-pointer transition-colors ${
                        isRowActive
                          ? 'bg-blue-50/80 dark:bg-blue-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-6 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Filter
                            className={`w-3 h-3 ${
                              isRowActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                          <span>{row.label}</span>
                          {isRowActive && (
                            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                              (Active)
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.count}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.avgP50.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {row.avgP90.toFixed(1)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                          row.avgOnTime >= 80
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.avgOnTime >= 60
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {row.avgOnTime.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {row.avgRisk.toFixed(1)}%
                      </td>
                      <td
                        className="px-6 py-2.5 text-slate-600 dark:text-slate-400 truncate max-w-[220px]"
                        title={row.topBottleneck}
                      >
                        {row.topBottleneck}
                      </td>
                    </tr>
                  );
                })}
                {breakdownRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-6 text-center text-slate-400">
                      No SQLite runs match the current cross-filter combination.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
