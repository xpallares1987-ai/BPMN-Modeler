import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ZAxis,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  BookmarkPlus,
  Trash2,
  ArrowUpRight,
  DatabaseZap,
  Check,
  Play,
  Plus,
  X,
  RotateCcw,
} from 'lucide-react';
import { formatUsd } from '../../../lib/fclFreightCalculator';
import type { FclMonteCarloConfig, FclMonteCarloResult } from '../../../lib/fclMonteCarloConfig';
import {
  MAX_MATRIX_COMPARISON_QUOTES,
  evaluateQuotesForComparisonMatrix,
  type SavedFreightQuote,
  type QuoteTradeoffPriority,
  type EvaluatedComparisonQuote,
} from '../../../lib/fclFreightAnalytics';
import {
  IMO_FUEL_ORDER,
  IMO_FUEL_SPECS,
  IMO_VESSEL_ORDER,
  IMO_VESSEL_SPECS,
  calculateImoCarbonMetrics,
  getDefaultCarrierCarbonProfile,
  type ImoCiiGrade,
  type ImoFuelTypeId,
  type ImoVesselClassId,
} from '../../../lib/imoCarbonCalculator';

export interface ActiveQuoteSummaryPreview {
  carrierName: string;
  polCode: string;
  podCode: string;
  containerSize: string;
  costPerTeuUsd: number;
  transitDays: number;
  ciiRating?: ImoCiiGrade;
  co2KgPerTeu?: number;
}

interface FclQuoteComparisonChartProps {
  quotes: SavedFreightQuote[];
  activeQuotePreview?: ActiveQuoteSummaryPreview;
  monteCarloResult?: FclMonteCarloResult | null;
  monteCarloConfig?: FclMonteCarloConfig | null;
  onRunMonteCarlo?: () => void;
  isSimulatingMonteCarlo?: boolean;
  onSaveCurrentQuote: () => void;
  onLoadSampleBenchmarks: () => void;
  onRemoveQuote: (id: string) => void;
  onLoadQuote: (quote: SavedFreightQuote) => void;
  onUpdateQuoteCarbon?: (
    quoteId: string,
    updates: { vesselClass?: ImoVesselClassId; fuelType?: ImoFuelTypeId }
  ) => void;
  onPushQuoteToDmn?: (quote: SavedFreightQuote) => void;
  compact?: boolean;
}

const SLOT_COLORS = ['#2563eb', '#0d9488', '#d97706'];
const SLOT_TOP_BORDER_CLASSES = [
  'border-t-2 border-t-blue-600 dark:border-t-blue-400',
  'border-t-2 border-t-teal-600 dark:border-t-teal-400',
  'border-t-2 border-t-amber-600 dark:border-t-amber-400',
];

const CII_GRADES: ImoCiiGrade[] = ['A', 'B', 'C', 'D', 'E'];

const CII_GRADE_TEXT_CLASS: Record<ImoCiiGrade, string> = {
  A: 'text-emerald-700 dark:text-emerald-400',
  B: 'text-teal-700 dark:text-teal-400',
  C: 'text-slate-800 dark:text-slate-200',
  D: 'text-amber-700 dark:text-amber-400',
  E: 'text-rose-700 dark:text-rose-400',
};

const CII_GRADE_SEGMENT_ACTIVE: Record<ImoCiiGrade, string> = {
  A: 'bg-emerald-600 dark:bg-emerald-500 text-white',
  B: 'bg-teal-600 dark:bg-teal-500 text-white',
  C: 'bg-slate-600 dark:bg-slate-500 text-white',
  D: 'bg-amber-600 dark:bg-amber-500 text-white',
  E: 'bg-rose-600 dark:bg-rose-500 text-white',
};

