import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  ShieldAlert,
  Ship,
  Zap,
} from 'lucide-react';
import {
  DISRUPTION_PLAYBOOKS,
  type DisruptionPlaybook,
} from '../../lib/disruptionPlaybooks';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';

interface DisruptionPlaybooksPanelProps {
  onAppliedToQuote?: (playbook: DisruptionPlaybook) => void;
}

export const DisruptionPlaybooksPanel: React.FC<DisruptionPlaybooksPanelProps> = ({
  onAppliedToQuote,
}) => {
  const [selectedId, setSelectedId] = useState<string>(DISRUPTION_PLAYBOOKS[0].id);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [copiedNoticeId, setCopiedNoticeId] = useState<string | null>(null);

  const syncRoutePlan = useFreightOpsSyncStore((s) => s.syncRoutePlan);
  const activeRoutePlan = useFreightOpsSyncStore((s) => s.routePlan);

  const selected =
    DISRUPTION_PLAYBOOKS.find((p) => p.id === selectedId) ?? DISRUPTION_PLAYBOOKS[0];

  const handleApplyPlaybook = (playbook: DisruptionPlaybook) => {
    const lane = playbook.affectedLanes[0] || 'CNSHA → NLRTM';
    const [pol, pod] = lane.split('→').map((s) => s.trim());
    syncRoutePlan({
      polCode: pol || 'CNSHA',
      podCode: pod || 'NLRTM',
      tradeLane: lane,
      corridorName: playbook.corridorName,
      transitDays: playbook.estimatedTransitBaselineDays + playbook.transitBufferDays,
      delayBufferDays: playbook.transitBufferDays,
      disruptionSurchargeUsd: playbook.surchargeDeltaUsd,
      chokepoints: playbook.chokepoints,
      rerouteMode: playbook.rerouteMode,
    });
    setAppliedId(playbook.id);
    onAppliedToQuote?.(playbook);
  };

  const handleClearDisruption = () => {
    syncRoutePlan({
      polCode: activeRoutePlan?.polCode || 'CNSHA',
      podCode: activeRoutePlan?.podCode || 'NLRTM',
      tradeLane: activeRoutePlan?.tradeLane || 'CNSHA → NLRTM',
      corridorName: 'Direct Baseline Loop',
      transitDays: 28,
      delayBufferDays: 0,
      disruptionSurchargeUsd: 0,
      chokepoints: [],
      rerouteMode: 'Baseline',
    });
    setAppliedId(null);
  };

  const handleCopyNotice = async (playbook: DisruptionPlaybook) => {
    try {
      await navigator.clipboard.writeText(playbook.customerNoticeTemplate);
      setCopiedNoticeId(playbook.id);
      window.setTimeout(() => setCopiedNoticeId(null), 2500);
    } catch {
      // clipboard unavailable
    }
  };

  const toggleChecklistItem = (key: string) => {
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Automated Maritime Disruption Playbooks</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
            One-click contingency rules for Suez/Red Sea, Panama Canal, port strikes, and blank sailings. Syncs buffer days and surcharge deltas straight into Quote Builder.
          </p>
        </div>

        {activeRoutePlan && activeRoutePlan.disruptionSurchargeUsd > 0 && (
          <div className="flex items-center gap-3 text-xs">
            <span className="text-amber-800 dark:text-amber-300 font-semibold tabular-nums">
              Active Buffer: +{activeRoutePlan.delayBufferDays}d · +${activeRoutePlan.disruptionSurchargeUsd}/unit ({activeRoutePlan.rerouteMode})
            </span>
            <button
              type="button"
              onClick={handleClearDisruption}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700 font-medium cursor-pointer"
            >
              Reset Baseline
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Playbook Selector Rail */}
        <div className="lg:col-span-5 space-y-2">
          {DISRUPTION_PLAYBOOKS.map((pb) => {
            const active = pb.id === selected.id;
            const applied = appliedId === pb.id;
            const sevColor =
              pb.severity === 'Critical'
                ? 'text-rose-700 dark:text-rose-400'
                : pb.severity === 'High'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-sky-700 dark:text-sky-400';

            return (
              <button
                key={pb.id}
                type="button"
                onClick={() => setSelectedId(pb.id)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-50 dark:bg-gray-800/80 border-indigo-400 dark:border-indigo-500'
                    : 'bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-800 hover:bg-slate-50 dark:hover:bg-gray-800/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${sevColor}`}>
                    {pb.severity} Disruption
                  </span>
                  {applied && (
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Synced
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                  {pb.title}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-gray-400 tabular-nums">
                  <span>Buffer: +{pb.transitBufferDays}d</span>
                  <span>Surcharge: +${pb.surchargeDeltaUsd}/unit</span>
                  <span>CO₂e: +{pb.co2ImpactPct}%</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Playbook Execution Detail */}
        <div className="lg:col-span-7 bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-gray-800">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                {selected.rerouteMode} · {selected.affectedLanes.join(' / ')}
              </div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {selected.title}
              </h4>
            </div>

            <button
              type="button"
              onClick={() => handleApplyPlaybook(selected)}
              className="px-3.5 py-2 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Apply to Active Route &amp; Quote</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-gray-300 leading-relaxed">
            {selected.summary}
          </p>

          {/* Compact Metric Strip */}
          <div className="grid grid-cols-3 border border-slate-200 dark:border-gray-800 rounded-md divide-x divide-slate-200 dark:divide-gray-800">
            <div className="p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-gray-400 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Transit Buffer
              </div>
              <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                +{selected.transitBufferDays} days
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-gray-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Surcharge Delta
              </div>
              <div className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                +${selected.surchargeDeltaUsd} / unit
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-gray-400 flex items-center gap-1">
                <Ship className="w-3 h-3" /> Recommended Lines
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-gray-200 mt-1">
                {selected.recommendedCarriers.join(', ')}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-50 dark:bg-gray-950/60 border border-slate-200 dark:border-gray-800 text-xs text-slate-700 dark:text-gray-300">
            <span className="font-semibold text-slate-900 dark:text-white">Incoterm Risk Advisory: </span>
            {selected.incotermRiskAdvice}
          </div>

          {/* Interactive Action Checklist */}
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400 mb-2">
              Operations Execution Checklist
            </h5>
            <div className="space-y-1.5">
              {selected.actionChecklist.map((step, idx) => {
                const key = `${selected.id}-${idx}`;
                const done = Boolean(checkedSteps[key]);
                return (
                  <label
                    key={key}
                    className="flex items-start gap-2.5 p-2 rounded border border-slate-200 dark:border-gray-800 hover:bg-slate-50 dark:hover:bg-gray-800/40 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleChecklistItem(key)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <span
                      className={
                        done
                          ? 'line-through text-slate-400 dark:text-gray-500'
                          : 'text-slate-700 dark:text-gray-200'
                      }
                    >
                      {step}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Customer Notice Template */}
          <div className="p-3 rounded-md border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-950/40">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                Customer Advisory Template
              </span>
              <button
                type="button"
                onClick={() => void handleCopyNotice(selected)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedNoticeId === selected.id ? 'Copied' : 'Copy Text'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-gray-300 italic">
              "{selected.customerNoticeTemplate}"
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
