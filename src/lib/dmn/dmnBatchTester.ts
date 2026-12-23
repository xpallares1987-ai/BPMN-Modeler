import { DmnDecisionTableDef, DmnEvaluationSummary, evaluateDmnDecisionTable, generatePresetFromRule } from './dmnEvaluator';

export interface BatchScenario {
  id: string;
  rowNumber: number;
  inputs: Record<string, string>;
  rawRow: Record<string, string>;
  expectedOutputs?: Record<string, string>;
  expectedRule?: string;
}

export interface OutputComparison {
  key: string;
  expected: string;
  actual: any;
  matches: boolean;
}

export interface BatchScenarioResult {
  scenario: BatchScenario;
  evaluation: DmnEvaluationSummary;
  matchedRuleNumbers: number[];
  calculatedOutputs: Record<string, any>;
  status: 'PASS' | 'FAIL' | 'VIOLATION';
  reasons: string[];
  outputComparisons: OutputComparison[];
}

export interface BatchSummaryReport {
  total: number;
  passed: number;
  failed: number;
  violations: number;
  passRate: number;
  executionTimeMs: number;
  results: BatchScenarioResult[];
}

/**
 * Robust CSV parser handling quotes, multiline values, and comma/semicolon/tab delimiters.
 */
export function parseCsv(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const trimmed = csvText.trim();
  if (!trimmed) return { headers: [], rows: [] };

  // Detect delimiter: check the first non-empty line
  const firstLine = trimmed.split(/\r?\n/)[0] || '';
  let delimiter = ',';
  if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = ';';
  } else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) {
    delimiter = '\t';
  }

  const rawRows: string[][] = [];
  let currentRow: string[] = [];
  let currentVal = '';
  let insideQuotes = false;

  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    const nextChar = trimmed[i + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentVal += '"';
        i++; // skip escaped quote
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === delimiter && !insideQuotes) {
      currentRow.push(currentVal.trim());
      currentVal = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      currentRow.push(currentVal.trim());
      if (currentRow.some(c => c.length > 0)) {
        rawRows.push(currentRow);
      }
      currentRow = [];
      currentVal = '';
    } else {
      currentVal += char;
    }
  }

  if (currentVal.length > 0 || currentRow.length > 0) {
    currentRow.push(currentVal.trim());
    if (currentRow.some(c => c.length > 0)) {
      rawRows.push(currentRow);
    }
  }

  if (rawRows.length === 0) return { headers: [], rows: [] };

  const headers = rawRows[0].map(h => h.replace(/^["']|["']$/g, '').trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < rawRows.length; r++) {
    const rowObj: Record<string, string> = {};
    const values = rawRows[r];
    headers.forEach((header, idx) => {
      let val = values[idx] !== undefined ? values[idx].trim() : '';
      if (val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1).replace(/""/g, '"').trim();
      }
      rowObj[header] = val;
    });
    rows.push(rowObj);
  }

  return { headers, rows };
}

/**
 * Normalizes text for case-insensitive and punctuation-free header matching
 */
