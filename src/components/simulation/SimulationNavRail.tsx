import React from 'react';
import {
  Activity,
  Compass,
  DollarSign,
  FileCode2,
  FlaskConical,
  Play,
  Scale,
  TrendingUp,
  Zap,
} from 'lucide-react';

export type SimulationViewTab =
  | 'single'
  | 'runner'
  | 'quotes'
  | 'ops'
  | 'decision'
  | 'rates'
  | 'comparison'
  | 'montecarlo'
  | 'sensitivity';

export type SimulationOpsSubView =
  | 'shipments'
  | 'claims'
  | 'rfq'
  | 'schedule'
  | 'cfs'
  | 'playbooks'
  | 'calculators'
  | 'hs_customs'
  | 'route'
  | 'load';

export const OPS_SUB_VIEW_ITEMS: ReadonlyArray<{ id: SimulationOpsSubView; label: string }> = [
  { id: 'shipments', label: 'Shipments' },
  { id: 'rfq', label: 'RFQ Bids' },
  { id: 'schedule', label: 'Sailings' },
  { id: 'cfs', label: 'CFS Cutoffs' },
  { id: 'claims', label: 'Claims' },
  { id: 'playbooks', label: 'Playbooks' },
  { id: 'calculators', label: 'D&D · CO₂' },
  { id: 'hs_customs', label: 'HS Duty' },
  { id: 'route', label: 'Route' },
  { id: 'load', label: 'Load Plan' },
];

interface SimulationNavRailProps {
  activeViewTab: SimulationViewTab;
  setActiveViewTab: (tab: SimulationViewTab) => void;
  opsSubView: SimulationOpsSubView;
  setOpsSubView: (view: SimulationOpsSubView) => void;
  watchMode: boolean;
  setWatchMode: (next: boolean) => void;
  onShowMonteCarloConfig: () => void;
  onOpenScenarioCompare: () => void;
  onOpenE2eRunner: () => void;
  onOpenEdiExporter: () => void;
}

