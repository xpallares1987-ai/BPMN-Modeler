import React, { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import {
  CATEGORY_LABELS,
  FCL_SCENARIO_PRESETS,
  estimateAnalyticalExpectedDelay,
  getTradeLaneBaselineDays,
  type BottleneckCategory,
  type DistributionModel,
  type FclBottleneckParameter,
  type FclMonteCarloConfig,
  type FclMonteCarloResult,
} from '../../../lib/fclMonteCarloConfig';
import { TornadoSensitivityChart } from '../../charts/TornadoSensitivityChart';

interface MonteCarloBottleneckPanelProps {
  config: FclMonteCarloConfig;
  onChangeConfig: (next: FclMonteCarloConfig) => void;
  results: FclMonteCarloResult | null;
  isSimulating: boolean;
  onRunSimulation: () => void;
  onBackToProcessMap: () => void;
  origin: string;
  destination: string;
  fclVolume: number;
  priority: string;
}

const ITERATION_OPTIONS = [500, 1000, 2500, 5000, 10000];

const CATEGORY_FILTER_OPTIONS: { id: 'all' | BottleneckCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'origin', label: 'Origin' },
  { id: 'carrier', label: 'Carrier' },
  { id: 'maritime', label: 'Maritime' },
  { id: 'destination', label: 'Destination' },
  { id: 'customs', label: 'Customs' },
  { id: 'custom', label: 'Custom' },
];

