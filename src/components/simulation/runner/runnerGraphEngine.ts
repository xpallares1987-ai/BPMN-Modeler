/**
 * @fileoverview Pure form-normalization, BPMN graph parsing, and execution path
 * traversal helpers extracted from `FormDmnBpmnRunner`.
 */

import { formatUsd, type FclContainerSize } from '../../../lib/fclFreightCalculator';

export interface FormFieldDescriptor {
  key: string;
  label: string;
  type: string;
  values?: Array<{ label: string; value: string }>;
  defaultUnit?: string;
  unitOptions?: Array<{ label: string; value: string }>;
  required?: boolean;
}

export interface BpmnFlowNode {
  id: string;
  name: string;
  kind:
    | 'startEvent'
    | 'endEvent'
    | 'task'
    | 'businessRuleTask'
    | 'userTask'
    | 'serviceTask'
    | 'sendTask'
    | 'receiveTask'
    | 'gateway'
    | 'other';
  rawType: string;
  outgoing: Array<{ flowId: string; targetId: string; label: string }>;
}

export interface ExecutionStepRecord {
  stepIndex: number;
  node: BpmnFlowNode;
  incomingFlowId?: string;
  note: string;
  dmnCarrierBadge?: string;
  costBadgeUsd?: number;
  isGatewayDecision?: boolean;
}

export interface ExecutionPathResult {
  steps: ExecutionStepRecord[];
  skippedNodeIds: Set<string>;
  skippedFlowIds: Set<string>;
}

export function flattenFormComponents(components: any[] = []): FormFieldDescriptor[] {
  const result: FormFieldDescriptor[] = [];
  const walk = (list: any[]) => {
    for (const comp of list) {
      if (!comp || typeof comp !== 'object') continue;
      if (Array.isArray(comp.components)) {
        walk(comp.components);
      }
      if (typeof comp.key === 'string' && comp.key.trim().length > 0) {
        result.push({
          key: comp.key.trim(),
          label:
            typeof comp.label === 'string' && comp.label.trim()
              ? comp.label.trim()
              : comp.key.trim(),
          type: String(comp.type || 'textfield'),
          values: Array.isArray(comp.values)
            ? comp.values
                .filter((v: any) => v && v.value !== undefined)
                .map((v: any) => ({ label: String(v.label ?? v.value), value: String(v.value) }))
            : undefined,
          defaultUnit: typeof comp.defaultUnit === 'string' ? comp.defaultUnit : undefined,
          unitOptions: Array.isArray(comp.unitOptions)
            ? comp.unitOptions.map((u: any) => ({
                label: String(u.label ?? u.value),
                value: String(u.value),
              }))
            : undefined,
          required: Boolean(comp.validate?.required),
        });
      }
    }
  };
  walk(components);
  return result;
}

export function buildDefaultFormValues(fields: FormFieldDescriptor[]): Record<string, any> {
  const values: Record<string, any> = {};
  for (const field of fields) {
    const k = field.key.toLowerCase();
    if (field.type === 'checkbox') {
      values[field.key] = false;
    } else if (field.type === 'weightWithUnit') {
      values[field.key] = { value: 18500, unit: field.defaultUnit || 'KG' };
    } else if (field.type === 'select' || field.type === 'radio') {
      values[field.key] = field.values?.[0]?.value ?? '';
    } else if (field.type === 'number') {
      if (k.includes('volume') || k.includes('cbm')) values[field.key] = 42;
      else if (k.includes('value') || k.includes('invoice')) values[field.key] = 68000;
      else values[field.key] = 1;
    } else if (k.includes('gsid') || k.includes('booking') || k.includes('ref')) {
      values[field.key] = 'SHP-2026-8841';
    } else if (k.includes('shipper')) {
      values[field.key] = 'Pacific Precision Mfg. Ltd.';
    } else if (k.includes('consignee')) {
      values[field.key] = 'EuroPort Industrial GmbH';
    } else {
      values[field.key] = 'Standard';
    }
  }
  return values;
}

