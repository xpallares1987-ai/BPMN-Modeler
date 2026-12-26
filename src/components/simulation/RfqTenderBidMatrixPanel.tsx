import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Download,
  Plus,
  RotateCcw,
  Scale,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import {
  DEFAULT_RFQ_WEIGHTS,
  RFQ_STORAGE_KEY,
  buildRfqCsv,
  createSeedRfqLanes,
  evaluateRfqLane,
  type RfqCarrierBid,
  type RfqLane,
  type RfqScoringWeights,
} from '../../lib/rfqTenderEngine';
import { createSecureId } from '../../lib/idUtils';
import { formatLocalizedCurrency, formatLocalizedNumber } from '../../lib/localeFormatter';

interface PersistedRfqState {
  lanes: RfqLane[];
  weights: RfqScoringWeights;
}

function loadRfqState(): PersistedRfqState {
  try {
    const raw = window.localStorage.getItem(RFQ_STORAGE_KEY);
    if (!raw) return { lanes: createSeedRfqLanes(), weights: { ...DEFAULT_RFQ_WEIGHTS } };
    const parsed = JSON.parse(raw) as Partial<PersistedRfqState>;
    if (!Array.isArray(parsed.lanes) || parsed.lanes.length === 0) {
      return { lanes: createSeedRfqLanes(), weights: { ...DEFAULT_RFQ_WEIGHTS } };
    }
    return {
      lanes: parsed.lanes,
      weights: parsed.weights ? { ...DEFAULT_RFQ_WEIGHTS, ...parsed.weights } : { ...DEFAULT_RFQ_WEIGHTS },
    };
  } catch (err) {
    console.warn('[RfqTenderBidMatrixPanel] Failed to restore RFQ tenders:', err);
    return { lanes: createSeedRfqLanes(), weights: { ...DEFAULT_RFQ_WEIGHTS } };
  }
}

