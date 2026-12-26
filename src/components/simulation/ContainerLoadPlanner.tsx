import React, { useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Layers,
  Package,
  RotateCw,
  Scale,
  TrendingDown,
  AlertTriangle,
  Link2,
} from 'lucide-react';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';
import {
  CARGO_UNIT_PRESETS,
  CONTAINER_SPECS,
  evaluateContainerLoadPlan,
  type CargoUnitPresetId,
  type ContainerTypeId,
  type LoadPlannerInput,
} from '../../lib/containerLoadPlanner';

interface ContainerLoadPlannerProps {
  initialContainerType?: ContainerTypeId;
}

export default function ContainerLoadPlanner({
  initialContainerType = '40HC',
}: ContainerLoadPlannerProps) {
  const [input, setInput] = useState<LoadPlannerInput>({
    presetId: 'euro_pallet',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 145,
    weightKg: 480,
    quantity: 22,
    stackable: false,
    allowRotation: true,
  });

  const [selectedContainer, setSelectedContainer] = useState<ContainerTypeId>(initialContainerType);
  const [syncedFlash, setSyncedFlash] = useState(false);
  const syncLoadPlan = useFreightOpsSyncStore((s) => s.syncLoadPlan);

  const plan = useMemo(() => evaluateContainerLoadPlan(input), [input]);
  const activeEval = plan.evaluations[selectedContainer];

  const handleSyncToOps = () => {
    const mode = plan.recommendedMode;
    const eqType = mode === 'LCL' ? 'LCL' : selectedContainer;
    const evalForSync = mode === 'LCL' ? activeEval : plan.evaluations[selectedContainer];
    const presetLabel = CARGO_UNIT_PRESETS.find((p) => p.id === input.presetId)?.label ?? 'Custom Cargo';
    syncLoadPlan({
      equipmentType: eqType,
      containerCount: mode === 'LCL' ? 1 : Math.max(1, evalForSync.containersRequired),
      totalWeightKg: Math.round(input.weightKg * input.quantity),
      totalVolumeCbm: Number(((input.lengthCm * input.widthCm * input.heightCm * input.quantity) / 1_000_000).toFixed(2)),
      utilizationPct: Number(evalForSync.volumeUtilizationPct.toFixed(1)),
      unitPresetName: presetLabel,
      unitQuantity: input.quantity,
    });
    setSyncedFlash(true);
    window.setTimeout(() => setSyncedFlash(false), 2600);
  };

  const handleSelectPreset = (presetId: CargoUnitPresetId) => {
    const preset = CARGO_UNIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setInput((prev) => ({
      ...prev,
      presetId,
      lengthCm: preset.lengthCm,
      widthCm: preset.widthCm,
      heightCm: preset.heightCm,
      weightKg: preset.weightKg,
      stackable: preset.stackable,
      quantity: presetId === 'export_carton' ? 420 : prev.quantity > 120 ? 22 : prev.quantity,
    }));
  };

  // Top-down SVG dimensions
  const svgW = 640;
  const svgH = 180;
  const padX = 28;
  const padY = 24;
  const drawW = svgW - padX * 2;
  const drawH = svgH - padY * 2;
  const scaleX = drawW / activeEval.spec.lengthCm;
  const scaleY = drawH / activeEval.spec.widthCm;

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-gray-950/60">
        <div>
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">
              Container Load Planner & Pallet Utilization
            </h3>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            2D stowage optimizer & equipment selector across 20&apos;DC, 40&apos;DC, 40&apos;HC, and LCL consolidation.
          </p>
        </div>

        {/* Recommendation & Cross-Tool Sync */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="text-xs">
              <span className="font-bold text-emerald-800 dark:text-emerald-300">
                Optimal: {plan.recommendedMode === 'LCL' ? 'LCL Consolidation' : `${plan.evaluations[plan.recommendedMode].containersRequired}× ${CONTAINER_SPECS[plan.recommendedMode].shortLabel}`}
              </span>
              {plan.savingsVsNextBestUsd > 0 && (
                <span className="ml-2 text-emerald-700 dark:text-emerald-400 font-medium">
                  (Saves ${plan.savingsVsNextBestUsd.toLocaleString()})
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSyncToOps}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{syncedFlash ? 'Synced to Quote & Runner' : 'Sync to Quote & Runner'}</span>
          </button>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Cargo Spec Controls */}
        <div className="xl:col-span-4 space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
              Cargo Packaging Preset
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {CARGO_UNIT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold border transition-colors ${
                    input.presetId === preset.id
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-indigo-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dimensions Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">
                Length (cm)
              </label>
              <input
                type="number"
                min={10}
                max={1200}
                value={input.lengthCm}
                onChange={(e) =>
                  setInput((p) => ({ ...p, presetId: 'custom', lengthCm: Number(e.target.value) || 10 }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">
                Width (cm)
              </label>
              <input
                type="number"
                min={10}
                max={235}
                value={input.widthCm}
                onChange={(e) =>
                  setInput((p) => ({ ...p, presetId: 'custom', widthCm: Number(e.target.value) || 10 }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">
                Height (cm)
              </label>
              <input
                type="number"
                min={10}
                max={269}
                value={input.heightCm}
                onChange={(e) =>
                  setInput((p) => ({ ...p, presetId: 'custom', heightCm: Number(e.target.value) || 10 }))
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">
                Gross Weight / Unit (kg)
              </label>
              <input
                type="number"
                min={1}
                max={25000}
                value={input.weightKg}
                onChange={(e) => setInput((p) => ({ ...p, weightKg: Math.max(1, Number(e.target.value) || 1) }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 mb-1">
                Total Quantity (Units)
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={input.quantity}
                onChange={(e) => setInput((p) => ({ ...p, quantity: Math.max(1, Number(e.target.value) || 1) }))}
                className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="flex items-center gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={input.stackable}
                onChange={(e) => setInput((p) => ({ ...p, stackable: e.target.checked }))}
                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
              Stackable
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={input.allowRotation}
                onChange={(e) => setInput((p) => ({ ...p, allowRotation: e.target.checked }))}
                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <RotateCw className="w-3.5 h-3.5 text-indigo-500" />
              90° Pinwheel Fit
            </label>
          </div>

          {/* Shipment Totals Card */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">Total Cargo Cube</span>
              <div className="text-base font-bold font-mono text-gray-900 dark:text-white">
                {plan.totalVolumeCbm.toFixed(2)} CBM
              </div>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">Total Gross Weight</span>
              <div className="text-base font-bold font-mono text-gray-900 dark:text-white">
                {plan.totalWeightKg.toLocaleString()} kg
              </div>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">Void Space</span>
              <div className="text-sm font-bold font-mono text-amber-600 dark:text-amber-400">
                {Math.max(0, 100 - activeEval.volumeUtilizationPct).toFixed(1)}%
              </div>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">Payload Margin</span>
              <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {Math.max(0, activeEval.spec.maxPayloadKg - plan.totalWeightKg / Math.max(1, activeEval.containersRequired)).toLocaleString(undefined, { maximumFractionDigits: 0 })} kg
              </div>
            </div>
          </div>

          {/* One-Click Auto-Optimize Layout Presets */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Auto-Optimize Strategy
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setInput((p) => ({ ...p, stackable: true, allowRotation: true }));
                  if (plan.recommendedMode !== 'LCL') setSelectedContainer(plan.recommendedMode);
                }}
                className="px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
              >
                Max Cube
              </button>
              <button
                type="button"
                onClick={() => {
                  setInput((p) => ({ ...p, stackable: false, allowRotation: true }));
                  setSelectedContainer('40DC');
                }}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:hover:bg-gray-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
              >
                Balanced
              </button>
              <button
                type="button"
                onClick={() => {
                  setInput((p) => ({ ...p, allowRotation: true }));
                  setSelectedContainer('20DC');
                }}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:hover:bg-gray-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
              >
                Heavy 20&apos;
              </button>
            </div>
          </div>
        </div>

        {/* Right: 2D Stowage Floor Plan & Mode Comparison */}
        <div className="xl:col-span-8 space-y-4">
          {/* Equipment Selector Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['20DC', '40DC', '40HC'] as ContainerTypeId[]).map((cid) => {
                const ev = plan.evaluations[cid];
                const isRec = plan.recommendedMode === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setSelectedContainer(cid)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 ${
                      selectedContainer === cid
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500 shadow-xs'
                        : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-slate-400'
                    }`}
                  >
                    <span>{ev.spec.shortLabel}</span>
                    <span className="text-[10px] opacity-80 font-mono">
                      ({ev.containersRequired}×)
                    </span>
                    {isRec && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] uppercase">
                        Best
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] font-mono text-gray-500 dark:text-gray-400">
              Internal: {activeEval.spec.lengthCm} × {activeEval.spec.widthCm} × {activeEval.spec.heightCm} cm • Max{' '}
              {(activeEval.spec.maxPayloadKg / 1000).toFixed(1)}t
            </div>
          </div>

          {/* 2D Top-Down SVG Bay Visualizer */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-900 p-3 relative overflow-hidden">
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-2">
              <span className="font-semibold flex items-center gap-1.5">
                <Box className="w-3.5 h-3.5 text-sky-400" />
                Container #1 Top-Down Floor Plan ({activeEval.firstContainerLoadedUnits} of {activeEval.effectiveUnitsPerContainer} max units loaded)
              </span>
              <span className="font-mono text-slate-400">
                {activeEval.floorSlotsPerContainer} floor slots × {activeEval.maxLayers} layer{activeEval.maxLayers === 1 ? '' : 's'}
              </span>
            </div>

            {!activeEval.fitsSingleUnit ? (
              <div className="h-[150px] flex flex-col items-center justify-center text-amber-300 text-xs gap-2">
                <AlertTriangle className="w-6 h-6" />
                <span>Cargo unit dimensions or weight exceed {activeEval.spec.label} physical limits.</span>
              </div>
            ) : (
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label={`${activeEval.spec.label} top-down pallet layout`}
              >
                <defs>
                  <pattern id="unusedHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="8" stroke="#334155" strokeWidth="1.5" />
                  </pattern>
                </defs>

                {/* Container Outer Wall */}
                <rect
                  x={padX - 4}
                  y={padY - 4}
                  width={drawW + 8}
                  height={drawH + 8}
                  rx={4}
                  fill="#0f172a"
                  stroke="#475569"
                  strokeWidth={2}
                />

                {/* Container Floor Base (Hatched unused space) */}
                <rect
                  x={padX}
                  y={padY}
                  width={drawW}
                  height={drawH}
                  fill="url(#unusedHatch)"
                  stroke="#64748b"
                  strokeWidth={1}
                />

                {/* Rear Door Indicator */}
                <line
                  x1={padX + drawW + 4}
                  y1={padY + 6}
                  x2={padX + drawW + 4}
                  y2={padY + drawH - 6}
                  stroke="#38bdf8"
                  strokeWidth={3}
                  strokeDasharray="4 3"
                />
                <text
                  x={padX + drawW + 14}
                  y={padY + drawH / 2}
                  fill="#38bdf8"
                  fontSize="9"
                  fontWeight="700"
                  textAnchor="middle"
                  transform={`rotate(-90 ${padX + drawW + 14} ${padY + drawH / 2})`}
                >
                  DOORS
                </text>

                {/* Placed Slots */}
                {activeEval.firstContainerSlots.map((slot) => {
                  const rx = padX + slot.xCm * scaleX;
                  const ry = padY + slot.yCm * scaleY;
                  const rw = Math.max(2, slot.lengthCm * scaleX - 1.5);
                  const rh = Math.max(2, slot.widthCm * scaleY - 1.5);

                  const fill = !slot.filled
                    ? '#1e293b'
                    : slot.rotated
                      ? '#0284c7'
                      : '#4f46e5';
                  const stroke = !slot.filled
                    ? '#475569'
                    : slot.rotated
                      ? '#7dd3fc'
                      : '#a5b4fc';

                  return (
                    <g key={slot.index}>
                      <rect
                        x={rx + 0.75}
                        y={ry + 0.75}
                        width={rw}
                        height={rh}
                        rx={2}
                        fill={fill}
                        fillOpacity={slot.filled ? 0.9 : 0.35}
                        stroke={stroke}
                        strokeWidth={1}
                      />
                      {rw >= 22 && rh >= 18 && (
                        <text
                          x={rx + rw / 2}
                          y={ry + rh / 2 + 3}
                          fill={slot.filled ? '#ffffff' : '#64748b'}
                          fontSize="9"
                          fontWeight="700"
                          textAnchor="middle"
                        >
                          {slot.filled
                            ? slot.stackedCount > 1
                              ? `×${slot.stackedCount}`
                              : `#${slot.index}`
                            : '·'}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Dimension Labels */}
                <text x={padX + drawW / 2} y={14} fill="#94a3b8" fontSize="10" textAnchor="middle" fontFamily="monospace">
                  Length: {activeEval.spec.lengthCm} cm ({(activeEval.spec.lengthCm / 100).toFixed(2)} m)
                </text>
                <text
                  x={13}
                  y={padY + drawH / 2}
                  fill="#94a3b8"
                  fontSize="10"
                  textAnchor="middle"
                  fontFamily="monospace"
                  transform={`rotate(-90 13 ${padY + drawH / 2})`}
                >
                  {activeEval.spec.widthCm} cm
                </text>
              </svg>
            )}

            {/* Legend */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 border border-indigo-300" />
                  Standard Orientation
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 border border-sky-300" />
                  Rotated 90° (Pinwheel)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-800 border border-slate-600" />
                  Available Slot
                </span>
              </div>
              <span className="uppercase tracking-wider font-semibold text-amber-300">
                Constraint: {activeEval.limitingFactor}
              </span>
            </div>
          </div>

          {/* Utilization Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Floor Footprint', pct: activeEval.floorUtilizationPct, color: 'bg-sky-500' },
              { label: 'Cubic Volume (CBM)', pct: activeEval.volumeUtilizationPct, color: 'bg-indigo-500' },
              { label: 'Payload Weight', pct: activeEval.weightUtilizationPct, color: activeEval.weightUtilizationPct > 90 ? 'bg-rose-500' : 'bg-emerald-500' },
            ].map((bar) => (
              <div key={bar.label} className="p-3 rounded-lg bg-slate-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-gray-600 dark:text-gray-300">{bar.label}</span>
                  <span className="font-mono font-bold text-gray-900 dark:text-white">{bar.pct.toFixed(1)}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${bar.color}`}
                    style={{ width: `${Math.min(100, Math.max(2, bar.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* 4-Mode Comparison Matrix */}
          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-gray-800/80 text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="px-3 py-2 font-bold">Equipment / Mode</th>
                  <th className="px-3 py-2 font-bold text-right">Units / Box</th>
                  <th className="px-3 py-2 font-bold text-right">Qty Needed</th>
                  <th className="px-3 py-2 font-bold text-right">Cube Util.</th>
                  <th className="px-3 py-2 font-bold text-right">Weight Util.</th>
                  <th className="px-3 py-2 font-bold text-right">Est. Ocean Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {(['20DC', '40DC', '40HC'] as ContainerTypeId[]).map((cid) => {
                  const ev = plan.evaluations[cid];
                  const isRec = plan.recommendedMode === cid;
                  return (
                    <tr
                      key={cid}
                      onClick={() => setSelectedContainer(cid)}
                      className={`cursor-pointer transition-colors ${
                        isRec
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                          : selectedContainer === cid
                            ? 'bg-indigo-50/50 dark:bg-indigo-950/20'
                            : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                      }`}
                    >
                      <td className="px-3 py-2 font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <span>{ev.spec.label}</span>
                        {isRec && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Recommended
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{ev.effectiveUnitsPerContainer}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">{ev.containersRequired}×</td>
                      <td className="px-3 py-2 text-right font-mono">{ev.volumeUtilizationPct.toFixed(0)}%</td>
                      <td className="px-3 py-2 text-right font-mono">{ev.weightUtilizationPct.toFixed(0)}%</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-gray-900 dark:text-white">
                        ${ev.estimatedTotalFreightUsd.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
                <tr className={plan.recommendedMode === 'LCL' ? 'bg-emerald-50/60 dark:bg-emerald-950/25' : ''}>
                  <td className="px-3 py-2 font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                    <span>LCL Shared Consolidation</span>
                    {plan.recommendedMode === 'LCL' && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        Recommended
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-gray-500">Shared</td>
                  <td className="px-3 py-2 text-right font-mono">{plan.lclOption.chargeableWm.toFixed(1)} W/M</td>
                  <td className="px-3 py-2 text-right font-mono text-gray-500" colSpan={2}>
                    {plan.lclOption.feasible ? 'CFS Consolidated' : 'Over LCL Cap'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-gray-900 dark:text-white">
                    {plan.lclOption.feasible ? `$${plan.lclOption.estimatedTotalFreightUsd.toLocaleString()}` : 'N/A'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex items-start gap-2 text-xs text-gray-600 dark:text-gray-300 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 rounded-lg px-3 py-2">
            <TrendingDown className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>{plan.recommendationReason}</span>
            <Scale className="w-3.5 h-3.5 text-gray-400 shrink-0 ml-auto mt-0.5 hidden sm:block" />
          </div>
        </div>
      </div>
    </div>
  );
}
