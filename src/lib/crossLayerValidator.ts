/**
 * @fileoverview Cross-Layer Contract Validator for Camunda Form JSON ↔ DMN 1.3 XML ↔ BPMN 2.0 XML.
 *
 * Inspects live modeled artifacts to verify variable contracts, dropdown enum alignment,
 * Business Rule Task decision references, and BPMN gateway condition expressions.
 */

import { parseDmnDecisionTables } from './dmn/dmnEvaluator';

export type ContractIssueSeverity = 'error' | 'warning' | 'info' | 'pass';

export interface ContractIssue {
  id: string;
  severity: ContractIssueSeverity;
  scope: 'Form ↔ DMN' | 'DMN ↔ BPMN' | 'Form ↔ BPMN' | 'Schema';
  title: string;
  detail: string;
  suggestion: string;
  targetTab: 'form' | 'dmn' | 'bpmn';
}

export interface VariableContractBinding {
  variable: string;
  dmnTable: string;
  formFieldKey: string | null;
  formFieldLabel: string | null;
  matchType: 'exact' | 'semantic' | 'unbound';
  referencedInBpmn: boolean;
}

export interface CrossLayerValidationReport {
  score: number;
  formFieldCount: number;
  dmnTableCount: number;
  dmnInputCount: number;
  dmnOutputCount: number;
  bpmnTaskCount: number;
  bpmnGatewayCount: number;
  exactBindings: number;
  semanticBindings: number;
  unboundInputs: number;
  bindings: VariableContractBinding[];
  issues: ContractIssue[];
  evaluatedAt: number;
}

interface ExtractedFormField {
  key: string;
  label: string;
  type: string;
  options: string[];
}

const SEMANTIC_MARITIME_ALIASES: Record<string, string[]> = {
  pol: ['origin', 'originport', 'portofloading', 'polcode', 'loadport', 'departureport'],
  pod: ['destination', 'destinationport', 'portofdischarge', 'podcode', 'dischargeport', 'arrivalport'],
  containertype: ['containersize', 'equipmenttype', 'container', 'boxtype', 'fcltype'],
  cargovolumecbm: ['volume', 'volumecbm', 'cbm', 'shipmentvolume'],
  cargoweightkg: ['weight', 'grossweight', 'grossweightkg', 'weightkg', 'cargoweight'],
  ishazardous: ['hazardous', 'hazmat', 'isdg', 'dangerousgoods', 'imdg'],
  incoterm: ['incoterms', 'incoterm2020', 'tradeterm'],
  priority: ['prioritylevel', 'servicelevel', 'urgency', 'transitpriority'],
  hscode: ['tariffcode', 'harmonizedcode', 'commoditycode'],
  commercialinvoiceusd: ['cargovalue', 'declaredvalue', 'invoicevalue', 'declaredcargovalueusd'],
};

function normalizeKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function areSemanticallyMatched(a: string, b: string): boolean {
  const na = normalizeKey(a);
  const nb = normalizeKey(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return Math.min(na.length, nb.length) >= 4;

  for (const [canonical, aliases] of Object.entries(SEMANTIC_MARITIME_ALIASES)) {
    const group = [canonical, ...aliases];
    if (group.includes(na) && group.includes(nb)) {
      return true;
    }
  }
  return false;
}

function extractFormFields(formJsonText: string): { fields: ExtractedFormField[]; parseError?: string } {
  try {
    const parsed = JSON.parse(formJsonText);
    const fields: ExtractedFormField[] = [];

    const walk = (nodes: unknown) => {
      if (!Array.isArray(nodes)) return;
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const comp = node as Record<string, unknown>;
        if (typeof comp.key === 'string' && comp.key.trim()) {
          const options: string[] = [];
          if (Array.isArray(comp.values)) {
            for (const opt of comp.values) {
              if (opt && typeof opt === 'object' && 'value' in opt) {
                options.push(String((opt as { value: unknown }).value));
              }
            }
          }
          fields.push({
            key: comp.key.trim(),
            label: typeof comp.label === 'string' ? comp.label.trim() : comp.key.trim(),
            type: typeof comp.type === 'string' ? comp.type : 'textfield',
            options,
          });
        }
        if (Array.isArray(comp.components)) {
          walk(comp.components);
        }
      }
    };

    walk(parsed?.components);
    return { fields };
  } catch (err) {
    return {
      fields: [],
      parseError: err instanceof Error ? err.message : 'Invalid Camunda Form JSON',
    };
  }
}

