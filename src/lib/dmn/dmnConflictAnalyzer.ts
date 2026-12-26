// DMN Rule Conflict, Overlap, Shadow, and Logic Gap Analyzer Engine

import { DmnDecisionTableDef, DmnHitPolicy, DmnRuleDef } from './dmnEvaluator';

export type RuleIssueSeverity = 'error' | 'warning' | 'info';

export type RuleIssueType = 
  | 'conflict'       // Same/overlapping inputs, DIFFERENT outputs under UNIQUE or ANY
  | 'overlap'        // Overlapping inputs, identical or compatible outputs (redundancy)
  | 'shadowed'       // Earlier broad rule shadows a later specific rule (unreachable)
  | 'range_gap'      // Uncovered numeric gap between rule conditions
  | 'missing_fallback' // No catch-all fallback rule to handle unexpected inputs
  | 'empty_cell';    // Incomplete/empty condition or output cell

export interface RuleResolutionSuggestion {
  id: string;
  title: string;
  description: string;
  badgeLabel: string;
  actionType: 
    | 'harmonize_outputs' 
    | 'narrow_condition' 
    | 'delete_rule' 
    | 'reorder_rules' 
    | 'change_hit_policy' 
    | 'add_fallback_rule' 
    | 'set_cell_value';
  payload: {
    ruleId?: string;
    ruleIndex?: number; // 1-based
    otherRuleId?: string;
    otherRuleIndex?: number;
    columnIndex?: number;
    columnId?: string;
    columnLabel?: string;
    newCellText?: string;
    newOutputs?: string[];
    newHitPolicy?: DmnHitPolicy;
    fallbackRule?: {
      inputs: string[];
      outputs: string[];
      description: string;
    };
    swapRuleIndices?: [number, number];
  };
}

export interface RuleIssue {
  id: string;
  decisionId: string;
  decisionName: string;
  tableId: string;
  type: RuleIssueType;
  severity: RuleIssueSeverity;
  title: string;
  message: string;
  ruleIndices: number[]; // 1-based rule numbers
  ruleIds: string[];
  affectedColumns?: number[]; // indices of columns causing the issue
  overlapDetails?: {
    sampleInput?: Record<string, any>;
    overlappingConditionSummary?: string;
    divergingOutputs?: {
      columnName: string;
      outputA: string;
      outputB: string;
    }[];
  };
  suggestions: RuleResolutionSuggestion[];
}

export interface TableAnalysisResult {
  decisionId: string;
  decisionName: string;
  hitPolicy: DmnHitPolicy;
  totalRules: number;
  hasErrors: boolean;
  hasWarnings: boolean;
  issues: RuleIssue[];
  conflictsCount: number;
  overlapsCount: number;
  shadowsCount: number;
  gapsCount: number;
  ruleStatusMap: Record<number, {
    severity: RuleIssueSeverity;
    issueTypes: RuleIssueType[];
    primaryIssueId: string;
    issues: RuleIssue[];
  }>;
}

// --------------------------------------------------------------------------
// INTERVAL & CONDITION INTERSECTION HELPER FUNCTIONS
// --------------------------------------------------------------------------

interface NumericInterval {
  min: number;
  minInclusive: boolean;
  max: number;
  maxInclusive: boolean;
}

/**
 * Parses numeric condition expressions (e.g. "< 30", ">= 100", "[10..50]", "20", "not(30)")
 * into a list of intervals.
 */
function parseNumericCondition(raw: string): NumericInterval[] | null {
  const text = raw.trim();
  if (!text || text === '-') {
    return [{ min: -Infinity, minInclusive: true, max: Infinity, maxInclusive: true }];
  }

  // Handle comma-separated list of numeric intervals/values: e.g. "< 10, > 50"
  if (text.includes(',')) {
    const parts = text.split(',');
    const allIntervals: NumericInterval[] = [];
    for (const part of parts) {
      const parsed = parseNumericCondition(part);
      if (parsed) allIntervals.push(...parsed);
    }
    return allIntervals.length > 0 ? allIntervals : null;
  }

  // Inequality: < N, <= N, > N, >= N, != N
  const ineqMatch = text.match(/^([<>!=]=?)\s*(-?\d+(?:\.\d+)?)$/);
  if (ineqMatch) {
    const op = ineqMatch[1];
    const val = parseFloat(ineqMatch[2]);
    if (isNaN(val)) return null;

    if (op === '<') return [{ min: -Infinity, minInclusive: true, max: val, maxInclusive: false }];
    if (op === '<=') return [{ min: -Infinity, minInclusive: true, max: val, maxInclusive: true }];
    if (op === '>') return [{ min: val, minInclusive: false, max: Infinity, maxInclusive: true }];
    if (op === '>=') return [{ min: val, minInclusive: true, max: Infinity, maxInclusive: true }];
    if (op === '!=' || op === '!==') {
      return [
        { min: -Infinity, minInclusive: true, max: val, maxInclusive: false },
        { min: val, minInclusive: false, max: Infinity, maxInclusive: true }
      ];
    }
  }

  // FEEL Range: [A..B], [A..B[, ]A..B], ]A..B[
  const rangeMatch = text.match(/^([\[\]\(])\s*(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)\s*([\[\]\)])$/);
  if (rangeMatch) {
    const leftBracket = rangeMatch[1];
    const a = parseFloat(rangeMatch[2]);
    const b = parseFloat(rangeMatch[3]);
    const rightBracket = rangeMatch[4];

    if (!isNaN(a) && !isNaN(b)) {
      return [{
        min: a,
        minInclusive: leftBracket === '[',
        max: b,
        maxInclusive: rightBracket === ']'
      }];
    }
  }

  // Exact number: "25"
  const exactMatch = text.match(/^(-?\d+(?:\.\d+)?)$/);
  if (exactMatch) {
    const val = parseFloat(exactMatch[1]);
    if (!isNaN(val)) {
      return [{ min: val, minInclusive: true, max: val, maxInclusive: true }];
    }
  }

  return null;
}

