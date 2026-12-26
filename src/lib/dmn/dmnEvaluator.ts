// DMN Decision Table Parser and FEEL Condition Evaluator Engine

export type DmnTypeRef = 'string' | 'number' | 'integer' | 'double' | 'long' | 'boolean' | 'date';

export type DmnHitPolicy = 'UNIQUE' | 'FIRST' | 'PRIORITY' | 'ANY' | 'RULE ORDER' | 'COLLECT';
export type DmnAggregation = 'SUM' | 'MIN' | 'MAX' | 'COUNT';

export interface DmnInputDef {
  id: string;
  label: string;
  expression: string;
  typeRef: DmnTypeRef;
  allowedValues: string[];
}

export interface DmnOutputDef {
  id: string;
  name: string;
  label: string;
  typeRef: string;
}

export interface DmnRuleDef {
  id: string;
  ruleNumber: number;
  description: string;
  inputs: string[]; // cell text condition per input column
  outputs: string[]; // cell text value per output column
}

export interface DmnDecisionTableDef {
  id: string;
  decisionId: string;
  decisionName: string;
  hitPolicy: DmnHitPolicy;
  aggregation?: DmnAggregation;
  inputs: DmnInputDef[];
  outputs: DmnOutputDef[];
  rules: DmnRuleDef[];
}

export interface ConditionEvaluation {
  inputIndex: number;
  inputLabel: string;
  inputValue: any;
  conditionText: string;
  passed: boolean;
  reason?: string;
}

export interface RuleEvaluationResult {
  rule: DmnRuleDef;
  passed: boolean;
  conditions: ConditionEvaluation[];
  outputs: Record<string, any>;
}

export interface DmnEvaluationSummary {
  decisionTable: DmnDecisionTableDef;
  matchedRules: RuleEvaluationResult[];
  evaluatedRules: RuleEvaluationResult[];
  calculatedOutputs: Record<string, any>;
  executionTimeMs: number;
  status: 'SUCCESS' | 'NO_MATCH' | 'UNIQUE_VIOLATION' | 'ERROR';
  errorMessage?: string;
}

/**
 * Parses all decision tables from a DMN 1.1 / 1.2 / 1.3 XML document.
 */
