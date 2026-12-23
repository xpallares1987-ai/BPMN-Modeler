import type {
  BottleneckAttributionStat,
  DistributionModel,
  FclBottleneckParameter,
  FclMonteCarloBin,
  FclMonteCarloConfig,
  SensitivityDomainGroup,
  TornadoSensitivityDriver,
} from '../lib/fclMonteCarloConfig';

const DURATIONS: Record<string, number> = {
  'Order Placed': 0.5,
  'Supplier Production': 14,
  'Quality Inspection': 2,
  'Origin Inland Transport': 3,
  'Export Customs': 1.5,
  'Port Delivery (Gate-in)': 1,
  'Vessel Departure': 2,
  'Vessel Ocean Transit': 24,
  'Destination Port Arrival': 1,
  'Import Customs Clearance': 2.5,
  'Port Pick-up (Gate-out)': 1,
  'Destination Inland Transport': 2,
  'Warehouse Receiving': 1,
};

/**
 * Deterministic Mulberry32 PRNG for reproducible Monte Carlo runs and Common Random Numbers (CRN).
 */
function createRng(seed: number | null | undefined): () => number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    return Math.random;
  }
  let state = (Math.floor(seed) >>> 0) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function sampleTriangular(min: number, mode: number, max: number, rand: () => number): number {
  const lo = Math.max(0, min);
  const hi = Math.max(lo, max);
  if (hi <= lo) return lo;
  const m = Math.max(lo, Math.min(hi, mode));
  const u = rand();
  const fc = (m - lo) / (hi - lo);
  if (u < fc) {
    return lo + Math.sqrt(u * (hi - lo) * (m - lo));
  }
  return hi - Math.sqrt((1 - u) * (hi - lo) * (hi - m));
}

