import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  INCOTERMS_2020_MATRIX,
  calculateIncotermCostBreakdown,
  getDefaultIncotermCostAssumptions,
  type CarrierRateCard,
  type EvaluatedCarrierOption,
  type FreightQuoteRequest,
  type Incoterm2020Code,
  type IncotermLocalCostAssumptions,
} from '../../lib/freightQuoteEngine';

interface SharedIncotermCalcProps {
  request: FreightQuoteRequest;
  selectedOption: EvaluatedCarrierOption | null;
  selectedRateCard: CarrierRateCard | null;
  assumptions: IncotermLocalCostAssumptions;
  onChangeIncoterm: (code: Incoterm2020Code) => void;
}

interface IncotermsCalculatorVisualizerProps extends SharedIncotermCalcProps {
  onChangeAssumptions: (next: IncotermLocalCostAssumptions) => void;
  onResetAssumptions: () => void;
  onReturnToBuilder?: () => void;
}

interface IncotermsCompactRiskStripProps extends SharedIncotermCalcProps {
  onOpenFullCalculator: () => void;
}

function fmtUsd(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n);
}

function fmtSignedUsd(n: number): string {
  const abs = fmtUsd(Math.abs(n));
  if (n > 0) return `+${abs}`;
  if (n < 0) return `-${abs}`;
  return '$0';
}

function deriveLiveCarrierLegs(
  request: FreightQuoteRequest,
  selectedOption: EvaluatedCarrierOption | null,
  selectedRateCard: CarrierRateCard | null
): {
  unitCount: number;
  oceanAndSurchargesUsd: number;
  originThcUsd: number;
  destThcUsd: number;
} {
  const isLcl = request.equipmentType === 'LCL';
  const unitCount = isLcl ? Math.max(1, request.lclCbm) : Math.max(1, request.containerCount);

  const oceanAndSurchargesUsd = selectedOption
    ? selectedOption.oceanBaseUsd + selectedOption.bafAndSurchargesUsd
    : isLcl
      ? Math.round(unitCount * 95 + 140)
      : Math.round(unitCount * 2850);

  const originThcUsd = selectedRateCard
    ? Math.round(
        (isLcl ? 165 + unitCount * 14 : selectedRateCard.originThcUsd * unitCount) +
          selectedRateCard.docsAndSecurityUsd
      )
    : Math.round(isLcl ? 290 : 320 * unitCount);

  const destThcUsd = selectedRateCard
    ? Math.round(isLcl ? 210 + unitCount * 18 : selectedRateCard.destThcUsd * unitCount + 125 * unitCount)
    : Math.round(isLcl ? 340 : 410 * unitCount);

  return { unitCount, oceanAndSurchargesUsd, originThcUsd, destThcUsd };
}

// ============================================================================
// 1. COMPACT LIVE RISK & COST TRANSFER STRIP (embedded inside Quote Builder)
// ============================================================================

