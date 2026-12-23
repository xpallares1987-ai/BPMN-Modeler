import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Ship,
  Fuel,
  Download,
  Copy,
  Check,
  RotateCcw,
  ArrowRight,
  RefreshCw,
  Anchor,
  SlidersHorizontal,
  DatabaseZap,
  BookmarkPlus,
  ShieldAlert,
  Scale,
  Play,
  AlertCircle,
  ExternalLink,
  Undo2,
  Plus,
  ArrowRightLeft,
} from 'lucide-react';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { db } from '../../../lib/db';
import type { VersionSnapshot } from '../../../lib/storage';
import { dmnXml as defaultDmnXml } from '../../../data/schemas';
import type { FclMonteCarloConfig, FclMonteCarloResult } from '../../../lib/fclMonteCarloConfig';
import {
  FCL_CONTAINER_ORDER,
  FCL_CONTAINER_SPECS,
  TRADE_LANE_BENCHMARKS,
  BUNKER_MARKET_PRESETS,
  type FclContainerSize,
  type BafCalculationMode,
  type FclRateInputs,
  createDefaultFclRateInputs,
  calculateFclLandedCost,
  buildContainerSizeComparison,
  buildBunkerSensitivity,
  lookupDmnOceanRate,
  findTradeLaneBenchmark,
  extractPortCode,
  parseContainerSize,
  formatUsd,
  buildFreightQuoteCsv,
} from '../../../lib/fclFreightCalculator';
import {
  INCOTERMS_2020_ORDER,
  INCOTERMS_2020_SPECS,
  MAJOR_OCEAN_CARRIERS,
  type Incoterm2020Code,
  type DemurrageDetentionConfig,
  type DdRiskPercentile,
  type SavedFreightQuote,
  type DmnWritebackMode,
  createDefaultDdConfig,
  calculateDemurrageDetentionRisk,
  calculateIncotermSplit,
  buildIncotermMatrixComparison,
  upsertCarrierSelectionDmnRule,
  extractCarrierSelectionRules,
  loadSavedFreightQuotes,
  persistSavedFreightQuotes,
  createSampleCarrierBenchmarkQuotes,
  estimateSlaOnTimeProbability,
} from '../../../lib/fclFreightAnalytics';
import {
  IMO_FUEL_ORDER,
  IMO_FUEL_SPECS,
  IMO_VESSEL_ORDER,
  IMO_VESSEL_SPECS,
  calculateImoCarbonMetrics,
  getDefaultCarrierCarbonProfile,
  type ImoFuelTypeId,
  type ImoVesselClassId,
} from '../../../lib/imoCarbonCalculator';
import { FclQuoteComparisonChart } from './FclQuoteComparisonChart';
import { persistActiveFclExecutiveSnapshot } from '../../../lib/executiveSummaryPdf';

export interface FclFreightRateWidgetProps {
  /** Optional live DMN XML from the active modeler (falls back to store/Dexie/default DMN) */
  dmnXmlOverride?: string;
  /** Optional live DMN evaluation outputs (e.g. BaseRateUSD, CarrierName, TransitTime) */
  dmnEvaluatedOutputs?: Record<string, any> | null;
  /** Optional live DMN inputs (e.g. POL, POD, ContainerType) */
  dmnEvaluatedInputs?: Record<string, any> | null;
  /** Optional live Monte Carlo simulation results for D&D risk & SLA coupling */
  monteCarloResult?: FclMonteCarloResult | null;
  /** Optional Monte Carlo bottleneck configuration for analytical fallback & SLA target */
  monteCarloConfig?: FclMonteCarloConfig | null;
  /** Optional trigger to execute live Monte Carlo directly from the D&D Risk panel */
  onRunMonteCarlo?: () => void;
  isSimulatingMonteCarlo?: boolean;
  /** Callback when a DMN writeback updates the active DMN XML */
  onDmnXmlUpdated?: (updatedXml: string, savedSnapshot: VersionSnapshot) => void;
  /** Optional initial origin/destination/volume from SimulationTab */
  initialOrigin?: string;
  initialDestination?: string;
  initialContainerCount?: number;
  /** Callback to sync selected lane & container volume back to the process simulation */
  onApplyToSimulation?: (payload: {
    originLabel: string;
    destinationLabel: string;
    containerCount: number;
    containerSize: FclContainerSize;
    totalLandedUsd: number;
    costPerTeuUsd: number;
    transitDays?: number;
  }) => void;
  /** Compact mode for slide-over DMN Evaluator Drawer */
  compact?: boolean;
  className?: string;
}

const CATEGORY_COLORS: Record<'ocean' | 'bunker' | 'port' | 'customs' | 'inland' | 'dd', string> = {
  ocean: 'bg-blue-600 dark:bg-blue-500',
  bunker: 'bg-amber-500 dark:bg-amber-400',
  port: 'bg-teal-600 dark:bg-teal-500',
  inland: 'bg-indigo-500 dark:bg-indigo-400',
  customs: 'bg-slate-500 dark:bg-slate-400',
  dd: 'bg-rose-500 dark:bg-rose-400',
};

const CATEGORY_LABELS: Record<'ocean' | 'bunker' | 'port' | 'customs' | 'inland' | 'dd', string> = {
  ocean: 'Ocean Freight',
  bunker: 'Bunker & Fuel',
  port: 'Port THC',
  inland: 'Inland Drayage',
  customs: 'Customs & Ins.',
  dd: 'D&D Risk',
};

const RISK_TRANSFER_STAGES = [
  { idx: 0, label: 'Origin Factory' },
  { idx: 1, label: 'On Board POL' },
  { idx: 2, label: 'Arrival POD' },
  { idx: 3, label: 'Named Place' },
];

type SubViewId = 'ledger' | 'dmn-sync' | 'incoterms' | 'dd-risk' | 'quotes' | 'compare' | 'bunker';

