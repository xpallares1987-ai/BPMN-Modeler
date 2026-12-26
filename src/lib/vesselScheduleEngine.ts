/**
 * @fileoverview Interactive vessel schedule, sailing cutoffs, and port congestion index engine.
 */

export type CongestionLevel = 'Low' | 'Moderate' | 'High' | 'Severe';

export interface PortCongestionSnapshot {
  portCode: string;
  portName: string;
  region: 'Asia' | 'Europe' | 'North America' | 'Mediterranean';
  waitingVessels: number;
  avgBerthWaitHours: number;
  yardUtilizationPct: number;
  congestionLevel: CongestionLevel;
  trend: 'Improving' | 'Stable' | 'Worsening';
}

export interface VesselSailing {
  id: string;
  vesselName: string;
  voyageCode: string;
  carrier: string;
  serviceLoop: string;
  laneCode: string;
  polCode: string;
  podCode: string;
  weekLabel: string;
  siCutoffIso: string;
  vgmCutoffIso: string;
  etdIso: string;
  etaIso: string;
  transitDays: number;
  spaceUtilizationPct: number;
  reliabilityPct: number;
  isBlankSailing: boolean;
}

export function classifyCongestionLevel(waitHours: number, yardPct: number): CongestionLevel {
  if (waitHours >= 48 || yardPct >= 90) return 'Severe';
  if (waitHours >= 24 || yardPct >= 80) return 'High';
  if (waitHours >= 10 || yardPct >= 68) return 'Moderate';
  return 'Low';
}