export function MonteCarloBottleneckPanel({
  config,
  onChangeConfig,
  results,
  isSimulating,
  onRunSimulation,
  onBackToProcessMap,
  origin,
  destination,
  fclVolume,
  priority,
}: MonteCarloBottleneckPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | BottleneckCategory>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<BottleneckCategory>('custom');
  const [newDesc, setNewDesc] = useState('');
  const [newProb, setNewProb] = useState(20);
  const [newMin, setNewMin] = useState(1.0);
  const [newMode, setNewMode] = useState(2.5);
  const [newMax, setNewMax] = useState(6.0);
  const [newVolumeSensitive, setNewVolumeSensitive] = useState(false);
  const [hoveredBinIndex, setHoveredBinIndex] = useState<number | null>(null);

  const laneBaselineDays = useMemo(
    () => getTradeLaneBaselineDays(origin, destination),
    [origin, destination]
  );

  const analyticalEstimate = useMemo(
    () => estimateAnalyticalExpectedDelay(config),
    [config]
  );

  const filteredBottlenecks = useMemo(() => {
    if (categoryFilter === 'all') return config.bottlenecks;
    return config.bottlenecks.filter((b) => b.category === categoryFilter);
  }, [config.bottlenecks, categoryFilter]);

  const updateField = <K extends keyof FclMonteCarloConfig>(
    key: K,
    value: FclMonteCarloConfig[K]
  ) => {
    onChangeConfig({
      ...config,
      presetId: 'custom',
      [key]: value,
    });
  };

  const updateBottleneck = (
    id: string,
    patch: Partial<FclBottleneckParameter>
  ) => {
    const nextBottlenecks = config.bottlenecks.map((item) => {
      if (item.id !== id) return item;
      const merged = { ...item, ...patch };
      const min = Math.max(0, Number.isFinite(merged.minDelayDays) ? merged.minDelayDays : 0);
      const max = Math.max(min, Number.isFinite(merged.maxDelayDays) ? merged.maxDelayDays : min);
      const mode = Math.max(
        min,
        Math.min(max, Number.isFinite(merged.modeDelayDays) ? merged.modeDelayDays : min)
      );
      return {
        ...merged,
        probabilityPct: Math.max(0, Math.min(100, Number(merged.probabilityPct) || 0)),
        minDelayDays: min,
        modeDelayDays: mode,
        maxDelayDays: max,
      };
    });
    onChangeConfig({
      ...config,
      presetId: 'custom',
      bottlenecks: nextBottlenecks,
    });
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = FCL_SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChangeConfig({
      presetId: preset.id,
      ...preset.config,
      baseOceanTransitDays: laneBaselineDays,
      bottlenecks: preset.config.bottlenecks.map((b) => ({ ...b })),
    });
  };

  const handleResetDefaults = () => {
    handleApplyPreset(FCL_SCENARIO_PRESETS[0].id);
  };

  const handleAddCustomBottleneck = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const min = Math.max(0, newMin);
    const max = Math.max(min, newMax);
    const mode = Math.max(min, Math.min(max, newMode));

    const created: FclBottleneckParameter = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      category: newCategory,
      description: newDesc.trim() || 'Custom FCL ocean transit bottleneck factor.',
      enabled: true,
      probabilityPct: Math.max(0, Math.min(100, newProb)),
      minDelayDays: min,
      modeDelayDays: mode,
      maxDelayDays: max,
      volumeSensitive: newVolumeSensitive,
      isCustom: true,
    };

    onChangeConfig({
      ...config,
      presetId: 'custom',
      bottlenecks: [...config.bottlenecks, created],
    });

    setNewName('');
    setNewDesc('');
    setNewProb(20);
    setNewMin(1.0);
    setNewMode(2.5);
    setNewMax(6.0);
    setNewVolumeSensitive(false);
    setShowAddForm(false);
  };

  const handleRemoveBottleneck = (id: string) => {
    onChangeConfig({
      ...config,
      presetId: 'custom',
      bottlenecks: config.bottlenecks.filter((b) => b.id !== id),
    });
  };

  const handleExportConfig = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      corridor: { origin, destination, fclVolume, priority },
      config,
      latestSummary: results
        ? {
            mean: results.mean,
            p50: results.p50,
            p90: results.p90,
            p99: results.p99,
            riskPercentage: results.riskPercentage,
            bottleneckBreakdown: results.bottleneckBreakdown,
            tornadoSensitivity: results.tornadoSensitivity,
          }
        : null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    saveAs(blob, `fcl-montecarlo-bottlenecks-${Date.now()}.json`);
  };

  const maxBinCount = results
    ? Math.max(1, ...results.bins.map((b) => b.count))
    : 1;

  const riskSeverity =
    !results
      ? null
      : results.riskPercentage >= 35
      ? { label: 'High Breach Risk', textClass: 'text-red-700 dark:text-red-400' }
      : results.riskPercentage >= 15
      ? { label: 'Elevated Risk', textClass: 'text-amber-700 dark:text-amber-400' }
      : { label: 'Within SLA', textClass: 'text-emerald-700 dark:text-emerald-400' };

  return (
    <div
      id="fcl-montecarlo-bottleneck-panel"
      className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6"
    >
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Workspace Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              FCL Ocean Transit Bottleneck Configuration
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
              <span>{origin} to {destination}</span>
              <span aria-hidden="true">·</span>
              <span>{fclVolume} TEU batch</span>
              <span aria-hidden="true">·</span>
              <span>{priority} priority</span>
              <span aria-hidden="true">·</span>
              <span>
                {analyticalEstimate.enabledCount} of {config.bottlenecks.length} bottlenecks active
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              id="mc-export-config-btn"
              type="button"
              onClick={handleExportConfig}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              id="mc-reset-defaults-btn"
              type="button"
              onClick={handleResetDefaults}
              disabled={isSimulating}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              id="mc-back-to-bpmn-btn"
              type="button"
              onClick={onBackToProcessMap}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Process Map</span>
            </button>
            <button
              id="mc-run-bottleneck-sim-btn"
              type="button"
              onClick={onRunSimulation}
              disabled={isSimulating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isSimulating ? 'Running...' : 'Run Simulation'}</span>
            </button>
          </div>
        </div>

        {/* Scenario Presets & Global Stochastic Controls */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Scenario Presets and Sampling Parameters
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Load an ocean disruption profile or adjust global voyage baselines and stochastic curve settings.
              </p>
            </div>
            <div
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
              role="group"
              aria-label="FCL Ocean Scenario Presets"
            >
              {FCL_SCENARIO_PRESETS.map((preset) => {
                const isActive = config.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    id={`mc-preset-${preset.id}-btn`}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    disabled={isSimulating}
                    title={preset.summary}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-1.5">
              <label
                htmlFor="mc-iterations-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Iterations
              </label>
              <select
                id="mc-iterations-select"
                value={config.iterations}
                onChange={(e) => updateField('iterations', Number(e.target.value))}
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {ITERATION_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString()} runs
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mc-distribution-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Distribution Curve
              </label>
              <select
                id="mc-distribution-select"
                value={config.distributionModel}
                onChange={(e) =>
                  updateField('distributionModel', e.target.value as DistributionModel)
                }
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="lognormal">Log-Normal (Right Tail)</option>
                <option value="triangular">Triangular (Min/Mode/Max)</option>
                <option value="normal">Normal (Gaussian)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="mc-base-ocean-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Ocean Voyage (d)
                </label>
                {config.baseOceanTransitDays !== laneBaselineDays && (
                  <button
                    type="button"
                    onClick={() => updateField('baseOceanTransitDays', laneBaselineDays)}
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    title={`Sync to ${laneBaselineDays}d corridor estimate`}
                  >
                    Sync {laneBaselineDays}d
                  </button>
                )}
              </div>
              <input
                id="mc-base-ocean-input"
                type="number"
                min={5}
                max={90}
                step={0.5}
                value={config.baseOceanTransitDays}
                onChange={(e) =>
                  updateField('baseOceanTransitDays', Math.max(5, parseFloat(e.target.value) || 5))
                }
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mc-landside-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Landside & Port (d)
              </label>
              <input
                id="mc-landside-input"
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={config.landsideHandlingDays}
                onChange={(e) =>
                  updateField('landsideHandlingDays', Math.max(0, parseFloat(e.target.value) || 0))
                }
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mc-sla-target-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                SLA Target (d)
              </label>
              <input
                id="mc-sla-target-input"
                type="number"
                min={10}
                max={150}
                step={1}
                value={config.slaTargetDays}
                onChange={(e) =>
                  updateField('slaTargetDays', Math.max(10, parseInt(e.target.value, 10) || 10))
                }
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mc-seed-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Random Seed
              </label>
              <input
                id="mc-seed-input"
                type="number"
                placeholder="Random"
                value={config.randomSeed ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  updateField('randomSeed', val === '' ? null : parseInt(val, 10) || 0);
                }}
                disabled={isSimulating}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <div className="flex items-center gap-3">
              <label htmlFor="mc-voyage-volatility-range" className="font-medium text-slate-700 dark:text-slate-300">
                Base Voyage Volatility (σ):
              </label>
              <input
                id="mc-voyage-volatility-range"
                type="range"
                min={0}
                max={8}
                step={0.2}
                value={config.voyageVolatilityDays}
                onChange={(e) => updateField('voyageVolatilityDays', parseFloat(e.target.value))}
                disabled={isSimulating}
                className="w-32 accent-blue-600"
              />
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-12">
                ±{config.voyageVolatilityDays.toFixed(1)}d
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span>
                Baseline:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {(config.baseOceanTransitDays + config.landsideHandlingDays).toFixed(1)}d
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Analytical Bottleneck Add:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  +{analyticalEstimate.expectedBottleneckDays.toFixed(1)}d
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Est. Mean:{' '}
                <strong className="font-mono text-blue-700 dark:text-blue-400">
                  {analyticalEstimate.expectedTotalDays.toFixed(1)}d
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Main 2-Column Workspace Split */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Bottleneck Parameter Configuration Table */}
          <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    FCL Bottleneck Factors
                  </h3>
                </div>
                <button
                  id="mc-toggle-add-bottleneck-btn"
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  disabled={isSimulating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{showAddForm ? 'Cancel' : 'Add Custom Factor'}</span>
                </button>
              </div>

              {/* Category Filter Controls */}
              <div
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit"
                role="group"
                aria-label="Filter bottlenecks by stage"
              >
                {CATEGORY_FILTER_OPTIONS.map((opt) => {
                  const isActive = categoryFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategoryFilter(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inline Add Custom Bottleneck Form */}
            {showAddForm && (
              <form
                id="mc-add-custom-bottleneck-form"
                onSubmit={handleAddCustomBottleneck}
                className="p-5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="mc-new-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Bottleneck Name
                    </label>
                    <input
                      id="mc-new-name"
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g., Reefer Plug Shortage or Rail Ramp Dwell"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="mc-new-category"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Stage Category
                    </label>
                    <select
                      id="mc-new-category"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as BottleneckCategory)}
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="mc-new-desc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Operational Cause (Optional)
                  </label>
                  <input
                    id="mc-new-desc"
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Short description of trigger condition"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="mc-new-prob" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Probability (%)
                    </label>
                    <input
                      id="mc-new-prob"
                      type="number"
                      min={0}
                      max={100}
                      value={newProb}
                      onChange={(e) => setNewProb(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="mc-new-min" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Min Delay (d)
                    </label>
                    <input
                      id="mc-new-min"
                      type="number"
                      min={0}
                      max={60}
                      step={0.5}
                      value={newMin}
                      onChange={(e) => setNewMin(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="mc-new-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Likely Delay (d)
                    </label>
                    <input
                      id="mc-new-mode"
                      type="number"
                      min={0}
                      max={60}
                      step={0.5}
                      value={newMode}
                      onChange={(e) => setNewMode(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="mc-new-max" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Max Delay (d)
                    </label>
                    <input
                      id="mc-new-max"
                      type="number"
                      min={0}
                      max={90}
                      step={0.5}
                      value={newMax}
                      onChange={(e) => setNewMax(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newVolumeSensitive}
                      onChange={(e) => setNewVolumeSensitive(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Scale severity with FCL container batch size (TEUs)</span>
                  </label>
                  <button
                    id="mc-save-custom-bottleneck-btn"
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                  >
                    Add Factor
                  </button>
                </div>
              </form>
            )}

            {/* Bottleneck List */}
            {filteredBottlenecks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>No bottleneck factors match this stage filter.</p>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer"
                >
                  Show all factors
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredBottlenecks.map((item) => {
                  const expectedAdd = item.enabled
                    ? (item.probabilityPct / 100) *
                      ((item.minDelayDays + 4 * item.modeDelayDays + item.maxDelayDays) / 6)
                    : 0;

                  return (
                    <div
                      key={item.id}
                      className={`p-4 sm:px-5 transition-colors ${
                        item.enabled
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-950/60 opacity-65'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            id={`mc-enable-${item.id}`}
                            type="checkbox"
                            checked={item.enabled}
                            onChange={(e) =>
                              updateBottleneck(item.id, { enabled: e.target.checked })
                            }
                            disabled={isSimulating}
                            aria-label={`Enable ${item.name}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <label
                              htmlFor={`mc-enable-${item.id}`}
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer block"
                            >
                              {item.name}
                            </label>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span>{CATEGORY_LABELS[item.category]}</span>
                              {item.volumeSensitive && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>TEU volume sensitive</span>
                                </>
                              )}
                            </div>
                            {item.description && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {item.enabled ? `+${expectedAdd.toFixed(2)}d avg` : 'Disabled'}
                          </span>
                          {item.isCustom && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBottleneck(item.id)}
                              disabled={isSimulating}
                              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors cursor-pointer"
                              aria-label={`Remove ${item.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Parameter Controls Row */}
                      <div className="mt-3 pl-7 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-5 space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <label
                              htmlFor={`mc-prob-${item.id}`}
                              className="text-slate-600 dark:text-slate-400"
                            >
                              Trigger Probability
                            </label>
                            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {item.probabilityPct}%
                            </span>
                          </div>
                          <input
                            id={`mc-prob-${item.id}`}
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={item.probabilityPct}
                            onChange={(e) =>
                              updateBottleneck(item.id, {
                                probabilityPct: Number(e.target.value),
                              })
                            }
                            disabled={!item.enabled || isSimulating}
                            className="w-full accent-blue-600 disabled:opacity-40"
                          />
                        </div>

                        <div className="md:col-span-7 grid grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <label
                              htmlFor={`mc-min-${item.id}`}
                              className="block text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              Min (d)
                            </label>
                            <input
                              id={`mc-min-${item.id}`}
                              type="number"
                              min={0}
                              max={60}
                              step={0.5}
                              value={item.minDelayDays}
                              onChange={(e) =>
                                updateBottleneck(item.id, {
                                  minDelayDays: parseFloat(e.target.value) || 0,
                                })
                              }
                              disabled={!item.enabled || isSimulating}
                              className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor={`mc-mode-${item.id}`}
                              className="block text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              Likely (d)
                            </label>
                            <input
                              id={`mc-mode-${item.id}`}
                              type="number"
                              min={0}
                              max={60}
                              step={0.5}
                              value={item.modeDelayDays}
                              onChange={(e) =>
                                updateBottleneck(item.id, {
                                  modeDelayDays: parseFloat(e.target.value) || 0,
                                })
                              }
                              disabled={!item.enabled || isSimulating}
                              className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor={`mc-max-${item.id}`}
                              className="block text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              Max (d)
                            </label>
                            <input
                              id={`mc-max-${item.id}`}
                              type="number"
                              min={0}
                              max={90}
                              step={0.5}
                              value={item.maxDelayDays}
                              onChange={(e) =>
                                updateBottleneck(item.id, {
                                  maxDelayDays: parseFloat(e.target.value) || 0,
                                })
                              }
                              disabled={!item.enabled || isSimulating}
                              className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Live Stochastic Output, Histogram & Bottleneck Attribution */}
          <section className="xl:col-span-5 space-y-6">
            {!results ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Simulation Output Preview
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Run the Monte Carlo engine to sample{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {config.iterations.toLocaleString()}
                    </span>{' '}
                    stochastic ocean voyages across your configured FCL bottleneck probabilities and view percentile tail risks.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Baseline</div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {(config.baseOceanTransitDays + config.landsideHandlingDays).toFixed(1)}d
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Est. Delay</div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                      +{analyticalEstimate.expectedBottleneckDays.toFixed(1)}d
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">SLA Target</div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {config.slaTargetDays}d
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onRunSimulation}
                  disabled={isSimulating}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isSimulating ? 'Running Simulation...' : 'Run Monte Carlo Simulation'}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Percentile & SLA Summary */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Transit Time Distribution
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {results.samplesCount.toLocaleString()} runs · {results.distributionModel}
                        {results.randomSeed !== null ? ` · seed ${results.randomSeed}` : ''}
                      </p>
                    </div>
                    {riskSeverity && (
                      <div className={`text-xs font-semibold tabular-nums ${riskSeverity.textClass}`}>
                        {riskSeverity.label} · {results.riskPercentage.toFixed(1)}% breach
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Mean</div>
                      <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {results.mean.toFixed(1)}d
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        σ {results.stdDev.toFixed(1)}d
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">P50 Median</div>
                      <div className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {results.p50.toFixed(1)}d
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">P90 Risk</div>
                      <div className="text-base font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                        {results.p90.toFixed(1)}d
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">P99 Tail</div>
                      <div className="text-base font-mono font-semibold tabular-nums text-red-700 dark:text-red-400 mt-0.5">
                        {results.p99.toFixed(1)}d
                      </div>
                    </div>
                  </div>

                  {/* Clean Interactive SVG Histogram with SLA Threshold Marker */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>
                        Range: {results.min.toFixed(1)}d to {results.max.toFixed(1)}d
                      </span>
                      <span>
                        SLA Threshold: {results.slaTargetDays}d ({results.onTimePercentage.toFixed(1)}% on-time)
                      </span>
                    </div>

                    <div className="relative">
                      {hoveredBinIndex !== null && results.bins[hoveredBinIndex] && (
                        <div className="absolute top-0 right-0 z-10 px-2 py-0.5 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-mono tabular-nums rounded pointer-events-none">
                          {results.bins[hoveredBinIndex].range}:{' '}
                          {results.bins[hoveredBinIndex].count.toLocaleString()} runs (
                          {((results.bins[hoveredBinIndex].count / results.samplesCount) * 100).toFixed(1)}%)
                        </div>
                      )}
                      <svg
                        viewBox="0 0 360 140"
                        className="w-full h-40 overflow-visible"
                        role="img"
                        aria-label="Monte Carlo lead time distribution histogram"
                      >
                        <line
                          x1={0}
                          y1={132}
                          x2={360}
                          y2={132}
                          className="stroke-slate-200 dark:stroke-slate-800"
                          strokeWidth={1}
                        />
                        {results.bins.map((bin, idx) => {
                          const slotWidth = 360 / Math.max(1, results.bins.length);
                          const barWidth = Math.max(8, slotWidth - 4);
                          const x = idx * slotWidth + 2;
                          const barHeight = Math.max(4, Math.round((bin.count / maxBinCount) * 116));
                          const y = 132 - barHeight;
                          const isHovered = hoveredBinIndex === idx;
                          const isDimmed = hoveredBinIndex !== null && !isHovered;
                          return (
                            <rect
                              key={`${bin.range}-${idx}`}
                              x={x}
                              y={y}
                              width={barWidth}
                              height={barHeight}
                              rx={2}
                              onMouseEnter={() => setHoveredBinIndex(idx)}
                              onMouseLeave={() => setHoveredBinIndex(null)}
                              className={`cursor-pointer transition-opacity ${
                                bin.exceedsSla
                                  ? 'fill-red-500/85 dark:fill-red-500/80'
                                  : 'fill-blue-600/85 dark:fill-blue-500/80'
                              } ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
                            />
                          );
                        })}
                        {results.max > results.min &&
                          results.slaTargetDays >= results.min &&
                          results.slaTargetDays <= results.max && (() => {
                            const ratio =
                              (results.slaTargetDays - results.min) /
                              Math.max(0.01, results.max - results.min);
                            const slaX = Math.max(4, Math.min(356, ratio * 360));
                            return (
                              <g>
                                <line
                                  x1={slaX}
                                  y1={8}
                                  x2={slaX}
                                  y2={132}
                                  className="stroke-red-600 dark:stroke-red-400"
                                  strokeWidth={1.5}
                                  strokeDasharray="3 3"
                                />
                              </g>
                            );
                          })()}
                      </svg>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{results.bins[0]?.range}</span>
                      <span>
                        {results.bins[Math.floor(results.bins.length / 2)]?.range}
                      </span>
                      <span>{results.bins[results.bins.length - 1]?.range}</span>
                    </div>
                  </div>
                </div>

                {/* Recharts Tornado Sensitivity Chart (Port Dwell & Customs Delays) */}
                {results.tornadoSensitivity && results.tornadoSensitivity.length > 0 && (
                  <TornadoSensitivityChart drivers={results.tornadoSensitivity} />
                )}

                {/* Bottleneck Attribution Table */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Bottleneck Delay Attribution
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Average added days contributed per enabled bottleneck across all runs.
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      +{results.expectedBottleneckDelayDays.toFixed(1)}d total
                    </span>
                  </div>

                  {results.bottleneckBreakdown.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                      All bottleneck factors are currently disabled. Enable at least one factor to inspect delay attribution.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <th className="py-2.5 pl-5 pr-2">Factor</th>
                            <th className="py-2.5 px-2 text-right">Hit Rate</th>
                            <th className="py-2.5 px-2 text-right">Avg Impact</th>
                            <th className="py-2.5 pl-2 pr-5 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                          {results.bottleneckBreakdown.map((stat) => (
                            <tr
                              key={stat.id}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                            >
                              <td className="py-2.5 pl-5 pr-2">
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {stat.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {stat.avgDelayWhenTriggered > 0
                                    ? `${stat.avgDelayWhenTriggered.toFixed(1)}d avg when triggered · max ${stat.maxDelayObserved.toFixed(1)}d`
                                    : 'Did not trigger'}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {stat.triggerRatePct.toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                +{stat.avgContributionDays.toFixed(2)}d
                              </td>
                              <td className="py-2.5 pl-2 pr-5 text-right">
                                <div className="inline-flex flex-col items-end gap-1 min-w-14">
                                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {stat.shareOfAddedDelayPct.toFixed(0)}%
                                  </span>
                                  <svg
                                    viewBox="0 0 56 6"
                                    className="w-14 h-1.5 overflow-hidden rounded-full"
                                    aria-hidden="true"
                                  >
                                    <rect
                                      x={0}
                                      y={0}
                                      width={56}
                                      height={6}
                                      rx={3}
                                      className="fill-slate-100 dark:fill-slate-800"
                                    />
                                    <rect
                                      x={0}
                                      y={0}
                                      width={Math.min(
                                        56,
                                        Math.round((stat.shareOfAddedDelayPct / 100) * 56)
                                      )}
                                      height={6}
                                      rx={3}
                                      className="fill-blue-600 dark:fill-blue-500"
                                    />
                                  </svg>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
