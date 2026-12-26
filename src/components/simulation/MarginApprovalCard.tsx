import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertTriangle, ShieldAlert, Check, Settings2 } from 'lucide-react';

export type ApprovalStatus = 'auto_approved' | 'manager_review' | 'vp_required' | 'approved_override' | 'revision_requested';

interface ApprovalAuditEntry {
  quoteKey: string;
  marginPct: number;
  status: 'approved_override' | 'revision_requested';
  approver: string;
  note: string;
  timestamp: number;
}

const STORAGE_KEY = 'seaflow-margin-approval-state-v1';

interface PersistedState {
  autoApproveThresholdPct: number;
  managerThresholdPct: number;
  records: Record<string, ApprovalAuditEntry>;
}

function loadState(): PersistedState {
  const fallback: PersistedState = {
    autoApproveThresholdPct: 12,
    managerThresholdPct: 6,
    records: {},
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedState>;
    return {
      autoApproveThresholdPct: typeof p.autoApproveThresholdPct === 'number' ? p.autoApproveThresholdPct : 12,
      managerThresholdPct: typeof p.managerThresholdPct === 'number' ? p.managerThresholdPct : 6,
      records: p.records && typeof p.records === 'object' ? p.records : {},
    };
  } catch {
    return fallback;
  }
}

export const MarginApprovalCard: React.FC<{
  quoteKey: string;
  marginPct: number;
  grossProfitUsd: number;
}> = ({ quoteKey, marginPct, grossProfitUsd }) => {
  const [state, setState] = useState<PersistedState>(loadState);
  const [showConfig, setShowConfig] = useState(false);
  const [showActionForm, setShowActionForm] = useState(false);
  const [approver, setApprover] = useState('Commercial Manager');
  const [note, setNote] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
  }, [state]);

  const override = state.records[quoteKey];

  let computedStatus: ApprovalStatus = 'auto_approved';
  if (marginPct < state.managerThresholdPct) computedStatus = 'vp_required';
  else if (marginPct < state.autoApproveThresholdPct) computedStatus = 'manager_review';

  const effectiveStatus: ApprovalStatus = override?.status || computedStatus;

  const submitDecision = (decision: 'approved_override' | 'revision_requested') => {
    const entry: ApprovalAuditEntry = {
      quoteKey,
      marginPct,
      status: decision,
      approver: approver.trim() || 'Commercial Manager',
      note: note.trim(),
      timestamp: Date.now(),
    };
    setState((prev) => ({
      ...prev,
      records: { ...prev.records, [quoteKey]: entry },
    }));
    setNote('');
    setShowActionForm(false);
  };

  const visual = {
    auto_approved: {
      bg: 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800',
      text: 'text-emerald-900 dark:text-emerald-200',
      title: 'Auto-Approved Margin',
      icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
    },
    approved_override: {
      bg: 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800',
      text: 'text-emerald-900 dark:text-emerald-200',
      title: `Manually Approved by ${override?.approver || 'Approver'}`,
      icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
    },
    manager_review: {
      bg: 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800',
      text: 'text-amber-900 dark:text-amber-200',
      title: 'Manager Review Required',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />,
    },
    vp_required: {
      bg: 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800',
      text: 'text-rose-900 dark:text-rose-200',
      title: 'VP Sign-Off Required (Below Margin Floor)',
      icon: <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />,
    },
    revision_requested: {
      bg: 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800',
      text: 'text-rose-900 dark:text-rose-200',
      title: `Revision Requested by ${override?.approver || 'Approver'}`,
      icon: <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />,
    },
  }[effectiveStatus];

  return (
    <div className={`rounded-xl border p-3.5 transition-colors ${visual.bg}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          {visual.icon}
          <div className="min-w-0">
            <div className={`text-xs font-bold ${visual.text}`}>
              {visual.title} · <span className="tabular-nums">{marginPct.toFixed(1)}%</span> ({`$${Math.round(grossProfitUsd).toLocaleString()}`} gross)
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
              Thresholds: Auto-Approve ≥ {state.autoApproveThresholdPct}% · Manager ≥ {state.managerThresholdPct}% · Below = VP Sign-Off
              {override?.note ? ` · Note: "${override.note}"` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/80 dark:bg-slate-900/70 border border-slate-300/70 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <Settings2 className="w-3 h-3" /> Thresholds
          </button>
          <button
            type="button"
            onClick={() => setShowActionForm((v) => !v)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white cursor-pointer"
          >
            {override ? 'Update Sign-Off' : 'Review / Approve'}
          </button>
        </div>
      </div>

      {showConfig && (
        <div className="mt-3 pt-3 border-t border-slate-300/40 dark:border-slate-700/60 flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
            Auto-Approve ≥
            <input
              type="number"
              min={1}
              max={60}
              value={state.autoApproveThresholdPct}
              onChange={(e) =>
                setState((p) => ({
                  ...p,
                  autoApproveThresholdPct: Math.max(p.managerThresholdPct + 1, Number(e.target.value) || 12),
                }))
              }
              className="w-16 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            />
            %
          </label>
          <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
            Manager Review ≥
            <input
              type="number"
              min={0}
              max={50}
              value={state.managerThresholdPct}
              onChange={(e) =>
                setState((p) => ({
                  ...p,
                  managerThresholdPct: Math.max(0, Math.min(p.autoApproveThresholdPct - 1, Number(e.target.value) || 0)),
                }))
              }
              className="w-16 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            />
            %
          </label>
        </div>
      )}

      {showActionForm && (
        <div className="mt-3 pt-3 border-t border-slate-300/40 dark:border-slate-700/60 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={approver}
            onChange={(e) => setApprover(e.target.value)}
            placeholder="Approver role / name"
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-44"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Approval rationale or revision note..."
            className="flex-1 min-w-[180px] text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => submitDecision('approved_override')}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" /> Approve
          </button>
          <button
            type="button"
            onClick={() => submitDecision('revision_requested')}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            Request Revision
          </button>
        </div>
      )}
    </div>
  );
};
