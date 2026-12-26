import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  DmnDecisionTableDef, 
  DmnEvaluationSummary, 
  parseDmnDecisionTables, 
  evaluateDmnDecisionTable, 
  generatePresetFromRule 
} from '../../lib/dmn/dmnEvaluator';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { db } from '../../lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { dmnXml as defaultDmnXml } from '../../data/schemas';
import { 
  Play, 
  RotateCcw, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  Zap, 
  SlidersHorizontal, 
  Table, 
  ArrowRight, 
  HelpCircle, 
  Sparkles,
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  SendHorizontal
} from 'lucide-react';

interface SimulationDmnEvaluatorProps {
  onApplyToSimulation?: (dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => void;
  onRunSimulationWithDmn?: (dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => void;
  onEvaluationChange?: (dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => void;
  compact?: boolean;
  className?: string;
}

export function SimulationDmnEvaluator({
  onApplyToSimulation,
  onRunSimulationWithDmn,
  onEvaluationChange,
  compact = false,
  className = ''
}: SimulationDmnEvaluatorProps) {
  // Read latest DMN model from Dexie / store, falling back to default schema
  const dmnVersions = useWorkspaceStore(state => state.dmnVersions);
  const latestDmnId = dmnVersions.length > 0 ? dmnVersions[0].id : null;
  const latestDmnPayload = useLiveQuery(
    async () => (latestDmnId ? (await db.payloads.get(latestDmnId)) ?? null : null),
    [latestDmnId]
  );

  const rawXml = latestDmnPayload?.data || defaultDmnXml;

  // Parse decision tables from DMN XML
  const decisionTables: DmnDecisionTableDef[] = useMemo(() => {
    return parseDmnDecisionTables(rawXml);
  }, [rawXml]);

  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [inputValues, setInputValues] = useState<Record<string, any>>({});
  const [evaluationResult, setEvaluationResult] = useState<DmnEvaluationSummary | null>(null);
  const [liveEvaluation, setLiveEvaluation] = useState<boolean>(true);
  const [showTraceMatrix, setShowTraceMatrix] = useState<boolean>(false);
  const [appliedFeedback, setAppliedFeedback] = useState<string | null>(null);

  // Set default active table
  useEffect(() => {
    if (decisionTables.length > 0) {
      if (!selectedTableId || !decisionTables.some(t => t.id === selectedTableId || t.decisionId === selectedTableId)) {
        setSelectedTableId(decisionTables[0].id || decisionTables[0].decisionId);
      }
    }
  }, [decisionTables, selectedTableId]);

  // Auto-focus Carrier Selection table when FCL quote writeback adds or updates a rule
  useEffect(() => {
    const handleRuleWritten = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.decisionId) {
        setSelectedTableId(detail.decisionId);
      }
    };
    window.addEventListener('dmn-rule-written', handleRuleWritten);
    return () => window.removeEventListener('dmn-rule-written', handleRuleWritten);
  }, []);

  const activeTable = useMemo(() => {
    return decisionTables.find(t => t.id === selectedTableId || t.decisionId === selectedTableId) || decisionTables[0] || null;
  }, [decisionTables, selectedTableId]);

  // Extract distinct candidate values from rules for string inputs to power suggestion dropdowns
  const inputSuggestions = useMemo(() => {
    if (!activeTable) return {};
    const suggestions: Record<string, string[]> = {};

    activeTable.inputs.forEach((inp, idx) => {
      const distinctVals = new Set<string>();
      activeTable.rules.forEach(rule => {
        const rawCell = (rule.inputs[idx] || '').trim();
        // Remove quotes if present
        const match = rawCell.match(/^"([^"]+)"$/);
        if (match && match[1]) {
          distinctVals.add(match[1]);
        } else if (rawCell && rawCell !== '-' && !rawCell.startsWith('<') && !rawCell.startsWith('>') && !rawCell.includes('..')) {
          distinctVals.add(rawCell);
        }
      });
      if (distinctVals.size > 0) {
        suggestions[inp.id] = Array.from(distinctVals);
      }
    });

    return suggestions;
  }, [activeTable]);

