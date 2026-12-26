import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  PackageCheck,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CFS_STORAGE_KEY,
  createSeedCfsBoxes,
  evaluateCfsBoxUtilization,
  findBestFitCfsBox,
  type CfsCargoLot,
  type CfsConsolidationBox,
} from '../../lib/cfsSchedulerEngine';
import { getDaysUntilIsoDate } from '../../lib/vesselScheduleEngine';
import { createSecureId } from '../../lib/idUtils';
import { formatLocalizedDate, formatLocalizedNumber } from '../../lib/localeFormatter';

const STATUS_BADGES: Record<string, string> = {
  Open: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  Optimal: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  'Near Full': 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  Overloaded: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

function loadCfsBoxes(): CfsConsolidationBox[] {
  try {
    const raw = window.localStorage.getItem(CFS_STORAGE_KEY);
    if (!raw) return createSeedCfsBoxes();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as CfsConsolidationBox[])
      : createSeedCfsBoxes();
  } catch (err) {
    console.warn('[CfsConsolidationSchedulerPanel] Failed to restore CFS boxes:', err);
    return createSeedCfsBoxes();
  }
}

export default function CfsConsolidationSchedulerPanel() {
  const [boxes, setBoxes] = useState<CfsConsolidationBox[]>(() => loadCfsBoxes());
  const [notice, setNotice] = useState<string | null>(null);

  // Quick lot assignment form
  const [bookingRef, setBookingRef] = useState('LCL-');
  const [shipper, setShipper] = useState('');
  const [commodity, setCommodity] = useState('');
  const [volumeCbm, setVolumeCbm] = useState('6.5');
  const [weightKg, setWeightKg] = useState('2200');
  const [pieces, setPieces] = useState('12');
  const [targetBoxId, setTargetBoxId] = useState<string>('AUTO');

  useEffect(() => {
    try {
      window.localStorage.setItem(CFS_STORAGE_KEY, JSON.stringify(boxes));
    } catch (err) {
      console.warn('[CfsConsolidationSchedulerPanel] Failed to persist CFS boxes:', err);
    }
  }, [boxes]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(t);
  }, [notice]);

  const handleAddLot = (e: React.FormEvent) => {
    e.preventDefault();
    const vol = Math.max(0.1, Number(volumeCbm) || 0);
    const wt = Math.max(10, Number(weightKg) || 0);
    const lot: CfsCargoLot = {
      id: createSecureId('lot'),
      bookingRef: bookingRef.trim() || createSecureId('LCL').toUpperCase(),
      shipper: shipper.trim() || 'New Shipper',
      commodity: commodity.trim() || 'General Cargo',
      pieces: Math.max(1, Number(pieces) || 1),
      volumeCbm: vol,
      weightKg: wt,
      hazmat: false,
      received: false,
    };

    const chosenBox =
      targetBoxId === 'AUTO'
        ? findBestFitCfsBox(boxes, vol, wt)
        : boxes.find((b) => b.id === targetBoxId) ?? null;

    if (!chosenBox) {
      setNotice('No container has enough remaining cube and payload for this lot.');
      return;
    }

    setBoxes((prev) =>
      prev.map((box) =>
        box.id === chosenBox.id ? { ...box, lots: [...box.lots, lot] } : box
      )
    );
    setBookingRef('LCL-');
    setShipper('');
    setCommodity('');
    setNotice(`Assigned ${lot.bookingRef} to ${chosenBox.consolRef} (${chosenBox.warehouseBay})`);
  };

  const handleToggleReceived = (boxId: string, lotId: string) => {
    setBoxes((prev) =>
      prev.map((box) =>
        box.id !== boxId
          ? box
          : {
              ...box,
              lots: box.lots.map((l) => (l.id === lotId ? { ...l, received: !l.received } : l)),
            }
      )
    );
  };

  const handleRemoveLot = (boxId: string, lotId: string) => {
    setBoxes((prev) =>
      prev.map((box) =>
        box.id !== boxId ? box : { ...box, lots: box.lots.filter((l) => l.id !== lotId) }
      )
    );
  };

  const handleReset = () => {
    setBoxes(createSeedCfsBoxes());
    setNotice('Restored sample CFS consolidations');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-emerald-500" />
            <span>Warehouse CFS Consolidation &amp; Cutoff Scheduler</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track LCL lot intake, monitor container cube/payload limits, and auto-assign cargo to the tightest fit.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Sample
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Add Lot Quick Bar */}
      <form
        onSubmit={handleAddLot}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end"
      >
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Booking Ref</span>
          <input
            type="text"
            required
            value={bookingRef}
            onChange={(e) => setBookingRef(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Shipper</span>
          <input
            type="text"
            required
            placeholder="Atlas Tools"
            value={shipper}
            onChange={(e) => setShipper(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Commodity</span>
          <input
            type="text"
            placeholder="Spare Parts"
            value={commodity}
            onChange={(e) => setCommodity(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Pieces</span>
          <input
            type="number"
            min="1"
            value={pieces}
            onChange={(e) => setPieces(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">CBM</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            value={volumeCbm}
            onChange={(e) => setVolumeCbm(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Weight (kg)</span>
          <input
            type="number"
            min="10"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Target Box</span>
          <select
            value={targetBoxId}
            onChange={(e) => setTargetBoxId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="AUTO">Auto Best-Fit</option>
            {boxes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.consolRef} ({b.equipmentType})
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer col-span-2 sm:col-span-1"
        >
          {targetBoxId === 'AUTO' ? <Sparkles className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {targetBoxId === 'AUTO' ? 'Best-Fit' : 'Add Lot'}
        </button>
      </form>

      {/* Container Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {boxes.map((box) => {
          const util = evaluateCfsBoxUtilization(box);
          const daysToCutoff = getDaysUntilIsoDate(box.cfsCutoffIso);
          return (
            <div
              key={box.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{box.consolRef}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {box.equipmentType}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGES[util.status]}`}>
                      {util.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {box.laneCode} · {box.warehouseBay} · Cutoff {formatLocalizedDate(box.cfsCutoffIso)}{' '}
                    <span
                      className={
                        daysToCutoff <= 2
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      ({daysToCutoff <= 0 ? 'Due today' : `${daysToCutoff}d left`})
                    </span>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
                  {util.receivedLots}/{util.totalLots} lots received
                </div>
              </div>

              {/* Cube & Weight Bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">Volume (CBM)</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {util.usedVolumeCbm} / {box.maxVolumeCbm} ({util.volumePct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        util.volumePct > 100
                          ? 'bg-rose-500'
                          : util.volumePct >= 88
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, util.volumePct)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">Payload (kg)</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {formatLocalizedNumber(util.usedWeightKg, { maximumFractionDigits: 0 })} /{' '}
                      {formatLocalizedNumber(box.maxWeightKg, { maximumFractionDigits: 0 })} ({util.weightPct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        util.weightPct > 100
                          ? 'bg-rose-500'
                          : util.weightPct >= 88
                          ? 'bg-amber-500'
                          : 'bg-sky-500'
                      }`}
                      style={{ width: `${Math.min(100, util.weightPct)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Lots List */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1.5">
                {box.lots.map((lot) => (
                  <div
                    key={lot.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleReceived(box.id, lot.id)}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      {lot.received ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {lot.bookingRef} · {lot.shipper}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {lot.commodity} · {lot.pieces} pcs
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      <span>{lot.volumeCbm} m³</span>
                      <span>{formatLocalizedNumber(lot.weightKg, { maximumFractionDigits: 0 })} kg</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLot(box.id, lot.id)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        aria-label={`Remove ${lot.bookingRef}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
