import React, { useMemo, useState } from 'react';
import { GitBranch, X, Check, RotateCcw, Sparkles, AlertCircle } from 'lucide-react';

export interface BpmnGatewayBranch {
  flowId: string;
  flowName: string;
  targetId: string;
  targetName: string;
  isDefault: boolean;
  expression: string;
}

export interface BpmnGatewayDef {
  id: string;
  name: string;
  type: 'exclusiveGateway' | 'inclusiveGateway';
  defaultFlowId: string;
  branches: BpmnGatewayBranch[];
}

const SUGGESTED_VARIABLES = [
  { key: 'priority', label: 'Priority', sample: '"Urgent"' },
  { key: 'isHazardous', label: 'Hazardous (DG)', sample: 'true' },
  { key: 'containerType', label: 'Container Type', sample: '"40HC"' },
  { key: 'incoterm', label: 'Incoterm 2020', sample: '"CIF"' },
  { key: 'originPort', label: 'Origin Port (POL)', sample: '"CNSHA"' },
  { key: 'destinationPort', label: 'Destination Port (POD)', sample: '"NLRTM"' },
  { key: 'totalLandedUsd', label: 'Landed Cost (USD)', sample: '12000' },
  { key: 'weightKg', label: 'Gross Weight (KG)', sample: '18000' },
  { key: 'cargoVolumeCbm', label: 'Volume (CBM)', sample: '40' },
  { key: 'carrier', label: 'DMN Carrier', sample: '"Maersk"' },
];

const OPERATORS = [
  { id: '=', label: 'equals (=)' },
  { id: '!=', label: 'not equals (!=)' },
  { id: '>', label: 'greater than (>)' },
  { id: '>=', label: 'at least (>=)' },
  { id: '<', label: 'less than (<)' },
  { id: '<=', label: 'at most (<=)' },
  { id: 'contains', label: 'contains' },
];

function getLocalName(el: Element): string {
  return el.localName || el.tagName.split(':').pop() || '';
}

function parseBpmnGateways(xml: string): BpmnGatewayDef[] {
  if (!xml.trim()) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return [];

  const allElements = Array.from(doc.getElementsByTagName('*'));
  const nameById = new Map<string, string>();
  const flowsBySource = new Map<string, Element[]>();

  for (const el of allElements) {
    const id = el.getAttribute('id');
    const name = el.getAttribute('name') || '';
    if (id) nameById.set(id, name || id);
    if (getLocalName(el) === 'sequenceFlow') {
      const src = el.getAttribute('sourceRef');
      if (src) {
        const list = flowsBySource.get(src) || [];
        list.push(el);
        flowsBySource.set(src, list);
      }
    }
  }

  const gateways: BpmnGatewayDef[] = [];
  for (const el of allElements) {
    const local = getLocalName(el);
    if (local !== 'exclusiveGateway' && local !== 'inclusiveGateway') continue;
    const id = el.getAttribute('id');
    if (!id) continue;
    const outgoing = flowsBySource.get(id) || [];
    if (outgoing.length === 0) continue;
    const defaultFlowId = el.getAttribute('default') || '';

    const branches: BpmnGatewayBranch[] = outgoing.map((flow) => {
      const flowId = flow.getAttribute('id') || '';
      const targetId = flow.getAttribute('targetRef') || '';
      const condEl = Array.from(flow.children).find(
        (c) => getLocalName(c) === 'conditionExpression'
      );
      return {
        flowId,
        flowName: flow.getAttribute('name') || '',
        targetId,
        targetName: nameById.get(targetId) || targetId,
        isDefault: flowId === defaultFlowId,
        expression: condEl?.textContent?.trim() || '',
      };
    });

    gateways.push({
      id,
      name: el.getAttribute('name') || id,
      type: local,
      defaultFlowId,
      branches,
    });
  }

  return gateways;
}

