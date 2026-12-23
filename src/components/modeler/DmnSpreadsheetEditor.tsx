import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  Save, 
  FileSpreadsheet, 
  Plus, 
  Trash2, 
  AlertTriangle, 
  AlertOctagon, 
  Sparkles, 
  Layers, 
  HelpCircle,
  Wand2,
  CheckCircle2,
  ArrowRight,
  Zap,
  Keyboard
} from 'lucide-react';
import { 
  DmnDecisionTableDef, 
  DmnHitPolicy 
} from '../../lib/dmn/dmnEvaluator';
import { 
  analyzeDecisionTable, 
  TableAnalysisResult, 
  RuleIssue, 
  RuleResolutionSuggestion 
} from '../../lib/dmn/dmnConflictAnalyzer';
import { AiRuleGeneratorModal } from './AiRuleGeneratorModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

export default function DmnSpreadsheetEditor({ isOpen, onClose, modeler }: Props) {
  const [headers, setHeaders] = useState<{ id: string, name: string, type: 'input' | 'output' }[]>([]);
  const [rules, setRules] = useState<{ id: string, cells: { [headerId: string]: string } }[]>([]);
  const [hitPolicy, setHitPolicy] = useState<DmnHitPolicy>('FIRST');
  const [decisionName, setDecisionName] = useState<string>('Decision Table');
  const [decisionId, setDecisionId] = useState<string>('decision');
  const [tableId, setTableId] = useState<string>('decisionTable');
  const [isSaving, setIsSaving] = useState(false);
  const [activeSuggestionIssue, setActiveSuggestionIssue] = useState<RuleIssue | null>(null);
  const [resolutionToast, setResolutionToast] = useState<string | null>(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [newlyAddedRuleId, setNewlyAddedRuleId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !modeler) return;

    try {
      const activeViewer = modeler.getActiveViewer();
      if (!activeViewer) return;
      
      const registry = activeViewer.get('elementRegistry');
      const table = registry.filter((e: any) => e.type === 'dmn:DecisionTable')[0];
      
      if (!table) return;
      
      const bo = table.businessObject;
      setTableId(bo.id || 'decisionTable');
      setHitPolicy((bo.hitPolicy || 'FIRST').toUpperCase() as DmnHitPolicy);

      const parentDecision = table.parent || {};
      const decName = parentDecision.businessObject?.name || bo.id || 'Decision Table';
      setDecisionName(decName);
      setDecisionId(parentDecision.businessObject?.id || 'decision');

      const parsedHeaders: typeof headers = [];
      
      (bo.input || []).forEach((inp: any) => {
         parsedHeaders.push({ id: inp.id, name: inp.label || inp.id, type: 'input' });
      });
      (bo.output || []).forEach((out: any) => {
         parsedHeaders.push({ id: out.id, name: out.label || out.name || out.id, type: 'output' });
      });
      
      const parsedRules: typeof rules = [];
      (bo.rule || []).forEach((rule: any) => {
         const row: any = {};
         let colIndex = 0;
         (rule.inputEntry || []).forEach((ie: any) => {
            row[parsedHeaders[colIndex].id] = ie.text || '';
            colIndex++;
         });
         (rule.outputEntry || []).forEach((oe: any) => {
            row[parsedHeaders[colIndex].id] = oe.text || '';
            colIndex++;
         });
         parsedRules.push({ id: rule.id, cells: row });
      });
      
      setHeaders(parsedHeaders);
      setRules(parsedRules);
      
    } catch (err) {
      console.error(err);
    }
  }, [isOpen, modeler]);

  // Real-time analysis of spreadsheet state
  const analysisResult = useMemo<TableAnalysisResult | null>(() => {
    if (!rules.length || !headers.length) return null;

    const inputHeaders = headers.filter(h => h.type === 'input');
    const outputHeaders = headers.filter(h => h.type === 'output');

    const tableDef: DmnDecisionTableDef = {
      id: tableId,
      decisionId,
      decisionName,
      hitPolicy,
      inputs: inputHeaders.map(h => ({
        id: h.id,
        label: h.name,
        expression: h.name,
        typeRef: 'string',
        allowedValues: []
      })),
      outputs: outputHeaders.map(h => ({
        id: h.id,
        name: h.name,
        label: h.name,
        typeRef: 'string'
      })),
      rules: rules.map((r, idx) => ({
        id: r.id,
        ruleNumber: idx + 1,
        description: '',
        inputs: inputHeaders.map(h => r.cells[h.id] || ''),
        outputs: outputHeaders.map(h => r.cells[h.id] || '')
      }))
    };

    return analyzeDecisionTable(tableDef);
  }, [headers, rules, hitPolicy, tableId, decisionId, decisionName]);

  const handleCellChange = (ruleId: string, headerId: string, val: string) => {
    setRules(prev => prev.map(r => 
      r.id === ruleId ? { ...r, cells: { ...r.cells, [headerId]: val } } : r
    ));
  };

  const handleAddRule = () => {
    const newId = `Rule_${Date.now().toString().slice(-4)}`;
    const newCells: Record<string, string> = {};
    headers.forEach(h => {
      newCells[h.id] = h.type === 'input' ? '-' : '""';
    });
    setRules(prev => [...prev, { id: newId, cells: newCells }]);
  };

  const handleDeleteRule = (ruleId: string) => {
    setRules(prev => prev.filter(r => r.id !== ruleId));
  };

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    const input = e.currentTarget;

    // 1. TAB: Next column (wraps to next row, adds new rule at bottom)
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        // Shift + Tab: Move to previous column
        if (colIdx > 0) {
          const prev = inputRefs.current.get(`${rowIdx}:${colIdx - 1}`);
          prev?.focus();
          prev?.select();
        } else if (rowIdx > 0) {
          const prev = inputRefs.current.get(`${rowIdx - 1}:${headers.length - 1}`);
          prev?.focus();
          prev?.select();
        }
      } else {
        // Tab: Move to next column
        if (colIdx < headers.length - 1) {
          const next = inputRefs.current.get(`${rowIdx}:${colIdx + 1}`);
          next?.focus();
          next?.select();
        } else if (rowIdx < rules.length - 1) {
          const next = inputRefs.current.get(`${rowIdx + 1}:0`);
          next?.focus();
          next?.select();
        } else {
          // At the end: automatically append rule and focus first column of new row
          handleAddRule();
          setTimeout(() => {
            const next = inputRefs.current.get(`${rowIdx + 1}:0`);
            next?.focus();
            next?.select();
          }, 60);
        }
      }
      return;
    }

    // 2. ENTER: Advance to row below (or above with Shift)
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        if (rowIdx > 0) {
          const target = inputRefs.current.get(`${rowIdx - 1}:${colIdx}`);
          target?.focus();
          target?.select();
        }
      } else {
        if (rowIdx < rules.length - 1) {
          const target = inputRefs.current.get(`${rowIdx + 1}:${colIdx}`);
          target?.focus();
          target?.select();
        } else {
          // Last row: append rule and focus same column in new row
          handleAddRule();
          setTimeout(() => {
            const target = inputRefs.current.get(`${rowIdx + 1}:${colIdx}`);
            target?.focus();
            target?.select();
          }, 60);
        }
      }
      return;
    }

    // 3. ARROW UP: Move to cell above
    if (e.key === 'ArrowUp') {
      if (rowIdx > 0) {
        e.preventDefault();
        const target = inputRefs.current.get(`${rowIdx - 1}:${colIdx}`);
        target?.focus();
        target?.select();
      }
      return;
    }

    // 4. ARROW DOWN: Move to cell below
    if (e.key === 'ArrowDown') {
      if (rowIdx < rules.length - 1) {
        e.preventDefault();
        const target = inputRefs.current.get(`${rowIdx + 1}:${colIdx}`);
        target?.focus();
        target?.select();
      }
      return;
    }

    // 5. ARROW LEFT: Move to previous cell if caret is at start or Alt is pressed
    if (e.key === 'ArrowLeft') {
      const isAtStart = input.selectionStart === 0 && input.selectionEnd === 0;
      if (isAtStart || e.altKey) {
        if (colIdx > 0) {
          e.preventDefault();
          const target = inputRefs.current.get(`${rowIdx}:${colIdx - 1}`);
          target?.focus();
          target?.select();
        } else if (rowIdx > 0) {
          e.preventDefault();
          const target = inputRefs.current.get(`${rowIdx - 1}:${headers.length - 1}`);
          target?.focus();
          target?.select();
        }
      }
      return;
    }

    // 6. ARROW RIGHT: Move to next cell if caret is at end or Alt is pressed
    if (e.key === 'ArrowRight') {
      const isAtEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      if (isAtEnd || e.altKey) {
        if (colIdx < headers.length - 1) {
          e.preventDefault();
          const target = inputRefs.current.get(`${rowIdx}:${colIdx + 1}`);
          target?.focus();
          target?.select();
        } else if (rowIdx < rules.length - 1) {
          e.preventDefault();
          const target = inputRefs.current.get(`${rowIdx + 1}:0`);
          target?.focus();
          target?.select();
        }
      }
      return;
    }

    // 7. ESCAPE: Blur current input
    if (e.key === 'Escape') {
      input.blur();
      return;
    }
  };

  // Apply suggestion directly to local spreadsheet state
  const handleApplySuggestion = (suggestion: RuleResolutionSuggestion) => {
    const { actionType, payload } = suggestion;
    const inputHeaders = headers.filter(h => h.type === 'input');
    const outputHeaders = headers.filter(h => h.type === 'output');

    if (actionType === 'delete_rule') {
      const targetRule = payload.ruleId 
        ? rules.find(r => r.id === payload.ruleId)
        : payload.ruleIndex !== undefined ? rules[payload.ruleIndex - 1] : null;
      if (targetRule) {
        setRules(prev => prev.filter(r => r.id !== targetRule.id));
        setResolutionToast(`Deleted Rule #${payload.ruleIndex || ''}`);
      }
    } else if (actionType === 'harmonize_outputs') {
      const targetRule = payload.ruleId ? rules.find(r => r.id === payload.ruleId) : null;
      if (targetRule && payload.newOutputs) {
        setRules(prev => prev.map(r => {
          if (r.id !== targetRule.id) return r;
          const updatedCells = { ...r.cells };
          outputHeaders.forEach((h, idx) => {
            if (payload.newOutputs![idx] !== undefined) {
              updatedCells[h.id] = payload.newOutputs![idx];
            }
          });
          return { ...r, cells: updatedCells };
        }));
        setResolutionToast(`Harmonized outputs for Rule #${payload.ruleIndex || ''}`);
      }
    } else if (actionType === 'change_hit_policy') {
      if (payload.newHitPolicy) {
        setHitPolicy(payload.newHitPolicy);
        setResolutionToast(`Changed Hit Policy to ${payload.newHitPolicy}`);
      }
    } else if (actionType === 'set_cell_value') {
      const targetRule = payload.ruleId ? rules.find(r => r.id === payload.ruleId) : null;
      if (targetRule && payload.newCellText !== undefined) {
        const colIdx = payload.columnIndex ?? 0;
        const targetHeader = headers[colIdx];
        if (targetHeader) {
          setRules(prev => prev.map(r => 
            r.id === targetRule.id 
              ? { ...r, cells: { ...r.cells, [targetHeader.id]: payload.newCellText! } } 
              : r
          ));
          setResolutionToast(`Updated cell in Rule #${payload.ruleIndex || ''}`);
        }
      }
    } else if (actionType === 'add_fallback_rule') {
      const fb = payload.fallbackRule;
      if (fb) {
        const newId = `Rule_Fallback_${Date.now().toString().slice(-4)}`;
        const newCells: Record<string, string> = {};
        inputHeaders.forEach((h, idx) => {
          newCells[h.id] = fb.inputs[idx] || '-';
        });
        outputHeaders.forEach((h, idx) => {
          newCells[h.id] = fb.outputs[idx] || '""';
        });
        setRules(prev => [...prev, { id: newId, cells: newCells }]);
        setResolutionToast('Added default fallback rule.');
      }
    } else if (actionType === 'reorder_rules') {
      if (payload.swapRuleIndices) {
        const [idx1, idx2] = payload.swapRuleIndices;
        setRules(prev => {
          const arr = [...prev];
          const item1 = arr[idx1 - 1];
          const item2 = arr[idx2 - 1];
          if (item1 && item2) {
            arr[idx1 - 1] = item2;
            arr[idx2 - 1] = item1;
          }
          return arr;
        });
        setResolutionToast(`Reordered rules #${idx1} and #${idx2}`);
      }
    }

    setActiveSuggestionIssue(null);
    setTimeout(() => setResolutionToast(null), 3500);
  };

  const handleApplyAiRule = (ruleCells: Record<string, string>, description: string) => {
    const newRuleId = `Rule_AI_${Date.now().toString().slice(-4)}`;
    setRules(prev => [...prev, { id: newRuleId, cells: ruleCells }]);
    setNewlyAddedRuleId(newRuleId);
    setResolutionToast(`✨ Inserted AI-generated freight rule: "${description.slice(0, 50)}..."`);
    setTimeout(() => setNewlyAddedRuleId(null), 3500);
    setTimeout(() => setResolutionToast(null), 4500);
  };

  const handleSave = async () => {
    if (!modeler) return;
    setIsSaving(true);
    try {
      const activeViewer = modeler.getActiveViewer();
      const registry = activeViewer.get('elementRegistry');
      const modeling = activeViewer.get('modeling');
      const moddle = activeViewer.get('moddle', false);
      
      const tableEl = registry.filter((e: any) => e.type === 'dmn:DecisionTable')[0];
      if (!tableEl) throw new Error('No table found');
      
      const bo = tableEl.businessObject;
      bo.hitPolicy = hitPolicy;
      
      const inHeaders = headers.filter(h => h.type === 'input');
      const outHeaders = headers.filter(h => h.type === 'output');

      // Update and synchronize rules in BO, safely creating new rule instances for newly added or AI-generated rows
      const updatedRules = rules.map((rowData, rIdx) => {
        const existingRule = (bo.rule || []).find((r: any) => r.id === rowData.id);
        if (existingRule) {
          let inIdx = 0;
          let outIdx = 0;
          (existingRule.inputEntry || []).forEach((ie: any) => {
            if (inHeaders[inIdx]) {
              ie.text = rowData.cells[inHeaders[inIdx].id] ?? '-';
              inIdx++;
            }
          });
          (existingRule.outputEntry || []).forEach((oe: any) => {
            if (outHeaders[outIdx]) {
              oe.text = rowData.cells[outHeaders[outIdx].id] ?? '""';
              outIdx++;
            }
          });
          return existingRule;
        } else if (moddle) {
          return moddle.create('dmn:DecisionRule', {
            id: rowData.id || `Rule_New_${Date.now()}_${rIdx}`,
            inputEntry: inHeaders.map(h => moddle.create('dmn:UnaryTests', { text: rowData.cells[h.id] ?? '-' })),
            outputEntry: outHeaders.map(h => moddle.create('dmn:LiteralExpression', { text: rowData.cells[h.id] ?? '""' }))
          });
        } else {
          return {
            $type: 'dmn:DecisionRule',
            id: rowData.id || `Rule_New_${Date.now()}_${rIdx}`,
            inputEntry: inHeaders.map(h => ({ $type: 'dmn:UnaryTests', text: rowData.cells[h.id] ?? '-' })),
            outputEntry: outHeaders.map(h => ({ $type: 'dmn:LiteralExpression', text: rowData.cells[h.id] ?? '""' }))
          };
        }
      });
      
      bo.rule = updatedRules;
      
      // Force an update to the modeler via modeling to add it to undo/redo stack
      modeling.updateProperties(tableEl, { rule: bo.rule, hitPolicy });
      
      setTimeout(() => {
        onClose();
        setIsSaving(false);
      }, 300);
      
    } catch(err) {
      console.error('Failed to save rules', err);
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-800 animate-in fade-in zoom-in duration-200 text-gray-900 dark:text-gray-100">
        
        {/* Modal Header */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/90 dark:bg-gray-900/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-950/80 flex items-center justify-center border border-blue-200 dark:border-blue-800">
              <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">{decisionName}</h2>
                <span className="px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-700">
                  Hit Policy: {hitPolicy}
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Direct Decision Table Matrix Editor with Real-Time Conflict & Overlap Analysis
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warning Indicator Banner for Rule Conflicts / Overlaps */}
        {analysisResult && analysisResult.issues.length > 0 && (
          <div className="px-4 py-2.5 bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Logic Advisory:
              </span>
              {analysisResult.conflictsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200 border border-rose-200 dark:border-rose-800 flex items-center gap-1">
                  <AlertOctagon className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                  {analysisResult.conflictsCount} Contradiction {analysisResult.conflictsCount === 1 ? 'Conflict' : 'Conflicts'}
                </span>
              )}
              {analysisResult.overlapsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 border border-amber-200 dark:border-amber-800 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  {analysisResult.overlapsCount} Rule Overlap
                </span>
              )}
              {analysisResult.shadowsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                  {analysisResult.shadowsCount} Shadowed
                </span>
              )}
              {analysisResult.gapsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200 border border-blue-200 dark:border-blue-800 flex items-center gap-1">
                  <HelpCircle className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  {analysisResult.gapsCount} Logic Gap
                </span>
              )}
            </div>

            <div className="text-gray-500 dark:text-gray-400 italic">
              Click the warning icon on any highlighted row to view automated suggestions.
            </div>
          </div>
        )}

        {/* Toast Feedback */}
        {resolutionToast && (
          <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{resolutionToast}</span>
          </div>
        )}

        {/* Table Area */}
        <div className="flex-1 overflow-auto p-4 bg-gray-50/50 dark:bg-gray-950/50">
          <div className="border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden shadow-xs bg-white dark:bg-gray-900">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold border-b border-gray-200 dark:border-gray-700">
                <tr>
                  <th className="px-3 py-2.5 border-r border-gray-200 dark:border-gray-700 w-16 text-center text-gray-500 dark:text-gray-400">
                    #
                  </th>
                  {headers.map(h => (
                    <th 
                      key={h.id} 
                      className={`px-3 py-2.5 border-r border-gray-200 dark:border-gray-700 ${
                        h.type === 'input' 
                          ? 'bg-blue-50/70 dark:bg-blue-950/40 text-blue-900 dark:text-blue-300' 
                          : 'bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{h.name}</span>
                        <span className={`text-[9px] uppercase font-bold tracking-wider px-1 rounded ${
                          h.type === 'input' 
                            ? 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300' 
                            : 'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {h.type}
                        </span>
                      </div>
                    </th>
                  ))}
                  <th className="w-12 px-2 py-2.5 text-center text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule, idx) => {
                  const ruleNumber = idx + 1;
                  const status = analysisResult?.ruleStatusMap[ruleNumber];
                  const isConflict = status?.severity === 'error' || status?.issueTypes.includes('conflict');
                  const isShadow = status?.issueTypes.includes('shadowed');
                  const isOverlap = status?.issueTypes.includes('overlap');

                  let rowBg = 'hover:bg-gray-50 dark:hover:bg-gray-800/60';
                  if (newlyAddedRuleId === rule.id) rowBg = 'bg-purple-100/80 dark:bg-purple-950/60 ring-2 ring-purple-500/80';
                  else if (isConflict) rowBg = 'bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/60';
                  else if (isShadow) rowBg = 'bg-purple-50/70 dark:bg-purple-950/30 hover:bg-purple-100/60';
                  else if (isOverlap) rowBg = 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60';

                  return (
                    <tr 
                      key={rule.id} 
                      className={`border-b border-gray-200 dark:border-gray-800 transition-colors ${rowBg}`}
                    >
                      {/* Index cell with Visual Warning Indicator */}
                      <td className="px-2 py-2 border-r border-gray-200 dark:border-gray-800 text-center font-mono relative">
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-gray-500 dark:text-gray-400 font-semibold">{ruleNumber}</span>
                          {status && (
                            <button
                              type="button"
                              onClick={() => setActiveSuggestionIssue(status.issues[0])}
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-2xs hover:scale-120 transition-transform ${
                                isConflict 
                                  ? 'bg-rose-600 animate-pulse ring-2 ring-rose-300' 
                                  : isShadow 
                                  ? 'bg-purple-600 ring-2 ring-purple-300' 
                                  : 'bg-amber-600 ring-2 ring-amber-300'
                              }`}
                              title={`${status.issues[0]?.title} - Click for automated resolution suggestions`}
                            >
                              !
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Input / Output Cells */}
                      {headers.map((h, colIdx) => (
                        <td key={h.id} className="px-0 py-0 border-r border-gray-200 dark:border-gray-800">
                          <input 
                            type="text" 
                            ref={(el) => {
                              if (el) inputRefs.current.set(`${idx}:${colIdx}`, el);
                              else inputRefs.current.delete(`${idx}:${colIdx}`);
                            }}
                            value={rule.cells[h.id] ?? ''}
                            onChange={(e) => handleCellChange(rule.id, h.id, e.target.value)}
                            onKeyDown={(e) => handleCellKeyDown(e, idx, colIdx)}
                            onFocus={(e) => e.target.select()}
                            className="w-full h-full px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 bg-transparent transition-all font-mono"
                            placeholder={h.type === 'input' ? '-' : '""'}
                          />
                        </td>
                      ))}

                      {/* Delete row action */}
                      <td className="px-2 py-1 text-center">
                        <button
                          onClick={() => handleDeleteRule(rule.id)}
                          className="p-1 text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition-colors"
                          title="Delete Rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {rules.length === 0 && (
                  <tr>
                    <td colSpan={headers.length + 2} className="p-8 text-center text-gray-400">
                      No decision rules defined in this table.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={handleAddRule}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:text-blue-600 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600" />
                <span>Add Rule</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAiModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
                title="Generate logical decision table entries from freight policy descriptions using Gemini AI"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Generate Rule (AI)</span>
              </button>
            </div>

            <span className="text-xs text-gray-400">
              Total Rules: {rules.length} • Columns: {headers.length}
            </span>
          </div>
        </div>

        {/* Suggestion Popover / Drawer for Selected Issue */}
        {activeSuggestionIssue && (
          <div className="p-4 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 shadow-lg animate-in slide-in-from-bottom duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300">
                    {activeSuggestionIssue.title}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    Rules involved: #{activeSuggestionIssue.ruleIndices.join(', #')}
                  </span>
                </div>
                <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                  {activeSuggestionIssue.message}
                </p>
              </div>
              <button 
                onClick={() => setActiveSuggestionIssue(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Automated suggestions list */}
            <div className="mt-3 flex flex-wrap gap-2">
              {activeSuggestionIssue.suggestions.map(s => (
                <button
                  key={s.id}
                  onClick={() => handleApplySuggestion(s)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors shadow-2xs"
                  title={s.description}
                >
                  <Zap className="w-3 h-3 text-amber-300" />
                  <span>{s.title}</span>
                  <ArrowRight className="w-3 h-3 opacity-70" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-gray-200/60 dark:bg-gray-800/80 text-[11px] text-gray-700 dark:text-gray-300 border border-gray-300/60 dark:border-gray-700/60 select-none">
              <Keyboard className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[10px] font-bold">↑↓←→</span>
              <span>Move</span>
              <span className="text-gray-300 dark:text-gray-600">•</span>
              <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[10px] font-bold">Enter</span>
              <span>Next Row</span>
              <span className="text-gray-300 dark:text-gray-600">•</span>
              <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[10px] font-bold">Tab</span>
              <span>Next Col</span>
              <span className="text-gray-300 dark:text-gray-600">•</span>
              <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[10px] font-bold">Esc</span>
              <span>Exit</span>
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400 hidden xl:inline">
              Hit Policy determines multi-rule execution behavior.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={onClose} 
              className="px-4 py-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Saving...' : 'Save & Sync to XML'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* AI Freight Policy Rule Generator Modal */}
      <AiRuleGeneratorModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        decisionName={decisionName}
        hitPolicy={hitPolicy}
        headers={headers}
        existingRules={rules}
        onApplyRule={handleApplyAiRule}
        initialPrompt="If origin is Asia and weight > 5000kg then priority is standard"
      />
    </div>
  );
}