export function parseDmnDecisionTables(xml: string): DmnDecisionTableDef[] {
  if (!xml || !xml.trim()) return [];

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    
    // Check for parse error
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      console.warn('DMN XML parse error:', parseError.textContent);
      return [];
    }

    const decisionNodes = Array.from(doc.querySelectorAll('decision'));
    const decisionTables: DmnDecisionTableDef[] = [];

    decisionNodes.forEach(decisionNode => {
      const decisionId = decisionNode.getAttribute('id') || 'decision';
      const decisionName = decisionNode.getAttribute('name') || decisionId;
      const tableNode = decisionNode.querySelector('decisionTable');
      if (!tableNode) return;

      const rawHitPolicy = (tableNode.getAttribute('hitPolicy') || 'UNIQUE').toUpperCase().trim();
      let hitPolicy: DmnHitPolicy = 'UNIQUE';
      if (rawHitPolicy.includes('FIRST')) hitPolicy = 'FIRST';
      else if (rawHitPolicy.includes('COLLECT')) hitPolicy = 'COLLECT';
      else if (rawHitPolicy.includes('RULE') || rawHitPolicy.includes('ORDER')) hitPolicy = 'RULE ORDER';
      else if (rawHitPolicy.includes('PRIORITY')) hitPolicy = 'PRIORITY';
      else if (rawHitPolicy.includes('ANY')) hitPolicy = 'ANY';
      else hitPolicy = 'UNIQUE';

      const rawAggregation = (tableNode.getAttribute('aggregation') || '').toUpperCase().trim();
      let aggregation: DmnAggregation | undefined;
      if (rawAggregation === 'SUM') aggregation = 'SUM';
      else if (rawAggregation === 'MIN') aggregation = 'MIN';
      else if (rawAggregation === 'MAX') aggregation = 'MAX';
      else if (rawAggregation === 'COUNT') aggregation = 'COUNT';

      // Parse Inputs
      const inputNodes = Array.from(tableNode.querySelectorAll(':scope > input'));
      const inputs: DmnInputDef[] = inputNodes.map((inp, idx) => {
        const id = inp.getAttribute('id') || `input_${idx}`;
        const exprNode = inp.querySelector('inputExpression');
        const exprText = exprNode?.querySelector('text')?.textContent?.trim() || '';
        const rawLabel = inp.getAttribute('label')?.trim() || exprText || `Input ${idx + 1}`;
        const rawType = (exprNode?.getAttribute('typeRef') || 'string').toLowerCase().trim();
        
        let typeRef: DmnTypeRef = 'string';
        if (rawType.includes('int')) typeRef = 'integer';
        else if (rawType.includes('double') || rawType.includes('num') || rawType.includes('float')) typeRef = 'number';
        else if (rawType.includes('bool')) typeRef = 'boolean';
        else if (rawType.includes('date')) typeRef = 'date';

        return {
          id,
          label: rawLabel,
          expression: exprText || rawLabel,
          typeRef,
          allowedValues: []
        };
      });

      // Parse Outputs
      const outputNodes = Array.from(tableNode.querySelectorAll(':scope > output'));
      const outputs: DmnOutputDef[] = outputNodes.map((out, idx) => {
        const id = out.getAttribute('id') || `output_${idx}`;
        const name = out.getAttribute('name') || '';
        const label = out.getAttribute('label') || name || `Output ${idx + 1}`;
        const typeRef = out.getAttribute('typeRef') || 'string';
        return { id, name, label, typeRef };
      });

      // Parse Rules
      const ruleNodes = Array.from(tableNode.querySelectorAll(':scope > rule'));
      const rules: DmnRuleDef[] = ruleNodes.map((ruleNode, idx) => {
        const id = ruleNode.getAttribute('id') || `rule_${idx + 1}`;
        const descNode = ruleNode.querySelector('description');
        const description = descNode?.textContent?.trim() || '';

        const inputEntryNodes = Array.from(ruleNode.querySelectorAll(':scope > inputEntry > text'));
        const inputTexts = inputEntryNodes.map(t => t.textContent?.trim() || '');

        const outputEntryNodes = Array.from(ruleNode.querySelectorAll(':scope > outputEntry > text'));
        const outputTexts = outputEntryNodes.map(t => t.textContent?.trim() || '');

        return {
          id,
          ruleNumber: idx + 1,
          description,
          inputs: inputTexts,
          outputs: outputTexts
        };
      });

      // Collect allowed/common discrete string values from rules for quick-pick UI
      inputs.forEach((inp, colIdx) => {
        const valueSet = new Set<string>();
        rules.forEach(r => {
          const cell = r.inputs[colIdx];
          if (!cell || cell === '-' || cell === '""') return;
          // Extract quoted literals e.g. "Asia", "Europe"
          const matches = cell.match(/"([^"]+)"/g);
          if (matches) {
            matches.forEach(m => valueSet.add(m.replace(/^"|"$/g, '')));
          } else if (inp.typeRef === 'string' && !cell.includes('<') && !cell.includes('>') && !cell.includes('..')) {
            valueSet.add(cell.trim());
          }
        });
        inp.allowedValues = Array.from(valueSet);
      });

      decisionTables.push({
        id: tableNode.getAttribute('id') || `table_${decisionId}`,
        decisionId,
        decisionName,
        hitPolicy,
        aggregation,
        inputs,
        outputs,
        rules
      });
    });

    return decisionTables;
  } catch (err) {
    console.error('Error parsing DMN XML:', err);
    return [];
  }
}

/**
 * Splits comma-separated FEEL list of values safely (respecting quoted strings).
 * Example: '"20DC", "40DC", "40HC"' => ['"20DC"', '"40DC"', '"40HC"']
 */
