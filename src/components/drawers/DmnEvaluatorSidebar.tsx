import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  X, 
  Play, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  RotateCcw, 
  Sparkles, 
  ChevronDown, 
  ChevronRight, 
  Layers, 
  Table, 
  Check, 
  SlidersHorizontal,
  Info,
  Clock,
  Zap,
  Download,
  FileJson,
  Copy,
  Maximize2,
  Minimize2,
  FileSpreadsheet,
  History,
  GitCompare,
  ArrowLeftRight,
  Ship
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { motion, AnimatePresence } from 'motion/react';
import { 
  parseDmnDecisionTables, 
  evaluateDmnDecisionTable, 
  generatePresetFromRule,
  DmnDecisionTableDef, 
  DmnEvaluationSummary 
} from '../../lib/dmn/dmnEvaluator';
import { 
  DmnHistoryEntry, 
  loadHistoryFromStorage, 
  recordHistoryEntry 
} from '../../lib/dmn/dmnHistory';
import { useWorkspaceStore } from '../../store/workspaceStore';
import DmnBatchTestView from './DmnBatchTestView';
import DmnHistoryView from './DmnHistoryView';
import { FclFreightRateWidget } from '../simulation/panels/FclFreightRateWidget';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler?: any;
  dmnXml?: string;
  activeDecisionId?: string;
}

