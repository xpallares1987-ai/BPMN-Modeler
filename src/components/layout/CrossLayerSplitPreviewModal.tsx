import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Columns2,
  Cpu,
  FormInput,
  GitBranch,
  RefreshCw,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import {
  bpmnXml as defaultBpmnXml,
  dmnXml as defaultDmnXml,
  formJson as defaultFormJson,
} from '../../data/schemas';
import {
  validateCrossLayerContract,
  type CrossLayerValidationReport,
} from '../../lib/crossLayerValidator';
import { parseDmnDecisionTables } from '../../lib/dmn/dmnEvaluator';

interface CrossLayerSplitPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tab: string) => void;
}

interface ParsedFormPreview {
  key: string;
  label: string;
  type: string;
}

interface ParsedBpmnTask {
  id: string;
  name: string;
  kind: string;
}

function parseFormPreviewFields(jsonText: string): ParsedFormPreview[] {
  const fields: ParsedFormPreview[] = [];
  try {
    const schema = JSON.parse(jsonText);
    const walk = (comps: unknown) => {
      if (!Array.isArray(comps)) return;
      for (const c of comps) {
        if (!c || typeof c !== 'object') continue;
        const obj = c as Record<string, unknown>;
        if (typeof obj.key === 'string' && obj.key.trim()) {
          fields.push({
            key: obj.key,
            label: typeof obj.label === 'string' && obj.label.trim() ? obj.label : obj.key,
            type: typeof obj.type === 'string' ? obj.type : 'textfield',
          });
        }
        if (Array.isArray(obj.components)) walk(obj.components);
      }
    };
    walk(schema?.components);
  } catch {
    // ignore malformed form JSON
  }
  return fields;
}

function parseBpmnTasks(xmlText: string): ParsedBpmnTask[] {
  const tasks: ParsedBpmnTask[] = [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      const local = el.localName || '';
      if (
        local === 'task' ||
        local === 'userTask' ||
        local === 'serviceTask' ||
        local === 'businessRuleTask' ||
        local === 'sendTask' ||
        local === 'exclusiveGateway'
      ) {
        tasks.push({
          id: el.getAttribute('id') || `node-${i}`,
          name: el.getAttribute('name') || local,
          kind: local,
        });
      }
    }
  } catch {
    // ignore malformed XML
  }
  return tasks;
}