function splitFeelList(expr: string): string[] {
  const results: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < expr.length; i++) {
    const char = expr[i];
    if ((char === '"' || char === "'") && (i === 0 || expr[i - 1] !== '\\')) {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = char;
      } else if (char === quoteChar) {
        inQuotes = false;
      }
      current += char;
    } else if (char === ',' && !inQuotes) {
      if (current.trim()) results.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) results.push(current.trim());
  return results;
}

/**
 * Strips quotes from a string value.
 */
function stripQuotes(str: string): string {
  if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
    return str.slice(1, -1);
  }
  return str;
}

/**
 * Checks a single atomic condition (e.g. "<= 30", "[10..50]", '"Asia"', 'true')
 */
function evaluateSingleFeelCondition(val: any, cond: string, typeRef: DmnTypeRef): boolean {
  cond = cond.trim();
  if (cond === '' || cond === '-') return true;

  // Boolean check
  if (cond === 'true' || cond === 'false') {
    const boolVal = val === true || val === 'true';
    const expected = cond === 'true';
    return boolVal === expected;
  }

  // Not operator check e.g. not("Air", "Sea") or not(< 50)
  if (cond.startsWith('not(') && cond.endsWith(')')) {
    const inner = cond.slice(4, -1).trim();
    const subConds = splitFeelList(inner);
    const anyMatches = subConds.some(sc => evaluateSingleFeelCondition(val, sc, typeRef));
    return !anyMatches;
  }

  // Range check e.g. [10..50], (10..50], ]10..50[, [10..50)
  const rangeMatch = cond.match(/^([\[\(])\s*([0-9.-]+)\s*\.\.\s*([0-9.-]+)\s*([\]\)])$/);
  if (rangeMatch) {
    const startOpen = rangeMatch[1] === '(';
    const startVal = parseFloat(rangeMatch[2]);
    const endVal = parseFloat(rangeMatch[3]);
    const endOpen = rangeMatch[4] === ')';
    const numVal = parseFloat(val);

    if (isNaN(numVal)) return false;
    const startPassed = startOpen ? numVal > startVal : numVal >= startVal;
    const endPassed = endOpen ? numVal < endVal : numVal <= endVal;
    return startPassed && endPassed;
  }

  // Numeric comparisons: <, <=, >, >=, !=, =
  if (cond.startsWith('<=')) {
    const limit = parseFloat(cond.slice(2).trim());
    return parseFloat(val) <= limit;
  }
  if (cond.startsWith('>=')) {
    const limit = parseFloat(cond.slice(2).trim());
    return parseFloat(val) >= limit;
  }
  if (cond.startsWith('<')) {
    const limit = parseFloat(cond.slice(1).trim());
    return parseFloat(val) < limit;
  }
  if (cond.startsWith('>')) {
    const limit = parseFloat(cond.slice(1).trim());
    return parseFloat(val) > limit;
  }
  if (cond.startsWith('!=')) {
    const limit = cond.slice(2).trim();
    return stripQuotes(String(val)).toLowerCase() !== stripQuotes(limit).toLowerCase();
  }
  if (cond.startsWith('=')) {
    const target = cond.slice(1).trim();
    return evaluateSingleFeelCondition(val, target, typeRef);
  }

  // Exact number
  if (typeRef === 'number' || typeRef === 'integer' || typeRef === 'double') {
    const parsedNum = parseFloat(cond);
    if (!isNaN(parsedNum)) {
      return parseFloat(val) === parsedNum;
    }
  }

  // String equality check (case-insensitive and trimmed)
  const cleanCond = stripQuotes(cond).trim().toLowerCase();
  const cleanVal = stripQuotes(String(val ?? '')).trim().toLowerCase();
  return cleanVal === cleanCond;
}

/**
 * Evaluates an input value against an inputEntry cell expression.
 * Supports comma-separated disjunctions (e.g. '"20DC", "40DC"' or '< 10, > 50').
 */
