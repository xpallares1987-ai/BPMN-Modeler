/**
 * @fileoverview Multi-Mode Freight Mode Switcher (FCL Ocean | LCL Consolidation | Air Freight)
 * and Integrated HS Code Tariff, Customs Duty & Import VAT Landed Cost Panel.
 */

import React, { useMemo, useState } from 'react';
import {
  Ship,
  Package,
  Plane,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Leaf,
  Scale,
  DollarSign,
} from 'lucide-react';
import { formatUsd } from '../../../lib/fclFreightCalculator';
import {
  HS_TARIFF_PRESETS,
  DESTINATION_TAX_PRESETS,
  inferDestinationTaxPresetId,
  calculateCustomsAndVat,
  calculateLclFreight,
  calculateAirFreight,
  type FreightTransportMode,
  type AirServiceTier,
} from '../../../lib/multiModeCustomsCalculator';

interface MultiModeCustomsPanelProps {
  activeMode: FreightTransportMode;
  onChangeMode: (mode: FreightTransportMode) => void;
  polCode: string;
  podCode: string;
  distanceNm: number;
  fclTotalLandedUsd: number;
  fclInsuranceUsd: number;
  fcl20DcBenchmarkUsd: number;
  cargoValueUsd: number;
  incoterm: string;
  onCargoValueChange?: (val: number) => void;
}

