/**
 * @fileoverview Deterministic ISO Container Load Planner & Pallet Utilization Engine.
 *
 * Computes realistic 2D floor layouts (including hybrid/pinwheel Euro-pallet rows),
 * vertical stacking layers, gross payload caps, volume/weight utilization, and
 * 20'DC vs 40'DC vs 40'HC vs LCL cost-optimal recommendations.
 */

export type ContainerTypeId = '20DC' | '40DC' | '40HC';

export type CargoUnitPresetId =
  | 'euro_pallet'
  | 'us_gma_pallet'
  | 'iso_pallet'
  | 'export_carton'
  | 'custom';

export interface ContainerSpec {
  id: ContainerTypeId;
  label: string;
  shortLabel: string;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  maxPayloadKg: number;
  internalCbm: number;
  indicativeRateUsd: number;
}

export const CONTAINER_SPECS: Record<ContainerTypeId, ContainerSpec> = {
  '20DC': {
    id: '20DC',
    label: "20' Standard Dry (20'DC)",
    shortLabel: "20'DC",
    lengthCm: 590,
    widthCm: 235,
    heightCm: 239,
    maxPayloadKg: 28200,
    internalCbm: 33.1,
    indicativeRateUsd: 2450,
  },
  '40DC': {
    id: '40DC',
    label: "40' Standard Dry (40'DC)",
    shortLabel: "40'DC",
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 239,
    maxPayloadKg: 26700,
    internalCbm: 67.6,
    indicativeRateUsd: 3850,
  },
  '40HC': {
    id: '40HC',
    label: "40' High Cube (40'HC)",
    shortLabel: "40'HC",
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 269,
    maxPayloadKg: 26500,
    internalCbm: 76.0,
    indicativeRateUsd: 4100,
  },
};

export interface CargoUnitPreset {
  id: CargoUnitPresetId;
  label: string;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg: number;
  stackable: boolean;
}

export const CARGO_UNIT_PRESETS: CargoUnitPreset[] = [
  {
    id: 'euro_pallet',
    label: 'Euro Pallet (120×80)',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 145,
    weightKg: 480,
    stackable: false,
  },
  {
    id: 'us_gma_pallet',
    label: 'US GMA Pallet (120×100)',
    lengthCm: 120,
    widthCm: 100,
    heightCm: 150,
    weightKg: 580,
    stackable: false,
  },
  {
    id: 'iso_pallet',
    label: 'ISO Industrial (120×120)',
    lengthCm: 120,
    widthCm: 120,
    heightCm: 150,
    weightKg: 650,
    stackable: false,
  },
  {
    id: 'export_carton',
    label: 'Export Carton (60×40×40)',
    lengthCm: 60,
    widthCm: 40,
    heightCm: 40,
    weightKg: 22,
    stackable: true,
  },
  {
    id: 'custom',
    label: 'Custom Unit',
    lengthCm: 100,
    widthCm: 80,
    heightCm: 110,
    weightKg: 320,
    stackable: true,
  },
];

export interface LoadPlannerInput {
  presetId: CargoUnitPresetId;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg: number;
  quantity: number;
  stackable: boolean;
  allowRotation: boolean;
}

export interface PlacedFloorSlot {
  xCm: number;
  yCm: number;
  lengthCm: number;
  widthCm: number;
  rotated: boolean;
  index: number;
  filled: boolean;
  stackedCount: number;
}

export interface ContainerEvaluation {
  spec: ContainerSpec;
  fitsSingleUnit: boolean;
  floorSlotsPerContainer: number;
  maxLayers: number;
  geometricCapacityPerContainer: number;
  weightCapacityPerContainer: number;
  effectiveUnitsPerContainer: number;
  containersRequired: number;
  limitingFactor: 'floor' | 'volume' | 'weight' | 'oversized';
  floorUtilizationPct: number;
  volumeUtilizationPct: number;
  weightUtilizationPct: number;
  estimatedTotalFreightUsd: number;
  firstContainerSlots: PlacedFloorSlot[];
  firstContainerLoadedUnits: number;
}

