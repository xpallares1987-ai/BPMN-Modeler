import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Database,
  DollarSign,
  Play,
  Ship,
} from 'lucide-react';
import {
  getSqliteBackupStats,
  listFreightQuotesFromSqlite,
  listShipmentsFromSqlite,
  listSimulationRunsFromSqlite,
  type SqliteFreightQuoteRow,
  type SqliteShipmentRow,
  type SqliteSimulationRunDetail,
} from '../../lib/sqlitePersistence';

function navigateTo(tab: string, simView?: string, opsSubView?: string): void {
  window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab } }));
  if (tab === 'simulation' && (simView || opsSubView)) {
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('navigate-simulation-view', {
          detail: { simView, opsSubView },
        })
      );
    }, 120);
  }
}

export const HomeSqliteCommandWidget: React.FC = () => {
  const [runs, setRuns] = useState<SqliteSimulationRunDetail[]>([]);
  const [quotes, setQuotes] = useState<SqliteFreightQuoteRow[]>([]);
  const [shipments, setShipments] = useState<SqliteShipmentRow[]>([]);
  const [dbSizeKb, setDbSizeKb] = useState<number>(0);
  const [modelVersionsCount, setModelVersionsCount] = useState<number>(0);

  const loadSnapshot = useCallback(async () => {
    try {
      const [stats, runRows, quoteRows, shipmentRows] = await Promise.all([
        getSqliteBackupStats(),
        listSimulationRunsFromSqlite(6),
        listFreightQuotesFromSqlite(6),
        listShipmentsFromSqlite(10),
      ]);
      setRuns(runRows);
      setQuotes(quoteRows);
      setShipments(shipmentRows);
      setDbSizeKb(Math.max(1, Math.round(stats.sizeBytes / 1024)));
      setModelVersionsCount(stats.tables.model_versions);
    } catch {
      // ignore initial WASM boot race
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const handler = () => void loadSnapshot();
    window.addEventListener('sqlite-data-updated', handler);
    return () => window.removeEventListener('sqlite-data-updated', handler);
  }, [loadSnapshot]);

  const avgP90 =
    runs.length > 0 ? runs.reduce((acc, r) => acc + r.p90_days, 0) / runs.length : 0;
  const quotedValueUsd = quotes.reduce((acc, q) => acc + q.sell_total_usd, 0);
  const activeShipments = shipments.filter((s) => s.current_stage !== 'Delivered');
  const alertShipments = activeShipments.filter(
    (s) => s.status === 'Action Required' || s.status === 'At Risk' || s.demurrage_risk_usd > 0
  );

  return (
    <section
      aria-label="Live SQLite Operations Overview"
      className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden"
    >
      {/* Top Header Strip */}
      <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-gray-950/50">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-gray-800 dark:text-gray-200">
            Live SQLite Operations Workspace
          </h2>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
            · {dbSizeKb} KB local .db · {modelVersionsCount} saved model snapshots
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('simulation', 'quotes')}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1 cursor-pointer transition-colors"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>New Freight Quote</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('simulation', 'ops', 'shipments')}
            className="px-2.5 py-1 rounded text-xs font-semibold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Ship className="w-3.5 h-3.5" />
            <span>Shipments Pipeline</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('simulation', 'runner')}
            className="px-2.5 py-1 rounded text-xs font-semibold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Form→BPMN Runner</span>
          </button>
        </div>
      </div>

      {/* 4 Hairline-Divided Live KPI Cells */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800 border-b border-gray-200 dark:border-gray-800">
        <button
          type="button"
          onClick={() => navigateTo('insights')}
          className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            <span>SQLite Simulation Runs</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
          </div>
          <div className="text-xl font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
            {runs.length}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
            {runs.length > 0 ? `Recent avg P90: ${avgP90.toFixed(1)} days` : 'Open Insights to log runs'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('simulation', 'quotes')}
          className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            <span>Saved Freight Quotes</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
          </div>
          <div className="text-xl font-bold text-indigo-700 dark:text-indigo-400 mt-1 tabular-nums">
            {quotes.length}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
            {quotes.length > 0
              ? `Quoted volume: $${Math.round(quotedValueUsd).toLocaleString()}`
              : 'Build multi-carrier quotes'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('simulation', 'ops', 'shipments')}
          className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            <span>Active Shipments</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
          </div>
          <div className="text-xl font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
            {activeShipments.length}
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
            {alertShipments.length > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {alertShipments.length} alert{alertShipments.length === 1 ? '' : 's'} / demurrage watch
              </span>
            ) : (
              'All milestones on schedule'
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('insights')}
          className="p-4 text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            <span>Insights &amp; Slice Export</span>
            <BarChart3 className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
          </div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            CSV · PDF
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
            Drilldown by carrier, lane &amp; 20DC/40HC/LCL
          </div>
        </button>
      </div>

      {/* Live Recent Activity Feed (only renders when there is live SQLite data) */}
      {(runs.length > 0 || activeShipments.length > 0 || quotes.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800 text-xs">
          {/* Recent Runs */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Latest SQLite Simulation Runs
              </span>
              <button
                type="button"
                onClick={() => navigateTo('insights')}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Open Insights
              </button>
            </div>
            {runs.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400">No simulation runs logged yet.</p>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {runs.slice(0, 3).map((r) => (
                  <div key={r.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="truncate text-gray-800 dark:text-gray-200 font-medium">
                      {r.carrier} · {r.trade_lane} · {r.equipment_type}
                    </div>
                    <div className="shrink-0 tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
                      P50 {r.p50_days.toFixed(1)}d · P90 {r.p90_days.toFixed(1)}d · {r.on_time_percentage.toFixed(0)}% SLA
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Shipments & Alerts */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Active Shipments &amp; Quotes
              </span>
              <button
                type="button"
                onClick={() => navigateTo('simulation', 'ops', 'shipments')}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Open Pipeline
              </button>
            </div>
            {activeShipments.length === 0 && quotes.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400">No active shipments or saved quotes yet.</p>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {activeShipments.slice(0, 3).map((s) => (
                  <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="truncate text-gray-800 dark:text-gray-200 font-medium flex items-center gap-1.5">
                      {s.demurrage_risk_usd > 0 && (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      )}
                      <span className="font-mono">{s.booking_ref}</span>
                      <span className="text-gray-400">·</span>
                      <span>{s.carrier}</span>
                      <span className="text-gray-400">·</span>
                      <span>{s.current_stage}</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
                      {s.demurrage_risk_usd > 0 ? `$${s.demurrage_risk_usd} D&D` : `ETA ${s.eta}`}
                    </span>
                  </div>
                ))}
                {activeShipments.length === 0 &&
                  quotes.slice(0, 3).map((q) => (
                    <div key={q.id} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="truncate text-gray-800 dark:text-gray-200 font-medium">
                        <span className="font-mono">{q.quote_ref}</span> · {q.customer_name} · {q.selected_carrier}
                      </div>
                      <span className="shrink-0 tabular-nums text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                        ${Math.round(q.sell_total_usd).toLocaleString()}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
