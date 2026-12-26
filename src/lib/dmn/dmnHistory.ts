import { DmnEvaluationSummary } from './dmnEvaluator';
import { createSecureId } from '../idUtils';

export interface DmnHistoryEntry {
  id: string;
  timestamp: number;
  tableId: string;
  decisionId: string;
  decisionName: string;
  inputs: Record<string, string>;
  result: {
    status: 'SUCCESS' | 'NO_MATCH' | 'UNIQUE_VIOLATION' | 'ERROR';
    matchedRuleNumbers: number[];
    calculatedOutputs: Record<string, any>;
    executionTimeMs: number;
    errorMessage?: string;
  };
  label?: string;
  isPinned?: boolean;
}

export interface InputDiffItem {
  id: string;
  label: string;
  valueA: string;
  valueB: string;
  changed: boolean;
}

export interface OutputDiffItem {
  key: string;
  valueA: any;
  valueB: any;
  changed: boolean;
}

export interface EvaluationComparisonDiff {
  entryA: DmnHistoryEntry;
  entryB: DmnHistoryEntry;
  inputDiffs: InputDiffItem[];
  ruleDiff: {
    rulesA: number[];
    rulesB: number[];
    changed: boolean;
  };
  outputDiffs: OutputDiffItem[];
  statusA: string;
  statusB: string;
  statusChanged: boolean;
}

const STORAGE_KEY = 'bpmn_dmn_evaluator_history_v1';
const MAX_HISTORY_ENTRIES = 60;

/**
 * Loads all saved history from localStorage
 */
export function loadHistoryFromStorage(): DmnHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.warn('Failed to parse DMN evaluation history from localStorage:', err);
  }
  return [];
}

/**
 * Persists history to localStorage
 */
export function saveHistoryToStorage(entries: DmnHistoryEntry[]): void {
  try {
    const trimmed = entries.slice(0, MAX_HISTORY_ENTRIES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch (err) {
    console.warn('Failed to save DMN evaluation history to localStorage:', err);
  }
}

/**
 * Appends a new evaluation entry to history with duplicate detection
 */
export function recordHistoryEntry(
  params: {
    tableId: string;
    decisionId: string;
    decisionName: string;
    inputs: Record<string, string>;
    evaluation: DmnEvaluationSummary;
    label?: string;
  }
): { entries: DmnHistoryEntry[]; newEntry: DmnHistoryEntry | null } {
  const current = loadHistoryFromStorage();

  const matchedRuleNumbers = params.evaluation.matchedRules.map(m => m.rule.ruleNumber);

  // Check if identical to the most recent entry for the same table
  const recent = current[0];
  if (recent && recent.decisionId === params.decisionId) {
    const sameInputs = JSON.stringify(recent.inputs) === JSON.stringify(params.inputs);
    const sameOutputs = JSON.stringify(recent.result.calculatedOutputs) === JSON.stringify(params.evaluation.calculatedOutputs);
    const sameStatus = recent.result.status === params.evaluation.status;
    const sameRules = JSON.stringify(recent.result.matchedRuleNumbers) === JSON.stringify(matchedRuleNumbers);

    if (sameInputs && sameOutputs && sameStatus && sameRules) {
      // Don't create duplicate record
      return { entries: current, newEntry: null };
    }
  }

  const newEntry: DmnHistoryEntry = {
    id: createSecureId('eval-hist', 6),
    timestamp: Date.now(),
    tableId: params.tableId,
    decisionId: params.decisionId,
    decisionName: params.decisionName,
    inputs: { ...params.inputs },
    result: {
      status: params.evaluation.status,
      matchedRuleNumbers,
      calculatedOutputs: { ...params.evaluation.calculatedOutputs },
      executionTimeMs: params.evaluation.executionTimeMs,
      errorMessage: params.evaluation.errorMessage
    },
    label: params.label,
    isPinned: false
  };

  const updated = [newEntry, ...current].slice(0, MAX_HISTORY_ENTRIES);
  saveHistoryToStorage(updated);

  return { entries: updated, newEntry };
}

/**
 * Deletes a single history entry
 */
export function deleteHistoryEntry(id: string): DmnHistoryEntry[] {
  const current = loadHistoryFromStorage();
  const updated = current.filter(e => e.id !== id);
  saveHistoryToStorage(updated);
  return updated;
}

/**
 * Toggles the pinned bookmark status of an entry
 */
export function togglePinEntry(id: string): DmnHistoryEntry[] {
  const current = loadHistoryFromStorage();
  const updated = current.map(e => (e.id === id ? { ...e, isPinned: !e.isPinned } : e));
  saveHistoryToStorage(updated);
  return updated;
}

/**
 * Updates an entry's user-defined label or note
 */
export function updateEntryLabel(id: string, label: string): DmnHistoryEntry[] {
  const current = loadHistoryFromStorage();
  const updated = current.map(e => (e.id === id ? { ...e, label } : e));
  saveHistoryToStorage(updated);
  return updated;
}

/**
 * Clears history entries for a specific decision or all decisions
 */
export function clearHistory(decisionId?: string): DmnHistoryEntry[] {
  if (!decisionId) {
    saveHistoryToStorage([]);
    return [];
  }
  const current = loadHistoryFromStorage();
  // Keep pinned items or items for other decisions
  const updated = current.filter(e => e.decisionId !== decisionId || e.isPinned);
  saveHistoryToStorage(updated);
  return updated;
}

/**
 * Computes side-by-side diff between two evaluation history records
 */
export function computeEvaluationDiff(
  entryA: DmnHistoryEntry,
  entryB: DmnHistoryEntry,
  tableInputs: { id: string; label: string }[]
): EvaluationComparisonDiff {
  // Input comparisons
  const allInputKeys = Array.from(
    new Set([
      ...tableInputs.map(i => i.id),
      ...Object.keys(entryA.inputs),
      ...Object.keys(entryB.inputs)
    ])
  );

  const inputDiffs: InputDiffItem[] = allInputKeys.map(key => {
    const def = tableInputs.find(i => i.id === key);
    const label = def?.label || key;
    const valueA = entryA.inputs[key] ?? '';
    const valueB = entryB.inputs[key] ?? '';
    return {
      id: key,
      label,
      valueA,
      valueB,
      changed: valueA !== valueB
    };
  });

  // Rule comparisons
  const rulesA = entryA.result.matchedRuleNumbers;
  const rulesB = entryB.result.matchedRuleNumbers;
  const ruleChanged = JSON.stringify(rulesA) !== JSON.stringify(rulesB);

  // Output comparisons
  const allOutputKeys = Array.from(
    new Set([
      ...Object.keys(entryA.result.calculatedOutputs),
      ...Object.keys(entryB.result.calculatedOutputs)
    ])
  );

  const outputDiffs: OutputDiffItem[] = allOutputKeys.map(key => {
    const valA = entryA.result.calculatedOutputs[key];
    const valB = entryB.result.calculatedOutputs[key];
    const strA = valA !== undefined ? (Array.isArray(valA) ? valA.join(', ') : String(valA)) : '-';
    const strB = valB !== undefined ? (Array.isArray(valB) ? valB.join(', ') : String(valB)) : '-';
    return {
      key,
      valueA: strA,
      valueB: strB,
      changed: strA !== strB
    };
  });

  return {
    entryA,
    entryB,
    inputDiffs,
    ruleDiff: {
      rulesA,
      rulesB,
      changed: ruleChanged
    },
    outputDiffs,
    statusA: entryA.result.status,
    statusB: entryB.result.status,
    statusChanged: entryA.result.status !== entryB.result.status
  };
}