export interface LclOptionEvaluation {
  chargeableWm: number;
  estimatedTotalFreightUsd: number;
  feasible: boolean;
  reason: string;
}

export interface LoadPlanSummary {
  totalUnits: number;
  totalVolumeCbm: number;
  totalWeightKg: number;
  evaluations: Record<ContainerTypeId, ContainerEvaluation>;
  lclOption: LclOptionEvaluation;
  recommendedMode: 'LCL' | ContainerTypeId;
  recommendationReason: string;
  savingsVsNextBestUsd: number;
}

interface FloorLayoutCandidate {
  slots: Array<{ xCm: number; yCm: number; lengthCm: number; widthCm: number; rotated: boolean }>;
}

function buildUniformGrid(
  containerL: number,
  containerW: number,
  unitL: number,
  unitW: number,
  rotated: boolean
): FloorLayoutCandidate {
  const cols = Math.floor(containerL / unitL);
  const rows = Math.floor(containerW / unitW);
  const slots: FloorLayoutCandidate['slots'] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      slots.push({
        xCm: c * unitL,
        yCm: r * unitW,
        lengthCm: unitL,
        widthCm: unitW,
        rotated,
      });
    }
  }
  return { slots };
}

/**
 * Checks uniform normal, uniform rotated, and mixed two-zone (pinwheel) layouts
 * along the container length so standard Euro Pallets achieve realistic capacities
 * (e.g. 11 in 20'DC, 25 in 40'DC/40'HC).
 */
function computeBestFloorLayout(
  containerL: number,
  containerW: number,
  unitL: number,
  unitW: number,
  allowRotation: boolean
): FloorLayoutCandidate {
  const safeL = Math.max(1, unitL);
  const safeW = Math.max(1, unitW);

  let best = buildUniformGrid(containerL, containerW, safeL, safeW, false);

  if (!allowRotation || safeL === safeW) {
    return best;
  }

  const rotatedGrid = buildUniformGrid(containerL, containerW, safeW, safeL, true);
  if (rotatedGrid.slots.length > best.slots.length) {
    best = rotatedGrid;
  }

  // Hybrid Zone-A (normal) + Zone-B (rotated) along length X
  const maxColsA = Math.floor(containerL / safeL);
  const rowsA = Math.floor(containerW / safeW);
  const rowsB = Math.floor(containerW / safeL);

  if (rowsA > 0 && rowsB > 0) {
    for (let colsA = 1; colsA <= maxColsA; colsA++) {
      const usedX = colsA * safeL;
      const remX = containerL - usedX;
      const colsB = Math.floor(remX / safeW);
      const total = colsA * rowsA + colsB * rowsB;
      if (total > best.slots.length) {
        const slots: FloorLayoutCandidate['slots'] = [];
        for (let c = 0; c < colsA; c++) {
          for (let r = 0; r < rowsA; r++) {
            slots.push({ xCm: c * safeL, yCm: r * safeW, lengthCm: safeL, widthCm: safeW, rotated: false });
          }
        }
        for (let c = 0; c < colsB; c++) {
          for (let r = 0; r < rowsB; r++) {
            slots.push({ xCm: usedX + c * safeW, yCm: r * safeL, lengthCm: safeW, widthCm: safeL, rotated: true });
          }
        }
        best = { slots };
      }
    }

    // Hybrid Zone-A (rotated) + Zone-B (normal) along length X
    const maxColsRot = Math.floor(containerL / safeW);
    for (let colsA = 1; colsA <= maxColsRot; colsA++) {
      const usedX = colsA * safeW;
      const remX = containerL - usedX;
      const colsB = Math.floor(remX / safeL);
      const total = colsA * rowsB + colsB * rowsA;
      if (total > best.slots.length) {
        const slots: FloorLayoutCandidate['slots'] = [];
        for (let c = 0; c < colsA; c++) {
          for (let r = 0; r < rowsB; r++) {
            slots.push({ xCm: c * safeW, yCm: r * safeL, lengthCm: safeW, widthCm: safeL, rotated: true });
          }
        }
        for (let c = 0; c < colsB; c++) {
          for (let r = 0; r < rowsA; r++) {
            slots.push({ xCm: usedX + c * safeL, yCm: r * safeW, lengthCm: safeL, widthCm: safeW, rotated: false });
          }
        }
        best = { slots };
      }
    }
  }

  return best;
}