function extractQuotedLiterals(expr: string): string[] {
  const literals: string[] = [];
  const regex = /"([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(expr)) !== null) {
    if (match[1].trim()) literals.push(match[1].trim());
  }
  return literals;
}

interface ParsedBpmnSurface {
  parseError?: string;
  taskCount: number;
  gatewayCount: number;
  businessRuleTasks: Array<{ id: string; name: string; decisionRef: string | null }>;
  conditionExpressions: Array<{ flowId: string; flowName: string; expression: string }>;
  allTextCorpus: string;
}

function parseBpmnSurface(bpmnXmlText: string): ParsedBpmnSurface {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(bpmnXmlText, 'text/xml');
    if (doc.querySelector('parsererror')) {
      return {
        parseError: 'BPMN 2.0 XML contains syntax errors.',
        taskCount: 0,
        gatewayCount: 0,
        businessRuleTasks: [],
        conditionExpressions: [],
        allTextCorpus: '',
      };
    }

    const allEls = Array.from(doc.getElementsByTagName('*'));
    const byLocal = (name: string) => allEls.filter((el) => el.localName === name);

    const taskTags = new Set([
      'task',
      'userTask',
      'serviceTask',
      'businessRuleTask',
      'manualTask',
      'sendTask',
      'receiveTask',
      'scriptTask',
    ]);
    const tasks = allEls.filter((el) => taskTags.has(el.localName));
    const gateways = allEls.filter((el) => el.localName.endsWith('Gateway'));

    const businessRuleTasks = byLocal('businessRuleTask').map((el) => {
      const id = el.getAttribute('id') || 'BusinessRuleTask';
      const name = el.getAttribute('name') || id;
      let decisionRef =
        el.getAttribute('camunda:decisionRef') ||
        el.getAttribute('decisionRef') ||
        null;
      if (!decisionRef) {
        const called = Array.from(el.getElementsByTagName('*')).find(
          (child) => child.localName === 'calledDecision'
        );
        if (called) {
          decisionRef = called.getAttribute('decisionId') || called.getAttribute('decisionRef');
        }
      }
      return { id, name, decisionRef };
    });

    const conditionExpressions: ParsedBpmnSurface['conditionExpressions'] = [];
    byLocal('sequenceFlow').forEach((flow) => {
      const flowId = flow.getAttribute('id') || 'Flow';
      const flowName = flow.getAttribute('name') || flowId;
      const condEl = Array.from(flow.getElementsByTagName('*')).find(
        (child) => child.localName === 'conditionExpression'
      );
      if (condEl && condEl.textContent?.trim()) {
        conditionExpressions.push({
          flowId,
          flowName,
          expression: condEl.textContent.trim(),
        });
      }
    });

    const corpusParts = [
      ...tasks.map((t) => `${t.getAttribute('id') || ''} ${t.getAttribute('name') || ''}`),
      ...gateways.map((g) => `${g.getAttribute('id') || ''} ${g.getAttribute('name') || ''}`),
      ...conditionExpressions.map((c) => c.expression),
    ];

    return {
      taskCount: tasks.length,
      gatewayCount: gateways.length,
      businessRuleTasks,
      conditionExpressions,
      allTextCorpus: corpusParts.join(' '),
    };
  } catch (err) {
    return {
      parseError: err instanceof Error ? err.message : 'Unable to parse BPMN XML',
      taskCount: 0,
      gatewayCount: 0,
      businessRuleTasks: [],
      conditionExpressions: [],
      allTextCorpus: '',
    };
  }
}