function applyGatewayUpdatesToXml(xml: string, gateways: BpmnGatewayDef[]): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Active BPMN XML could not be parsed.');
  }

  const allElements = Array.from(doc.getElementsByTagName('*'));
  const elById = new Map<string, Element>();
  for (const el of allElements) {
    const id = el.getAttribute('id');
    if (id) elById.set(id, el);
  }

  const bpmnNs = doc.documentElement.lookupNamespaceURI('bpmn') || 'http://www.omg.org/spec/BPMN/20100524/MODEL';
  const xsiNs = 'http://www.w3.org/2001/XMLSchema-instance';

  for (const gw of gateways) {
    const gwEl = elById.get(gw.id);
    if (gwEl) {
      const defaultBranch = gw.branches.find((b) => b.isDefault);
      if (defaultBranch) {
        gwEl.setAttribute('default', defaultBranch.flowId);
      } else {
        gwEl.removeAttribute('default');
      }
    }

    for (const branch of gw.branches) {
      const flowEl = elById.get(branch.flowId);
      if (!flowEl) continue;

      if (branch.flowName.trim()) {
        flowEl.setAttribute('name', branch.flowName.trim());
      } else {
        flowEl.removeAttribute('name');
      }

      const existingCond = Array.from(flowEl.children).find(
        (c) => getLocalName(c) === 'conditionExpression'
      );

      if (branch.isDefault || !branch.expression.trim()) {
        if (existingCond) {
          flowEl.removeChild(existingCond);
        }
      } else {
        let condEl = existingCond;
        if (!condEl) {
          const prefix = flowEl.prefix || '';
          condEl = doc.createElementNS(
            flowEl.namespaceURI || bpmnNs,
            prefix ? `${prefix}:conditionExpression` : 'conditionExpression'
          );
          condEl.setAttributeNS(xsiNs, 'xsi:type', `${prefix ? `${prefix}:` : ''}tFormalExpression`);
          flowEl.appendChild(condEl);
        }
        condEl.textContent = branch.expression.trim();
      }
    }
  }

  const serializer = new XMLSerializer();
  return serializer.serializeToString(doc);
}

interface BpmnGatewayConditionModalProps {
  isOpen: boolean;
  onClose: () => void;
  bpmnXml: string;
  onApplyXml: (updatedXml: string, summary: string) => Promise<void> | void;
}

