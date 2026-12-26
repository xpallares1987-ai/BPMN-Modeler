/**
 * @fileoverview Multi-lane RFQ & carrier tender bid scoring, allocation split, and CSV export engine.
 */

export interface RfqCarrierBid {
  id: string;
  carrier: string;
  serviceLoop: string;
  allInRateUsd: number;
  transitDays: number;
  onTimePct: number;
  co2KgPerFeu: number;
  freeTimeDays: number;
  allocationPct: number;
}

export interface RfqLane {
  id: string;
  laneCode: string;
  originPort: string;
  destinationPort: string;
  annualVolumeFeu: number;
  equipmentType: '20DC' | '40DC' | '40HC' | '40RF';
  targetRateUsd: number;
  bids: RfqCarrierBid[];
}

export interface RfqScoringWeights {
  cost: number;
  transit: number;
  reliability: number;
  emissions: number;
}

export interface ScoredCarrierBid extends RfqCarrierBid {
  weightedScore: number;
  costScore: number;
  transitScore: number;
  reliabilityScore: number;
  emissionsScore: number;
  rank: number;
  annualSpendAtFullVolumeUsd: number;
  allocatedFeu: number;
  allocatedSpendUsd: number;
  varianceVsTargetPct: number;
}

export interface RfqLaneSummary {
  laneId: string;
  laneCode: string;
  totalAllocationPct: number;
  allocatedFeu: number;
  allocatedAnnualSpendUsd: number;
  baselineTargetSpendUsd: number;
  savingsVsTargetUsd: number;
  weightedAvgTransitDays: number;
  weightedAvgOnTimePct: number;
  scoredBids: ScoredCarrierBid[];
  bestOverallCarrier: string;
}

export const DEFAULT_RFQ_WEIGHTS: RfqScoringWeights = {
  cost: 45,
  transit: 20,
  reliability: 25,
  emissions: 10,
};

export const RFQ_STORAGE_KEY = 'seaflow-rfq-tenders-v1';

export function createSeedRfqLanes(): RfqLane[] {
  return [
    {
      id: 'lane-sha-rtm',
      laneCode: 'CNSHA → NLRTM',
      originPort: 'Shanghai (CNSHA)',
      destinationPort: 'Rotterdam (NLRTM)',
      annualVolumeFeu: 180,
      equipmentType: '40HC',
      targetRateUsd: 2650,
      bids: [
        { id: 'b-1', carrier: 'Maersk', serviceLoop: 'AE10', allInRateUsd: 2790, transitDays: 31, onTimePct: 86, co2KgPerFeu: 1920, freeTimeDays: 7, allocationPct: 40 },
        { id: 'b-2', carrier: 'MSC', serviceLoop: 'Griffin', allInRateUsd: 2540, transitDays: 34, onTimePct: 79, co2KgPerFeu: 2150, freeTimeDays: 5, allocationPct: 35 },
        { id: 'b-3', carrier: 'CMA CGM', serviceLoop: 'FAL1', allInRateUsd: 2680, transitDays: 32, onTimePct: 84, co2KgPerFeu: 1840, freeTimeDays: 6, allocationPct: 25 },
        { id: 'b-4', carrier: 'Hapag-Lloyd', serviceLoop: 'FE2', allInRateUsd: 2880, transitDays: 30, onTimePct: 89, co2KgPerFeu: 1980, freeTimeDays: 7, allocationPct: 0 },
      ],
    },
    {
      id: 'lane-szx-lax',
      laneCode: 'CNSZX → USLAX',
      originPort: 'Shenzhen (CNSZX)',
      destinationPort: 'Los Angeles (USLAX)',
      annualVolumeFeu: 240,
      equipmentType: '40HC',
      targetRateUsd: 3100,
      bids: [
        { id: 'b-5', carrier: 'COSCO', serviceLoop: 'AAS2', allInRateUsd: 2920, transitDays: 18, onTimePct: 80, co2KgPerFeu: 1620, freeTimeDays: 5, allocationPct: 40 },
        { id: 'b-6', carrier: 'ONE', serviceLoop: 'FP1', allInRateUsd: 3080, transitDays: 16, onTimePct: 87, co2KgPerFeu: 1510, freeTimeDays: 6, allocationPct: 40 },
        { id: 'b-7', carrier: 'Evergreen', serviceLoop: 'HTW', allInRateUsd: 2990, transitDays: 17, onTimePct: 82, co2KgPerFeu: 1590, freeTimeDays: 4, allocationPct: 20 },
      ],
    },
    {
      id: 'lane-vlc-nyc',
      laneCode: 'ESVLC → USNYC',
      originPort: 'Valencia (ESVLC)',
      destinationPort: 'New York (USNYC)',
      annualVolumeFeu: 95,
      equipmentType: '40DC',
      targetRateUsd: 2250,
      bids: [
        { id: 'b-8', carrier: 'Hapag-Lloyd', serviceLoop: 'AL4', allInRateUsd: 2320, transitDays: 14, onTimePct: 90, co2KgPerFeu: 1090, freeTimeDays: 7, allocationPct: 60 },
        { id: 'b-9', carrier: 'MSC', serviceLoop: 'MEDUSEC', allInRateUsd: 2140, transitDays: 17, onTimePct: 81, co2KgPerFeu: 1210, freeTimeDays: 5, allocationPct: 40 },
      ],
    },
  ];
}