function sampleBottleneckDelay(
  bottleneck: FclBottleneckParameter,
  distributionModel: DistributionModel,
  rand: () => number
): number {
  const min = Math.max(0, bottleneck.minDelayDays);
  const max = Math.max(min, bottleneck.maxDelayDays);
  const mode = Math.max(min, Math.min(max, bottleneck.modeDelayDays));
  if (max <= min) return min;

  if (distributionModel === 'triangular') {
    return sampleTriangular(min, mode, max, rand);
  }

  if (distributionModel === 'normal') {
    const mean = (min + 4 * mode + max) / 6;
    const stdDev = Math.max(0.1, (max - min) / 5.5);
    const draw = mean + sampleStandardNormal(rand) * stdDev;
    return Math.max(min, Math.min(max * 1.15, draw));
  }

  // Log-normal (maritime right-skewed tail model)
  const targetMean = Math.max(0.05, (min + 4 * mode + max) / 6);
  const targetStd = Math.max(0.05, (max - min) / 5);
  const varianceRatio = (targetStd * targetStd) / (targetMean * targetMean);
  const sigma = Math.sqrt(Math.log(1 + varianceRatio));
  const mu = Math.log(targetMean) - 0.5 * sigma * sigma;
  const raw = Math.exp(mu + sigma * sampleStandardNormal(rand));
  return Math.max(min, Math.min(max * 1.35, raw));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function classifyDomainGroup(b: FclBottleneckParameter): SensitivityDomainGroup {
  const text = `${b.id} ${b.name} ${b.description}`.toLowerCase();
  if (b.category === 'customs' || text.includes('customs') || text.includes('inspection') || text.includes('x-ray')) {
    return 'customs';
  }
  if (
    b.category === 'origin' ||
    b.category === 'destination' ||
    text.includes('dwell') ||
    text.includes('berth') ||
    text.includes('port') ||
    text.includes('gate-in') ||
    text.includes('terminal')
  ) {
    return 'port-dwell';
  }
  return 'maritime-carrier';
}

function shortenDriverLabel(name: string): string {
  if (name.length <= 24) return name;
  return `${name.slice(0, 22).trimEnd()}…`;
}

/**
 * Evaluates a fast Common-Random-Numbers (CRN) Monte Carlo sweep for a given bottleneck
 * configuration, returning both unsorted per-iteration samples (for paired 95% CI calculations)
 * and summary Mean / P90 metrics.
 */
function evaluateSweepSamples(
  baseDeterministic: number,
  voyageVol: number,
  distributionModel: DistributionModel,
  bottlenecks: FclBottleneckParameter[],
  priorityStr: string,
  destStr: string,
  volumeTeu: number,
  evalRuns: number,
  crnSeed: number
): { mean: number; p90: number; rawSamples: Float64Array } {
  const rand = createRng(crnSeed);
  const priorityDelayMult = priorityStr === 'Urgent' ? 0.85 : priorityStr === 'Low' ? 1.15 : 1.0;
  const volumePressureMult = 1 + Math.min(0.65, Math.max(0, volumeTeu - 5) * 0.008);
  const customsDestMult = destStr.includes('Rotterdam') ? 0.85 : 1.0;

  const rawSamples = new Float64Array(evalRuns);
  const sorted = new Array<number>(evalRuns);
  let sum = 0;

  for (let iter = 0; iter < evalRuns; iter++) {
    let voyageNoise = 0;
    if (voyageVol > 0) {
      if (distributionModel === 'triangular') {
        voyageNoise = sampleTriangular(-voyageVol * 1.1, 0, voyageVol * 1.6, rand);
      } else if (distributionModel === 'lognormal') {
        const z = sampleStandardNormal(rand);
        voyageNoise = (Math.exp(0.18 * z) - 1) * (voyageVol * 4.8);
        voyageNoise = Math.max(-voyageVol * 1.8, Math.min(voyageVol * 3.5, voyageNoise));
      } else {
        voyageNoise = sampleStandardNormal(rand) * voyageVol;
      }
    }

    let runDays = Math.max(3, baseDeterministic + voyageNoise);

    for (let bIdx = 0; bIdx < bottlenecks.length; bIdx++) {
      const bottleneck = bottlenecks[bIdx];
      let effectiveProb = Math.max(0, Math.min(100, bottleneck.probabilityPct)) / 100;

      if (bottleneck.category === 'carrier' && priorityStr === 'Urgent') {
        effectiveProb *= 0.72;
      } else if (bottleneck.category === 'carrier' && priorityStr === 'Low') {
        effectiveProb = Math.min(0.98, effectiveProb * 1.2);
      }

      if (bottleneck.volumeSensitive && volumeTeu > 10) {
        effectiveProb = Math.min(
          0.98,
          effectiveProb * (1 + Math.min(0.35, (volumeTeu - 10) * 0.004))
        );
      }

      // Always draw both trigger & delay RNG values to keep CRN streams perfectly synchronized
      const triggerDraw = rand();
      const rawDelay = sampleBottleneckDelay(bottleneck, distributionModel, rand);

      if (triggerDraw < effectiveProb) {
        let delay = rawDelay * priorityDelayMult;
        if (bottleneck.volumeSensitive) {
          delay *= volumePressureMult;
        }
        if (bottleneck.category === 'customs') {
          delay *= customsDestMult;
        }
        runDays += delay;
      }
    }

    rawSamples[iter] = runDays;
    sorted[iter] = runDays;
    sum += runDays;
  }

  sorted.sort((a, b) => a - b);
  return {
    mean: sum / evalRuns,
    p90: percentile(sorted, 0.9),
    rawSamples,
  };
}

/**
 * Computes exact paired-sample 95% confidence interval half-width for the mean delta
 * (1.96 * s_d / sqrt(N)) using matched CRN iterations.
 */
function computePairedMeanCiHalf(
  perturbed: Float64Array,
  baseline: Float64Array
): number {
  const n = Math.min(perturbed.length, baseline.length);
  if (n <= 1) return 0;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += perturbed[i] - baseline[i];
  }
  const meanDiff = sum / n;

  let sqDiffSum = 0;
  for (let i = 0; i < n; i++) {
    const diff = perturbed[i] - baseline[i] - meanDiff;
    sqDiffSum += diff * diff;
  }

  const sampleStd = Math.sqrt(sqDiffSum / (n - 1));
  return 1.96 * (sampleStd / Math.sqrt(n));
}

/**
 * Computes a paired bootstrap 95% confidence interval half-width for the P90 delta
 * across B deterministic resamples of the paired iteration indices.
 */
