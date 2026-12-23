/**
 * @fileoverview Domain models, maritime trade-lane defaults, and scenario presets
 * for FCL Ocean Transit Bottleneck Monte Carlo simulations.
 */

export type DistributionModel = 'lognormal' | 'triangular' | 'normal';

export type BottleneckCategory =
  | 'origin'
  | 'carrier'
  | 'maritime'
  | 'destination'
  | 'customs'
  | 'custom';

export interface FclBottleneckParameter {
  id: string;
  name: string;
  category: BottleneckCategory;
  description: string;
  enabled: boolean;
  /** Probability (0–100%) that this bottleneck occurs on a given FCL shipment */
  probabilityPct: number;
  /** Minimum delay in days when triggered */
  minDelayDays: number;
  /** Most likely / mode delay in days when triggered */
  modeDelayDays: number;
  /** Worst-case / maximum delay in days when triggered */
  maxDelayDays: number;
  /** Whether this bottleneck scales with container batch volume (TEU congestion pressure) */
  volumeSensitive?: boolean;
  /** Marks user-created custom bottleneck entries */
  isCustom?: boolean;
}

export interface FclMonteCarloConfig {
  presetId: string;
  iterations: number;
  distributionModel: DistributionModel;
  /** Baseline port-to-port ocean voyage time (days) before bottlenecks */
  baseOceanTransitDays: number;
  /** Baseline pre-carriage + port handling + on-carriage days */
  landsideHandlingDays: number;
  /** Base voyage variability std dev (days) due to normal sea conditions */
  voyageVolatilityDays: number;
  /** Contractual SLA lead time threshold (days) */
  slaTargetDays: number;
  /** Optional integer PRNG seed for deterministic reproducible runs */
  randomSeed: number | null;
  /** Individual FCL ocean transit bottleneck factors */
  bottlenecks: FclBottleneckParameter[];
}

export interface BottleneckAttributionStat {
  id: string;
  name: string;
  category: BottleneckCategory;
  triggerCount: number;
  triggerRatePct: number;
  avgDelayWhenTriggered: number;
  avgContributionDays: number;
  maxDelayObserved: number;
  shareOfAddedDelayPct: number;
}

export interface FclMonteCarloBin {
  range: string;
  minDay: number;
  maxDay: number;
  count: number;
  exceedsSla: boolean;
}

export type SensitivityDomainGroup = 'port-dwell' | 'customs' | 'maritime-carrier';

export interface TornadoSensitivityDriver {
  id: string;
  name: string;
  shortName: string;
  domainGroup: SensitivityDomainGroup;
  isComposite?: boolean;
  /** Baseline mean transit days */
  baselineMeanDays: number;
  /** Mean transit days under optimistic (-50%) perturbation */
  lowMeanDays: number;
  /** Mean transit days under stress (+50%) perturbation */
  highMeanDays: number;
  /** Delta from baseline for low case (<= 0) */
  lowMeanDelta: number;
  /** Delta from baseline for high case (>= 0) */
  highMeanDelta: number;
  /** 95% confidence interval half-width (days) for low mean delta */
  lowMeanCiHalf: number;
  /** 95% confidence interval half-width (days) for high mean delta */
  highMeanCiHalf: number;
  /** Total mean sensitivity spread (highMeanDays - lowMeanDays) */
  meanSwingDays: number;
  /** Baseline P90 transit days */
  baselineP90Days: number;
  /** P90 transit days under optimistic (-50%) perturbation */
  lowP90Days: number;
  /** P90 transit days under stress (+50%) perturbation */
  highP90Days: number;
  /** Delta from baseline P90 for low case (<= 0) */
  lowP90Delta: number;
  /** Delta from baseline P90 for high case (>= 0) */
  highP90Delta: number;
  /** 95% confidence interval half-width (days) for low P90 delta */
  lowP90CiHalf: number;
  /** 95% confidence interval half-width (days) for high P90 delta */
  highP90CiHalf: number;
  /** Total P90 sensitivity spread (highP90Days - lowP90Days) */
  p90SwingDays: number;
  /** Number of paired Monte Carlo samples used for CI estimation */
  ciSampleCount: number;
  lowCaseLabel: string;
  highCaseLabel: string;
}

