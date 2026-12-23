import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  SensitivityDomainGroup,
  TornadoSensitivityDriver,
} from '../../lib/fclMonteCarloConfig';

interface TornadoSensitivityChartProps {
  drivers: TornadoSensitivityDriver[];
  compact?: boolean;
}

type TornadoScope = 'all' | 'dwell-customs';
type TornadoMetric = 'mean' | 'p90';

interface ChartRow {
  id: string;
  name: string;
  shortName: string;
  domainGroup: SensitivityDomainGroup;
  isComposite?: boolean;
  lowDelta: number;
  highDelta: number;
  lowCiHalf: number;
  highCiHalf: number;
  ciSampleCount: number;
  swingDays: number;
  baselineDays: number;
  lowTotalDays: number;
  highTotalDays: number;
  lowCaseLabel: string;
  highCaseLabel: string;
}

const DOMAIN_GROUP_LABELS: Record<SensitivityDomainGroup, string> = {
  'port-dwell': 'Port Dwell Time',
  customs: 'Customs Delay',
  'maritime-carrier': 'Ocean & Carrier',
};

interface TornadoTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartRow }>;
  metricLabel: string;
  showCi: boolean;
}

function formatSignedDays(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}d`;
}

function TornadoCustomTooltip({
  active,
  payload,
  metricLabel,
  showCi,
}: TornadoTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const lowCiMin = row.lowDelta - row.lowCiHalf;
  const lowCiMax = row.lowDelta + row.lowCiHalf;
  const highCiMin = row.highDelta - row.highCiHalf;
  const highCiMax = row.highDelta + row.highCiHalf;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-3 text-xs space-y-2 max-w-72">
      <div>
        <div className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {DOMAIN_GROUP_LABELS[row.domainGroup]}
          {row.isComposite ? ' · Aggregate Driver' : ''}
        </div>
      </div>

      <div className="space-y-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 tabular-nums">
        <div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-emerald-700 dark:text-emerald-400">Low (-50%)</span>
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
              {formatSignedDays(row.lowDelta)} ({row.lowTotalDays.toFixed(1)}d)
            </span>
          </div>
          {showCi && row.lowCiHalf > 0 && (
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-right">
              95% CI: ±{row.lowCiHalf.toFixed(2)}d [{formatSignedDays(lowCiMin)}, {formatSignedDays(lowCiMax)}]
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Baseline {metricLabel}</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">
            {row.baselineDays.toFixed(1)}d
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-red-700 dark:text-red-400">High (+50%)</span>
            <span className="font-mono font-semibold text-red-700 dark:text-red-400">
              {formatSignedDays(row.highDelta)} ({row.highTotalDays.toFixed(1)}d)
            </span>
          </div>
          {showCi && row.highCiHalf > 0 && (
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-right">
              95% CI: ±{row.highCiHalf.toFixed(2)}d [{formatSignedDays(highCiMin)}, {formatSignedDays(highCiMax)}]
            </div>
          )}
        </div>
      </div>

      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">
          Total Swing {showCi ? `(n=${row.ciSampleCount})` : ''}
        </span>
        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
          {row.swingDays.toFixed(2)}d
        </span>
      </div>
    </div>
  );
}

export function TornadoSensitivityChart({
  drivers,
  compact = false,
}: TornadoSensitivityChartProps) {
  const [scope, setScope] = useState<TornadoScope>(compact ? 'dwell-customs' : 'all');
  const [metric, setMetric] = useState<TornadoMetric>('mean');
  const [showCi, setShowCi] = useState<boolean>(true);

  const chartRows = useMemo<ChartRow[]>(() => {
    const filtered =
      scope === 'dwell-customs'
        ? drivers.filter(
            (d) => d.domainGroup === 'port-dwell' || d.domainGroup === 'customs'
          )
        : drivers;

    const mapped = filtered
      .map((d): ChartRow => {
        const isP90 = metric === 'p90';
        const rawLowCi = isP90 ? d.lowP90CiHalf : d.lowMeanCiHalf;
        const rawHighCi = isP90 ? d.highP90CiHalf : d.highMeanCiHalf;
        return {
          id: d.id,
          name: d.name,
          shortName:
            compact && d.shortName.length > 18 ? `${d.shortName.slice(0, 16)}…` : d.shortName,
          domainGroup: d.domainGroup,
          isComposite: d.isComposite,
          lowDelta: Number((isP90 ? d.lowP90Delta : d.lowMeanDelta).toFixed(2)),
          highDelta: Number((isP90 ? d.highP90Delta : d.highMeanDelta).toFixed(2)),
          lowCiHalf: Number((Number.isFinite(rawLowCi) ? rawLowCi : 0).toFixed(2)),
          highCiHalf: Number((Number.isFinite(rawHighCi) ? rawHighCi : 0).toFixed(2)),
          ciSampleCount: d.ciSampleCount || 600,
          swingDays: Number((isP90 ? d.p90SwingDays : d.meanSwingDays).toFixed(2)),
          baselineDays: isP90 ? d.baselineP90Days : d.baselineMeanDays,
          lowTotalDays: isP90 ? d.lowP90Days : d.lowMeanDays,
          highTotalDays: isP90 ? d.highP90Days : d.highMeanDays,
          lowCaseLabel: d.lowCaseLabel,
          highCaseLabel: d.highCaseLabel,
        };
      })
      .filter((row) => row.swingDays > 0.005)
      .sort((a, b) => b.swingDays - a.swingDays);

    return compact ? mapped.slice(0, 5) : mapped;
  }, [drivers, scope, metric, compact]);

  const summary = useMemo(() => {
    const isP90 = metric === 'p90';
    const portComposite = drivers.find((d) => d.id === 'composite-port-dwell');
    const portSingle = drivers
      .filter((d) => d.domainGroup === 'port-dwell' && !d.isComposite)
      .sort((a, b) =>
        isP90 ? b.p90SwingDays - a.p90SwingDays : b.meanSwingDays - a.meanSwingDays
      )[0];
    const portDriver = portComposite || portSingle || null;

    const customsComposite = drivers.find((d) => d.id === 'composite-customs-delays');
    const customsSingle = drivers
      .filter((d) => d.domainGroup === 'customs' && !d.isComposite)
      .sort((a, b) =>
        isP90 ? b.p90SwingDays - a.p90SwingDays : b.meanSwingDays - a.meanSwingDays
      )[0];
    const customsDriver = customsComposite || customsSingle || null;

    return {
      portSwing: portDriver
        ? isP90
          ? portDriver.p90SwingDays
          : portDriver.meanSwingDays
        : null,
      portCiHalf: portDriver
        ? Math.max(
            isP90 ? portDriver.lowP90CiHalf || 0 : portDriver.lowMeanCiHalf || 0,
            isP90 ? portDriver.highP90CiHalf || 0 : portDriver.highMeanCiHalf || 0
          )
        : null,
      customsSwing: customsDriver
        ? isP90
          ? customsDriver.p90SwingDays
          : customsDriver.meanSwingDays
        : null,
      customsCiHalf: customsDriver
        ? Math.max(
            isP90 ? customsDriver.lowP90CiHalf || 0 : customsDriver.lowMeanCiHalf || 0,
            isP90 ? customsDriver.highP90CiHalf || 0 : customsDriver.highMeanCiHalf || 0
          )
        : null,
      baselineDays: chartRows[0]?.baselineDays ?? drivers[0]?.baselineMeanDays ?? 0,
    };
  }, [drivers, metric, chartRows]);

  const maxAbsDelta = useMemo(() => {
    if (chartRows.length === 0) return 2;
    const rawMax = Math.max(
      ...chartRows.map((r) => {
        const leftReach = Math.abs(r.lowDelta) + (showCi ? r.lowCiHalf : 0);
        const rightReach = Math.abs(r.highDelta) + (showCi ? r.highCiHalf : 0);
        return Math.max(leftReach, rightReach);
      })
    );
    return Math.max(0.5, Number((rawMax * 1.15).toFixed(1)));
  }, [chartRows, showCi]);

  const chartHeight = compact
    ? Math.max(150, chartRows.length * 32 + 30)
    : Math.max(220, chartRows.length * 34 + 36);

  if (!drivers || drivers.length === 0) {
    return null;
  }

  return (
    <div
      id={compact ? 'sidebar-tornado-sensitivity-chart' : 'mc-tornado-sensitivity-chart'}
      className={
        compact
          ? 'pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5'
          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4'
      }
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h3
            className={
              compact
                ? 'text-xs font-semibold text-slate-900 dark:text-slate-100'
                : 'text-sm font-semibold text-slate-900 dark:text-slate-100'
            }
          >
            Bottleneck Sensitivity Tornado
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Impact of ±50% swings in port dwell time, customs delays, and maritime factors around{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
              {summary.baselineDays.toFixed(1)}d
            </span>{' '}
            baseline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
            role="group"
            aria-label="Filter tornado drivers"
          >
            <button
              type="button"
              onClick={() => setScope('dwell-customs')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                scope === 'dwell-customs'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Dwell & Customs
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                scope === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Factors
            </button>
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
            role="group"
            aria-label="Select tornado target metric"
          >
            <button
              type="button"
              onClick={() => setMetric('mean')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                metric === 'mean'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Mean
            </button>
            <button
              type="button"
              onClick={() => setMetric('p90')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                metric === 'p90'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              P90
            </button>
          </div>

          <button
            id={compact ? 'sidebar-tornado-ci-toggle-btn' : 'mc-tornado-ci-toggle-btn'}
            type="button"
            onClick={() => setShowCi((prev) => !prev)}
            aria-pressed={showCi}
            className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              showCi
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
            title="Toggle 95% confidence interval error bars on bottleneck impact swings"
          >
            95% CI
          </button>
        </div>
      </div>

      {/* Port Dwell vs Customs Key Sensitivity Readout */}
      {!compact && (summary.portSwing !== null || summary.customsSwing !== null) && (
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Port Dwell Time Spread
            </div>
            <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {summary.portSwing !== null ? (
                <>
                  {summary.portSwing.toFixed(2)}d swing
                  {showCi && summary.portCiHalf !== null && summary.portCiHalf > 0 ? (
                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {' '}
                      (±{summary.portCiHalf.toFixed(2)}d CI)
                    </span>
                  ) : null}
                </>
              ) : (
                'Disabled'
              )}
            </div>
          </div>
          <div className="pl-3 border-l border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Customs Delay Spread
            </div>
            <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {summary.customsSwing !== null ? (
                <>
                  {summary.customsSwing.toFixed(2)}d swing
                  {showCi && summary.customsCiHalf !== null && summary.customsCiHalf > 0 ? (
                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {' '}
                      (±{summary.customsCiHalf.toFixed(2)}d CI)
                    </span>
                  ) : null}
                </>
              ) : (
                'Disabled'
              )}
            </div>
          </div>
        </div>
      )}

      {/* Recharts Diverging Horizontal Bar (Tornado) Chart with 95% CI Error Bars */}
      {chartRows.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No active Port Dwell or Customs bottlenecks have measurable swing in this run.
        </div>
      ) : (
        <div className="w-full">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <BarChart
              data={chartRows}
              layout="vertical"
              stackOffset="sign"
              margin={{
                top: 4,
                right: compact ? 14 : 24,
                left: compact ? 0 : 8,
                bottom: 4,
              }}
              barCategoryGap={compact ? '22%' : '26%'}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                horizontal={false}
                stroke="#cbd5e1"
                strokeOpacity={0.5}
              />
              <XAxis
                type="number"
                domain={[-maxAbsDelta, maxAbsDelta]}
                tick={{ fontSize: 10, fill: '#64748b' }}
                tickFormatter={(val: number) =>
                  `${val > 0 ? '+' : ''}${Number(val).toFixed(1)}d`
                }
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="shortName"
                width={compact ? 112 : 148}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                content={
                  <TornadoCustomTooltip
                    metricLabel={metric === 'p90' ? 'P90' : 'Mean'}
                    showCi={showCi}
                  />
                }
              />
              <ReferenceLine x={0} stroke="#475569" strokeWidth={1.5} />
              <Bar
                dataKey="lowDelta"
                name="Mitigated (-50%)"
                stackId="tornado"
                fill="#059669"
                radius={[3, 0, 0, 3]}
                isAnimationActive={false}
              >
                {showCi && (
                  <ErrorBar
                    dataKey="lowCiHalf"
                    direction="x"
                    width={4}
                    strokeWidth={1.5}
                    stroke="#064e3b"
                  />
                )}
              </Bar>
              <Bar
                dataKey="highDelta"
                name="Stressed (+50%)"
                stackId="tornado"
                fill="#dc2626"
                radius={[0, 3, 3, 0]}
                isAnimationActive={false}
              >
                {showCi && (
                  <ErrorBar
                    dataKey="highCiHalf"
                    direction="x"
                    width={4}
                    strokeWidth={1.5}
                    stroke="#7f1d1d"
                  />
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Explicit Semantic Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" aria-hidden="true" />
            <span>Mitigated (-50%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" aria-hidden="true" />
            <span>Stressed (+50%)</span>
          </span>
          {showCi && (
            <span className="inline-flex items-center gap-1.5">
              <svg viewBox="0 0 16 10" className="w-3.5 h-2.5" aria-hidden="true">
                <line x1={2} y1={5} x2={14} y2={5} className="stroke-slate-700 dark:stroke-slate-300" strokeWidth={1.5} />
                <line x1={2} y1={2} x2={2} y2={8} className="stroke-slate-700 dark:stroke-slate-300" strokeWidth={1.5} />
                <line x1={14} y1={2} x2={14} y2={8} className="stroke-slate-700 dark:stroke-slate-300" strokeWidth={1.5} />
              </svg>
              <span>95% CI error bar</span>
            </span>
          )}
        </div>
        <span className="font-mono tabular-nums">Ranked by total spread</span>
      </div>
    </div>
  );
}