export function getPortCongestionSnapshots(): PortCongestionSnapshot[] {
  const raw: Array<Omit<PortCongestionSnapshot, 'congestionLevel'>> = [
    { portCode: 'CNSHA', portName: 'Shanghai', region: 'Asia', waitingVessels: 18, avgBerthWaitHours: 28, yardUtilizationPct: 82, trend: 'Stable' },
    { portCode: 'CNSZX', portName: 'Yantian / Shenzhen', region: 'Asia', waitingVessels: 11, avgBerthWaitHours: 16, yardUtilizationPct: 74, trend: 'Improving' },
    { portCode: 'SGSIN', portName: 'Singapore', region: 'Asia', waitingVessels: 26, avgBerthWaitHours: 39, yardUtilizationPct: 87, trend: 'Worsening' },
    { portCode: 'NLRTM', portName: 'Rotterdam', region: 'Europe', waitingVessels: 12, avgBerthWaitHours: 19, yardUtilizationPct: 78, trend: 'Stable' },
    { portCode: 'DEHAM', portName: 'Hamburg', region: 'Europe', waitingVessels: 19, avgBerthWaitHours: 33, yardUtilizationPct: 84, trend: 'Worsening' },
    { portCode: 'ESVLC', portName: 'Valencia', region: 'Mediterranean', waitingVessels: 6, avgBerthWaitHours: 9, yardUtilizationPct: 66, trend: 'Improving' },
    { portCode: 'USLAX', portName: 'Los Angeles', region: 'North America', waitingVessels: 8, avgBerthWaitHours: 14, yardUtilizationPct: 71, trend: 'Improving' },
    { portCode: 'USNYC', portName: 'New York / NJ', region: 'North America', waitingVessels: 14, avgBerthWaitHours: 26, yardUtilizationPct: 79, trend: 'Stable' },
  ];
  return raw.map((item) => ({
    ...item,
    congestionLevel: classifyCongestionLevel(item.avgBerthWaitHours, item.yardUtilizationPct),
  }));
}

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const d = new Date(baseDate.getTime() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function generateVesselSailings(anchorDate: Date = new Date()): VesselSailing[] {
  const templates: Array<{
    vesselName: string;
    voyageCode: string;
    carrier: string;
    serviceLoop: string;
    laneCode: string;
    polCode: string;
    podCode: string;
    etdOffset: number;
    transitDays: number;
    spaceUtilizationPct: number;
    reliabilityPct: number;
    isBlankSailing?: boolean;
  }> = [
    { vesselName: 'MAERSK MC-KINNEY', voyageCode: '601W', carrier: 'Maersk', serviceLoop: 'AE10', laneCode: 'CNSHA → NLRTM', polCode: 'CNSHA', podCode: 'NLRTM', etdOffset: 3, transitDays: 31, spaceUtilizationPct: 92, reliabilityPct: 87 },
    { vesselName: 'MSC IRINA', voyageCode: 'GJ602W', carrier: 'MSC', serviceLoop: 'Griffin', laneCode: 'CNSHA → NLRTM', polCode: 'CNSHA', podCode: 'NLRTM', etdOffset: 6, transitDays: 34, spaceUtilizationPct: 84, reliabilityPct: 80 },
    { vesselName: 'CMA CGM JACQUES SAADE', voyageCode: '0FL63W', carrier: 'CMA CGM', serviceLoop: 'FAL1', laneCode: 'CNSHA → NLRTM', polCode: 'CNSHA', podCode: 'NLRTM', etdOffset: 10, transitDays: 32, spaceUtilizationPct: 78, reliabilityPct: 85 },
    { vesselName: 'EVER ACE', voyageCode: '1294W', carrier: 'Evergreen', serviceLoop: 'CEM', laneCode: 'CNSHA → NLRTM', polCode: 'CNSHA', podCode: 'NLRTM', etdOffset: 14, transitDays: 33, spaceUtilizationPct: 0, reliabilityPct: 76, isBlankSailing: true },
    { vesselName: 'COSCO SHIPPING UNIVERSE', voyageCode: '092E', carrier: 'COSCO', serviceLoop: 'AAS2', laneCode: 'CNSZX → USLAX', polCode: 'CNSZX', podCode: 'USLAX', etdOffset: 4, transitDays: 18, spaceUtilizationPct: 88, reliabilityPct: 81 },
    { vesselName: 'ONE INNOVATION', voyageCode: '018E', carrier: 'ONE', serviceLoop: 'FP1', laneCode: 'CNSZX → USLAX', polCode: 'CNSZX', podCode: 'USLAX', etdOffset: 8, transitDays: 16, spaceUtilizationPct: 95, reliabilityPct: 88 },
    { vesselName: 'EVER GIVEN', voyageCode: '041E', carrier: 'Evergreen', serviceLoop: 'HTW', laneCode: 'CNSZX → USLAX', polCode: 'CNSZX', podCode: 'USLAX', etdOffset: 12, transitDays: 17, spaceUtilizationPct: 81, reliabilityPct: 83 },
    { vesselName: 'BERLIN EXPRESS', voyageCode: '214W', carrier: 'Hapag-Lloyd', serviceLoop: 'AL4', laneCode: 'ESVLC → USNYC', polCode: 'ESVLC', podCode: 'USNYC', etdOffset: 5, transitDays: 14, spaceUtilizationPct: 73, reliabilityPct: 91 },
    { vesselName: 'MSC GULSUN', voyageCode: 'MU604W', carrier: 'MSC', serviceLoop: 'MEDUSEC', laneCode: 'ESVLC → USNYC', polCode: 'ESVLC', podCode: 'USNYC', etdOffset: 11, transitDays: 16, spaceUtilizationPct: 68, reliabilityPct: 82 },
    { vesselName: 'AL MURAYKH', voyageCode: '307W', carrier: 'Hapag-Lloyd', serviceLoop: 'FE2', laneCode: 'SGSIN → DEHAM', polCode: 'SGSIN', podCode: 'DEHAM', etdOffset: 7, transitDays: 28, spaceUtilizationPct: 86, reliabilityPct: 84 },
  ];

  return templates.map((t, idx) => {
    const weekNumber = Math.floor(t.etdOffset / 7) + 1;
    return {
      id: `vsl-${idx + 1}-${t.voyageCode}`,
      vesselName: t.vesselName,
      voyageCode: t.voyageCode,
      carrier: t.carrier,
      serviceLoop: t.serviceLoop,
      laneCode: t.laneCode,
      polCode: t.polCode,
      podCode: t.podCode,
      weekLabel: `W+${weekNumber}`,
      siCutoffIso: addDaysIso(anchorDate, Math.max(0, t.etdOffset - 3)),
      vgmCutoffIso: addDaysIso(anchorDate, Math.max(0, t.etdOffset - 2)),
      etdIso: addDaysIso(anchorDate, t.etdOffset),
      etaIso: addDaysIso(anchorDate, t.etdOffset + t.transitDays),
      transitDays: t.transitDays,
      spaceUtilizationPct: t.spaceUtilizationPct,
      reliabilityPct: t.reliabilityPct,
      isBlankSailing: Boolean(t.isBlankSailing),
    };
  });
}

export function getDaysUntilIsoDate(isoDate: string, now: Date = new Date()): number {
  const target = new Date(`${isoDate}T00:00:00Z`).getTime();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - todayUtc) / 86_400_000);
}