export function validateCrossLayerContract(
  formJsonText: string,
  dmnXmlText: string,
  bpmnXmlText: string
): CrossLayerValidationReport {
  const issues: ContractIssue[] = [];
  const bindings: VariableContractBinding[] = [];

  const { fields: formFields, parseError: formParseError } = extractFormFields(formJsonText);
  const dmnTables = parseDmnDecisionTables(dmnXmlText);
  const bpmn = parseBpmnSurface(bpmnXmlText);

  if (formParseError) {
    issues.push({
      id: 'schema-form-error',
      severity: 'error',
      scope: 'Schema',
      title: 'Camunda Form JSON Parse Error',
      detail: formParseError,
      suggestion: 'Open the Form Modeler tab and repair or restore a valid Camunda Form JSON schema.',
      targetTab: 'form',
    });
  }

  if (dmnTables.length === 0) {
    issues.push({
      id: 'schema-dmn-empty',
      severity: 'error',
      scope: 'Schema',
      title: 'No DMN Decision Tables Detected',
      detail: 'The active DMN 1.3 artifact does not contain any executable decision tables.',
      suggestion: 'Open the DMN tab and create or restore a freight carrier / routing decision table.',
      targetTab: 'dmn',
    });
  }

  if (bpmn.parseError) {
    issues.push({
      id: 'schema-bpmn-error',
      severity: 'error',
      scope: 'Schema',
      title: 'BPMN 2.0 XML Parse Error',
      detail: bpmn.parseError,
      suggestion: 'Open the BPMN Modeler tab and verify the active workflow XML.',
      targetTab: 'bpmn',
    });
  }

  const bpmnCorpusLower = bpmn.allTextCorpus.toLowerCase();
  const usedFormKeys = new Set<string>();
  const allDmnOutputs = new Set<string>();

  let totalDmnInputs = 0;
  let totalDmnOutputs = 0;
  let exactBindings = 0;
  let semanticBindings = 0;
  let unboundInputs = 0;

  // 1. Validate Form ↔ DMN input bindings & dropdown enum alignment
  dmnTables.forEach((table) => {
    totalDmnInputs += table.inputs.length;
    totalDmnOutputs += table.outputs.length;

    table.outputs.forEach((out) => {
      if (out.name) allDmnOutputs.add(out.name);
      if (out.label) allDmnOutputs.add(out.label);
    });

    table.inputs.forEach((input, inputIdx) => {
      const expr = (input.expression || input.label || input.id).trim();
      const exactField = formFields.find(
        (f) => f.key === expr || f.key.toLowerCase() === expr.toLowerCase()
      );
      const semanticField = !exactField
        ? formFields.find(
            (f) => areSemanticallyMatched(f.key, expr) || areSemanticallyMatched(f.label, expr)
          )
        : undefined;

      const matchedField = exactField || semanticField || null;
      const matchType: VariableContractBinding['matchType'] = exactField
        ? 'exact'
        : semanticField
          ? 'semantic'
          : 'unbound';

      if (matchedField) usedFormKeys.add(matchedField.key);
      if (matchType === 'exact') exactBindings += 1;
      else if (matchType === 'semantic') semanticBindings += 1;
      else unboundInputs += 1;

      const referencedInBpmn =
        bpmnCorpusLower.includes(expr.toLowerCase()) ||
        (matchedField ? bpmnCorpusLower.includes(matchedField.key.toLowerCase()) : false);

      bindings.push({
        variable: expr,
        dmnTable: table.decisionName || table.decisionId,
        formFieldKey: matchedField?.key ?? null,
        formFieldLabel: matchedField?.label ?? null,
        matchType,
        referencedInBpmn,
      });

      if (matchType === 'unbound') {
        issues.push({
          id: `unbound-${table.decisionId}-${input.id}`,
          severity: 'error',
          scope: 'Form ↔ DMN',
          title: `Unbound DMN Input "${expr}"`,
          detail: `Decision table "${table.decisionName}" expects input "${expr}", but no matching field key exists in the active Camunda Form.`,
          suggestion: `Add a form input with key "${expr}" in the Form tab or align the DMN input expression.`,
          targetTab: 'form',
        });
      } else if (matchType === 'semantic' && matchedField) {
        issues.push({
          id: `semantic-${table.decisionId}-${input.id}`,
          severity: 'warning',
          scope: 'Form ↔ DMN',
          title: `Alias Mapping Required: Form "${matchedField.key}" → DMN "${expr}"`,
          detail: `Form key "${matchedField.key}" only matches DMN input "${expr}" via maritime alias heuristics, not an exact Camunda runtime variable key.`,
          suggestion: `Rename either the Form key or DMN input expression so both use "${expr}" for strict Camunda 8 compatibility.`,
          targetTab: 'dmn',
        });
      }

      // Check enum values if Form field has select/radio options
      if (matchedField && matchedField.options.length > 0) {
        const dmnLiterals = new Set<string>();
        table.rules.forEach((rule) => {
          const cell = rule.inputs[inputIdx] || '';
          extractQuotedLiterals(cell).forEach((lit) => dmnLiterals.add(lit));
        });

        const optionSetLower = new Set(matchedField.options.map((o) => o.toLowerCase()));
        const missingFromForm = Array.from(dmnLiterals).filter(
          (lit) => !optionSetLower.has(lit.toLowerCase())
        );

        if (missingFromForm.length > 0) {
          issues.push({
            id: `enum-mismatch-${table.decisionId}-${input.id}`,
            severity: 'warning',
            scope: 'Form ↔ DMN',
            title: `Enum Mismatch on "${matchedField.key}" (${missingFromForm.length} values missing in Form)`,
            detail: `DMN rules test values [${missingFromForm.slice(0, 4).join(', ')}] that are not selectable in Form dropdown "${matchedField.label}".`,
            suggestion: `Add missing dropdown values to "${matchedField.key}" in the Form Modeler so operators can trigger those DMN branches.`,
            targetTab: 'form',
          });
        }
      }
    });
  });

  // 2. Validate DMN ↔ BPMN Business Rule Task links
  const dmnDecisionIds = new Set(dmnTables.map((t) => t.decisionId));
  if (bpmn.businessRuleTasks.length === 0) {
    issues.push({
      id: 'bpmn-no-brt',
      severity: 'warning',
      scope: 'DMN ↔ BPMN',
      title: 'No BPMN Business Rule Task Linked to DMN',
      detail: 'The active BPMN diagram has no <bpmn:businessRuleTask> invoking your DMN carrier selection table.',
      suggestion: 'Convert your carrier selection task in the BPMN Modeler to a Business Rule Task referencing the DMN Decision ID.',
      targetTab: 'bpmn',
    });
  } else {
    bpmn.businessRuleTasks.forEach((brt) => {
      if (brt.decisionRef && !dmnDecisionIds.has(brt.decisionRef)) {
        issues.push({
          id: `bpmn-brt-badref-${brt.id}`,
          severity: 'error',
          scope: 'DMN ↔ BPMN',
          title: `Broken DMN Reference in "${brt.name}"`,
          detail: `Business Rule Task "${brt.name}" references decision "${brt.decisionRef}", which was not found in the active DMN XML (available: ${Array.from(dmnDecisionIds).join(', ') || 'none'}).`,
          suggestion: `Update the decisionRef on "${brt.name}" in BPMN or rename the DMN decision ID to "${brt.decisionRef}".`,
          targetTab: 'bpmn',
        });
      } else if (brt.decisionRef) {
        issues.push({
          id: `bpmn-brt-ok-${brt.id}`,
          severity: 'pass',
          scope: 'DMN ↔ BPMN',
          title: `Verified Business Rule Link: "${brt.name}" → ${brt.decisionRef}`,
          detail: `BPMN task "${brt.name}" is properly bound to active DMN decision "${brt.decisionRef}".`,
          suggestion: 'No action needed.',
          targetTab: 'bpmn',
        });
      }
    });
  }

  // 3. Validate BPMN Gateway Condition Expressions against Form + DMN variables
  const knownVariablesLower = new Set<string>([
    ...formFields.map((f) => f.key.toLowerCase()),
    ...Array.from(allDmnOutputs).map((o) => o.toLowerCase()),
  ]);

  bpmn.conditionExpressions.forEach((cond) => {
    const tokens: string[] =
      cond.expression
        .replace(/["'][^"']*["']/g, ' ')
        .match(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g) ?? [];
    const reserved = new Set(['true', 'false', 'null', 'and', 'or', 'not', 'in', 'if', 'then', 'else']);
    const varNames = tokens.filter((t) => !reserved.has(t.toLowerCase()));
    const missingVars = varNames.filter((v) => !knownVariablesLower.has(v.toLowerCase()));

    if (missingVars.length > 0) {
      issues.push({
        id: `bpmn-cond-${cond.flowId}`,
        severity: 'warning',
        scope: 'Form ↔ BPMN',
        title: `Gateway Expression Uses Undefined Variable (${missingVars[0]})`,
        detail: `Sequence flow "${cond.flowName}" evaluates "${cond.expression}", referencing [${missingVars.join(', ')}] not found in Form keys or DMN outputs.`,
        suggestion: `Add "${missingVars[0]}" as a Form field or DMN decision output column.`,
        targetTab: 'bpmn',
      });
    }
  });

  // 4. Report unused Form fields (informational)
  const unusedFields = formFields.filter(
    (f) => !usedFormKeys.has(f.key) && !bpmnCorpusLower.includes(f.key.toLowerCase())
  );
  if (unusedFields.length > 0) {
    issues.push({
      id: 'form-unused-fields',
      severity: 'info',
      scope: 'Form ↔ DMN',
      title: `${unusedFields.length} Form Field${unusedFields.length === 1 ? '' : 's'} Unused by DMN Rules`,
      detail: `Fields [${unusedFields.slice(0, 6).map((f) => f.key).join(', ')}${unusedFields.length > 6 ? ', …' : ''}] are captured for shipping documentation/PDFs but not evaluated as DMN decision inputs.`,
      suggestion: 'This is normal for document-only fields (e.g. GSID, HSCode, Shipper). Add them to DMN if you want routing rules based on them.',
      targetTab: 'form',
    });
  }

  if (exactBindings > 0) {
    issues.push({
      id: 'exact-bindings-pass',
      severity: 'pass',
      scope: 'Form ↔ DMN',
      title: `${exactBindings} Exact Form → DMN Variable Contract${exactBindings === 1 ? '' : 's'} Verified`,
      detail: `Camunda Form keys bind directly to DMN input expressions with zero transformation overhead.`,
      suggestion: 'No action needed.',
      targetTab: 'dmn',
    });
  }

  // Compute health score (0-100)
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const rawScore = 100 - errorCount * 22 - warningCount * 7;
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    score,
    formFieldCount: formFields.length,
    dmnTableCount: dmnTables.length,
    dmnInputCount: totalDmnInputs,
    dmnOutputCount: totalDmnOutputs,
    bpmnTaskCount: bpmn.taskCount,
    bpmnGatewayCount: bpmn.gatewayCount,
    exactBindings,
    semanticBindings,
    unboundInputs,
    bindings,
    issues,
    evaluatedAt: Date.now(),
  };
}
