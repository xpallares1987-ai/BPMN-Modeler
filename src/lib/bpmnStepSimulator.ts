/**
 * @fileoverview Step-by-step BPMN simulation engine integrated with GSID compliance
 * validation and live DMN Carrier Selection decision table evaluation.
 */

import {
  DmnDecisionTableDef,
  DmnEvaluationSummary,
  evaluateDmnDecisionTable,
  parseDmnDecisionTables,
} from './dmn/dmnEvaluator';
import {
  auditSpanishForwardingRefUniqueness,
  ForwardingReferenceRecord,
  gsidSchema,
} from './validation';
import { carrierSelectionDmn } from '../data/examples/dmn/carrier-selection';

export interface BpmnSimulationPayload {
  gsid: string;
  pol: string;
  pod: string;
  containerType: string;
  cargoVolumeCbm: number;
  cargoWeightKg: number;
  isHazardous: boolean;
  incoterm: string;
  simulateDuplicateEsRef: boolean;
  customInputs: Record<string, string>;
}

export interface GsidCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface GsidValidationTrace {
  valid: boolean;
  normalizedGsid: string;
  extractedPortHint: string | null;
  extractedYear: string | null;
  checks: GsidCheckItem[];
  summary: string;
}

export type SimNodeKind =
  | 'startEvent'
  | 'endEvent'
  | 'userTask'
  | 'serviceTask'
  | 'businessRuleTask'
  | 'manualTask'
  | 'sendTask'
  | 'receiveTask'
  | 'scriptTask'
  | 'task'
  | 'gateway'
  | 'intermediateEvent'
  | 'other';

export interface SimGraphEdge {
  flowId: string;
  targetId: string;
  label: string;
  conditionExpression: string;
}

export interface SimGraphNode {
  id: string;
  name: string;
  kind: SimNodeKind;
  rawType: string;
  outgoing: SimGraphEdge[];
}

export type StepRole =
  | 'start'
  | 'booking-intake'
  | 'gsid-validation'
  | 'dmn-carrier-selection'
  | 'carrier-confirmation'
  | 'container-ops'
  | 'customs'
  | 'vessel-event'
  | 'documentation'
  | 'gateway'
  | 'end'
  | 'generic';

export type StepOutcomeStatus = 'ok' | 'warning' | 'error';

export interface BpmnSimulationStep {
  stepIndex: number;
  node: SimGraphNode;
  incomingFlowId?: string;
  role: StepRole;
  status: StepOutcomeStatus;
  headline: string;
  detail: string;
  canvasBadge: string;
  /** Process variables newly added or updated when this step executes. */
  variablesDelta: Record<string, string | number | boolean>;
  /** Full snapshot of process variables after this step executes. */
  variablesSnapshot: Record<string, string | number | boolean>;
  /** True when this step evaluates the DMN Carrier Selection table. */
  triggersDmn: boolean;
  /** True when this step validates the GSID payload. */
  triggersGsidValidation: boolean;
  /** Gateway branch explanation if this step followed a gateway decision. */
  gatewayDecisionNote?: string;
}

export interface DmnTableSourceOption {
  id: string;
  label: string;
  source: 'workspace-dmn' | 'carrier-selection-template';
  table: DmnDecisionTableDef;
}

export interface BpmnSimulationTrace {
  steps: BpmnSimulationStep[];
  skippedNodeIds: string[];
  skippedFlowIds: string[];
  gsidTrace: GsidValidationTrace;
  dmnTable: DmnDecisionTableDef | null;
  dmnEvaluation: DmnEvaluationSummary | null;
  dmnInputValues: Record<string, string | number | boolean>;
  selectedCarrier: string | null;
  transitDays: number | null;
  baseRateUsd: number | null;
  haltedAtStepIndex: number | null;
}

export interface SimulationPresetScenario {
  id: string;
  label: string;
  description: string;
  payload: BpmnSimulationPayload;
}

export const DEFAULT_SIMULATION_PAYLOAD: BpmnSimulationPayload = {
  gsid: 'GSID-2026-CNSHA-8841',
  pol: 'CNSHA',
  pod: 'ESBCN',
  containerType: '40HC',
  cargoVolumeCbm: 54,
  cargoWeightKg: 18500,
  isHazardous: false,
  incoterm: 'FOB',
  simulateDuplicateEsRef: false,
  customInputs: {},
};