export default function DmnEvaluatorSidebar({
  isOpen,
  onClose,
  modeler,
  dmnXml = '',
  activeDecisionId
}: Props) {
  const [xmlContent, setXmlContent] = useState<string>(dmnXml);
  const [decisionTables, setDecisionTables] = useState<DmnDecisionTableDef[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [inputValues, setInputValues] = useState<Record<string, string>>({});
  const [autoEvaluate, setAutoEvaluate] = useState<boolean>(true);
  const [evaluationResult, setEvaluationResult] = useState<DmnEvaluationSummary | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [expandedTraceRules, setExpandedTraceRules] = useState<Record<string, boolean>>({});
  const [showTrace, setShowTrace] = useState<boolean>(false);
  const [hasExported, setHasExported] = useState<boolean>(false);
  const [hasCopied, setHasCopied] = useState<boolean>(false);
  const [showJsonPreview, setShowJsonPreview] = useState<boolean>(false);
  const [evaluatorMode, setEvaluatorMode] = useState<'SINGLE' | 'BATCH' | 'HISTORY' | 'RATES'>('SINGLE');
  const [isExpandedWidth, setIsExpandedWidth] = useState<boolean>(false);
  const [history, setHistory] = useState<DmnHistoryEntry[]>(() => loadHistoryFromStorage());
  const [viewingHistoryId, setViewingHistoryId] = useState<string | null>(null);
  const [selectedCompareIdA, setSelectedCompareIdA] = useState<string | null>(null);
  const [selectedCompareIdB, setSelectedCompareIdB] = useState<string | null>(null);
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);

  // Fetch the latest XML from modeler or prop
  const refreshXmlFromModeler = useCallback(async () => {
    if (!modeler) {
      if (dmnXml) setXmlContent(dmnXml);
      return;
    }
    setIsRefreshing(true);
    try {
      if (typeof modeler.saveXML === 'function') {
        const { xml } = await modeler.saveXML({ format: true });
        if (xml) {
          setXmlContent(xml);
        }
      }
    } catch (err) {
      console.warn('Could not saveXML from modeler, using prop:', err);
      if (dmnXml) setXmlContent(dmnXml);
    } finally {
      setIsRefreshing(false);
    }
  }, [modeler, dmnXml]);

  // When opened, load XML and detect active view
  useEffect(() => {
    if (!isOpen) return;

    refreshXmlFromModeler();

    // Check if modeler has an active viewer with a decision table
    if (modeler && typeof modeler.getActiveView === 'function') {
      try {
        const activeView = modeler.getActiveView();
        if (activeView && activeView.element && activeView.element.id) {
          setSelectedTableId(activeView.element.id);
        }
      } catch {
        // Fallback
      }
    }
  }, [isOpen, refreshXmlFromModeler, modeler]);

  // Keep xmlContent in sync if prop changes and modeler not provided
  useEffect(() => {
    if (dmnXml && !modeler) {
      setXmlContent(dmnXml);
    }
  }, [dmnXml, modeler]);

  // Parse decision tables whenever xmlContent changes
  useEffect(() => {
    if (!xmlContent) return;
    const parsed = parseDmnDecisionTables(xmlContent);
    setDecisionTables(parsed);

    if (parsed.length > 0) {
      // Pick active or first decision table
      const match = parsed.find(
        t => t.decisionId === activeDecisionId || t.id === activeDecisionId || t.decisionId === selectedTableId || t.id === selectedTableId
      );
      const targetTable = match || parsed[0];
      setSelectedTableId(targetTable.decisionId);

      // Initialize inputs with sensible defaults if empty
      setInputValues(prev => {
        const newVals: Record<string, string> = { ...prev };
        targetTable.inputs.forEach(inp => {
          if (newVals[inp.id] === undefined) {
            if (inp.typeRef === 'boolean') newVals[inp.id] = 'false';
            else if (inp.allowedValues && inp.allowedValues.length > 0) newVals[inp.id] = inp.allowedValues[0];
            else newVals[inp.id] = '';
          }
        });
        return newVals;
      });
    } else {
      setSelectedTableId('');
      setEvaluationResult(null);
    }
  }, [xmlContent, activeDecisionId]);

  // Find active table object
  const activeTable = useMemo(() => {
    return decisionTables.find(t => t.decisionId === selectedTableId || t.id === selectedTableId) || decisionTables[0] || null;
  }, [decisionTables, selectedTableId]);

  // Filter history records for the current active table
  const tableHistory = useMemo(() => {
    if (!activeTable) return [];
    return history.filter(h => h.decisionId === activeTable.decisionId);
  }, [history, activeTable]);

  // Historical snapshot currently selected for viewing (if any)
  const viewingHistoryItem = useMemo(() => {
    if (!viewingHistoryId) return null;
    return history.find(h => h.id === viewingHistoryId) || null;
  }, [history, viewingHistoryId]);

  // Display result: either the selected historical snapshot or the current live evaluation
  const displayResult = useMemo(() => {
    if (viewingHistoryItem) {
      return {
        status: viewingHistoryItem.result.status,
        matchedRules: viewingHistoryItem.result.matchedRuleNumbers.map(num => {
          const rDef = activeTable?.rules.find(r => r.ruleNumber === num);
          return {
            rule: rDef || ({ id: `r-${num}`, ruleNumber: num, inputEntries: [], outputEntries: [] } as any),
            passed: true,
            conditions: []
          };
        }),
        calculatedOutputs: viewingHistoryItem.result.calculatedOutputs,
        executionTimeMs: viewingHistoryItem.result.executionTimeMs,
        errorMessage: viewingHistoryItem.result.errorMessage,
        allRuleEvaluations: []
      };
    }
    return evaluationResult;
  }, [viewingHistoryItem, activeTable, evaluationResult]);

  // Evaluate table
  const handleEvaluate = useCallback(() => {
    if (!activeTable) return;
    setIsEvaluating(true);
    setViewingHistoryId(null);
    try {
      const summary = evaluateDmnDecisionTable(activeTable, inputValues);
      setEvaluationResult(summary);

      // Record in local history immediately on manual evaluation
      const { entries: updated } = recordHistoryEntry({
        tableId: activeTable.id,
        decisionId: activeTable.decisionId,
        decisionName: activeTable.decisionName,
        inputs: inputValues,
        evaluation: summary
      });
      setHistory(updated);
    } catch (err) {
      console.error('Error during DMN evaluation:', err);
    } finally {
      setIsEvaluating(false);
    }
  }, [activeTable, inputValues]);

  // Auto-evaluate when inputs or active table changes
  useEffect(() => {
    if (isOpen && autoEvaluate && activeTable) {
      handleEvaluate();
    }
  }, [isOpen, autoEvaluate, activeTable, inputValues, handleEvaluate]);

  // Debounced auto-record to history when inputs settle
  useEffect(() => {
    if (!evaluationResult || !activeTable || viewingHistoryId) return;
    const hasInput = Object.values(inputValues).some(v => v !== '');
    if (!hasInput && evaluationResult.status === 'NO_MATCH') return;

    const timer = setTimeout(() => {
      const { entries: updated } = recordHistoryEntry({
        tableId: activeTable.id,
        decisionId: activeTable.decisionId,
        decisionName: activeTable.decisionName,
        inputs: inputValues,
        evaluation: evaluationResult
      });
      setHistory(updated);
    }, 800);

    return () => clearTimeout(timer);
  }, [evaluationResult, activeTable, inputValues, viewingHistoryId]);

  // Apply a preset from a rule in the active table
  const handleApplyPreset = (ruleIndex: number) => {
    if (!activeTable) return;
    setViewingHistoryId(null);
    const preset = generatePresetFromRule(activeTable, ruleIndex);
    setInputValues(prev => ({ ...prev, ...preset }));
  };

  // Reset inputs
  const handleResetInputs = () => {
    if (!activeTable) return;
    setViewingHistoryId(null);
    const clean: Record<string, string> = {};
    activeTable.inputs.forEach(inp => {
      clean[inp.id] = inp.typeRef === 'boolean' ? 'false' : '';
    });
    setInputValues(clean);
  };

  const toggleTraceRule = (ruleId: string) => {
    setExpandedTraceRules(prev => ({ ...prev, [ruleId]: !prev[ruleId] }));
  };

  // Build structured audit log JSON payload
  const buildAuditPayload = useCallback(() => {
    if (!activeTable) return null;
    
    // Ensure we have an up-to-date result
    const currentResult = evaluationResult || evaluateDmnDecisionTable(activeTable, inputValues);

    const formattedInputs = activeTable.inputs.map((inp, idx) => ({
      index: idx + 1,
      id: inp.id,
      label: inp.label,
      expression: inp.expression,
      typeRef: inp.typeRef,
      providedValue: inputValues[inp.id] !== undefined ? inputValues[inp.id] : ''
    }));

    return {
      metadata: {
        exportedAt: new Date().toISOString(),
        tool: 'BPMN/DMN Studio - Decision Evaluator',
        version: '1.0',
        purpose: 'DMN Decision Audit Logging & Offline Verification'
      },
      decisionTable: {
        id: activeTable.id,
        decisionId: activeTable.decisionId,
        decisionName: activeTable.decisionName,
        hitPolicy: activeTable.hitPolicy,
        aggregation: activeTable.aggregation || null,
        totalInputs: activeTable.inputs.length,
        totalOutputs: activeTable.outputs.length,
        totalRules: activeTable.rules.length
      },
      testInputs: formattedInputs,
      rawInputValues: { ...inputValues },
      evaluationResult: {
        status: currentResult.status,
        executionTimeMs: currentResult.executionTimeMs,
        hitPolicy: activeTable.hitPolicy,
        matchedRuleCount: currentResult.matchedRules.length,
        matchedRules: currentResult.matchedRules.map(mr => ({
          ruleId: mr.rule.id,
          ruleNumber: mr.rule.ruleNumber,
          description: mr.rule.description || null,
          outputs: mr.outputs
        })),
        calculatedOutputs: currentResult.calculatedOutputs,
        errorMessage: currentResult.errorMessage || null
      },
      auditTrace: currentResult.evaluatedRules.map(er => ({
        ruleId: er.rule.id,
        ruleNumber: er.rule.ruleNumber,
        description: er.rule.description || '',
        passed: er.passed,
        conditionEvaluations: er.conditions.map(c => ({
          inputIndex: c.inputIndex + 1,
          inputLabel: c.inputLabel,
          inputValue: c.inputValue,
          conditionExpression: c.conditionText,
          passed: c.passed,
          reason: c.reason
        }))
      }))
    };
  }, [activeTable, evaluationResult, inputValues]);

  // Export JSON file
  const handleExportJson = () => {
    const payload = buildAuditPayload();
    if (!payload || !activeTable) return;

    try {
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const cleanName = (activeTable.decisionName || activeTable.decisionId || 'decision')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      saveAs(blob, `dmn-audit-${cleanName}-${timestamp}.json`);

      setHasExported(true);
      setTimeout(() => setHasExported(false), 2500);
    } catch (err) {
      console.error('Failed to export DMN audit JSON:', err);
    }
  };

  // Copy JSON to clipboard
  const handleCopyJson = () => {
    const payload = buildAuditPayload();
    if (!payload) return;
    try {
      navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setHasCopied(true);
      setTimeout(() => setHasCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy JSON:', err);
    }
  };

  if (!isOpen) return null;

  return (
    <div 
      id="dmn-decision-evaluator-sidebar"
      className={`absolute left-0 top-0 bottom-0 ${
        isExpandedWidth ? 'w-full max-w-2xl md:w-[680px] lg:w-[760px]' : 'w-96 md:w-[420px]'
      } bg-white dark:bg-gray-900 shadow-2xl border-r border-gray-200 dark:border-gray-800 flex flex-col z-30 transition-all duration-200 text-gray-800 dark:text-gray-100 select-none`}
    >
      {/* Header */}
      <div className="flex justify-between items-center px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-850 flex-shrink-0">
        <div className="flex items-center space-x-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-semibold">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white leading-none">
              DMN Decision Evaluator
            </h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Live test bench &amp; rule calculation
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-1">
          <button
            id="evaluator-header-export-btn"
            onClick={handleExportJson}
            disabled={!activeTable}
            className={`p-1.5 rounded-md transition-colors ${
              hasExported 
                ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' 
                : 'hover:bg-gray-200/70 dark:hover:bg-gray-700/60 text-gray-500 dark:text-gray-400'
            }`}
            title="Export test input data & results as JSON"
          >
            {hasExported ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Download className="w-3.5 h-3.5" />}
          </button>
          <button
            id="evaluator-refresh-btn"
            onClick={refreshXmlFromModeler}
            disabled={isRefreshing}
            className="p-1.5 hover:bg-gray-200/70 dark:hover:bg-gray-700/60 rounded-md text-gray-500 dark:text-gray-400 transition-colors"
            title="Reload latest DMN from active canvas"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-500' : ''}`} />
          </button>
          <button
            id="evaluator-close-btn"
            onClick={onClose}
            className="p-1.5 hover:bg-gray-200/70 dark:hover:bg-gray-700/60 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
            title="Close Evaluator Sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Decision Table Selector */}
      <div className="px-4 py-2.5 bg-gray-100/70 dark:bg-gray-800/60 border-b border-gray-200/80 dark:border-gray-800 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center space-x-1.5 min-w-0">
          <Table className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 flex-shrink-0">Table:</span>
          {decisionTables.length > 1 ? (
            <select
              id="active-decision-table-select"
              value={activeTable?.decisionId || ''}
              onChange={e => {
                setSelectedTableId(e.target.value);
                const nextT = decisionTables.find(t => t.decisionId === e.target.value);
                if (nextT) {
                  setInputValues(prev => {
                    const newVals: Record<string, string> = { ...prev };
                    nextT.inputs.forEach(inp => {
                      if (newVals[inp.id] === undefined) {
                        newVals[inp.id] = inp.typeRef === 'boolean' ? 'false' : '';
                      }
                    });
                    return newVals;
                  });
                }
              }}
              className="text-xs font-medium bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 truncate focus:ring-1 focus:ring-blue-500 outline-none"
            >
              {decisionTables.map(t => (
                <option key={t.decisionId} value={t.decisionId}>
                  {t.decisionName} ({t.rules.length} rules)
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate" title={activeTable?.decisionName}>
              {activeTable?.decisionName || 'Default Table'}
            </span>
          )}
        </div>

        {activeTable && (
          <span 
            className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex-shrink-0"
            title={`Hit Policy: ${activeTable.hitPolicy}${activeTable.aggregation ? ` (${activeTable.aggregation})` : ''}`}
          >
            {activeTable.hitPolicy}
          </span>
        )}
      </div>

      {/* Evaluator Mode Tabs & Width Toggle */}
      <div className="px-4 py-2 bg-gray-50/70 dark:bg-gray-850/50 border-b border-gray-200/80 dark:border-gray-800 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center p-0.5 bg-gray-200/80 dark:bg-gray-800 rounded-lg flex-1 max-w-[490px]">
          <button
            id="evaluator-mode-single-btn"
            type="button"
            onClick={() => setEvaluatorMode('SINGLE')}
            className={`flex-1 flex items-center justify-center space-x-1 py-1 px-2 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              evaluatorMode === 'SINGLE'
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Single</span>
          </button>
          <button
            id="evaluator-mode-batch-btn"
            type="button"
            onClick={() => {
              setEvaluatorMode('BATCH');
              setIsExpandedWidth(true);
            }}
            className={`flex-1 flex items-center justify-center space-x-1 py-1 px-2 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              evaluatorMode === 'BATCH'
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>Batch</span>
          </button>
          <button
            id="evaluator-mode-rates-btn"
            type="button"
            onClick={() => {
              setEvaluatorMode('RATES');
              setIsExpandedWidth(true);
            }}
            className={`flex-1 flex items-center justify-center space-x-1 py-1 px-2 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              evaluatorMode === 'RATES'
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <Ship className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>FCL Rates</span>
          </button>
          <button
            id="evaluator-mode-history-btn"
            type="button"
            onClick={() => {
              setEvaluatorMode('HISTORY');
              setIsExpandedWidth(true);
            }}
            className={`flex-1 flex items-center justify-center space-x-1 py-1 px-2 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              evaluatorMode === 'HISTORY'
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5 text-purple-500 shrink-0" />
            <span>History</span>
            {tableHistory.length > 0 && (
              <span className="text-[10px] font-mono text-purple-700 dark:text-purple-300 font-bold">
                ({tableHistory.length})
              </span>
            )}
          </button>
        </div>

        <button
          id="evaluator-toggle-width-btn"
          type="button"
          onClick={() => setIsExpandedWidth(!isExpandedWidth)}
          className="p-1.5 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 rounded hover:bg-gray-200/60 dark:hover:bg-gray-750 transition-colors"
          title={isExpandedWidth ? 'Collapse Sidebar Width' : 'Expand Sidebar Width for Multi-column View'}
        >
          {isExpandedWidth ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Main Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {!activeTable ? (
          <div className="h-48 flex flex-col items-center justify-center text-center p-4 text-gray-400 dark:text-gray-500">
            <AlertCircle className="w-8 h-8 mb-2 stroke-1" />
            <p className="text-xs font-medium">No decision table found in the current DMN.</p>
            <p className="text-[11px] mt-1 text-gray-400">Add a Decision Table or select an example template to begin.</p>
          </div>
        ) : evaluatorMode === 'BATCH' ? (
          <DmnBatchTestView
            activeTable={activeTable}
            onLoadScenarioToSingle={(scenInputs) => {
              setInputValues(prev => ({ ...prev, ...scenInputs }));
              setViewingHistoryId(null);
              setEvaluatorMode('SINGLE');
            }}
          />
        ) : evaluatorMode === 'RATES' ? (
          <FclFreightRateWidget
            dmnXmlOverride={xmlContent}
            dmnEvaluatedOutputs={evaluationResult?.calculatedOutputs}
            dmnEvaluatedInputs={inputValues}
            onDmnXmlUpdated={(updatedXml) => {
              setXmlContent(updatedXml);
              if (modeler && typeof modeler.importXML === 'function') {
                modeler.importXML(updatedXml).catch(() => {});
              }
            }}
            compact
          />
        ) : evaluatorMode === 'HISTORY' ? (
          <DmnHistoryView
            activeTable={activeTable}
            history={history}
            onUpdateHistory={setHistory}
            onRestoreInputs={(inputs) => {
              setInputValues(inputs);
              setViewingHistoryId(null);
              setEvaluatorMode('SINGLE');
            }}
            selectedCompareIdA={selectedCompareIdA}
            selectedCompareIdB={selectedCompareIdB}
            onSelectCompareA={setSelectedCompareIdA}
            onSelectCompareB={setSelectedCompareIdB}
          />
        ) : (
          <>
            {/* Quick Test Presets */}
            {activeTable.rules.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    Quick Test Presets
                  </span>
                  <button
                    id="evaluator-reset-btn"
                    onClick={handleResetInputs}
                    className="text-[11px] font-medium text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 flex items-center gap-1 transition-colors"
                    title="Clear all input fields"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeTable.rules.slice(0, 4).map((rule, idx) => (
                    <button
                      key={rule.id}
                      id={`preset-rule-${rule.ruleNumber}`}
                      onClick={() => handleApplyPreset(idx)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 transition-colors shadow-2xs"
                      title={rule.description ? `Rule ${rule.ruleNumber}: ${rule.description}` : `Load inputs for Rule ${rule.ruleNumber}`}
                    >
                      Rule #{rule.ruleNumber}
                    </button>
                  ))}
                  {activeTable.rules.length > 4 && (
                    <button
                      onClick={() => handleApplyPreset(activeTable.rules.length - 1)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 transition-colors shadow-2xs"
                      title="Load inputs for Last / Fallback Rule"
                    >
                      Rule #{activeTable.rules.length} (Last)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Test Inputs Form */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Test Inputs ({activeTable.inputs.length})
                </h4>
                <div className="flex items-center space-x-1.5">
                  <input
                    type="checkbox"
                    id="auto-eval-toggle"
                    checked={autoEvaluate}
                    onChange={e => setAutoEvaluate(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-gray-300 cursor-pointer"
                  />
                  <label htmlFor="auto-eval-toggle" className="text-[11px] text-gray-600 dark:text-gray-400 font-medium cursor-pointer">
                    Auto-run
                  </label>
                </div>
              </div>

              <div className="space-y-3 bg-gray-50/70 dark:bg-gray-850/60 p-3 rounded-lg border border-gray-200/80 dark:border-gray-800">
                {activeTable.inputs.map((inp, idx) => (
                  <div key={inp.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label 
                        htmlFor={`input-${inp.id}`}
                        className="font-semibold text-gray-800 dark:text-gray-200 truncate pr-2"
                        title={inp.expression}
                      >
                        {inp.label}
                      </label>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-gray-200/80 dark:bg-gray-750 text-gray-600 dark:text-gray-400">
                        {inp.typeRef}
                      </span>
                    </div>

                    {inp.typeRef === 'boolean' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          id={`input-${inp.id}-true`}
                          onClick={() => setInputValues(prev => ({ ...prev, [inp.id]: 'true' }))}
                          className={`py-1.5 text-xs font-semibold rounded border transition-colors ${
                            inputValues[inp.id] === 'true'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                          }`}
                        >
                          True
                        </button>
                        <button
                          type="button"
                          id={`input-${inp.id}-false`}
                          onClick={() => setInputValues(prev => ({ ...prev, [inp.id]: 'false' }))}
                          className={`py-1.5 text-xs font-semibold rounded border transition-colors ${
                            inputValues[inp.id] === 'false'
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                          }`}
                        >
                          False
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <input
                          id={`input-${inp.id}`}
                          type={inp.typeRef === 'integer' || inp.typeRef === 'number' || inp.typeRef === 'double' ? 'number' : 'text'}
                          className="w-full text-xs font-medium bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-700 rounded-md px-2.5 py-1.5 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
                          placeholder={`Enter ${inp.label.toLowerCase()}...`}
                          value={inputValues[inp.id] ?? ''}
                          onChange={e => setInputValues(prev => ({ ...prev, [inp.id]: e.target.value }))}
                        />

                        {/* Discrete value pills for string inputs */}
                        {inp.allowedValues && inp.allowedValues.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {inp.allowedValues.slice(0, 5).map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setInputValues(prev => ({ ...prev, [inp.id]: val }))}
                                className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                                  inputValues[inp.id] === val
                                    ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-700 font-semibold'
                                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                                }`}
                              >
                                {val}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {/* Manual Evaluate Button */}
                <button
                  id="evaluator-run-btn"
                  onClick={handleEvaluate}
                  disabled={isEvaluating}
                  className="w-full mt-2 flex items-center justify-center space-x-2 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold shadow-xs transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isEvaluating ? 'Evaluating...' : 'Run Decision Evaluation'}</span>
                </button>
              </div>
            </div>

            {/* Recent Test History Quick-Bar */}
            {tableHistory.length > 0 && (
              <div className="bg-gray-50/90 dark:bg-gray-850/70 p-2.5 rounded-lg border border-gray-200/80 dark:border-gray-800 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    Recent Test Results
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEvaluatorMode('HISTORY');
                      setIsExpandedWidth(true);
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold text-[10px] flex items-center gap-0.5"
                  >
                    <span>View All &amp; Compare ({tableHistory.length})</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>

                {/* Horizontal scrollable pills for recent results */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-thin">
                  <button
                    type="button"
                    id="history-pill-live"
                    onClick={() => setViewingHistoryId(null)}
                    className={`px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap transition-all ${
                      viewingHistoryId === null
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Live Test</span>
                  </button>

                  {tableHistory.slice(0, 5).map((entry) => {
                    const isSelected = viewingHistoryId === entry.id;
                    const timeStr = new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                    const ruleLabel = entry.result.matchedRuleNumbers.length > 0
                      ? `R#${entry.result.matchedRuleNumbers.join(',')}`
                      : 'No Match';

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        id={`history-pill-${entry.id}`}
                        onClick={() => setViewingHistoryId(isSelected ? null : entry.id)}
                        className={`px-2 py-1 rounded text-[10px] font-medium flex items-center gap-1 whitespace-nowrap border transition-all ${
                          isSelected
                            ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-semibold'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                        }`}
                        title={`Click to view outputs from ${timeStr}\nInputs: ${JSON.stringify(entry.inputs)}`}
                      >
                        <Clock className="w-2.5 h-2.5 opacity-70" />
                        <span className="font-mono">{timeStr}</span>
                        <span className={`px-1 py-0.2 rounded text-[9px] font-bold ${
                          entry.result.status === 'SUCCESS' 
                            ? isSelected ? 'bg-white/20 text-white' : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200' 
                            : isSelected ? 'bg-white/20 text-white' : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                        }`}>
                          {ruleLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Calculated Results Panel */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {viewingHistoryItem ? 'Historical Result Snapshot' : 'Calculated Results'}
                </h4>
                {displayResult && (
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {displayResult.executionTimeMs}ms
                  </span>
                )}
              </div>

              {/* Snapshot Active Notice Banner */}
              {viewingHistoryItem && (
                <div className="bg-purple-50 dark:bg-purple-950/40 border border-purple-300 dark:border-purple-800/80 rounded-lg p-2.5 flex items-center justify-between text-xs animate-fadeIn">
                  <div className="flex items-center space-x-1.5 text-purple-900 dark:text-purple-200">
                    <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    <span className="font-semibold">
                      Snapshot from {new Date(viewingHistoryItem.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      id="evaluator-restore-snapshot-btn"
                      onClick={() => {
                        setInputValues(viewingHistoryItem.inputs);
                        setViewingHistoryId(null);
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-600 hover:bg-purple-700 text-white transition-colors"
                      title="Apply this snapshot's inputs into the test bench"
                    >
                      Restore Inputs
                    </button>
                    <button
                      type="button"
                      id="evaluator-diff-snapshot-btn"
                      onClick={() => {
                        setSelectedCompareIdA(viewingHistoryItem.id);
                        const other = tableHistory.find(h => h.id !== viewingHistoryItem.id);
                        if (other) setSelectedCompareIdB(other.id);
                        setEvaluatorMode('HISTORY');
                        setIsExpandedWidth(true);
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/50"
                      title="Open Side-by-Side Diff comparison"
                    >
                      Diff Compare
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingHistoryId(null)}
                      className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                      title="Return to live calculation"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              {displayResult ? (
                displayResult.status === 'SUCCESS' || displayResult.status === 'UNIQUE_VIOLATION' ? (
                  <div className="space-y-2.5">
                    {/* Status Banner */}
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-1.5 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            {displayResult.matchedRules.length === 1 
                              ? `Rule #${displayResult.matchedRules[0].rule.ruleNumber} Satisfied`
                              : `${displayResult.matchedRules.length} Rules Satisfied`
                            }
                          </span>
                        </div>
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200">
                          {activeTable.hitPolicy}
                        </span>
                      </div>

                      {displayResult.errorMessage && (
                        <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-2 rounded mb-2 border border-amber-200 dark:border-amber-800 font-medium">
                          {displayResult.errorMessage}
                        </div>
                      )}

                      {/* Calculated Outputs List */}
                      <div className="space-y-1.5 pt-1">
                        {Object.entries(displayResult.calculatedOutputs).map(([key, val]) => (
                          <div 
                            key={key} 
                            className="flex items-center justify-between bg-white dark:bg-gray-800 p-2 rounded border border-emerald-100 dark:border-gray-700/80 shadow-2xs"
                          >
                            <div className="flex flex-col pr-2">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                {key}
                              </span>
                            </div>
                            <div className="text-right">
                              {Array.isArray(val) ? (
                                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 font-mono">
                                  [{val.join(', ')}]
                                </span>
                              ) : (
                                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 font-mono">
                                  {String(val ?? '-')}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-lg p-3">
                    <div className="flex items-center space-x-1.5 text-amber-800 dark:text-amber-300 font-bold text-xs mb-1">
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>No Rule Matched</span>
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                      The test inputs do not satisfy any of the rules in this decision table. Adjust your input parameters or click one of the quick test presets above.
                    </p>
                  </div>
                )
              ) : (
                <div className="text-center py-4 bg-gray-50 dark:bg-gray-850 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 text-gray-400 text-xs">
                  Click "Run Decision Evaluation" or edit inputs to compute output.
                </div>
              )}

              {/* Audit Logging & Offline Verification Export */}
              <div className="bg-gray-50/90 dark:bg-gray-850/80 p-3 rounded-lg border border-gray-200/90 dark:border-gray-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Audit Log &amp; Offline Verification
                  </span>
                  <button
                    type="button"
                    id="evaluator-toggle-json-preview-btn"
                    onClick={() => setShowJsonPreview(!showJsonPreview)}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline font-semibold flex items-center gap-1"
                  >
                    {showJsonPreview ? 'Hide JSON' : 'Preview JSON'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    id="evaluator-export-json-btn"
                    type="button"
                    onClick={handleExportJson}
                    className={`flex-1 flex items-center justify-center space-x-2 py-2 px-3 rounded-md text-xs font-semibold shadow-2xs border transition-colors ${
                      hasExported
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-800 dark:text-gray-200 border-gray-300 dark:border-gray-700'
                    }`}
                    title="Download test inputs and calculated results as a JSON file for audit logging or offline verification"
                  >
                    {hasExported ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-white" />
                        <span>Audit JSON Exported!</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Export Audit JSON</span>
                      </>
                    )}
                  </button>

                  <button
                    id="evaluator-copy-json-btn"
                    type="button"
                    onClick={handleCopyJson}
                    className={`p-2 rounded-md border text-xs font-semibold transition-colors flex items-center justify-center ${
                      hasCopied
                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700'
                        : 'bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 shadow-2xs'
                    }`}
                    title="Copy full JSON audit payload to clipboard"
                  >
                    {hasCopied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showJsonPreview && (
                  <div className="mt-2 p-2.5 bg-gray-900 text-gray-100 text-[10px] font-mono rounded-md max-h-56 overflow-y-auto overflow-x-auto whitespace-pre border border-gray-800 shadow-inner">
                    {JSON.stringify(buildAuditPayload(), null, 2)}
                  </div>
                )}
              </div>
            </div>

            {/* Audit Trace & Rule Inspection */}
            {evaluationResult && activeTable.rules.length > 0 && (
              <div className="pt-2 border-t border-gray-200 dark:border-gray-800">
                <button
                  id="evaluator-trace-toggle-btn"
                  type="button"
                  onClick={() => setShowTrace(!showTrace)}
                  className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    Rule Execution Trace ({evaluationResult.evaluatedRules.length} evaluated)
                  </span>
                  {showTrace ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>

                {showTrace && (
                  <div className="mt-2 space-y-2">
                    {evaluationResult.evaluatedRules.map(rEval => {
                      const isExpanded = !!expandedTraceRules[rEval.rule.id];
                      return (
                        <div
                          key={rEval.rule.id}
                          className={`rounded-md border text-xs transition-colors ${
                            rEval.passed
                              ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                              : 'bg-gray-50/70 dark:bg-gray-850/40 border-gray-200 dark:border-gray-800'
                          }`}
                        >
                          <div 
                            className="p-2 flex items-center justify-between cursor-pointer"
                            onClick={() => toggleTraceRule(rEval.rule.id)}
                          >
                            <div className="flex items-center space-x-2">
                              <span className={`w-2 h-2 rounded-full ${rEval.passed ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'}`} />
                              <span className="font-semibold text-gray-800 dark:text-gray-200">
                                Rule #{rEval.rule.ruleNumber}
                              </span>
                              {rEval.rule.description && (
                                <span className="text-[10px] text-gray-500 dark:text-gray-400 truncate max-w-[140px]">
                                  {rEval.rule.description}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                rEval.passed 
                                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200' 
                                  : 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                              }`}>
                                {rEval.passed ? 'PASS' : 'FAIL'}
                              </span>
                              {isExpanded ? <ChevronDown className="w-3 h-3 text-gray-400" /> : <ChevronRight className="w-3 h-3 text-gray-400" />}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="px-2.5 pb-2 pt-1 border-t border-gray-200/60 dark:border-gray-800 space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                                Input Condition Checks:
                              </div>
                              {rEval.conditions.map(cond => (
                                <div 
                                  key={cond.inputIndex} 
                                  className={`text-[11px] flex items-center justify-between p-1 rounded ${
                                    cond.passed 
                                      ? 'text-emerald-700 dark:text-emerald-300' 
                                      : 'text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/20'
                                  }`}
                                >
                                  <span className="font-medium truncate pr-2">
                                    {cond.inputLabel}: <code className="font-mono">{String(cond.conditionText || '-')}</code>
                                  </span>
                                  <span className="text-[10px] font-mono">
                                    {cond.passed ? '✓ Matched' : '✗ Failed'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-4 py-2 border-t border-gray-200 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-850 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 flex-shrink-0">
        <span className="flex items-center gap-1">
          <Info className="w-3.5 h-3.5 text-blue-500" />
          FEEL Decision Engine v1.3 • {evaluatorMode === 'BATCH' ? 'Batch Mode' : evaluatorMode === 'HISTORY' ? 'History & Diff' : 'Single Test'}
        </span>
        <span className="font-mono text-[10px]">
          {activeTable ? `${activeTable.inputs.length} In / ${activeTable.outputs.length} Out` : ''}
        </span>
      </div>
    </div>
  );
}