function normalizeHeader(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Maps raw CSV rows into structured DMN batch scenarios based on the active table's inputs and outputs.
 */
export function mapCsvToBatchScenarios(
  table: DmnDecisionTableDef,
  csvText: string
): { scenarios: BatchScenario[]; mappedHeaders: string[]; unmatchedHeaders: string[] } {
  const { headers, rows } = parseCsv(csvText);
  if (headers.length === 0 || rows.length === 0) {
    return { scenarios: [], mappedHeaders: [], unmatchedHeaders: [] };
  }

  // Map each table input to header column(s)
  const inputColMap: Record<string, string> = {}; // input.id -> header
  const expectedOutputColMap: Record<string, string> = {}; // output.id/name -> header
  let expectedRuleCol: string | null = null;
  const mappedHeaders = new Set<string>();

  headers.forEach(header => {
    const norm = normalizeHeader(header);

    // Check for expected rule
    if (norm === 'expectedrule' || norm === 'expectedrulenumber' || norm === 'targetrule') {
      expectedRuleCol = header;
      mappedHeaders.add(header);
      return;
    }

    // Check if it's an expected output column
    let isOutput = false;
    for (const out of table.outputs) {
      const outLabelNorm = normalizeHeader(out.label || '');
      const outNameNorm = normalizeHeader(out.name || '');
      const outIdNorm = normalizeHeader(out.id || '');

      if (
        norm === `expected${outLabelNorm}` ||
        norm === `expected${outNameNorm}` ||
        norm === `expected${outIdNorm}` ||
        norm === `out${outLabelNorm}` ||
        norm === `target${outLabelNorm}`
      ) {
        expectedOutputColMap[out.label || out.name || out.id] = header;
        mappedHeaders.add(header);
        isOutput = true;
        break;
      }
    }

    if (isOutput) return;

    // Check if it matches an input
    for (const inp of table.inputs) {
      const inpLabelNorm = normalizeHeader(inp.label || '');
      const inpExprNorm = normalizeHeader(inp.expression || '');
      const inpIdNorm = normalizeHeader(inp.id || '');

      if (norm === inpLabelNorm || norm === inpExprNorm || norm === inpIdNorm) {
        inputColMap[inp.id] = header;
        mappedHeaders.add(header);
        return;
      }
    }

    // If still unmatched, check if it matches an output directly (if not already claimed as input)
    for (const out of table.outputs) {
      const outLabelNorm = normalizeHeader(out.label || '');
      const outNameNorm = normalizeHeader(out.name || '');
      if (norm === outLabelNorm || norm === outNameNorm) {
        expectedOutputColMap[out.label || out.name || out.id] = header;
        mappedHeaders.add(header);
        return;
      }
    }
  });

  const unmatchedHeaders = headers.filter(h => !mappedHeaders.has(h));

  const scenarios: BatchScenario[] = rows.map((row, idx) => {
    const inputs: Record<string, string> = {};

    table.inputs.forEach(inp => {
      const colHeader = inputColMap[inp.id];
      if (colHeader && row[colHeader] !== undefined) {
        inputs[inp.id] = row[colHeader];
      } else {
        // Fallback: search row keys
        const matchingKey = Object.keys(row).find(
          k => normalizeHeader(k) === normalizeHeader(inp.label) || normalizeHeader(k) === normalizeHeader(inp.expression)
        );
        inputs[inp.id] = matchingKey ? row[matchingKey] : '';
      }
    });

    const expectedOutputs: Record<string, string> = {};
    Object.entries(expectedOutputColMap).forEach(([outKey, colHeader]) => {
      if (row[colHeader] !== undefined && row[colHeader].trim() !== '') {
        expectedOutputs[outKey] = row[colHeader].trim();
      }
    });

    let expectedRule: string | undefined = undefined;
    if (expectedRuleCol && row[expectedRuleCol]) {
      expectedRule = row[expectedRuleCol].trim();
    }

    return {
      id: `scenario-${idx + 1}`,
      rowNumber: idx + 1,
      inputs,
      rawRow: row,
      expectedOutputs: Object.keys(expectedOutputs).length > 0 ? expectedOutputs : undefined,
      expectedRule
    };
  });

  return {
    scenarios,
    mappedHeaders: Array.from(mappedHeaders),
    unmatchedHeaders
  };
}

/**
 * Runs batch testing on a collection of scenarios against the DMN decision table.
 */
export function runBatchTests(table: DmnDecisionTableDef, scenarios: BatchScenario[]): BatchSummaryReport {
  const startTime = performance.now();
  let passedCount = 0;
  let failedCount = 0;
  let violationCount = 0;

  const results: BatchScenarioResult[] = scenarios.map(scenario => {
    const evalResult = evaluateDmnDecisionTable(table, scenario.inputs);
    const matchedRuleNumbers = evalResult.matchedRules.map(m => m.rule.ruleNumber);
    const reasons: string[] = [];
    const outputComparisons: OutputComparison[] = [];
    let isPass = true;

    // Check hit policy violation
    if (evalResult.status === 'UNIQUE_VIOLATION') {
      isPass = false;
      violationCount++;
      reasons.push(evalResult.errorMessage || 'Hit policy UNIQUE violation: multiple rules fired.');
    } else if (evalResult.status === 'NO_MATCH') {
      // If expected rule was specified as None or 0, that might be expected
      if (scenario.expectedRule && (scenario.expectedRule.toLowerCase() === 'none' || scenario.expectedRule === '0')) {
        reasons.push('No rule matched as expected.');
      } else {
        isPass = false;
        reasons.push('No rule matched the provided input values.');
      }
    }

    // Verify expected rule if specified
    if (scenario.expectedRule) {
      const expRuleNum = parseInt(scenario.expectedRule.replace(/[^0-9]/g, ''), 10);
      if (!isNaN(expRuleNum)) {
        if (!matchedRuleNumbers.includes(expRuleNum)) {
          isPass = false;
          reasons.push(`Expected Rule #${expRuleNum} to fire, but matched [${matchedRuleNumbers.length > 0 ? matchedRuleNumbers.join(', ') : 'none'}].`);
        } else {
          reasons.push(`Matched expected Rule #${expRuleNum}.`);
        }
      }
    }

    // Verify expected outputs if specified
    if (scenario.expectedOutputs && Object.keys(scenario.expectedOutputs).length > 0) {
      Object.entries(scenario.expectedOutputs).forEach(([key, expectedVal]) => {
        const actualVal = evalResult.calculatedOutputs[key];
        const actualStr = actualVal !== undefined && actualVal !== null ? String(actualVal).trim() : '';
        const expStr = expectedVal.trim();

        // Comparison logic (supporting number and boolean equivalence)
        let matches = false;
        if (actualStr.toLowerCase() === expStr.toLowerCase()) {
          matches = true;
        } else {
          const numAct = parseFloat(actualStr);
          const numExp = parseFloat(expStr);
          if (!isNaN(numAct) && !isNaN(numExp) && numAct === numExp) {
            matches = true;
          }
        }

        outputComparisons.push({
          key,
          expected: expStr,
          actual: actualVal,
          matches
        });

        if (!matches) {
          isPass = false;
          reasons.push(`Output '${key}' mismatch: expected "${expStr}", got "${actualStr}".`);
        }
      });
    } else if (evalResult.status === 'SUCCESS' && reasons.length === 0) {
      reasons.push(`Rule #${matchedRuleNumbers.join(', ')} satisfied successfully.`);
    }

    let status: 'PASS' | 'FAIL' | 'VIOLATION' = isPass ? 'PASS' : 'FAIL';
    if (evalResult.status === 'UNIQUE_VIOLATION') {
      status = 'VIOLATION';
    }

    if (status === 'PASS') {
      passedCount++;
    } else if (status === 'FAIL') {
      failedCount++;
    }

    return {
      scenario,
      evaluation: evalResult,
      matchedRuleNumbers,
      calculatedOutputs: evalResult.calculatedOutputs,
      status,
      reasons,
      outputComparisons
    };
  });

  const total = scenarios.length;
  const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
  const passRate = total > 0 ? Math.round((passedCount / total) * 1000) / 10 : 0;

  return {
    total,
    passed: passedCount,
    failed: failedCount,
    violations: violationCount,
    passRate,
    executionTimeMs,
    results
  };
}

/**
 * Generates ready-to-run batch scenarios from all rules in the active decision table.
 */
export function generateScenariosFromRules(table: DmnDecisionTableDef): BatchScenario[] {
  return table.rules.map((rule, idx) => {
    const preset = generatePresetFromRule(table, idx);
    const expectedOutputs: Record<string, string> = {};

    table.outputs.forEach(out => {
      const key = out.label || out.name || out.id;
      const rawOutVal = rule.outputs[key];
      if (rawOutVal !== undefined && rawOutVal !== '-') {
        expectedOutputs[key] = rawOutVal.replace(/^["']|["']$/g, '');
      }
    });

    const rawRow: Record<string, string> = {
      'Scenario': `Rule ${rule.ruleNumber} Validation`,
      'Expected Rule': String(rule.ruleNumber)
    };

    table.inputs.forEach(inp => {
      rawRow[inp.label] = preset[inp.id] || '';
    });

    Object.entries(expectedOutputs).forEach(([k, v]) => {
      rawRow[`Expected ${k}`] = v;
    });

    return {
      id: `rule-scenario-${idx + 1}`,
      rowNumber: idx + 1,
      inputs: preset,
      rawRow,
      expectedOutputs,
      expectedRule: String(rule.ruleNumber)
    };
  });
}

/**
 * Generates a downloadable CSV template based on the table's inputs and outputs.
 */
export function generateBatchTemplateCsv(
  table: DmnDecisionTableDef,
  includeSampleRows: boolean = true
): string {
  const headers: string[] = ['Scenario'];
  table.inputs.forEach(inp => {
    headers.push(inp.label || inp.expression || inp.id);
  });
  table.outputs.forEach(out => {
    headers.push(`Expected ${out.label || out.name || out.id}`);
  });
  headers.push('Expected Rule');

  const lines: string[] = [headers.map(h => `"${h.replace(/"/g, '""')}"`).join(',')];

  if (includeSampleRows && table.rules.length > 0) {
    const sampleRules = table.rules.slice(0, 3);
    sampleRules.forEach((rule, rIdx) => {
      const preset = generatePresetFromRule(table, rIdx);
      const row: string[] = [`Sample Scenario ${rIdx + 1}`];

      table.inputs.forEach(inp => {
        row.push(preset[inp.id] || '');
      });

      table.outputs.forEach(out => {
        const key = out.label || out.name || out.id;
        const val = rule.outputs[key] || '';
        row.push(val.replace(/^["']|["']$/g, ''));
      });

      row.push(String(rule.ruleNumber));
      lines.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','));
    });
  }

  return lines.join('\n');
}

/**
 * Exports batch summary results to a CSV format.
 */
export function exportBatchResultsToCsv(table: DmnDecisionTableDef, report: BatchSummaryReport): string {
  const headers = [
    'Row #',
    'Status',
    ...table.inputs.map(i => `Input: ${i.label}`),
    'Matched Rule(s)',
    ...table.outputs.map(o => `Output: ${o.label || o.name || o.id}`),
    ...table.outputs.map(o => `Expected: ${o.label || o.name || o.id}`),
    'Evaluation Details'
  ];

  const lines = [headers.map(h => `"${h.replace(/"/g, '""')}"`).join(',')];

  report.results.forEach(res => {
    const row: string[] = [
      String(res.scenario.rowNumber),
      res.status,
      ...table.inputs.map(i => res.scenario.inputs[i.id] || ''),
      res.matchedRuleNumbers.length > 0 ? res.matchedRuleNumbers.join(', ') : 'None',
      ...table.outputs.map(o => {
        const key = o.label || o.name || o.id;
        const val = res.calculatedOutputs[key];
        return val !== undefined ? (Array.isArray(val) ? val.join(';') : String(val)) : '';
      }),
      ...table.outputs.map(o => {
        const key = o.label || o.name || o.id;
        return res.scenario.expectedOutputs?.[key] || '';
      }),
      res.reasons.join(' | ')
    ];
    lines.push(row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','));
  });

  return lines.join('\n');
}