export function evaluateInputCondition(
  inputValue: any,
  conditionText: string,
  typeRef: DmnTypeRef
): { passed: boolean; reason?: string } {
  const rawCond = (conditionText || '').trim();

  // If cell is empty or '-' (any), it always passes
  if (!rawCond || rawCond === '-') {
    return { passed: true, reason: 'Catch-all / Any (-)' };
  }

  // If input is undefined or empty string (and condition is not catch-all)
  if (inputValue === undefined || inputValue === null || inputValue === '') {
    return { passed: false, reason: 'Input value is empty' };
  }

  // Handle comma-separated alternatives (disjunctions)
  const conditions = splitFeelList(rawCond);
  const passed = conditions.some(c => evaluateSingleFeelCondition(inputValue, c, typeRef));

  return {
    passed,
    reason: passed 
      ? `Matched '${rawCond}'` 
      : `Value '${inputValue}' does not satisfy condition '${rawCond}'`
  };
}

/**
 * Evaluates the entire active DMN Decision Table against provided test inputs.
 */
export function evaluateDmnDecisionTable(
  table: DmnDecisionTableDef,
  inputValues: Record<string, any>
): DmnEvaluationSummary {
  const startTime = performance.now();

  const evaluatedRules: RuleEvaluationResult[] = [];
  const matchedRules: RuleEvaluationResult[] = [];

  for (const rule of table.rules) {
    let rulePassed = true;
    const conditionResults: ConditionEvaluation[] = [];

    table.inputs.forEach((inp, idx) => {
      const val = inputValues[inp.id] !== undefined ? inputValues[inp.id] : inputValues[inp.expression];
      const condText = rule.inputs[idx] ?? '-';
      const evalRes = evaluateInputCondition(val, condText, inp.typeRef);

      conditionResults.push({
        inputIndex: idx,
        inputLabel: inp.label,
        inputValue: val,
        conditionText: condText,
        passed: evalRes.passed,
        reason: evalRes.reason
      });

      if (!evalRes.passed) {
        rulePassed = false;
      }
    });

    // Compute outputs for this rule
    const ruleOutputs: Record<string, string | number | boolean> = {};
    table.outputs.forEach((out, idx) => {
      const outText = rule.outputs[idx] ?? '';
      const rawStripped = stripQuotes(outText);
      let cleanVal: string | number | boolean = rawStripped;
      if (out.typeRef === 'number' || out.typeRef === 'integer' || out.typeRef === 'double') {
        const parsed = parseFloat(rawStripped);
        if (!isNaN(parsed)) cleanVal = parsed;
      } else if (out.typeRef === 'boolean') {
        cleanVal = rawStripped === 'true';
      }
      ruleOutputs[out.label || out.name || out.id] = cleanVal;
    });

    const ruleEval: RuleEvaluationResult = {
      rule,
      passed: rulePassed,
      conditions: conditionResults,
      outputs: ruleOutputs
    };

    evaluatedRules.push(ruleEval);

    if (rulePassed) {
      matchedRules.push(ruleEval);
      // FIRST hit policy stops on first match
      if (table.hitPolicy === 'FIRST') {
        break;
      }
    }
  }

  const executionTimeMs = parseFloat((performance.now() - startTime).toFixed(2));

  // Determine final calculated outputs based on Hit Policy
  let calculatedOutputs: Record<string, any> = {};
  let status: DmnEvaluationSummary['status'] = 'SUCCESS';
  let errorMessage: string | undefined;

  if (matchedRules.length === 0) {
    status = 'NO_MATCH';
    calculatedOutputs = {};
  } else if (table.hitPolicy === 'FIRST') {
    calculatedOutputs = { ...matchedRules[0].outputs };
    status = 'SUCCESS';
  } else if (table.hitPolicy === 'UNIQUE') {
    if (matchedRules.length > 1) {
      status = 'UNIQUE_VIOLATION';
      errorMessage = `Hit Policy UNIQUE violation: ${matchedRules.length} rules matched simultaneously (${matchedRules.map(m => `Rule #${m.rule.ruleNumber}`).join(', ')})`;
      calculatedOutputs = { ...matchedRules[0].outputs };
    } else {
      calculatedOutputs = { ...matchedRules[0].outputs };
      status = 'SUCCESS';
    }
  } else if (table.hitPolicy === 'COLLECT') {
    if (table.aggregation === 'COUNT') {
      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        calculatedOutputs[key] = matchedRules.length;
      });
    } else if (table.aggregation === 'SUM') {
      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        let sum = 0;
        matchedRules.forEach(m => {
          const v = parseFloat(m.outputs[key]);
          if (!isNaN(v)) sum += v;
        });
        calculatedOutputs[key] = sum;
      });
    } else if (table.aggregation === 'MIN') {
      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        const vals = matchedRules.map(m => parseFloat(m.outputs[key])).filter(v => !isNaN(v));
        calculatedOutputs[key] = vals.length > 0 ? Math.min(...vals) : '-';
      });
    } else if (table.aggregation === 'MAX') {
      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        const vals = matchedRules.map(m => parseFloat(m.outputs[key])).filter(v => !isNaN(v));
        calculatedOutputs[key] = vals.length > 0 ? Math.max(...vals) : '-';
      });
    } else {
      // Collect list of rows
      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        calculatedOutputs[key] = matchedRules.map(m => m.outputs[key]);
      });
    }
    status = 'SUCCESS';
  } else if (table.hitPolicy === 'RULE ORDER') {
    // List of rows in rule order
    table.outputs.forEach(out => {
      const key = out.label || out.name || out.id;
      calculatedOutputs[key] = matchedRules.map(m => m.outputs[key]);
    });
    status = 'SUCCESS';
  } else {
    // ANY or default
    calculatedOutputs = { ...matchedRules[0].outputs };
    status = 'SUCCESS';
  }

  return {
    decisionTable: table,
    matchedRules,
    evaluatedRules,
    calculatedOutputs,
    executionTimeMs,
    status,
    errorMessage
  };
}