/**
 * Checks if two numeric interval sets intersect.
 */
function numericIntervalsIntersect(
  listA: NumericInterval[], 
  listB: NumericInterval[]
): { intersects: boolean; overlapInterval?: NumericInterval; sampleValue?: number } {
  for (const a of listA) {
    for (const b of listB) {
      // Find intersection
      const maxMin = Math.max(a.min, b.min);
      const minMax = Math.min(a.max, b.max);

      let minInclusive = true;
      if (a.min === maxMin && !a.minInclusive) minInclusive = false;
      if (b.min === maxMin && !b.minInclusive) minInclusive = false;

      let maxInclusive = true;
      if (a.max === minMax && !a.maxInclusive) maxInclusive = false;
      if (b.max === minMax && !b.maxInclusive) maxInclusive = false;

      if (maxMin < minMax) {
        // Valid non-empty interval
        let sample = 0;
        if (maxMin === -Infinity && minMax === Infinity) sample = 0;
        else if (maxMin === -Infinity) sample = minMax - 1;
        else if (minMax === Infinity) sample = maxMin + 1;
        else sample = (maxMin + minMax) / 2;

        return {
          intersects: true,
          overlapInterval: { min: maxMin, minInclusive, max: minMax, maxInclusive },
          sampleValue: sample
        };
      } else if (maxMin === minMax && minInclusive && maxInclusive) {
        // Intersects at exact point
        return {
          intersects: true,
          overlapInterval: { min: maxMin, minInclusive: true, max: maxMin, maxInclusive: true },
          sampleValue: maxMin
        };
      }
    }
  }

  return { intersects: false };
}

/**
 * Checks whether condition A and condition B on the same input column intersect.
 */
export function conditionsIntersect(
  condA: string, 
  condB: string, 
  typeRef?: string
): { 
  intersects: boolean; 
  reason?: string; 
  sampleValue?: string; 
  isExactDuplicate?: boolean;
  isASubsetOfB?: boolean;
  isBSubsetOfA?: boolean;
} {
  const a = (condA || '').trim();
  const b = (condB || '').trim();

  // Wildcard '-' or empty matches everything
  const isWildcardA = !a || a === '-';
  const isWildcardB = !b || b === '-';

  if (isWildcardA && isWildcardB) {
    return { intersects: true, isExactDuplicate: true, isASubsetOfB: true, isBSubsetOfA: true, sampleValue: 'any' };
  }
  if (isWildcardA) {
    return { intersects: true, isBSubsetOfA: true, isASubsetOfB: false, sampleValue: b };
  }
  if (isWildcardB) {
    return { intersects: true, isASubsetOfB: true, isBSubsetOfA: false, sampleValue: a };
  }

  // Exact literal text match
  if (a === b) {
    return { intersects: true, isExactDuplicate: true, isASubsetOfB: true, isBSubsetOfA: true, sampleValue: a };
  }

  // Boolean evaluation
  const isBoolA = a.toLowerCase() === 'true' || a.toLowerCase() === 'false';
  const isBoolB = b.toLowerCase() === 'true' || b.toLowerCase() === 'false';
  if (isBoolA && isBoolB) {
    const match = a.toLowerCase() === b.toLowerCase();
    return {
      intersects: match,
      isExactDuplicate: match,
      isASubsetOfB: match,
      isBSubsetOfA: match,
      sampleValue: match ? a : undefined
    };
  }

  // Try numeric interval analysis if column is numeric or conditions look numeric
  const numericListA = parseNumericCondition(a);
  const numericListB = parseNumericCondition(b);
  if (numericListA && numericListB) {
    const numIntersect = numericIntervalsIntersect(numericListA, numericListB);
    if (numIntersect.intersects) {
      return {
        intersects: true,
        isExactDuplicate: false,
        sampleValue: numIntersect.sampleValue !== undefined ? String(numIntersect.sampleValue) : undefined,
        reason: `Numeric overlap in range [${numIntersect.overlapInterval?.min}..${numIntersect.overlapInterval?.max}]`
      };
    } else {
      return { intersects: false };
    }
  }

  // String literals or list of literals: e.g. "Asia", "Europe"
  const extractItems = (val: string): string[] => {
    // If has commas, split by comma respecting quotes
    if (val.includes(',')) {
      return val.split(',').map(s => s.trim().replace(/^"|"$/g, ''));
    }
    return [val.trim().replace(/^"|"$/g, '')];
  };

  const itemsA = extractItems(a);
  const itemsB = extractItems(b);

  const common = itemsA.filter(item => itemsB.includes(item));
  if (common.length > 0) {
    const isExact = itemsA.length === itemsB.length && common.length === itemsA.length;
    const isASubset = itemsA.every(item => itemsB.includes(item));
    const isBSubset = itemsB.every(item => itemsA.includes(item));
    return {
      intersects: true,
      isExactDuplicate: isExact,
      isASubsetOfB: isASubset,
      isBSubsetOfA: isBSubset,
      sampleValue: `"${common[0]}"`,
      reason: `Shared value ${common.map(c => `"${c}"`).join(', ')}`
    };
  }

  // Check negations: e.g. not("Asia") vs "Europe"
  if (a.startsWith('not(') && a.endsWith(')')) {
    const negated = a.slice(4, -1).trim().replace(/^"|"$/g, '');
    if (!itemsB.includes(negated)) {
      return { intersects: true, sampleValue: itemsB[0] ? `"${itemsB[0]}"` : 'other' };
    }
  }
  if (b.startsWith('not(') && b.endsWith(')')) {
    const negated = b.slice(4, -1).trim().replace(/^"|"$/g, '');
    if (!itemsA.includes(negated)) {
      return { intersects: true, sampleValue: itemsA[0] ? `"${itemsA[0]}"` : 'other' };
    }
  }

  // Otherwise disjoint
  return { intersects: false };
}