export const SIMULATION_PRESETS: SimulationPresetScenario[] = [
  {
    id: 'cnsha-esbcn-40hc',
    label: 'Shanghai → Barcelona · 40HC',
    description: 'Matches Rule #1 (MSC · 32d · $3,200)',
    payload: {
      gsid: 'GSID-2026-CNSHA-8841',
      pol: 'CNSHA',
      pod: 'ESBCN',
      containerType: '40HC',
      cargoVolumeCbm: 54,
      cargoWeightKg: 18500,
      isHazardous: false,
      incoterm: 'FOB',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
  {
    id: 'cnsha-esbcn-20dc',
    label: 'Shanghai → Barcelona · 20DC',
    description: 'Matches Rule #2 (Maersk · 30d · $1,800)',
    payload: {
      gsid: 'GSID-2026-CNSHA-2045',
      pol: 'CNSHA',
      pod: 'ESBCN',
      containerType: '20DC',
      cargoVolumeCbm: 24,
      cargoWeightKg: 11200,
      isHazardous: false,
      incoterm: 'CIF',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
  {
    id: 'deham-usnyc-40hc',
    label: 'Hamburg → New York · 40HC',
    description: 'Matches Rule #3 (Hapag-Lloyd · 14d · $2,100)',
    payload: {
      gsid: 'GSID-2026-DEHAM-4190',
      pol: 'DEHAM',
      pod: 'USNYC',
      containerType: '40HC',
      cargoVolumeCbm: 48,
      cargoWeightKg: 19400,
      isHazardous: false,
      incoterm: 'DDP',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
  {
    id: 'sgsin-nlrtm-40hc',
    label: 'Singapore → Rotterdam · 40HC',
    description: 'Matches Rule #4 (CMA CGM · 28d · $2,800)',
    payload: {
      gsid: 'GSID-2026-SGSIN-7732',
      pol: 'SGSIN',
      pod: 'NLRTM',
      containerType: '40HC',
      cargoVolumeCbm: 60,
      cargoWeightKg: 21000,
      isHazardous: false,
      incoterm: 'FOB',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
  {
    id: 'invalid-gsid',
    label: 'Invalid GSID Format Test',
    description: 'Triggers GSID validation failure at Validate GSID',
    payload: {
      gsid: 'BAD-REF-12',
      pol: 'CNSHA',
      pod: 'ESBCN',
      containerType: '40HC',
      cargoVolumeCbm: 42,
      cargoWeightKg: 16200,
      isHazardous: false,
      incoterm: 'FOB',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
  {
    id: 'es-duplicate-ref',
    label: 'Spain Duplicate Forwarding Ref',
    description: 'Triggers ES ALTA compliance error on Validate GSID',
    payload: {
      gsid: 'GSID-2026-ESBCN-9910',
      pol: 'CNSHA',
      pod: 'ESBCN',
      containerType: '40HC',
      cargoVolumeCbm: 52,
      cargoWeightKg: 17800,
      isHazardous: false,
      incoterm: 'CIF',
      simulateDuplicateEsRef: true,
      customInputs: {},
    },
  },
  {
    id: 'unmatched-lane',
    label: 'Unmatched Carrier Lane',
    description: 'Tests DMN NO_MATCH fallback when lane is not in table',
    payload: {
      gsid: 'GSID-2026-USLAX-5501',
      pol: 'USLAX',
      pod: 'JPYOK',
      containerType: '40RF',
      cargoVolumeCbm: 38,
      cargoWeightKg: 15000,
      isHazardous: true,
      incoterm: 'EXW',
      simulateDuplicateEsRef: false,
      customInputs: {},
    },
  },
];

export function portCodeToRegion(portCode: string): string {
  const code = String(portCode || '').trim().toUpperCase();
  if (/^(CN|SG|JP|KR|TW|HK|VN|MY|TH|IN|ID|PH)/.test(code) || /(SHANGHAI|SINGAPORE|TOKYO|BUSAN)/.test(code)) {
    return 'Asia';
  }
  if (/^(ES|DE|NL|BE|FR|GB|IT|PT|PL|SE|DK|NO|GR)/.test(code) || /(BARCELONA|HAMBURG|ROTTERDAM|ANTWERP)/.test(code)) {
    return 'Europe';
  }
  if (/^(US|CA|MX)/.test(code) || /(NEW YORK|LOS ANGELES|SAVANNAH|HOUSTON)/.test(code)) {
    return 'North America';
  }
  return 'Asia';
}

/**
 * Validates GSID format and Spanish forwarding-reference uniqueness rules.
 */
export function validateSimulationGsid(payload: BpmnSimulationPayload): GsidValidationTrace {
  const raw = (payload.gsid || '').trim();
  const normalizedGsid = raw.toUpperCase();
  const parsed = gsidSchema.safeParse(normalizedGsid);

  const checks: GsidCheckItem[] = [];

  if (parsed.success) {
    checks.push({
      label: 'Enterprise GSID Format',
      passed: true,
      detail: `${normalizedGsid} matches GSID-[PREFIX]-[IDENTIFIER] schema (8–64 chars).`,
    });
  } else {
    const firstMsg = parsed.error.issues[0]?.message || 'Invalid GSID syntax';
    checks.push({
      label: 'Enterprise GSID Format',
      passed: false,
      detail: `${firstMsg}. Expected format like GSID-2026-CNSHA-8841.`,
    });
  }

  const parts = normalizedGsid.split('-');
  const extractedYear = parts.find((p) => /^20\d{2}$/.test(p)) || null;
  const extractedPortHint =
    parts.find((p) => /^[A-Z]{5}$/.test(p) && p !== 'GSID1') || null;

  if (extractedPortHint) {
    const polUpper = payload.pol.trim().toUpperCase();
    const podUpper = payload.pod.trim().toUpperCase();
    const matchesLane = extractedPortHint === polUpper || extractedPortHint === podUpper;
    checks.push({
      label: 'UN/LOCODE Corridor Alignment',
      passed: matchesLane,
      detail: matchesLane
        ? `Embedded port token ${extractedPortHint} aligns with lane ${polUpper} → ${podUpper}.`
        : `Embedded port token ${extractedPortHint} differs from booking lane ${polUpper} → ${podUpper} (advisory).`,
    });
  }

  const isSpanishJurisdiction =
    payload.pod.trim().toUpperCase().startsWith('ES') ||
    payload.pol.trim().toUpperCase().startsWith('ES') ||
    payload.simulateDuplicateEsRef;

  let esPassed = true;
  if (isSpanishJurisdiction && parsed.success) {
    const simulatedRefs: ForwardingReferenceRecord[] = payload.simulateDuplicateEsRef
      ? [
          {
            id: 'ref-1',
            gsid: normalizedGsid,
            referenceNumber: 'ES-FWD-2026-001',
            countryCode: 'ES',
            forwarderTaxId: 'ESB12345678',
            forwarderName: 'Iberia Maritime Logistics S.L.',
          },
          {
            id: 'ref-2',
            gsid: normalizedGsid,
            referenceNumber: 'ES-FWD-2026-002',
            countryCode: 'ES',
            forwarderTaxId: 'ESB87654321',
            forwarderName: 'Barcelona Freight Desk S.A.',
          },
        ]
      : [
          {
            id: 'ref-1',
            gsid: normalizedGsid,
            referenceNumber: 'ES-FWD-2026-001',
            countryCode: 'ES',
            forwarderTaxId: 'ESB12345678',
            forwarderName: 'Iberia Maritime Logistics S.L.',
          },
        ];

    const esAudit = auditSpanishForwardingRefUniqueness(normalizedGsid, simulatedRefs);
    esPassed = esAudit.isValid;
    checks.push({
      label: 'Spain (ES) Forwarding Ref Uniqueness',
      passed: esAudit.isValid,
      detail: esAudit.message,
    });
  }

  const valid = parsed.success && esPassed;
  const summary = !parsed.success
    ? `GSID "${raw || '(empty)'}" failed schema validation.`
    : !esPassed
    ? `ES Jurisdiction Error: duplicate Spanish forwarding references detected for ${normalizedGsid}.`
    : `GSID ${normalizedGsid} verified and cleared for carrier selection.`;

  return {
    valid,
    normalizedGsid,
    extractedPortHint,
    extractedYear,
    checks,
    summary,
  };
}

/**
 * Resolves all available DMN decision tables, prioritizing any Carrier Selection
 * table in the live workspace DMN XML and ensuring the built-in Carrier Selection
 * table is always selectable.
 */
export function resolveAvailableDmnTables(workspaceDmnXml?: string): DmnTableSourceOption[] {
  const options: DmnTableSourceOption[] = [];
  const seenIds = new Set<string>();

  if (workspaceDmnXml && workspaceDmnXml.trim()) {
    const workspaceTables = parseDmnDecisionTables(workspaceDmnXml);
    workspaceTables.forEach((table) => {
      const optionId = `workspace:${table.decisionId}:${table.id}`;
      if (seenIds.has(optionId)) return;
      seenIds.add(optionId);
      options.push({
        id: optionId,
        label: `${table.decisionName} (Workspace DMN)`,
        source: 'workspace-dmn',
        table,
      });
    });
  }

  const hasWorkspaceCarrierTable = options.some((opt) => {
    const lower = `${opt.table.decisionName} ${opt.table.decisionId}`.toLowerCase();
    const hasPolPod =
      opt.table.inputs.some((i) => i.expression.toLowerCase() === 'pol') &&
      opt.table.inputs.some((i) => i.expression.toLowerCase() === 'pod');
    return lower.includes('carrier') || hasPolPod;
  });

  const builtinTables = parseDmnDecisionTables(carrierSelectionDmn);
  builtinTables.forEach((table) => {
    const optionId = `template:${table.decisionId}:${table.id}`;
    options.push({
      id: optionId,
      label: hasWorkspaceCarrierTable
        ? `${table.decisionName} (Built-in Reference)`
        : `${table.decisionName} (Default Carrier Table)`,
      source: 'carrier-selection-template',
      table,
    });
  });

  // Sort so a workspace Carrier Selection table comes first, else built-in Carrier Selection comes first
  options.sort((a, b) => {
    const score = (opt: DmnTableSourceOption) => {
      const lower = `${opt.table.decisionName} ${opt.table.decisionId}`.toLowerCase();
      const hasPolPod =
        opt.table.inputs.some((i) => i.expression.toLowerCase() === 'pol') &&
        opt.table.inputs.some((i) => i.expression.toLowerCase() === 'pod');
      if (opt.source === 'workspace-dmn' && (lower.includes('carrier') || hasPolPod)) return 0;
      if (opt.source === 'carrier-selection-template') return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  return options;
}

/**
 * Maps a simulation test payload onto any DMN decision table's input definitions.
 */
export function mapPayloadToDmnInputs(
  table: DmnDecisionTableDef,
  payload: BpmnSimulationPayload
): Record<string, string | number | boolean> {
  const mapped: Record<string, string | number | boolean> = {};

  for (const inp of table.inputs) {
    const keyExpr = (inp.expression || inp.label || inp.id).trim();
    const keyLower = `${keyExpr} ${inp.label}`.toLowerCase();

    let resolved: string | number | boolean | undefined = payload.customInputs[inp.id] ?? payload.customInputs[keyExpr];

    if (resolved === undefined || resolved === '') {
      if (keyLower.includes('gsid')) {
        resolved = payload.gsid.trim().toUpperCase();
      } else if (keyLower === 'pol' || keyLower.includes('port of loading') || /\bpol\b/.test(keyLower)) {
        resolved = payload.pol.trim().toUpperCase();
      } else if (keyLower === 'pod' || keyLower.includes('port of discharge') || /\bpod\b/.test(keyLower)) {
        resolved = payload.pod.trim().toUpperCase();
      } else if (keyLower.includes('origin')) {
        resolved = portCodeToRegion(payload.pol);
      } else if (keyLower.includes('dest')) {
        resolved = portCodeToRegion(payload.pod);
      } else if (keyLower.includes('container') || keyLower.includes('equipment') || keyLower.includes('size')) {
        resolved = payload.containerType;
      } else if (keyLower.includes('volume') || keyLower.includes('cbm')) {
        resolved = payload.cargoVolumeCbm;
      } else if (keyLower.includes('weight') || keyLower.includes('kg')) {
        resolved = payload.cargoWeightKg;
      } else if (keyLower.includes('haz') || keyLower.includes('dg') || keyLower.includes('danger')) {
        resolved = payload.isHazardous;
      } else if (keyLower.includes('incoterm')) {
        resolved = payload.incoterm;
      } else if (inp.typeRef === 'boolean') {
        resolved = false;
      } else if (inp.typeRef === 'integer' || inp.typeRef === 'number' || inp.typeRef === 'double') {
        resolved = 0;
      } else {
        resolved = inp.allowedValues[0] ?? '';
      }
    }

    mapped[inp.id] = resolved;
    if (inp.expression) {
      mapped[inp.expression] = resolved;
    }
  }

  return mapped;
}

/**
 * Extracts a structured BPMN flow graph directly from XML (works in browser and Node tests).
 */
export function parseBpmnSimulationGraph(xml: string): {
  nodes: Map<string, SimGraphNode>;
  startNodeId: string | null;
} {
  const nodes = new Map<string, SimGraphNode>();
  if (!xml || !xml.trim()) return { nodes, startNodeId: null };

  // Support both browser DOMParser and regex fallback when running under Node test runner
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');
      if (!doc.querySelector('parsererror')) {
        const allEls = Array.from(doc.getElementsByTagName('*'));
        const flowNodeTypes = new Set([
          'startEvent',
          'endEvent',
          'task',
          'userTask',
          'serviceTask',
          'businessRuleTask',
          'manualTask',
          'scriptTask',
          'sendTask',
          'receiveTask',
          'callActivity',
          'subProcess',
          'exclusiveGateway',
          'parallelGateway',
          'inclusiveGateway',
          'eventBasedGateway',
          'intermediateCatchEvent',
          'intermediateThrowEvent',
        ]);

        let startNodeId: string | null = null;
        for (const el of allEls) {
          const localName = el.localName || el.tagName.split(':').pop() || '';
          if (!flowNodeTypes.has(localName)) continue;
          const id = el.getAttribute('id');
          if (!id) continue;
          const kind = classifyNodeKind(localName);
          if (kind === 'startEvent' && !startNodeId) startNodeId = id;
          const rawName = (el.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
          nodes.set(id, {
            id,
            name: rawName || id.replace(/[_-]+/g, ' '),
            kind,
            rawType: localName,
            outgoing: [],
          });
        }

        for (const el of allEls) {
          const localName = el.localName || el.tagName.split(':').pop() || '';
          if (localName !== 'sequenceFlow') continue;
          const flowId = el.getAttribute('id') || '';
          const sourceRef = el.getAttribute('sourceRef') || '';
          const targetRef = el.getAttribute('targetRef') || '';
          const label = (el.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
          let conditionExpression = '';
          for (const child of Array.from(el.children)) {
            const cName = child.localName || child.tagName.split(':').pop() || '';
            if (cName === 'conditionExpression') {
              conditionExpression = (child.textContent || '').trim();
              break;
            }
          }
          const src = nodes.get(sourceRef);
          if (src && targetRef && nodes.has(targetRef)) {
            src.outgoing.push({ flowId, targetId: targetRef, label, conditionExpression });
          }
        }

        if (!startNodeId && nodes.size > 0) {
          startNodeId = Array.from(nodes.keys())[0];
        }
        return { nodes, startNodeId };
      }
    } catch {
      // fall through to regex parser
    }
  }

  return parseBpmnSimulationGraphFallback(xml);
}

function classifyNodeKind(localName: string): SimNodeKind {
  switch (localName) {
    case 'startEvent':
      return 'startEvent';
    case 'endEvent':
      return 'endEvent';
    case 'userTask':
      return 'userTask';
    case 'serviceTask':
      return 'serviceTask';
    case 'businessRuleTask':
      return 'businessRuleTask';
    case 'manualTask':
      return 'manualTask';
    case 'sendTask':
      return 'sendTask';
    case 'receiveTask':
      return 'receiveTask';
    case 'scriptTask':
      return 'scriptTask';
    case 'intermediateCatchEvent':
    case 'intermediateThrowEvent':
      return 'intermediateEvent';
    default:
      if (localName.toLowerCase().includes('gateway')) return 'gateway';
      if (localName.toLowerCase().includes('task') || localName === 'callActivity' || localName === 'subProcess') {
        return 'task';
      }
      return 'other';
  }
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&#38;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseBpmnSimulationGraphFallback(xml: string): {
  nodes: Map<string, SimGraphNode>;
  startNodeId: string | null;
} {
  const nodes = new Map<string, SimGraphNode>();
  let startNodeId: string | null = null;

  const nodeTagPattern =
    /<(?:[a-zA-Z0-9_-]+:)?(startEvent|endEvent|task|userTask|serviceTask|businessRuleTask|manualTask|scriptTask|sendTask|receiveTask|callActivity|subProcess|exclusiveGateway|parallelGateway|inclusiveGateway|eventBasedGateway|intermediateCatchEvent|intermediateThrowEvent)\b([^>]*)>/g;

  let m: RegExpExecArray | null;
  while ((m = nodeTagPattern.exec(xml)) !== null) {
    const localName = m[1];
    const attrs = m[2];
    const idMatch = attrs.match(/\bid="([^"]+)"/);
    if (!idMatch) continue;
    const id = idMatch[1];
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const kind = classifyNodeKind(localName);
    if (kind === 'startEvent' && !startNodeId) startNodeId = id;
    const rawName = nameMatch ? decodeXmlEntities(nameMatch[1]).replace(/\s+/g, ' ').trim() : '';
    nodes.set(id, {
      id,
      name: rawName || id.replace(/[_-]+/g, ' '),
      kind,
      rawType: localName,
      outgoing: [],
    });
  }

  const flowPattern =
    /<(?:[a-zA-Z0-9_-]+:)?sequenceFlow\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?sequenceFlow>)/g;
  while ((m = flowPattern.exec(xml)) !== null) {
    const attrs = m[1];
    const inner = m[2] || '';
    const flowId = attrs.match(/\bid="([^"]+)"/)?.[1] || '';
    const sourceRef = attrs.match(/\bsourceRef="([^"]+)"/)?.[1] || '';
    const targetRef = attrs.match(/\btargetRef="([^"]+)"/)?.[1] || '';
    const label = decodeXmlEntities(attrs.match(/\bname="([^"]*)"/)?.[1] || '').replace(/\s+/g, ' ').trim();
    const condMatch = inner.match(
      /<(?:[a-zA-Z0-9_-]+:)?conditionExpression[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?conditionExpression>/
    );
    const conditionExpression = condMatch ? decodeXmlEntities(condMatch[1]).trim() : '';
    const src = nodes.get(sourceRef);
    if (src && targetRef && nodes.has(targetRef)) {
      src.outgoing.push({ flowId, targetId: targetRef, label, conditionExpression });
    }
  }

  if (!startNodeId && nodes.size > 0) {
    startNodeId = Array.from(nodes.keys())[0];
  }
  return { nodes, startNodeId };
}

function classifyStepRole(node: SimGraphNode): StepRole {
  const lower = node.name.toLowerCase();
  if (node.kind === 'startEvent') return 'start';
  if (node.kind === 'endEvent') return 'end';
  if (node.kind === 'gateway') return 'gateway';
  if (lower.includes('gsid') || (lower.includes('validate') && !lower.includes('custom'))) {
    return 'gsid-validation';
  }
  if (
    node.kind === 'businessRuleTask' ||
    (lower.includes('carrier') && (lower.includes('select') || lower.includes('determine') || lower.includes('dmn')))
  ) {
    return 'dmn-carrier-selection';
  }
  if (lower.includes('receive') || lower.includes('booking request') || lower.includes('intake')) {
    return 'booking-intake';
  }
  if (lower.includes('confirm') && lower.includes('carrier')) {
    return 'carrier-confirmation';
  }
  if (lower.includes('container') || lower.includes('stuffing') || lower.includes('gate-in') || lower.includes('pickup')) {
    return 'container-ops';
  }
  if (lower.includes('custom') || lower.includes('clearance') || lower.includes('duty')) {
    return 'customs';
  }
  if (node.kind === 'intermediateEvent' || lower.includes('vessel') || lower.includes('departure')) {
    return 'vessel-event';
  }
  if (lower.includes('bl') || lower.includes('bill of lading') || lower.includes('document')) {
    return 'documentation';
  }
  return 'generic';
}

function extractCarrierOutputs(evaluation: DmnEvaluationSummary | null): {
  carrier: string | null;
  transitDays: number | null;
  baseRateUsd: number | null;
} {
  if (!evaluation || evaluation.matchedRules.length === 0) {
    return { carrier: null, transitDays: null, baseRateUsd: null };
  }
  const outputs = evaluation.calculatedOutputs;
  let carrier: string | null = null;
  let transitDays: number | null = null;
  let baseRateUsd: number | null = null;

  for (const [k, v] of Object.entries(outputs)) {
    const lk = k.toLowerCase();
    const val = Array.isArray(v) ? v[0] : v;
    if (val === undefined || val === null || val === '') continue;
    if (!carrier && lk.includes('carrier')) {
      carrier = String(val);
    } else if (transitDays === null && (lk.includes('transit') || lk.includes('day'))) {
      const n = Number(val);
      if (Number.isFinite(n)) transitDays = n;
    } else if (baseRateUsd === null && (lk.includes('rate') || lk.includes('usd') || lk.includes('cost') || lk.includes('price'))) {
      const n = Number(val);
      if (Number.isFinite(n)) baseRateUsd = n;
    }
  }

  return { carrier, transitDays, baseRateUsd };
}

function evaluateGatewayConditionExpression(
  expr: string,
  variables: Record<string, string | number | boolean>
): boolean | null {
  const cleaned = expr.replace(/^=|\$\{|\}/g, '').trim();
  if (!cleaned) return null;

  // Match simple comparison expressions like `isHazardous == true`, `BaseRateUSD > 2500`, `gsidValid == false`
  const compMatch = cleaned.match(/^([a-zA-Z0-9_]+)\s*(===|==|!=|!==|>=|<=|>|<)\s*(.+)$/);
  if (compMatch) {
    const varName = compMatch[1];
    const op = compMatch[2];
    const rawRhs = compMatch[3].trim().replace(/^["']|["']$/g, '');

    // Case-insensitive lookup in variables
    const foundEntry = Object.entries(variables).find(
      ([k]) => k.toLowerCase() === varName.toLowerCase()
    );
    if (!foundEntry) return null;

    const lhs = foundEntry[1];
    const numLhs = Number(lhs);
    const numRhs = Number(rawRhs);
    const bothNumeric = !Number.isNaN(numLhs) && !Number.isNaN(numRhs) && rawRhs !== '';

    if (op === '==' || op === '===') {
      return bothNumeric
        ? numLhs === numRhs
        : String(lhs).toLowerCase() === rawRhs.toLowerCase();
    }
    if (op === '!=' || op === '!==') {
      return bothNumeric
        ? numLhs !== numRhs
        : String(lhs).toLowerCase() !== rawRhs.toLowerCase();
    }
    if (bothNumeric) {
      if (op === '>') return numLhs > numRhs;
      if (op === '>=') return numLhs >= numRhs;
      if (op === '<') return numLhs < numRhs;
      if (op === '<=') return numLhs <= numRhs;
    }
  }

  return null;
}

/**
 * Runs a full deterministic step-by-step BPMN simulation trace for the given BPMN XML,
 * DMN Carrier Selection table, and shipment test payload (GSID, POL, POD, ContainerType, etc.).
 */
export function runBpmnStepSimulation(
  bpmnXml: string,
  dmnTable: DmnDecisionTableDef | null,
  payload: BpmnSimulationPayload
): BpmnSimulationTrace {
  const graph = parseBpmnSimulationGraph(bpmnXml);
  const gsidTrace = validateSimulationGsid(payload);

  const dmnInputValues = dmnTable ? mapPayloadToDmnInputs(dmnTable, payload) : {};
  const dmnEvaluation = dmnTable ? evaluateDmnDecisionTable(dmnTable, dmnInputValues) : null;
  const { carrier, transitDays, baseRateUsd } = extractCarrierOutputs(dmnEvaluation);

  const steps: BpmnSimulationStep[] = [];
  const skippedNodeIds = new Set<string>();
  const skippedFlowIds = new Set<string>();

  if (!graph.startNodeId || graph.nodes.size === 0) {
    return {
      steps,
      skippedNodeIds: [],
      skippedFlowIds: [],
      gsidTrace,
      dmnTable,
      dmnEvaluation,
      dmnInputValues,
      selectedCarrier: carrier,
      transitDays,
      baseRateUsd,
      haltedAtStepIndex: null,
    };
  }

  const visited = new Set<string>();
  const queue: Array<{ nodeId: string; incomingFlowId?: string; gatewayNote?: string }> = [
    { nodeId: graph.startNodeId },
  ];

  let liveVars: Record<string, string | number | boolean> = {};
  let haltedAtStepIndex: number | null = null;
  let safety = 0;

  while (queue.length > 0 && safety < 80) {
    safety++;
    const current = queue.shift()!;
    if (visited.has(current.nodeId)) continue;
    const node = graph.nodes.get(current.nodeId);
    if (!node) continue;
    visited.add(node.id);

    const role = classifyStepRole(node);
    const delta: Record<string, string | number | boolean> = {};
    let status: StepOutcomeStatus = 'ok';
    let headline = node.name;
    let detail = `Executed ${node.rawType}.`;
    let canvasBadge = `Step ${steps.length + 1}`;
    let triggersDmn = false;
    let triggersGsidValidation = false;

    switch (role) {
      case 'start': {
        delta.GSID = gsidTrace.normalizedGsid || '(empty)';
        delta.Incoterm = payload.incoterm;
        headline = `Process started for ${gsidTrace.normalizedGsid || 'new shipment'}`;
        detail = `Initialized FCL export token with GSID ${gsidTrace.normalizedGsid || '(missing)'} on corridor ${payload.pol} → ${payload.pod}.`;
        canvasBadge = 'Start';
        break;
      }

      case 'booking-intake': {
        delta.GSID = gsidTrace.normalizedGsid || '(empty)';
        delta.POL = payload.pol.toUpperCase();
        delta.POD = payload.pod.toUpperCase();
        delta.ContainerType = payload.containerType;
        delta.CargoVolumeCBM = payload.cargoVolumeCbm;
        delta.CargoWeightKg = payload.cargoWeightKg;
        delta.IsHazardous = payload.isHazardous;
        headline = `Captured booking ${payload.pol.toUpperCase()} → ${payload.pod.toUpperCase()} (${payload.containerType})`;
        detail = `Ingested shipment payload for ${gsidTrace.normalizedGsid || '(missing GSID)'}: ${payload.cargoVolumeCbm} CBM · ${payload.cargoWeightKg.toLocaleString()} kg · ${payload.incoterm}${payload.isHazardous ? ' · Hazmat DG' : ''}.`;
        canvasBadge = `${payload.pol}→${payload.pod}`;
        break;
      }

      case 'gsid-validation': {
        triggersGsidValidation = true;
        delta.gsidValid = gsidTrace.valid;
        delta.gsidStatus = gsidTrace.valid ? 'VERIFIED' : 'FAILED';
        if (gsidTrace.extractedPortHint) {
          delta.gsidPortHint = gsidTrace.extractedPortHint;
        }
        if (gsidTrace.valid) {
          status = 'ok';
          headline = `GSID verified: ${gsidTrace.normalizedGsid}`;
          detail = gsidTrace.summary;
          canvasBadge = 'GSID OK';
        } else {
          status = 'error';
          headline = `GSID validation failed`;
          detail = gsidTrace.summary;
          canvasBadge = 'GSID Fail';
          if (haltedAtStepIndex === null) haltedAtStepIndex = steps.length;
        }
        break;
      }

      case 'dmn-carrier-selection': {
        triggersDmn = true;
        if (dmnEvaluation && dmnEvaluation.matchedRules.length > 0) {
          const primaryRule = dmnEvaluation.matchedRules[0];
          delta.dmnTable = dmnEvaluation.decisionTable.decisionName;
          delta.dmnMatchedRule = `Rule #${primaryRule.rule.ruleNumber}`;
          Object.entries(dmnEvaluation.calculatedOutputs).forEach(([k, v]) => {
            delta[k] = Array.isArray(v) ? v.join(', ') : v;
          });
          if (dmnEvaluation.status === 'UNIQUE_VIOLATION') {
            status = 'warning';
            headline = `DMN UNIQUE conflict (${dmnEvaluation.matchedRules.length} rules matched)`;
            detail = dmnEvaluation.errorMessage || 'Multiple rules matched under UNIQUE hit policy.';
            canvasBadge = 'DMN Conflict';
          } else {
            status = 'ok';
            const ratePart = baseRateUsd !== null ? ` · $${baseRateUsd.toLocaleString()}` : '';
            const transitPart = transitDays !== null ? ` · ${transitDays}d` : '';
            headline = `DMN matched Rule #${primaryRule.rule.ruleNumber} → ${carrier || 'Carrier Assigned'}`;
            detail = `Evaluated "${dmnEvaluation.decisionTable.decisionName}" (${dmnEvaluation.decisionTable.hitPolicy}) with POL=${payload.pol}, POD=${payload.pod}, Container=${payload.containerType} → ${carrier || 'Matched'}${transitPart}${ratePart}.`;
            canvasBadge = carrier ? `${carrier}${baseRateUsd !== null ? ` $${baseRateUsd}` : ''}` : `Rule #${primaryRule.rule.ruleNumber}`;
          }
        } else {
          status = 'warning';
          delta.dmnMatchedRule = 'NO_MATCH';
          delta.CarrierName = 'Manual Escalation';
          headline = 'No matching DMN carrier rule found';
          detail = `Evaluated "${dmnTable?.decisionName || 'Carrier Selection'}" for ${payload.pol} → ${payload.pod} (${payload.containerType}): 0 rules matched. Requires manual carrier desk quote.`;
          canvasBadge = 'No DMN Match';
        }
        break;
      }

      case 'carrier-confirmation': {
        const assignedCarrier = carrier || 'Manual Carrier Desk';
        delta.bookingStatus = carrier ? 'CONFIRMED' : 'PENDING_MANUAL_QUOTE';
        delta.assignedCarrier = assignedCarrier;
        status = carrier && gsidTrace.valid ? 'ok' : 'warning';
        headline = carrier
          ? `Confirmed booking with ${assignedCarrier}`
          : `Escalated booking to manual carrier desk`;
        detail = carrier
          ? `Transmitted GSID ${gsidTrace.normalizedGsid} to ${assignedCarrier} at base rate ${baseRateUsd !== null ? `$${baseRateUsd.toLocaleString()}` : 'contract tariff'}${transitDays !== null ? ` (${transitDays} days est. transit)` : ''}.`
          : `No DMN carrier rule matched ${payload.pol} → ${payload.pod}; awaiting manual carrier allocation for ${gsidTrace.normalizedGsid}.`;
        canvasBadge = carrier ? `${carrier} OK` : 'Manual';
        break;
      }

      case 'container-ops': {
        const assignedCarrier = carrier || 'Carrier';
        const lowerName = node.name.toLowerCase();
        if (lowerName.includes('gate-in') || lowerName.includes('port delivery')) {
          delta.vgmVerifiedKg = payload.cargoWeightKg;
          headline = `Port gate-in & SOLAS VGM (${payload.cargoWeightKg.toLocaleString()} kg)`;
          detail = `Submitted Verified Gross Mass for ${payload.containerType} (${gsidTrace.normalizedGsid}) at ${payload.pol.toUpperCase()} terminal for ${assignedCarrier}.`;
          canvasBadge = 'VGM OK';
        } else if (lowerName.includes('stuffing')) {
          headline = `Container stuffing (${payload.containerType} · ${payload.cargoVolumeCbm} CBM)`;
          detail = `Loaded ${payload.cargoVolumeCbm} CBM / ${payload.cargoWeightKg.toLocaleString()} kg into ${payload.containerType} under GSID ${gsidTrace.normalizedGsid}.`;
          canvasBadge = payload.containerType;
        } else {
          headline = `Empty ${payload.containerType} released by ${assignedCarrier}`;
          detail = `Issued empty equipment release order at ${payload.pol.toUpperCase()} depot for ${gsidTrace.normalizedGsid}.`;
          canvasBadge = `${payload.containerType} Release`;
        }
        break;
      }

      case 'customs': {
        delta.customsCleared = gsidTrace.valid;
        status = gsidTrace.valid ? 'ok' : 'warning';
        headline = `Customs clearance (${payload.pol.toUpperCase()} → ${payload.pod.toUpperCase()})`;
        detail = gsidTrace.valid
          ? `Filed export customs declaration under ${payload.incoterm} using verified GSID ${gsidTrace.normalizedGsid}${payload.isHazardous ? ' with IMO DG manifest' : ''}.`
          : `Customs filing flagged because GSID validation reported errors.`;
        canvasBadge = gsidTrace.valid ? `${payload.incoterm} Clear` : 'Hold';
        break;
      }

      case 'vessel-event': {
        delta.vesselStatus = 'DEPARTED';
        headline = transitDays !== null
          ? `Vessel departed ${payload.pol.toUpperCase()} (${transitDays}d to ${payload.pod.toUpperCase()})`
          : `Vessel departed ${payload.pol.toUpperCase()}`;
        detail = `${carrier || 'Assigned ocean carrier'} vessel sailed from ${payload.pol.toUpperCase()} bound for ${payload.pod.toUpperCase()} carrying ${gsidTrace.normalizedGsid}.`;
        canvasBadge = transitDays !== null ? `${transitDays}d Transit` : 'Sailed';
        break;
      }

      case 'documentation': {
        delta.billOfLadingIssued = true;
        headline = `Issued Master & House B/L for ${gsidTrace.normalizedGsid}`;
        detail = `Finalized ocean B/L referencing GSID ${gsidTrace.normalizedGsid}, carrier ${carrier || 'TBD'}, equipment ${payload.containerType}, and corridor ${payload.pol.toUpperCase()} → ${payload.pod.toUpperCase()}.`;
        canvasBadge = 'B/L Issued';
        break;
      }

      case 'gateway': {
        headline = `Evaluated gateway: ${node.name}`;
        detail = current.gatewayNote || `Evaluated outgoing branch conditions with current token variables.`;
        canvasBadge = 'Branch';
        break;
      }

      case 'end': {
        delta.workflowStatus = gsidTrace.valid && carrier ? 'COMPLETED' : 'COMPLETED_WITH_WARNINGS';
        status = gsidTrace.valid && carrier ? 'ok' : 'warning';
        headline = `Process completed for ${gsidTrace.normalizedGsid}`;
        detail = carrier
          ? `Shipment ${gsidTrace.normalizedGsid} completed via ${carrier} (${payload.pol.toUpperCase()} → ${payload.pod.toUpperCase()} · ${payload.containerType}${baseRateUsd !== null ? ` · $${baseRateUsd.toLocaleString()}` : ''}).`
          : `Shipment ${gsidTrace.normalizedGsid} finished with unresolved carrier/GSID warnings.`;
        canvasBadge = status === 'ok' ? 'Done' : 'Warn';
        break;
      }

      default: {
        headline = node.name;
        detail = current.gatewayNote || `Processed "${node.name}" for GSID ${gsidTrace.normalizedGsid} (${carrier || 'unassigned carrier'}).`;
        canvasBadge = `Step ${steps.length + 1}`;
        break;
      }
    }

    liveVars = { ...liveVars, ...delta };

    steps.push({
      stepIndex: steps.length,
      node,
      incomingFlowId: current.incomingFlowId,
      role,
      status,
      headline,
      detail,
      canvasBadge,
      variablesDelta: delta,
      variablesSnapshot: { ...liveVars },
      triggersDmn,
      triggersGsidValidation,
      gatewayDecisionNote: current.gatewayNote,
    });

    if (node.outgoing.length === 0) continue;

    if (
      node.kind === 'gateway' &&
      node.rawType.toLowerCase().includes('exclusive') &&
      node.outgoing.length > 1
    ) {
      let chosenEdge: SimGraphEdge | null = null;
      let reason = '';

      // 1. Try explicit BPMN conditionExpression first
      for (const edge of node.outgoing) {
        if (edge.conditionExpression) {
          const evalRes = evaluateGatewayConditionExpression(edge.conditionExpression, liveVars);
          if (evalRes === true) {
            chosenEdge = edge;
            reason = `Matched gateway expression "${edge.conditionExpression}" → ${edge.label || graph.nodes.get(edge.targetId)?.name || edge.targetId}.`;
            break;
          }
        }
      }

      // 2. Fallback to semantic label matching against GSID validity, Hazardous flag, or Carrier match
      if (!chosenEdge) {
        for (const edge of node.outgoing) {
          const lbl = edge.label.toLowerCase();
          if (!gsidTrace.valid && /(invalid|fail|reject|error|no)/.test(lbl)) {
            chosenEdge = edge;
            reason = `Routed to "${edge.label}" because GSID validation failed.`;
            break;
          }
          if (payload.isHazardous && /(yes|hazmat|dg|danger|inspect|true)/.test(lbl)) {
            chosenEdge = edge;
            reason = `Routed to "${edge.label}" because cargo is marked hazardous.`;
            break;
          }
          if (!payload.isHazardous && gsidTrace.valid && /(no|valid|standard|ok|approved|clear|pass|fcl|ocean)/.test(lbl)) {
            chosenEdge = edge;
            reason = `Routed to "${edge.label}" based on verified shipment payload.`;
            break;
          }
        }
      }

      if (!chosenEdge) {
        chosenEdge = node.outgoing[0];
        reason = `Selected default path → "${chosenEdge.label || graph.nodes.get(chosenEdge.targetId)?.name || chosenEdge.targetId}".`;
      }

      for (const edge of node.outgoing) {
        if (edge.flowId !== chosenEdge.flowId) {
          if (edge.flowId) skippedFlowIds.add(edge.flowId);
          skippedNodeIds.add(edge.targetId);
        }
      }

      queue.push({
        nodeId: chosenEdge.targetId,
        incomingFlowId: chosenEdge.flowId,
        gatewayNote: reason,
      });
    } else {
      for (const edge of node.outgoing) {
        if (!visited.has(edge.targetId)) {
          queue.push({ nodeId: edge.targetId, incomingFlowId: edge.flowId });
        }
      }
    }
  }

  for (const nodeId of graph.nodes.keys()) {
    if (!visited.has(nodeId)) {
      skippedNodeIds.add(nodeId);
    }
  }

  return {
    steps,
    skippedNodeIds: Array.from(skippedNodeIds),
    skippedFlowIds: Array.from(skippedFlowIds),
    gsidTrace,
    dmnTable,
    dmnEvaluation,
    dmnInputValues,
    selectedCarrier: carrier,
    transitDays,
    baseRateUsd,
    haltedAtStepIndex,
  };
}