function computePairedP90CiHalf(
  perturbed: Float64Array,
  baseline: Float64Array,
  seed: number,
  resamples = 48
): number {
  const n = Math.min(perturbed.length, baseline.length);
  if (n <= 1) return 0;

  const rand = createRng(seed);
  const bootDeltas = new Array<number>(resamples);
  const baseBoot = new Float64Array(n);
  const pertBoot = new Float64Array(n);
  const p90Idx = Math.min(n - 1, Math.floor(n * 0.9));

  for (let b = 0; b < resamples; b++) {
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rand() * n);
      baseBoot[i] = baseline[idx];
      pertBoot[i] = perturbed[idx];
    }
    baseBoot.sort();
    pertBoot.sort();
    bootDeltas[b] = pertBoot[p90Idx] - baseBoot[p90Idx];
  }

  bootDeltas.sort((a, b) => a - b);
  const lo = percentile(bootDeltas, 0.025);
  const hi = percentile(bootDeltas, 0.975);
  return Math.max(0, (hi - lo) / 2);
}

function scaleBottleneck(b: FclBottleneckParameter, factor: number): FclBottleneckParameter {
  const nextProb = Math.max(0, Math.min(100, b.probabilityPct * factor));
  const nextMin = Math.max(0, b.minDelayDays * factor);
  const nextMode = Math.max(nextMin, b.modeDelayDays * factor);
  const nextMax = Math.max(nextMode, b.maxDelayDays * factor);
  return {
    ...b,
    probabilityPct: nextProb,
    minDelayDays: nextMin,
    modeDelayDays: nextMode,
    maxDelayDays: nextMax,
  };
}