// --------------------------------------------------------------------------
// MAIN DECISION TABLE CONFLICT & GAP ANALYZER
// --------------------------------------------------------------------------

export function analyzeDecisionTable(table: DmnDecisionTableDef): TableAnalysisResult {
  const issues: RuleIssue[] = [];
  const rules = table.rules;
  const hitPolicy = table.hitPolicy;

  // 1. Check for Empty Cells / Incomplete Rules
  rules.forEach((rule) => {
    rule.inputs.forEach((inputCell, colIdx) => {
      // Empty input string (not '-')
      if (inputCell.trim() === '') {
        const inputDef = table.inputs[colIdx];
        const colLabel = inputDef?.label || `Input ${colIdx + 1}`;
        issues.push({
          id: `empty-input-${rule.id}-${colIdx}`,
          decisionId: table.decisionId,
          decisionName: table.decisionName,
          tableId: table.id,
          type: 'empty_cell',
          severity: 'warning',
          title: `Empty condition in Rule #${rule.ruleNumber}`,
          message: `Rule #${rule.ruleNumber} has an empty input cell for "${colLabel}". Use "-" for wildcard or provide a condition.`,
          ruleIndices: [rule.ruleNumber],
          ruleIds: [rule.id],
          affectedColumns: [colIdx],
          suggestions: [
            {
              id: `fix-empty-wildcard-${rule.id}-${colIdx}`,
              title: 'Use wildcard "-" (Match Any)',
              description: `Set condition cell to "-" so Rule #${rule.ruleNumber} explicitly matches all values.`,
              badgeLabel: 'Set Wildcard',
              actionType: 'set_cell_value',
              payload: {
                ruleId: rule.id,
                ruleIndex: rule.ruleNumber,
                columnIndex: colIdx,
                columnId: inputDef?.id,
                columnLabel: colLabel,
                newCellText: '-'
              }
            }
          ]
        });
      }
    });

    rule.outputs.forEach((outputCell, colIdx) => {
      if (outputCell.trim() === '') {
        const outDef = table.outputs[colIdx];
        const colLabel = outDef?.label || outDef?.name || `Output ${colIdx + 1}`;
        issues.push({
          id: `empty-output-${rule.id}-${colIdx}`,
          decisionId: table.decisionId,
          decisionName: table.decisionName,
          tableId: table.id,
          type: 'empty_cell',
          severity: 'warning',
          title: `Empty output result in Rule #${rule.ruleNumber}`,
          message: `Rule #${rule.ruleNumber} defines no return value for "${colLabel}".`,
          ruleIndices: [rule.ruleNumber],
          ruleIds: [rule.id],
          suggestions: [
            {
              id: `fix-empty-output-null-${rule.id}-${colIdx}`,
              title: 'Set output to "-" (No Value / null)',
              description: `Explicitly indicate no output is generated.`,
              badgeLabel: 'Set Null',
              actionType: 'set_cell_value',
              payload: {
                ruleId: rule.id,
                ruleIndex: rule.ruleNumber,
                columnIndex: table.inputs.length + colIdx,
                newCellText: '-'
              }
            }
          ]
        });
      }
    });
  });

  // 2. Check for Pairwise Overlaps, Conflicts, and Shadows
  for (let i = 0; i < rules.length; i++) {
    const ruleA = rules[i];

    for (let j = i + 1; j < rules.length; j++) {
      const ruleB = rules[j];

      // Check if all input columns intersect
      let allColumnsIntersect = true;
      let allInputsIdentical = true;
      let ruleBIsStrictSubset = true;
      const sampleInputs: Record<string, any> = {};
      const intersectingColSummaries: string[] = [];

      for (let colIdx = 0; colIdx < table.inputs.length; colIdx++) {
        const inputDef = table.inputs[colIdx];
        const cellA = ruleA.inputs[colIdx] || '';
        const cellB = ruleB.inputs[colIdx] || '';

        const inter = conditionsIntersect(cellA, cellB, inputDef?.typeRef);
        if (!inter.intersects) {
          allColumnsIntersect = false;
          break;
        }

        if (!inter.isExactDuplicate) {
          allInputsIdentical = false;
        }
        if (!inter.isASubsetOfB && !inter.isBSubsetOfA) {
          ruleBIsStrictSubset = false;
        } else if (!inter.isBSubsetOfA) {
          ruleBIsStrictSubset = false;
        }

        sampleInputs[inputDef?.expression || inputDef?.label || `Input_${colIdx + 1}`] = inter.sampleValue || cellA || cellB;
        if (cellA !== cellB) {
          intersectingColSummaries.push(`${inputDef?.label || `Col ${colIdx + 1}`}: "${cellA}" vs "${cellB}"`);
        }
      }

      if (!allColumnsIntersect) continue;

      // Both rules can trigger on the same input payload!
      // Compare output entries
      let outputsIdentical = true;
      const divergingOutputs: { columnName: string; outputA: string; outputB: string }[] = [];

      for (let outIdx = 0; outIdx < table.outputs.length; outIdx++) {
        const outDef = table.outputs[outIdx];
        const outA = (ruleA.outputs[outIdx] || '').trim();
        const outB = (ruleB.outputs[outIdx] || '').trim();
        if (outA !== outB) {
          outputsIdentical = false;
          divergingOutputs.push({
            columnName: outDef?.label || outDef?.name || `Output ${outIdx + 1}`,
            outputA: outA,
            outputB: outB
          });
        }
      }

      // CASE A: Identical Duplicates (Same conditions, same outputs)
      if (allInputsIdentical && outputsIdentical) {
        issues.push({
          id: `duplicate-${ruleA.id}-${ruleB.id}`,
          decisionId: table.decisionId,
          decisionName: table.decisionName,
          tableId: table.id,
          type: 'overlap',
          severity: 'warning',
          title: `Identical Duplicate Rules: #${ruleA.ruleNumber} and #${ruleB.ruleNumber}`,
          message: `Rule #${ruleA.ruleNumber} and Rule #${ruleB.ruleNumber} have exactly identical conditions and identical outputs. Rule #${ruleB.ruleNumber} is completely redundant.`,
          ruleIndices: [ruleA.ruleNumber, ruleB.ruleNumber],
          ruleIds: [ruleA.id, ruleB.id],
          overlapDetails: {
            sampleInput: sampleInputs,
            overlappingConditionSummary: 'All input criteria match identically.'
          },
          suggestions: [
            {
              id: `delete-duplicate-${ruleB.id}`,
              title: `Delete redundant Rule #${ruleB.ruleNumber}`,
              description: `Safely delete Rule #${ruleB.ruleNumber} from the decision table to clean up redundant logic.`,
              badgeLabel: `Delete Rule #${ruleB.ruleNumber}`,
              actionType: 'delete_rule',
              payload: {
                ruleId: ruleB.id,
                ruleIndex: ruleB.ruleNumber
              }
            }
          ]
        });
        continue;
      }

      // CASE B: Contradiction / Conflict (Overlapping inputs, DIFFERENT outputs)
      // Under FIRST hit policy, if earlier rule A completely covers rule B, let Case C report it as 'shadowed'.
      if (!outputsIdentical && !(hitPolicy === 'FIRST' && (ruleBIsStrictSubset || allInputsIdentical))) {
        const isHardConflict = hitPolicy === 'UNIQUE' || hitPolicy === 'ANY';
        const severity: RuleIssueSeverity = isHardConflict ? 'error' : 'warning';
        
        const divergeSummary = divergingOutputs.map(d => 
          `${d.columnName}: R#${ruleA.ruleNumber} gives ${d.outputA || '(none)'} vs R#${ruleB.ruleNumber} gives ${d.outputB || '(none)'}`
        ).join('; ');

        const suggestions: RuleResolutionSuggestion[] = [
          // 1. Harmonize outputs: Set B's output to match A
          {
            id: `harmonize-b-to-a-${ruleA.id}-${ruleB.id}`,
            title: `Harmonize Output: Set Rule #${ruleB.ruleNumber} to match Rule #${ruleA.ruleNumber}`,
            description: `Align output of Rule #${ruleB.ruleNumber} to "${ruleA.outputs.join(', ')}".`,
            badgeLabel: `Align to R#${ruleA.ruleNumber}`,
            actionType: 'harmonize_outputs',
            payload: {
              ruleId: ruleB.id,
              ruleIndex: ruleB.ruleNumber,
              newOutputs: [...ruleA.outputs]
            }
          },
          // 2. Harmonize outputs: Set A's output to match B
          {
            id: `harmonize-a-to-b-${ruleA.id}-${ruleB.id}`,
            title: `Harmonize Output: Set Rule #${ruleA.ruleNumber} to match Rule #${ruleB.ruleNumber}`,
            description: `Align output of Rule #${ruleA.ruleNumber} to "${ruleB.outputs.join(', ')}".`,
            badgeLabel: `Align to R#${ruleB.ruleNumber}`,
            actionType: 'harmonize_outputs',
            payload: {
              ruleId: ruleA.id,
              ruleIndex: ruleA.ruleNumber,
              newOutputs: [...ruleB.outputs]
            }
          }
        ];

        // 3. If hit policy is UNIQUE, suggest switching to FIRST or COLLECT
        if (hitPolicy === 'UNIQUE') {
          suggestions.push({
            id: `switch-policy-first-${table.id}`,
            title: 'Switch Hit Policy to FIRST (Order-dependent priority)',
            description: `Allows Rule #${ruleA.ruleNumber} to take precedence over Rule #${ruleB.ruleNumber} without error.`,
            badgeLabel: 'Switch to FIRST',
            actionType: 'change_hit_policy',
            payload: {
              newHitPolicy: 'FIRST'
            }
          });
          suggestions.push({
            id: `switch-policy-collect-${table.id}`,
            title: 'Switch Hit Policy to COLLECT (Multi-rule output)',
            description: `Allows both rules to match and return all outputs simultaneously.`,
            badgeLabel: 'Switch to COLLECT',
            actionType: 'change_hit_policy',
            payload: {
              newHitPolicy: 'COLLECT'
            }
          });
        }

        // 4. Delete conflicting duplicate
        suggestions.push({
          id: `delete-conflict-b-${ruleB.id}`,
          title: `Delete conflicting Rule #${ruleB.ruleNumber}`,
          description: `Removes Rule #${ruleB.ruleNumber} so only Rule #${ruleA.ruleNumber} applies.`,
          badgeLabel: `Delete R#${ruleB.ruleNumber}`,
          actionType: 'delete_rule',
          payload: {
            ruleId: ruleB.id,
            ruleIndex: ruleB.ruleNumber
          }
        });

        issues.push({
          id: `conflict-${ruleA.id}-${ruleB.id}`,
          decisionId: table.decisionId,
          decisionName: table.decisionName,
          tableId: table.id,
          type: 'conflict',
          severity,
          title: `Logic Conflict: Rule #${ruleA.ruleNumber} vs Rule #${ruleB.ruleNumber}`,
          message: isHardConflict 
            ? `Rules #${ruleA.ruleNumber} and #${ruleB.ruleNumber} have overlapping conditions but contradict each other with different outputs (${divergeSummary}). Under ${hitPolicy} hit policy, this causes evaluation failure.`
            : `Rules #${ruleA.ruleNumber} and #${ruleB.ruleNumber} overlap and specify different outputs (${divergeSummary}).`,
          ruleIndices: [ruleA.ruleNumber, ruleB.ruleNumber],
          ruleIds: [ruleA.id, ruleB.id],
          overlapDetails: {
            sampleInput: sampleInputs,
            overlappingConditionSummary: intersectingColSummaries.join(', ') || 'Inputs collide on overlapping values.',
            divergingOutputs
          },
          suggestions
        });
        continue;
      }

      // CASE C: Shadowed Rule under FIRST hit policy
      // Rule A is placed before Rule B, and Rule A completely covers Rule B (Rule B is a subset of A)
      if (hitPolicy === 'FIRST' && (ruleBIsStrictSubset || allInputsIdentical)) {
        issues.push({
          id: `shadowed-${ruleA.id}-${ruleB.id}`,
          decisionId: table.decisionId,
          decisionName: table.decisionName,
          tableId: table.id,
          type: 'shadowed',
          severity: 'warning',
          title: `Unreachable / Shadowed Rule: Rule #${ruleB.ruleNumber}`,
          message: `Rule #${ruleA.ruleNumber} has broader or identical conditions placed earlier in the table. Under FIRST hit policy, Rule #${ruleA.ruleNumber} will always match first, making Rule #${ruleB.ruleNumber} unreachable (dead logic).`,
          ruleIndices: [ruleA.ruleNumber, ruleB.ruleNumber],
          ruleIds: [ruleA.id, ruleB.id],
          overlapDetails: {
            sampleInput: sampleInputs,
            overlappingConditionSummary: `Rule #${ruleB.ruleNumber} is completely covered by Rule #${ruleA.ruleNumber}.`
          },
          suggestions: [
            {
              id: `reorder-shadowed-${ruleB.id}-${ruleA.id}`,
              title: `Move specific Rule #${ruleB.ruleNumber} before general Rule #${ruleA.ruleNumber}`,
              description: `Places the more specific condition first so it can be evaluated before the broad rule.`,
              badgeLabel: `Move R#${ruleB.ruleNumber} up`,
              actionType: 'reorder_rules',
              payload: {
                swapRuleIndices: [ruleA.ruleNumber, ruleB.ruleNumber],
                ruleId: ruleB.id,
                otherRuleId: ruleA.id
              }
            },
            {
              id: `delete-shadowed-${ruleB.id}`,
              title: `Delete dead Rule #${ruleB.ruleNumber}`,
              description: `Removes Rule #${ruleB.ruleNumber} since it can never fire.`,
              badgeLabel: `Delete Dead Rule`,
              actionType: 'delete_rule',
              payload: {
                ruleId: ruleB.id,
                ruleIndex: ruleB.ruleNumber
              }
            }
          ]
        });
        continue;
      }

      // CASE D: Overlap with identical outputs (Partial Redundancy)
      issues.push({
        id: `overlap-${ruleA.id}-${ruleB.id}`,
        decisionId: table.decisionId,
        decisionName: table.decisionName,
        tableId: table.id,
        type: 'overlap',
        severity: 'info',
        title: `Overlapping Rules: #${ruleA.ruleNumber} and #${ruleB.ruleNumber}`,
        message: `Rules #${ruleA.ruleNumber} and #${ruleB.ruleNumber} share overlapping input conditions on some values (${intersectingColSummaries.join(', ') || 'overlapping domains'}).`,
        ruleIndices: [ruleA.ruleNumber, ruleB.ruleNumber],
        ruleIds: [ruleA.id, ruleB.id],
        overlapDetails: {
          sampleInput: sampleInputs,
          overlappingConditionSummary: intersectingColSummaries.join(', ') || 'Shared input condition domain'
        },
        suggestions: [
          {
            id: `delete-overlap-b-${ruleB.id}`,
            title: `Remove overlapping Rule #${ruleB.ruleNumber}`,
            description: `Simplify the table by eliminating Rule #${ruleB.ruleNumber}.`,
            badgeLabel: `Delete R#${ruleB.ruleNumber}`,
            actionType: 'delete_rule',
            payload: {
              ruleId: ruleB.id,
              ruleIndex: ruleB.ruleNumber
            }
          }
        ]
      });
    }
  }

  // 3. Check for Logic Gaps: Missing Default / Catch-All Rule
  // If table has at least 2 rules, none of which is a catch-all (all inputs are '-')
  const hasCatchAll = rules.some(r => r.inputs.length > 0 && r.inputs.every(c => !c || c === '-'));
  if (!hasCatchAll && rules.length >= 2 && (hitPolicy === 'FIRST' || hitPolicy === 'UNIQUE')) {
    const defaultInputs = table.inputs.map(() => '-');
    const defaultOutputs = table.outputs.map((out, idx) => {
      // Pick a reasonable fallback value based on other rules or type
      const otherVals = rules.map(r => r.outputs[idx]).filter(Boolean);
      return otherVals[0] || (out.typeRef === 'boolean' ? 'false' : '"Standard"');
    });

    issues.push({
      id: `gap-missing-fallback-${table.id}`,
      decisionId: table.decisionId,
      decisionName: table.decisionName,
      tableId: table.id,
      type: 'missing_fallback',
      severity: 'info',
      title: 'Missing Default Fallback Rule',
      message: `The decision table has no catch-all rule ("-"). If an incoming payload does not match any of the existing ${rules.length} rules, evaluation will result in NO_MATCH.`,
      ruleIndices: [],
      ruleIds: [],
      suggestions: [
        {
          id: `add-fallback-${table.id}`,
          title: 'Add Default Fallback Rule ("-")',
          description: 'Appends a default catch-all rule at the end of the table to safely handle unanticipated input values.',
          badgeLabel: 'Add Fallback Rule',
          actionType: 'add_fallback_rule',
          payload: {
            fallbackRule: {
              inputs: defaultInputs,
              outputs: defaultOutputs,
              description: 'Default fallback routing when no prior rule matches'
            }
          }
        }
      ]
    });
  }

  // Build rule-to-issue map for fast lookup in row renderers
  const ruleStatusMap: TableAnalysisResult['ruleStatusMap'] = {};
  issues.forEach(issue => {
    issue.ruleIndices.forEach(ruleNum => {
      if (!ruleStatusMap[ruleNum]) {
        ruleStatusMap[ruleNum] = {
          severity: issue.severity,
          issueTypes: [issue.type],
          primaryIssueId: issue.id,
          issues: [issue]
        };
      } else {
        const current = ruleStatusMap[ruleNum];
        if (!current.issueTypes.includes(issue.type)) {
          current.issueTypes.push(issue.type);
        }
        current.issues.push(issue);
        // Elevate severity if higher
        if (issue.severity === 'error') current.severity = 'error';
        else if (issue.severity === 'warning' && current.severity !== 'error') current.severity = 'warning';
      }
    });
  });

  const conflictsCount = issues.filter(i => i.type === 'conflict').length;
  const overlapsCount = issues.filter(i => i.type === 'overlap').length;
  const shadowsCount = issues.filter(i => i.type === 'shadowed').length;
  const gapsCount = issues.filter(i => i.type === 'missing_fallback' || i.type === 'range_gap' || i.type === 'empty_cell').length;

  return {
    decisionId: table.decisionId,
    decisionName: table.decisionName,
    hitPolicy: table.hitPolicy,
    totalRules: rules.length,
    hasErrors: issues.some(i => i.severity === 'error'),
    hasWarnings: issues.some(i => i.severity === 'warning'),
    issues,
    conflictsCount,
    overlapsCount,
    shadowsCount,
    gapsCount,
    ruleStatusMap
  };
}