export function evaluateContainerLoadPlan(input: LoadPlannerInput): LoadPlanSummary {
  const lengthCm = Math.max(10, Math.min(1200, input.lengthCm));
  const widthCm = Math.max(10, Math.min(235, input.widthCm));
  const heightCm = Math.max(10, Math.min(269, input.heightCm));
  const weightKg = Math.max(0.5, input.weightKg);
  const quantity = Math.max(1, Math.min(20000, Math.round(input.quantity)));

  const unitCbm = (lengthCm * widthCm * heightCm) / 1_000_000;
  const totalVolumeCbm = unitCbm * quantity;
  const totalWeightKg = weightKg * quantity;

  const evaluations = {} as Record<ContainerTypeId, ContainerEvaluation>;

  (['20DC', '40DC', '40HC'] as ContainerTypeId[]).forEach((cid) => {
    const spec = CONTAINER_SPECS[cid];
    const layout = computeBestFloorLayout(
      spec.lengthCm,
      spec.widthCm,
      lengthCm,
      widthCm,
      input.allowRotation
    );
    const fitsHeight = heightCm <= spec.heightCm;
    const fitsSingleUnit = fitsHeight && layout.slots.length > 0 && weightKg <= spec.maxPayloadKg;

    const maxLayers = fitsHeight
      ? input.stackable
        ? Math.max(1, Math.floor(spec.heightCm / heightCm))
        : 1
      : 0;

    const floorSlotsPerContainer = fitsSingleUnit ? layout.slots.length : 0;
    const geometricCapacityPerContainer = floorSlotsPerContainer * maxLayers;
    const weightCapacityPerContainer = fitsSingleUnit
      ? Math.max(1, Math.floor(spec.maxPayloadKg / weightKg))
      : 0;

    const effectiveUnitsPerContainer = fitsSingleUnit
      ? Math.min(geometricCapacityPerContainer, weightCapacityPerContainer)
      : 0;

    const containersRequired =
      effectiveUnitsPerContainer > 0 ? Math.ceil(quantity / effectiveUnitsPerContainer) : 0;

    let limitingFactor: ContainerEvaluation['limitingFactor'] = 'floor';
    if (!fitsSingleUnit) {
      limitingFactor = 'oversized';
    } else if (weightCapacityPerContainer < geometricCapacityPerContainer) {
      limitingFactor = 'weight';
    } else if (input.stackable && maxLayers > 1) {
      limitingFactor = 'volume';
    } else {
      limitingFactor = 'floor';
    }

    const firstContainerLoadedUnits = Math.min(quantity, effectiveUnitsPerContainer);

    // Distribute loaded units across floor slots (fill floor first, then stack layers)
    const firstContainerSlots: PlacedFloorSlot[] = layout.slots.map((slot, idx) => {
      if (!fitsSingleUnit || firstContainerLoadedUnits === 0) {
        return { ...slot, index: idx + 1, filled: false, stackedCount: 0 };
      }
      const baseLayerFilled = idx < firstContainerLoadedUnits ? 1 : 0;
      let extraLayers = 0;
      if (baseLayerFilled && firstContainerLoadedUnits > floorSlotsPerContainer) {
        const remainingAboveFirst = firstContainerLoadedUnits - floorSlotsPerContainer;
        const fullExtra = Math.floor(remainingAboveFirst / floorSlotsPerContainer);
        const partialExtra = idx < remainingAboveFirst % floorSlotsPerContainer ? 1 : 0;
        extraLayers = fullExtra + partialExtra;
      }
      const stackedCount = Math.min(maxLayers, baseLayerFilled + extraLayers);
      return {
        ...slot,
        index: idx + 1,
        filled: stackedCount > 0,
        stackedCount,
      };
    });

    const totalFloorAreaCm2 = spec.lengthCm * spec.widthCm;
    const occupiedFloorCm2 = firstContainerSlots
      .filter((s) => s.filled)
      .reduce((acc, s) => acc + s.lengthCm * s.widthCm, 0);

    const floorUtilizationPct =
      containersRequired > 0 ? Math.min(100, (occupiedFloorCm2 / totalFloorAreaCm2) * 100) : 0;
    const volumeUtilizationPct =
      containersRequired > 0
        ? Math.min(100, (totalVolumeCbm / (containersRequired * spec.internalCbm)) * 100)
        : 0;
    const weightUtilizationPct =
      containersRequired > 0
        ? Math.min(100, (totalWeightKg / (containersRequired * spec.maxPayloadKg)) * 100)
        : 0;

    evaluations[cid] = {
      spec,
      fitsSingleUnit,
      floorSlotsPerContainer,
      maxLayers,
      geometricCapacityPerContainer,
      weightCapacityPerContainer,
      effectiveUnitsPerContainer,
      containersRequired,
      limitingFactor,
      floorUtilizationPct,
      volumeUtilizationPct,
      weightUtilizationPct,
      estimatedTotalFreightUsd: containersRequired * spec.indicativeRateUsd,
      firstContainerSlots,
      firstContainerLoadedUnits,
    };
  });

  // LCL evaluation (1 W/M = max(CBM, Metric Tonnes))
  const chargeableWm = Math.max(1, totalVolumeCbm, totalWeightKg / 1000);
  const lclFeasible = chargeableWm <= 22 && heightCm <= 220;
  const lclFreightUsd = Math.round(chargeableWm * 118 + 380);
  const lclOption: LclOptionEvaluation = {
    chargeableWm,
    estimatedTotalFreightUsd: lclFreightUsd,
    feasible: lclFeasible,
    reason: lclFeasible
      ? `Chargeable ${chargeableWm.toFixed(1)} W/M × $118 + $380 CFS handling`
      : chargeableWm > 22
        ? 'Exceeds economical LCL threshold (>22 W/M) — FCL container preferred'
        : 'Unit height exceeds standard LCL CFS door clearance (220 cm)',
  };

  // Pick cost-optimal feasible option
  const candidates: Array<{ mode: 'LCL' | ContainerTypeId; cost: number; label: string }> = [];
  if (lclOption.feasible) {
    candidates.push({ mode: 'LCL', cost: lclOption.estimatedTotalFreightUsd, label: 'LCL Consolidation' });
  }
  (['20DC', '40DC', '40HC'] as ContainerTypeId[]).forEach((cid) => {
    const ev = evaluations[cid];
    if (ev.fitsSingleUnit && ev.containersRequired > 0) {
      candidates.push({
        mode: cid,
        cost: ev.estimatedTotalFreightUsd,
        label: `${ev.containersRequired}× ${ev.spec.shortLabel}`,
      });
    }
  });

  candidates.sort((a, b) => a.cost - b.cost);
  const best = candidates[0] || { mode: '40HC' as const, cost: 0, label: "40'HC" };
  const runnerUp = candidates[1];
  const savingsVsNextBestUsd = runnerUp ? Math.max(0, runnerUp.cost - best.cost) : 0;

  let recommendationReason = '';
  if (best.mode === 'LCL') {
    recommendationReason = `LCL consolidation saves $${savingsVsNextBestUsd.toLocaleString()} vs. booking a dedicated 20'DC at ${totalVolumeCbm.toFixed(1)} CBM.`;
  } else {
    const bestEv = evaluations[best.mode];
    recommendationReason = `${bestEv.containersRequired}× ${bestEv.spec.shortLabel} minimizes total ocean spend ($${bestEv.estimatedTotalFreightUsd.toLocaleString()}) with ${bestEv.volumeUtilizationPct.toFixed(0)}% cube / ${bestEv.weightUtilizationPct.toFixed(0)}% payload utilization.`;
  }

  return {
    totalUnits: quantity,
    totalVolumeCbm,
    totalWeightKg,
    evaluations,
    lclOption,
    recommendedMode: best.mode,
    recommendationReason,
    savingsVsNextBestUsd,
  };
}
