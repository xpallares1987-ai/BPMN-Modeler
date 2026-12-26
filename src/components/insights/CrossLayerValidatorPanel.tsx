import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Link2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml, formJson as defaultFormJson } from '../../data/schemas';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import {
  validateCrossLayerContract,
  type ContractIssueSeverity,
  type CrossLayerValidationReport,
} from '../../lib/crossLayerValidator';

export function CrossLayerValidatorPanel() {
  const bpmnVersions = useWorkspaceStore((s) => s.bpmnVersions);
  const dmnVersions = useWorkspaceStore((s) => s.dmnVersions);
  const formVersions = useWorkspaceStore((s) => s.formVersions);

  const [isAuditing, setIsAuditing] = useState(false);
  const [sources, setSources] = useState<{ form: string; dmn: string; bpmn: string }>({
    form: 'default',
    dmn: 'default',
    bpmn: 'default',
  });
  const [report, setReport] = useState<CrossLayerValidationReport>(() =>
    validateCrossLayerContract(JSON.stringify(defaultFormJson), defaultDmnXml, defaultBpmnXml)
  );
  const [severityFilter, setSeverityFilter] = useState<'all' | ContractIssueSeverity>('all');

  const runAudit = useCallback(async () => {
    setIsAuditing(true);
    try {
      const [formRes, dmnRes, bpmnRes] = await Promise.all([
        resolveActiveModelContent('form', formVersions, JSON.stringify(defaultFormJson)),
        resolveActiveModelContent('dmn', dmnVersions, defaultDmnXml),
        resolveActiveModelContent('bpmn', bpmnVersions, defaultBpmnXml),
      ]);
      setSources({ form: formRes.source, dmn: dmnRes.source, bpmn: bpmnRes.source });
      setReport(validateCrossLayerContract(formRes.content, dmnRes.content, bpmnRes.content));
    } finally {
      setIsAuditing(false);
    }
  }, [bpmnVersions, dmnVersions, formVersions]);

  useEffect(() => {
    void runAudit();
  }, [runAudit]);

  useEffect(() => {
    const onDraftSaved = () => {
      void runAudit();
    };
    window.addEventListener('local-model-draft-saved', onDraftSaved);
    return () => window.removeEventListener('local-model-draft-saved', onDraftSaved);
  }, [runAudit]);

  const filteredIssues = useMemo(() => {
    if (severityFilter === 'all') return report.issues;
    return report.issues.filter((i) => i.severity === severityFilter);
  }, [report.issues, severityFilter]);

  const counts = useMemo(
    () => ({
      error: report.issues.filter((i) => i.severity === 'error').length,
      warning: report.issues.filter((i) => i.severity === 'warning').length,
      info: report.issues.filter((i) => i.severity === 'info').length,
      pass: report.issues.filter((i) => i.severity === 'pass').length,
    }),
    [report.issues]
  );

  const scoreTone =
    report.score >= 85
      ? { ring: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/30', border: 'border-emerald-200 dark:border-emerald-800', label: 'Deployment Ready' }
      : report.score >= 60
        ? { ring: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-950/30', border: 'border-amber-200 dark:border-amber-800', label: 'Minor Alignment Needed' }
        : { ring: 'text-rose-600', bg: 'bg-rose-50 dark:bg-rose-950/30', border: 'border-rose-200 dark:border-rose-800', label: 'Contract Gaps Detected' };

  const navigateToTab = (tab: 'form' | 'dmn' | 'bpmn') => {
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab } }));
  };

  return (
    <div className="max-w-5xl w-full space-y-5">
      {/* Top Health Banner */}
      <div className={`p-5 rounded-xl border ${scoreTone.bg} ${scoreTone.border} flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-xs flex flex-col items-center justify-center shrink-0">
            <span className={`text-2xl font-black font-mono leading-none ${scoreTone.ring}`}>
              {report.score}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 mt-0.5">
              / 100
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className={`w-4 h-4 ${scoreTone.ring}`} />
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Cross-Layer Contract Health — {scoreTone.label}
              </h3>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 max-w-2xl">
              Audits your live Camunda Form schema ({report.formFieldCount} fields, source: {sources.form}), DMN 1.3 tables ({report.dmnTableCount} tables, {report.dmnInputCount} inputs, source: {sources.dmn}), and BPMN 2.0 workflow ({report.bpmnTaskCount} tasks, {report.bpmnGatewayCount} gateways, source: {sources.bpmn}).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void runAudit()}
          disabled={isAuditing}
          className="px-3.5 py-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs font-bold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
          Re-Run Audit
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <div className="text-[11px] font-bold uppercase text-gray-500">Exact Form → DMN Matches</div>
          <div className="text-2xl font-black font-mono text-emerald-600 mt-1">{report.exactBindings}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <div className="text-[11px] font-bold uppercase text-gray-500">Alias-Mapped Inputs</div>
          <div className="text-2xl font-black font-mono text-amber-600 mt-1">{report.semanticBindings}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <div className="text-[11px] font-bold uppercase text-gray-500">Unbound DMN Inputs</div>
          <div className="text-2xl font-black font-mono text-rose-600 mt-1">{report.unboundInputs}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <div className="text-[11px] font-bold uppercase text-gray-500">Audit Findings</div>
          <div className="text-sm font-bold mt-2 flex items-center gap-2">
            <span className="text-rose-600">{counts.error} Err</span>
            <span className="text-gray-300">·</span>
            <span className="text-amber-600">{counts.warning} Warn</span>
            <span className="text-gray-300">·</span>
            <span className="text-emerald-600">{counts.pass} Pass</span>
          </div>
        </div>
      </div>

      {/* Variable Binding Matrix */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-slate-50/70 dark:bg-gray-950/60">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
              Form ↔ DMN ↔ BPMN Variable Contract Matrix
            </h4>
          </div>
          <span className="text-[11px] text-gray-500 font-mono">
            {report.bindings.length} DMN input{report.bindings.length === 1 ? '' : 's'} checked
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-gray-50 dark:bg-gray-800/70 text-[10px] uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-4 py-2.5 font-bold">DMN Decision Table</th>
                <th className="px-4 py-2.5 font-bold">DMN Input Variable</th>
                <th className="px-4 py-2.5 font-bold">Camunda Form Field Key</th>
                <th className="px-4 py-2.5 font-bold">Binding Status</th>
                <th className="px-4 py-2.5 font-bold">BPMN Flow Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {report.bindings.map((b, idx) => (
                <tr key={`${b.dmnTable}-${b.variable}-${idx}`} className="hover:bg-slate-50/60 dark:hover:bg-gray-800/40">
                  <td className="px-4 py-2.5 font-semibold text-gray-800 dark:text-gray-200">{b.dmnTable}</td>
                  <td className="px-4 py-2.5 font-mono font-bold text-indigo-700 dark:text-indigo-400">{b.variable}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {b.formFieldKey ? (
                      <span className="text-gray-900 dark:text-white">
                        {b.formFieldKey}{' '}
                        <span className="text-gray-400 font-sans">({b.formFieldLabel})</span>
                      </span>
                    ) : (
                      <span className="text-rose-600 italic font-sans">No matching Form key</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {b.matchType === 'exact' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                        <CheckCircle2 className="w-3 h-3" /> Exact Match
                      </span>
                    ) : b.matchType === 'semantic' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[11px]">
                        <AlertTriangle className="w-3 h-3" /> Alias Mapped
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                        <AlertCircle className="w-3 h-3" /> Unbound
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-gray-600 dark:text-gray-300">
                    {b.referencedInBpmn ? 'Referenced' : 'DMN-only'}
                  </td>
                </tr>
              ))}
              {report.bindings.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-gray-400">
                    No DMN inputs found to audit.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Findings List with Filter Bar */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-gray-950/60">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">
            Contract Findings & Remediation Actions
          </h4>
          <div className="flex items-center gap-1">
            {(['all', 'error', 'warning', 'info', 'pass'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold capitalize transition-colors cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100'
                }`}
              >
                {sev === 'all' ? `All (${report.issues.length})` : `${sev} (${counts[sev]})`}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-gray-200 dark:divide-gray-800">
          {filteredIssues.map((issue) => {
            const Icon =
              issue.severity === 'error'
                ? AlertCircle
                : issue.severity === 'warning'
                  ? AlertTriangle
                  : issue.severity === 'pass'
                    ? CheckCircle2
                    : Info;
            const iconColor =
              issue.severity === 'error'
                ? 'text-rose-600'
                : issue.severity === 'warning'
                  ? 'text-amber-600'
                  : issue.severity === 'pass'
                    ? 'text-emerald-600'
                    : 'text-sky-600';

            return (
              <div key={issue.id} className="p-4 flex flex-wrap items-start justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-gray-800/30">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-gray-900 dark:text-white">{issue.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-mono font-semibold text-gray-600 dark:text-gray-300">
                        {issue.scope}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">{issue.detail}</p>
                    {issue.severity !== 'pass' && (
                      <p className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium flex items-center gap-1">
                        <ArrowRight className="w-3 h-3 shrink-0" />
                        <span>{issue.suggestion}</span>
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigateToTab(issue.targetTab)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-indigo-400 text-[11px] font-bold text-gray-700 dark:text-gray-200 flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                >
                  <span>Open {issue.targetTab.toUpperCase()}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            );
          })}
          {filteredIssues.length === 0 && (
            <div className="p-8 text-center text-xs text-gray-400">
              No findings match the selected severity filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