  // Initialize sensible defaults for the selected table
  useEffect(() => {
    if (!activeTable) return;
    const initialInputs: Record<string, any> = {};

    // Try to pre-fill from Rule 1 as a realistic starting point
    if (activeTable.rules.length > 0) {
      const preset = generatePresetFromRule(activeTable, 0);
      Object.assign(initialInputs, preset);
    } else {
      activeTable.inputs.forEach(inp => {
        if (inp.typeRef === 'boolean') initialInputs[inp.id] = false;
        else if (inp.typeRef === 'integer' || inp.typeRef === 'number') initialInputs[inp.id] = 20;
        else initialInputs[inp.id] = '';
      });
    }

    setInputValues(initialInputs);
  }, [activeTable]);

  // Perform evaluation function
  const runEvaluation = useCallback(() => {
    if (!activeTable) return;
    try {
      const result = evaluateDmnDecisionTable(activeTable, inputValues);
      setEvaluationResult(result);
      if (onEvaluationChange) {
        onEvaluationChange(result.calculatedOutputs || {}, inputValues);
      }
    } catch (err) {
      console.error('DMN Evaluation error:', err);
    }
  }, [activeTable, inputValues, onEvaluationChange]);

  // Reactive evaluation when liveEvaluation is enabled
  useEffect(() => {
    if (liveEvaluation && activeTable) {
      runEvaluation();
    }
  }, [liveEvaluation, activeTable, inputValues, runEvaluation]);

  // Handle single input value change
  const handleInputChange = (inputId: string, value: any, typeRef: string) => {
    let parsedValue = value;
    if (typeRef === 'integer') {
      const n = parseInt(value, 10);
      parsedValue = isNaN(n) ? '' : n;
    } else if (typeRef === 'number' || typeRef === 'double') {
      const n = parseFloat(value);
      parsedValue = isNaN(n) ? '' : n;
    } else if (typeRef === 'boolean') {
      parsedValue = value === true || value === 'true';
    }

    setInputValues(prev => ({
      ...prev,
      [inputId]: parsedValue
    }));
  };

  // Preset button click
  const handleApplyPreset = (ruleIndex: number) => {
    if (!activeTable) return;
    const preset = generatePresetFromRule(activeTable, ruleIndex);
    setInputValues(preset);
  };

  // Reset inputs
  const handleResetInputs = () => {
    if (!activeTable) return;
    if (activeTable.rules.length > 0) {
      handleApplyPreset(0);
    } else {
      const empty: Record<string, any> = {};
      activeTable.inputs.forEach(i => {
        empty[i.id] = i.typeRef === 'boolean' ? false : i.typeRef === 'integer' ? 0 : '';
      });
      setInputValues(empty);
    }
  };

  // Transfer decision outcomes into the process simulation
  const handleApplyToSimulation = () => {
    if (!evaluationResult || !onApplyToSimulation) return;
    onApplyToSimulation(evaluationResult.calculatedOutputs, inputValues);
    setAppliedFeedback('Decision parameters applied to Process Simulation!');
    setTimeout(() => setAppliedFeedback(null), 3000);
  };

  const handleRunSimulationWithDmn = () => {
    if (!evaluationResult || !onRunSimulationWithDmn) return;
    onRunSimulationWithDmn(evaluationResult.calculatedOutputs, inputValues);
    setAppliedFeedback('Simulating process with live DMN outcomes...');
    setTimeout(() => setAppliedFeedback(null), 3000);
  };

  if (!activeTable) {
    return (
      <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xs text-center">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
        <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">No DMN Decision Tables Found</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-sm mx-auto">
          Model a decision table in the DMN tab to evaluate business rules live in this workspace.
        </p>
      </div>
    );
  }