export const SimulationNavRail: React.FC<SimulationNavRailProps> = ({
  activeViewTab,
  setActiveViewTab,
  opsSubView,
  setOpsSubView,
  watchMode,
  setWatchMode,
  onShowMonteCarloConfig,
  onOpenScenarioCompare,
  onOpenE2eRunner,
  onOpenEdiExporter,
}) => {
  return (
    <div className="p-4 sm:p-5 border-b border-gray-200 dark:border-slate-800 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-indigo-950/50">
      <div className="flex flex-col gap-2 mb-2">
        <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
          <Activity className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          Process Analytics
        </h2>

        <div className="grid grid-cols-2 gap-1 bg-white/90 dark:bg-slate-950/70 p-1 rounded-md border border-gray-200 dark:border-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveViewTab(activeViewTab === 'runner' ? 'runner' : 'single')}
            className={`px-2 py-1.5 rounded transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              activeViewTab === 'single' || activeViewTab === 'runner'
                ? 'bg-slate-900 dark:bg-sky-600 text-white shadow-xs'
                : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <Play className="w-3 h-3" /> Flow &amp; Runner
          </button>
          <button
            id="simulation-tab-quotes-view-btn"
            type="button"
            onClick={() =>
              setActiveViewTab(
                activeViewTab === 'rates' || activeViewTab === 'decision'
                  ? activeViewTab
                  : 'quotes'
              )
            }
            className={`px-2 py-1.5 rounded transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              activeViewTab === 'quotes' || activeViewTab === 'rates' || activeViewTab === 'decision'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <DollarSign className="w-3 h-3" /> Quotes &amp; Rates
          </button>
          <button
            id="simulation-tab-ops-view-btn"
            type="button"
            onClick={() => setActiveViewTab('ops')}
            className={`px-2 py-1.5 rounded transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              activeViewTab === 'ops'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <Compass className="w-3 h-3" /> Ops &amp; Shipments
          </button>
          <button
            id="simulation-tab-montecarlo-btn"
            type="button"
            onClick={() => {
              if (activeViewTab !== 'comparison' && activeViewTab !== 'sensitivity') {
                setActiveViewTab('montecarlo');
                onShowMonteCarloConfig();
              }
            }}
            className={`px-2 py-1.5 rounded transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              activeViewTab === 'montecarlo' ||
              activeViewTab === 'comparison' ||
              activeViewTab === 'sensitivity'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <TrendingUp className="w-3 h-3" /> Risk &amp; MC
          </button>
        </div>

        {/* Contextual Sub-Mode Switcher for Active Pillar */}
        {(activeViewTab === 'single' || activeViewTab === 'runner') && (
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded text-[11px] font-semibold">
            <button
              id="simulation-tab-runner-view-btn"
              type="button"
              onClick={() => setActiveViewTab('runner')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'runner'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Form → DMN → BPMN
            </button>
            <button
              type="button"
              onClick={() => setActiveViewTab('single')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'single'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              BPMN Playback
            </button>
          </div>
        )}

        {(activeViewTab === 'quotes' ||
          activeViewTab === 'rates' ||
          activeViewTab === 'decision') && (
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setActiveViewTab('quotes')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'quotes'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Quote Builder
            </button>
            <button
              id="simulation-tab-rates-view-btn"
              type="button"
              onClick={() => setActiveViewTab('rates')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'rates'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Landed Cost
            </button>
            <button
              id="simulation-tab-dmn-view-btn"
              type="button"
              onClick={() => setActiveViewTab('decision')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'decision'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              DMN Rules
            </button>
          </div>
        )}

        {activeViewTab === 'ops' && (
          <div className="flex flex-wrap gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded text-[11px] font-semibold">
            {OPS_SUB_VIEW_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setOpsSubView(item.id)}
                className={`flex-1 min-w-[74px] px-2 py-1 rounded transition-colors cursor-pointer ${
                  opsSubView === item.id
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Quick Cross-Layer Verification, Comparison & EDI Launchers */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <button
            type="button"
            onClick={onOpenScenarioCompare}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-white/90 dark:bg-slate-900/90 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold transition-colors cursor-pointer"
          >
            <Scale className="w-3 h-3 shrink-0" />
            <span>Compare</span>
          </button>
          <button
            type="button"
            onClick={onOpenE2eRunner}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-sky-200 dark:border-sky-800/70 bg-white/90 dark:bg-slate-900/90 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[10px] font-semibold transition-colors cursor-pointer"
          >
            <FlaskConical className="w-3 h-3 shrink-0" />
            <span>E2E</span>
          </button>
          <button
            type="button"
            onClick={onOpenEdiExporter}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-violet-200 dark:border-violet-800/70 bg-white/90 dark:bg-slate-900/90 hover:bg-violet-50 dark:hover:bg-violet-950/40 text-violet-700 dark:text-violet-300 text-[10px] font-semibold transition-colors cursor-pointer"
          >
            <FileCode2 className="w-3 h-3 shrink-0" />
            <span>EDI/XML</span>
          </button>
        </div>

        {(activeViewTab === 'montecarlo' ||
          activeViewTab === 'comparison' ||
          activeViewTab === 'sensitivity') && (
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setActiveViewTab('montecarlo');
                onShowMonteCarloConfig();
              }}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'montecarlo'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Monte Carlo
            </button>
            <button
              type="button"
              onClick={() => setActiveViewTab('comparison')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'comparison'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              A vs B
            </button>
            <button
              type="button"
              onClick={() => setActiveViewTab('sensitivity')}
              className={`flex-1 py-1 rounded transition-colors cursor-pointer ${
                activeViewTab === 'sensitivity'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Sensitivity
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-gray-600 dark:text-slate-400">
        {activeViewTab === 'single'
          ? 'Estimate FCL lead times and identify bottlenecks based on active variables.'
          : activeViewTab === 'runner'
          ? 'Fill the Camunda Form, evaluate live DMN carrier rules, and step through highlighted BPMN process tasks.'
          : activeViewTab === 'quotes'
          ? 'Build multi-carrier customer quotes, edit rate cards, inspect Incoterms 2020, and calculate D&D risk.'
          : activeViewTab === 'ops'
          ? 'Manage SQLite bookings, RFQ tenders, sailing calendars, CFS cutoffs, claims, routing, and stowage.'
          : activeViewTab === 'decision'
          ? 'Evaluate live DMN decision tables, test input values, and stream calculated outcomes into the process.'
          : activeViewTab === 'rates'
          ? 'Calculate total landed FCL, LCL, and Air freight costs with HS customs duty and import VAT.'
          : activeViewTab === 'comparison'
          ? 'Compare Run A (Baseline) vs Run B (Scenario) side-by-side.'
          : activeViewTab === 'montecarlo'
          ? 'Run stochastic Monte Carlo simulations with variable freight delays.'
          : 'Analyze parameter sensitivity on end-to-end freight transit times.'}
      </p>

      <div className="flex items-center justify-between mt-3 pt-3 border-t border-blue-200/60 dark:border-slate-700 text-xs">
        <span className="font-semibold text-gray-700 dark:text-slate-300 flex items-center gap-1.5">
          <Zap
            className={`w-3.5 h-3.5 ${watchMode ? 'text-amber-500 fill-amber-500' : 'text-gray-400'}`}
          />
          <span>Watch Mode (Auto-run on changes)</span>
        </span>
        <button
          type="button"
          onClick={() => setWatchMode(!watchMode)}
          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
            watchMode
              ? 'bg-amber-500 text-white shadow-xs'
              : 'bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-200 hover:bg-gray-300 dark:hover:bg-slate-600'
          }`}
        >
          {watchMode ? 'ACTIVE' : 'OFF'}
        </button>
      </div>
    </div>
  );
};
