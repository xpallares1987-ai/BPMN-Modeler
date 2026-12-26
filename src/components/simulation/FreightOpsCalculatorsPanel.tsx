import React, { useMemo, useState } from 'react';
import {
  Clock,
  Leaf,
  Train,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Ship,
  Truck,
  Anchor,
  Plane,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  calculateDemurrageDetentionRisk,
  createDefaultDdConfig,
  type DemurrageDetentionConfig,
} from '../../lib/fclFreightAnalytics';
import {
  calculateImoCarbonMetrics,
  IMO_FUEL_ORDER,
  IMO_FUEL_SPECS,
  IMO_VESSEL_SPECS,
  type ImoFuelTypeId,
  type ImoVesselClassId,
} from '../../lib/imoCarbonCalculator';
import type { FclContainerSize } from '../../lib/fclFreightCalculator';

type CalcSubTab = 'dd' | 'co2' | 'intermodal';
type LegMode = 'truck' | 'rail' | 'barge' | 'ocean' | 'air';

interface IntermodalLeg {
  id: string;
  label: string;
  mode: LegMode;
  from: string;
  to: string;
  distanceKm: number;
  transitDays: number;
  costUsd: number;
}

const MODE_META: Record<
  LegMode,
  { label: string; co2GPerTkm: number; color: string }
> = {
  truck: { label: 'Truck / Drayage', co2GPerTkm: 62, color: '#f59e0b' },
  rail: { label: 'Intermodal Rail', co2GPerTkm: 22, color: '#10b981' },
  barge: { label: 'Inland Barge', co2GPerTkm: 31, color: '#06b6d4' },
  ocean: { label: 'Ocean FCL', co2GPerTkm: 12, color: '#0284c7' },
  air: { label: 'Air Freight', co2GPerTkm: 602, color: '#e11d48' },
};

const DEFAULT_LEGS: IntermodalLeg[] = [
  { id: 'leg-1', label: 'Origin Factory Drayage', mode: 'truck', from: 'Suzhou Plant', to: 'CNSHA', distanceKm: 110, transitDays: 1, costUsd: 420 },
  { id: 'leg-2', label: 'Ocean Main Leg (Asia–EU)', mode: 'ocean', from: 'CNSHA', to: 'NLRTM', distanceKm: 19600, transitDays: 32, costUsd: 3450 },
  { id: 'leg-3', label: 'Hinterland Rail Corridor', mode: 'rail', from: 'NLRTM', to: 'Duisburg Hub', distanceKm: 220, transitDays: 1.5, costUsd: 590 },
  { id: 'leg-4', label: 'Final-Mile Delivery', mode: 'truck', from: 'Duisburg Hub', to: 'Customer DC', distanceKm: 65, transitDays: 0.5, costUsd: 260 },
];

const CII_COLOR: Record<string, string> = {
  A: 'text-emerald-700 dark:text-emerald-400',
  B: 'text-teal-700 dark:text-teal-400',
  C: 'text-amber-700 dark:text-amber-400',
  D: 'text-orange-700 dark:text-orange-400',
  E: 'text-rose-700 dark:text-rose-400',
};