export function portCodeToRegion(portCode: string): string {
  const code = String(portCode || '').toUpperCase();
  if (/(CN|SG|JP|KR|TW|HK|VN|MY|TH|IN|SHANGHAI|SHENZHEN|SINGAPORE)/.test(code)) return 'Asia';
  if (/(EU|NL|DE|ES|FR|GB|BE|IT|ROTTERDAM|HAMBURG|BARCELONA|ANTWERP)/.test(code)) return 'Europe';
  if (/(US|CA|MX|NEW YORK|LOS ANGELES|SAVANNAH|HOUSTON)/.test(code)) return 'North America';
  return 'Asia';
}

export function extractWeightKg(formValues: Record<string, any>): number {
  for (const [key, val] of Object.entries(formValues)) {
    if (!key.toLowerCase().includes('weight')) continue;
    if (val && typeof val === 'object' && 'value' in val) {
      const raw = Number(val.value) || 0;
      const unit = String(val.unit || 'KG').toUpperCase();
      if (unit === 'MT') return raw * 1000;
      if (unit === 'LBS') return Math.round(raw * 0.453592);
      return raw;
    }
    const parsed = Number(val);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 18500;
}

export function normalizeContainerSize(raw: string | undefined): FclContainerSize {
  const upper = String(raw || '').toUpperCase();
  if (upper.includes('45')) return '45HC';
  if (upper.includes('RF') || upper.includes('REEFER')) return '40RF';
  if (upper.includes('40HC') || upper.includes("40' HC")) return '40HC';
  if (upper.includes('40')) return '40DC';
  return '20DC';
}

export function parseBpmnGraph(xml: string): {
  nodes: Map<string, BpmnFlowNode>;
  startNodeId: string | null;
} {
  const nodes = new Map<string, BpmnFlowNode>();
  if (!xml || !xml.trim()) return { nodes, startNodeId: null };

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) return { nodes, startNodeId: null };

    const allEls = Array.from(doc.getElementsByTagName('*'));
    const flowNodesTags = new Set([
      'startEvent',
      'endEvent',
      'task',
      'userTask',
      'serviceTask',
      'businessRuleTask',
      'scriptTask',
      'sendTask',
      'receiveTask',
      'manualTask',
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
      if (!flowNodesTags.has(localName)) continue;
      const id = el.getAttribute('id');
      if (!id) continue;

      let kind: BpmnFlowNode['kind'] = 'other';
      if (localName === 'startEvent') {
        kind = 'startEvent';
        if (!startNodeId) startNodeId = id;
      } else if (localName === 'endEvent') {
        kind = 'endEvent';
      } else if (localName === 'businessRuleTask') {
        kind = 'businessRuleTask';
      } else if (localName === 'userTask') {
        kind = 'userTask';
      } else if (localName === 'serviceTask') {
        kind = 'serviceTask';
      } else if (localName === 'sendTask') {
        kind = 'sendTask';
      } else if (localName === 'receiveTask') {
        kind = 'receiveTask';
      } else if (localName.toLowerCase().includes('gateway')) {
        kind = 'gateway';
      } else if (
        localName.toLowerCase().includes('task') ||
        localName === 'callActivity' ||
        localName === 'subProcess'
      ) {
        kind = 'task';
      }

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
      const sourceNode = nodes.get(sourceRef);
      if (sourceNode && targetRef && nodes.has(targetRef)) {
        sourceNode.outgoing.push({ flowId, targetId: targetRef, label });
      }
    }

    if (!startNodeId && nodes.size > 0) {
      startNodeId = Array.from(nodes.keys())[0];
    }

    return { nodes, startNodeId };
  } catch (err) {
    console.warn('[runnerGraphEngine] Failed to parse BPMN XML graph:', err);
    return { nodes, startNodeId: null };
  }
}

