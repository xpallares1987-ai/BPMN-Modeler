/**
 * @fileoverview Warehouse CFS consolidation & cutoff scheduling engine.
 */

export interface CfsCargoLot {
  id: string;
  bookingRef: string;
  shipper: string;
  commodity: string;
  pieces: number;
  volumeCbm: number;
  weightKg: number;
  hazmat: boolean;
  received: boolean;
}

export interface CfsConsolidationBox {
  id: string;
  consolRef: string;
  laneCode: string;
  equipmentType: '20DC' | '40DC' | '40HC';
  maxVolumeCbm: number;
  maxWeightKg: number;
  cfsCutoffIso: string;
  etdIso: string;
  warehouseBay: string;
  lots: CfsCargoLot[];
}

export interface CfsBoxUtilization {
  usedVolumeCbm: number;
  usedWeightKg: number;
  volumePct: number;
  weightPct: number;
  remainingVolumeCbm: number;
  remainingWeightKg: number;
  receivedLots: number;
  totalLots: number;
  status: 'Open' | 'Optimal' | 'Near Full' | 'Overloaded';
}

export const CFS_STORAGE_KEY = 'seaflow-cfs-consolidations-v1';

export const CFS_CONTAINER_LIMITS: Record<
  CfsConsolidationBox['equipmentType'],
  { maxVolumeCbm: number; maxWeightKg: number }
> = {
  '20DC': { maxVolumeCbm: 28, maxWeightKg: 21500 },
  '40DC': { maxVolumeCbm: 58, maxWeightKg: 26200 },
  '40HC': { maxVolumeCbm: 67, maxWeightKg: 26000 },
};

function offsetDateIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function createSeedCfsBoxes(): CfsConsolidationBox[] {
  return [
    {
      id: 'cfs-1',
      consolRef: 'CNS-SHA-2601',
      laneCode: 'CNSHA → NLRTM',
      equipmentType: '40HC',
      maxVolumeCbm: 67,
      maxWeightKg: 26000,
      cfsCutoffIso: offsetDateIso(2),
      etdIso: offsetDateIso(5),
      warehouseBay: 'Dock A-04',
      lots: [
        { id: 'lot-1', bookingRef: 'LCL-4410', shipper: 'Apex Electronics', commodity: 'LED Drivers', pieces: 18, volumeCbm: 21.4, weightKg: 6200, hazmat: false, received: true },
        { id: 'lot-2', bookingRef: 'LCL-4415', shipper: 'Nordic Home Co.', commodity: 'Flat-pack Furniture', pieces: 32, volumeCbm: 24.8, weightKg: 7100, hazmat: false, received: true },
        { id: 'lot-3', bookingRef: 'LCL-4422', shipper: 'Helios Industrial', commodity: 'Valves & Pumps', pieces: 10, volumeCbm: 9.2, weightKg: 5400, hazmat: false, received: false },
      ],
    },
    {
      id: 'cfs-2',
      consolRef: 'CNS-SZX-2604',
      laneCode: 'CNSZX → USLAX',
      equipmentType: '40DC',
      maxVolumeCbm: 58,
      maxWeightKg: 26200,
      cfsCutoffIso: offsetDateIso(4),
      etdIso: offsetDateIso(8),
      warehouseBay: 'Dock B-11',
      lots: [
        { id: 'lot-4', bookingRef: 'LCL-8801', shipper: 'Pacific Gear Ltd.', commodity: 'Apparel Cartons', pieces: 65, volumeCbm: 28.5, weightKg: 4900, hazmat: false, received: true },
        { id: 'lot-5', bookingRef: 'LCL-8809', shipper: 'WestCoast Fitness', commodity: 'Dumbbells & Mats', pieces: 22, volumeCbm: 11.2, weightKg: 10800, hazmat: false, received: false },
      ],
    },
  ];
}

export function evaluateCfsBoxUtilization(box: CfsConsolidationBox): CfsBoxUtilization {
  const usedVolumeCbm = Number(box.lots.reduce((acc, l) => acc + Math.max(0, l.volumeCbm), 0).toFixed(2));
  const usedWeightKg = Math.round(box.lots.reduce((acc, l) => acc + Math.max(0, l.weightKg), 0));
  const volumePct = box.maxVolumeCbm > 0 ? Number(((usedVolumeCbm / box.maxVolumeCbm) * 100).toFixed(1)) : 0;
  const weightPct = box.maxWeightKg > 0 ? Number(((usedWeightKg / box.maxWeightKg) * 100).toFixed(1)) : 0;
  const receivedLots = box.lots.filter((l) => l.received).length;

  let status: CfsBoxUtilization['status'] = 'Open';
  if (volumePct > 100 || weightPct > 100) {
    status = 'Overloaded';
  } else if (volumePct >= 88 || weightPct >= 88) {
    status = 'Near Full';
  } else if (volumePct >= 65 || weightPct >= 65) {
    status = 'Optimal';
  }

  return {
    usedVolumeCbm,
    usedWeightKg,
    volumePct,
    weightPct,
    remainingVolumeCbm: Number(Math.max(0, box.maxVolumeCbm - usedVolumeCbm).toFixed(2)),
    remainingWeightKg: Math.max(0, box.maxWeightKg - usedWeightKg),
    receivedLots,
    totalLots: box.lots.length,
    status,
  };
}

export function findBestFitCfsBox(
  boxes: CfsConsolidationBox[],
  volumeCbm: number,
  weightKg: number,
  preferredLane?: string
): CfsConsolidationBox | null {
  const candidates = boxes
    .filter((b) => (!preferredLane || b.laneCode === preferredLane))
    .map((box) => {
      const util = evaluateCfsBoxUtilization(box);
      const fits = util.remainingVolumeCbm >= volumeCbm && util.remainingWeightKg >= weightKg;
      return { box, util, fits };
    })
    .filter((entry) => entry.fits)
    .sort((a, b) => a.util.remainingVolumeCbm - b.util.remainingVolumeCbm);

  return candidates[0]?.box ?? null;
}
