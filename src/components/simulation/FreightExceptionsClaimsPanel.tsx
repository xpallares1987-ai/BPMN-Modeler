import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

export type ExceptionCategory =
  | 'Damage'
  | 'Shortage'
  | 'Delay'
  | 'Temperature'
  | 'Customs Hold'
  | 'Documentation';

export type ClaimStatus = 'Open' | 'Under Review' | 'Approved' | 'Settled';

export interface FreightExceptionClaim {
  id: string;
  claimRef: string;
  shipmentRef: string;
  carrier: string;
  category: ExceptionCategory;
  status: ClaimStatus;
  reportedDate: string;
  claimedUsd: number;
  recoveredUsd: number;
  notes: string;
}

const STORAGE_KEY = 'seaflow-exceptions-claims-v1';

const STATUS_FLOW: ClaimStatus[] = ['Open', 'Under Review', 'Approved', 'Settled'];

const CATEGORIES: ExceptionCategory[] = [
  'Damage',
  'Shortage',
  'Delay',
  'Temperature',
  'Customs Hold',
  'Documentation',
];

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(6);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now()}`;
}

const DEFAULT_CLAIMS: FreightExceptionClaim[] = [
  {
    id: 'clm-101',
    claimRef: 'CLM-2026-041',
    shipmentRef: 'SHP-88412',
    carrier: 'Maersk',
    category: 'Damage',
    status: 'Under Review',
    reportedDate: '2026-12-12',
    claimedUsd: 8400,
    recoveredUsd: 0,
    notes: '2 outer corner cartons crushed during discharge at Rotterdam terminal; tally sheet attached.',
  },
  {
    id: 'clm-102',
    claimRef: 'CLM-2026-042',
    shipmentRef: 'SHP-88429',
    carrier: 'Hapag-Lloyd',
    category: 'Delay',
    status: 'Approved',
    reportedDate: '2026-12-15',
    claimedUsd: 3250,
    recoveredUsd: 2600,
    notes: 'Missed feeder connection at Algeciras; SLA delay rebate approved under Q4 contract.',
  },
  {
    id: 'clm-103',
    claimRef: 'CLM-2026-043',
    shipmentRef: 'SHP-88450',
    carrier: 'MSC',
    category: 'Customs Hold',
    status: 'Open',
    reportedDate: '2026-12-20',
    claimedUsd: 1180,
    recoveredUsd: 0,
    notes: 'Pending amended Certificate of Origin for HS 8708.99 inspection clearance.',
  },
];

function loadClaims(): FreightExceptionClaim[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CLAIMS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CLAIMS;
  } catch {
    return DEFAULT_CLAIMS;
  }
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

const STATUS_BADGE_CLASSES: Record<ClaimStatus, string> = {
  Open: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/70',
  'Under Review': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/70',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/70',
  Settled: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70',
};

export const FreightExceptionsClaimsPanel: React.FC = () => {
  const [claims, setClaims] = useState<FreightExceptionClaim[]>(loadClaims);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClaimStatus>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [draft, setDraft] = useState({
    shipmentRef: 'SHP-88490',
    carrier: 'CMA CGM',
    category: 'Shortage' as ExceptionCategory,
    claimedUsd: 1500,
    notes: '',
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(claims));
    } catch {
      // ignore storage quota errors
    }
  }, [claims]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.claimRef.toLowerCase().includes(q) ||
        c.shipmentRef.toLowerCase().includes(q) ||
        c.carrier.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [claims, search, statusFilter]);

  const stats = useMemo(() => {
    const openCount = claims.filter((c) => c.status === 'Open' || c.status === 'Under Review').length;
    const totalClaimed = claims.reduce((sum, c) => sum + c.claimedUsd, 0);
    const totalRecovered = claims.reduce((sum, c) => sum + c.recoveredUsd, 0);
    const recoveryRate = totalClaimed > 0 ? Math.round((totalRecovered / totalClaimed) * 100) : 0;
    return { openCount, totalClaimed, totalRecovered, recoveryRate };
  }, [claims]);

  const handleAddClaim = (e: React.FormEvent) => {
    e.preventDefault();
    const seq = String(claims.length + 44).padStart(3, '0');
    const newClaim: FreightExceptionClaim = {
      id: `clm-${makeId()}`,
      claimRef: `CLM-${new Date().getFullYear()}-${seq}`,
      shipmentRef: draft.shipmentRef.trim() || 'SHP-NEW',
      carrier: draft.carrier.trim() || 'Maersk',
      category: draft.category,
      status: 'Open',
      reportedDate: new Date().toISOString().slice(0, 10),
      claimedUsd: Math.max(0, Number(draft.claimedUsd) || 0),
      recoveredUsd: 0,
      notes: draft.notes.trim() || 'Exception logged via Operations workspace.',
    };
    setClaims((prev) => [newClaim, ...prev]);
    setDraft({ shipmentRef: '', carrier: 'Maersk', category: 'Damage', claimedUsd: 1200, notes: '' });
    setShowCreate(false);
  };

  const handleAdvanceStatus = (id: string) => {
    setClaims((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const nextIdx = Math.min(STATUS_FLOW.length - 1, STATUS_FLOW.indexOf(c.status) + 1);
        const nextStatus = STATUS_FLOW[nextIdx];
        const autoRecovered =
          nextStatus === 'Settled' && c.recoveredUsd === 0 ? Math.round(c.claimedUsd * 0.85) : c.recoveredUsd;
        return { ...c, status: nextStatus, recoveredUsd: autoRecovered };
      })
    );
  };

  const handleUpdateRecovered = (id: string, amount: number) => {
    setClaims((prev) =>
      prev.map((c) => (c.id === id ? { ...c, recoveredUsd: Math.max(0, amount) } : c))
    );
  };

  const handleDelete = (id: string) => {
    setClaims((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/60">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>Post-Booking Exceptions &amp; Cargo Claims</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track shortage, damage, delay, and customs holds through carrier recovery and settlement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showCreate ? 'Cancel' : 'Log Exception'}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Active Cases
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {stats.openCount}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-rose-500" /> Total Claimed
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {fmtUsd(stats.totalClaimed)}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Carrier Recovery
          </div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {fmtUsd(stats.totalRecovered)}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <ClipboardList className="w-3.5 h-3.5 text-sky-500" /> Recovery Ratio
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            {stats.recoveryRate}%
          </div>
        </div>
      </div>

      {/* Inline Create Form */}
      {showCreate && (
        <form
          onSubmit={handleAddClaim}
          className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          <input
            type="text"
            required
            placeholder="Shipment Ref (e.g. SHP-88490)"
            value={draft.shipmentRef}
            onChange={(e) => setDraft((d) => ({ ...d, shipmentRef: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            required
            placeholder="Carrier"
            value={draft.carrier}
            onChange={(e) => setDraft((d) => ({ ...d, carrier: e.target.value }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          <select
            value={draft.category}
            onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value as ExceptionCategory }))}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            placeholder="Claim USD"
            value={draft.claimedUsd}
            onChange={(e) => setDraft((d) => ({ ...d, claimedUsd: Number(e.target.value) }))}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Save Claim Record
          </button>
          <input
            type="text"
            placeholder="Incident summary & evidence notes..."
            value={draft.notes}
            onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
            className="sm:col-span-2 lg:col-span-5 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </form>
      )}

      {/* Search & Filter */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter claims, shipments, carriers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(['ALL', ...STATUS_FLOW] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-950/70 text-slate-500 dark:text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-2.5">Claim / Shipment</th>
              <th className="px-4 py-2.5">Carrier &amp; Type</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Claimed</th>
              <th className="px-4 py-2.5 text-right">Recovered</th>
              <th className="px-4 py-2.5">Notes</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((claim) => (
              <tr key={claim.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{claim.claimRef}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{claim.shipmentRef} · {claim.reportedDate}</div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{claim.carrier}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{claim.category}</div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${STATUS_BADGE_CLASSES[claim.status]}`}>
                    {claim.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {fmtUsd(claim.claimedUsd)}
                </td>
                <td className="px-4 py-3 text-right">
                  <input
                    type="number"
                    min={0}
                    max={claim.claimedUsd * 2}
                    value={claim.recoveredUsd}
                    onChange={(e) => handleUpdateRecovered(claim.id, Number(e.target.value) || 0)}
                    className="w-24 text-right px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-400"
                    aria-label={`Recovered USD for ${claim.claimRef}`}
                  />
                </td>
                <td className="px-4 py-3 max-w-[260px] text-slate-600 dark:text-slate-300">
                  <p className="truncate" title={claim.notes}>{claim.notes}</p>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {claim.status !== 'Settled' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(claim.id)}
                        className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        Advance
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(claim.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      aria-label={`Delete ${claim.claimRef}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  No exceptions match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