export function buildExecutionPath(
  graph: { nodes: Map<string, BpmnFlowNode>; startNodeId: string | null },
  context: {
    carrier: string;
    routingPath: string;
    containerType: string;
    isHazardous: boolean;
    totalLandedUsd: number;
    customsDutyVatUsd: number;
    dmnMatchedRuleNumber?: number;
    dmnTableName?: string;
  }
): ExecutionPathResult {
  const steps: ExecutionStepRecord[] = [];
  const skippedNodeIds = new Set<string>();
  const skippedFlowIds = new Set<string>();
  if (!graph.startNodeId || graph.nodes.size === 0) {
    return { steps, skippedNodeIds, skippedFlowIds };
  }

  const visited = new Set<string>();
  const queue: Array<{ nodeId: string; incomingFlowId?: string; branchReason?: string }> = [
    { nodeId: graph.startNodeId },
  ];

  let safety = 0;
  while (queue.length > 0 && safety < 60) {
    safety++;
    const current = queue.shift()!;
    if (visited.has(current.nodeId)) continue;
    const node = graph.nodes.get(current.nodeId);
    if (!node) continue;
    visited.add(node.id);

    const lowerName = node.name.toLowerCase();
    let note = current.branchReason || `Executed ${node.rawType}`;
    let dmnCarrierBadge: string | undefined;
    let costBadgeUsd: number | undefined;

    if (node.kind === 'startEvent') {
      note = `Triggered process instance from Camunda Form booking payload.`;
    } else if (
      node.kind === 'businessRuleTask' ||
      lowerName.includes('carrier') ||
      lowerName.includes('route') ||
      lowerName.includes('rate') ||
      lowerName.includes('quote') ||
      lowerName.includes('book')
    ) {
      dmnCarrierBadge = context.carrier;
      costBadgeUsd = Math.round(context.totalLandedUsd);
      note = context.dmnMatchedRuleNumber
        ? `Evaluated DMN "${context.dmnTableName || 'Carrier Rules'}" (Rule #${context.dmnMatchedRuleNumber}) → Selected ${context.carrier} · ${context.containerType} (${formatUsd(context.totalLandedUsd)}).`
        : `Assigned carrier ${context.carrier} · ${context.containerType} (${formatUsd(context.totalLandedUsd)}).`;
    } else if (
      lowerName.includes('custom') ||
      lowerName.includes('duty') ||
      lowerName.includes('clear') ||
      lowerName.includes('export')
    ) {
      costBadgeUsd = Math.round(context.customsDutyVatUsd);
      note = `Processed customs & compliance filing · Duty + VAT estimate ${formatUsd(context.customsDutyVatUsd)}.`;
    } else if (
      lowerName.includes('hazmat') ||
      lowerName.includes('dg') ||
      lowerName.includes('danger')
    ) {
      note = context.isHazardous
        ? `Hazardous DG Class screening enforced for ${context.carrier} approval.`
        : `Standard non-DG screening verified.`;
    } else if (node.kind === 'endEvent') {
      note = `Shipment workflow completed · Carrier ${context.carrier} · All-in ${formatUsd(context.totalLandedUsd + context.customsDutyVatUsd)}.`;
    }

    steps.push({
      stepIndex: steps.length,
      node,
      incomingFlowId: current.incomingFlowId,
      note,
      dmnCarrierBadge,
      costBadgeUsd,
      isGatewayDecision: node.kind === 'gateway',
    });

    if (node.outgoing.length === 0) continue;

    if (
      node.kind === 'gateway' &&
      node.rawType.toLowerCase().includes('exclusive') &&
      node.outgoing.length > 1
    ) {
      const pickBranch = () => {
        for (const edge of node.outgoing) {
          const lbl = edge.label.toLowerCase();
          if (context.isHazardous && /(yes|hazmat|dg|inspect|true|high|danger)/.test(lbl)) {
            return {
              edge,
              reason: `Gateway routed via "${edge.label || 'Hazmat branch'}" (Hazardous cargo = true).`,
            };
          }
          if (
            !context.isHazardous &&
            /(no|standard|ok|approved|clear|pass|false|normal|sea|fcl)/.test(lbl)
          ) {
            return {
              edge,
              reason: `Gateway routed via "${edge.label || 'Standard branch'}" (DMN carrier ${context.carrier}).`,
            };
          }
        }
        const first = node.outgoing[0];
        return {
          edge: first,
          reason: `Gateway evaluated active payload → proceeded to "${first.label || graph.nodes.get(first.targetId)?.name || first.targetId}".`,
        };
      };
      const chosen = pickBranch();
      for (const edge of node.outgoing) {
        if (edge.flowId !== chosen.edge.flowId) {
          if (edge.flowId) skippedFlowIds.add(edge.flowId);
          skippedNodeIds.add(edge.targetId);
        }
      }
      queue.push({
        nodeId: chosen.edge.targetId,
        incomingFlowId: chosen.edge.flowId,
        branchReason: chosen.reason,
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

  return { steps, skippedNodeIds, skippedFlowIds };
}