export default function BpmnGatewayConditionModal({
  isOpen,
  onClose,
  bpmnXml,
  onApplyXml,
}: BpmnGatewayConditionModalProps) {
  const initialGateways = useMemo(() => parseBpmnGateways(bpmnXml), [bpmnXml]);
  const [draftGateways, setDraftGateways] = useState<BpmnGatewayDef[]>(initialGateways);
  const [selectedGatewayId, setSelectedGatewayId] = useState<string>(initialGateways[0]?.id || '');
  const [builderVar, setBuilderVar] = useState('priority');
  const [builderOp, setBuilderOp] = useState('=');
  const [builderVal, setBuilderVal] = useState('Urgent');
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      const parsed = parseBpmnGateways(bpmnXml);
      setDraftGateways(parsed);
      setSelectedGatewayId(parsed[0]?.id || '');
      setError(null);
    }
  }, [isOpen, bpmnXml]);

  if (!isOpen) return null;

  const activeGateway = draftGateways.find((g) => g.id === selectedGatewayId) || draftGateways[0] || null;

  const updateBranch = (
    gatewayId: string,
    flowId: string,
    patch: Partial<BpmnGatewayBranch>
  ) => {
    setDraftGateways((prev) =>
      prev.map((g) => {
        if (g.id !== gatewayId) return g;
        return {
          ...g,
          branches: g.branches.map((b) => {
            if (patch.isDefault === true) {
              return b.flowId === flowId
                ? { ...b, ...patch, isDefault: true, expression: '' }
                : { ...b, isDefault: false };
            }
            return b.flowId === flowId ? { ...b, ...patch } : b;
          }),
        };
      })
    );
  };

  const buildExpressionFromHelper = (variable: string, op: string, rawVal: string): string => {
    const trimmed = rawVal.trim();
    const isNumOrBool =
      trimmed === 'true' ||
      trimmed === 'false' ||
      (trimmed !== '' && !Number.isNaN(Number(trimmed)));
    const formattedVal = isNumOrBool ? trimmed : `"${trimmed.replace(/^["']|["']$/g, '')}"`;
    if (op === 'contains') {
      return `=contains(${variable}, ${formattedVal})`;
    }
    return `=${variable} ${op} ${formattedVal}`;
  };

  const handleApply = async () => {
    setIsApplying(true);
    setError(null);
    try {
      const nextXml = applyGatewayUpdatesToXml(bpmnXml, draftGateways);
      const count = draftGateways.reduce((sum, g) => sum + g.branches.length, 0);
      await onApplyXml(
        nextXml,
        `Updated ${draftGateways.length} gateway(s) (${count} sequence flow condition${count === 1 ? '' : 's'}).`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply gateway conditions.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
              <GitBranch className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Visual Gateway Condition Editor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect outgoing BPMN sequence flows, build FEEL conditions visually, and assign default branches.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {draftGateways.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No branching gateways with outgoing flows found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add an Exclusive or Inclusive Gateway with outgoing sequence flows to your BPMN diagram, then reopen this editor.
            </p>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
            {/* Gateway Selector Rail */}
            <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-3 space-y-1.5 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/40">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Decision Gateways ({draftGateways.length})
              </div>
              {draftGateways.map((gw) => {
                const isSelected = activeGateway?.id === gw.id;
                return (
                  <button
                    key={gw.id}
                    type="button"
                    onClick={() => setSelectedGatewayId(gw.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-slate-800 border-amber-400 dark:border-amber-500 shadow-2xs'
                        : 'bg-transparent border-transparent hover:bg-white/70 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {gw.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center justify-between font-mono">
                      <span>{gw.type === 'exclusiveGateway' ? 'XOR' : 'OR'}</span>
                      <span>{gw.branches.length} branches</span>
                    </div>
                  </button>
                );
              })}

              {/* Quick Expression Builder Helper */}
              <div className="mt-4 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Quick FEEL Builder
                </div>
                <select
                  value={builderVar}
                  onChange={(e) => setBuilderVar(e.target.value)}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {SUGGESTED_VARIABLES.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.label} ({v.key})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={builderOp}
                    onChange={(e) => setBuilderOp(e.target.value)}
                    className="text-xs border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {OPERATORS.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={builderVal}
                    onChange={(e) => setBuilderVal(e.target.value)}
                    placeholder="Value..."
                    className="text-xs border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 rounded px-2 py-1 break-all">
                  {buildExpressionFromHelper(builderVar, builderOp, builderVal)}
                </div>
              </div>
            </div>

            {/* Branch Editor List */}
            <div className="md:col-span-8 p-4 space-y-3 overflow-y-auto">
              {activeGateway && (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {activeGateway.name}
                      </h3>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        ID: {activeGateway.id}
                      </p>
                    </div>
                  </div>

                  {activeGateway.branches.map((branch, idx) => (
                    <div
                      key={branch.flowId}
                      className={`p-3.5 rounded-lg border space-y-2.5 ${
                        branch.isDefault
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Branch {idx + 1} → <span className="text-sky-700 dark:text-sky-400">{branch.targetName}</span>
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={branch.isDefault}
                            onChange={(e) =>
                              updateBranch(activeGateway.id, branch.flowId, {
                                isDefault: e.target.checked,
                              })
                            }
                            className="rounded border-slate-300 dark:border-slate-600 text-emerald-600"
                          />
                          Default Branch
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                            Flow Label
                          </label>
                          <input
                            type="text"
                            value={branch.flowName}
                            onChange={(e) =>
                              updateBranch(activeGateway.id, branch.flowId, { flowName: e.target.value })
                            }
                            placeholder="e.g., Urgent / Hazardous"
                            className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                              FEEL Condition
                            </label>
                            {!branch.isDefault && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateBranch(activeGateway.id, branch.flowId, {
                                    expression: buildExpressionFromHelper(builderVar, builderOp, builderVal),
                                    flowName: branch.flowName || `${builderVar} ${builderOp} ${builderVal}`,
                                  })
                                }
                                className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Insert Builder
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            disabled={branch.isDefault}
                            value={branch.isDefault ? '(Default fallback path)' : branch.expression}
                            onChange={(e) =>
                              updateBranch(activeGateway.id, branch.flowId, {
                                expression: e.target.value,
                              })
                            }
                            placeholder='=priority = "Urgent"'
                            className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mx-5 mb-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDraftGateways(parseBpmnGateways(bpmnXml))}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isApplying || draftGateways.length === 0}
              onClick={() => void handleApply()}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {isApplying ? 'Applying...' : 'Apply Conditions to BPMN'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