const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString()}`;

const ModeIcon: React.FC<{ mode: LegMode; className?: string }> = ({ mode, className = 'w-3.5 h-3.5' }) => {
  switch (mode) {
    case 'ocean': return <Ship className={className} />;
    case 'rail': return <Train className={className} />;
    case 'barge': return <Anchor className={className} />;
    case 'air': return <Plane className={className} />;
    default: return <Truck className={className} />;
  }
};

export const FreightOpsCalculatorsPanel: React.FC<{ initialTab?: CalcSubTab }> = ({
  initialTab = 'dd',
}) => {
  const [subTab, setSubTab] = useState<CalcSubTab>(initialTab);

  // --- D&D State ---
  const [ddConfig, setDdConfig] = useState<DemurrageDetentionConfig>(() => createDefaultDdConfig());
  const [ddContainerSize, setDdContainerSize] = useState<FclContainerSize>('40HC');
  const [ddContainerCount, setDdContainerCount] = useState(2);
  const [expectedDwellDays, setExpectedDwellDays] = useState(8);

  const ddSummary = useMemo(
    () =>
      calculateDemurrageDetentionRisk(
        ddConfig,
        ddContainerSize,
        ddContainerCount,
        4200 * ddContainerCount
      ),
    [ddConfig, ddContainerSize, ddContainerCount]
  );

  const customDwellExposure = useMemo(() => {
    const chargeable = Math.max(0, expectedDwellDays - ddConfig.freeDays);
    const t1Days = Math.min(chargeable, ddConfig.tier1DurationDays);
    const t2Days = Math.max(0, chargeable - t1Days);
    const perContainer =
      t1Days * ddSummary.tier1RatePerContainerUsd +
      t2Days * ddSummary.tier2RatePerContainerUsd;
    return {
      chargeable,
      t1Days,
      t2Days,
      perContainer,
      total: perContainer * ddContainerCount,
      status:
        chargeable === 0
          ? expectedDwellDays >= ddConfig.freeDays - 1
            ? 'warning'
            : 'safe'
          : 'over',
    };
  }, [expectedDwellDays, ddConfig, ddSummary, ddContainerCount]);

  const ddChartData = useMemo(
    () =>
      [1, 3, 5, 7, 9, 11, 14].map((day) => {
        const ch = Math.max(0, day - ddConfig.freeDays);
        const t1 = Math.min(ch, ddConfig.tier1DurationDays);
        const t2 = Math.max(0, ch - t1);
        return {
          day: `Day ${day}`,
          cost: (t1 * ddSummary.tier1RatePerContainerUsd + t2 * ddSummary.tier2RatePerContainerUsd) * ddContainerCount,
          isOver: ch > 0,
        };
      }),
    [ddConfig, ddSummary, ddContainerCount]
  );

  // --- CO2 State ---
  const [polCode, setPolCode] = useState('CNSHA');
  const [podCode, setPodCode] = useState('NLRTM');
  const [co2ContainerSize, setCo2ContainerSize] = useState<FclContainerSize>('40HC');
  const [co2ContainerCount, setCo2ContainerCount] = useState(2);
  const [vesselClass, setVesselClass] = useState<ImoVesselClassId>('NEO_PANAMAX_14K');
  const [selectedFuel, setSelectedFuel] = useState<ImoFuelTypeId>('VLSFO');
  const [transitDays, setTransitDays] = useState(32);
  const [offsetPriceUsdPerT, setOffsetPriceUsdPerT] = useState(38);

  const co2Comparison = useMemo(
    () =>
      IMO_FUEL_ORDER.map((fuelType) => {
        const m = calculateImoCarbonMetrics({
          polCode,
          podCode,
          containerSize: co2ContainerSize,
          containerCount: co2ContainerCount,
          transitDays,
          vesselClass,
          fuelType,
        });
        return {
          fuelType,
          label: IMO_FUEL_SPECS[fuelType].shortLabel,
          fullLabel: IMO_FUEL_SPECS[fuelType].label,
          co2Tonnes: Number(m.totalCo2Tonnes.toFixed(2)),
          metrics: m,
        };
      }),
    [polCode, podCode, co2ContainerSize, co2ContainerCount, transitDays, vesselClass]
  );

  const activeCo2 = useMemo(
    () => co2Comparison.find((c) => c.fuelType === selectedFuel) || co2Comparison[0],
    [co2Comparison, selectedFuel]
  );

  // --- Intermodal State ---
  const [legs, setLegs] = useState<IntermodalLeg[]>(DEFAULT_LEGS);
  const [cargoTonnes, setCargoTonnes] = useState(22);

  const intermodalTotals = useMemo(() => {
    let costUsd = 0;
    let transitDaysSum = 0;
    let distanceKmSum = 0;
    let co2TonnesSum = 0;
    const enriched = legs.map((leg) => {
      const factor = MODE_META[leg.mode].co2GPerTkm;
      const co2Tonnes = (leg.distanceKm * cargoTonnes * factor) / 1_000_000;
      costUsd += leg.costUsd;
      transitDaysSum += leg.transitDays;
      distanceKmSum += leg.distanceKm;
      co2TonnesSum += co2Tonnes;
      return { ...leg, co2Tonnes };
    });
    return { enriched, costUsd, transitDaysSum, distanceKmSum, co2TonnesSum };
  }, [legs, cargoTonnes]);

  const addLeg = () => {
    setLegs((prev) => [
      ...prev,
      {
        id: `leg-${Date.now()}`,
        label: 'Additional Segment',
        mode: 'truck',
        from: 'Hub A',
        to: 'Hub B',
        distanceKm: 120,
        transitDays: 1,
        costUsd: 350,
      },
    ]);
  };

  const updateLeg = (id: string, patch: Partial<IntermodalLeg>) => {
    setLegs((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const removeLeg = (id: string) => {
    setLegs((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  return (
    <div className="space-y-4">
      {/* Header & Sub-Tab Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Freight Operations &amp; Sustainability Calculators
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track Demurrage &amp; Detention exposure, compare IMO/GLEC Scope 3 emissions, and model door-to-door intermodal legs.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('dd')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'dd'
                ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> D&amp;D Free-Time
          </button>
          <button
            type="button"
            onClick={() => setSubTab('co2')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'co2'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Leaf className="w-3.5 h-3.5" /> Scope 3 CO₂
          </button>
          <button
            type="button"
            onClick={() => setSubTab('intermodal')}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'intermodal'
                ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Train className="w-3.5 h-3.5" /> Intermodal Legs
          </button>
        </div>
      </div>

      {/* D&D FREE-TIME TRACKER */}
      {subTab === 'dd' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Free-Time &amp; Tariff Parameters
            </h4>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Container Type
                </label>
                <select
                  value={ddContainerSize}
                  onChange={(e) => setDdContainerSize(e.target.value as FclContainerSize)}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="20DC">20&apos; Dry (20DC)</option>
                  <option value="40DC">40&apos; Dry (40DC)</option>
                  <option value="40HC">40&apos; High Cube (40HC)</option>
                  <option value="40RF">40&apos; Reefer (40RF)</option>
                  <option value="45HC">45&apos; High Cube (45HC)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Containers
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={ddContainerCount}
                  onChange={(e) => setDdContainerCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Combined Free Days
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={ddConfig.freeDays}
                  onChange={(e) => setDdConfig((c) => ({ ...c, freeDays: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Expected Dwell (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={45}
                  value={expectedDwellDays}
                  onChange={(e) => setExpectedDwellDays(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tier 1 Rate ($/20&apos;/day)
                </label>
                <input
                  type="number"
                  min={0}
                  value={ddConfig.tier1DailyRate20Usd}
                  onChange={(e) => setDdConfig((c) => ({ ...c, tier1DailyRate20Usd: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tier 2 Rate ($/20&apos;/day)
                </label>
                <input
                  type="number"
                  min={0}
                  value={ddConfig.tier2DailyRate20Usd}
                  onChange={(e) => setDdConfig((c) => ({ ...c, tier2DailyRate20Usd: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            {/* Alert Strip */}
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                customDwellExposure.status === 'over'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  : customDwellExposure.status === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              {customDwellExposure.status === 'safe' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              )}
              <div>
                <div className="font-bold">
                  {customDwellExposure.status === 'over'
                    ? `Over Free Time by ${customDwellExposure.chargeable} day(s)`
                    : customDwellExposure.status === 'warning'
                      ? 'Approaching Free-Time Expiry'
                      : `${ddConfig.freeDays - expectedDwellDays} Free Day(s) Remaining`}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5 tabular-nums">
                  {customDwellExposure.t1Days}d @ {fmtUsd(ddSummary.tier1RatePerContainerUsd)} + {customDwellExposure.t2Days}d @ {fmtUsd(ddSummary.tier2RatePerContainerUsd)} per {ddContainerSize}.
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Projected D&amp;D Total</div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                  {fmtUsd(customDwellExposure.total)}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">P90 Risk Exposure</div>
                <div className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                  {fmtUsd(ddSummary.exposures.p90.ddTotalShipmentUsd)}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">P95 Stress Case</div>
                <div className="text-xl font-bold text-rose-700 dark:text-rose-400 mt-1 tabular-nums">
                  {fmtUsd(ddSummary.exposures.p95.ddTotalShipmentUsd)}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-3">
                Escalation Curve ({ddContainerCount}× {ddContainerSize})
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ddChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip formatter={(val: number) => [fmtUsd(val), 'D&D Exposure']} />
                    <Bar dataKey="cost" radius={[4, 4, 0, 0]}>
                      {ddChartData.map((d) => (
                        <Cell key={d.day} fill={d.isOver ? '#f59e0b' : '#10b981'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SCOPE 3 CO2 EMISSIONS */}
      {subTab === 'co2' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Corridor &amp; Vessel Profile
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">POL</label>
                <input value={polCode} onChange={(e) => setPolCode(e.target.value.toUpperCase())} className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">POD</label>
                <input value={podCode} onChange={(e) => setPodCode(e.target.value.toUpperCase())} className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Container</label>
                <select value={co2ContainerSize} onChange={(e) => setCo2ContainerSize(e.target.value as FclContainerSize)} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                  <option value="20DC">20DC</option>
                  <option value="40DC">40DC</option>
                  <option value="40HC">40HC</option>
                  <option value="40RF">40RF</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Count</label>
                <input type="number" min={1} max={100} value={co2ContainerCount} onChange={(e) => setCo2ContainerCount(Math.max(1, Number(e.target.value) || 1))} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Vessel Class</label>
              <select value={vesselClass} onChange={(e) => setVesselClass(e.target.value as ImoVesselClassId)} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                {(Object.keys(IMO_VESSEL_SPECS) as ImoVesselClassId[]).map((id) => (
                  <option key={id} value={id}>{IMO_VESSEL_SPECS[id].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Marine Fuel</label>
              <select value={selectedFuel} onChange={(e) => setSelectedFuel(e.target.value as ImoFuelTypeId)} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                {IMO_FUEL_ORDER.map((id) => (
                  <option key={id} value={id}>{IMO_FUEL_SPECS[id].label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Transit Days</label>
                <input type="number" min={3} max={90} value={transitDays} onChange={(e) => setTransitDays(Math.max(3, Number(e.target.value) || 3))} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Offset ($/tCO₂)</label>
                <input type="number" min={5} max={250} value={offsetPriceUsdPerT} onChange={(e) => setOffsetPriceUsdPerT(Math.max(1, Number(e.target.value) || 1))} className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Shipment CO₂</div>
                <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                  {activeCo2.metrics.totalCo2Tonnes.toFixed(2)} t
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">IMO CII Rating</div>
                <div className={`text-xl font-bold mt-1 ${CII_COLOR[activeCo2.metrics.ciiRating] || ''}`}>
                  Grade {activeCo2.metrics.ciiRating}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">EU ETS Allowance</div>
                <div className="text-xl font-bold text-indigo-700 dark:text-indigo-400 mt-1 tabular-nums">
                  {fmtUsd(activeCo2.metrics.indicativeEuEtsUsd)}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Voluntary Offset</div>
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  {fmtUsd(activeCo2.metrics.totalCo2Tonnes * offsetPriceUsdPerT)}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Fuel Switch Comparison ({polCode} → {podCode}, {activeCo2.metrics.distanceNm.toLocaleString()} nm)
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  EEOI {activeCo2.metrics.eeoiGCo2PerTonneNm.toFixed(1)} gCO₂/t-nm
                </span>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={co2Comparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={(v) => `${v}t`} />
                    <Tooltip formatter={(val: number) => [`${val} tCO₂`, 'Shipment Emissions']} />
                    <Bar dataKey="co2Tonnes" radius={[4, 4, 0, 0]}>
                      {co2Comparison.map((entry) => (
                        <Cell
                          key={entry.fuelType}
                          fill={
                            entry.fuelType === selectedFuel
                              ? '#10b981'
                              : entry.fuelType === 'GREEN_METHANOL' || entry.fuelType === 'BIO_VLSFO'
                                ? '#0ea5e9'
                                : '#64748b'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MULTI-LEG INTERMODAL BUILDER */}
      {subTab === 'intermodal' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Door-to-Door Cost</div>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                {fmtUsd(intermodalTotals.costUsd)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Transit Time</div>
              <div className="text-xl font-bold text-sky-700 dark:text-sky-400 mt-1 tabular-nums">
                {intermodalTotals.transitDaysSum.toFixed(1)} days
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Distance</div>
              <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                {intermodalTotals.distanceKmSum.toLocaleString()} km
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Door-to-Door CO₂</div>
              <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {intermodalTotals.co2TonnesSum.toFixed(2)} t
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Intermodal Leg Breakdown
                </span>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  Cargo Weight (t):
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={cargoTonnes}
                    onChange={(e) => setCargoTonnes(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 text-xs border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={addLeg}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Segment
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2">Segment</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">From</th>
                    <th className="px-3 py-2">To</th>
                    <th className="px-3 py-2 text-right">Dist (km)</th>
                    <th className="px-3 py-2 text-right">Days</th>
                    <th className="px-3 py-2 text-right">Cost (USD)</th>
                    <th className="px-3 py-2 text-right">CO₂ (t)</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {intermodalTotals.enriched.map((leg) => (
                    <tr key={leg.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2">
                        <input
                          value={leg.label}
                          onChange={(e) => updateLeg(leg.id, { label: e.target.value })}
                          className="w-40 text-xs font-semibold border border-transparent focus:border-slate-300 dark:focus:border-slate-600 rounded px-1.5 py-1 bg-transparent text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <ModeIcon mode={leg.mode} className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <select
                            value={leg.mode}
                            onChange={(e) => updateLeg(leg.id, { mode: e.target.value as LegMode })}
                            className="text-xs border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          >
                            {(Object.keys(MODE_META) as LegMode[]).map((m) => (
                              <option key={m} value={m}>{MODE_META[m].label}</option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <input value={leg.from} onChange={(e) => updateLeg(leg.id, { from: e.target.value })} className="w-24 text-xs border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
                      </td>
                      <td className="px-3 py-2">
                        <input value={leg.to} onChange={(e) => updateLeg(leg.id, { to: e.target.value })} className="w-24 text-xs border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} value={leg.distanceKm} onChange={(e) => updateLeg(leg.id, { distanceKm: Math.max(0, Number(e.target.value) || 0) })} className="w-20 text-xs text-right border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} step={0.5} value={leg.transitDays} onChange={(e) => updateLeg(leg.id, { transitDays: Math.max(0, Number(e.target.value) || 0) })} className="w-16 text-xs text-right border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input type="number" min={0} value={leg.costUsd} onChange={(e) => updateLeg(leg.id, { costUsd: Math.max(0, Number(e.target.value) || 0) })} className="w-20 text-xs text-right border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums" />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {leg.co2Tonnes.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeLeg(leg.id)}
                          disabled={legs.length <= 1}
                          className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
