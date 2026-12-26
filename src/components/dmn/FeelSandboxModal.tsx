import React, { useMemo, useState } from 'react';
import { CheckCircle2, Code2, Play, RotateCcw, Sparkles, X, XCircle } from 'lucide-react';
import { evaluateInputCondition, type DmnTypeRef } from '../../lib/dmn/dmnEvaluator';

interface FeelSandboxModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SNIPPETS: Array<{ label: string; typeRef: DmnTypeRef; expression: string; sampleValue: string }> = [
  { label: 'Range [10..40]', typeRef: 'number', expression: '[10..40]', sampleValue: '28' },
  { label: 'Transit <= 30', typeRef: 'number', expression: '<= 30', sampleValue: '27' },
  { label: 'Carrier list', typeRef: 'string', expression: '"Maersk", "Hapag-Lloyd", "MSC"', sampleValue: 'Maersk' },
  { label: 'Exclude DG', typeRef: 'string', expression: 'not("DG", "Reefer")', sampleValue: 'Standard' },
  { label: 'High value > 100k', typeRef: 'number', expression: '> 100000', sampleValue: '145000' },
  { label: 'Hazmat flag', typeRef: 'boolean', expression: 'true', sampleValue: 'true' },
];

export default function FeelSandboxModal({ isOpen, onClose }: FeelSandboxModalProps) {
  const [typeRef, setTypeRef] = useState<DmnTypeRef>('string');
  const [expression, setExpression] = useState('"Maersk", "Hapag-Lloyd", "MSC"');
  const [sampleValue, setSampleValue] = useState('Maersk');
  const [batchValues, setBatchValues] = useState('Maersk\nCMA CGM\nHapag-Lloyd\nONE\nMSC');

  const typedSampleValue = useMemo(() => {
    const raw = sampleValue.trim();
    if (typeRef === 'number' || typeRef === 'integer' || typeRef === 'double' || typeRef === 'long') {
      const n = Number(raw);
      return Number.isNaN(n) ? raw : n;
    }
    if (typeRef === 'boolean') {
      return raw.toLowerCase() === 'true';
    }
    return raw;
  }, [sampleValue, typeRef]);

  const singleResult = useMemo(() => {
    try {
      return evaluateInputCondition(typedSampleValue, expression, typeRef);
    } catch (err: any) {
      return { passed: false, reason: err?.message || 'Syntax error evaluating FEEL condition.' };
    }
  }, [typedSampleValue, expression, typeRef]);

  const batchResults = useMemo(() => {
    const lines = batchValues
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 12);
    return lines.map((raw) => {
      const val =
        typeRef === 'number' || typeRef === 'integer' || typeRef === 'double' || typeRef === 'long'
          ? Number.isNaN(Number(raw))
            ? raw
            : Number(raw)
          : typeRef === 'boolean'
          ? raw.toLowerCase() === 'true'
          : raw;
      try {
        const res = evaluateInputCondition(val, expression, typeRef);
        return { raw, passed: res.passed, reason: res.reason || '' };
      } catch (err: any) {
        return { raw, passed: false, reason: err?.message || 'Error' };
      }
    });
  }, [batchValues, expression, typeRef]);

  if (!isOpen) return null;

  const passedCount = batchResults.filter((r) => r.passed).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Code2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>FEEL Expression Sandbox</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Test unary DMN FEEL conditions with instant single-value and batch validation.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTypeRef('string');
                setExpression('"Maersk", "Hapag-Lloyd", "MSC"');
                setSampleValue('Maersk');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close FEEL sandbox"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Quick Snippets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Freight Rule Snippets
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SNIPPETS.map((sn) => (
                <button
                  key={sn.label}
                  type="button"
                  onClick={() => {
                    setTypeRef(sn.typeRef);
                    setExpression(sn.expression);
                    setSampleValue(sn.sampleValue);
                  }}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {sn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Expression Editor */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Data Type
              </label>
              <select
                value={typeRef}
                onChange={(e) => setTypeRef(e.target.value as DmnTypeRef)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="string">string</option>
                <option value="number">number</option>
                <option value="integer">integer</option>
                <option value="boolean">boolean</option>
                <option value="date">date</option>
              </select>
            </div>
            <div className="md:col-span-6">
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                FEEL Input Condition
              </label>
              <input
                type="text"
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                placeholder='e.g. [10..35] or "CNSHA", "SGSIN"'
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Test Value
              </label>
              <input
                type="text"
                value={sampleValue}
                onChange={(e) => setSampleValue(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Instant Result Banner */}
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
              singleResult.passed
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {singleResult.passed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <div>
                <div className="text-sm font-bold">{singleResult.passed ? 'MATCH (true)' : 'NO MATCH (false)'}</div>
                <div className="text-xs opacity-90">{singleResult.reason}</div>
              </div>
            </div>
            <Play className="w-4 h-4 opacity-50 shrink-0" />
          </div>

          {/* Batch Tester */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Batch Test Inputs (one per line)
              </label>
              <textarea
                rows={6}
                value={batchValues}
                onChange={(e) => setBatchValues(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Evaluation Matrix
                </span>
                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  {passedCount} / {batchResults.length} matched
                </span>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-[168px] overflow-y-auto">
                {batchResults.map((row, idx) => (
                  <div
                    key={`${row.raw}-${idx}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-950/40"
                  >
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate">{row.raw}</span>
                    <span
                      className={`font-semibold text-[11px] px-1.5 py-0.5 rounded border shrink-0 ${
                        row.passed
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      }`}
                    >
                      {row.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