function computeTornadoSensitivity(
  mcConfig: FclMonteCarloConfig,
  enabledBottlenecks: FclBottleneckParameter[],
  priorityStr: string,
  destStr: string,
  volumeTeu: number
): TornadoSensitivityDriver[] {
  if (enabledBottlenecks.length === 0) return [];

  const baseDeterministic =
    Math.max(1, mcConfig.baseOceanTransitDays) + Math.max(0, mcConfig.landsideHandlingDays);
  const voyageVol = Math.max(0, mcConfig.voyageVolatilityDays);
  const evalRuns = 600;
  const crnSeed =
    typeof mcConfig.randomSeed === 'number' && Number.isFinite(mcConfig.randomSeed)
      ? (Math.floor(mcConfig.randomSeed) ^ 0x5f3759df) >>> 0
      : 42197;

  const baseline = evaluateSweepSamples(
    baseDeterministic,
    voyageVol,
    mcConfig.distributionModel,
    enabledBottlenecks,
    priorityStr,
    destStr,
    volumeTeu,
    evalRuns,
    crnSeed
  );

  const drivers: TornadoSensitivityDriver[] = [];
  let driverSeq = 0;

  const pushDriver = (
    meta: {
      id: string;
      name: string;
      shortName: string;
      domainGroup: SensitivityDomainGroup;
      isComposite?: boolean;
      lowCaseLabel: string;
      highCaseLabel: string;
    },
    lowList: FclBottleneckParameter[],
    highList: FclBottleneckParameter[]
  ) => {
    driverSeq += 1;
    const lowStats = evaluateSweepSamples(
      baseDeterministic,
      voyageVol,
      mcConfig.distributionModel,
      lowList,
      priorityStr,
      destStr,
      volumeTeu,
      evalRuns,
      crnSeed
    );
    const highStats = evaluateSweepSamples(
      baseDeterministic,
      voyageVol,
      mcConfig.distributionModel,
      highList,
      priorityStr,
      destStr,
      volumeTeu,
      evalRuns,
      crnSeed
    );

    const lowMeanDelta = Math.min(0, lowStats.mean - baseline.mean);
    const highMeanDelta = Math.max(0, highStats.mean - baseline.mean);
    const lowP90Delta = Math.min(0, lowStats.p90 - baseline.p90);
    const highP90Delta = Math.max(0, highStats.p90 - baseline.p90);

    const lowMeanCiHalf = computePairedMeanCiHalf(lowStats.rawSamples, baseline.rawSamples);
    const highMeanCiHalf = computePairedMeanCiHalf(highStats.rawSamples, baseline.rawSamples);
    const lowP90CiHalf = computePairedP90CiHalf(
      lowStats.rawSamples,
      baseline.rawSamples,
      crnSeed + driverSeq * 97 + 11
    );
    const highP90CiHalf = computePairedP90CiHalf(
      highStats.rawSamples,
      baseline.rawSamples,
      crnSeed + driverSeq * 97 + 53
    );

    drivers.push({
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      domainGroup: meta.domainGroup,
      isComposite: meta.isComposite,
      baselineMeanDays: baseline.mean,
      lowMeanDays: baseline.mean + lowMeanDelta,
      highMeanDays: baseline.mean + highMeanDelta,
      lowMeanDelta,
      highMeanDelta,
      lowMeanCiHalf,
      highMeanCiHalf,
      meanSwingDays: highMeanDelta - lowMeanDelta,
      baselineP90Days: baseline.p90,
      lowP90Days: baseline.p90 + lowP90Delta,
      highP90Days: baseline.p90 + highP90Delta,
      lowP90Delta,
      highP90Delta,
      lowP90CiHalf,
      highP90CiHalf,
      p90SwingDays: highP90Delta - lowP90Delta,
      ciSampleCount: evalRuns,
      lowCaseLabel: meta.lowCaseLabel,
      highCaseLabel: meta.highCaseLabel,
    });
  };

  // 1. Individual enabled bottleneck factors (-50% mitigated vs +50% stressed)
  for (let i = 0; i < enabledBottlenecks.length; i++) {
    const b = enabledBottlenecks[i];
    const domainGroup = classifyDomainGroup(b);
    const lowList = enabledBottlenecks.map((item, idx) =>
      idx === i ? scaleBottleneck(item, 0.5) : item
    );
    const highList = enabledBottlenecks.map((item, idx) =>
      idx === i ? scaleBottleneck(item, 1.5) : item
    );

    pushDriver(
      {
        id: b.id,
        name: b.name,
        shortName: shortenDriverLabel(b.name),
        domainGroup,
        lowCaseLabel: '-50% exposure & delay',
        highCaseLabel: '+50% exposure & delay',
      },
      lowList,
      highList
    );
  }

  // 2. Composite Port Dwell Time sensitivity driver (when >= 2 port dwell factors are active)
  const portDwellIndices = enabledBottlenecks
    .map((b, idx) => (classifyDomainGroup(b) === 'port-dwell' ? idx : -1))
    .filter((idx) => idx >= 0);

  if (portDwellIndices.length >= 2) {
    const portIndexSet = new Set(portDwellIndices);
    const lowList = enabledBottlenecks.map((item, idx) =>
      portIndexSet.has(idx) ? scaleBottleneck(item, 0.5) : item
    );
    const highList = enabledBottlenecks.map((item, idx) =>
      portIndexSet.has(idx) ? scaleBottleneck(item, 1.5) : item
    );

    pushDriver(
      {
        id: 'composite-port-dwell',
        name: 'Combined Port Dwell Time',
        shortName: 'Combined Port Dwell',
        domainGroup: 'port-dwell',
        isComposite: true,
        lowCaseLabel: '-50% across all port & hub dwell stages',
        highCaseLabel: '+50% across all port & hub dwell stages',
      },
      lowList,
      highList
    );
  }

  // 3. Composite Customs Delays driver (when >= 2 customs factors are active, or explicit customs stress)
  const customsIndices = enabledBottlenecks
    .map((b, idx) => (classifyDomainGroup(b) === 'customs' ? idx : -1))
    .filter((idx) => idx >= 0);

  if (customsIndices.length >= 2) {
    const customsIndexSet = new Set(customsIndices);
    const lowList = enabledBottlenecks.map((item, idx) =>
      customsIndexSet.has(idx) ? scaleBottleneck(item, 0.5) : item
    );
    const highList = enabledBottlenecks.map((item, idx) =>
      customsIndexSet.has(idx) ? scaleBottleneck(item, 1.5) : item
    );

    pushDriver(
      {
        id: 'composite-customs-delays',
        name: 'Combined Customs Delays',
        shortName: 'Combined Customs',
        domainGroup: 'customs',
        isComposite: true,
        lowCaseLabel: '-50% across all customs & exam holds',
        highCaseLabel: '+50% across all customs & exam holds',
      },
      lowList,
      highList
    );
  }

  return drivers.sort((a, b) => b.meanSwingDays - a.meanSwingDays);
}