export const FclFreightRateWidget: React.FC<FclFreightRateWidgetProps> = ({
  dmnXmlOverride,
  dmnEvaluatedOutputs,
  dmnEvaluatedInputs,
  monteCarloResult,
  monteCarloConfig,
  onRunMonteCarlo,
  isSimulatingMonteCarlo = false,
  onDmnXmlUpdated,
  initialOrigin,
  initialDestination,
  initialContainerCount,
  onApplyToSimulation,
  compact = false,
  className = '',
}) => {
  const dmnVersions = useWorkspaceStore((state) => state.dmnVersions);
  const latestDmnId = dmnVersions.length > 0 ? dmnVersions[0].id : null;
  const latestDmnPayload = useLiveQuery(
    () => (latestDmnId && !dmnXmlOverride ? db.payloads.get(latestDmnId) : Promise.resolve(null)),
    [latestDmnId, dmnXmlOverride]
  );

  // Track immediately written DMN XML so local lookup reflects writebacks before parent prop updates
  const [localWrittenDmnXml, setLocalWrittenDmnXml] = useState<string | null>(null);

  useEffect(() => {
    setLocalWrittenDmnXml(null);
  }, [dmnXmlOverride, latestDmnId]);

  const activeDmnXml =
    localWrittenDmnXml || dmnXmlOverride || latestDmnPayload?.data || dmnVersions[0]?.data || defaultDmnXml;

  const [inputs, setInputs] = useState<FclRateInputs>(() => {
    const pol = initialOrigin ? extractPortCode(initialOrigin) : 'CNSHA';
    const pod = initialDestination ? extractPortCode(initialDestination) : 'ESBCN';
    const qty = initialContainerCount && initialContainerCount > 0 ? initialContainerCount : 2;
    return createDefaultFclRateInputs(pol, pod, '40HC', qty, activeDmnXml);
  });

  // Carrier, Transit & IMO Carbon Fleet Profile metadata
  const [carrierName, setCarrierName] = useState<string>('MSC');
  const [transitDays, setTransitDays] = useState<number>(32);
  const [vesselClass, setVesselClass] = useState<ImoVesselClassId>('NEO_PANAMAX_14K');
  const [fuelType, setFuelType] = useState<ImoFuelTypeId>('VLSFO');

  // Incoterms 2020 selection & ledger party filter
  const [incoterm, setIncoterm] = useState<Incoterm2020Code>('CIF');
  const [ledgerPartyFilter, setLedgerPartyFilter] = useState<'all' | 'seller' | 'buyer'>('all');

  // Demurrage & Detention risk coupling configuration
  const [ddConfig, setDdConfig] = useState<DemurrageDetentionConfig>(() => createDefaultDdConfig());

  // Saved multi-carrier / multi-lane quotes for comparison
  const [savedQuotes, setSavedQuotes] = useState<SavedFreightQuote[]>(() => loadSavedFreightQuotes());

  // Persist active calculator configuration for Insights Executive Summary & PDF export
  useEffect(() => {
    persistActiveFclExecutiveSnapshot({
      inputs,
      carrierName,
      transitDays,
      incoterm,
      vesselClass,
      fuelType,
      ddConfig,
      updatedAt: Date.now(),
    });
  }, [inputs, carrierName, transitDays, incoterm, vesselClass, fuelType, ddConfig]);

  // UI feedback states
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);
  const [savedQuoteToast, setSavedQuoteToast] = useState(false);
  const [ruleAnnotation, setRuleAnnotation] = useState<string>('');
  const [lastWrittenRuleId, setLastWrittenRuleId] = useState<string | null>(null);
  const [lastUndoXml, setLastUndoXml] = useState<string | null>(null);
  const [dmnWritebackStatus, setDmnWritebackStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
    decisionId?: string;
    canUndo?: boolean;
  } | null>(null);
  const [activeSubView, setActiveSubView] = useState<SubViewId>('ledger');

  // Sync lane & evaluated DMN rule outputs when passed from the DMN evaluator
  useEffect(() => {
    if (!dmnEvaluatedInputs && !dmnEvaluatedOutputs) return;

    setInputs((prev) => {
      let nextPol = prev.polCode;
      let nextPod = prev.podCode;
      let nextSize = prev.containerSize;
      let nextBaseRate = prev.baseOceanRateUsd;
      let changed = false;

      if (dmnEvaluatedInputs) {
        for (const [key, rawVal] of Object.entries(dmnEvaluatedInputs)) {
          const val = String(rawVal ?? '').replace(/^"|"$/g, '').trim();
          if (!val) continue;
          const lowerKey = key.toLowerCase();
          if (lowerKey.includes('pol') || lowerKey === 'input_1' || lowerKey.includes('origin')) {
            const code = extractPortCode(val);
            if (code !== nextPol && /^[A-Z]{5}$/.test(code)) {
              nextPol = code;
              changed = true;
            }
          } else if (lowerKey.includes('pod') || lowerKey === 'input_2' || lowerKey.includes('dest')) {
            const code = extractPortCode(val);
            if (code !== nextPod && /^[A-Z]{5}$/.test(code)) {
              nextPod = code;
              changed = true;
            }
          } else if (lowerKey.includes('container') || lowerKey === 'input_3' || lowerKey.includes('size')) {
            const parsed = parseContainerSize(val);
            if (parsed && parsed !== nextSize) {
              nextSize = parsed;
              changed = true;
            }
          }
        }
      }

      if (dmnEvaluatedOutputs && prev.syncBaseRateWithDmn) {
        for (const [key, rawVal] of Object.entries(dmnEvaluatedOutputs)) {
          if (/rate|freight|cost/i.test(key)) {
            const num = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal));
            if (Number.isFinite(num) && num > 0 && Math.round(num) !== nextBaseRate) {
              nextBaseRate = Math.round(num);
              changed = true;
            }
          }
        }
      }

      if (!changed) return prev;
      const lane = findTradeLaneBenchmark(nextPol, nextPod);
      const spec = FCL_CONTAINER_SPECS[nextSize];
      return {
        ...prev,
        polCode: nextPol,
        podCode: nextPod,
        containerSize: nextSize,
        baseOceanRateUsd: nextBaseRate,
        tradeFactorMtPerTeu: lane.tradeFactorMtPerTeu,
        includeEuEts: lane.isEuLane,
        originThcPerContainerUsd: Math.round(lane.defaultOriginThc20Usd * spec.thcMultiplier),
        destThcPerContainerUsd: Math.round(lane.defaultDestThc20Usd * spec.thcMultiplier),
      };
    });

    if (dmnEvaluatedOutputs) {
      for (const [key, rawVal] of Object.entries(dmnEvaluatedOutputs)) {
        if (/carrier/i.test(key) && rawVal) {
          setCarrierName(String(rawVal).replace(/^"|"$/g, '').trim());
        } else if (/transit|days|time/i.test(key)) {
          const num = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal));
          if (Number.isFinite(num) && num > 0) setTransitDays(Math.round(num));
        }
      }
    }
  }, [dmnEvaluatedInputs, dmnEvaluatedOutputs]);

  // Live lookup against the workspace DMN XML
  const dmnMatch = useMemo(
    () => lookupDmnOceanRate(activeDmnXml, inputs.polCode, inputs.podCode, inputs.containerSize),
    [activeDmnXml, inputs.polCode, inputs.podCode, inputs.containerSize]
  );

  // Live snapshot of the Carrier Selection table inside the active DMN model
  const carrierSelectionSnapshot = useMemo(
    () => extractCarrierSelectionRules(activeDmnXml),
    [activeDmnXml]
  );

  const activeLane = useMemo(
    () => findTradeLaneBenchmark(inputs.polCode, inputs.podCode),
    [inputs.polCode, inputs.podCode]
  );

  // Keep base rate, carrier, and transit synced when DMN match changes & sync is enabled
  useEffect(() => {
    if (!inputs.syncBaseRateWithDmn) return;
    if (dmnMatch.matched && dmnMatch.baseRateUsd) {
      setInputs((prev) =>
        prev.baseOceanRateUsd === dmnMatch.baseRateUsd
          ? prev
          : { ...prev, baseOceanRateUsd: dmnMatch.baseRateUsd! }
      );
      if (dmnMatch.carrierName) setCarrierName(dmnMatch.carrierName);
      if (dmnMatch.transitDays) setTransitDays(dmnMatch.transitDays);
    } else {
      setTransitDays(activeLane.defaultTransitDays);
    }
  }, [
    inputs.syncBaseRateWithDmn,
    dmnMatch.matched,
    dmnMatch.baseRateUsd,
    dmnMatch.carrierName,
    dmnMatch.transitDays,
    activeLane.defaultTransitDays,
  ]);

  const breakdown = useMemo(() => calculateFclLandedCost(inputs), [inputs]);

  // 1. Demurrage & Detention risk coupling
  const ddRisk = useMemo(
    () =>
      calculateDemurrageDetentionRisk(
        ddConfig,
        inputs.containerSize,
        inputs.containerCount,
        breakdown.totalLandedUsd,
        monteCarloResult,
        monteCarloConfig
      ),
    [
      ddConfig,
      inputs.containerSize,
      inputs.containerCount,
      breakdown.totalLandedUsd,
      monteCarloResult,
      monteCarloConfig,
    ]
  );

  const includedDdUsd = ddConfig.includeInLandedCost ? ddRisk.activeExposure.ddTotalShipmentUsd : 0;
  const effectiveTotalLandedUsd = breakdown.totalLandedUsd + includedDdUsd;
  const effectivePerContainerUsd = Math.round(effectiveTotalLandedUsd / Math.max(1, breakdown.containerCount));
  const effectiveCostPerTeuUsd = Math.round(effectiveTotalLandedUsd / Math.max(1, breakdown.totalTeu));
  const effectiveCostPerCbmUsd =
    breakdown.containerSpec.volumeCbm > 0
      ? effectivePerContainerUsd / breakdown.containerSpec.volumeCbm
      : 0;

  // 4. Incoterms 2020 split & 5-rule comparison matrix
  const incotermSplit = useMemo(
    () => calculateIncotermSplit(incoterm, inputs, breakdown, includedDdUsd),
    [incoterm, inputs, breakdown, includedDdUsd]
  );

  const incotermMatrix = useMemo(
    () => buildIncotermMatrixComparison(inputs, breakdown, includedDdUsd),
    [inputs, breakdown, includedDdUsd]
  );

  const comparisonRows = useMemo(
    () => buildContainerSizeComparison(inputs, activeDmnXml),
    [inputs, activeDmnXml]
  );

  const bunkerSensitivity = useMemo(() => buildBunkerSensitivity(inputs), [inputs]);

  const activeSlaOnTimePct = useMemo(
    () =>
      estimateSlaOnTimeProbability(
        transitDays,
        monteCarloResult?.slaTargetDays ?? monteCarloConfig?.slaTargetDays ?? 45,
        monteCarloResult?.onTimePercentage,
        monteCarloResult,
        monteCarloConfig
      ),
    [transitDays, monteCarloResult, monteCarloConfig]
  );

  const activeCarbon = useMemo(
    () =>
      calculateImoCarbonMetrics({
        polCode: inputs.polCode,
        podCode: inputs.podCode,
        containerSize: inputs.containerSize,
        containerCount: inputs.containerCount,
        transitDays,
        vesselClass,
        fuelType,
        cargoTonnesPerTeu: 11.5,
        reportingYear: 2026,
      }),
    [
      inputs.polCode,
      inputs.podCode,
      inputs.containerSize,
      inputs.containerCount,
      transitDays,
      vesselClass,
      fuelType,
    ]
  );

  const handleSelectTradeLane = useCallback(
    (laneId: string) => {
      const lane = TRADE_LANE_BENCHMARKS.find((l) => l.id === laneId);
      if (!lane) return;
      const match = lookupDmnOceanRate(activeDmnXml, lane.polCode, lane.podCode, inputs.containerSize);
      if (match.matched && match.carrierName) {
        setCarrierName(match.carrierName);
      }
      setTransitDays(match.transitDays ?? lane.defaultTransitDays);

      setInputs((prev) => {
        const spec = FCL_CONTAINER_SPECS[prev.containerSize];
        const nextBase =
          prev.syncBaseRateWithDmn && match.matched && match.baseRateUsd
            ? match.baseRateUsd
            : Math.round(lane.benchmarkBase20DcUsd * spec.oceanRateMultiplier);

        return {
          ...prev,
          polCode: lane.polCode,
          podCode: lane.podCode,
          baseOceanRateUsd: nextBase,
          tradeFactorMtPerTeu: lane.tradeFactorMtPerTeu,
          includeEuEts: lane.isEuLane,
          originThcPerContainerUsd: Math.round(lane.defaultOriginThc20Usd * spec.thcMultiplier),
          destThcPerContainerUsd: Math.round(lane.defaultDestThc20Usd * spec.thcMultiplier),
          fixedBafPerContainerUsd: Math.round(
            prev.vlsfoPricePerMt * lane.tradeFactorMtPerTeu * spec.bafMultiplier
          ),
        };
      });
    },
    [activeDmnXml, inputs.containerSize]
  );

  const handleSelectContainerSize = useCallback(
    (size: FclContainerSize) => {
      setInputs((prev) => {
        if (prev.containerSize === size) return prev;
        const oldSpec = FCL_CONTAINER_SPECS[prev.containerSize];
        const newSpec = FCL_CONTAINER_SPECS[size];
        const match = lookupDmnOceanRate(activeDmnXml, prev.polCode, prev.podCode, size);
        const scaledBase =
          prev.syncBaseRateWithDmn && match.matched && match.baseRateUsd
            ? match.baseRateUsd
            : Math.round(
                (prev.baseOceanRateUsd / oldSpec.oceanRateMultiplier) * newSpec.oceanRateMultiplier
              );
        const lane = findTradeLaneBenchmark(prev.polCode, prev.podCode);
        return {
          ...prev,
          containerSize: size,
          baseOceanRateUsd: scaledBase,
          originThcPerContainerUsd: Math.round(lane.defaultOriginThc20Usd * newSpec.thcMultiplier),
          destThcPerContainerUsd: Math.round(lane.defaultDestThc20Usd * newSpec.thcMultiplier),
          fixedBafPerContainerUsd: Math.round(
            prev.vlsfoPricePerMt * prev.tradeFactorMtPerTeu * newSpec.bafMultiplier
          ),
        };
      });
    },
    [activeDmnXml]
  );

  const handleSelectIncoterm = useCallback((code: Incoterm2020Code) => {
    setIncoterm(code);
    if (code === 'CIF') {
      setInputs((prev) => (prev.includeInsurance ? prev : { ...prev, includeInsurance: true }));
    }
  }, []);

  const handleApplyBunkerPreset = useCallback((presetId: string) => {
    const preset = BUNKER_MARKET_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setInputs((prev) => {
      const spec = FCL_CONTAINER_SPECS[prev.containerSize];
      return {
        ...prev,
        bafMode: 'vlsfo-index',
        vlsfoPricePerMt: preset.vlsfoPricePerMt,
        lowSulphurPerTeuUsd: preset.lowSulphurPerTeu,
        euEtsPerTeuUsd: preset.euEtsPerTeu,
        pssPerContainerUsd: preset.pssPerContainer,
        fixedBafPerContainerUsd: Math.round(
          preset.vlsfoPricePerMt * prev.tradeFactorMtPerTeu * spec.bafMultiplier
        ),
      };
    });
  }, []);

  const handleReset = useCallback(() => {
    const pol = initialOrigin ? extractPortCode(initialOrigin) : 'CNSHA';
    const pod = initialDestination ? extractPortCode(initialDestination) : 'ESBCN';
    const qty = initialContainerCount && initialContainerCount > 0 ? initialContainerCount : 2;
    setInputs(createDefaultFclRateInputs(pol, pod, '40HC', qty, activeDmnXml));
    setDdConfig(createDefaultDdConfig());
    setIncoterm('CIF');
    setVesselClass('NEO_PANAMAX_14K');
    setFuelType('VLSFO');
    setDmnWritebackStatus(null);
  }, [initialOrigin, initialDestination, initialContainerCount, activeDmnXml]);

  // 2. One-click writeback to active DMN Carrier Selection table
  const executeDmnWriteback = useCallback(
    (
      payload: {
        polCode: string;
        podCode: string;
        containerSize: FclContainerSize;
        carrierName: string;
        transitDays: number;
        baseRateUsd: number;
        annotation?: string;
      },
      mode: DmnWritebackMode
    ) => {
      const previousXml = activeDmnXml;
      const result = upsertCarrierSelectionDmnRule(activeDmnXml, {
        ...payload,
        mode,
      });

      if (!result.ok) {
        setDmnWritebackStatus({
          kind: 'error',
          message: result.error || 'Could not update DMN Carrier Selection table.',
        });
        return;
      }

      const description =
        result.mode === 'updated'
          ? `Updated ${payload.polCode}→${payload.podCode} ${payload.containerSize} (${payload.carrierName}, $${payload.baseRateUsd})`
          : `Added ${payload.polCode}→${payload.podCode} ${payload.containerSize} (${payload.carrierName}, $${payload.baseRateUsd})`;

      const savedSnapshot = useWorkspaceStore
        .getState()
        .saveSnapshot('dmn', result.updatedXml, 'FCL Freight Calculator', description);

      setLastUndoXml(previousXml);
      setLastWrittenRuleId(result.ruleId);
      setLocalWrittenDmnXml(result.updatedXml);
      setInputs((prev) => ({ ...prev, syncBaseRateWithDmn: true }));

      // Notify open DMN modeler canvas & live evaluator
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('restore-version', {
            detail: {
              tab: 'dmn',
              version: savedSnapshot,
              skipGuard: true,
              skipSnapshot: true,
              silent: true,
              openDecisionId: result.decisionId,
            },
          })
        );
        window.dispatchEvent(
          new CustomEvent('dmn-rule-written', {
            detail: {
              decisionId: result.decisionId,
              tableName: result.tableName,
              ruleNumber: result.ruleNumber,
              polCode: payload.polCode,
              podCode: payload.podCode,
              containerSize: payload.containerSize,
            },
          })
        );
      }

      onDmnXmlUpdated?.(result.updatedXml, savedSnapshot);

      const baseMsg = result.createdTable
        ? `Created ${result.tableName} table & added Rule #${result.ruleNumber}`
        : result.mode === 'updated'
        ? `Updated Rule #${result.ruleNumber} in ${result.tableName}`
        : `Added Rule #${result.ruleNumber} to ${result.tableName}`;

      setDmnWritebackStatus({
        kind: 'success',
        message: result.hitPolicyAdjusted ? `${baseMsg} (hit policy set to FIRST)` : baseMsg,
        decisionId: result.decisionId,
        canUndo: true,
      });
    },
    [activeDmnXml, onDmnXmlUpdated]
  );

  const defaultRuleAnnotation = useMemo(() => {
    return `${incoterm} · All-in ${formatUsd(effectiveTotalLandedUsd)} (${formatUsd(
      effectiveCostPerTeuUsd
    )}/TEU)`;
  }, [incoterm, effectiveTotalLandedUsd, effectiveCostPerTeuUsd]);

  const handlePushToDmnTable = useCallback(
    (mode: DmnWritebackMode = 'append-new') => {
      const cleanCarrier = carrierName.trim() || 'MSC';
      const cleanTransit = Math.max(1, Math.round(transitDays || activeLane.defaultTransitDays));
      executeDmnWriteback(
        {
          polCode: inputs.polCode,
          podCode: inputs.podCode,
          containerSize: inputs.containerSize,
          carrierName: cleanCarrier,
          transitDays: cleanTransit,
          baseRateUsd: inputs.baseOceanRateUsd,
          annotation: ruleAnnotation.trim() || defaultRuleAnnotation,
        },
        mode
      );
    },
    [
      carrierName,
      transitDays,
      activeLane.defaultTransitDays,
      inputs.polCode,
      inputs.podCode,
      inputs.containerSize,
      inputs.baseOceanRateUsd,
      ruleAnnotation,
      defaultRuleAnnotation,
      executeDmnWriteback,
    ]
  );

  const handlePushSavedQuoteToDmn = useCallback(
    (quote: SavedFreightQuote) => {
      executeDmnWriteback(
        {
          polCode: quote.polCode,
          podCode: quote.podCode,
          containerSize: quote.containerSize,
          carrierName: quote.carrierName,
          transitDays: quote.transitDays,
          baseRateUsd: quote.baseOceanPerBox,
          annotation: `${quote.incoterm} · All-in ${formatUsd(quote.totalLandedUsd)} (${formatUsd(
            quote.costPerTeuUsd
          )}/TEU · ${quote.slaOnTimePct.toFixed(0)}% SLA)`,
        },
        'append-new'
      );
    },
    [executeDmnWriteback]
  );

  const handleUndoLastDmnWriteback = useCallback(() => {
    if (!lastUndoXml) return;
    const restoredSnapshot = useWorkspaceStore
      .getState()
      .saveSnapshot('dmn', lastUndoXml, 'FCL Freight Calculator', 'Reverted last FCL quote rule writeback');
    setLocalWrittenDmnXml(lastUndoXml);
    setLastUndoXml(null);
    setLastWrittenRuleId(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('restore-version', {
          detail: {
            tab: 'dmn',
            version: restoredSnapshot,
            skipGuard: true,
            skipSnapshot: true,
            silent: true,
          },
        })
      );
    }
    onDmnXmlUpdated?.(lastUndoXml, restoredSnapshot);
    setDmnWritebackStatus({
      kind: 'success',
      message: 'Reverted last DMN rule writeback.',
      canUndo: false,
    });
  }, [lastUndoXml, onDmnXmlUpdated]);

  const handleOpenDmnEditor = useCallback(
    (decisionId?: string) => {
      if (typeof window === 'undefined') return;
      const targetId = decisionId || carrierSelectionSnapshot.decisionId || undefined;
      window.dispatchEvent(
        new CustomEvent('navigate-to-tab', {
          detail: { tab: 'dmn', decisionId: targetId },
        })
      );
    },
    [carrierSelectionSnapshot.decisionId]
  );

  // 3. Multi-Carrier & Multi-Lane Quote Comparison Handlers
  const handleSaveCurrentQuote = useCallback(() => {
    const cleanCarrier = carrierName.trim() || dmnMatch.carrierName || 'Carrier';
    const nextQuote: SavedFreightQuote = {
      id: `quote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `${cleanCarrier} · ${inputs.polCode} → ${inputs.podCode}`,
      polCode: inputs.polCode,
      podCode: inputs.podCode,
      carrierName: cleanCarrier,
      containerSize: inputs.containerSize,
      containerCount: inputs.containerCount,
      totalTeu: breakdown.totalTeu,
      baseOceanPerBox: breakdown.baseOceanPerContainer,
      bunkerPerBox: breakdown.totalBunkerAndFuelPerContainer,
      totalLandedUsd: effectiveTotalLandedUsd,
      costPerTeuUsd: effectiveCostPerTeuUsd,
      transitDays,
      slaOnTimePct: activeSlaOnTimePct,
      p90DdExposureUsd: ddRisk.exposures.p90.ddTotalShipmentUsd,
      incoterm,
      vesselClass,
      fuelType,
      cargoTonnesPerTeu: 11.5,
      savedAt: Date.now(),
    };

    setSavedQuotes((prev) => {
      const updated = [nextQuote, ...prev].slice(0, 6);
      persistSavedFreightQuotes(updated);
      return updated;
    });
    setSavedQuoteToast(true);
    setTimeout(() => setSavedQuoteToast(false), 2000);
  }, [
    carrierName,
    dmnMatch.carrierName,
    inputs.polCode,
    inputs.podCode,
    inputs.containerSize,
    inputs.containerCount,
    breakdown.totalTeu,
    breakdown.baseOceanPerContainer,
    breakdown.totalBunkerAndFuelPerContainer,
    effectiveTotalLandedUsd,
    effectiveCostPerTeuUsd,
    transitDays,
    activeSlaOnTimePct,
    ddRisk.exposures.p90.ddTotalShipmentUsd,
    incoterm,
    vesselClass,
    fuelType,
  ]);

  const handleLoadSampleBenchmarks = useCallback(() => {
    const samples = createSampleCarrierBenchmarkQuotes();
    setSavedQuotes((prev) => {
      const existingIds = new Set(prev.map((q) => q.id));
      const merged = [...prev, ...samples.filter((s) => !existingIds.has(s.id))].slice(0, 6);
      persistSavedFreightQuotes(merged);
      return merged;
    });
  }, []);

  const handleRemoveSavedQuote = useCallback((id: string) => {
    setSavedQuotes((prev) => {
      const updated = prev.filter((q) => q.id !== id);
      persistSavedFreightQuotes(updated);
      return updated;
    });
  }, []);

  const handleUpdateQuoteCarbon = useCallback(
    (quoteId: string, updates: { vesselClass?: ImoVesselClassId; fuelType?: ImoFuelTypeId }) => {
      setSavedQuotes((prev) => {
        const updated = prev.map((q) => (q.id === quoteId ? { ...q, ...updates } : q));
        persistSavedFreightQuotes(updated);
        return updated;
      });
    },
    []
  );

  const handleLoadSavedQuote = useCallback((quote: SavedFreightQuote) => {
    const lane = findTradeLaneBenchmark(quote.polCode, quote.podCode);
    const spec = FCL_CONTAINER_SPECS[quote.containerSize];
    const defProfile = getDefaultCarrierCarbonProfile(quote.carrierName);
    setCarrierName(quote.carrierName);
    setTransitDays(quote.transitDays);
    setIncoterm(quote.incoterm);
    setVesselClass(quote.vesselClass ?? defProfile.vesselClass);
    setFuelType(quote.fuelType ?? defProfile.fuelType);
    setInputs((prev) => ({
      ...prev,
      polCode: quote.polCode,
      podCode: quote.podCode,
      containerSize: quote.containerSize,
      containerCount: quote.containerCount,
      syncBaseRateWithDmn: false,
      baseOceanRateUsd: quote.baseOceanPerBox,
      tradeFactorMtPerTeu: lane.tradeFactorMtPerTeu,
      includeEuEts: lane.isEuLane,
      originThcPerContainerUsd: Math.round(lane.defaultOriginThc20Usd * spec.thcMultiplier),
      destThcPerContainerUsd: Math.round(lane.defaultDestThc20Usd * spec.thcMultiplier),
    }));
  }, []);

  const handleExportCsv = useCallback(() => {
    const csv = buildFreightQuoteCsv(inputs, breakdown, dmnMatch);
    const extraLines = [
      `Incoterm 2020,${incoterm} (${incotermSplit.spec.name})`,
      `Seller Responsibility (USD),${incotermSplit.sellerTotalUsd}`,
      `Buyer Responsibility (USD),${incotermSplit.buyerTotalUsd}`,
      `Carrier,${carrierName}`,
      `Est. Transit Days,${transitDays}`,
      `IMO Vessel Class,${activeCarbon.vesselSpec.label}`,
      `IMO Marine Fuel,${activeCarbon.fuelSpec.label}`,
      `IMO CII Rating (2026),Grade ${activeCarbon.ciiRating} (${activeCarbon.attainedCii} vs ${activeCarbon.requiredCii} gCO2/dwt-nm)`,
      `IMO EEOI (gCO2/tonne-nm),${activeCarbon.eeoiGCo2PerTonneNm}`,
      `Shipment CO2 Emissions (tCO2),${activeCarbon.totalCo2Tonnes}`,
      `Carbon Intensity (kgCO2/TEU),${activeCarbon.co2KgPerTeu}`,
      `P90 D&D Exposure (USD),${ddRisk.exposures.p90.ddTotalShipmentUsd}`,
      `Risk-Adjusted Landed Cost (USD),${effectiveTotalLandedUsd}`,
    ].join('\n');
    const blob = new Blob([`${csv}\n${extraLines}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fcl-landed-cost-${inputs.polCode}-${inputs.podCode}-${inputs.containerSize}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    inputs,
    breakdown,
    dmnMatch,
    incoterm,
    incotermSplit,
    carrierName,
    transitDays,
    activeCarbon,
    ddRisk.exposures.p90.ddTotalShipmentUsd,
    effectiveTotalLandedUsd,
  ]);

  const handleCopySummary = useCallback(() => {
    const summary = [
      `FCL Ocean Landed Cost Quote (${inputs.polCode} -> ${inputs.podCode}) · ${incoterm}`,
      `Equipment: ${inputs.containerCount} x ${inputs.containerSize} (${breakdown.totalTeu} TEU) | Carrier: ${carrierName} (${transitDays}d)`,
      `Base Ocean: ${formatUsd(breakdown.baseOceanPerContainer)}/box | BAF & Fuel: ${formatUsd(breakdown.totalBunkerAndFuelPerContainer)}/box`,
      `IMO Carbon (${activeCarbon.fuelSpec.shortLabel}, ${activeCarbon.vesselSpec.shortLabel}): CII Grade ${activeCarbon.ciiRating} (${activeCarbon.attainedCii}/${activeCarbon.requiredCii} gCO2/dwt-nm) | EEOI ${activeCarbon.eeoiGCo2PerTonneNm} g/t-nm | ${activeCarbon.co2KgPerTeu} kgCO2/TEU (${activeCarbon.totalCo2Tonnes} tCO2)`,
      `Incoterm Split (${incoterm}): Seller ${formatUsd(incotermSplit.sellerTotalUsd)} (${incotermSplit.sellerSharePct.toFixed(0)}%) | Buyer ${formatUsd(incotermSplit.buyerTotalUsd)} (${incotermSplit.buyerSharePct.toFixed(0)}%)`,
      `P90 D&D Risk Exposure: +${formatUsd(ddRisk.exposures.p90.ddTotalShipmentUsd)} (${ddRisk.exposures.p90.chargeableDays}d over ${ddConfig.freeDays}d free time)`,
      `Total Landed Cost: ${formatUsd(effectiveTotalLandedUsd)} (${formatUsd(effectiveCostPerTeuUsd)}/TEU)`,
    ].join('\n');
    navigator.clipboard?.writeText(summary).catch(() => {});
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  }, [
    inputs,
    incoterm,
    breakdown,
    carrierName,
    transitDays,
    activeCarbon,
    incotermSplit,
    ddRisk.exposures.p90,
    ddConfig.freeDays,
    effectiveTotalLandedUsd,
    effectiveCostPerTeuUsd,
  ]);

  const handleApplyToSim = useCallback(() => {
    if (!onApplyToSimulation) return;
    onApplyToSimulation({
      originLabel: activeLane.polLabel,
      destinationLabel: activeLane.podLabel,
      containerCount: inputs.containerCount,
      containerSize: inputs.containerSize,
      totalLandedUsd: effectiveTotalLandedUsd,
      costPerTeuUsd: effectiveCostPerTeuUsd,
      transitDays,
    });
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 2500);
  }, [
    onApplyToSimulation,
    activeLane,
    inputs.containerCount,
    inputs.containerSize,
    effectiveTotalLandedUsd,
    effectiveCostPerTeuUsd,
    transitDays,
  ]);

  const currentLaneId = `${inputs.polCode}-${inputs.podCode}`;
  const laneExistsInList = TRADE_LANE_BENCHMARKS.some((l) => l.id === currentLaneId);
  const exactDmnRuleMatched = dmnMatch.matched && !dmnMatch.scaledFromOtherSize;

  return (
    <section
      id="fcl-freight-rate-widget"
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col ${className}`}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Ship className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              FCL Ocean Freight &amp; Landed Cost Calculator
            </h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              {inputs.polCode} to {inputs.podCode}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {dmnMatch.matched
                ? `${carrierName || dmnMatch.carrierName || 'DMN Rule'} (Rule #${dmnMatch.ruleNumber}${
                    dmnMatch.scaledFromOtherSize ? `, scaled from ${dmnMatch.matchedContainerSize}` : ''
                  })`
                : `${carrierName} · Benchmark`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{transitDays}d transit</span>
            <span aria-hidden="true">·</span>
            <span>Incoterm {incoterm}</span>
            <span aria-hidden="true">·</span>
            <span>{activeSlaOnTimePct.toFixed(0)}% SLA</span>
            <span aria-hidden="true">·</span>
            <span>
              IMO CII {activeCarbon.ciiRating} ({activeCarbon.co2KgPerTeu} kgCO₂/TEU)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            id="fcl-header-push-dmn-btn"
            type="button"
            onClick={() => handlePushToDmnTable('append-new')}
            title="Append this finalized FCL lane quote as a new rule in the active DMN Carrier Selection table"
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <DatabaseZap className="w-3.5 h-3.5" />
            <span>Push to DMN</span>
          </button>

          <button
            id="fcl-rate-save-quote-btn"
            type="button"
            onClick={handleSaveCurrentQuote}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {savedQuoteToast ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Save Quote</span>
              </>
            )}
          </button>

          <button
            id="fcl-rate-copy-btn"
            type="button"
            onClick={handleCopySummary}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            id="fcl-rate-export-csv-btn"
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            id="fcl-rate-reset-btn"
            type="button"
            onClick={handleReset}
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            title="Reset freight calculator defaults"
            aria-label="Reset freight calculator defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div
        className={`grid ${
          compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
        } divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60`}
      >
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {ddConfig.includeInLandedCost ? 'Risk-Adjusted Landed' : 'Total Landed Cost'}
          </div>
          <div
            id="fcl-total-landed-cost"
            className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums"
          >
            {formatUsd(effectiveTotalLandedUsd)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {breakdown.containerCount} × {breakdown.containerSpec.code} · {breakdown.totalTeu} TEU
            {includedDdUsd > 0 ? ` · incl. ${ddConfig.selectedPercentile.toUpperCase()} D&D` : ''}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">All-In / Container</div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatUsd(effectivePerContainerUsd)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatUsd(effectiveCostPerTeuUsd)}/TEU · {formatUsd(effectiveCostPerCbmUsd, 2)}/CBM
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {ddConfig.selectedPercentile.toUpperCase()} D&amp;D Risk Exposure
          </div>
          <div
            id="fcl-dd-risk-kpi"
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              ddRisk.activeExposure.ddTotalShipmentUsd > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {ddRisk.activeExposure.ddTotalShipmentUsd > 0
              ? `+${formatUsd(ddRisk.activeExposure.ddTotalShipmentUsd)}`
              : '$0'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {ddRisk.activeExposure.chargeableDays}d over {ddConfig.freeDays}d free ·{' '}
            {ddRisk.source === 'monte-carlo-live' ? 'Live MC' : 'Est.'}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Incoterm {incoterm} Split
          </div>
          <div className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-400 font-mono tabular-nums">
            {incotermSplit.sellerSharePct.toFixed(0)}% / {incotermSplit.buyerSharePct.toFixed(0)}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Seller {formatUsd(incotermSplit.sellerTotalUsd)} · Buyer{' '}
            {formatUsd(incotermSplit.buyerTotalUsd)}
          </div>
        </div>
      </div>

      {/* Main Content Body */}
      <div
        className={`grid ${
          compact ? 'grid-cols-1 divide-y' : 'grid-cols-1 lg:grid-cols-12 lg:divide-x divide-y lg:divide-y-0'
        } divide-slate-200 dark:divide-slate-800`}
      >
        {/* Left Column: Trade Lane, Carrier, Incoterms, Container Size & Bunker Controls */}
        <div className={`${compact ? '' : 'lg:col-span-5'} p-5 space-y-5`}>
          {/* Trade Lane, Carrier & Container Count */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Anchor className="w-3.5 h-3.5 text-slate-500" />
                <span>Trade Lane, Carrier &amp; Equipment</span>
              </span>
              {dmnMatch.matched && (
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      syncBaseRateWithDmn: !prev.syncBaseRateWithDmn,
                      baseOceanRateUsd:
                        !prev.syncBaseRateWithDmn && dmnMatch.baseRateUsd
                          ? dmnMatch.baseRateUsd
                          : prev.baseOceanRateUsd,
                    }))
                  }
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{inputs.syncBaseRateWithDmn ? 'DMN Synced' : 'Resync DMN'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="fcl-trade-lane-select"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Port Pair (POL → POD)
                </label>
                <select
                  id="fcl-trade-lane-select"
                  value={laneExistsInList ? currentLaneId : TRADE_LANE_BENCHMARKS[0].id}
                  onChange={(e) => handleSelectTradeLane(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {TRADE_LANE_BENCHMARKS.map((lane) => (
                    <option key={lane.id} value={lane.id}>
                      {lane.polLabel} → {lane.podLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="fcl-container-count-input"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Containers
                </label>
                <input
                  id="fcl-container-count-input"
                  type="number"
                  min={1}
                  max={500}
                  value={inputs.containerCount}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      containerCount: Math.max(1, parseInt(e.target.value, 10) || 1),
                    }))
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Carrier & Transit Time */}
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label
                  htmlFor="fcl-carrier-name-input"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Ocean Carrier
                </label>
                <input
                  id="fcl-carrier-name-input"
                  list="fcl-major-carriers-list"
                  type="text"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  placeholder="e.g. MSC, Maersk, CMA CGM"
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="fcl-major-carriers-list">
                  {MAJOR_OCEAN_CARRIERS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label
                  htmlFor="fcl-transit-days-input"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Transit (d)
                </label>
                <input
                  id="fcl-transit-days-input"
                  type="number"
                  min={1}
                  max={90}
                  value={transitDays}
                  onChange={(e) => setTransitDays(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* IMO Vessel Class & Marine Fuel (EEOI / CII) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="fcl-vessel-class-select"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Vessel Class (IMO CII)
                </label>
                <select
                  id="fcl-vessel-class-select"
                  value={vesselClass}
                  onChange={(e) => setVesselClass(e.target.value as ImoVesselClassId)}
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {IMO_VESSEL_ORDER.map((vId) => (
                    <option key={vId} value={vId}>
                      {IMO_VESSEL_SPECS[vId].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="fcl-marine-fuel-select"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Marine Fuel (EEOI)
                </label>
                <select
                  id="fcl-marine-fuel-select"
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as ImoFuelTypeId)}
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {IMO_FUEL_ORDER.map((fId) => (
                    <option key={fId} value={fId}>
                      {IMO_FUEL_SPECS[fId].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Container Size Segmented Selector */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-slate-600 dark:text-slate-400">Container Size</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {breakdown.containerSpec.teu} TEU · {breakdown.containerSpec.volumeCbm} CBM · max{' '}
                  {(breakdown.containerSpec.maxPayloadKg / 1000).toFixed(1)}t
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {FCL_CONTAINER_ORDER.map((size) => {
                  const spec = FCL_CONTAINER_SPECS[size];
                  const active = inputs.containerSize === size;
                  return (
                    <button
                      key={size}
                      id={`fcl-size-${size.toLowerCase()}-btn`}
                      type="button"
                      onClick={() => handleSelectContainerSize(size)}
                      className={`py-1.5 px-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                      title={spec.name}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Base Ocean Freight Rate + One-Click DMN Writeback */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="fcl-base-ocean-input"
                  className="text-xs text-slate-600 dark:text-slate-400"
                >
                  Base Ocean Freight (USD / container)
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {inputs.syncBaseRateWithDmn && dmnMatch.matched ? 'Auto from DMN' : 'Custom rate'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="fcl-base-ocean-input"
                  type="number"
                  min={0}
                  step={50}
                  value={inputs.baseOceanRateUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      syncBaseRateWithDmn: false,
                      baseOceanRateUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  id="fcl-push-dmn-rule-btn"
                  type="button"
                  onClick={() => handlePushToDmnTable('append-new')}
                  title="Append POL, POD, Container Size, Carrier, Transit Time & Base Rate as a new rule in the active DMN Carrier Selection table"
                  className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add DMN Rule</span>
                </button>
              </div>

              {dmnWritebackStatus && (
                <div
                  id="fcl-dmn-writeback-status"
                  className={`flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-2 rounded-md border ${
                    dmnWritebackStatus.kind === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {dmnWritebackStatus.kind === 'success' ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate font-medium">{dmnWritebackStatus.message}</span>
                  </div>
                  {dmnWritebackStatus.kind === 'success' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {dmnWritebackStatus.canUndo && lastUndoXml && (
                        <button
                          type="button"
                          onClick={handleUndoLastDmnWriteback}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold underline hover:opacity-80 cursor-pointer whitespace-nowrap"
                        >
                          <Undo2 className="w-3 h-3" />
                          <span>Undo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenDmnEditor(dmnWritebackStatus.decisionId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold underline hover:opacity-80 cursor-pointer whitespace-nowrap"
                      >
                        <span>Open DMN</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Incoterms 2020 Selector */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-slate-500" />
                  <span>Incoterms 2020</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {INCOTERMS_2020_SPECS[incoterm].name}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {INCOTERMS_2020_ORDER.map((code) => {
                  const active = incoterm === code;
                  return (
                    <button
                      key={code}
                      id={`fcl-incoterm-${code.toLowerCase()}-btn`}
                      type="button"
                      onClick={() => handleSelectIncoterm(code)}
                      title={INCOTERMS_2020_SPECS[code].shortRule}
                      className={`py-1.5 px-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bunker Adjustment Factor (BAF) & Fuel Compliance */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Fuel className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Bunker Adjustment (BAF)</span>
              </span>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                {(
                  [
                    { id: 'vlsfo-index', label: 'VLSFO Index' },
                    { id: 'fixed-usd', label: 'Fixed $' },
                    { id: 'percent-base', label: '% Base' },
                  ] as Array<{ id: BafCalculationMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setInputs((prev) => ({ ...prev, bafMode: mode.id }))}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      inputs.bafMode === mode.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Market Fuel Presets */}
            <div className="flex flex-wrap gap-1.5">
              {BUNKER_MARKET_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyBunkerPreset(preset.id)}
                  title={preset.description}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:border-amber-400 hover:text-amber-800 dark:hover:text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {inputs.bafMode === 'vlsfo-index' ? (
              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="fcl-vlsfo-slider"
                      className="text-slate-600 dark:text-slate-400"
                    >
                      VLSFO 0.5% Bunker Price ($/MT)
                    </label>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      ${inputs.vlsfoPricePerMt}/MT
                    </span>
                  </div>
                  <input
                    id="fcl-vlsfo-slider"
                    type="range"
                    min={350}
                    max={1100}
                    step={10}
                    value={inputs.vlsfoPricePerMt}
                    onChange={(e) =>
                      setInputs((prev) => ({
                        ...prev,
                        vlsfoPricePerMt: parseInt(e.target.value, 10),
                      }))
                    }
                    className="w-full accent-amber-600 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="fcl-trade-factor-input"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Trade Factor (MT/TEU)
                    </label>
                    <input
                      id="fcl-trade-factor-input"
                      type="number"
                      min={0.1}
                      max={1.5}
                      step={0.02}
                      value={inputs.tradeFactorMtPerTeu}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          tradeFactorMtPerTeu: Math.max(0.05, parseFloat(e.target.value) || 0.1),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="fcl-lss-input"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Low Sulphur LSS ($/TEU)
                    </label>
                    <input
                      id="fcl-lss-input"
                      type="number"
                      min={0}
                      step={5}
                      value={inputs.lowSulphurPerTeuUsd}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          lowSulphurPerTeuUsd: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            ) : inputs.bafMode === 'fixed-usd' ? (
              <div>
                <label
                  htmlFor="fcl-fixed-baf-input"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Fixed BAF (USD / container)
                </label>
                <input
                  id="fcl-fixed-baf-input"
                  type="number"
                  min={0}
                  step={25}
                  value={inputs.fixedBafPerContainerUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      fixedBafPerContainerUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="fcl-percent-baf-input"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  BAF Percentage (% of Base Ocean Freight)
                </label>
                <input
                  id="fcl-percent-baf-input"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={inputs.bafPercentOfBase}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      bafPercentOfBase: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {/* EU ETS Carbon Compliance Toggle */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.includeEuEts}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, includeEuEts: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Include EU ETS Carbon Surcharge</span>
              </label>
              {inputs.includeEuEts && (
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500">$/TEU</span>
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={inputs.euEtsPerTeuUsd}
                    onChange={(e) =>
                      setInputs((prev) => ({
                        ...prev,
                        euEtsPerTeuUsd: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Surcharges, Terminal Handling, Customs & Insurance */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              <span>Port, Surcharges &amp; Local Costs</span>
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  CAF (% Base)
                </label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={inputs.cafPercent}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      cafPercent: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  PSS / Congestion ($/box)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={inputs.pssPerContainerUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      pssPerContainerUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Origin THC ($/box)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={inputs.originThcPerContainerUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      originThcPerContainerUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Dest THC ($/box)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={inputs.destThcPerContainerUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      destThcPerContainerUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Inland Drayage ($/box)
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={inputs.inlandDrayagePerContainerUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      inlandDrayagePerContainerUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Customs &amp; Docs ($/ship)
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={inputs.docAndCustomsFlatUsd}
                  onChange={(e) =>
                    setInputs((prev) => ({
                      ...prev,
                      docAndCustomsFlatUsd: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Cargo Insurance Toggle */}
            <div className="pt-1 space-y-2">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.includeInsurance}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, includeInsurance: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Include Marine Cargo Insurance ({incoterm === 'CIF' ? 'Required for CIF' : 'Optional'})</span>
              </label>

              {inputs.includeInsurance && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Cargo Value (USD)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={inputs.declaredCargoValueUsd}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          declaredCargoValueUsd: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Premium Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      step={0.05}
                      value={inputs.insuranceRatePercent}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          insuranceRatePercent: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Cost Composition & Analytical Sub-views */}
        <div className={`${compact ? '' : 'lg:col-span-7'} p-5 flex flex-col gap-5`}>
          {/* Cost Composition Stacked Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Landed Cost Composition
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {formatUsd(effectiveTotalLandedUsd)}
              </span>
            </div>

            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              {(['ocean', 'bunker', 'port', 'inland', 'customs', 'dd'] as const).map((cat) => {
                const amt = cat === 'dd' ? includedDdUsd : breakdown.categoryTotals[cat];
                const pct = effectiveTotalLandedUsd > 0 ? (amt / effectiveTotalLandedUsd) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat}
                    className={`${CATEGORY_COLORS[cat]} h-full transition-all duration-200`}
                    style={{ width: `${pct}%` }}
                    title={`${CATEGORY_LABELS[cat]}: ${formatUsd(amt)} (${pct.toFixed(1)}%)`}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              {(['ocean', 'bunker', 'port', 'inland', 'customs', 'dd'] as const).map((cat) => {
                const amt = cat === 'dd' ? includedDdUsd : breakdown.categoryTotals[cat];
                const pct = effectiveTotalLandedUsd > 0 ? (amt / effectiveTotalLandedUsd) * 100 : 0;
                if (amt <= 0) return null;
                return (
                  <span key={cat} className="inline-flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-xs ${CATEGORY_COLORS[cat]}`} />
                    <span>{CATEGORY_LABELS[cat]}</span>
                    <span className="font-mono text-slate-900 dark:text-slate-200">
                      {pct.toFixed(0)}%
                    </span>
                  </span>
                );
              })}
            </div>
          </div>

          {/* Sub-view Navigation & Simulation Sync */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'ledger', label: 'Cost Ledger' },
                  {
                    id: 'dmn-sync',
                    label: carrierSelectionSnapshot.tableFound
                      ? `DMN Rules (${carrierSelectionSnapshot.rules.length})`
                      : 'DMN Writeback',
                  },
                  { id: 'incoterms', label: `Incoterms (${incoterm})` },
                  { id: 'dd-risk', label: 'D&D Risk' },
                  {
                    id: 'quotes',
                    label:
                      savedQuotes.length > 0
                        ? `Rate Matrix (${Math.min(3, savedQuotes.length)}/3)`
                        : 'Rate Matrix',
                  },
                  { id: 'compare', label: 'Sizes' },
                  { id: 'bunker', label: 'Bunker' },
                ] as Array<{ id: SubViewId; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  id={`fcl-subtab-${tab.id}-btn`}
                  type="button"
                  onClick={() => setActiveSubView(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubView === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {onApplyToSimulation && (
              <button
                id="fcl-apply-to-sim-btn"
                type="button"
                onClick={handleApplyToSim}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {appliedToast ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Applied</span>
                  </>
                ) : (
                  <>
                    <span>Apply to Sim</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>

          {/* Sub-view 1: Itemized Cost Ledger with live Incoterms 2020 Seller/Buyer split & Transfer-of-Risk Milestone */}
          {activeSubView === 'ledger' && (
            <div className="space-y-4">
              {/* Incoterms 2020 Responsibility & Transfer-of-Risk Strip */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/60 dark:bg-slate-900/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {incotermSplit.spec.code} · {incotermSplit.spec.name}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {incotermSplit.spec.riskTransferMilestone}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md shrink-0">
                    {INCOTERMS_2020_ORDER.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleSelectIncoterm(code)}
                        className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                          incoterm === code
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Seller vs Buyer Split Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-semibold text-blue-700 dark:text-blue-400 font-mono">
                      Seller {formatUsd(incotermSplit.sellerTotalUsd)} ({incotermSplit.sellerSharePct.toFixed(0)}%)
                    </span>
                    <span className="font-semibold text-teal-700 dark:text-teal-400 font-mono">
                      Buyer {formatUsd(incotermSplit.buyerTotalUsd)} ({incotermSplit.buyerSharePct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                    {incotermSplit.sellerSharePct > 0 && (
                      <div
                        className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-200"
                        style={{ width: `${incotermSplit.sellerSharePct}%` }}
                      />
                    )}
                    {incotermSplit.buyerSharePct > 0 && (
                      <div
                        className="bg-teal-600 dark:bg-teal-500 h-full transition-all duration-200"
                        style={{ width: `${incotermSplit.buyerSharePct}%` }}
                      />
                    )}
                  </div>
                </div>

                {/* 4-Stage Transfer-of-Risk & Cost Milestone Strip */}
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { idx: 0, label: 'Origin Factory' },
                    { idx: 1, label: `On Board ${inputs.polCode}` },
                    { idx: 2, label: `Arrival ${inputs.podCode}` },
                    { idx: 3, label: 'Named Place' },
                  ].map((stage) => {
                    const isRiskPoint = stage.idx === incotermSplit.spec.riskTransferStageIndex;
                    const isCostOnlyPoint =
                      stage.idx === incotermSplit.spec.costTransferStageIndex &&
                      incotermSplit.spec.costTransferStageIndex !== incotermSplit.spec.riskTransferStageIndex;
                    const isSellerRisk = stage.idx < incotermSplit.spec.riskTransferStageIndex;
                    return (
                      <div
                        key={stage.idx}
                        className={`px-2 py-1.5 rounded-md border text-center transition-colors ${
                          isRiskPoint
                            ? 'border-amber-400 dark:border-amber-500/80 bg-amber-50/80 dark:bg-amber-950/30'
                            : isCostOnlyPoint
                            ? 'border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/30'
                            : isSellerRisk
                            ? 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60'
                            : 'border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-slate-900/30'
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {stage.label}
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 truncate ${
                            isRiskPoint
                              ? 'text-amber-800 dark:text-amber-300 font-semibold'
                              : isCostOnlyPoint
                              ? 'text-blue-700 dark:text-blue-300 font-semibold'
                              : isSellerRisk
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {isRiskPoint
                            ? 'Risk Transfers'
                            : isCostOnlyPoint
                            ? 'Cost Transfers'
                            : isSellerRisk
                            ? 'Seller Risk'
                            : 'Buyer Risk'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ledger Party Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Itemized Landed Cost Ledger ({incoterm})
                </div>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(
                    [
                      { id: 'all', label: `All (${incotermSplit.lines.length})` },
                      {
                        id: 'seller',
                        label: `Seller (${incotermSplit.lines.filter((l) => l.responsibleParty === 'seller').length})`,
                      },
                      {
                        id: 'buyer',
                        label: `Buyer (${incotermSplit.lines.filter((l) => l.responsibleParty === 'buyer').length})`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      id={`fcl-ledger-filter-${opt.id}-btn`}
                      type="button"
                      onClick={() => setLedgerPartyFilter(opt.id)}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        ledgerPartyFilter === opt.id
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Itemized Ledger Table with Seller/Buyer Party Column & Chronological Risk Handoff Row */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                      <th className="py-2 pr-3 font-medium">Component</th>
                      <th className="py-2 px-2 font-medium w-16">Party</th>
                      <th className="py-2 px-2 font-medium text-right">Per Box</th>
                      <th className="py-2 px-2 font-medium text-right">Shipment</th>
                      <th className="py-2 pl-2 font-medium text-right w-14">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {ledgerPartyFilter === 'all' && incotermSplit.riskTransferInsertIndex === 0 && (
                      <tr className="bg-amber-50/70 dark:bg-amber-950/25">
                        <td colSpan={5} className="py-2 px-2.5">
                          <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Transfer of Risk ({incoterm}): {incotermSplit.spec.riskTransferMilestone}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}

                    {incotermSplit.lines
                      .filter(
                        (line) =>
                          ledgerPartyFilter === 'all' || line.responsibleParty === ledgerPartyFilter
                      )
                      .map((line, idx) => {
                        const showRiskDividerAfter =
                          ledgerPartyFilter === 'all' &&
                          incotermSplit.riskTransferInsertIndex > 0 &&
                          idx + 1 === incotermSplit.riskTransferInsertIndex;
                        const isDd = line.id === 'dd-exposure';
                        return (
                          <React.Fragment key={line.id}>
                            <tr
                              className={
                                isDd
                                  ? 'bg-rose-50/50 dark:bg-rose-950/20'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors'
                              }
                            >
                              <td className="py-2.5 pr-3">
                                <div
                                  className={`font-medium ${
                                    isDd
                                      ? 'text-rose-900 dark:text-rose-200'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {line.label}
                                </div>
                                <div
                                  className={`text-[11px] ${
                                    isDd
                                      ? 'text-rose-700/80 dark:text-rose-300/80'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {line.note}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <span
                                  className={`text-xs font-semibold ${
                                    line.responsibleParty === 'seller'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-teal-700 dark:text-teal-400'
                                  }`}
                                >
                                  {line.responsibleParty === 'seller' ? 'Seller' : 'Buyer'}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatUsd(line.perContainerUsd)}
                              </td>
                              <td
                                className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                  isDd
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {formatUsd(line.amountUsd)}
                              </td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {line.sharePercent.toFixed(1)}%
                              </td>
                            </tr>
                            {showRiskDividerAfter && (
                              <tr className="bg-amber-50/70 dark:bg-amber-950/25">
                                <td colSpan={5} className="py-2 px-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                    <span className="inline-flex items-center gap-1.5">
                                      <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        Transfer of Risk ({incoterm}):{' '}
                                        {incoterm === 'FOB' || incoterm === 'CIF'
                                          ? `On board vessel at ${inputs.polCode}`
                                          : `Named destination (${inputs.podCode} area)`}
                                      </span>
                                    </span>
                                    {incoterm === 'CIF' && (
                                      <span className="font-normal text-amber-900/90 dark:text-amber-200/90">
                                        Seller still pays freight &amp; insurance to {inputs.podCode}
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 dark:border-slate-700">
                    <tr className="text-blue-700 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/15">
                      <td className="py-2 pr-3 font-medium" colSpan={2}>
                        Seller Responsibility ({incoterm})
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(incotermSplit.sellerPerContainerUsd)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatUsd(incotermSplit.sellerTotalUsd)}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {incotermSplit.sellerSharePct.toFixed(0)}%
                      </td>
                    </tr>
                    <tr className="text-teal-700 dark:text-teal-400 bg-teal-50/30 dark:bg-teal-950/15 border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2 pr-3 font-medium" colSpan={2}>
                        Buyer Responsibility ({incoterm})
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(incotermSplit.buyerPerContainerUsd)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatUsd(incotermSplit.buyerTotalUsd)}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {incotermSplit.buyerSharePct.toFixed(0)}%
                      </td>
                    </tr>
                    <tr className="border-t border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-slate-100">
                      <td className="py-2.5 pr-3" colSpan={2}>
                        {includedDdUsd > 0
                          ? `Risk-Adjusted Landed Cost (${incoterm})`
                          : `Total Landed Ocean Transport Cost (${incoterm})`}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatUsd(effectivePerContainerUsd)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-sm text-blue-700 dark:text-blue-400 tabular-nums whitespace-nowrap">
                        {formatUsd(effectiveTotalLandedUsd)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 1B: DMN Carrier Selection One-Click Writeback & Active Table */}
          {activeSubView === 'dmn-sync' && (
            <div className="space-y-4">
              {/* Staged Finalized FCL Rule Preview */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-900/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Staged Rule for {carrierSelectionSnapshot.tableName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {carrierSelectionSnapshot.tableFound
                        ? `Target table active · ${carrierSelectionSnapshot.rules.length} rules · Hit policy ${carrierSelectionSnapshot.hitPolicy}`
                        : 'Carrier Selection table will be created automatically in your active DMN model'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenDmnEditor()}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Open DMN Editor</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                {/* Rule Columns Preview Grid */}
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-left">
                        <th className="py-1.5 px-2.5 font-medium">POL</th>
                        <th className="py-1.5 px-2.5 font-medium">POD</th>
                        <th className="py-1.5 px-2.5 font-medium">ContainerType</th>
                        <th className="py-1.5 px-2.5 font-medium border-l border-slate-200 dark:border-slate-700">
                          CarrierName
                        </th>
                        <th className="py-1.5 px-2.5 font-medium text-right">TransitTime</th>
                        <th className="py-1.5 px-2.5 font-medium text-right">BaseRateUSD</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        <td className="py-2 px-2.5">&quot;{inputs.polCode}&quot;</td>
                        <td className="py-2 px-2.5">&quot;{inputs.podCode}&quot;</td>
                        <td className="py-2 px-2.5">&quot;{inputs.containerSize}&quot;</td>
                        <td className="py-2 px-2.5 border-l border-slate-200 dark:border-slate-700 font-semibold text-blue-700 dark:text-blue-400">
                          &quot;{carrierName.trim() || 'MSC'}&quot;
                        </td>
                        <td className="py-2 px-2.5 text-right">{transitDays}</td>
                        <td className="py-2 px-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                          {inputs.baseOceanRateUsd}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Annotation Input & Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="fcl-dmn-rule-annotation-input"
                    type="text"
                    value={ruleAnnotation}
                    onChange={(e) => setRuleAnnotation(e.target.value)}
                    placeholder={`Annotation: ${defaultRuleAnnotation}`}
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    id="fcl-dmn-tab-push-new-btn"
                    type="button"
                    onClick={() => handlePushToDmnTable('append-new')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Push as New Rule</span>
                  </button>
                  {exactDmnRuleMatched && (
                    <button
                      id="fcl-dmn-tab-update-existing-btn"
                      type="button"
                      onClick={() => handlePushToDmnTable('upsert')}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <DatabaseZap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Overwrite Rule #{dmnMatch.ruleNumber}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Active Carrier Selection Rules List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Active Carrier Selection Table Rules
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {carrierSelectionSnapshot.rules.length}{' '}
                    {carrierSelectionSnapshot.rules.length === 1 ? 'rule' : 'rules'}
                  </span>
                </div>

                {carrierSelectionSnapshot.rules.length === 0 ? (
                  <div className="py-6 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      No Carrier Selection rules in the active DMN model yet
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Click &ldquo;Push as New Rule&rdquo; above to add a Carrier Selection decision table and insert your first finalized FCL lane quote.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                          <th className="py-2 pr-2 font-medium w-8">#</th>
                          <th className="py-2 px-2 font-medium">Lane &amp; Size</th>
                          <th className="py-2 px-2 font-medium">Carrier</th>
                          <th className="py-2 px-2 font-medium text-right">Transit</th>
                          <th className="py-2 pl-2 font-medium text-right">Base Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {carrierSelectionSnapshot.rules.map((rule) => {
                          const isNewlyAdded = lastWrittenRuleId === rule.id;
                          return (
                            <tr
                              key={rule.id}
                              className={
                                isNewlyAdded
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                              }
                            >
                              <td className="py-2 pr-2 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {rule.ruleNumber}
                              </td>
                              <td className="py-2 px-2">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {rule.pol} → {rule.pod} · {rule.containerType}
                                </div>
                                {rule.description && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                                    {rule.description}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 font-medium text-slate-800 dark:text-slate-200">
                                {rule.carrierName}
                                {isNewlyAdded && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    · New
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {rule.transitDays}d
                              </td>
                              <td className="py-2 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                ${Number(rule.baseRateUsd || 0).toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sub-view 2: Incoterms 2020 Matrix & Transfer-of-Risk Comparison */}
          {activeSubView === 'incoterms' && (
            <div className="space-y-4">
              {/* Seller vs Buyer Proportional Split */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/50 dark:bg-slate-900/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {incotermSplit.spec.code} — {incotermSplit.spec.name}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {incotermSplit.spec.shortRule}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Seller Pays ({incoterm})
                    </div>
                    <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      {formatUsd(incotermSplit.sellerTotalUsd)}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {incotermSplit.sellerSharePct.toFixed(1)}% · {formatUsd(incotermSplit.sellerPerContainerUsd)}/box
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Buyer Pays ({incoterm})
                    </div>
                    <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                      {formatUsd(incotermSplit.buyerTotalUsd)}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {incotermSplit.buyerSharePct.toFixed(1)}% · {formatUsd(incotermSplit.buyerPerContainerUsd)}/box
                    </div>
                  </div>
                </div>

                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                  {incotermSplit.sellerSharePct > 0 && (
                    <div
                      className="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-200"
                      style={{ width: `${incotermSplit.sellerSharePct}%` }}
                    />
                  )}
                  {incotermSplit.buyerSharePct > 0 && (
                    <div
                      className="bg-teal-600 dark:bg-teal-500 h-full transition-all duration-200"
                      style={{ width: `${incotermSplit.buyerSharePct}%` }}
                    />
                  )}
                </div>
              </div>

              {/* Transfer of Risk vs Cost Milestone Strip */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Transfer-of-Risk &amp; Cost Milestones
                  </span>
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    Risk Stage {incotermSplit.spec.riskTransferStageIndex + 1} · Cost Stage{' '}
                    {incotermSplit.spec.costTransferStageIndex + 1}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {RISK_TRANSFER_STAGES.map((stage) => {
                    const isTransferPoint = stage.idx === incotermSplit.spec.riskTransferStageIndex;
                    const isCostOnlyPoint =
                      stage.idx === incotermSplit.spec.costTransferStageIndex &&
                      incotermSplit.spec.costTransferStageIndex !== incotermSplit.spec.riskTransferStageIndex;
                    const isSellerRisk = stage.idx < incotermSplit.spec.riskTransferStageIndex;
                    const stageLabel =
                      stage.idx === 1
                        ? `On Board ${inputs.polCode}`
                        : stage.idx === 2
                        ? `Arrival ${inputs.podCode}`
                        : stage.label;
                    return (
                      <div
                        key={stage.idx}
                        className={`p-2 rounded-md border text-center transition-colors ${
                          isTransferPoint
                            ? 'border-amber-400 dark:border-amber-500/80 bg-amber-50/70 dark:bg-amber-950/30'
                            : isCostOnlyPoint
                            ? 'border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/30'
                            : isSellerRisk
                            ? 'border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30'
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {stageLabel}
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            isTransferPoint
                              ? 'text-amber-800 dark:text-amber-300 font-semibold'
                              : isCostOnlyPoint
                              ? 'text-blue-700 dark:text-blue-300 font-semibold'
                              : isSellerRisk
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {isTransferPoint
                            ? 'Risk Transfers'
                            : isCostOnlyPoint
                            ? 'Cost Transfers'
                            : isSellerRisk
                            ? 'Seller Risk'
                            : 'Buyer Risk'}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <p>{incotermSplit.spec.riskTransferMilestone}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {incotermSplit.spec.costTransferNote}
                  </p>
                </div>
              </div>

              {/* All-5 Incoterms 2020 Side-by-Side Comparison Matrix */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Compare All Incoterms 2020 Rules
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Click any row to switch active rule
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                        <th className="py-2 pr-2 font-medium">Incoterm</th>
                        <th className="py-2 px-2 font-medium text-right">Seller</th>
                        <th className="py-2 px-2 font-medium text-right">Buyer</th>
                        <th className="py-2 pl-2 font-medium w-28">Split</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {incotermMatrix.map((row) => {
                        const isActive = row.code === incoterm;
                        return (
                          <tr
                            key={row.code}
                            onClick={() => handleSelectIncoterm(row.code)}
                            className={`cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-2.5 pr-2">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {row.code}{' '}
                                <span className="font-normal text-slate-500 dark:text-slate-400">
                                  · {row.spec.name}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.spec.riskTransferStageIndex === 0
                                  ? 'Risk at Origin Factory'
                                  : row.spec.riskTransferStageIndex === 1
                                  ? `Risk on Board ${inputs.polCode}${
                                      row.code === 'CIF' ? ` · Cost to ${inputs.podCode}` : ''
                                    }`
                                  : `Risk at Named Destination (${inputs.podCode})`}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap">
                              {formatUsd(row.sellerTotalUsd)}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400 whitespace-nowrap">
                              {formatUsd(row.buyerTotalUsd)}
                            </td>
                            <td className="py-2.5 pl-2">
                              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                                {row.sellerSharePct > 0 && (
                                  <div
                                    className="bg-blue-600 dark:bg-blue-500 h-full"
                                    style={{ width: `${row.sellerSharePct}%` }}
                                  />
                                )}
                                {row.buyerSharePct > 0 && (
                                  <div
                                    className="bg-teal-600 dark:bg-teal-500 h-full"
                                    style={{ width: `${row.buyerSharePct}%` }}
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex justify-between">
                                <span>{row.sellerSharePct.toFixed(0)}%</span>
                                <span>{row.buyerSharePct.toFixed(0)}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Sub-view 3: Demurrage & Detention (D&D) Risk Coupling */}
          {activeSubView === 'dd-risk' && (
            <div className="space-y-4">
              {/* Source Banner & Live Monte Carlo Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {ddRisk.source === 'monte-carlo-live'
                        ? `Coupled to Live Monte Carlo (${ddRisk.sampleCount.toLocaleString()} runs)`
                        : 'Analytical Port Dwell & Customs Estimate'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Scaled for {inputs.containerSize}: Tier 1 {formatUsd(ddRisk.tier1RatePerContainerUsd)}/day ·
                      Tier 2 {formatUsd(ddRisk.tier2RatePerContainerUsd)}/day
                    </div>
                  </div>
                </div>

                {onRunMonteCarlo && (
                  <button
                    id="fcl-dd-run-mc-btn"
                    type="button"
                    disabled={isSimulatingMonteCarlo}
                    onClick={onRunMonteCarlo}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>
                      {isSimulatingMonteCarlo
                        ? 'Running...'
                        : ddRisk.source === 'monte-carlo-live'
                        ? 'Re-run Monte Carlo'
                        : 'Run Monte Carlo'}
                    </span>
                  </button>
                )}
              </div>

              {/* D&D Tariff & Free-Time Parameters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="fcl-dd-free-days-input"
                    className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Free Time (days)
                  </label>
                  <input
                    id="fcl-dd-free-days-input"
                    type="number"
                    min={0}
                    max={21}
                    value={ddConfig.freeDays}
                    onChange={(e) =>
                      setDdConfig((prev) => ({
                        ...prev,
                        freeDays: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fcl-dd-tier1-days-input"
                    className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Tier 1 Window (d)
                  </label>
                  <input
                    id="fcl-dd-tier1-days-input"
                    type="number"
                    min={1}
                    max={14}
                    value={ddConfig.tier1DurationDays}
                    onChange={(e) =>
                      setDdConfig((prev) => ({
                        ...prev,
                        tier1DurationDays: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fcl-dd-tier1-rate-input"
                    className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Tier 1 ($/20&apos;/d)
                  </label>
                  <input
                    id="fcl-dd-tier1-rate-input"
                    type="number"
                    min={0}
                    step={10}
                    value={ddConfig.tier1DailyRate20Usd}
                    onChange={(e) =>
                      setDdConfig((prev) => ({
                        ...prev,
                        tier1DailyRate20Usd: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fcl-dd-tier2-rate-input"
                    className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Tier 2 ($/20&apos;/d)
                  </label>
                  <input
                    id="fcl-dd-tier2-rate-input"
                    type="number"
                    min={0}
                    step={10}
                    value={ddConfig.tier2DailyRate20Usd}
                    onChange={(e) =>
                      setDdConfig((prev) => ({
                        ...prev,
                        tier2DailyRate20Usd: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Include D&D in Headline Landed Cost Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    id="fcl-dd-include-toggle"
                    type="checkbox"
                    checked={ddConfig.includeInLandedCost}
                    onChange={(e) =>
                      setDdConfig((prev) => ({
                        ...prev,
                        includeInLandedCost: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Fold {ddConfig.selectedPercentile.toUpperCase()} D&amp;D Exposure into Total Landed Cost
                  </span>
                </label>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(['p50', 'p90', 'p95'] as DdRiskPercentile[]).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDdConfig((prev) => ({ ...prev, selectedPercentile: pct }))}
                      className={`px-2 py-1 text-[11px] font-medium uppercase rounded transition-colors cursor-pointer ${
                        ddConfig.selectedPercentile === pct
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {pct}
                    </button>
                  ))}
                </div>
              </div>

              {/* P50 / P90 / P95 Percentile Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                      <th className="py-2 pr-2 font-medium">Percentile</th>
                      <th className="py-2 px-2 font-medium text-right">Dwell + Customs</th>
                      <th className="py-2 px-2 font-medium text-right">Billable</th>
                      <th className="py-2 px-2 font-medium text-right">D&amp;D Exposure</th>
                      <th className="py-2 pl-2 font-medium text-right">Risk-Adj. Landed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {(['p50', 'p90', 'p95'] as DdRiskPercentile[]).map((key) => {
                      const row = ddRisk.exposures[key];
                      const selected = ddConfig.selectedPercentile === key;
                      return (
                        <tr
                          key={key}
                          onClick={() =>
                            setDdConfig((prev) => ({ ...prev, selectedPercentile: key }))
                          }
                          className={`cursor-pointer transition-colors ${
                            selected
                              ? 'bg-blue-50/60 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 pr-2">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              Port {row.portDwellDays}d + Customs {row.customsDelayDays}d
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.totalTerminalDays}d
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.chargeableDays > 0
                              ? `${row.chargeableDays}d (${row.tier1Days}T1/${row.tier2Days}T2)`
                              : 'Within free'}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              row.ddTotalShipmentUsd > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {row.ddTotalShipmentUsd > 0
                              ? `+${formatUsd(row.ddTotalShipmentUsd)}`
                              : '$0'}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatUsd(row.riskAdjustedLandedUsd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 4: Side-by-Side 3-Carrier FCL Rate & IMO Carbon Comparison Matrix */}
          {activeSubView === 'quotes' && (
            <FclQuoteComparisonChart
              quotes={savedQuotes}
              activeQuotePreview={{
                carrierName: carrierName.trim() || dmnMatch.carrierName || 'Carrier',
                polCode: inputs.polCode,
                podCode: inputs.podCode,
                containerSize: inputs.containerSize,
                costPerTeuUsd: effectiveCostPerTeuUsd,
                transitDays,
                ciiRating: activeCarbon.ciiRating,
                co2KgPerTeu: activeCarbon.co2KgPerTeu,
              }}
              monteCarloResult={monteCarloResult}
              monteCarloConfig={monteCarloConfig}
              onRunMonteCarlo={onRunMonteCarlo}
              isSimulatingMonteCarlo={isSimulatingMonteCarlo}
              onSaveCurrentQuote={handleSaveCurrentQuote}
              onLoadSampleBenchmarks={handleLoadSampleBenchmarks}
              onRemoveQuote={handleRemoveSavedQuote}
              onLoadQuote={handleLoadSavedQuote}
              onUpdateQuoteCarbon={handleUpdateQuoteCarbon}
              onPushQuoteToDmn={handlePushSavedQuoteToDmn}
              compact={compact}
            />
          )}

          {/* Sub-view 5: Container Size Comparison Matrix */}
          {activeSubView === 'compare' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any equipment row to switch your active container size and recalculate landed costs.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                      <th className="py-2 pr-2 font-medium">Size</th>
                      <th className="py-2 px-2 font-medium text-right">Base Ocean</th>
                      <th className="py-2 px-2 font-medium text-right">BAF &amp; Fuel</th>
                      <th className="py-2 px-2 font-medium text-right">All-In / Box</th>
                      <th className="py-2 pl-2 font-medium text-right">Cost / TEU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {comparisonRows.map((row) => {
                      const isSelected = row.size === inputs.containerSize;
                      return (
                        <tr
                          key={row.size}
                          onClick={() => handleSelectContainerSize(row.size)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 pr-2">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {row.size}{' '}
                              <span className="font-normal text-slate-500 dark:text-slate-400">
                                · {row.spec.teu} TEU
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.spec.name}
                              {row.isLowestPerTeu ? ' · Lowest $/TEU' : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatUsd(row.baseOceanPerBox)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                            {formatUsd(row.bunkerAndFuelPerBox)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatUsd(row.allInPerBox)}
                          </td>
                          <td
                            className={`py-2.5 pl-2 text-right font-mono font-semibold tabular-nums ${
                              row.isLowestPerTeu
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatUsd(row.costPerTeuUsd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view 6: Bunker Fuel Volatility Sensitivity */}
          {activeSubView === 'bunker' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Impact of VLSFO bunker price fluctuations on total landed ocean cost for{' '}
                {inputs.containerCount} × {inputs.containerSize} ({inputs.polCode} → {inputs.podCode}).
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-left">
                      <th className="py-2 pr-2 font-medium">Fuel Shift</th>
                      <th className="py-2 px-2 font-medium text-right">VLSFO ($/MT)</th>
                      <th className="py-2 px-2 font-medium text-right">BAF / Box</th>
                      <th className="py-2 px-2 font-medium text-right">Total Landed</th>
                      <th className="py-2 pl-2 font-medium text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {bunkerSensitivity.map((pt) => {
                      const isCurrent = pt.deltaPercent === 0;
                      return (
                        <tr
                          key={pt.label}
                          className={
                            isCurrent
                              ? 'bg-slate-50 dark:bg-slate-800/60 font-semibold'
                              : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                          }
                        >
                          <td className="py-2.5 pr-2 text-slate-900 dark:text-slate-100">
                            {pt.label}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            ${pt.vlsfoPricePerMt}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                            {formatUsd(pt.bafPerContainerUsd)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatUsd(pt.totalLandedUsd)}
                          </td>
                          <td
                            className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                              pt.deltaTotalUsd > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : pt.deltaTotalUsd < 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {pt.deltaTotalUsd === 0
                              ? 'Baseline'
                              : `${pt.deltaTotalUsd > 0 ? '+' : ''}${formatUsd(pt.deltaTotalUsd)}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default FclFreightRateWidget;
