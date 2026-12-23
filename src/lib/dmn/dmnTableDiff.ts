/**
 * @fileoverview DMN Decision Table Version Diff Engine - Atlas-Logistics Platform
 * 
 * Provides deep structural and cell-level comparison between two DMN model versions:
 * - Added, deleted, modified, and unchanged rules (decision rows)
 * - Fine-grained cell-level input and output value changes (old vs. new values)
 * - Column structure mutations (added / removed inputs and outputs)
 * - Hit policy and aggregation alterations
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import { parseDmnDecisionTables, DmnDecisionTableDef, DmnRuleDef, DmnInputDef, DmnOutputDef } from './dmnEvaluator';

export type RuleDiffStatus = 'ADDED' | 'DELETED' | 'MODIFIED' | 'UNCHANGED';

export interface CellValueDiff {
  index: number;
  columnId: string;
  columnLabel: string;
  valueA: string;
  valueB: string;
  isChanged: boolean;
  status: 'none' | 'updated' | 'added' | 'removed';
}

export interface RuleDiffResult {
  diffId: string;
  ruleNumberA?: number;
  ruleNumberB?: number;
  idA?: string;
  idB?: string;
  status: RuleDiffStatus;
  inputCells: CellValueDiff[];
  outputCells: CellValueDiff[];
  descriptionA: string;
  descriptionB: string;
  isDescriptionChanged: boolean;
  totalChanges: number;
}

export interface ColumnDiffItem {
  id: string;
  label: string;
  typeRef?: string;
  status: 'ADDED' | 'DELETED' | 'UNCHANGED' | 'MODIFIED';
  oldLabel?: string;
  newLabel?: string;
}

export interface TableDiffResult {
  decisionId: string;
  decisionNameA: string;
  decisionNameB: string;
  hitPolicyA: string;
  hitPolicyB: string;
  isHitPolicyChanged: boolean;
  inputColumns: ColumnDiffItem[];
  outputColumns: ColumnDiffItem[];
  ruleDiffs: RuleDiffResult[];
  stats: {
    totalRulesA: number;
    totalRulesB: number;
    addedCount: number;
    deletedCount: number;
    modifiedCount: number;
    unchangedCount: number;
    cellUpdatesCount: number;
  };
}

export interface DmnModelDiffSummary {
  tables: TableDiffResult[];
  totalTablesA: number;
  totalTablesB: number;
  overallStats: {
    addedRules: number;
    deletedRules: number;
    modifiedRules: number;
    cellUpdates: number;
    hasStructuralChanges: boolean;
  };
}

/**
 * Calculates rule similarity between two rule definitions based on input condition matching.
 * Returns score between 0.0 (completely distinct) and 1.0 (identical).
 */
function calculateRuleSimilarity(ruleA: DmnRuleDef, ruleB: DmnRuleDef): number {
  if (ruleA.id && ruleB.id && ruleA.id === ruleB.id) {
    return 0.95;
  }

  const maxInputs = Math.max(ruleA.inputs.length, ruleB.inputs.length);
  if (maxInputs === 0) return 0.5;

  let matchingInputs = 0;
  for (let i = 0; i < maxInputs; i++) {
    const valA = (ruleA.inputs[i] || '').trim();
    const valB = (ruleB.inputs[i] || '').trim();
    if (valA === valB) {
      matchingInputs += 1;
    } else if (valA.toLowerCase() === valB.toLowerCase()) {
      matchingInputs += 0.8;
    }
  }

  const inputScore = matchingInputs / maxInputs;

  // Compare outputs
  const maxOutputs = Math.max(ruleA.outputs.length, ruleB.outputs.length);
  let matchingOutputs = 0;
  if (maxOutputs > 0) {
    for (let j = 0; j < maxOutputs; j++) {
      const outA = (ruleA.outputs[j] || '').trim();
      const outB = (ruleB.outputs[j] || '').trim();
      if (outA === outB) matchingOutputs += 1;
    }
  }
  const outputScore = maxOutputs > 0 ? matchingOutputs / maxOutputs : 0.5;

  return (inputScore * 0.7) + (outputScore * 0.3);
}

/**
 * Compares two individual DMN Decision Table definitions and returns row-by-row and cell-by-cell diffs.
 */
