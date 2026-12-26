/**
 * @fileoverview Shared lightweight triangular Monte Carlo simulation helper
 * used by Insights dashboard drilldown seeding and historical SQLite comparison benchmarks.
 */

import {
  FCL_SCENARIO_PRESETS,
  type FclMonteCarloConfig,
  type FclMonteCarloResult,
} from './fclMonteCarloConfig';

export interface QuickMonteCarloOptions {
  presetIndex: number;
  fclVolume: number;
  iterations?: number;
  equipmentType?: 'FCL' | 'LCL' | string;
  baseDeltaDays?: number;
  volumeBaseThreshold?: number;
  volumeScaleCap?: number;
  minFloorDays?: number;
}

function sampleTriangular(min: number, mode: number, max: number): number {
  const u = Math.random();
  const c = max > min ? (mode - min) / (max - min) : 0.5;
  if (u < c) {
    return min + Math.sqrt(u * (max - min) * (mode - min));
  }
  return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

export function runQuickFclMonteCarlo(options: QuickMonteCarloOptions): {
  config: FclMonteCarloConfig;
  result: FclMonteCarloResult;
} {
  const {
    presetIndex,
    fclVolume,
    iterations = 500,
    equipmentType,
    baseDeltaDays = 0,
    volumeBaseThreshold = 4,
    volumeScaleCap = 0.4,
    minFloorDays = 5,
  } = options;

  const preset =
    FCL_SCENARIO_PRESETS[presetIndex % FCL_SCENARIO_PRESETS.length] || FCL_SCENARIO_PRESETS[0];
  const lclConsolidationDays = equipmentType === 'LCL' ? 4.5 : 0;

  const config: FclMonteCarloConfig = {
    presetId: preset.id,
    ...preset.config,
    baseOceanTransitDays:
      baseDeltaDays !== 0
        ? Math.max(12, preset.config.baseOceanTransitDays + baseDeltaDays)
        : preset.config.baseOceanTransitDays,
    landsideHandlingDays: preset.config.landsideHandlingDays + lclConsolidationDays,
    iterations,
  };

  const samples: number[] = [];
  const bnTotals = new Map<string, { sum: number; triggers: number; max: number }>();
  config.bottlenecks.forEach((b) => bnTotals.set(b.id, { sum: 0, triggers: 0, max: 0 }));

  const volumeScale =
    1 + Math.min(volumeScaleCap, Math.max(0, (fclVolume - volumeBaseThreshold) * 0.015));

  for (let i = 0; i < config.iterations; i++) {
    let days =
      config.baseOceanTransitDays +
      config.landsideHandlingDays +
      (Math.random() - 0.5) * 2 * config.voyageVolatilityDays;

    for (const bn of config.bottlenecks) {
      if (!bn.enabled) continue;
      if (Math.random() * 100 < bn.probabilityPct) {
        const delay =
          sampleTriangular(bn.minDelayDays, bn.modeDelayDays, bn.maxDelayDays) *
          (bn.volumeSensitive ? volumeScale : 1);
        days += delay;
        const stat = bnTotals.get(bn.id);
        if (stat) {
          stat.sum += delay;
          stat.triggers += 1;
          if (delay > stat.max) stat.max = delay;
        }
      }
    }
    samples.push(Math.max(minFloorDays, days));
  }

  samples.sort((a, b) => a - b);
  const pct = (p: number) =>
    samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))] || 0;
  const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
  const variance = samples.reduce((acc, v) => acc + (v - mean) ** 2, 0) / samples.length;
  const stdDev = Math.sqrt(variance);
  const breaches = samples.filter((d) => d > config.slaTargetDays).length;
  const riskPercentage = (breaches / samples.length) * 100;
  const onTimePercentage = 100 - riskPercentage;

  const minDay = Math.floor(samples[0]);
  const maxDay = Math.ceil(samples[samples.length - 1]);
  const binCount = 10;
  const step = Math.max(1, Math.ceil((maxDay - minDay) / binCount));
  const bins = Array.from({ length: binCount }, (_, idx) => {
    const start = minDay + idx * step;
    const end = start + step;
    const count = samples.filter(
      (v) => v >= start && (idx === binCount - 1 ? v <= end : v < end)
    ).length;
    return {
      range: `${start}-${end}d`,
      minDay: start,
      maxDay: end,
      count,
      exceedsSla: end > config.slaTargetDays,
    };
  });

  const totalAddedDelay = Array.from(bnTotals.values()).reduce(
    (acc, s) => acc + s.sum / config.iterations,
    0
  );
  const bottleneckBreakdown = config.bottlenecks
    .map((bn) => {
      const s = bnTotals.get(bn.id) ?? { sum: 0, triggers: 0, max: 0 };
      const avgContributionDays = s.sum / config.iterations;
      return {
        id: bn.id,
        name: bn.name,
        category: bn.category,
        triggerCount: s.triggers,
        triggerRatePct: (s.triggers / config.iterations) * 100,
        avgDelayWhenTriggered: s.triggers > 0 ? s.sum / s.triggers : 0,
        avgContributionDays,
        maxDelayObserved: s.max,
        shareOfAddedDelayPct: totalAddedDelay > 0 ? (avgContributionDays / totalAddedDelay) * 100 : 0,
      };
    })
    .sort((a, b) => b.avgContributionDays - a.avgContributionDays);

  const result: FclMonteCarloResult = {
    mean,
    stdDev,
    min: samples[0],
    max: samples[samples.length - 1],
    p50: pct(50),
    p75: pct(75),
    p90: pct(90),
    p95: pct(95),
    p99: pct(99),
    riskPercentage,
    onTimePercentage,
    expectedBottleneckDelayDays: totalAddedDelay,
    deterministicBaselineDays: config.baseOceanTransitDays + config.landsideHandlingDays,
    slaTargetDays: config.slaTargetDays,
    samplesCount: config.iterations,
    distributionModel: config.distributionModel,
    randomSeed: null,
    bins,
    bottleneckBreakdown,
    tornadoSensitivity: [],
    computedAt: Date.now(),
  };

  return { config, result };
}