export const MultiModeCustomsPanel: React.FC<MultiModeCustomsPanelProps> = ({
  activeMode,
  onChangeMode,
  polCode,
  podCode,
  distanceNm,
  fclTotalLandedUsd,
  fclInsuranceUsd,
  fcl20DcBenchmarkUsd,
  cargoValueUsd,
  incoterm,
  onCargoValueChange,
}) => {
  // LCL inputs
  const [lclVolumeCbm, setLclVolumeCbm] = useState<number>(8.5);
  const [lclWeightKg, setLclWeightKg] = useState<number>(4200);
  const [lclRatePerWm, setLclRatePerWm] = useState<number>(92);
  const [lclBafPerWm, setLclBafPerWm] = useState<number>(24);
  const [lclOriginCfs, setLclOriginCfs] = useState<number>(38);
  const [lclDestCfs, setLclDestCfs] = useState<number>(65);

  // Air Freight inputs
  const [airWeightKg, setAirWeightKg] = useState<number>(620);
  const [airVolumeCbm, setAirVolumeCbm] = useState<number>(4.2);
  const [airTier, setAirTier] = useState<AirServiceTier>('consolidated');
  const [airBaseRatePerKg, setAirBaseRatePerKg] = useState<number>(4.65);
  const [airFuelPerKg, setAirFuelPerKg] = useState<number>(1.15);

  // HS Code, Customs Duty & Import VAT inputs
  const [customsEnabled, setCustomsEnabled] = useState<boolean>(true);
  const [selectedHsCode, setSelectedHsCode] = useState<string>('8708.99');
  const [customHsCode, setCustomHsCode] = useState<string>('8708.99');
  const [dutyRatePct, setDutyRatePct] = useState<number>(3.5);
  const [taxPresetOverride, setTaxPresetOverride] = useState<string | null>(null);
  const [customVatPct, setCustomVatPct] = useState<number>(21);
  const [brokerageUsd, setBrokerageUsd] = useState<number>(150);
  const [localInvoiceUsd, setLocalInvoiceUsd] = useState<number>(cargoValueUsd || 65000);

  const effectiveInvoiceUsd = cargoValueUsd > 0 ? cargoValueUsd : localInvoiceUsd;
  const activeTaxPresetId = taxPresetOverride || inferDestinationTaxPresetId(podCode);
  const activeTaxPreset =
    DESTINATION_TAX_PRESETS.find((p) => p.id === activeTaxPresetId) || DESTINATION_TAX_PRESETS[0];
  const effectiveVatPct = activeTaxPresetId === 'CUSTOM' ? customVatPct : activeTaxPreset.vatRatePercent;

  const lclResult = useMemo(
    () =>
      calculateLclFreight(
        {
          volumeCbm: lclVolumeCbm,
          grossWeightKg: lclWeightKg,
          oceanRatePerWmUsd: lclRatePerWm,
          lclBafPerWmUsd: lclBafPerWm,
          originCfsPerWmUsd: lclOriginCfs,
          destCfsPerWmUsd: lclDestCfs,
          docAndBlFeeUsd: 135,
          pickupAndDeliveryUsd: 290,
          transitDays: 36,
          fcl20DcBenchmarkTotalUsd: fcl20DcBenchmarkUsd,
        },
        distanceNm
      ),
    [lclVolumeCbm, lclWeightKg, lclRatePerWm, lclBafPerWm, lclOriginCfs, lclDestCfs, fcl20DcBenchmarkUsd, distanceNm]
  );

  const airResult = useMemo(
    () =>
      calculateAirFreight(
        {
          grossWeightKg: airWeightKg,
          volumeCbm: airVolumeCbm,
          serviceTier: airTier,
          baseRatePerKgUsd: airBaseRatePerKg,
          fuelSurchargePerKgUsd: airFuelPerKg,
          securitySurchargePerKgUsd: 0.22,
          awbAndHandlingUsd: 165,
          originDestTransferUsd: 435,
        },
        distanceNm
      ),
    [airWeightKg, airVolumeCbm, airTier, airBaseRatePerKg, airFuelPerKg, distanceNm]
  );

  const activeFreightTotalUsd =
    activeMode === 'fcl'
      ? fclTotalLandedUsd
      : activeMode === 'lcl'
        ? lclResult.totalFreightUsd
        : airResult.totalFreightUsd;

  const activeInsuranceUsd =
    activeMode === 'fcl' ? fclInsuranceUsd : Math.round(effectiveInvoiceUsd * 0.0035);

  const hsPreset = HS_TARIFF_PRESETS.find((h) => h.code === selectedHsCode);

  const customsBreakdown = useMemo(
    () =>
      calculateCustomsAndVat({
        enabled: customsEnabled,
        hsCode: selectedHsCode === 'CUSTOM' ? customHsCode : selectedHsCode,
        hsDescription: hsPreset?.description || 'Custom Commodity Classification',
        commercialInvoiceUsd: effectiveInvoiceUsd,
        dutyRatePercent: dutyRatePct,
        vatRatePercent: effectiveVatPct,
        destinationTaxPresetId: activeTaxPresetId,
        customsBrokerageUsd: brokerageUsd,
        freightCostUsd: activeFreightTotalUsd,
        insuranceCostUsd: activeInsuranceUsd,
        transportMode: activeMode,
      }),
    [
      customsEnabled,
      selectedHsCode,
      customHsCode,
      hsPreset,
      effectiveInvoiceUsd,
      dutyRatePct,
      effectiveVatPct,
      activeTaxPresetId,
      brokerageUsd,
      activeFreightTotalUsd,
      activeInsuranceUsd,
      activeMode,
    ]
  );

  const grandTotalDeliveredUsd = activeFreightTotalUsd + customsBreakdown.totalCustomsAndTaxUsd;

  const handleSelectHsPreset = (code: string) => {
    setSelectedHsCode(code);
    const match = HS_TARIFF_PRESETS.find((h) => h.code === code);
    if (match) {
      setDutyRatePct(match.defaultDutyRatePercent);
      setCustomHsCode(match.code);
    }
  };

  return (
    <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-5 py-4 space-y-4">
      {/* Transport Mode Switcher + HS Customs Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-1 gap-1">
          <button
            type="button"
            onClick={() => onChangeMode('fcl')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeMode === 'fcl'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Ship className="w-3.5 h-3.5" />
            <span>FCL Ocean</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('lcl')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeMode === 'lcl'
                ? 'bg-teal-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>LCL Consolidation</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('air')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeMode === 'air'
                ? 'bg-sky-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Plane className="w-3.5 h-3.5" />
            <span>Air Freight</span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-semibold text-indigo-900 dark:text-indigo-200 cursor-pointer">
          <input
            type="checkbox"
            checked={customsEnabled}
            onChange={(e) => setCustomsEnabled(e.target.checked)}
            className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
          />
          <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
          <span>Include HS Code Duty &amp; Import VAT</span>
        </label>
      </div>

      {/* LCL CONSOLIDATION CALCULATOR */}
      {activeMode === 'lcl' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-200 dark:border-teal-900/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Package className="w-4 h-4 text-teal-600" />
                <span>LCL Ocean Consolidation Costing ({polCode} → {podCode})</span>
              </h4>
              <p className="text-xs text-slate-500">
                1:1000 W/M revenue-ton billing (1 CBM = 1,000 kg) with CFS handling and automatic 20&apos;DC FCL break-even advisor.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-teal-50 text-teal-800 border border-teal-200">
              Chargeable: {lclResult.chargeableWm} W/M ({lclResult.pricingBasis})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Volume (CBM)</label>
              <input
                type="number"
                min={0.5}
                max={35}
                step={0.5}
                value={lclVolumeCbm}
                onChange={(e) => setLclVolumeCbm(Math.max(0.5, Number(e.target.value) || 0.5))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Weight (kg)</label>
              <input
                type="number"
                min={50}
                step={100}
                value={lclWeightKg}
                onChange={(e) => setLclWeightKg(Math.max(50, Number(e.target.value) || 50))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ocean $/WM</label>
              <input
                type="number"
                min={10}
                value={lclRatePerWm}
                onChange={(e) => setLclRatePerWm(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">LCL BAF $/WM</label>
              <input
                type="number"
                min={0}
                value={lclBafPerWm}
                onChange={(e) => setLclBafPerWm(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Origin CFS $/WM</label>
              <input
                type="number"
                min={0}
                value={lclOriginCfs}
                onChange={(e) => setLclOriginCfs(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Dest CFS $/WM</label>
              <input
                type="number"
                min={0}
                value={lclDestCfs}
                onChange={(e) => setLclDestCfs(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Ocean + BAF</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(lclResult.oceanFreightUsd + lclResult.bunkerSurchargeUsd)}
              </div>
              <div className="text-[10px] text-slate-500">{formatUsd(lclRatePerWm + lclBafPerWm)}/WM</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Origin + Dest CFS</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(lclResult.originCfsUsd + lclResult.destCfsUsd)}
              </div>
              <div className="text-[10px] text-slate-500">Deconsolidation &amp; warehouse</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Doc + Drayage</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(lclResult.docAndBlUsd + lclResult.pickupDeliveryUsd)}
              </div>
              <div className="text-[10px] text-slate-500">HBL + local transfer</div>
            </div>
            <div className="p-3 rounded-lg bg-teal-600 text-white">
              <div className="text-[10px] font-bold uppercase text-teal-100">Total LCL Freight</div>
              <div className="text-base font-bold mt-0.5 tabular-nums">{formatUsd(lclResult.totalFreightUsd)}</div>
              <div className="text-[10px] text-teal-100">{formatUsd(lclResult.costPerWmUsd)} / W/M · ~{lclResult.estimatedCo2Kg} kg CO2e</div>
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              lclResult.recommendSwitchToFcl
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            <div className="flex items-center gap-2">
              {lclResult.recommendSwitchToFcl ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>
                {lclResult.recommendSwitchToFcl
                  ? `FCL Break-Even Exceeded (${lclResult.fclBreakEvenWm} W/M): Switching to a dedicated 20'DC FCL saves ~${formatUsd(lclResult.fclSavingsIfSwitchedUsd)} vs. LCL!`
                  : `LCL is optimal below ${lclResult.fclBreakEvenWm} W/M (20'DC FCL benchmark: ${formatUsd(fcl20DcBenchmarkUsd)}).`}
              </span>
            </div>
            {lclResult.recommendSwitchToFcl && (
              <button
                type="button"
                onClick={() => onChangeMode('fcl')}
                className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] cursor-pointer"
              >
                Switch to FCL Ocean
              </button>
            )}
          </div>
        </div>
      )}

      {/* AIR FREIGHT CALCULATOR */}
      {activeMode === 'air' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-sky-200 dark:border-sky-900/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Plane className="w-4 h-4 text-sky-600" />
                <span>Air Freight Costing ({polCode} → {podCode})</span>
              </h4>
              <p className="text-xs text-slate-500">
                IATA 1:6000 volumetric pricing (166.67 kg/CBM), weight-break tiers, FSC/SSC surcharges, and Scope 3 CO2e vs. Ocean comparison.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-sky-50 text-sky-800 border border-sky-200">
              Chargeable: {airResult.chargeableWeightKg} kg ({airResult.pricingBasis} · {airResult.weightTierLabel})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gross Weight (kg)</label>
              <input
                type="number"
                min={1}
                step={25}
                value={airWeightKg}
                onChange={(e) => setAirWeightKg(Math.max(1, Number(e.target.value) || 1))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Volume (CBM)</label>
              <input
                type="number"
                min={0.1}
                step={0.2}
                value={airVolumeCbm}
                onChange={(e) => setAirVolumeCbm(Math.max(0.1, Number(e.target.value) || 0.1))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Service Tier</label>
              <select
                value={airTier}
                onChange={(e) => setAirTier(e.target.value as AirServiceTier)}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="consolidated">Consolidated (5d)</option>
                <option value="express">Express Priority (3d)</option>
                <option value="priority-next-flight">Next Flight Out (2d)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Base Rate ($/kg)</label>
              <input
                type="number"
                min={0.5}
                step={0.25}
                value={airBaseRatePerKg}
                onChange={(e) => setAirBaseRatePerKg(Math.max(0.5, Number(e.target.value) || 0.5))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">FSC Fuel ($/kg)</label>
              <input
                type="number"
                min={0}
                step={0.1}
                value={airFuelPerKg}
                onChange={(e) => setAirFuelPerKg(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Air Freight</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(airResult.airFreightUsd)}
              </div>
              <div className="text-[10px] text-slate-500">
                ${airResult.effectiveRatePerKgUsd}/kg · Vol wt {airResult.volumetricWeightKg} kg
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">FSC + Security (SSC)</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(airResult.fuelSurchargeUsd + airResult.securitySurchargeUsd)}
              </div>
              <div className="text-[10px] text-slate-500">IATA fuel &amp; screening</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">AWB + Airport Transfer</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(airResult.awbAndHandlingUsd + airResult.transferUsd)}
              </div>
              <div className="text-[10px] text-slate-500">Est. transit: {airResult.transitDays} days</div>
            </div>
            <div className="p-3 rounded-lg bg-sky-600 text-white">
              <div className="text-[10px] font-bold uppercase text-sky-100">Total Air Freight</div>
              <div className="text-base font-bold mt-0.5 tabular-nums">{formatUsd(airResult.totalFreightUsd)}</div>
              <div className="text-[10px] text-sky-100">Door-to-airport excl. duties</div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-amber-50/80 border border-amber-200 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Leaf className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Scope 3 Emissions Impact:</strong> Air freight emits{' '}
                <strong>{airResult.airCo2Kg.toLocaleString()} kg CO2e</strong> vs.{' '}
                <strong>{airResult.oceanEquivalentCo2Kg.toLocaleString()} kg CO2e</strong> by ocean (
                <strong>{airResult.co2MultiplierVsOcean}× higher</strong> carbon footprint).
              </span>
            </div>
          </div>
        </div>
      )}

      {/* HS CODE, CUSTOMS DUTY & IMPORT VAT LANDED COST MODULE */}
      {customsEnabled && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-indigo-200 dark:border-indigo-900/60 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Scale className="w-4 h-4 text-indigo-600" />
                <span>HS Code Tariff, Customs Duty &amp; Import VAT Landed Cost</span>
              </h4>
              <p className="text-xs text-slate-500">
                Adds statutory customs duty, destination VAT/GST, brokerage, and US MPF/HMF to your{' '}
                <strong>{activeMode.toUpperCase()}</strong> freight quote ({incoterm === 'DDP' ? 'Seller bears duty/VAT under DDP' : `Buyer bears import duty/VAT under ${incoterm}`}).
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-slate-900 text-white">
              All-In Delivered: {formatUsd(grandTotalDeliveredUsd)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">HS Tariff Classification</label>
              <select
                value={selectedHsCode}
                onChange={(e) => handleSelectHsPreset(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                {HS_TARIFF_PRESETS.map((h) => (
                  <option key={h.code} value={h.code}>
                    {h.code} — {h.description} ({h.defaultDutyRatePercent}%)
                  </option>
                ))}
                <option value="CUSTOM">Custom HS Code &amp; Duty Rate...</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Commercial Invoice ($)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={effectiveInvoiceUsd}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setLocalInvoiceUsd(v);
                  onCargoValueChange?.(v);
                }}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Duty Rate (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.1}
                value={dutyRatePct}
                onChange={(e) => setDutyRatePct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Destination Tax Profile</label>
              <select
                value={activeTaxPresetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTaxPresetOverride(id);
                  const found = DESTINATION_TAX_PRESETS.find((p) => p.id === id);
                  if (found) setBrokerageUsd(found.defaultBrokerageUsd);
                }}
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                {DESTINATION_TAX_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(selectedHsCode === 'CUSTOM' || activeTaxPresetId === 'CUSTOM') && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              {selectedHsCode === 'CUSTOM' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Custom HS Code</label>
                  <input
                    type="text"
                    value={customHsCode}
                    onChange={(e) => setCustomHsCode(e.target.value)}
                    placeholder="e.g. 8504.40"
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </div>
              )}
              {activeTaxPresetId === 'CUSTOM' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Custom VAT / GST (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={customVatPct}
                    onChange={(e) => setCustomVatPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                    className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brokerage Fee ($)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={brokerageUsd}
                  onChange={(e) => setBrokerageUsd(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
          )}

          {/* Customs & Grand Total Summary Ledger */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Customs Valuation</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(customsBreakdown.cifValuationBaseUsd)}
              </div>
              <div className="text-[10px] text-slate-500">HS {customsBreakdown.hsCode}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Import Duty ({dutyRatePct}%)</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(customsBreakdown.customsDutyUsd)}
              </div>
              <div className="text-[10px] text-slate-500">
                {customsBreakdown.mpfUsd + customsBreakdown.hmfUsd > 0
                  ? `+${formatUsd(customsBreakdown.mpfUsd + customsBreakdown.hmfUsd)} MPF/HMF`
                  : `Brokerage ${formatUsd(customsBreakdown.customsBrokerageUsd)}`}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">Import VAT ({effectiveVatPct}%)</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                {formatUsd(customsBreakdown.importVatUsd)}
              </div>
              <div className="text-[10px] text-slate-500">Taxable {formatUsd(customsBreakdown.vatTaxableBaseUsd)}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
              <div className="text-[10px] font-bold uppercase text-indigo-700">Total Duty &amp; VAT</div>
              <div className="text-sm font-bold text-indigo-950 mt-0.5 tabular-nums">
                {formatUsd(customsBreakdown.totalCustomsAndTaxUsd)}
              </div>
              <div className="text-[10px] text-indigo-700">
                {customsBreakdown.effectiveTaxRateOnCargoPercent.toFixed(1)}% of cargo value
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 text-white">
              <div className="text-[10px] font-bold uppercase text-emerald-300 flex items-center gap-1">
                <DollarSign className="w-3 h-3" />
                <span>All-In Delivered</span>
              </div>
              <div className="text-sm font-bold mt-0.5 tabular-nums">{formatUsd(grandTotalDeliveredUsd)}</div>
              <div className="text-[10px] text-slate-300">
                {activeMode.toUpperCase()} {formatUsd(activeFreightTotalUsd)} + Tax
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