export const CrossLayerSplitPreviewModal: React.FC<CrossLayerSplitPreviewModalProps> = ({
  isOpen,
  onClose,
  onNavigateTab,
}) => {
  const bpmnVersions = useWorkspaceStore((s) => s.bpmnVersions);
  const dmnVersions = useWorkspaceStore((s) => s.dmnVersions);
  const formVersions = useWorkspaceStore((s) => s.formVersions);

  const [isLoading, setIsLoading] = useState(false);
  const [formFields, setFormFields] = useState<ParsedFormPreview[]>([]);
  const [dmnTablesSummary, setDmnTablesSummary] = useState<
    Array<{ id: string; name: string; hitPolicy: string; inputs: string[]; ruleCount: number }>
  >([]);
  const [bpmnTasks, setBpmnTasks] = useState<ParsedBpmnTask[]>([]);
  const [report, setReport] = useState<CrossLayerValidationReport | null>(null);
  const [selectedVar, setSelectedVar] = useState<string | null>(null);

  const refreshSplitPreview = useCallback(async () => {
    setIsLoading(true);
    try {
      const [formRes, dmnRes, bpmnRes] = await Promise.all([
        resolveActiveModelContent('form', formVersions, JSON.stringify(defaultFormJson)),
        resolveActiveModelContent('dmn', dmnVersions, defaultDmnXml),
        resolveActiveModelContent('bpmn', bpmnVersions, defaultBpmnXml),
      ]);

      setFormFields(parseFormPreviewFields(formRes.content));
      const tables = parseDmnDecisionTables(dmnRes.content);
      setDmnTablesSummary(
        tables.map((t) => ({
          id: t.id,
          name: t.decisionName,
          hitPolicy: t.hitPolicy,
          inputs: t.inputs.map((i) => i.expression || i.label),
          ruleCount: t.rules.length,
        }))
      );
      setBpmnTasks(parseBpmnTasks(bpmnRes.content));
      setReport(validateCrossLayerContract(formRes.content, dmnRes.content, bpmnRes.content));
    } finally {
      setIsLoading(false);
    }
  }, [bpmnVersions, dmnVersions, formVersions]);

  useEffect(() => {
    if (isOpen) {
      void refreshSplitPreview();
    }
  }, [isOpen, refreshSplitPreview]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isHighlighted = (text: string) =>
    selectedVar ? text.toLowerCase().includes(selectedVar.toLowerCase()) : false;

  const errorCount = report?.issues.filter((i) => i.severity === 'error').length ?? 0;
  const warningCount = report?.issues.filter((i) => i.severity === 'warning').length ?? 0;

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[86vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <Columns2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Split-Screen Live Preview: Form ↔ DMN ↔ BPMN
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any variable or field to highlight cross-layer bindings across all three editors.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {report && (
              <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                Contract Score: <span className={report.score >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>{report.score}%</span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                <span className={errorCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}>
                  {errorCount} error{errorCount === 1 ? '' : 's'}
                </span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                <span className={warningCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}>
                  {warningCount} warning{warningCount === 1 ? '' : 's'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshSplitPreview()}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync Live</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close split preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Column Live Layer Grid */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {/* Column 1: Form Fields */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <FormInput className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                Form Inputs ({formFields.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('form');
                  onClose();
                }}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                Open <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-slate-50/50 dark:bg-slate-950/30">
              {formFields.map((f) => {
                const active = isHighlighted(f.key) || isHighlighted(f.label);
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSelectedVar((curr) => (curr === f.key ? null : f.key))}
                    className={`w-full text-left p-2.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-500'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{f.label}</div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {f.key} · {f.type}
                    </div>
                  </button>
                );
              })}
              {formFields.length === 0 && (
                <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                  No Form fields detected.
                </div>
              )}
            </div>
          </div>

          {/* Column 2: DMN Decision Tables */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                DMN Decisions ({dmnTablesSummary.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('dmn');
                  onClose();
                }}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                Open <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/30">
              {dmnTablesSummary.map((tbl) => (
                <div
                  key={tbl.id}
                  className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {tbl.name}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {tbl.ruleCount} rules · {tbl.hitPolicy}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {tbl.inputs.map((inp) => {
                      const active = isHighlighted(inp);
                      return (
                        <button
                          key={`${tbl.id}-${inp}`}
                          type="button"
                          onClick={() => setSelectedVar((curr) => (curr === inp ? null : inp))}
                          className={`w-full text-left px-2 py-1 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200'
                              : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {inp}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Column 3: BPMN Tasks & Gateways */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                BPMN Flow Nodes ({bpmnTasks.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab('bpmn');
                  onClose();
                }}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                Open <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-slate-50/50 dark:bg-slate-950/30">
              {bpmnTasks.map((t) => {
                const active = isHighlighted(t.name) || isHighlighted(t.id);
                const isRule = t.kind === 'businessRuleTask';
                const isGw = t.kind === 'exclusiveGateway';
                return (
                  <div
                    key={t.id}
                    className={`p-2.5 rounded-md border text-xs ${
                      active
                        ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-400 dark:border-sky-500'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                      <span className="truncate">{t.name}</span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {isRule ? 'DMN Rule' : isGw ? 'Gateway' : 'Task'}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {t.id}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Contract Findings Strip */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
            {report?.issues.slice(0, 2).map((issue) => (
              <button
                key={issue.id}
                type="button"
                onClick={() => {
                  onNavigateTab(issue.targetTab);
                  onClose();
                }}
                className="flex items-center gap-1.5 text-left hover:underline cursor-pointer truncate max-w-md"
              >
                {issue.severity === 'error' || issue.severity === 'warning' ? (
                  <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${issue.severity === 'error' ? 'text-rose-500' : 'text-amber-500'}`} />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                )}
                <span className="text-slate-700 dark:text-slate-300 truncate">{issue.title}</span>
              </button>
            ))}
          </div>
          {selectedVar && (
            <button
              type="button"
              onClick={() => setSelectedVar(null)}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Clear filter: {selectedVar}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