self.onmessage = (e: MessageEvent) => {
  const {
    type,
    runs,
    tasks,
    priority,
    destination,
    fclVolume,
    baseTime,
    freightDelayVar,
    config,
  } = e.data;

  if (type === 'simulate') {
    const samples: number[] = [];
    for (let j = 0; j < runs; j++) {
      let runTime = 0;
      for (let i = 0; i < tasks.length; i++) {
        const taskName = tasks[i];
        let modifier = 1.0;
        if (priority === 'Urgent') modifier = 0.7;
        if (priority === 'Low') modifier = 1.3;
        if (taskName === 'Customs Clearance' && destination === 'Rotterdam (NLRTM)') modifier *= 0.8;

        let stepTime = (DURATIONS[taskName] || 1) * modifier;

        if (taskName === 'Container Stuffing' || taskName === 'Port Delivery (Gate-in)') {
          stepTime += stepTime * (fclVolume - 1) * 0.15;
        }

        if (taskName === 'Vessel Departure') {
          const vesselFrequencyDays = 7;
          const consolidationWait = vesselFrequencyDays / 2 + Math.floor(fclVolume / 10);
          stepTime += consolidationWait;
        }

        if (taskName === 'Customs Clearance') {
          const isInspected = Math.random() < 0.2;
          if (isInspected) stepTime += 4.0;
        }

        const variance = 0.8 + Math.random() * 0.7;
        runTime += stepTime * variance;
      }
      samples.push(runTime);
    }
    self.postMessage({ samples });
    return;
  }

  if (type === 'distribution') {
    const samples: number[] = [];
    for (let i = 0; i < runs; i++) {
      let sampleTime = baseTime || 28;
      const z0 = sampleStandardNormal(Math.random);
      const freightDelay = z0 * freightDelayVar + (Math.random() * 2 - 1);
      sampleTime += freightDelay;
      samples.push(Math.max(5, sampleTime));
    }

    samples.sort((a, b) => a - b);
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const p50 = percentile(samples, 0.5);
    const p90 = percentile(samples, 0.9);
    const p99 = percentile(samples, 0.99);

    self.postMessage({ samples, mean, p50, p90, p99 });
    return;
  }

  if (type === 'fclBottleneckMonteCarlo') {
    const mcConfig = config as FclMonteCarloConfig;
    const iterations = Math.max(100, Math.min(25000, Math.round(mcConfig.iterations || 1000)));
    const rand = createRng(mcConfig.randomSeed);
    const volumeTeu = Math.max(1, Number(fclVolume) || 5);
    const priorityStr = String(priority || 'Standard');
    const destStr = String(destination || '');

    const priorityDelayMult = priorityStr === 'Urgent' ? 0.85 : priorityStr === 'Low' ? 1.15 : 1.0;
    const volumePressureMult = 1 + Math.min(0.65, Math.max(0, volumeTeu - 5) * 0.008);
    const customsDestMult = destStr.includes('Rotterdam') ? 0.85 : 1.0;

    const baseDeterministic =
      Math.max(1, mcConfig.baseOceanTransitDays) + Math.max(0, mcConfig.landsideHandlingDays);
    const voyageVol = Math.max(0, mcConfig.voyageVolatilityDays);

    const enabledBottlenecks = (mcConfig.bottlenecks || []).filter((b) => b.enabled);
    const triggerCounts = new Array<number>(enabledBottlenecks.length).fill(0);
    const delaySums = new Array<number>(enabledBottlenecks.length).fill(0);
    const maxDelays = new Array<number>(enabledBottlenecks.length).fill(0);

    const samples = new Array<number>(iterations);
    let totalSampleSum = 0;
    let totalAddedBottleneckDelay = 0;
    let slaBreachCount = 0;

    for (let iter = 0; iter < iterations; iter++) {
      let voyageNoise = 0;
      if (voyageVol > 0) {
        if (mcConfig.distributionModel === 'triangular') {
          voyageNoise = sampleTriangular(-voyageVol * 1.1, 0, voyageVol * 1.6, rand);
        } else if (mcConfig.distributionModel === 'lognormal') {
          const z = sampleStandardNormal(rand);
          voyageNoise = (Math.exp(0.18 * z) - 1) * (voyageVol * 4.8);
          voyageNoise = Math.max(-voyageVol * 1.8, Math.min(voyageVol * 3.5, voyageNoise));
        } else {
          voyageNoise = sampleStandardNormal(rand) * voyageVol;
        }
      }

      let runDays = Math.max(3, baseDeterministic + voyageNoise);
      let iterBottleneckDelay = 0;

      for (let bIdx = 0; bIdx < enabledBottlenecks.length; bIdx++) {
        const bottleneck = enabledBottlenecks[bIdx];
        let effectiveProb = Math.max(0, Math.min(100, bottleneck.probabilityPct)) / 100;

        if (bottleneck.category === 'carrier' && priorityStr === 'Urgent') {
          effectiveProb *= 0.72;
        } else if (bottleneck.category === 'carrier' && priorityStr === 'Low') {
          effectiveProb = Math.min(0.98, effectiveProb * 1.2);
        }

        if (bottleneck.volumeSensitive && volumeTeu > 10) {
          effectiveProb = Math.min(
            0.98,
            effectiveProb * (1 + Math.min(0.35, (volumeTeu - 10) * 0.004))
          );
        }

        if (rand() < effectiveProb) {
          let delay = sampleBottleneckDelay(bottleneck, mcConfig.distributionModel, rand);
          delay *= priorityDelayMult;
          if (bottleneck.volumeSensitive) {
            delay *= volumePressureMult;
          }
          if (bottleneck.category === 'customs') {
            delay *= customsDestMult;
          }
          triggerCounts[bIdx]++;
          delaySums[bIdx] += delay;
          if (delay > maxDelays[bIdx]) maxDelays[bIdx] = delay;
          iterBottleneckDelay += delay;
        }
      }

      runDays += iterBottleneckDelay;
      totalAddedBottleneckDelay += iterBottleneckDelay;
      samples[iter] = runDays;
      totalSampleSum += runDays;

      if (runDays > mcConfig.slaTargetDays) {
        slaBreachCount++;
      }
    }

    samples.sort((a, b) => a - b);
    const mean = totalSampleSum / iterations;
    let sqDiffSum = 0;
    for (let i = 0; i < iterations; i++) {
      const diff = samples[i] - mean;
      sqDiffSum += diff * diff;
    }
    const stdDev = Math.sqrt(sqDiffSum / iterations);

    const minVal = samples[0];
    const maxVal = samples[iterations - 1];
    const p50 = percentile(samples, 0.5);
    const p75 = percentile(samples, 0.75);
    const p90 = percentile(samples, 0.9);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);

    const riskPercentage = (slaBreachCount / iterations) * 100;
    const onTimePercentage = 100 - riskPercentage;
    const expectedBottleneckDelayDays = totalAddedBottleneckDelay / iterations;

    const binCount = 12;
    const span = Math.max(1, maxVal - minVal);
    const binWidth = span / binCount;
    const bins: FclMonteCarloBin[] = Array.from({ length: binCount }, (_, idx) => {
      const binStart = minVal + idx * binWidth;
      const binEnd = binStart + binWidth;
      return {
        range: `${Math.round(binStart)}-${Math.round(binEnd)}d`,
        minDay: binStart,
        maxDay: binEnd,
        count: 0,
        exceedsSla: binStart >= mcConfig.slaTargetDays,
      };
    });

    for (let i = 0; i < iterations; i++) {
      let bIdx = Math.floor((samples[i] - minVal) / binWidth);
      if (bIdx >= binCount) bIdx = binCount - 1;
      if (bIdx < 0) bIdx = 0;
      bins[bIdx].count++;
    }

    const bottleneckBreakdown: BottleneckAttributionStat[] = enabledBottlenecks
      .map((b, idx) => {
        const count = triggerCounts[idx];
        const sumDelay = delaySums[idx];
        return {
          id: b.id,
          name: b.name,
          category: b.category,
          triggerCount: count,
          triggerRatePct: (count / iterations) * 100,
          avgDelayWhenTriggered: count > 0 ? sumDelay / count : 0,
          avgContributionDays: sumDelay / iterations,
          maxDelayObserved: maxDelays[idx],
          shareOfAddedDelayPct:
            totalAddedBottleneckDelay > 0 ? (sumDelay / totalAddedBottleneckDelay) * 100 : 0,
        };
      })
      .sort((a, b) => b.avgContributionDays - a.avgContributionDays);

    const tornadoSensitivity = computeTornadoSensitivity(
      mcConfig,
      enabledBottlenecks,
      priorityStr,
      destStr,
      volumeTeu
    );

    self.postMessage({
      mean,
      stdDev,
      min: minVal,
      max: maxVal,
      p50,
      p75,
      p90,
      p95,
      p99,
      riskPercentage,
      onTimePercentage,
      expectedBottleneckDelayDays,
      deterministicBaselineDays: baseDeterministic,
      slaTargetDays: mcConfig.slaTargetDays,
      samplesCount: iterations,
      distributionModel: mcConfig.distributionModel,
      randomSeed: mcConfig.randomSeed,
      bins,
      bottleneckBreakdown,
      tornadoSensitivity,
      computedAt: Date.now(),
    });
  }
};