export function diffDecisionTable(
  tableA: DmnDecisionTableDef,
  tableB: DmnDecisionTableDef
): TableDiffResult {
  const isHitPolicyChanged = tableA.hitPolicy !== tableB.hitPolicy;

  // Compare Inputs
  const inputColumns: ColumnDiffItem[] = [];
  const maxInputs = Math.max(tableA.inputs.length, tableB.inputs.length);
  for (let i = 0; i < maxInputs; i++) {
    const inA = tableA.inputs[i];
    const inB = tableB.inputs[i];
    if (inA && inB) {
      inputColumns.push({
        id: inB.id || inA.id,
        label: inB.label || inB.expression || inA.label || `Input ${i + 1}`,
        typeRef: inB.typeRef,
        status: inA.label !== inB.label || inA.expression !== inB.expression ? 'MODIFIED' : 'UNCHANGED',
        oldLabel: inA.label || inA.expression,
        newLabel: inB.label || inB.expression
      });
    } else if (inB) {
      inputColumns.push({
        id: inB.id,
        label: inB.label || inB.expression || `Input ${i + 1}`,
        typeRef: inB.typeRef,
        status: 'ADDED',
        newLabel: inB.label
      });
    } else if (inA) {
      inputColumns.push({
        id: inA.id,
        label: inA.label || inA.expression || `Input ${i + 1}`,
        typeRef: inA.typeRef,
        status: 'DELETED',
        oldLabel: inA.label
      });
    }
  }

  // Compare Outputs
  const outputColumns: ColumnDiffItem[] = [];
  const maxOutputs = Math.max(tableA.outputs.length, tableB.outputs.length);
  for (let j = 0; j < maxOutputs; j++) {
    const outA = tableA.outputs[j];
    const outB = tableB.outputs[j];
    if (outA && outB) {
      outputColumns.push({
        id: outB.id || outA.id,
        label: outB.name || outB.label || outA.name || `Output ${j + 1}`,
        typeRef: outB.typeRef,
        status: outA.name !== outB.name || outA.label !== outB.label ? 'MODIFIED' : 'UNCHANGED',
        oldLabel: outA.name || outA.label,
        newLabel: outB.name || outB.label
      });
    } else if (outB) {
      outputColumns.push({
        id: outB.id,
        label: outB.name || outB.label || `Output ${j + 1}`,
        typeRef: outB.typeRef,
        status: 'ADDED',
        newLabel: outB.name
      });
    } else if (outA) {
      outputColumns.push({
        id: outA.id,
        label: outA.name || outA.label || `Output ${j + 1}`,
        typeRef: outA.typeRef,
        status: 'DELETED',
        oldLabel: outA.name
      });
    }
  }

  // Match and compare Rules (Rows)
  const rulesA = [...tableA.rules];
  const rulesB = [...tableB.rules];
  const matchedPairs: { ruleA: DmnRuleDef; ruleB: DmnRuleDef; score: number }[] = [];
  const unmatchedA = new Set<DmnRuleDef>(rulesA);
  const unmatchedB = new Set<DmnRuleDef>(rulesB);

  // Pass 1: Exact ID or Exact Content match
  for (const rA of rulesA) {
    for (const rB of rulesB) {
      if (!unmatchedA.has(rA) || !unmatchedB.has(rB)) continue;
      if (rA.id && rB.id && rA.id === rB.id) {
        matchedPairs.push({ ruleA: rA, ruleB: rB, score: 1.0 });
        unmatchedA.delete(rA);
        unmatchedB.delete(rB);
        break;
      }
    }
  }

  // Pass 2: High Semantic similarity match
  for (const rA of Array.from(unmatchedA)) {
    let bestMatch: DmnRuleDef | null = null;
    let bestScore = 0.55; // Threshold for matching rows
    for (const rB of Array.from(unmatchedB)) {
      const score = calculateRuleSimilarity(rA, rB);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = rB;
      }
    }
    if (bestMatch) {
      matchedPairs.push({ ruleA: rA, ruleB: bestMatch, score: bestScore });
      unmatchedA.delete(rA);
      unmatchedB.delete(bestMatch);
    }
  }

  const ruleDiffs: RuleDiffResult[] = [];
  let addedCount = 0;
  let deletedCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;
  let cellUpdatesCount = 0;

  // Process matched pairs
  for (const pair of matchedPairs) {
    const { ruleA, ruleB } = pair;
    const inputCells: CellValueDiff[] = [];
    const outputCells: CellValueDiff[] = [];
    let ruleChanges = 0;

    // Compare Input Cells
    for (let k = 0; k < maxInputs; k++) {
      const valA = (ruleA.inputs[k] ?? '').trim();
      const valB = (ruleB.inputs[k] ?? '').trim();
      const isChanged = valA !== valB;
      if (isChanged) {
        ruleChanges++;
        cellUpdatesCount++;
      }
      inputCells.push({
        index: k,
        columnId: inputColumns[k]?.id || `in_${k}`,
        columnLabel: inputColumns[k]?.label || `Input ${k + 1}`,
        valueA: valA,
        valueB: valB,
        isChanged,
        status: isChanged ? 'updated' : 'none'
      });
    }

    // Compare Output Cells
    for (let m = 0; m < maxOutputs; m++) {
      const valA = (ruleA.outputs[m] ?? '').trim();
      const valB = (ruleB.outputs[m] ?? '').trim();
      const isChanged = valA !== valB;
      if (isChanged) {
        ruleChanges++;
        cellUpdatesCount++;
      }
      outputCells.push({
        index: m,
        columnId: outputColumns[m]?.id || `out_${m}`,
        columnLabel: outputColumns[m]?.label || `Output ${m + 1}`,
        valueA: valA,
        valueB: valB,
        isChanged,
        status: isChanged ? 'updated' : 'none'
      });
    }

    const isDescriptionChanged = (ruleA.description || '').trim() !== (ruleB.description || '').trim();
    if (isDescriptionChanged) ruleChanges++;

    const status: RuleDiffStatus = ruleChanges > 0 ? 'MODIFIED' : 'UNCHANGED';
    if (status === 'MODIFIED') modifiedCount++;
    else unchangedCount++;

    ruleDiffs.push({
      diffId: `matched_${ruleA.id || ruleA.ruleNumber}_${ruleB.id || ruleB.ruleNumber}`,
      ruleNumberA: ruleA.ruleNumber,
      ruleNumberB: ruleB.ruleNumber,
      idA: ruleA.id,
      idB: ruleB.id,
      status,
      inputCells,
      outputCells,
      descriptionA: ruleA.description || '',
      descriptionB: ruleB.description || '',
      isDescriptionChanged,
      totalChanges: ruleChanges
    });
  }

  // Process DELETED rules (present in A, missing in B)
  for (const rA of Array.from(unmatchedA)) {
    deletedCount++;
    const inputCells: CellValueDiff[] = [];
    const outputCells: CellValueDiff[] = [];

    for (let k = 0; k < maxInputs; k++) {
      inputCells.push({
        index: k,
        columnId: inputColumns[k]?.id || `in_${k}`,
        columnLabel: inputColumns[k]?.label || `Input ${k + 1}`,
        valueA: rA.inputs[k] || '',
        valueB: '',
        isChanged: true,
        status: 'removed'
      });
    }

    for (let m = 0; m < maxOutputs; m++) {
      outputCells.push({
        index: m,
        columnId: outputColumns[m]?.id || `out_${m}`,
        columnLabel: outputColumns[m]?.label || `Output ${m + 1}`,
        valueA: rA.outputs[m] || '',
        valueB: '',
        isChanged: true,
        status: 'removed'
      });
    }

    ruleDiffs.push({
      diffId: `deleted_${rA.id || rA.ruleNumber}`,
      ruleNumberA: rA.ruleNumber,
      idA: rA.id,
      status: 'DELETED',
      inputCells,
      outputCells,
      descriptionA: rA.description || '',
      descriptionB: '',
      isDescriptionChanged: true,
      totalChanges: maxInputs + maxOutputs
    });
  }

  // Process ADDED rules (missing in A, present in B)
  for (const rB of Array.from(unmatchedB)) {
    addedCount++;
    const inputCells: CellValueDiff[] = [];
    const outputCells: CellValueDiff[] = [];

    for (let k = 0; k < maxInputs; k++) {
      inputCells.push({
        index: k,
        columnId: inputColumns[k]?.id || `in_${k}`,
        columnLabel: inputColumns[k]?.label || `Input ${k + 1}`,
        valueA: '',
        valueB: rB.inputs[k] || '',
        isChanged: true,
        status: 'added'
      });
    }

    for (let m = 0; m < maxOutputs; m++) {
      outputCells.push({
        index: m,
        columnId: outputColumns[m]?.id || `out_${m}`,
        columnLabel: outputColumns[m]?.label || `Output ${m + 1}`,
        valueA: '',
        valueB: rB.outputs[m] || '',
        isChanged: true,
        status: 'added'
      });
    }

    ruleDiffs.push({
      diffId: `added_${rB.id || rB.ruleNumber}`,
      ruleNumberB: rB.ruleNumber,
      idB: rB.id,
      status: 'ADDED',
      inputCells,
      outputCells,
      descriptionA: '',
      descriptionB: rB.description || '',
      isDescriptionChanged: true,
      totalChanges: maxInputs + maxOutputs
    });
  }

  // Sort rule diffs logically: by Rule B number if available, then by Rule A number
  ruleDiffs.sort((a, b) => {
    const numA = a.ruleNumberB ?? a.ruleNumberA ?? 0;
    const numB = b.ruleNumberB ?? b.ruleNumberA ?? 0;
    return numA - numB;
  });

  return {
    decisionId: tableB.decisionId || tableA.decisionId,
    decisionNameA: tableA.decisionName,
    decisionNameB: tableB.decisionName,
    hitPolicyA: tableA.hitPolicy,
    hitPolicyB: tableB.hitPolicy,
    isHitPolicyChanged,
    inputColumns,
    outputColumns,
    ruleDiffs,
    stats: {
      totalRulesA: tableA.rules.length,
      totalRulesB: tableB.rules.length,
      addedCount,
      deletedCount,
      modifiedCount,
      unchangedCount,
      cellUpdatesCount
    }
  };
}