function normalizeInverseScore(value: number, min: number, max: number): number {
  if (max <= min) return 100;
  return Math.max(0, Math.min(100, ((max - value) / (max - min)) * 100));
}

function normalizeDirectScore(value: number, min: number, max: number): number {
  if (max <= min) return 100;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

export function evaluateRfqLane(
  lane: RfqLane,
  weights: RfqScoringWeights = DEFAULT_RFQ_WEIGHTS
): RfqLaneSummary {
  const totalWeight = Math.max(
    1,
    weights.cost + weights.transit + weights.reliability + weights.emissions
  );

  if (lane.bids.length === 0) {
    return {
      laneId: lane.id,
      laneCode: lane.laneCode,
      totalAllocationPct: 0,
      allocatedFeu: 0,
      allocatedAnnualSpendUsd: 0,
      baselineTargetSpendUsd: lane.annualVolumeFeu * lane.targetRateUsd,
      savingsVsTargetUsd: 0,
      weightedAvgTransitDays: 0,
      weightedAvgOnTimePct: 0,
      scoredBids: [],
      bestOverallCarrier: '—',
    };
  }

  const rates = lane.bids.map((b) => b.allInRateUsd);
  const transits = lane.bids.map((b) => b.transitDays);
  const reliabilities = lane.bids.map((b) => b.onTimePct);
  const emissions = lane.bids.map((b) => b.co2KgPerFeu);

  const minRate = Math.min(...rates);
  const maxRate = Math.max(...rates);
  const minTransit = Math.min(...transits);
  const maxTransit = Math.max(...transits);
  const minRel = Math.min(...reliabilities);
  const maxRel = Math.max(...reliabilities);
  const minCo2 = Math.min(...emissions);
  const maxCo2 = Math.max(...emissions);

  const scoredUnsorted: ScoredCarrierBid[] = lane.bids.map((bid) => {
    const costScore = normalizeInverseScore(bid.allInRateUsd, minRate, maxRate);
    const transitScore = normalizeInverseScore(bid.transitDays, minTransit, maxTransit);
    const reliabilityScore = normalizeDirectScore(bid.onTimePct, minRel, maxRel);
    const emissionsScore = normalizeInverseScore(bid.co2KgPerFeu, minCo2, maxCo2);

    const weightedScore =
      (costScore * weights.cost +
        transitScore * weights.transit +
        reliabilityScore * weights.reliability +
        emissionsScore * weights.emissions) /
      totalWeight;

    const allocatedFeu = Math.round((lane.annualVolumeFeu * Math.max(0, bid.allocationPct)) / 100);
    const varianceVsTargetPct =
      lane.targetRateUsd > 0
        ? ((bid.allInRateUsd - lane.targetRateUsd) / lane.targetRateUsd) * 100
        : 0;

    return {
      ...bid,
      weightedScore: Number(weightedScore.toFixed(1)),
      costScore: Number(costScore.toFixed(1)),
      transitScore: Number(transitScore.toFixed(1)),
      reliabilityScore: Number(reliabilityScore.toFixed(1)),
      emissionsScore: Number(emissionsScore.toFixed(1)),
      rank: 0,
      annualSpendAtFullVolumeUsd: Math.round(lane.annualVolumeFeu * bid.allInRateUsd),
      allocatedFeu,
      allocatedSpendUsd: Math.round(allocatedFeu * bid.allInRateUsd),
      varianceVsTargetPct: Number(varianceVsTargetPct.toFixed(1)),
    };
  });

  const ranked = [...scoredUnsorted].sort((a, b) => b.weightedScore - a.weightedScore);
  ranked.forEach((b, idx) => {
    b.rank = idx + 1;
  });

  const totalAllocationPct = lane.bids.reduce((acc, b) => acc + Math.max(0, b.allocationPct), 0);
  const allocatedFeu = ranked.reduce((acc, b) => acc + b.allocatedFeu, 0);
  const allocatedAnnualSpendUsd = ranked.reduce((acc, b) => acc + b.allocatedSpendUsd, 0);
  const baselineTargetSpendUsd = Math.round(lane.annualVolumeFeu * lane.targetRateUsd);
  const savingsVsTargetUsd =
    totalAllocationPct > 0
      ? Math.round(allocatedFeu * lane.targetRateUsd - allocatedAnnualSpendUsd)
      : 0;

  const allocWeightSum = ranked.reduce((acc, b) => acc + Math.max(0, b.allocationPct), 0);
  const weightedAvgTransitDays =
    allocWeightSum > 0
      ? ranked.reduce((acc, b) => acc + b.transitDays * Math.max(0, b.allocationPct), 0) /
        allocWeightSum
      : 0;
  const weightedAvgOnTimePct =
    allocWeightSum > 0
      ? ranked.reduce((acc, b) => acc + b.onTimePct * Math.max(0, b.allocationPct), 0) /
        allocWeightSum
      : 0;

  return {
    laneId: lane.id,
    laneCode: lane.laneCode,
    totalAllocationPct,
    allocatedFeu,
    allocatedAnnualSpendUsd,
    baselineTargetSpendUsd,
    savingsVsTargetUsd,
    weightedAvgTransitDays: Number(weightedAvgTransitDays.toFixed(1)),
    weightedAvgOnTimePct: Number(weightedAvgOnTimePct.toFixed(1)),
    scoredBids: ranked,
    bestOverallCarrier: ranked[0]?.carrier ?? '—',
  };
}

export function buildRfqCsv(lanes: RfqLane[], weights: RfqScoringWeights): string {
  const header = [
    'Lane',
    'Equipment',
    'Annual FEU',
    'Target Rate (USD)',
    'Rank',
    'Carrier',
    'Service Loop',
    'Rate (USD)',
    'Transit Days',
    'On-Time %',
    'CO2 kg/FEU',
    'Weighted Score',
    'Allocation %',
    'Allocated FEU',
    'Allocated Spend (USD)',
  ];
  const rows: string[][] = [header];
  for (const lane of lanes) {
    const summary = evaluateRfqLane(lane, weights);
    for (const bid of summary.scoredBids) {
      rows.push([
        lane.laneCode,
        lane.equipmentType,
        String(lane.annualVolumeFeu),
        String(lane.targetRateUsd),
        String(bid.rank),
        bid.carrier,
        bid.serviceLoop,
        String(bid.allInRateUsd),
        String(bid.transitDays),
        String(bid.onTimePct),
        String(bid.co2KgPerFeu),
        String(bid.weightedScore),
        String(bid.allocationPct),
        String(bid.allocatedFeu),
        String(bid.allocatedSpendUsd),
      ]);
    }
  }
  return rows
    .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