  const matchedRules = evaluationResult?.matchedRules || [];
  const hasMatch = matchedRules.length > 0;
  const isSuccess = evaluationResult?.status === 'SUCCESS';
  const calculatedOutputs = evaluationResult?.calculatedOutputs || {};

  return (
    <div 
      id="simulation-dmn-evaluator-container"
      className={`bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xs overflow-hidden flex flex-col ${className}`}
    >
      {/* Header bar */}
      <div className="p-4 bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-white dark:from-gray-850 dark:via-gray-850 dark:to-gray-900 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="p-2 rounded-lg bg-indigo-600 text-white shadow-2xs">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                DMN Decision Table Evaluator
              </h3>
              <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 rounded border border-indigo-200 dark:border-indigo-800">
                Hit Policy: {activeTable.hitPolicy}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Live FEEL execution based on modeled DMN tables ({activeTable.rules.length} active rules)
            </p>
          </div>
        </div>

        {/* Top Controls: Table Selector & Mode */}
        <div className="flex items-center gap-2">
          {decisionTables.length > 1 && (
            <select
              id="dmn-table-selector"
              value={selectedTableId}
              onChange={e => setSelectedTableId(e.target.value)}
              className="text-xs py-1 px-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 font-medium focus:ring-1 focus:ring-indigo-500"
            >
              {decisionTables.map(t => (
                <option key={t.id || t.decisionId} value={t.id || t.decisionId}>
                  {t.decisionName || t.id}
                </option>
              ))}
            </select>
          )}

          <button
            id="dmn-live-toggle-btn"
            type="button"
            onClick={() => setLiveEvaluation(!liveEvaluation)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all border ${
              liveEvaluation
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700'
            }`}
            title="When active, changes to inputs evaluate decisions instantaneously"
          >
            <Zap className={`w-3 h-3 ${liveEvaluation ? 'text-emerald-600 dark:text-emerald-400 fill-emerald-500' : ''}`} />
            <span>{liveEvaluation ? 'Live Reactive' : 'Manual Run'}</span>
          </button>

          <button
            id="dmn-reset-inputs-btn"
            type="button"
            onClick={handleResetInputs}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title="Reset to default inputs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Presets Bar */}
      {activeTable.rules.length > 0 && (
        <div className="px-4 py-2 bg-gray-50 dark:bg-gray-850/60 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2 overflow-x-auto text-[11px]">
          <span className="text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-indigo-500" /> Quick Rule Presets:
          </span>
          <div className="flex items-center gap-1.5 flex-nowrap">
            {activeTable.rules.slice(0, 5).map((rule, rIdx) => (
              <button
                key={rule.id || rIdx}
                id={`dmn-rule-preset-${rIdx + 1}-btn`}
                type="button"
                onClick={() => handleApplyPreset(rIdx)}
                className="px-2.5 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-300 border border-gray-200 dark:border-gray-700 transition-colors whitespace-nowrap font-medium"
              >
                Rule #{rIdx + 1}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Form & Results Layout */}
      <div className="p-4 space-y-4">
        {/* Dynamic Inputs Form */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Input Test Parameters ({activeTable.inputs.length} variables)</span>
            </label>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">
              Modifying any parameter re-evaluates the decision matrix
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeTable.inputs.map((input) => {
              const val = inputValues[input.id] ?? '';
              const suggestions = inputSuggestions[input.id] || [];

              return (
                <div 
                  key={input.id} 
                  className="p-2.5 bg-gray-50/80 dark:bg-gray-800/60 rounded-lg border border-gray-200 dark:border-gray-700/80 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <label 
                      htmlFor={`dmn-input-${input.id}`}
                      className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate"
                      title={input.label}
                    >
                      {input.label}
                    </label>
                    <span className="text-[10px] font-mono text-gray-400 uppercase">
                      {input.typeRef}
                    </span>
                  </div>

                  {/* Render tailored input by type */}
                  {input.typeRef === 'boolean' ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        id={`dmn-input-${input.id}-true`}
                        onClick={() => handleInputChange(input.id, true, input.typeRef)}
                        className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${
                          val === true
                            ? 'bg-indigo-600 text-white shadow-2xs font-semibold'
                            : 'bg-white dark:bg-gray-750 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        True
                      </button>
                      <button
                        type="button"
                        id={`dmn-input-${input.id}-false`}
                        onClick={() => handleInputChange(input.id, false, input.typeRef)}
                        className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${
                          val === false
                            ? 'bg-indigo-600 text-white shadow-2xs font-semibold'
                            : 'bg-white dark:bg-gray-750 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        False
                      </button>
                    </div>
                  ) : suggestions.length > 0 ? (
                    <div className="space-y-1">
                      <select
                        id={`dmn-input-${input.id}`}
                        value={val}
                        onChange={e => handleInputChange(input.id, e.target.value, input.typeRef)}
                        className="w-full text-xs py-1.5 px-2 bg-white dark:bg-gray-750 border border-gray-200 dark:border-gray-700 rounded text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      >
                        {suggestions.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                        {val && !suggestions.includes(val) && (
                          <option value={val}>{val} (Custom)</option>
                        )}
                      </select>
                    </div>
                  ) : (
                    <input
                      id={`dmn-input-${input.id}`}
                      type={input.typeRef === 'integer' || input.typeRef === 'number' ? 'number' : 'text'}
                      value={val}
                      onChange={e => handleInputChange(input.id, e.target.value, input.typeRef)}
                      placeholder={`Enter ${input.label}`}
                      className="w-full text-xs py-1.5 px-2 bg-white dark:bg-gray-750 border border-gray-200 dark:border-gray-700 rounded text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Manual Trigger Button (if live reactive is disabled) */}
        {!liveEvaluation && (
          <div className="flex justify-end">
            <button
              id="dmn-manual-evaluate-btn"
              type="button"
              onClick={runEvaluation}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>Evaluate Decision Table</span>
            </button>
          </div>
        )}

        {/* Live Decision Outcomes Card */}
        <div className="p-4 bg-gradient-to-br from-gray-50 to-indigo-50/30 dark:from-gray-850 dark:to-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-700 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                <Table className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Live Decision Outcomes</span>
              </span>

              {/* Status Pill */}
              {isSuccess && hasMatch ? (
                <span 
                  id="dmn-eval-status-pill"
                  className="px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded-full flex items-center gap-1 border border-emerald-200 dark:border-emerald-800"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Rule Matched ({matchedRules.length})</span>
                </span>
              ) : isSuccess && !hasMatch ? (
                <span 
                  id="dmn-eval-status-pill"
                  className="px-2.5 py-0.5 text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 rounded-full flex items-center gap-1 border border-amber-200 dark:border-amber-800"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>No Matching Rule</span>
                </span>
              ) : (
                <span 
                  id="dmn-eval-status-pill"
                  className="px-2.5 py-0.5 text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 rounded-full flex items-center gap-1 border border-rose-200 dark:border-rose-800"
                >
                  <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  <span>Evaluation Error</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-gray-500">
              {evaluationResult && (
                <span className="font-mono text-[11px]">
                  {evaluationResult.executionTimeMs.toFixed(2)}ms FEEL eval
                </span>
              )}
              {hasMatch && (
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  Winning Rule #{matchedRules[0].rule.ruleNumber}
                </span>
              )}
            </div>
          </div>

          {/* Outcome Value Display Grid */}
          {hasMatch ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
              {activeTable.outputs.map((output) => {
                const label = output.label || output.name || output.id;
                const value = calculatedOutputs[label] ?? calculatedOutputs[output.name] ?? calculatedOutputs[output.id] ?? '—';

                return (
                  <div 
                    key={output.id}
                    className="p-3 bg-white dark:bg-gray-900 rounded-lg border border-indigo-100 dark:border-gray-750 shadow-2xs space-y-1"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 truncate">
                      {label}
                    </div>
                    <div 
                      id={`dmn-output-${output.id}`}
                      className="text-base font-bold text-indigo-900 dark:text-indigo-200 break-words"
                    >
                      {String(value)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-lg text-xs text-amber-800 dark:text-amber-200">
              <p className="font-semibold">No rule conditions matched the current input combination.</p>
              <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                Adjust input parameters or click one of the quick presets above to activate a modeled rule.
              </p>
            </div>
          )}

          {/* Trace & Rule Evaluation Matrix Toggle */}
          <div className="pt-2 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <button
              id="dmn-toggle-trace-matrix-btn"
              type="button"
              onClick={() => setShowTraceMatrix(!showTraceMatrix)}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 flex items-center gap-1 transition-colors"
            >
              <span>{showTraceMatrix ? 'Hide Rule Evaluation Trace' : 'Show Full FEEL Rule Evaluation Trace'}</span>
              {showTraceMatrix ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {/* Actions to sync with BPMN process */}
            {(onApplyToSimulation || onRunSimulationWithDmn) && hasMatch && (
              <div className="flex items-center gap-2">
                {onApplyToSimulation && (
                  <button
                    id="dmn-apply-to-simulation-btn"
                    type="button"
                    onClick={handleApplyToSimulation}
                    className="px-3 py-1.5 bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors"
                  >
                    <SendHorizontal className="w-3.5 h-3.5" />
                    <span>Apply to Process Parameters</span>
                  </button>
                )}

                {onRunSimulationWithDmn && (
                  <button
                    id="dmn-run-simulation-btn"
                    type="button"
                    onClick={handleRunSimulationWithDmn}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs flex items-center gap-1.5 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Apply & Run Simulation</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {appliedFeedback && (
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{appliedFeedback}</span>
            </div>
          )}
        </div>

        {/* Detailed Rule-by-Rule Trace Matrix */}
        {showTraceMatrix && evaluationResult && (
          <div className="space-y-2 pt-2 animate-fade-in">
            <h4 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              <span>FEEL Condition Breakdown for All Rules</span>
            </h4>

            <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 dark:bg-gray-800/80 text-gray-700 dark:text-gray-300 font-semibold border-b border-gray-200 dark:border-gray-700">
                  <tr>
                    <th className="py-2 px-3 w-16">Rule #</th>
                    <th className="py-2 px-3">Condition Evaluations</th>
                    <th className="py-2 px-3">Resulting Outputs</th>
                    <th className="py-2 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-gray-900">
                  {evaluationResult.evaluatedRules.map((evalRule) => {
                    const isWinner = evalRule.passed;
                    return (
                      <tr 
                        key={evalRule.rule.id || evalRule.rule.ruleNumber}
                        className={isWinner ? 'bg-emerald-50/60 dark:bg-emerald-950/20 font-medium' : ''}
                      >
                        <td className="py-2.5 px-3 font-mono text-gray-700 dark:text-gray-300">
                          #{evalRule.rule.ruleNumber}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {evalRule.conditions.map((cond, cIdx) => (
                              <span
                                key={cIdx}
                                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                                  cond.passed
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-400'
                                }`}
                                title={cond.reason || `${cond.inputLabel}: ${cond.inputValue} vs ${cond.conditionText}`}
                              >
                                {cond.inputLabel}: {cond.conditionText} {cond.passed ? '✓' : '✗'}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-gray-700 dark:text-gray-300">
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(evalRule.outputs).map(([k, v]) => (
                              <span key={k} className="text-[11px] font-mono text-gray-600 dark:text-gray-400">
                                {k}=<strong>{String(v)}</strong>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isWinner ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white">
                              MATCH
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-medium text-gray-400 bg-gray-100 dark:bg-gray-800">
                              MISMATCH
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