/**
 * Top-level comparator between two full DMN XML model versions.
 *
 * @param xmlA - Version A (older/base) DMN XML content.
 * @param xmlB - Version B (newer/target) DMN XML content.
 * @returns Complete DmnModelDiffSummary.
 */
export function compareDmnModels(xmlA: string, xmlB: string): DmnModelDiffSummary {
  const tablesA = parseDmnDecisionTables(xmlA);
  const tablesB = parseDmnDecisionTables(xmlB);

  const tableDiffResults: TableDiffResult[] = [];
  let addedRules = 0;
  let deletedRules = 0;
  let modifiedRules = 0;
  let cellUpdates = 0;
  let hasStructuralChanges = false;

  // Match tables across models
  const matchedTablesB = new Set<DmnDecisionTableDef>();

  for (const tA of tablesA) {
    const matchingB = tablesB.find(
      tb => !matchedTablesB.has(tb) && (tb.decisionId === tA.decisionId || tb.decisionName === tA.decisionName)
    ) || tablesB.find(tb => !matchedTablesB.has(tb));

    if (matchingB) {
      matchedTablesB.add(matchingB);
      const diffResult = diffDecisionTable(tA, matchingB);
      tableDiffResults.push(diffResult);

      addedRules += diffResult.stats.addedCount;
      deletedRules += diffResult.stats.deletedCount;
      modifiedRules += diffResult.stats.modifiedCount;
      cellUpdates += diffResult.stats.cellUpdatesCount;
      if (diffResult.isHitPolicyChanged || diffResult.inputColumns.some(c => c.status !== 'UNCHANGED') || diffResult.outputColumns.some(c => c.status !== 'UNCHANGED')) {
        hasStructuralChanges = true;
      }
    }
  }

  // Handle tables added in B with no counterpart in A
  for (const tB of tablesB) {
    if (!matchedTablesB.has(tB)) {
      const emptyTableA: DmnDecisionTableDef = {
        id: 'empty',
        decisionId: tB.decisionId,
        decisionName: tB.decisionName,
        hitPolicy: tB.hitPolicy,
        inputs: [],
        outputs: [],
        rules: []
      };
      const diffResult = diffDecisionTable(emptyTableA, tB);
      tableDiffResults.push(diffResult);
      addedRules += diffResult.stats.addedCount;
      hasStructuralChanges = true;
    }
  }

  return {
    tables: tableDiffResults,
    totalTablesA: tablesA.length,
    totalTablesB: tablesB.length,
    overallStats: {
      addedRules,
      deletedRules,
      modifiedRules,
      cellUpdates,
      hasStructuralChanges
    }
  };
}
