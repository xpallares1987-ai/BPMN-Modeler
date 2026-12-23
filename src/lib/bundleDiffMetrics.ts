/**
 * @fileoverview Lightweight structural diff summary helpers comparing the active
 * workspace layer against incoming ZIP bundle payloads prior to selective restore.
 */

import { LogisticsResource, TaskResourceAssignment } from './storage';

export interface LayerDiffDelta {
  label: string;
  current: number;
  incoming: number;
  delta: number;
}

export interface LayerDiffSummary {
  isIdentical: boolean;
  deltas: LayerDiffDelta[];
}

function normalizeText(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim();
}

function parseXmlDocument(xml: string): Document | null {
  if (typeof DOMParser === 'undefined') return null;
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) return null;
    return doc;
  } catch {
    return null;
  }
}

function countBpmnMetrics(xml: string) {
  const doc = parseXmlDocument(xml);
  if (!doc) {
    return { tasks: 0, gateways: 0, events: 0, flows: 0 };
  }
  const elements = Array.from(doc.getElementsByTagName('*'));
  let tasks = 0;
  let gateways = 0;
  let events = 0;
  let flows = 0;

  for (const el of elements) {
    const name = (el.localName || el.nodeName || '').replace(/^[^:]+:/, '');
    if (
      name === 'task' ||
      name === 'userTask' ||
      name === 'serviceTask' ||
      name === 'scriptTask' ||
      name === 'businessRuleTask' ||
      name === 'manualTask' ||
      name === 'sendTask' ||
      name === 'receiveTask' ||
      name === 'callActivity' ||
      name === 'subProcess'
    ) {
      tasks++;
    } else if (name.endsWith('Gateway')) {
      gateways++;
    } else if (name.endsWith('Event')) {
      events++;
    } else if (name === 'sequenceFlow') {
      flows++;
    }
  }
  return { tasks, gateways, events, flows };
}

function countDmnMetrics(xml: string) {
  const doc = parseXmlDocument(xml);
  if (!doc) {
    return { decisions: 0, rules: 0, inputs: 0, outputs: 0 };
  }
  const elements = Array.from(doc.getElementsByTagName('*'));
  let decisions = 0;
  let rules = 0;
  let inputs = 0;
  let outputs = 0;

  for (const el of elements) {
    const name = (el.localName || el.nodeName || '').replace(/^[^:]+:/, '');
    if (name === 'decision') decisions++;
    else if (name === 'rule') rules++;
    else if (name === 'input') inputs++;
    else if (name === 'output') outputs++;
  }
  return { decisions, rules, inputs, outputs };
}

function countComponentsRecursive(components: unknown): { total: number; inputs: number } {
  if (!Array.isArray(components)) return { total: 0, inputs: 0 };
  let total = 0;
  let inputs = 0;
  for (const comp of components) {
    if (!comp || typeof comp !== 'object') continue;
    total++;
    const type = String((comp as any).type || '').toLowerCase();
    if (type && type !== 'text' && type !== 'group' && type !== 'spacer' && type !== 'separator' && type !== 'button') {
      inputs++;
    }
    if (Array.isArray((comp as any).components)) {
      const nested = countComponentsRecursive((comp as any).components);
      total += nested.total;
      inputs += nested.inputs;
    }
  }
  return { total, inputs };
}

function countFormMetrics(jsonStr: string) {
  try {
    const parsed = JSON.parse(jsonStr.replace(/^\uFEFF/, ''));
    const counts = countComponentsRecursive(parsed?.components);
    return { fields: counts.total, inputs: counts.inputs };
  } catch {
    return { fields: 0, inputs: 0 };
  }
}

export function computeBpmnDiffSummary(currentXml: string, incomingXml: string): LayerDiffSummary {
  const cur = countBpmnMetrics(currentXml);
  const inc = countBpmnMetrics(incomingXml);
  return {
    isIdentical: normalizeText(currentXml) === normalizeText(incomingXml),
    deltas: [
      { label: 'Tasks', current: cur.tasks, incoming: inc.tasks, delta: inc.tasks - cur.tasks },
      { label: 'Gateways', current: cur.gateways, incoming: inc.gateways, delta: inc.gateways - cur.gateways },
      { label: 'Events', current: cur.events, incoming: inc.events, delta: inc.events - cur.events },
      { label: 'Flows', current: cur.flows, incoming: inc.flows, delta: inc.flows - cur.flows },
    ],
  };
}

export function computeDmnDiffSummary(currentXml: string, incomingXml: string): LayerDiffSummary {
  const cur = countDmnMetrics(currentXml);
  const inc = countDmnMetrics(incomingXml);
  return {
    isIdentical: normalizeText(currentXml) === normalizeText(incomingXml),
    deltas: [
      { label: 'Decisions', current: cur.decisions, incoming: inc.decisions, delta: inc.decisions - cur.decisions },
      { label: 'Rules', current: cur.rules, incoming: inc.rules, delta: inc.rules - cur.rules },
      { label: 'Inputs', current: cur.inputs, incoming: inc.inputs, delta: inc.inputs - cur.inputs },
      { label: 'Outputs', current: cur.outputs, incoming: inc.outputs, delta: inc.outputs - cur.outputs },
    ],
  };
}

export function computeFormDiffSummary(currentJson: string, incomingJson: string): LayerDiffSummary {
  const cur = countFormMetrics(currentJson);
  const inc = countFormMetrics(incomingJson);
  let isIdentical = false;
  try {
    isIdentical =
      JSON.stringify(JSON.parse(currentJson.replace(/^\uFEFF/, ''))) ===
      JSON.stringify(JSON.parse(incomingJson.replace(/^\uFEFF/, '')));
  } catch {
    isIdentical = normalizeText(currentJson) === normalizeText(incomingJson);
  }
  return {
    isIdentical,
    deltas: [
      { label: 'Components', current: cur.fields, incoming: inc.fields, delta: inc.fields - cur.fields },
      { label: 'Input Fields', current: cur.inputs, incoming: inc.inputs, delta: inc.inputs - cur.inputs },
    ],
  };
}

export function computeResourcesDiffSummary(
  currentResources: LogisticsResource[],
  currentAssignments: Record<string, TaskResourceAssignment>,
  incomingResources: LogisticsResource[],
  incomingAssignments: Record<string, TaskResourceAssignment>
): LayerDiffSummary {
  const curRes = currentResources.length;
  const incRes = incomingResources.length;
  const curAssign = Object.keys(currentAssignments || {}).length;
  const incAssign = Object.keys(incomingAssignments || {}).length;
  const isIdentical =
    JSON.stringify(currentResources) === JSON.stringify(incomingResources) &&
    JSON.stringify(currentAssignments) === JSON.stringify(incomingAssignments);

  return {
    isIdentical,
    deltas: [
      { label: 'Resources', current: curRes, incoming: incRes, delta: incRes - curRes },
      { label: 'Assignments', current: curAssign, incoming: incAssign, delta: incAssign - curAssign },
    ],
  };
}
