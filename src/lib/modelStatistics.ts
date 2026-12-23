/**
 * Pure model structural statistics analyzer for BPMN, DMN, and Form models.
 * Extracted from MetadataPanel for clarity, testability, and clean modularity.
 */

export interface StatTypeCount {
  type: string;
  label: string;
  count: number;
}

export interface ModelStatistics {
  totalElements: number;
  totalGateways: number;
  totalTasks: number;
  totalConnections: number;
  connectionTypes: StatTypeCount[];
  taskTypes: StatTypeCount[];
  gatewayTypes: StatTypeCount[];
}

export const EMPTY_MODEL_STATISTICS: ModelStatistics = {
  totalElements: 0,
  totalGateways: 0,
  totalTasks: 0,
  totalConnections: 0,
  connectionTypes: [],
  taskTypes: [],
  gatewayTypes: [],
};

export function computeModelStatistics(
  rawModelData: string | null | undefined,
  activeTab: string
): ModelStatistics {
  if (!rawModelData) {
    return EMPTY_MODEL_STATISTICS;
  }

  if (activeTab === 'bpmn') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawModelData, 'text/xml');
      const allElements = Array.from(doc.querySelectorAll('*'));

      let totalGateways = 0;
      let totalTasks = 0;
      let totalConnections = 0;
      let totalEvents = 0;
      let totalPools = 0;
      let totalArtifacts = 0;

      const connectionMap: Record<string, number> = {};
      const taskMap: Record<string, number> = {};
      const gatewayMap: Record<string, number> = {};

      allElements.forEach((el) => {
        const rawName = el.tagName.replace(/^.*:/, '').toLowerCase();

        if (rawName.endsWith('gateway') || rawName.includes('gateway')) {
          totalGateways++;
          const label = rawName.includes('exclusive')
            ? 'Exclusive (XOR)'
            : rawName.includes('parallel')
            ? 'Parallel (AND)'
            : rawName.includes('inclusive')
            ? 'Inclusive (OR)'
            : rawName.includes('eventbased')
            ? 'Event-Based'
            : rawName.includes('complex')
            ? 'Complex'
            : 'Gateway';
          gatewayMap[label] = (gatewayMap[label] || 0) + 1;
        } else if (
          rawName.endsWith('task') ||
          rawName === 'task' ||
          rawName === 'callactivity' ||
          rawName === 'subprocess' ||
          rawName === 'transaction'
        ) {
          totalTasks++;
          const label =
            rawName === 'usertask'
              ? 'User Task'
              : rawName === 'servicetask'
              ? 'Service Task'
              : rawName === 'businessruletask'
              ? 'Business Rule Task'
              : rawName === 'manualtask'
              ? 'Manual Task'
              : rawName === 'scripttask'
              ? 'Script Task'
              : rawName === 'sendtask'
              ? 'Send Task'
              : rawName === 'receivetask'
              ? 'Receive Task'
              : rawName === 'subprocess'
              ? 'Subprocess'
              : rawName === 'callactivity'
              ? 'Call Activity'
              : 'Task';
          taskMap[label] = (taskMap[label] || 0) + 1;
        } else if (
          rawName === 'sequenceflow' ||
          rawName === 'messageflow' ||
          rawName === 'association' ||
          rawName === 'datainputassociation' ||
          rawName === 'dataoutputassociation'
        ) {
          totalConnections++;
          const label =
            rawName === 'sequenceflow'
              ? 'Sequence Flow'
              : rawName === 'messageflow'
              ? 'Message Flow'
              : rawName === 'datainputassociation'
              ? 'Data Input Assoc.'
              : rawName === 'dataoutputassociation'
              ? 'Data Output Assoc.'
              : 'Association';
          connectionMap[label] = (connectionMap[label] || 0) + 1;
        } else if (rawName.endsWith('event')) {
          totalEvents++;
        } else if (rawName === 'participant' || rawName === 'lane') {
          totalPools++;
        } else if (
          rawName.includes('dataobject') ||
          rawName.includes('datastore') ||
          rawName.includes('annotation') ||
          rawName === 'group'
        ) {
          totalArtifacts++;
        }
      });

      const toSortedList = (map: Record<string, number>): StatTypeCount[] =>
        Object.entries(map)
          .map(([label, count]) => ({ type: label, label, count }))
          .sort((a, b) => b.count - a.count);

      const totalElements =
        totalGateways + totalTasks + totalConnections + totalEvents + totalPools + totalArtifacts;

      return {
        totalElements: totalElements || allElements.length,
        totalGateways,
        totalTasks,
        totalConnections,
        connectionTypes: toSortedList(connectionMap),
        taskTypes: toSortedList(taskMap),
        gatewayTypes: toSortedList(gatewayMap),
      };
    } catch (e) {
      console.warn('Error parsing BPMN statistics:', e);
    }
  } else if (activeTab === 'dmn') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawModelData, 'text/xml');

      const decisions = doc.querySelectorAll('decision, bpmn\\:decision').length;
      const bkms = doc.querySelectorAll('businessKnowledgeModel').length;
      const inputs = doc.querySelectorAll('inputData').length;
      const rules = doc.querySelectorAll('rule').length;
      const tables = doc.querySelectorAll('decisionTable').length;
      const expressions = doc.querySelectorAll('literalExpression').length;

      const infoReqs = doc.querySelectorAll('informationRequirement').length;
      const authReqs = doc.querySelectorAll('authorityRequirement').length;
      const knowReqs = doc.querySelectorAll('knowledgeRequirement').length;
      const assoc = doc.querySelectorAll('association').length;

      const totalGateways = tables + expressions;
      const totalTasks = decisions + bkms + inputs;
      const totalConnections = infoReqs + authReqs + knowReqs + assoc;

      const connectionTypes = [
        { type: 'infoReq', label: 'Information Requirement', count: infoReqs },
        { type: 'authReq', label: 'Authority Requirement', count: authReqs },
        { type: 'knowReq', label: 'Knowledge Requirement', count: knowReqs },
        { type: 'assoc', label: 'Association', count: assoc },
      ].filter((c) => c.count > 0);

      const taskTypes = [
        { type: 'decision', label: 'Decisions', count: decisions },
        { type: 'input', label: 'Input Data', count: inputs },
        { type: 'bkm', label: 'Business Knowledge', count: bkms },
        { type: 'rule', label: 'Decision Rules', count: rules },
      ].filter((t) => t.count > 0);

      const gatewayTypes = [
        { type: 'table', label: 'Decision Tables', count: tables },
        { type: 'expr', label: 'Literal Expressions', count: expressions },
      ].filter((g) => g.count > 0);

      return {
        totalElements: totalTasks + totalConnections + rules,
        totalGateways,
        totalTasks,
        totalConnections,
        connectionTypes,
        taskTypes,
        gatewayTypes,
      };
    } catch (e) {
      console.warn('Error parsing DMN statistics:', e);
    }
  } else if (activeTab === 'form') {
    try {
      const schema = JSON.parse(rawModelData);
      let fields = 0;
      let conditionals = 0;
      let actions = 0;
      const fieldTypes: Record<string, number> = {};

      const walk = (components: any[]) => {
        (components || []).forEach((c) => {
          fields++;
          const t = c.type || 'field';
          fieldTypes[t] = (fieldTypes[t] || 0) + 1;
          if (c.conditional || c.validate) conditionals++;
          if (c.action || c.type === 'button') actions++;
          if (c.components) {
            walk(c.components);
          }
        });
      };
      walk(schema.components || []);

      const connectionTypes = [
        { type: 'actions', label: 'Action & Submit Handlers', count: actions },
        { type: 'validators', label: 'Validation Rules', count: conditionals },
      ].filter((c) => c.count > 0);

      const taskTypes = Object.entries(fieldTypes)
        .map(([type, count]) => ({
          type,
          label: type.charAt(0).toUpperCase() + type.slice(1),
          count,
        }))
        .sort((a, b) => b.count - a.count);

      return {
        totalElements: fields,
        totalGateways: conditionals,
        totalTasks: fields,
        totalConnections: actions + conditionals,
        connectionTypes,
        taskTypes,
        gatewayTypes: [{ type: 'conditions', label: 'Conditional Logic', count: conditionals }],
      };
    } catch (e) {
      console.warn('Error parsing Form statistics:', e);
    }
  }

  return EMPTY_MODEL_STATISTICS;
}
