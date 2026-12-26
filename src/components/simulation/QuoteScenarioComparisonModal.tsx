import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, RotateCcw, Scale, Trash2, X } from 'lucide-react';

export interface ComparisonScenario {
  id: string;
  label: string;
  carrier: string;
  lane: string;
  equipment: '20DC' | '40DC' | '40HC' | 'LCL';
  incoterm: string;
  transitDays: number;
  baseFreightUsd: number;
  surchargesUsd: number;
  ddRiskUsd: number;
  marginPct: number;
  co2Kg: number;
}

interface QuoteScenarioComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLane?: string;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(4);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now()}`;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function computeTotalBuy(s: ComparisonScenario): number {
  return s.baseFreightUsd + s.surchargesUsd + s.ddRiskUsd;
}

function computeSell(s: ComparisonScenario): number {
  const buy = computeTotalBuy(s);
  return Math.round(buy * (1 + s.marginPct / 100));
}

export const QuoteScenarioComparisonModal: React.FC<QuoteScenarioComparisonModalProps> = ({
  isOpen,
  onClose,
  defaultLane = 'CNSHA → NLRTM',
}) => {
  const initialScenarios = (): ComparisonScenario[] => [
    {
      id: 'scn-a',
      label: 'Baseline Ocean',
      carrier: 'Maersk',
      lane: defaultLane,
      equipment: '40HC',
      incoterm: 'CIF',
      transitDays: 32,
      baseFreightUsd: 3450,
      surchargesUsd: 680,
      ddRiskUsd: 240,
      marginPct: 12,
      co2Kg: 1420,
    },
    {
      id: 'scn-b',
      label: 'Express Priority',
      carrier: 'Hapag-Lloyd',
      lane: defaultLane,
      equipment: '40HC',
      incoterm: 'CIF',
      transitDays: 26,
      baseFreightUsd: 4250,
      surchargesUsd: 790,
      ddRiskUsd: 120,
      marginPct: 14,
      co2Kg: 1680,
    },
    {
      id: 'scn-c',
      label: 'Low-Carbon Economy',
      carrier: 'CMA CGM',
      lane: defaultLane,
      equipment: '40HC',
      incoterm: 'FOB',
      transitDays: 36,
      baseFreightUsd: 3120,
      surchargesUsd: 540,
      ddRiskUsd: 390,
      marginPct: 11,
      co2Kg: 980,
    },
  ];

  const [scenarios, setScenarios] = useState<ComparisonScenario[]>(initialScenarios);

  const winners = useMemo(() => {
    if (scenarios.length === 0) return { costId: '', fastId: '', greenId: '', marginId: '' };
    const cost = [...scenarios].sort((a, b) => computeSell(a) - computeSell(b))[0]?.id || '';
    const fast = [...scenarios].sort((a, b) => a.transitDays - b.transitDays)[0]?.id || '';
    const green = [...scenarios].sort((a, b) => a.co2Kg - b.co2Kg)[0]?.id || '';
    const margin = [...scenarios].sort((a, b) => b.marginPct - a.marginPct)[0]?.id || '';
    return { costId: cost, fastId: fast, greenId: green, marginId: margin };
  }, [scenarios]);

  if (!isOpen) return null;

  const baselineSell = scenarios[0] ? computeSell(scenarios[0]) : 0;

  const updateField = <K extends keyof ComparisonScenario>(
    id: string,
    key: K,
    val: ComparisonScenario[K]
  ) => {
    setScenarios((prev) => prev.map((s) => (s.id === id ? { ...s, [key]: val } : s)));
  };

  const addScenario = () => {
    if (scenarios.length >= 4) return;
    setScenarios((prev) => [
      ...prev,
      {
        id: `scn-${makeId()}`,
        label: `Option ${String.fromCharCode(65 + prev.length)}`,
        carrier: 'MSC',
        lane: defaultLane,
        equipment: '40HC',
        incoterm: 'CIF',
        transitDays: 34,
        baseFreightUsd: 3320,
        surchargesUsd: 620,
        ddRiskUsd: 260,
        marginPct: 12,
        co2Kg: 1350,
      },
    ]);
  };

  const duplicateScenario = (scn: ComparisonScenario) => {
    if (scenarios.length >= 4) return;
    setScenarios((prev) => [
      ...prev,
      { ...scn, id: `scn-${makeId()}`, label: `${scn.label} (Copy)` },
    ]);
  };

  const removeScenario = (id: string) => {
    if (scenarios.length <= 2) return;
    setScenarios((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Multi-Scenario Quote Comparison Matrix</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compare up to 4 freight scenarios side by side with baseline deltas and best-in-class highlights.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScenarios(initialScenarios())}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              disabled={scenarios.length >= 4}
              onClick={addScenario}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Scenario
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close comparison matrix"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className="text-left py-2.5 px-3 w-44 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Metric
                  </th>
                  {scenarios.map((s) => (
                    <th key={s.id} className="text-left py-2.5 px-3 min-w-[200px] align-top">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <input
                          type="text"
                          value={s.label}
                          onChange={(e) => updateField(s.id, 'label', e.target.value)}
                          className="font-bold text-sm text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-indigo-500 outline-none w-full"
                        />
                        <div className="flex items-center gap-0.5 shrink-0">
                          {scenarios.length < 4 && (
                            <button
                              type="button"
                              onClick={() => duplicateScenario(s)}
                              className="p-1 rounded text-slate-400 hover:text-indigo-600 cursor-pointer"
                              title="Duplicate scenario"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {scenarios.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeScenario(s.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove scenario"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 min-h-[18px]">
                        {winners.costId === s.id && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold">
                            <Check className="w-2.5 h-2.5" /> Lowest Quote
                          </span>
                        )}
                        {winners.fastId === s.id && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-semibold">
                            Fastest
                          </span>
                        )}
                        {winners.greenId === s.id && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-[10px] font-semibold">
                            Lowest CO₂
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Carrier</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        value={s.carrier}
                        onChange={(e) => updateField(s.id, 'carrier', e.target.value)}
                        className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Equipment / Incoterm</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3 flex gap-1.5">
                      <select
                        value={s.equipment}
                        onChange={(e) => updateField(s.id, 'equipment', e.target.value as ComparisonScenario['equipment'])}
                        className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      >
                        <option value="20DC">20DC</option>
                        <option value="40DC">40DC</option>
                        <option value="40HC">40HC</option>
                        <option value="LCL">LCL</option>
                      </select>
                      <input
                        value={s.incoterm}
                        onChange={(e) => updateField(s.id, 'incoterm', e.target.value.toUpperCase())}
                        className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Transit Days</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={1}
                        value={s.transitDays}
                        onChange={(e) => updateField(s.id, 'transitDays', Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Ocean Base (USD)</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        value={s.baseFreightUsd}
                        onChange={(e) => updateField(s.id, 'baseFreightUsd', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">BAF &amp; Surcharges</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        value={s.surchargesUsd}
                        onChange={(e) => updateField(s.id, 'surchargesUsd', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Est. D&amp;D Risk (USD)</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        value={s.ddRiskUsd}
                        onChange={(e) => updateField(s.id, 'ddRiskUsd', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Target Margin (%)</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={0.5}
                        value={s.marginPct}
                        onChange={(e) => updateField(s.id, 'marginPct', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-400">Scope 3 CO₂ (kg)</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        value={s.co2Kg}
                        onChange={(e) => updateField(s.id, 'co2Kg', Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </td>
                  ))}
                </tr>
                <tr className="bg-slate-50 dark:bg-slate-950/60 font-semibold">
                  <td className="py-3 px-3 text-slate-700 dark:text-slate-200">All-In Buy Cost</td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-3 px-3 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {fmtUsd(computeTotalBuy(s))}
                    </td>
                  ))}
                </tr>
                <tr className="bg-indigo-50/60 dark:bg-indigo-950/30 font-bold">
                  <td className="py-3.5 px-3 text-indigo-900 dark:text-indigo-200">Customer Quote Price</td>
                  {scenarios.map((s, idx) => {
                    const sell = computeSell(s);
                    const delta = sell - baselineSell;
                    return (
                      <td key={s.id} className="py-3.5 px-3 font-mono tabular-nums">
                        <div className="text-base text-indigo-700 dark:text-indigo-300">{fmtUsd(sell)}</div>
                        <div className={`text-[11px] font-semibold ${idx === 0 ? 'text-slate-400' : delta <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {idx === 0 ? 'Baseline' : `${delta >= 0 ? '+' : ''}${fmtUsd(delta)} vs baseline`}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
