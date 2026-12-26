import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, RefreshCw, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  listFreightQuotesFromSqlite,
  listShipmentsFromSqlite,
  type SqliteFreightQuoteRow,
  type SqliteShipmentRow,
  type SqliteSimulationRunDetail,
} from '../../lib/sqlitePersistence';

interface CarrierSlaScorecardProps {
  runs: SqliteSimulationRunDetail[];
  onRefresh?: () => void;
}

interface CarrierScoreRow {
  carrier: string;
  runsCount: number;
  onTimePct: number;
  avgTransitDays: number;
  p90Days: number;
  slaBreachPct: number;
  activeShipments: number;
  atRiskShipments: number;
  demurrageExposureUsd: number;
  quotesCount: number;
  avgMarginPct: number;
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C';
}

function computeGrade(score: number): 'A+' | 'A' | 'B' | 'C' {
  if (score >= 92) return 'A+';
  if (score >= 82) return 'A';
  if (score >= 70) return 'B';
  return 'C';
}

export const CarrierSlaScorecard: React.FC<CarrierSlaScorecardProps> = ({
  runs,
  onRefresh,
}) => {
  const [shipments, setShipments] = useState<SqliteShipmentRow[]>([]);
  const [quotes, setQuotes] = useState<SqliteFreightQuoteRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadAuxData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [shp, qt] = await Promise.all([
        listShipmentsFromSqlite(200),
        listFreightQuotesFromSqlite(200),
      ]);
      setShipments(shp);
      setQuotes(qt);
    } catch {
      // ignore initial boot race
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuxData();
    const handler = () => void loadAuxData();
    window.addEventListener('sqlite-data-updated', handler);
    return () => window.removeEventListener('sqlite-data-updated', handler);
  }, [loadAuxData]);

  const rows: CarrierScoreRow[] = useMemo(() => {
    const carrierSet = new Set<string>(['Maersk', 'MSC', 'CMA CGM', 'Hapag-Lloyd', 'COSCO']);
    runs.forEach((r) => carrierSet.add(r.carrier || 'Maersk'));
    shipments.forEach((s) => carrierSet.add(s.carrier || 'Maersk'));
    quotes.forEach((q) => carrierSet.add(q.selected_carrier || 'Maersk'));

    const baselineOnTime: Record<string, number> = {
      Maersk: 89.2,
      MSC: 81.5,
      'CMA CGM': 84.8,
      'Hapag-Lloyd': 87.6,
      COSCO: 82.9,
      ONE: 86.1,
      Evergreen: 83.4,
    };

    return Array.from(carrierSet)
      .map((carrier) => {
        const cRuns = runs.filter((r) => r.carrier.toLowerCase() === carrier.toLowerCase());
        const cShipments = shipments.filter((s) => s.carrier.toLowerCase() === carrier.toLowerCase());
        const cQuotes = quotes.filter((q) => q.selected_carrier.toLowerCase() === carrier.toLowerCase());

        const onTimePct =
          cRuns.length > 0
            ? cRuns.reduce((sum, r) => sum + r.on_time_percentage, 0) / cRuns.length
            : baselineOnTime[carrier] ?? 84.0;
        const avgTransitDays =
          cRuns.length > 0
            ? cRuns.reduce((sum, r) => sum + r.mean_days, 0) / cRuns.length
            : cQuotes.length > 0
              ? cQuotes.reduce((sum, q) => sum + q.transit_days, 0) / cQuotes.length
              : 29.5;
        const p90Days =
          cRuns.length > 0
            ? cRuns.reduce((sum, r) => sum + r.p90_days, 0) / cRuns.length
            : avgTransitDays * 1.18;
        const slaBreachPct =
          cRuns.length > 0
            ? cRuns.reduce((sum, r) => sum + r.risk_percentage, 0) / cRuns.length
            : Math.max(2, 100 - onTimePct);

        const atRiskShipments = cShipments.filter(
          (s) => s.status === 'At Risk' || s.status === 'Action Required'
        ).length;
        const demurrageExposureUsd = cShipments.reduce(
          (sum, s) => sum + (Number(s.demurrage_risk_usd) || 0),
          0
        );
        const avgMarginPct =
          cQuotes.length > 0
            ? cQuotes.reduce((sum, q) => sum + q.margin_pct, 0) / cQuotes.length
            : 0;

        const riskPenalty = Math.min(18, atRiskShipments * 4 + (demurrageExposureUsd > 500 ? 6 : 0));
        const score = Math.max(40, Math.min(100, Math.round(onTimePct * 0.92 + (cRuns.length > 0 ? 8 : 6) - riskPenalty)));

        return {
          carrier,
          runsCount: cRuns.length,
          onTimePct: Number(onTimePct.toFixed(1)),
          avgTransitDays: Number(avgTransitDays.toFixed(1)),
          p90Days: Number(p90Days.toFixed(1)),
          slaBreachPct: Number(slaBreachPct.toFixed(1)),
          activeShipments: cShipments.length,
          atRiskShipments,
          demurrageExposureUsd,
          quotesCount: cQuotes.length,
          avgMarginPct: Number(avgMarginPct.toFixed(1)),
          score,
          grade: computeGrade(score),
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [runs, shipments, quotes]);

  const topCarrier = rows[0];
  const avgNetworkOnTime =
    rows.length > 0 ? rows.reduce((s, r) => s + r.onTimePct, 0) / rows.length : 0;
  const totalExposure = rows.reduce((s, r) => s + r.demurrageExposureUsd, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span>Carrier SLA Scorecard &amp; On-Time Performance</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Blends {runs.length} Monte Carlo simulation run{runs.length === 1 ? '' : 's'}, {shipments.length} active SQLite shipment{shipments.length === 1 ? '' : 's'}, and {quotes.length} saved quote{quotes.length === 1 ? '' : 's'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadAuxData();
            onRefresh?.();
          }}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-indigo-600' : ''}`} />
          <span>Refresh SLA</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Top Performing Carrier
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
            <span>{topCarrier?.carrier ?? '—'}</span>
            {topCarrier && (
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Grade {topCarrier.grade}
              </span>
            )}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Network Avg On-Time
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {avgNetworkOnTime.toFixed(1)}%
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Tracked Active Bookings
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {shipments.length}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Active D&amp;D Risk Exposure
          </div>
          <div className="text-base font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
            ${totalExposure.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.25} />
            <XAxis dataKey="carrier" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} unit="%" />
            <Tooltip
              formatter={(value: unknown, name: unknown) => [`${Number(value).toFixed(1)}%`, String(name)]}
              contentStyle={{
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '12px',
              }}
            />
            <Bar dataKey="onTimePct" name="On-Time %" fill="#4f46e5" radius={[4, 4, 0, 0]} />
            <Bar dataKey="slaBreachPct" name="SLA Breach %" fill="#f43f5e" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Leaderboard Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3">Carrier</th>
              <th className="py-2.5 px-2 text-center">Grade</th>
              <th className="py-2.5 px-3 text-right">On-Time %</th>
              <th className="py-2.5 px-3 text-right">Avg Transit</th>
              <th className="py-2.5 px-3 text-right">P90 Delay</th>
              <th className="py-2.5 px-3 text-right">SLA Breach</th>
              <th className="py-2.5 px-3 text-right">Shipments</th>
              <th className="py-2.5 px-3 text-right">D&amp;D Risk</th>
              <th className="py-2.5 px-3 text-right">Avg Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => {
              const gradeCls =
                r.grade === 'A+'
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                  : r.grade === 'A'
                    ? 'text-indigo-700 dark:text-indigo-400 font-bold'
                    : r.grade === 'B'
                      ? 'text-amber-700 dark:text-amber-400 font-bold'
                      : 'text-rose-700 dark:text-rose-400 font-bold';

              return (
                <tr key={r.carrier} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                    {r.carrier}
                    <span className="ml-1.5 text-[10px] font-normal text-slate-400 tabular-nums">
                      ({r.runsCount} runs)
                    </span>
                  </td>
                  <td className={`py-2.5 px-2 text-center ${gradeCls}`}>{r.grade}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                    {r.onTimePct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {r.avgTransitDays.toFixed(1)}d
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {r.p90Days.toFixed(1)}d
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-rose-700 dark:text-rose-400">
                    {r.slaBreachPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {r.activeShipments}
                    {r.atRiskShipments > 0 && (
                      <span className="text-amber-600 dark:text-amber-400 ml-1">
                        ({r.atRiskShipments} risk)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    ${r.demurrageExposureUsd.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                    {r.quotesCount > 0 ? `${r.avgMarginPct.toFixed(1)}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <TrendingUp className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
        <span>
          Carriers with zero simulation runs display baseline DCSA/lane reliability estimates until Monte Carlo runs are logged for that carrier.
        </span>
      </div>
    </div>
  );
};