// --------------------------------------------------------------------------
// AUTOMATED RESOLUTION EXECUTOR
// --------------------------------------------------------------------------

/**
 * Applies an automated resolution suggestion directly to a DMN XML string.
 * Returns the updated XML string.
 */
export function applyResolutionToXml(
  xml: string, 
  decisionId: string, 
  suggestion: RuleResolutionSuggestion
): { updatedXml: string; success: boolean; message: string } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');

    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      return { updatedXml: xml, success: false, message: 'Invalid XML document structure.' };
    }

    // Find the decision element
    const decisionEl = doc.querySelector(`decision[id="${decisionId}"]`) || doc.querySelector('decision');
    if (!decisionEl) {
      return { updatedXml: xml, success: false, message: `Decision "${decisionId}" not found in XML.` };
    }

    const tableEl = decisionEl.querySelector('decisionTable');
    if (!tableEl) {
      return { updatedXml: xml, success: false, message: 'Decision table not found in decision.' };
    }

    const { actionType, payload } = suggestion;

    if (actionType === 'delete_rule') {
      const ruleId = payload.ruleId;
      const ruleIndex = payload.ruleIndex;
      let targetRule = ruleId ? tableEl.querySelector(`rule[id="${ruleId}"]`) : null;
      if (!targetRule && ruleIndex !== undefined) {
        const allRules = Array.from(tableEl.querySelectorAll('rule'));
        targetRule = allRules[ruleIndex - 1] || null;
      }

      if (!targetRule) {
        return { updatedXml: xml, success: false, message: 'Target rule to delete was not found.' };
      }

      targetRule.remove();
      const serializer = new XMLSerializer();
      return {
        updatedXml: serializer.serializeToString(doc),
        success: true,
        message: `Successfully deleted Rule #${ruleIndex || ruleId}.`
      };
    }

    if (actionType === 'harmonize_outputs') {
      const ruleId = payload.ruleId;
      const newOutputs = payload.newOutputs || [];
      const targetRule = ruleId ? tableEl.querySelector(`rule[id="${ruleId}"]`) : null;

      if (!targetRule) {
        return { updatedXml: xml, success: false, message: 'Target rule for output harmonization not found.' };
      }

      const outputEntries = Array.from(targetRule.querySelectorAll('outputEntry'));
      newOutputs.forEach((val, idx) => {
        if (outputEntries[idx]) {
          let textEl = outputEntries[idx].querySelector('text') as Element | null;
          if (!textEl) {
            textEl = doc.createElement('text') as unknown as Element;
            outputEntries[idx].appendChild(textEl);
          }
          textEl.textContent = val;
        }
      });

      const serializer = new XMLSerializer();
      return {
        updatedXml: serializer.serializeToString(doc),
        success: true,
        message: `Harmonized outputs for Rule #${payload.ruleIndex || ruleId}.`
      };
    }

    if (actionType === 'change_hit_policy') {
      const newPolicy = payload.newHitPolicy || 'FIRST';
      tableEl.setAttribute('hitPolicy', newPolicy);

      const serializer = new XMLSerializer();
      return {
        updatedXml: serializer.serializeToString(doc),
        success: true,
        message: `Changed Hit Policy to ${newPolicy}.`
      };
    }

    if (actionType === 'reorder_rules') {
      const swap = payload.swapRuleIndices;
      const ruleIdA = payload.ruleId;
      const ruleIdB = payload.otherRuleId;

      const allRules = Array.from(tableEl.querySelectorAll('rule'));
      if (ruleIdA && ruleIdB) {
        const nodeA = tableEl.querySelector(`rule[id="${ruleIdA}"]`);
        const nodeB = tableEl.querySelector(`rule[id="${ruleIdB}"]`);
        if (nodeA && nodeB) {
          // Insert nodeA before nodeB
          nodeB.parentNode?.insertBefore(nodeA, nodeB);
          const serializer = new XMLSerializer();
          return {
            updatedXml: serializer.serializeToString(doc),
            success: true,
            message: `Reordered rules: moved specific rule before broad rule.`
          };
        }
      } else if (swap && allRules[swap[0] - 1] && allRules[swap[1] - 1]) {
        const nodeFirst = allRules[swap[0] - 1];
        const nodeSecond = allRules[swap[1] - 1];
        nodeFirst.parentNode?.insertBefore(nodeSecond, nodeFirst);
        const serializer = new XMLSerializer();
        return {
          updatedXml: serializer.serializeToString(doc),
          success: true,
          message: `Reordered rules #${swap[0]} and #${swap[1]}.`
        };
      }

      return { updatedXml: xml, success: false, message: 'Failed to reorder rules.' };
    }

    if (actionType === 'set_cell_value') {
      const ruleId = payload.ruleId;
      const colIdx = payload.columnIndex ?? 0;
      const newText = payload.newCellText ?? '-';

      const targetRule = ruleId ? tableEl.querySelector(`rule[id="${ruleId}"]`) : null;
      if (!targetRule) {
        return { updatedXml: xml, success: false, message: 'Target rule not found.' };
      }

      const inputEntries = Array.from(targetRule.querySelectorAll('inputEntry'));
      const outputEntries = Array.from(targetRule.querySelectorAll('outputEntry'));
      const allEntries = [...inputEntries, ...outputEntries];

      if (allEntries[colIdx]) {
        let textEl = allEntries[colIdx].querySelector('text') as Element | null;
        if (!textEl) {
          textEl = doc.createElement('text') as unknown as Element;
          allEntries[colIdx].appendChild(textEl);
        }
        textEl.textContent = newText;
        const serializer = new XMLSerializer();
        return {
          updatedXml: serializer.serializeToString(doc),
          success: true,
          message: `Set cell condition to "${newText}".`
        };
      }

      return { updatedXml: xml, success: false, message: 'Target cell not found in rule.' };
    }

    if (actionType === 'add_fallback_rule') {
      const fb = payload.fallbackRule;
      if (!fb) return { updatedXml: xml, success: false, message: 'Fallback rule definition missing.' };

      const newRuleId = `Rule_Fallback_${Date.now().toString().slice(-4)}`;
      const newRuleEl = doc.createElement('rule');
      newRuleEl.setAttribute('id', newRuleId);

      const descEl = doc.createElement('description');
      descEl.textContent = fb.description || 'Fallback Catch-All Rule';
      newRuleEl.appendChild(descEl);

      fb.inputs.forEach((inpVal, idx) => {
        const inEntry = doc.createElement('inputEntry');
        inEntry.setAttribute('id', `InFallback_${idx + 1}`);
        const t = doc.createElement('text') as unknown as Element;
        t.textContent = inpVal || '-';
        inEntry.appendChild(t);
        newRuleEl.appendChild(inEntry);
      });

      fb.outputs.forEach((outVal, idx) => {
        const outEntry = doc.createElement('outputEntry');
        outEntry.setAttribute('id', `OutFallback_${idx + 1}`);
        const t = doc.createElement('text') as unknown as Element;
        t.textContent = outVal || '-';
        outEntry.appendChild(t);
        newRuleEl.appendChild(outEntry);
      });

      tableEl.appendChild(newRuleEl);

      const serializer = new XMLSerializer();
      return {
        updatedXml: serializer.serializeToString(doc),
        success: true,
        message: 'Successfully added default fallback rule to the decision table.'
      };
    }

    return { updatedXml: xml, success: false, message: `Unsupported action type: ${actionType}` };
  } catch (err: unknown) {
    console.error('Error applying resolution to XML:', err);
    const msg = err instanceof Error ? err.message : 'Error updating XML.';
    return { updatedXml: xml, success: false, message: msg };
  }
}