/**
 * Creates preset test data from a given rule row in the decision table.
 */
export function generatePresetFromRule(
  table: DmnDecisionTableDef,
  ruleIndex: number
): Record<string, any> {
  const rule = table.rules[ruleIndex];
  if (!rule) return {};

  const preset: Record<string, any> = {};

  table.inputs.forEach((inp, idx) => {
    const rawCond = (rule.inputs[idx] || '').trim();
    if (!rawCond || rawCond === '-') {
      // Default placeholder if catch-all
      if (inp.typeRef === 'boolean') preset[inp.id] = 'false';
      else if (inp.typeRef === 'number' || inp.typeRef === 'integer') preset[inp.id] = '25';
      else preset[inp.id] = inp.allowedValues[0] || 'Standard';
      return;
    }

    // Check for range [10..50] => take midpoint
    const rangeMatch = rawCond.match(/^([\[\(])\s*([0-9.-]+)\s*\.\.\s*([0-9.-]+)\s*([\]\)])$/);
    if (rangeMatch) {
      const min = parseFloat(rangeMatch[2]);
      const max = parseFloat(rangeMatch[3]);
      preset[inp.id] = String(Math.round((min + max) / 2));
      return;
    }

    // Numeric comparison
    if (rawCond.startsWith('<')) {
      const num = parseFloat(rawCond.replace(/[^0-9.-]/g, ''));
      preset[inp.id] = String(num - 1);
      return;
    }
    if (rawCond.startsWith('>')) {
      const num = parseFloat(rawCond.replace(/[^0-9.-]/g, ''));
      preset[inp.id] = String(num + 1);
      return;
    }

    // String or boolean
    if (rawCond === 'true' || rawCond === 'false') {
      preset[inp.id] = rawCond;
      return;
    }

    // Multiple strings '"20DC", "40DC"'
    const list = splitFeelList(rawCond);
    if (list.length > 0) {
      preset[inp.id] = stripQuotes(list[0]);
    } else {
      preset[inp.id] = stripQuotes(rawCond);
    }
  });

  return preset;
}