export default function RfqTenderBidMatrixPanel() {
  const [lanes, setLanes] = useState<RfqLane[]>(() => loadRfqState().lanes);
  const [weights, setWeights] = useState<RfqScoringWeights>(() => loadRfqState().weights);
  const [selectedLaneId, setSelectedLaneId] = useState<string>(() => loadRfqState().lanes[0]?.id ?? '');
  const [showAddBid, setShowAddBid] = useState(false);
  const [showAddLane, setShowAddLane] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Bid form
  const [newCarrier, setNewCarrier] = useState('');
  const [newLoop, setNewLoop] = useState('');
  const [newRate, setNewRate] = useState('2700');
  const [newTransit, setNewTransit] = useState('28');
  const [newOnTime, setNewOnTime] = useState('84');
  const [newCo2, setNewCo2] = useState('1900');

  // Add Lane form
  const [laneOrigin, setLaneOrigin] = useState('');
  const [laneDest, setLaneDest] = useState('');
  const [laneFeu, setLaneFeu] = useState('120');
  const [laneTargetRate, setLaneTargetRate] = useState('2800');
  const [laneEquip, setLaneEquip] = useState<RfqLane['equipmentType']>('40HC');

  useEffect(() => {
    try {
      const payload: PersistedRfqState = { lanes, weights };
      window.localStorage.setItem(RFQ_STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn('[RfqTenderBidMatrixPanel] Failed to persist RFQ tenders:', err);
    }
  }, [lanes, weights]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [notice]);

  const activeLane = useMemo(
    () => lanes.find((l) => l.id === selectedLaneId) ?? lanes[0] ?? null,
    [lanes, selectedLaneId]
  );

  const summary = useMemo(
    () => (activeLane ? evaluateRfqLane(activeLane, weights) : null),
    [activeLane, weights]
  );

  const portfolioMetrics = useMemo(() => {
    let totalSpend = 0;
    let totalSavings = 0;
    let totalFeu = 0;
    for (const lane of lanes) {
      const s = evaluateRfqLane(lane, weights);
      totalSpend += s.allocatedAnnualSpendUsd;
      totalSavings += s.savingsVsTargetUsd;
      totalFeu += s.allocatedFeu;
    }
    return { totalSpend, totalSavings, totalFeu };
  }, [lanes, weights]);

  const handleAllocationChange = (bidId: string, rawVal: number) => {
    if (!activeLane) return;
    const nextPct = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawVal) ? rawVal : 0)));
    setLanes((prev) =>
      prev.map((lane) =>
        lane.id !== activeLane.id
          ? lane
          : {
              ...lane,
              bids: lane.bids.map((b) => (b.id === bidId ? { ...b, allocationPct: nextPct } : b)),
            }
      )
    );
  };

  const handleAutoAllocateWinner = () => {
    if (!activeLane || !summary || summary.scoredBids.length === 0) return;
    const winnerId = summary.scoredBids[0].id;
    const runnerUpId = summary.scoredBids[1]?.id;
    setLanes((prev) =>
      prev.map((lane) =>
        lane.id !== activeLane.id
          ? lane
          : {
              ...lane,
              bids: lane.bids.map((b) => ({
                ...b,
                allocationPct:
                  runnerUpId
                    ? b.id === winnerId
                      ? 70
                      : b.id === runnerUpId
                      ? 30
                      : 0
                    : b.id === winnerId
                    ? 100
                    : 0,
              })),
            }
      )
    );
    setNotice(runnerUpId ? 'Allocated 70% / 30% to top 2 ranked bids' : 'Allocated 100% to top bid');
  };

  const handleAddBid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLane || !newCarrier.trim()) return;
    const bid: RfqCarrierBid = {
      id: createSecureId('bid'),
      carrier: newCarrier.trim(),
      serviceLoop: newLoop.trim() || 'SPOT',
      allInRateUsd: Math.max(100, Number(newRate) || 0),
      transitDays: Math.max(1, Number(newTransit) || 1),
      onTimePct: Math.max(1, Math.min(100, Number(newOnTime) || 80)),
      co2KgPerFeu: Math.max(100, Number(newCo2) || 1500),
      freeTimeDays: 7,
      allocationPct: 0,
    };
    setLanes((prev) =>
      prev.map((l) => (l.id === activeLane.id ? { ...l, bids: [...l.bids, bid] } : l))
    );
    setNewCarrier('');
    setNewLoop('');
    setShowAddBid(false);
    setNotice(`Added ${bid.carrier} bid to ${activeLane.laneCode}`);
  };

  const handleDeleteBid = (bidId: string) => {
    if (!activeLane) return;
    setLanes((prev) =>
      prev.map((l) =>
        l.id === activeLane.id ? { ...l, bids: l.bids.filter((b) => b.id !== bidId) } : l
      )
    );
  };

  const handleAddLane = (e: React.FormEvent) => {
    e.preventDefault();
    const origin = laneOrigin.trim();
    const dest = laneDest.trim();
    if (!origin || !dest) return;
    const id = createSecureId('lane');
    const newLane: RfqLane = {
      id,
      laneCode: `${origin.slice(0, 5).toUpperCase()} → ${dest.slice(0, 5).toUpperCase()}`,
      originPort: origin,
      destinationPort: dest,
      annualVolumeFeu: Math.max(1, Number(laneFeu) || 100),
      equipmentType: laneEquip,
      targetRateUsd: Math.max(100, Number(laneTargetRate) || 2500),
      bids: [],
    };
    setLanes((prev) => [...prev, newLane]);
    setSelectedLaneId(id);
    setLaneOrigin('');
    setLaneDest('');
    setShowAddLane(false);
    setNotice(`Created lane ${newLane.laneCode}`);
  };

  const handleExportCsv = () => {
    const csv = buildRfqCsv(lanes, weights);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rfq-tender-matrix-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice('Exported RFQ bid matrix CSV');
  };

  const handleResetSeed = () => {
    const seeded = createSeedRfqLanes();
    setLanes(seeded);
    setWeights({ ...DEFAULT_RFQ_WEIGHTS });
    setSelectedLaneId(seeded[0].id);
    setNotice('Restored sample RFQ lanes');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Scale className="w-4 h-4 text-indigo-500" />
            <span>Multi-Lane RFQ &amp; Carrier Tender Bid Matrix</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Score carrier bids across cost, transit, reliability, and CO₂, then lock annual FEU allocation splits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddLane((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Lane
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleResetSeed}
            title="Restore sample tender lanes"
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg text-xs font-medium bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Portfolio KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Awarded Portfolio Spend</div>
          <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
            {formatLocalizedCurrency(portfolioMetrics.totalSpend)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {formatLocalizedNumber(portfolioMetrics.totalFeu, { maximumFractionDigits: 0 })} allocated FEU
          </div>
        </div>
        <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
            Savings vs Target
          </div>
          <div
            className={`mt-1 text-base font-bold ${
              portfolioMetrics.totalSavings >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {portfolioMetrics.totalSavings >= 0 ? '+' : ''}
            {formatLocalizedCurrency(portfolioMetrics.totalSavings)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Across {lanes.length} lanes</div>
        </div>
        <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-indigo-500" />
            Top Ranked ({activeLane?.laneCode ?? '—'})
          </div>
          <div className="mt-1 text-base font-bold text-indigo-600 dark:text-indigo-400">
            {summary?.bestOverallCarrier ?? '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Score {summary?.scoredBids[0]?.weightedScore ?? 0} / 100
          </div>
        </div>
        <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Lane Allocation</div>
          <div
            className={`mt-1 text-base font-bold ${
              summary?.totalAllocationPct === 100
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {summary?.totalAllocationPct ?? 0}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Avg {summary?.weightedAvgTransitDays ?? 0}d · {summary?.weightedAvgOnTimePct ?? 0}% OTD
          </div>
        </div>
      </div>

      {/* Add Lane Inline Form */}
      {showAddLane && (
        <form
          onSubmit={handleAddLane}
          className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
        >
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Origin Port</span>
            <input
              type="text"
              required
              placeholder="CNSHA"
              value={laneOrigin}
              onChange={(e) => setLaneOrigin(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Dest Port</span>
            <input
              type="text"
              required
              placeholder="DEHAM"
              value={laneDest}
              onChange={(e) => setLaneDest(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Equipment</span>
            <select
              value={laneEquip}
              onChange={(e) => setLaneEquip(e.target.value as RfqLane['equipmentType'])}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="20DC">20DC</option>
              <option value="40DC">40DC</option>
              <option value="40HC">40HC</option>
              <option value="40RF">40RF</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Annual FEU</span>
            <input
              type="number"
              min="1"
              value={laneFeu}
              onChange={(e) => setLaneFeu(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Target USD</span>
            <input
              type="number"
              min="100"
              value={laneTargetRate}
              onChange={(e) => setLaneTargetRate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Create Lane
          </button>
        </form>
      )}

      {/* Scoring Weights */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
            Tender Scoring Weights
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Total Weight: {weights.cost + weights.transit + weights.reliability + weights.emissions}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {([
            ['cost', 'All-in Rate'],
            ['transit', 'Transit Speed'],
            ['reliability', 'Schedule Reliability'],
            ['emissions', 'CO₂ Intensity'],
          ] as Array<[keyof RfqScoringWeights, string]>).map(([key, label]) => (
            <label key={key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{weights[key]}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={weights[key]}
                onChange={(e) =>
                  setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                }
                className="w-full accent-indigo-600"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Lane Switcher Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 overflow-x-auto pb-1">
          {lanes.map((lane) => {
            const active = lane.id === activeLane?.id;
            return (
              <button
                key={lane.id}
                type="button"
                onClick={() => setSelectedLaneId(lane.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {lane.laneCode} · {lane.equipmentType} ({lane.annualVolumeFeu} FEU)
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAutoAllocateWinner}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
          >
            Auto-Split 70/30
          </button>
          <button
            type="button"
            onClick={() => setShowAddBid((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Bid
          </button>
        </div>
      </div>

      {/* Add Bid Inline Form */}
      {showAddBid && activeLane && (
        <form
          onSubmit={handleAddBid}
          className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 items-end"
        >
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Carrier</span>
            <input
              type="text"
              required
              placeholder="ONE"
              value={newCarrier}
              onChange={(e) => setNewCarrier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Loop</span>
            <input
              type="text"
              placeholder="FE4"
              value={newLoop}
              onChange={(e) => setNewLoop(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Rate USD</span>
            <input
              type="number"
              min="100"
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Transit (d)</span>
            <input
              type="number"
              min="1"
              value={newTransit}
              onChange={(e) => setNewTransit(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">OTD %</span>
            <input
              type="number"
              min="1"
              max="100"
              value={newOnTime}
              onChange={(e) => setNewOnTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">CO₂ kg</span>
            <input
              type="number"
              min="100"
              value={newCo2}
              onChange={(e) => setNewCo2(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Save Bid
          </button>
        </form>
      )}

      {/* Ranked Bid Matrix Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[760px]">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3.5 py-2.5">Rank</th>
                <th className="px-3.5 py-2.5">Carrier &amp; Loop</th>
                <th className="px-3.5 py-2.5 text-right">All-In Rate</th>
                <th className="px-3.5 py-2.5 text-right">vs Target</th>
                <th className="px-3.5 py-2.5 text-right">Transit</th>
                <th className="px-3.5 py-2.5 text-right">On-Time</th>
                <th className="px-3.5 py-2.5 text-right">CO₂ kg/FEU</th>
                <th className="px-3.5 py-2.5 text-right">Score</th>
                <th className="px-3.5 py-2.5 w-28">Allocation %</th>
                <th className="px-3.5 py-2.5 text-right">Awarded Spend</th>
                <th className="px-2 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary?.scoredBids.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No carrier bids on this lane yet. Click &ldquo;Add Bid&rdquo; to enter your first quote.
                  </td>
                </tr>
              )}
              {summary?.scoredBids.map((bid) => (
                <tr
                  key={bid.id}
                  className={
                    bid.rank === 1
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="px-3.5 py-2.5 font-bold">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] ${
                        bid.rank === 1
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {bid.rank}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{bid.carrier}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {bid.serviceLoop} · {bid.freeTimeDays}d free
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatLocalizedCurrency(bid.allInRateUsd)}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 text-right font-mono font-medium ${
                      bid.varianceVsTargetPct <= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {bid.varianceVsTargetPct > 0 ? '+' : ''}
                    {bid.varianceVsTargetPct}%
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-slate-700 dark:text-slate-300">{bid.transitDays}d</td>
                  <td className="px-3.5 py-2.5 text-right text-slate-700 dark:text-slate-300">{bid.onTimePct}%</td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-slate-700 dark:text-slate-300">
                    {formatLocalizedNumber(bid.co2KgPerFeu, { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold text-indigo-600 dark:text-indigo-400">
                    {bid.weightedScore}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={bid.allocationPct}
                      onChange={(e) => handleAllocationChange(bid.id, Number(e.target.value))}
                      className="w-20 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1 text-right font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-slate-900 dark:text-slate-100">
                    <div>{formatLocalizedCurrency(bid.allocatedSpendUsd)}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{bid.allocatedFeu} FEU</div>
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteBid(bid.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      aria-label={`Remove ${bid.carrier} bid`}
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
  );
}