/**
 * Directly append a newly generated DMN decision rule into the target Decision Table XML.
 */
export function addRuleToDecisionTableXml(
  xml: string,
  decisionId: string,
  ruleData: {
    description?: string;
    inputValues: string[];
    outputValues: string[];
  }
): { updatedXml: string; success: boolean; message: string; newRuleId: string } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');

    const decEl = doc.querySelector(`decision[id="${decisionId}"]`) || doc.querySelector('decision');
    if (!decEl) {
      return { updatedXml: xml, success: false, message: 'Decision element not found in XML.', newRuleId: '' };
    }

    const tableEl = decEl.querySelector('decisionTable');
    if (!tableEl) {
      return { updatedXml: xml, success: false, message: 'Decision table element not found in XML.', newRuleId: '' };
    }

    const newRuleId = `Rule_AI_${Date.now().toString().slice(-4)}`;
    const newRuleEl = doc.createElement('rule');
    newRuleEl.setAttribute('id', newRuleId);

    if (ruleData.description) {
      const descEl = doc.createElement('description');
      descEl.textContent = ruleData.description;
      newRuleEl.appendChild(descEl);
    }

    ruleData.inputValues.forEach((val, idx) => {
      const inEntry = doc.createElement('inputEntry');
      inEntry.setAttribute('id', `InEntry_AI_${idx + 1}_${Date.now().toString().slice(-4)}`);
      const t = doc.createElement('text') as unknown as Element;
      t.textContent = val || '-';
      inEntry.appendChild(t);
      newRuleEl.appendChild(inEntry);
    });

    ruleData.outputValues.forEach((val, idx) => {
      const outEntry = doc.createElement('outputEntry');
      outEntry.setAttribute('id', `OutEntry_AI_${idx + 1}_${Date.now().toString().slice(-4)}`);
      const t = doc.createElement('text') as unknown as Element;
      t.textContent = val || '""';
      outEntry.appendChild(t);
      newRuleEl.appendChild(outEntry);
    });

    tableEl.appendChild(newRuleEl);

    const serializer = new XMLSerializer();
    return {
      updatedXml: serializer.serializeToString(doc),
      success: true,
      message: `Successfully inserted AI-generated rule (${newRuleId}) into the decision table.`,
      newRuleId
    };
  } catch (err: unknown) {
    console.error('Error inserting rule into XML:', err);
    const msg = err instanceof Error ? err.message : 'Error inserting rule into XML.';
    return { updatedXml: xml, success: false, message: msg, newRuleId: '' };
  }
}