export interface FclMonteCarloResult {
  mean: number;
  stdDev: number;
  min: number;
  max: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
  riskPercentage: number;
  onTimePercentage: number;
  expectedBottleneckDelayDays: number;
  deterministicBaselineDays: number;
  slaTargetDays: number;
  samplesCount: number;
  distributionModel: DistributionModel;
  randomSeed: number | null;
  bins: FclMonteCarloBin[];
  bottleneckBreakdown: BottleneckAttributionStat[];
  tornadoSensitivity: TornadoSensitivityDriver[];
  computedAt: number;
}

export interface FclScenarioPreset {
  id: string;
  name: string;
  summary: string;
  config: Omit<FclMonteCarloConfig, 'presetId'>;
}

export const CATEGORY_LABELS: Record<BottleneckCategory, string> = {
  origin: 'Origin Terminal',
  carrier: 'Carrier & Sailing',
  maritime: 'Sea & Chokepoint',
  destination: 'Destination Port',
  customs: 'Customs & Compliance',
  custom: 'Custom Factor',
};

/**
 * Estimates baseline port-to-port ocean sailing days for supported FCL corridors.
 */
export function getTradeLaneBaselineDays(origin: string, destination: string): number {
  const o = origin.toLowerCase();
  const d = destination.toLowerCase();

  if (d.includes('los angeles') || d.includes('uslax')) {
    if (o.includes('singapore')) return 20;
    if (o.includes('shenzhen')) return 15;
    return 16; // Shanghai -> LA
  }

  if (d.includes('hamburg') || d.includes('deham')) {
    if (o.includes('singapore')) return 25;
    if (o.includes('shenzhen')) return 30;
    return 33; // Shanghai -> Hamburg
  }

  // Rotterdam (NLRTM) default corridor
  if (o.includes('singapore')) return 23;
  if (o.includes('shenzhen')) return 29;
  return 31; // Shanghai -> Rotterdam
}

export function createDefaultBottlenecks(): FclBottleneckParameter[] {
  return [
    {
      id: 'origin-gate-congestion',
      name: 'Origin Port Gate-In Queue',
      category: 'origin',
      description: 'Container yard congestion, chassis shortages, and missed export cutoff windows.',
      enabled: true,
      probabilityPct: 28,
      minDelayDays: 0.5,
      modeDelayDays: 1.5,
      maxDelayDays: 4.0,
      volumeSensitive: true,
    },
    {
      id: 'blank-sailing-rollover',
      name: 'Blank Sailing & Vessel Rollover',
      category: 'carrier',
      description: 'Carrier omits port call or rolls FCL containers onto the next weekly string.',
      enabled: true,
      probabilityPct: 18,
      minDelayDays: 4.0,
      modeDelayDays: 7.0,
      maxDelayDays: 14.0,
      volumeSensitive: true,
    },
    {
      id: 'chokepoint-reroute',
      name: 'Canal / Chokepoint Rerouting',
      category: 'maritime',
      description: 'Suez or Panama draft restrictions or Cape of Good Hope maritime diversion.',
      enabled: true,
      probabilityPct: 14,
      minDelayDays: 6.0,
      modeDelayDays: 10.5,
      maxDelayDays: 16.0,
      volumeSensitive: false,
    },
    {
      id: 'transshipment-dwell',
      name: 'Transshipment Hub Dwell',
      category: 'carrier',
      description: 'Missed feeder connection or container dwell at intermediate hub terminals.',
      enabled: true,
      probabilityPct: 22,
      minDelayDays: 1.0,
      modeDelayDays: 3.0,
      maxDelayDays: 7.5,
      volumeSensitive: false,
    },
    {
      id: 'weather-slow-steaming',
      name: 'Severe Weather & Slow Steaming',
      category: 'maritime',
      description: 'Storm avoidance routing and fuel-saving speed reduction across open ocean.',
      enabled: true,
      probabilityPct: 35,
      minDelayDays: 0.5,
      modeDelayDays: 2.0,
      maxDelayDays: 5.0,
      volumeSensitive: false,
    },
    {
      id: 'destination-berth-queue',
      name: 'Destination Berth & Anchorage Wait',
      category: 'destination',
      description: 'Vessel anchorage queue, crane productivity drop, and import yard dwell.',
      enabled: true,
      probabilityPct: 32,
      minDelayDays: 1.0,
      modeDelayDays: 3.0,
      maxDelayDays: 9.0,
      volumeSensitive: true,
    },
    {
      id: 'import-customs-hold',
      name: 'Import Customs & X-Ray Inspection',
      category: 'customs',
      description: 'Documentary audit, physical tailgate exam, or VACIS X-ray container hold.',
      enabled: true,
      probabilityPct: 15,
      minDelayDays: 1.5,
      modeDelayDays: 3.5,
      maxDelayDays: 8.0,
      volumeSensitive: false,
    },
  ];
}