export const IncotermsCompactRiskStrip: React.FC<IncotermsCompactRiskStripProps> = ({
  request,
  selectedOption,
  selectedRateCard,
  assumptions,
  onChangeIncoterm,
  onOpenFullCalculator,
}) => {
  const legs = useMemo(
    () => deriveLiveCarrierLegs(request, selectedOption, selectedRateCard),
    [request, selectedOption, selectedRateCard]
  );

  const breakdown = useMemo(
    () =>
      calculateIncotermCostBreakdown({
        incoterm: request.incoterm,
        cargoValueUsd: request.cargoValueUsd,
        equipmentType: request.equipmentType,
        unitCount: legs.unitCount,
        oceanAndSurchargesUsd: legs.oceanAndSurchargesUsd,
        originThcUsd: legs.originThcUsd,
        destThcUsd: legs.destThcUsd,
        assumptions,
      }),
    [request.incoterm, request.cargoValueUsd, request.equipmentType, legs, assumptions]
  );

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
            Incoterms® 2020 Risk & Cost Split
          </h4>
          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            {breakdown.rule.code} — {breakdown.rule.name}
          </span>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">
            · {breakdown.rule.transportMode}
            {breakdown.rule.hasSplitRiskAndCost ? ' · Split Risk/Cost Point' : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {breakdown.rule.containerRecommendedAlternative && (
            <button
              type="button"
              onClick={() => onChangeIncoterm(breakdown.rule.containerRecommendedAlternative!)}
              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
            >
              ICC Container Tip: Switch to {breakdown.rule.containerRecommendedAlternative}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullCalculator}
            className="px-2.5 py-1 rounded text-xs font-semibold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center gap-1 transition-colors"
          >
            <span>Open Cost Breakdown Calculator</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact 10-Stage Dual Risk vs Cost Visualizer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-8 space-y-2">
          {/* Risk Track */}
          <div className="flex items-center gap-2">
            <span className="w-11 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Risk
            </span>
            <div className="flex-1 grid grid-cols-10 gap-1">
              {breakdown.stages.map((st) => (
                <div key={`r-${st.key}`} className="space-y-0.5" title={`${st.label}: Risk borne by ${st.riskBearer}`}>
                  <div
                    className={`h-2.5 rounded-xs transition-colors ${
                      st.riskBearer === 'Seller'
                        ? 'bg-indigo-600 dark:bg-indigo-500'
                        : 'bg-slate-200 dark:bg-gray-700'
                    }`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Cost Track */}
          <div className="flex items-center gap-2">
            <span className="w-11 shrink-0 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Cost
            </span>
            <div className="flex-1 grid grid-cols-10 gap-1">
              {breakdown.stages.map((st) => (
                <div
                  key={`c-${st.key}`}
                  title={`${st.label}: ${fmtUsd(st.totalUsd)} (${st.costParty})`}
                  className="space-y-1"
                >
                  <div
                    className={`h-2.5 rounded-xs transition-colors ${
                      st.isSplitGapStage
                        ? 'bg-amber-500 dark:bg-amber-500'
                        : st.costParty === 'Seller'
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : st.costParty === 'Shared'
                            ? 'bg-amber-400 dark:bg-amber-500/80'
                            : 'bg-slate-200 dark:bg-gray-700'
                    }`}
                  />
                  <div className="text-[9px] text-center text-gray-500 dark:text-gray-400 truncate">
                    {st.shortLabel}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-600 dark:text-gray-400 pl-13">
            <span>
              <strong className="text-indigo-700 dark:text-indigo-300">Risk Transfer:</strong>{' '}
              {breakdown.rule.riskTransferPoint}
            </span>
            <span>
              <strong className="text-emerald-700 dark:text-emerald-400">Cost Boundary:</strong>{' '}
              {breakdown.rule.costTransferPoint}
            </span>
            {breakdown.rule.hasSplitRiskAndCost && (
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                Amber = C-Group Split (Seller pays carriage; Buyer bears sea risk)
              </span>
            )}
          </div>
        </div>

        {/* Live Seller vs Buyer Dollar Allocation */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-800 pt-3 lg:pt-0 lg:pl-4 space-y-2">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-gray-600 dark:text-gray-400">Seller Logistics & Duties</span>
            <span className="font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
              {fmtUsd(breakdown.sellerLogisticsUsd)} ({breakdown.sellerSharePct}%)
            </span>
          </div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-gray-600 dark:text-gray-400">Buyer Logistics & Duties</span>
            <span className="font-bold text-gray-900 dark:text-white tabular-nums">
              {fmtUsd(breakdown.buyerLogisticsUsd)} ({breakdown.buyerSharePct}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-xs overflow-hidden bg-slate-200 dark:bg-gray-800 flex">
            <div
              className="bg-indigo-600 dark:bg-indigo-500 h-full transition-all duration-300"
              style={{ width: `${breakdown.sellerSharePct}%` }}
            />
            <div
              className="bg-slate-400 dark:bg-slate-600 h-full transition-all duration-300"
              style={{ width: `${breakdown.buyerSharePct}%` }}
            />
          </div>
          <div className="flex items-baseline justify-between text-[11px] text-gray-500 dark:text-gray-400 pt-0.5">
            <span>Est. Door-to-Door Landed Value</span>
            <span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">
              {fmtUsd(breakdown.totalLandedCostUsd)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. FULL INTERACTIVE INCOTERMS® 2020 COST BREAKDOWN & RISK-TRANSFER STUDIO
// ============================================================================

export const IncotermsCalculatorVisualizer: React.FC<IncotermsCalculatorVisualizerProps> = ({
  request,
  selectedOption,
  selectedRateCard,
  assumptions,
  onChangeIncoterm,
  onChangeAssumptions,
  onResetAssumptions,
  onReturnToBuilder,
}) => {
  const [compareCode, setCompareCode] = useState<Incoterm2020Code>(() =>
    request.incoterm === 'FOB' ? 'CIF' : 'FOB'
  );
  const [activeStageIdx, setActiveStageIdx] = useState<number | null>(null);
  const [showAssumptionsEditor, setShowAssumptionsEditor] = useState<boolean>(true);

  const legs = useMemo(
    () => deriveLiveCarrierLegs(request, selectedOption, selectedRateCard),
    [request, selectedOption, selectedRateCard]
  );

  const breakdown = useMemo(
    () =>
      calculateIncotermCostBreakdown({
        incoterm: request.incoterm,
        cargoValueUsd: request.cargoValueUsd,
        equipmentType: request.equipmentType,
        unitCount: legs.unitCount,
        oceanAndSurchargesUsd: legs.oceanAndSurchargesUsd,
        originThcUsd: legs.originThcUsd,
        destThcUsd: legs.destThcUsd,
        assumptions,
      }),
    [request.incoterm, request.cargoValueUsd, request.equipmentType, legs, assumptions]
  );

  const compareBreakdown = useMemo(
    () =>
      calculateIncotermCostBreakdown({
        incoterm: compareCode,
        cargoValueUsd: request.cargoValueUsd,
        equipmentType: request.equipmentType,
        unitCount: legs.unitCount,
        oceanAndSurchargesUsd: legs.oceanAndSurchargesUsd,
        originThcUsd: legs.originThcUsd,
        destThcUsd: legs.destThcUsd,
        assumptions,
      }),
    [compareCode, request.cargoValueUsd, request.equipmentType, legs, assumptions]
  );

  const sellerDeltaUsd = compareBreakdown.sellerLogisticsUsd - breakdown.sellerLogisticsUsd;
  const buyerDeltaUsd = compareBreakdown.buyerLogisticsUsd - breakdown.buyerLogisticsUsd;

  const multimodalRules = useMemo(
    () => INCOTERMS_2020_MATRIX.filter((r) => r.transportMode === 'Any Mode'),
    []
  );
  const seaOnlyRules = useMemo(
    () => INCOTERMS_2020_MATRIX.filter((r) => r.transportMode === 'Sea & Inland Waterway'),
    []
  );

  const inspectedStage =
    activeStageIdx !== null ? breakdown.stages[activeStageIdx] ?? null : null;

  const updateAssumptionField = (field: keyof IncotermLocalCostAssumptions, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0) return;
    onChangeAssumptions({
      ...assumptions,
      [field]: val,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Interactive 11-Rule Incoterms 2020 Selector */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">
              Incoterms® 2020 Cost Breakdown Calculator & Risk-Transfer Visualizer
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Synced live with {selectedOption?.carrier ?? 'active carrier'} ({request.tradeLane} ·{' '}
              {legs.unitCount}× {request.equipmentType} · Cargo Value {fmtUsd(request.cargoValueUsd)}). Select any rule to recalculate Seller vs. Buyer costs and transfer milestones.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAssumptionsEditor((v) => !v)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showAssumptionsEditor ? 'Hide Cost Inputs' : 'Edit Local & Duty Rates'}</span>
            </button>
            {onReturnToBuilder && (
              <button
                type="button"
                onClick={onReturnToBuilder}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
              >
                Return to Quote Builder
              </button>
            )}
          </div>
        </div>

        {/* 11-Rule Selector Grouped by ICC Mode */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 space-y-1.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Any Mode of Transport (Recommended for Containerized FCL / LCL)
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {multimodalRules.map((rule) => {
                const active = rule.code === request.incoterm;
                return (
                  <button
                    key={rule.code}
                    type="button"
                    onClick={() => onChangeIncoterm(rule.code)}
                    className={`py-2 px-1.5 rounded-md border text-center transition-colors ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-gray-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-950/60 text-gray-800 dark:text-gray-200 hover:border-indigo-400 dark:hover:border-indigo-600'
                    }`}
                  >
                    <div className="text-xs font-bold">{rule.code}</div>
                    <div
                      className={`text-[9px] mt-0.5 truncate ${
                        active ? 'text-indigo-100' : 'text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      Group {rule.group}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-1.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Sea & Inland Waterway Only (Port-to-Port / Bulk)
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {seaOnlyRules.map((rule) => {
                const active = rule.code === request.incoterm;
                return (
                  <button
                    key={rule.code}
                    type="button"
                    onClick={() => onChangeIncoterm(rule.code)}
                    className={`py-2 px-1.5 rounded-md border text-center transition-colors ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-gray-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-950/60 text-gray-800 dark:text-gray-200 hover:border-indigo-400 dark:hover:border-indigo-600'
                    }`}
                  >
                    <div className="text-xs font-bold">{rule.code}</div>
                    <div
                      className={`text-[9px] mt-0.5 truncate ${
                        active ? 'text-indigo-100' : 'text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      Group {rule.group}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ICC Containerized Advisory Banner */}
        {breakdown.containerAdvisory && breakdown.rule.containerRecommendedAlternative && (
          <div className="p-3 rounded-md border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 max-w-3xl">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{breakdown.containerAdvisory}</span>
            </div>
            <button
              type="button"
              onClick={() => onChangeIncoterm(breakdown.rule.containerRecommendedAlternative!)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shrink-0 transition-colors"
            >
              Switch to {breakdown.rule.containerRecommendedAlternative}
            </button>
          </div>
        )}

        {/* =============================================================== */}
        {/* AUTOMATIC RISK-TRANSFER & COST-TRANSFER VISUALIZATION DIAGRAM   */}
        {/* =============================================================== */}
        <div className="border border-gray-200 dark:border-gray-800 rounded-md p-4 bg-slate-50/60 dark:bg-gray-950/40 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-gray-900 dark:text-white">
                {breakdown.rule.code} — {breakdown.rule.name} · Automatic Risk & Cost Transfer Chain
              </div>
              <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                {breakdown.rule.summary}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-gray-600 dark:text-gray-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-500 inline-block" />
                Seller Risk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500 inline-block" />
                Seller Cost
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Split Risk/Cost or Shared
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2.5 rounded-xs bg-slate-300 dark:bg-gray-700 inline-block" />
                Buyer Responsibility
              </span>
            </div>
          </div>

          {/* 10-Stage Interactive Dual-Track Visual Chain */}
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[820px] space-y-2.5">
              {/* Stage Header Nodes */}
              <div className="grid grid-cols-10 gap-1.5">
                {breakdown.stages.map((st) => {
                  const isSelected = activeStageIdx === st.index;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setActiveStageIdx(isSelected ? null : st.index)}
                      className={`text-left p-2 rounded border transition-colors ${
                        isSelected
                          ? 'border-indigo-500 bg-white dark:bg-gray-900'
                          : st.isSplitGapStage
                            ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-500'
                            : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-gray-400 dark:text-gray-500">
                        <span>{String(st.index + 1).padStart(2, '0')}</span>
                        <span className="truncate">{st.locationTag}</span>
                      </div>
                      <div className="text-[11px] font-bold text-gray-900 dark:text-white mt-0.5 truncate">
                        {st.shortLabel}
                      </div>
                      <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 tabular-nums mt-0.5">
                        {fmtUsd(st.totalUsd)}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Track 1: Physical Risk Transfer Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-indigo-800 dark:text-indigo-300">
                    Physical Risk of Loss / Damage
                  </span>
                  <span className="text-gray-600 dark:text-gray-400">
                    Transfers at: <strong className="text-gray-900 dark:text-white">{breakdown.rule.riskTransferPoint}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-10 gap-1.5">
                  {breakdown.stages.map((st) => (
                    <div key={`risk-bar-${st.key}`} className="relative">
                      <div
                        className={`h-7 rounded-xs flex items-center justify-center text-[10px] font-bold transition-colors ${
                          st.riskBearer === 'Seller'
                            ? 'bg-indigo-600 dark:bg-indigo-500 text-white'
                            : 'bg-slate-200 dark:bg-gray-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st.riskBearer}
                      </div>
                      {st.isRiskTransferPoint && (
                        <div className="mt-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 text-center leading-tight">
                          ▲ Risk Handoff
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Track 2: Financial Cost Responsibility Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    Financial Cost Allocation
                  </span>
                  <span className="text-gray-600 dark:text-gray-400">
                    Cost boundary: <strong className="text-gray-900 dark:text-white">{breakdown.rule.costTransferPoint}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-10 gap-1.5">
                  {breakdown.stages.map((st) => {
                    const barClass = st.isSplitGapStage
                      ? 'bg-amber-500 dark:bg-amber-500 text-white'
                      : st.costParty === 'Seller'
                        ? 'bg-emerald-600 dark:bg-emerald-500 text-white'
                        : st.costParty === 'Shared'
                          ? 'bg-amber-400 dark:bg-amber-600 text-slate-950 dark:text-white'
                          : 'bg-slate-200 dark:bg-gray-800 text-slate-700 dark:text-slate-300';
                    return (
                      <div key={`cost-bar-${st.key}`} className="relative">
                        <div
                          className={`h-7 rounded-xs flex items-center justify-center text-[10px] font-bold transition-colors ${barClass}`}
                        >
                          {st.costParty === 'Shared' ? 'Split' : st.costParty}
                        </div>
                        {st.isCostTransferPoint && (
                          <div className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 text-center leading-tight">
                            ▲ Cost Boundary
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Automatic Split-Point & Insurance Insight Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs">
              <div className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Marine Insurance Obligation · {breakdown.rule.insuranceClause}</span>
              </div>
              <p className="text-gray-600 dark:text-gray-400 mt-1">
                {breakdown.rule.insuranceRequired}. Calculated at 110% of contract + freight value ({request.incoterm === 'CIP' ? '0.55% ICC-A All-Risk' : '0.35% ICC-C / Standard'}).
              </p>
            </div>

            <div
              className={`p-3 rounded-md border text-xs ${
                breakdown.rule.hasSplitRiskAndCost
                  ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900'
              }`}
            >
              <div className="font-bold text-gray-900 dark:text-white">
                {breakdown.rule.hasSplitRiskAndCost
                  ? `C-Group Risk / Cost Split Active (${breakdown.rule.code})`
                  : inspectedStage
                    ? `Inspected Stage ${inspectedStage.index + 1}: ${inspectedStage.label}`
                    : `Aligned Risk & Cost Boundary (${breakdown.rule.code})`}
              </div>
              <p className="text-gray-600 dark:text-gray-400 mt-1">
                {inspectedStage
                  ? `${inspectedStage.note} Seller ${fmtUsd(inspectedStage.sellerUsd)} · Buyer ${fmtUsd(inspectedStage.buyerUsd)} · Risk: ${inspectedStage.riskBearer}.`
                  : breakdown.rule.hasSplitRiskAndCost
                    ? `Under ${breakdown.rule.code}, risk shifts to the Buyer at ${breakdown.rule.riskTransferPoint}, even though Seller contracts and pays main carriage to ${breakdown.rule.costTransferPoint}.`
                    : `Under ${breakdown.rule.code}, physical transit risk and primary freight cost align without a C-group ocean split gap. Click any stage box above to inspect its exact allocation.`}
              </p>
            </div>
          </div>
        </div>

        {/* 4-Column Flat KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-gray-200 dark:border-gray-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-gray-200 dark:divide-gray-800">
          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Seller Freight & Compliance
            </div>
            <div className="text-lg font-bold text-indigo-700 dark:text-indigo-300 mt-0.5 tabular-nums">
              {fmtUsd(breakdown.sellerLogisticsUsd)}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              {breakdown.sellerSharePct}% of total logistics & taxes
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Buyer Freight, Duty & VAT
            </div>
            <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
              {fmtUsd(breakdown.buyerLogisticsUsd)}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              {breakdown.buyerSharePct}% of total logistics & taxes
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Seller Commercial Invoice ({breakdown.rule.code})
            </div>
            <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              {fmtUsd(breakdown.sellerCommercialInvoiceUsd)}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              Cargo {fmtUsd(breakdown.cargoValueUsd)} + Seller Legs
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              Total Door-to-Door Landed Cost
            </div>
            <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
              {fmtUsd(breakdown.totalLandedCostUsd)}
            </div>
            <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              Duties {fmtUsd(breakdown.importDutyUsd)} + VAT {fmtUsd(breakdown.importVatUsd)}
            </div>
          </div>
        </div>

        {/* Proportional Cost Split Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
              Seller Share: {fmtUsd(breakdown.sellerLogisticsUsd)} ({breakdown.sellerSharePct}%)
            </span>
            <span className="font-semibold text-gray-700 dark:text-gray-300 tabular-nums">
              Buyer Share: {fmtUsd(breakdown.buyerLogisticsUsd)} ({breakdown.buyerSharePct}%)
            </span>
          </div>
          <div className="h-3 w-full rounded-xs overflow-hidden bg-slate-200 dark:bg-gray-800 flex">
            <div
              className="bg-indigo-600 dark:bg-indigo-500 h-full transition-all duration-300"
              style={{ width: `${breakdown.sellerSharePct}%` }}
            />
            <div
              className="bg-slate-400 dark:bg-slate-600 h-full transition-all duration-300"
              style={{ width: `${breakdown.buyerSharePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Editable Local Drayage, Customs, Duty & VAT Assumptions */}
      {showAssumptionsEditor && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
                Editable Local Legs, Duty & Import VAT Parameters
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Ocean Freight ({fmtUsd(legs.oceanAndSurchargesUsd)}), Origin THC ({fmtUsd(legs.originThcUsd)}), and Dest. THC ({fmtUsd(legs.destThcUsd)}) pull live from your selected carrier rate card.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetAssumptions}
              className="px-2.5 py-1 rounded text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {(
              [
                { key: 'exportPackingUsd', label: 'Export Packing ($)', step: 25 },
                { key: 'originInlandDrayageUsd', label: 'Origin Drayage ($)', step: 25 },
                { key: 'exportCustomsUsd', label: 'Export Customs ($)', step: 15 },
                { key: 'importCustomsBrokerageUsd', label: 'Import Broker ($)', step: 15 },
                { key: 'importDutyRatePct', label: 'Import Duty (%)', step: 0.5 },
                { key: 'importVatRatePct', label: 'Import VAT (%)', step: 0.5 },
                { key: 'finalDeliveryDrayageUsd', label: 'Final Drayage ($)', step: 25 },
                { key: 'destUnloadingUsd', label: 'Dest. Unload ($)', step: 20 },
              ] as const
            ).map((item) => (
              <div key={item.key}>
                <label className="block text-[10px] font-semibold text-gray-500 dark:text-gray-400 mb-1 truncate">
                  {item.label}
                </label>
                <input
                  type="number"
                  min={0}
                  step={item.step}
                  value={assumptions[item.key]}
                  onChange={(e) => updateAssumptionField(item.key, e.target.value)}
                  className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Itemized 10-Leg Seller vs Buyer Cost Breakdown Table + Compare Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Itemized Table */}
        <div className="xl:col-span-8 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
              Itemized Seller vs. Buyer Cost Allocation ({breakdown.rule.code})
            </h4>
            <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
              CIF Customs Valuation Basis: {fmtUsd(breakdown.customsValuationBasisUsd)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-slate-50 dark:bg-gray-950/60 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  <th className="py-2.5 px-3">Logistics Stage</th>
                  <th className="py-2.5 px-2.5">Cost</th>
                  <th className="py-2.5 px-2.5">Risk</th>
                  <th className="py-2.5 px-3 text-right">Stage Total</th>
                  <th className="py-2.5 px-3 text-right">Seller Pays</th>
                  <th className="py-2.5 px-3 text-right">Buyer Pays</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {breakdown.stages.map((st) => (
                  <tr
                    key={st.key}
                    onClick={() => setActiveStageIdx(activeStageIdx === st.index ? null : st.index)}
                    className={`cursor-pointer transition-colors ${
                      st.isSplitGapStage
                        ? 'bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/35'
                        : activeStageIdx === st.index
                          ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-gray-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-gray-400">
                          {String(st.index + 1).padStart(2, '0')}
                        </span>
                        <span>{st.label}</span>
                        {st.isSplitGapStage && (
                          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                            · Split Risk/Cost
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                        {st.note}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          st.costParty === 'Seller'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : st.costParty === 'Shared'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {st.costParty}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          st.riskBearer === 'Seller'
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {st.riskBearer}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {fmtUsd(st.totalUsd)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                      {st.sellerUsd > 0 ? fmtUsd(st.sellerUsd) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-gray-900 dark:text-white">
                      {st.buyerUsd > 0 ? fmtUsd(st.buyerUsd) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-950/70 font-bold text-xs">
                  <td colSpan={3} className="py-2.5 px-3 text-gray-900 dark:text-white">
                    Total Logistics, Insurance, Duties & VAT
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-gray-900 dark:text-white">
                    {fmtUsd(breakdown.totalLogisticsAndTaxUsd)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700 dark:text-indigo-300">
                    {fmtUsd(breakdown.sellerLogisticsUsd)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-gray-900 dark:text-white">
                    {fmtUsd(breakdown.buyerLogisticsUsd)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Side-by-Side Incoterm Delta Comparison Card */}
        <div className="xl:col-span-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="pb-3 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Side-by-Side Incoterm Delta</span>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                Compare how shifting from <strong>{request.incoterm}</strong> to another rule changes Seller vs. Buyer cash outlay and transit risk.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-end">
              <div>
                <div className="text-[10px] font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1">
                  Active Quote Rule
                </div>
                <div className="px-2.5 py-1.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                  {request.incoterm} — {breakdown.rule.name}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-gray-500 dark:text-gray-400 mb-1">
                  Compare Against
                </label>
                <select
                  value={compareCode}
                  onChange={(e) => setCompareCode(e.target.value as Incoterm2020Code)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-semibold"
                >
                  {INCOTERMS_2020_MATRIX.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} — {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Delta Summary Grid */}
            <div className="border border-gray-200 dark:border-gray-800 rounded-md divide-y divide-gray-200 dark:divide-gray-800 text-xs">
              <div className="p-3 flex items-center justify-between">
                <span className="text-gray-600 dark:text-gray-400">Seller Cost Shift</span>
                <span
                  className={`font-bold tabular-nums ${
                    sellerDeltaUsd > 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : sellerDeltaUsd < 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {fmtSignedUsd(sellerDeltaUsd)}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-gray-600 dark:text-gray-400">Buyer Cost Shift</span>
                <span
                  className={`font-bold tabular-nums ${
                    buyerDeltaUsd > 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : buyerDeltaUsd < 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {fmtSignedUsd(buyerDeltaUsd)}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-gray-600 dark:text-gray-400">
                  {compareCode} Seller Invoice
                </span>
                <span className="font-bold text-gray-900 dark:text-white tabular-nums">
                  {fmtUsd(compareBreakdown.sellerCommercialInvoiceUsd)}
                </span>
              </div>
              <div className="p-3 space-y-1">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Risk Transfer Shift
                </div>
                <div className="text-[11px] text-gray-700 dark:text-gray-300">
                  <span className="font-semibold">{request.incoterm}:</span>{' '}
                  {breakdown.rule.riskTransferPoint}
                </div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300">
                  <span className="font-semibold">{compareCode}:</span>{' '}
                  {compareBreakdown.rule.riskTransferPoint}
                </div>
              </div>
              <div className="p-3 space-y-1">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Insurance Obligation Shift
                </div>
                <div className="text-[11px] text-gray-700 dark:text-gray-300">
                  {breakdown.rule.insuranceClause} →{' '}
                  <strong className="text-gray-900 dark:text-white">
                    {compareBreakdown.rule.insuranceClause}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={compareCode === request.incoterm}
            onClick={() => onChangeIncoterm(compareCode)}
            className="w-full py-2 px-3 rounded-md text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-40 transition-colors"
          >
            {compareCode === request.incoterm
              ? `${compareCode} Is Already Active`
              : `Apply ${compareCode} (${compareBreakdown.rule.name}) to Active Quote`}
          </button>
        </div>
      </div>
    </div>
  );
};

export { getDefaultIncotermCostAssumptions };