export const FclQuoteComparisonChart: React.FC<FclQuoteComparisonChartProps> = ({
  quotes,
  activeQuotePreview,
  monteCarloResult,
  monteCarloConfig,
  onRunMonteCarlo,
  isSimulatingMonteCarlo = false,
  onSaveCurrentQuote,
  onLoadSampleBenchmarks,
  onRemoveQuote,
  onLoadQuote,
  onUpdateQuoteCarbon,
  onPushQuoteToDmn,
  compact = false,
}) => {
  const [pushedQuoteId, setPushedQuoteId] = useState<string | null>(null);
  const [priority, setPriority] = useState<QuoteTradeoffPriority>('balanced');
  const [chartCostBasis, setChartCostBasis] = useState<'base' | 'risk-adjusted'>('base');
  const [chartYAxisMode, setChartYAxisMode] = useState<'sla' | 'carbon'>('sla');

  // Track which up to 3 saved quotes are pinned inside the side-by-side comparison matrix
  const [selectedMatrixIds, setSelectedMatrixIds] = useState<string[]>(() =>
    quotes.slice(0, MAX_MATRIX_COMPARISON_QUOTES).map((q) => q.id)
  );
  const prevTopQuoteIdRef = useRef<string | null>(quotes[0]?.id ?? null);

  // Keep selectedMatrixIds synchronized when quotes are added or removed
  useEffect(() => {
    const newTopId = quotes[0]?.id ?? null;
    const isNewTopPrepended =
      Boolean(newTopId) &&
      newTopId !== prevTopQuoteIdRef.current &&
      !quotes.slice(1).some((q) => q.id === newTopId);
    prevTopQuoteIdRef.current = newTopId;

    setSelectedMatrixIds((prev) => {
      const validIds = new Set(quotes.map((q) => q.id));
      let next = prev.filter((id) => validIds.has(id));

      if (isNewTopPrepended && newTopId && !next.includes(newTopId)) {
        if (next.length < MAX_MATRIX_COMPARISON_QUOTES) {
          next = [...next, newTopId];
        } else {
          next = [...next.slice(0, MAX_MATRIX_COMPARISON_QUOTES - 1), newTopId];
        }
      }

      if (next.length < MAX_MATRIX_COMPARISON_QUOTES) {
        for (const q of quotes) {
          if (next.length >= MAX_MATRIX_COMPARISON_QUOTES) break;
          if (!next.includes(q.id)) {
            next.push(q.id);
          }
        }
      }

      return next.slice(0, MAX_MATRIX_COMPARISON_QUOTES);
    });
  }, [quotes]);

  const handleToggleMatrixSlot = (quoteId: string) => {
    setSelectedMatrixIds((prev) => {
      if (prev.includes(quoteId)) {
        return prev.filter((id) => id !== quoteId);
      }
      if (prev.length < MAX_MATRIX_COMPARISON_QUOTES) {
        return [...prev, quoteId];
      }
      return [...prev.slice(0, MAX_MATRIX_COMPARISON_QUOTES - 1), quoteId];
    });
  };

  const handlePushClick = (quote: SavedFreightQuote) => {
    if (!onPushQuoteToDmn) return;
    onPushQuoteToDmn(quote);
    setPushedQuoteId(quote.id);
    setTimeout(() => {
      setPushedQuoteId((curr) => (curr === quote.id ? null : curr));
    }, 2200);
  };

  const matrixQuotes = useMemo(() => {
    const byId = new Map(quotes.map((q) => [q.id, q]));
    return selectedMatrixIds
      .map((id) => byId.get(id))
      .filter((q): q is SavedFreightQuote => Boolean(q))
      .slice(0, MAX_MATRIX_COMPARISON_QUOTES);
  }, [quotes, selectedMatrixIds]);

  const evaluatedQuotes = useMemo(
    () =>
      evaluateQuotesForComparisonMatrix(
        matrixQuotes,
        monteCarloResult,
        monteCarloConfig,
        priority
      ),
    [matrixQuotes, monteCarloResult, monteCarloConfig, priority]
  );

  // Precompute carbon quick preview for the Saved Quote Pool table below
  const savedPoolCarbonById = useMemo(() => {
    const map = new Map<string, { ciiRating: ImoCiiGrade; co2KgPerTeu: number; eeoi: number }>();
    for (const q of quotes) {
      const def = getDefaultCarrierCarbonProfile(q.carrierName);
      const metrics = calculateImoCarbonMetrics({
        polCode: q.polCode,
        podCode: q.podCode,
        containerSize: q.containerSize,
        containerCount: q.containerCount,
        transitDays: q.transitDays,
        vesselClass: q.vesselClass ?? def.vesselClass,
        fuelType: q.fuelType ?? def.fuelType,
        cargoTonnesPerTeu: q.cargoTonnesPerTeu ?? 11.5,
      });
      map.set(q.id, {
        ciiRating: metrics.ciiRating,
        co2KgPerTeu: metrics.co2KgPerTeu,
        eeoi: metrics.eeoiGCo2PerTonneNm,
      });
    }
    return map;
  }, [quotes]);

  const openSlotCount = Math.max(0, MAX_MATRIX_COMPARISON_QUOTES - evaluatedQuotes.length);
  const slaTargetDays =
    monteCarloResult?.slaTargetDays ?? monteCarloConfig?.slaTargetDays ?? 45;
  const isLiveMonteCarlo = Boolean(monteCarloResult && monteCarloResult.samplesCount > 0);

  // Build concise, domain-grounded tradeoff takeaway adapting to the user's priority
  const tradeoffSummary = useMemo(() => {
    if (evaluatedQuotes.length < 2) return null;
    const cheapest = evaluatedQuotes.reduce((best, cur) =>
      cur.quote.costPerTeuUsd < best.quote.costPerTeuUsd ? cur : best
    );
    const mostReliable = evaluatedQuotes.reduce((best, cur) =>
      cur.monteCarloSlaPct > best.monteCarloSlaPct ? cur : best
    );
    const cleanest = evaluatedQuotes.reduce((best, cur) =>
      cur.carbon.co2KgPerTeu < best.carbon.co2KgPerTeu ? cur : best
    );
    const highestEmitter = evaluatedQuotes.reduce((worst, cur) =>
      cur.carbon.co2KgPerTeu > worst.carbon.co2KgPerTeu ? cur : worst
    );
    const recommended = evaluatedQuotes.find((q) => q.isRecommended) ?? cheapest;

    if (priority === 'sustainability') {
      const co2ReductionPct =
        highestEmitter.carbon.co2KgPerTeu > 0
          ? Math.round(
              ((highestEmitter.carbon.co2KgPerTeu - cleanest.carbon.co2KgPerTeu) /
                highestEmitter.carbon.co2KgPerTeu) *
                100
            )
          : 0;
      const abatementText =
        cleanest.carbonAbatementUsdPerTonne !== null
          ? cleanest.carbonAbatementUsdPerTonne <= 0
            ? 'at lower landed cost'
            : `at ~${formatUsd(cleanest.carbonAbatementUsdPerTonne)}/tCO2 avoided`
          : '';
      return `${cleanest.quote.carrierName} achieves CII Grade ${
        cleanest.carbon.ciiRating
      } (${cleanest.carbon.co2KgPerTeu} kgCO2/TEU, -${co2ReductionPct}% vs. ${
        highestEmitter.quote.carrierName
      }) ${abatementText}. Recommended: ${recommended.quote.carrierName}.`;
    }

    if (cheapest.quote.id === mostReliable.quote.id) {
      return `${cheapest.quote.carrierName} leads on landed cost (${formatUsd(
        cheapest.quote.costPerTeuUsd
      )}/TEU) and SLA (${cheapest.monteCarloSlaPct.toFixed(1)}%), CII Grade ${
        cheapest.carbon.ciiRating
      }.`;
    }

    const costPremium = mostReliable.quote.costPerTeuUsd - cheapest.quote.costPerTeuUsd;
    const slaGain = mostReliable.monteCarloSlaPct - cheapest.monteCarloSlaPct;
    const co2Delta = cheapest.carbon.co2KgPerTeu - mostReliable.carbon.co2KgPerTeu;

    return `${mostReliable.quote.carrierName} adds +${formatUsd(
      costPremium
    )}/TEU over ${cheapest.quote.carrierName} for +${slaGain.toFixed(1)} pp SLA${
      co2Delta > 0 ? ` and -${co2Delta} kgCO2/TEU` : ''
    }. Priority winner: ${recommended.quote.carrierName}.`;
  }, [evaluatedQuotes, priority]);

  const chartData = useMemo(
    () =>
      evaluatedQuotes.map((ev, idx) => ({
        ...ev,
        id: ev.quote.id,
        carrierName: ev.quote.carrierName,
        xCostPerTeu:
          chartCostBasis === 'risk-adjusted'
            ? ev.riskAdjustedCostPerTeuUsd
            : ev.quote.costPerTeuUsd,
        yMetric:
          chartYAxisMode === 'carbon' ? ev.carbon.co2KgPerTeu : ev.monteCarloSlaPct,
        color: SLOT_COLORS[idx % SLOT_COLORS.length],
        bubbleSize: Math.max(140, Math.min(420, ev.quote.totalTeu * 75)),
      })),
    [evaluatedQuotes, chartCostBasis, chartYAxisMode]
  );

  const avgChartCost = useMemo(() => {
    if (chartData.length === 0) return 0;
    return Math.round(chartData.reduce((s, d) => s + d.xCostPerTeu, 0) / chartData.length);
  }, [chartData]);

  const avgChartY = useMemo(() => {
    if (chartData.length === 0) return 0;
    const avg = chartData.reduce((s, d) => s + d.yMetric, 0) / chartData.length;
    return chartYAxisMode === 'carbon' ? Math.round(avg) : Number(avg.toFixed(1));
  }, [chartData, chartYAxisMode]);

  const priorityLabel =
    priority === 'cost'
      ? 'Cost'
      : priority === 'reliability'
      ? 'SLA'
      : priority === 'sustainability'
      ? 'Low-Carbon'
      : 'Balanced';

  return (
    <div id="fcl-rate-comparison-matrix" className="space-y-4">
      {/* Top Toolbar: Monte Carlo & IMO Context + Priority Switch + Actions */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/60 dark:bg-slate-900/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Side-by-Side FCL Rate &amp; IMO Carbon Matrix ({evaluatedQuotes.length}/
              {MAX_MATRIX_COMPARISON_QUOTES} slots)
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {isLiveMonteCarlo
                  ? `Live Monte Carlo (${monteCarloResult!.samplesCount.toLocaleString()} runs)`
                  : 'Analytical SLA Model'}
              </span>
              <span aria-hidden="true">·</span>
              <span>SLA {slaTargetDays}d</span>
              <span aria-hidden="true">·</span>
              <span>IMO EEOI &amp; 2026 CII (Z = 11%)</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onRunMonteCarlo && (
              <button
                id="fcl-matrix-run-mc-btn"
                type="button"
                disabled={isSimulatingMonteCarlo}
                onClick={onRunMonteCarlo}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current text-blue-600 dark:text-blue-400" />
                <span>
                  {isSimulatingMonteCarlo
                    ? 'Simulating...'
                    : isLiveMonteCarlo
                    ? 'Re-run MC'
                    : 'Run Monte Carlo'}
                </span>
              </button>
            )}

            {quotes.length < MAX_MATRIX_COMPARISON_QUOTES && (
              <button
                id="fcl-load-sample-quotes-btn"
                type="button"
                onClick={onLoadSampleBenchmarks}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>Load 3-Carrier Benchmark</span>
              </button>
            )}

            <button
              id="fcl-save-quote-compare-btn"
              type="button"
              onClick={onSaveCurrentQuote}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save Active Quote</span>
            </button>
          </div>
        </div>

        {/* Evaluation Priority Switch + Tradeoff Insight */}
        {evaluatedQuotes.length >= 2 && (
          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed min-w-0 flex-1">
              {tradeoffSummary}
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md shrink-0">
              {(
                [
                  { id: 'cost', label: 'Cost' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'reliability', label: 'SLA' },
                  { id: 'sustainability', label: 'Low-Carbon' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  id={`fcl-matrix-priority-${opt.id}-btn`}
                  type="button"
                  onClick={() => setPriority(opt.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    priority === opt.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {evaluatedQuotes.length === 0 ? (
        <div className="py-10 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              No carrier quotes in the comparison matrix
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Save your active FCL quote or load the 3-carrier benchmark (MSC, CMA CGM, Maersk)
              to evaluate landed cost per TEU, Monte Carlo SLA reliability, and IMO EEOI / CII
              carbon ratings side-by-side.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onSaveCurrentQuote}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save Active Quote</span>
            </button>
            <button
              type="button"
              onClick={onLoadSampleBenchmarks}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load 3-Carrier Benchmark</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* TRUE SIDE-BY-SIDE 3-QUOTE COMPARISON MATRIX */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse table-fixed min-w-[560px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
                    <th className="w-[155px] py-3 px-3 text-left align-top font-medium text-slate-500 dark:text-slate-400">
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Evaluation Metric
                      </div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                        Cost · SLA · IMO Carbon
                      </div>
                    </th>

                    {evaluatedQuotes.map((ev, idx) => {
                      const q = ev.quote;
                      return (
                        <th
                          key={q.id}
                          className={`py-3 px-3 text-left align-top border-l border-slate-200 dark:border-slate-800 ${
                            SLOT_TOP_BORDER_CLASSES[idx % SLOT_TOP_BORDER_CLASSES.length]
                          } ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/40 dark:bg-blue-950/20'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: SLOT_COLORS[idx % SLOT_COLORS.length] }}
                                />
                                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {q.carrierName}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                                {q.polCode} → {q.podCode}
                              </div>
                              <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                                {q.containerCount}×{q.containerSize} · {q.totalTeu} TEU · {q.incoterm}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleMatrixSlot(q.id)}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                              title={`Remove ${q.carrierName} from comparison matrix`}
                              aria-label={`Remove ${q.carrierName} from comparison matrix`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Quiet unboxed winner indicator */}
                          {evaluatedQuotes.length > 1 && (
                            <div className="mt-1.5 text-[10px] font-semibold tabular-nums truncate">
                              {ev.isRecommended ? (
                                <span className="text-blue-700 dark:text-blue-400">
                                  Recommended ({priorityLabel})
                                </span>
                              ) : ev.isLowestCarbonPerTeu ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Lowest CO₂ / TEU
                                </span>
                              ) : ev.isLowestCostPerTeu ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Lowest $/TEU
                                </span>
                              ) : ev.isHighestSla ? (
                                <span className="text-teal-700 dark:text-teal-400">
                                  Highest SLA
                                </span>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400 font-normal">
                                  {ev.isParetoOptimal ? 'Pareto Frontier' : 'Dominated Tradeoff'}
                                </span>
                              )}
                            </div>
                          )}
                        </th>
                      );
                    })}

                    {/* Render open slot invitation if fewer than 3 quotes are in matrix */}
                    {openSlotCount > 0 && (
                      <th className="py-3 px-3 text-left align-top border-l border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Open Slot ({evaluatedQuotes.length + 1}/{MAX_MATRIX_COMPARISON_QUOTES})
                        </div>
                        {activeQuotePreview && (
                          <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                            {activeQuotePreview.carrierName} ·{' '}
                            {formatUsd(activeQuotePreview.costPerTeuUsd)}/TEU
                            {activeQuotePreview.ciiRating
                              ? ` · CII ${activeQuotePreview.ciiRating}`
                              : ''}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={onSaveCurrentQuote}
                          className="mt-2 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Active</span>
                        </button>
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {/* Row 1: Landed Cost per TEU */}
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>Landed Cost / TEU</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        All-in freight per TEU
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => (
                      <td
                        key={ev.quote.id}
                        className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 font-mono tabular-nums ${
                          ev.isRecommended && evaluatedQuotes.length > 1
                            ? 'bg-blue-50/25 dark:bg-blue-950/15'
                            : ''
                        }`}
                      >
                        <div
                          className={`text-sm font-bold ${
                            ev.isLowestCostPerTeu
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {formatUsd(ev.quote.costPerTeuUsd)}
                        </div>
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {ev.isLowestCostPerTeu
                            ? 'Lowest $/TEU'
                            : `+${formatUsd(ev.costDeltaVsBestTeu)}/TEU vs best`}
                        </div>
                      </td>
                    ))}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 2: Risk-Adjusted Cost per TEU (incl. P90 D&D Exposure) */}
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>Risk-Adj. / TEU</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        Incl. P90 D&amp;D tail risk
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => (
                      <td
                        key={ev.quote.id}
                        className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 font-mono tabular-nums ${
                          ev.isRecommended && evaluatedQuotes.length > 1
                            ? 'bg-blue-50/25 dark:bg-blue-950/15'
                            : ''
                        }`}
                      >
                        <div
                          className={`font-semibold ${
                            ev.isLowestRiskAdjPerTeu
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {formatUsd(ev.riskAdjustedCostPerTeuUsd)}
                        </div>
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          P90 D&amp;D +{formatUsd(ev.quote.p90DdExposureUsd)}
                        </div>
                      </td>
                    ))}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 3: Monte Carlo SLA Reliability */}
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>MC SLA Reliability</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        On-time ≤ {slaTargetDays}d SLA
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => {
                      const slaColor =
                        ev.monteCarloSlaPct >= 85
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : ev.monteCarloSlaPct >= 75
                          ? 'bg-blue-600 dark:bg-blue-500'
                          : 'bg-amber-500 dark:bg-amber-400';
                      const slaTextColor =
                        ev.isHighestSla
                          ? 'text-blue-700 dark:text-blue-400'
                          : ev.monteCarloSlaPct >= 85
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ev.monteCarloSlaPct >= 75
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-amber-700 dark:text-amber-400';
                      return (
                        <td
                          key={ev.quote.id}
                          className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/25 dark:bg-blue-950/15'
                              : ''
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                            <span className={`text-sm font-bold ${slaTextColor}`}>
                              {ev.monteCarloSlaPct.toFixed(1)}%
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {ev.isHighestSla
                                ? 'Best SLA'
                                : `${ev.slaDeltaVsBestPct.toFixed(1)} pp`}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${slaColor}`}
                              style={{
                                width: `${Math.min(100, Math.max(4, ev.monteCarloSlaPct))}%`,
                              }}
                            />
                          </div>
                          <div className="mt-1 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {ev.quote.transitDays}d sea · P50 {ev.expectedP50Days}d / P90{' '}
                            {ev.expectedP90Days}d
                          </div>
                        </td>
                      );
                    })}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 4: IMO CII Rating (MEPC.352-354(78)) */}
                  <tr className="bg-emerald-50/20 dark:bg-emerald-950/10">
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>IMO CII Rating</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        2026 gCO₂/dwt-nm (A–E)
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => {
                      const c = ev.carbon;
                      return (
                        <td
                          key={ev.quote.id}
                          className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/25 dark:bg-blue-950/15'
                              : ''
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-1.5 tabular-nums">
                            <span
                              className={`text-sm font-bold font-mono ${
                                CII_GRADE_TEXT_CLASS[c.ciiRating]
                              }`}
                            >
                              Grade {c.ciiRating}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {c.ciiGradeLabel}
                            </span>
                          </div>

                          {/* Clean 5-step IMO A-E Rating Bar */}
                          <div className="mt-1.5 grid grid-cols-5 gap-0.5">
                            {CII_GRADES.map((grade) => {
                              const isActive = c.ciiRating === grade;
                              return (
                                <div
                                  key={grade}
                                  className={`h-4 rounded-[3px] flex items-center justify-center text-[10px] font-mono font-semibold ${
                                    isActive
                                      ? CII_GRADE_SEGMENT_ACTIVE[grade]
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {grade}
                                </div>
                              );
                            })}
                          </div>

                          <div className="mt-1 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {c.attainedCii.toFixed(2)} / {c.requiredCii.toFixed(2)} req ({c.ciiRatio.toFixed(2)}×)
                          </div>
                        </td>
                      );
                    })}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 5: IMO EEOI & Carbon Footprint per TEU */}
                  <tr className="bg-emerald-50/20 dark:bg-emerald-950/10">
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>IMO EEOI &amp; CO₂/TEU</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        gCO₂/t-nm · Shipment tCO₂
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => {
                      const c = ev.carbon;
                      return (
                        <td
                          key={ev.quote.id}
                          className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 font-mono tabular-nums ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/25 dark:bg-blue-950/15'
                              : ''
                          }`}
                        >
                          <div
                            className={`text-sm font-bold ${
                              ev.isLowestCarbonPerTeu
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {c.co2KgPerTeu.toLocaleString()} kg/TEU
                          </div>
                          <div className="text-[10px] text-slate-600 dark:text-slate-300 mt-0.5">
                            EEOI {c.eeoiGCo2PerTonneNm.toFixed(2)} g/t-nm
                            {ev.isBestEeoi ? ' · Best' : ''}
                          </div>
                          <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {c.totalCo2Tonnes.toFixed(2)} tCO₂ total
                            {c.isEuLane ? ` · EU ETS ~${formatUsd(c.indicativeEuEtsUsd)}` : ''}
                          </div>
                        </td>
                      );
                    })}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 6: Interactive Vessel & Fuel Profile + Marginal Abatement Cost */}
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>Vessel, Fuel &amp; Abatement</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        Test fuel/class · $/tCO₂
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => {
                      const q = ev.quote;
                      const c = ev.carbon;
                      return (
                        <td
                          key={q.id}
                          className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 space-y-1.5 ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/25 dark:bg-blue-950/15'
                              : ''
                          }`}
                        >
                          {onUpdateQuoteCarbon ? (
                            <div className="space-y-1">
                              <select
                                aria-label={`${q.carrierName} marine fuel type`}
                                value={c.fuelSpec.id}
                                onChange={(e) =>
                                  onUpdateQuoteCarbon(q.id, {
                                    fuelType: e.target.value as ImoFuelTypeId,
                                  })
                                }
                                className="w-full px-1.5 py-1 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                {IMO_FUEL_ORDER.map((fuelId) => (
                                  <option key={fuelId} value={fuelId}>
                                    {IMO_FUEL_SPECS[fuelId].shortLabel} (CF{' '}
                                    {IMO_FUEL_SPECS[fuelId].cfFactor})
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label={`${q.carrierName} vessel class`}
                                value={c.vesselSpec.id}
                                onChange={(e) =>
                                  onUpdateQuoteCarbon(q.id, {
                                    vesselClass: e.target.value as ImoVesselClassId,
                                  })
                                }
                                className="w-full px-1.5 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                {IMO_VESSEL_ORDER.map((vId) => (
                                  <option key={vId} value={vId}>
                                    {IMO_VESSEL_SPECS[vId].shortLabel}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-700 dark:text-slate-300">
                              {c.fuelSpec.shortLabel} · {c.vesselSpec.shortLabel}
                            </div>
                          )}

                          <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {ev.carbonAbatementUsdPerTonne === null ? (
                              <span>Baseline emitter · {c.estimatedSpeedKnots} kn</span>
                            ) : ev.carbonAbatementUsdPerTonne <= 0 ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                Saves cost &amp; {ev.co2SavingsVsWorstTonnes}t CO₂
                              </span>
                            ) : (
                              <span>
                                {formatUsd(ev.carbonAbatementUsdPerTonne)}/tCO₂ (-
                                {ev.co2SavingsVsWorstTonnes}t)
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 7: Total Shipment Landed & Rate Components */}
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                      <div>Total Landed Cost</div>
                      <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        Base ocean &amp; BAF / box
                      </div>
                    </td>
                    {evaluatedQuotes.map((ev) => (
                      <td
                        key={ev.quote.id}
                        className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 font-mono tabular-nums ${
                          ev.isRecommended && evaluatedQuotes.length > 1
                            ? 'bg-blue-50/25 dark:bg-blue-950/15'
                            : ''
                        }`}
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatUsd(ev.quote.totalLandedUsd)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Base {formatUsd(ev.quote.baseOceanPerBox)} · BAF{' '}
                          {formatUsd(ev.quote.bunkerPerBox)}
                        </div>
                        <div
                          className={`text-[10px] font-sans mt-0.5 ${
                            ev.isParetoOptimal
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {ev.isParetoOptimal ? 'Pareto Optimal' : 'Dominated'}
                        </div>
                      </td>
                    ))}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 font-mono">
                        —
                      </td>
                    )}
                  </tr>

                  {/* Row 8: Column Actions */}
                  <tr className="bg-slate-50/40 dark:bg-slate-900/40">
                    <td className="py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">
                      Actions
                    </td>
                    {evaluatedQuotes.map((ev) => {
                      const q = ev.quote;
                      return (
                        <td
                          key={q.id}
                          className={`py-2.5 px-3 border-l border-slate-100 dark:border-slate-800/80 ${
                            ev.isRecommended && evaluatedQuotes.length > 1
                              ? 'bg-blue-50/25 dark:bg-blue-950/15'
                              : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onLoadQuote(q)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              title={`Load ${q.carrierName} quote into calculator`}
                            >
                              <ArrowUpRight className="w-3 h-3" />
                              <span>Load</span>
                            </button>
                            {onPushQuoteToDmn && (
                              <button
                                type="button"
                                onClick={() => handlePushClick(q)}
                                className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                  pushedQuoteId === q.id
                                    ? 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40'
                                    : 'border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700'
                                }`}
                                title={`Push ${q.carrierName} rule to DMN Carrier Selection`}
                              >
                                {pushedQuoteId === q.id ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Pushed</span>
                                  </>
                                ) : (
                                  <>
                                    <DatabaseZap className="w-3 h-3" />
                                    <span>DMN</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    {openSlotCount > 0 && (
                      <td className="py-2.5 px-3 border-l border-dashed border-slate-200 dark:border-slate-800" />
                    )}
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              IMO Compliance Basis: EEOI per MEPC.1/Circ.684 (11.5 t/TEU payload) · Containership
              CII Reference Line &amp; A–E boundaries per MEPC.352–354(78) (2026 Z = 11%).
            </div>
          </div>

          {/* Dual-Mode Tradeoff Frontier Scatter Plot (Cost vs. SLA OR Cost vs. IMO Carbon) */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/40 dark:bg-slate-900/40">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {chartYAxisMode === 'carbon'
                    ? 'Landed Cost per TEU vs. IMO Carbon Intensity Frontier'
                    : 'Landed Cost per TEU vs. Monte Carlo SLA Reliability Frontier'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {chartYAxisMode === 'carbon'
                    ? 'Lower-left = lower $/TEU & lower kgCO₂/TEU emissions'
                    : `Upper-left = lower $/TEU & higher on-time probability (≤ ${slaTargetDays}d SLA)`}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  <button
                    id="fcl-chart-yaxis-sla-btn"
                    type="button"
                    onClick={() => setChartYAxisMode('sla')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      chartYAxisMode === 'sla'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    vs. SLA %
                  </button>
                  <button
                    id="fcl-chart-yaxis-carbon-btn"
                    type="button"
                    onClick={() => setChartYAxisMode('carbon')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      chartYAxisMode === 'carbon'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    vs. CO₂/TEU
                  </button>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  <button
                    type="button"
                    onClick={() => setChartCostBasis('base')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      chartCostBasis === 'base'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Base $/TEU
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartCostBasis('risk-adjusted')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      chartCostBasis === 'risk-adjusted'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Risk-Adj.
                  </button>
                </div>
              </div>
            </div>

            <div className={compact ? 'h-48 w-full' : 'h-56 w-full'}>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 12, right: 20, bottom: 18, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    dataKey="xCostPerTeu"
                    name={chartCostBasis === 'risk-adjusted' ? 'Risk-Adj. $/TEU' : 'Cost / TEU'}
                    tickFormatter={(v) => `$${v}`}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    domain={['dataMin - 220', 'dataMax + 220']}
                    label={{
                      value:
                        chartCostBasis === 'risk-adjusted'
                          ? 'Risk-Adjusted Cost per TEU incl. P90 D&D (USD)'
                          : 'Landed Cost per TEU (USD)',
                      position: 'insideBottom',
                      offset: -11,
                      fontSize: 11,
                      fill: '#64748b',
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="yMetric"
                    name={chartYAxisMode === 'carbon' ? 'CO2 / TEU' : 'MC SLA On-Time'}
                    unit={chartYAxisMode === 'carbon' ? ' kg' : '%'}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    domain={
                      chartYAxisMode === 'carbon'
                        ? [
                            (min: number) => Math.max(0, Math.floor((min - 80) / 50) * 50),
                            (max: number) => Math.ceil((max + 80) / 50) * 50,
                          ]
                        : [
                            (min: number) => Math.max(0, Math.floor(min - 8)),
                            (max: number) => Math.min(100, Math.ceil(max + 6)),
                          ]
                    }
                    width={56}
                  />
                  <ZAxis type="number" dataKey="bubbleSize" range={[120, 320]} />
                  {chartData.length >= 2 && (
                    <>
                      <ReferenceLine
                        x={avgChartCost}
                        stroke="#94a3b8"
                        strokeDasharray="4 4"
                      />
                      <ReferenceLine
                        y={avgChartY}
                        stroke="#94a3b8"
                        strokeDasharray="4 4"
                      />
                    </>
                  )}
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload as EvaluatedComparisonQuote & {
                        xCostPerTeu: number;
                      };
                      const q = d.quote;
                      return (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 shadow-md text-xs space-y-1 tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {q.carrierName} · {q.polCode} → {q.podCode}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.carbon.fuelSpec.shortLabel} · {d.carbon.vesselSpec.shortLabel} ·{' '}
                            {q.transitDays}d
                          </div>
                          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 font-mono">
                            <div className="flex justify-between gap-4">
                              <span className="font-sans text-slate-500">Landed / TEU</span>
                              <span className="font-semibold text-blue-700 dark:text-blue-400">
                                {formatUsd(q.costPerTeuUsd)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="font-sans text-slate-500">MC SLA On-Time</span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {d.monteCarloSlaPct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="font-sans text-slate-500">IMO CII Rating</span>
                              <span
                                className={`font-semibold ${
                                  CII_GRADE_TEXT_CLASS[d.carbon.ciiRating]
                                }`}
                              >
                                Grade {d.carbon.ciiRating} ({d.carbon.attainedCii.toFixed(2)})
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="font-sans text-slate-500">IMO EEOI / CO₂</span>
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {d.carbon.eeoiGCo2PerTonneNm.toFixed(2)} g/t-nm ·{' '}
                                {d.carbon.co2KgPerTeu} kg/TEU
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter data={chartData}>
                    {chartData.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} fillOpacity={0.88} />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>

            {/* Chart Legend */}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
              {chartData.map((entry) => (
                <span key={entry.id} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: entry.color }}
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {entry.quote.carrierName}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono">
                    {formatUsd(entry.xCostPerTeu)}/TEU · CII {entry.carbon.ciiRating} ·{' '}
                    {entry.carbon.co2KgPerTeu} kg
                  </span>
                </span>
              ))}
            </div>
          </div>

          {/* Saved Quote Library (Selector for pinning up to 3 quotes into the Matrix) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Saved Quote Pool ({quotes.length}/6)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Pin up to {MAX_MATRIX_COMPARISON_QUOTES} carrier quotes into the side-by-side matrix
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-left">
                    <th className="py-2 pl-3 pr-2 font-medium w-20">Matrix</th>
                    <th className="py-2 px-2 font-medium">Carrier &amp; Lane</th>
                    <th className="py-2 px-2 font-medium text-right">$/TEU</th>
                    <th className="py-2 px-2 font-medium text-right">IMO CII / CO₂</th>
                    <th className="py-2 pr-3 pl-2 font-medium text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {quotes.map((q) => {
                    const slotIdx = selectedMatrixIds.indexOf(q.id);
                    const inMatrix = slotIdx >= 0;
                    const poolCarbon = savedPoolCarbonById.get(q.id);
                    return (
                      <tr
                        key={q.id}
                        className={
                          inMatrix
                            ? 'bg-blue-50/30 dark:bg-blue-950/15'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-2 pl-3 pr-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleMatrixSlot(q.id)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                              inMatrix
                                ? 'border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            {inMatrix ? `Slot ${slotIdx + 1}` : 'Compare'}
                          </button>
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {q.carrierName} · {q.polCode} → {q.podCode}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {q.containerCount}×{q.containerSize} · {q.transitDays}d · {q.incoterm}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatUsd(q.costPerTeuUsd)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {poolCarbon && (
                            <span className={CII_GRADE_TEXT_CLASS[poolCarbon.ciiRating]}>
                              CII {poolCarbon.ciiRating} · {poolCarbon.co2KgPerTeu} kg
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 pl-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onRemoveQuote(q.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title={`Delete ${q.carrierName} quote`}
                            aria-label={`Delete ${q.carrierName} quote`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default FclQuoteComparisonChart;