export const FCL_SCENARIO_PRESETS: FclScenarioPreset[] = [
  {
    id: 'baseline-corridor',
    name: 'Baseline Corridor',
    summary: 'Standard seasonal FCL ocean sailing reliability and terminal turnaround.',
    config: {
      iterations: 2500,
      distributionModel: 'lognormal',
      baseOceanTransitDays: 31,
      landsideHandlingDays: 7.5,
      voyageVolatilityDays: 2.0,
      slaTargetDays: 45,
      randomSeed: null,
      bottlenecks: createDefaultBottlenecks(),
    },
  },
  {
    id: 'peak-season-surge',
    name: 'Peak Season Surge',
    summary: 'Elevated container rollover rates, origin gate queues, and destination berth wait.',
    config: {
      iterations: 2500,
      distributionModel: 'lognormal',
      baseOceanTransitDays: 31,
      landsideHandlingDays: 8.5,
      voyageVolatilityDays: 2.8,
      slaTargetDays: 45,
      randomSeed: null,
      bottlenecks: createDefaultBottlenecks().map((b) => {
        if (b.id === 'origin-gate-congestion') {
          return { ...b, probabilityPct: 55, minDelayDays: 1.0, modeDelayDays: 3.0, maxDelayDays: 6.5 };
        }
        if (b.id === 'blank-sailing-rollover') {
          return { ...b, probabilityPct: 42, minDelayDays: 5.0, modeDelayDays: 7.5, maxDelayDays: 15.0 };
        }
        if (b.id === 'destination-berth-queue') {
          return { ...b, probabilityPct: 60, minDelayDays: 2.0, modeDelayDays: 5.0, maxDelayDays: 12.0 };
        }
        if (b.id === 'transshipment-dwell') {
          return { ...b, probabilityPct: 38, minDelayDays: 2.0, modeDelayDays: 4.5, maxDelayDays: 9.0 };
        }
        return b;
      }),
    },
  },
  {
    id: 'canal-reroute-disruption',
    name: 'Canal Reroute',
    summary: 'High probability of Cape of Good Hope diversion and cascading hub dwell.',
    config: {
      iterations: 2500,
      distributionModel: 'lognormal',
      baseOceanTransitDays: 31,
      landsideHandlingDays: 7.5,
      voyageVolatilityDays: 3.0,
      slaTargetDays: 52,
      randomSeed: null,
      bottlenecks: createDefaultBottlenecks().map((b) => {
        if (b.id === 'chokepoint-reroute') {
          return { ...b, probabilityPct: 78, minDelayDays: 9.0, modeDelayDays: 12.5, maxDelayDays: 18.0 };
        }
        if (b.id === 'transshipment-dwell') {
          return { ...b, probabilityPct: 45, minDelayDays: 2.0, modeDelayDays: 5.0, maxDelayDays: 11.0 };
        }
        if (b.id === 'weather-slow-steaming') {
          return { ...b, probabilityPct: 48, minDelayDays: 1.0, modeDelayDays: 3.0, maxDelayDays: 7.0 };
        }
        return b;
      }),
    },
  },
  {
    id: 'port-labor-customs-stress',
    name: 'Port & Customs Stress',
    summary: 'Terminal labor slowdown combined with heightened destination inspection holds.',
    config: {
      iterations: 2500,
      distributionModel: 'triangular',
      baseOceanTransitDays: 31,
      landsideHandlingDays: 9.0,
      voyageVolatilityDays: 2.2,
      slaTargetDays: 48,
      randomSeed: null,
      bottlenecks: createDefaultBottlenecks().map((b) => {
        if (b.id === 'destination-berth-queue') {
          return { ...b, probabilityPct: 75, minDelayDays: 3.0, modeDelayDays: 7.0, maxDelayDays: 16.0 };
        }
        if (b.id === 'import-customs-hold') {
          return { ...b, probabilityPct: 45, minDelayDays: 2.5, modeDelayDays: 5.5, maxDelayDays: 12.0 };
        }
        if (b.id === 'origin-gate-congestion') {
          return { ...b, probabilityPct: 40, minDelayDays: 1.0, modeDelayDays: 2.5, maxDelayDays: 5.0 };
        }
        return b;
      }),
    },
  },
];

