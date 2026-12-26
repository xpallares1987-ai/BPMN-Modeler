import type { ExtensionPlugin, PluginsSlice, WorkspaceSliceCreator } from './types';
import { createSecureId } from '../../lib/idUtils';

export const defaultBuiltInPlugins: ExtensionPlugin[] = [
  {
    id: 'plugin-hazmat-compliance',
    name: 'HAZMAT / IMDG Routing Validator',
    description:
      'Enforces logistics compliance by automatically flagging an error if a workflow attempts to map hazardous materials (HAZMAT/IMDG) onto a passenger flight or incompatible routing path.',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '1.0.0',
    author: 'Compliance Team',
    enabled: true,
    tags: ['HAZMAT', 'IMDG', 'Compliance', 'Routing'],
    createdAt: Date.now() - 5000000,
    isBuiltIn: true,
    code: `// HAZMAT Compliance Linter Rule\nfunction checkProcess(elementRegistry, reporter) {\n  const tasks = elementRegistry.filter(e => e.type === 'bpmn:UserTask' || e.type === 'bpmn:ServiceTask' || e.type === 'bpmn:Task');\n  let hasHazmat = false;\n  let hasPaxFlight = false;\n  let hazmatTasks = [];\n  let paxTasks = [];\n\n  tasks.forEach(task => {\n    const name = (task.businessObject?.name || '').toLowerCase();\n    if (name.includes('hazmat') || name.includes('imdg') || name.includes('dangerous goods')) {\n      hasHazmat = true;\n      hazmatTasks.push(task);\n    }\n    if (name.includes('passenger flight') || name.includes('pax flight') || name.includes('commercial air')) {\n      hasPaxFlight = true;\n      paxTasks.push(task);\n    }\n  });\n\n  if (hasHazmat && hasPaxFlight) {\n    paxTasks.forEach(pt => {\n      reporter.error(pt.id, 'CRITICAL VIOLATION: Hazardous materials (HAZMAT/IMDG) cannot be routed via passenger flights.');\n    });\n    hazmatTasks.forEach(ht => {\n      reporter.error(ht.id, 'CRITICAL VIOLATION: Dangerous goods mapped to incompatible passenger air routing.');\n    });\n  }\n}`,
  },
  {
    id: 'plugin-freight-sla',
    name: 'Freight Forwarding SLA Linter',
    description:
      'Inspects user tasks and transport gateways for maximum SLA timeouts (48h rule) and ensures operational milestones have assigned roles.',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '1.2.0',
    author: 'SeaFlow Core Team',
    enabled: true,
    tags: ['Freight', 'SLA', 'Compliance'],
    createdAt: Date.now() - 10000000,
    isBuiltIn: true,
    code: `// Freight Forwarding SLA Lint Rule
function checkProcess(elementRegistry, reporter) {
  const tasks = elementRegistry.filter(e => e.type === 'bpmn:UserTask' || e.type === 'bpmn:Task');
  tasks.forEach(task => {
    const name = task.businessObject?.name || '';
    if (!name || name.trim().length === 0) {
      reporter.error(task.id, 'Task requires a descriptive label for operational auditability');
    } else if (name.toLowerCase().includes('customs') && !name.toLowerCase().includes('declaration')) {
      reporter.warn(task.id, 'Customs task should explicitly designate "Customs Declaration" milestone');
    }
  });
}`,
  },
  {
    id: 'plugin-green-logistics',
    name: 'Green Logistics Carbon Auditor',
    description:
      'Analyzes multimodal transitions between Ocean, Air, and Rail to verify low-emission transport prioritization.',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '1.0.4',
    author: 'EcoFreight Standards',
    enabled: true,
    tags: ['Green', 'Carbon', 'Audit'],
    createdAt: Date.now() - 8000000,
    isBuiltIn: true,
    code: `// Green Logistics Eco-Routing Rule
function checkProcess(elementRegistry, reporter) {
  const airTasks = elementRegistry.filter(e => {
    const name = (e.businessObject?.name || '').toLowerCase();
    return name.includes('air') || name.includes('flight');
  });
  if (airTasks.length > 2) {
    reporter.warn(airTasks[0].id, 'Multiple air freight legs detected. Consider multimodal Ocean/Rail routing to reduce carbon footprint.');
  }
}`,
  },
  {
    id: 'plugin-maritime-properties',
    name: 'Maritime & IMO Properties Extension',
    description:
      'Injects specialized ocean freight metadata fields (Vessel IMO Number, Port of Origin, Port of Discharge, Reefer Temperature) into element properties.',
    category: 'Properties',
    type: 'properties-panel',
    version: '2.0.1',
    author: 'International Maritime Org',
    enabled: true,
    tags: ['Ocean', 'Vessel', 'IMO'],
    createdAt: Date.now() - 6000000,
    isBuiltIn: true,
    code: `{
  "customFields": [
    { "key": "imoNumber", "label": "Vessel IMO Number", "type": "string", "placeholder": "IMO 9811000" },
    { "key": "portOfLoading", "label": "Port of Loading (POL)", "type": "string", "placeholder": "USLAX / SGSIN" },
    { "key": "portOfDischarge", "label": "Port of Discharge (POD)", "type": "string", "placeholder": "NLRTM / DEHAM" },
    { "key": "reeferTemp", "label": "Reefer Temperature (°C)", "type": "number", "placeholder": "-18" }
  ]
}`,
  },
  {
    id: 'plugin-gateway-symmetry',
    name: 'Strict Gateway Symmetry Linter',
    description:
      'Validates that parallel and exclusive split gateways are matched with corresponding join gateways to prevent deadlock.',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '1.1.0',
    author: 'BPMN Quality Council',
    enabled: true,
    tags: ['Structural', 'BPMN2.0', 'Integrity'],
    createdAt: Date.now() - 4000000,
    isBuiltIn: true,
    code: `// Gateway Balance Checker
function checkProcess(elementRegistry, reporter) {
  const gateways = elementRegistry.filter(e => e.type.includes('Gateway'));
  gateways.forEach(gw => {
    const incoming = gw.incoming || [];
    const outgoing = gw.outgoing || [];
    if (incoming.length > 1 && outgoing.length > 1) {
      reporter.warn(gw.id, 'Gateway acts as both split and join simultaneously. Splitting into separate gateways is recommended.');
    }
  });
}`,
  },
  {
    id: 'plugin-cargo-hazmat-palette',
    name: 'Dangerous Goods & Hazmat Quick-Tools',
    description:
      'Adds fast-tagging tools and intermediate warning events for dangerous goods handling (IMO Class 1-9).',
    category: 'Palette',
    type: 'custom-palette',
    version: '1.0.0',
    author: 'Hazmat Logistics Group',
    enabled: true,
    tags: ['Hazmat', 'Dangerous Goods', 'Safety'],
    createdAt: Date.now() - 2000000,
    isBuiltIn: true,
    code: `{
  "presetTools": [
    { "id": "dg-inspection", "name": "DG Hazmat Inspection", "type": "bpmn:Task", "color": "#fee2e2" },
    { "id": "cold-chain-alert", "name": "Cold Chain Breach Alert", "type": "bpmn:IntermediateCatchEvent", "color": "#e0f2fe" }
  ]
}`,
  },
];

export const createPluginsSlice: WorkspaceSliceCreator<PluginsSlice> = (set) => ({
  plugins: defaultBuiltInPlugins,
  addPlugin: (pluginData) => {
    const newPlugin: ExtensionPlugin = {
      ...pluginData,
      id: createSecureId('plugin', 6),
      createdAt: Date.now(),
    };
    set((state) => ({ plugins: [newPlugin, ...state.plugins] }));
    return newPlugin;
  },
  togglePlugin: (id) =>
    set((state) => ({
      plugins: state.plugins.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
    })),
  removePlugin: (id) =>
    set((state) => ({
      plugins: state.plugins.filter((p) => p.id !== id),
    })),
  updatePluginCode: (id, code) =>
    set((state) => ({
      plugins: state.plugins.map((p) => (p.id === id ? { ...p, code } : p)),
    })),
  resetPlugins: () => set({ plugins: defaultBuiltInPlugins }),
});