const STORAGE_KEY = 'seaflow-fcl-montecarlo-config-v1';

export function getInitialFclMonteCarloConfig(): FclMonteCarloConfig {
  const defaultPreset = FCL_SCENARIO_PRESETS[0];
  const fallback: FclMonteCarloConfig = {
    presetId: defaultPreset.id,
    ...defaultPreset.config,
    bottlenecks: defaultPreset.config.bottlenecks.map((b) => ({ ...b })),
  };

  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FclMonteCarloConfig>;
    if (!parsed || !Array.isArray(parsed.bottlenecks) || parsed.bottlenecks.length === 0) {
      return fallback;
    }
    return {
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'custom',
      iterations:
        typeof parsed.iterations === 'number' && parsed.iterations >= 100 && parsed.iterations <= 25000
          ? Math.round(parsed.iterations)
          : fallback.iterations,
      distributionModel:
        parsed.distributionModel === 'lognormal' ||
        parsed.distributionModel === 'triangular' ||
        parsed.distributionModel === 'normal'
          ? parsed.distributionModel
          : fallback.distributionModel,
      baseOceanTransitDays:
        typeof parsed.baseOceanTransitDays === 'number' && parsed.baseOceanTransitDays > 0
          ? parsed.baseOceanTransitDays
          : fallback.baseOceanTransitDays,
      landsideHandlingDays:
        typeof parsed.landsideHandlingDays === 'number' && parsed.landsideHandlingDays >= 0
          ? parsed.landsideHandlingDays
          : fallback.landsideHandlingDays,
      voyageVolatilityDays:
        typeof parsed.voyageVolatilityDays === 'number' && parsed.voyageVolatilityDays >= 0
          ? parsed.voyageVolatilityDays
          : fallback.voyageVolatilityDays,
      slaTargetDays:
        typeof parsed.slaTargetDays === 'number' && parsed.slaTargetDays > 0
          ? parsed.slaTargetDays
          : fallback.slaTargetDays,
      randomSeed: typeof parsed.randomSeed === 'number' && Number.isFinite(parsed.randomSeed)
        ? Math.floor(parsed.randomSeed)
        : null,
      bottlenecks: parsed.bottlenecks.map((b) => ({
        id: String(b.id),
        name: String(b.name || 'Unnamed Bottleneck'),
        category: b.category || 'custom',
        description: String(b.description || ''),
        enabled: Boolean(b.enabled),
        probabilityPct: Math.max(0, Math.min(100, Number(b.probabilityPct) || 0)),
        minDelayDays: Math.max(0, Number(b.minDelayDays) || 0),
        modeDelayDays: Math.max(0, Number(b.modeDelayDays) || 0),
        maxDelayDays: Math.max(0, Number(b.maxDelayDays) || 0),
        volumeSensitive: Boolean(b.volumeSensitive),
        isCustom: Boolean(b.isCustom),
      })),
    };
  } catch {
    return fallback;
  }
}

export function saveFclMonteCarloConfig(config: FclMonteCarloConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors for preference persistence
  }
}

/**
 * Computes analytical expected bottleneck delay (days) for live preview in the config panel
 * before running the full Monte Carlo simulation.
 */
export function estimateAnalyticalExpectedDelay(config: FclMonteCarloConfig): {
  enabledCount: number;
  expectedBottleneckDays: number;
  expectedTotalDays: number;
} {
  let enabledCount = 0;
  let expectedBottleneckDays = 0;

  for (const b of config.bottlenecks) {
    if (!b.enabled) continue;
    enabledCount++;
    const prob = Math.max(0, Math.min(100, b.probabilityPct)) / 100;
    const min = Math.max(0, b.minDelayDays);
    const max = Math.max(min, b.maxDelayDays);
    const mode = Math.max(min, Math.min(max, b.modeDelayDays));
    // PERT / triangular mean approximation
    const meanWhenTriggered = (min + 4 * mode + max) / 6;
    expectedBottleneckDays += prob * meanWhenTriggered;
  }

  return {
    enabledCount,
    expectedBottleneckDays,
    expectedTotalDays: config.baseOceanTransitDays + config.landsideHandlingDays + expectedBottleneckDays,
  };
}
