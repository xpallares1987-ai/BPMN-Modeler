import React, { useState, useEffect } from 'react';
import { CheckCircle, XCircle, AlertTriangle, X, ShieldCheck, Puzzle } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { runSafeBpmnLintPlugin } from '../../lib/safePluginLinter';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modelerRef: React.MutableRefObject<any>;
}

interface ComplianceResult {
  id: string;
  title: string;
  description: string;
  status: 'pass' | 'fail' | 'warning';
  elements?: string[];
  canAutoFix?: boolean;
  isExtension?: boolean;
}

export default function CompliancePanel({ isOpen, onClose, modelerRef }: Props) {
  const [results, setResults] = useState<ComplianceResult[]>([]);
  const plugins = useWorkspaceStore(state => state.plugins);
  const activeLinterPlugins = React.useMemo(() => plugins.filter(p => p.enabled && p.type === 'bpmn-lint'), [plugins]);

  useEffect(() => {
    if (!isOpen || !modelerRef.current) return;

    const validate = () => {
      try {
        const registry = modelerRef.current.get('elementRegistry');
        if (!registry) return;
        
        const elements = registry.getAll();
        const tasks = elements.filter((e: any) => e.type.includes('Task'));
        const dataObjects = elements.filter((e: any) => e.type.includes('DataObjectReference') || e.type.includes('DataStoreReference'));
        const events = elements.filter((e: any) => e.type.includes('Event'));

        const newResults: ComplianceResult[] = [];

        // Rule 1: Customs Declaration
        const hasCustoms = tasks.some((t: any) => t.businessObject?.name?.toLowerCase().includes('custom'));
        newResults.push({
          id: 'c1',
          title: 'Customs Declaration',
          description: 'International shipments require a mandatory customs clearance or declaration step.',
          status: hasCustoms ? 'pass' : 'fail',
          canAutoFix: !hasCustoms
        });

        // Rule 2: Bill of Lading
        const hasBoL = tasks.some((t: any) => t.businessObject?.name?.toLowerCase().includes('bill of lading') || t.businessObject?.name?.toLowerCase().includes('b/l')) ||
                      dataObjects.some((d: any) => d.businessObject?.name?.toLowerCase().includes('bill of lading') || d.businessObject?.name?.toLowerCase().includes('b/l'));
        newResults.push({
          id: 'c2',
          title: 'Bill of Lading (B/L)',
          description: 'A Bill of Lading must be referenced either as a task or a data object.',
          status: hasBoL ? 'pass' : 'fail',
          canAutoFix: !hasBoL
        });

        // Rule 3: Cargo Insurance
        const hasInsurance = tasks.some((t: any) => t.businessObject?.name?.toLowerCase().includes('insurance'));
        newResults.push({
          id: 'c3',
          title: 'Cargo Insurance',
          description: 'Highly recommended to include a cargo insurance verification or purchasing step.',
          status: hasInsurance ? 'pass' : 'warning',
          canAutoFix: !hasInsurance
        });

        // Rule 4: Structural Integrity (No loose tasks)
        const looseTasks = tasks.filter((t: any) => {
          const incoming = t.incoming || [];
          const outgoing = t.outgoing || [];
          return incoming.length === 0 && outgoing.length === 0;
        });
        newResults.push({
          id: 'c4',
          title: 'Process Connectivity',
          description: 'Tasks should not be isolated. All tasks must have incoming or outgoing sequence flows.',
          status: looseTasks.length === 0 ? 'pass' : 'fail',
          elements: looseTasks.map((t: any) => t.id)
        });

        // Rule 5: End Event Check
        const endEvents = events.filter((e: any) => e.type === 'bpmn:EndEvent');
        newResults.push({
          id: 'c5',
          title: 'Process Termination',
          description: 'The process must have at least one defined End Event to ensure proper closure.',
          status: endEvents.length > 0 ? 'pass' : 'fail',
          canAutoFix: endEvents.length === 0
        });

        // Rule 6: SCM Core (Seastep) - Bill of Lading Financial Embargo / Payment Check
        const hasPaymentCheck = tasks.some((t: any) => {
          const name = t.businessObject?.name?.toLowerCase() || '';
          return name.includes('payment') || name.includes('invoice') || name.includes('credit check') || name.includes('freight collected');
        });
        if (hasBoL) {
          newResults.push({
            id: 'c6',
            title: 'B/L Payment Verification Hold',
            description: 'Bill of Lading emission must be protected by freight payment verification to prevent commercial release with unpaid invoices.',
            status: hasPaymentCheck ? 'pass' : 'warning',
            canAutoFix: !hasPaymentCheck
          });
        }

        // Rule 7: SCM Core - Forwarding Reference Spain Jurisdiction (ES)
        const hasForwardingRefStep = tasks.some((t: any) => {
          const name = t.businessObject?.name?.toLowerCase() || '';
          return name.includes('forwarding ref') || name.includes('booking ref') || name.includes('referencia de tránsito');
        });
        newResults.push({
          id: 'c7',
          title: 'Single Forwarding Reference (ES Policy)',
          description: 'Shipments under Spanish jurisdiction require exactly one unique Forwarding Reference per GSID. Duplications are critical operational errors.',
          status: hasForwardingRefStep ? 'pass' : 'warning',
          canAutoFix: !hasForwardingRefStep
        });

        // Execute Active Extension Plugins Linters
        activeLinterPlugins.forEach(plugin => {
          try {
            let pluginIssuesCount = 0;
            const reporter = {
              warn: (elementId: string, message: string) => {
                pluginIssuesCount++;
                newResults.push({
                  id: `${plugin.id}-${elementId}`,
                  title: `${plugin.name} (Warning)`,
                  description: message,
                  status: 'warning',
                  elements: [elementId],
                  isExtension: true,
                  
                });
              },
              error: (elementId: string, message: string) => {
                const isHazmatPax = plugin.id === 'plugin-hazmat-compliance' && message.includes('passenger air routing');
                pluginIssuesCount++;
                newResults.push({
                  id: `${plugin.id}-${elementId}`,
                  title: `${plugin.name} (Violation)`,
                  description: message,
                  status: 'fail',
                  elements: [elementId],
                  isExtension: true,
                  canAutoFix: isHazmatPax
                });
              }
            };

            const execResult = runSafeBpmnLintPlugin(plugin, registry, reporter);

            if (!execResult.executed && execResult.reason) {
              newResults.push({
                id: `${plugin.id}-config-warning`,
                title: `${plugin.name} (Configuration Notice)`,
                description: execResult.reason,
                status: 'warning',
                isExtension: true
              });
            } else if (pluginIssuesCount === 0) {
              newResults.push({
                id: `${plugin.id}-pass`,
                title: plugin.name,
                description: 'Rule passed successfully with no violations detected.',
                status: 'pass',
                isExtension: true
              });
            }
          } catch(err: any) {
            console.error(`Execution error in plugin ${plugin.name}:`, err);
          }
        });

        setResults(newResults);
      } catch(e) {
        console.error("Compliance check failed", e);
      }
    };

    validate();
    
    const eventBus = modelerRef.current.get('eventBus');
    if (eventBus) {
      eventBus.on('elements.changed', validate);
      return () => eventBus.off('elements.changed', validate);
    }
  }, [isOpen, modelerRef, activeLinterPlugins]);

  const handleAutoFix = (ruleId: string) => {
    if (!modelerRef.current) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const elementFactory = modelerRef.current.get('elementFactory');
      const canvas = modelerRef.current.get('canvas');
      let rootElement = canvas.getRootElement();
      if (rootElement.type === 'bpmn:Collaboration') {
         const participants = rootElement.children.filter((c: any) => c.type === 'bpmn:Participant');
         if (participants.length > 0) rootElement = participants[0];
      }

      let shapeInfo: any = null;
      let name = '';
      if (ruleId === 'c1') { shapeInfo = { type: 'bpmn:Task' }; name = 'Customs Declaration'; }
      else if (ruleId === 'c2') { shapeInfo = { type: 'bpmn:DataObjectReference' }; name = 'Bill of Lading'; }
      else if (ruleId === 'c3') { shapeInfo = { type: 'bpmn:Task' }; name = 'Cargo Insurance'; }
      else if (ruleId === 'c5') { shapeInfo = { type: 'bpmn:EndEvent' }; }
      else if (ruleId === 'c6') { shapeInfo = { type: 'bpmn:Task' }; name = 'Verify Freight Invoices & Payment Hold'; }
      else if (ruleId === 'c7') { shapeInfo = { type: 'bpmn:Task' }; name = 'Validate ES Forwarding Reference Uniqueness'; }

      if (ruleId.startsWith('plugin-hazmat-compliance-')) {
        const elementId = ruleId.replace('plugin-hazmat-compliance-', '');
        const shape = elementRegistry.get(elementId);
        if (shape) {
          const businessObject = shape.businessObject;
          let newName = businessObject.name || '';
          newName = newName.replace(/passenger flight/i, 'Cargo Flight').replace(/pax flight/i, 'Cargo Flight').replace(/commercial air/i, 'Cargo Freighter');
          modeling.updateProperties(shape, { name: newName });
        }
        return;
      }
      if (shapeInfo) {
        const shape = elementFactory.createShape(shapeInfo);
        const viewbox = canvas.viewbox();
        const position = { 
          x: viewbox.x + viewbox.width / 2 + (Math.random() * 50 - 25), 
          y: viewbox.y + viewbox.height / 2 + (Math.random() * 50 - 25) 
        };
        
        const newShape = modeling.createShape(shape, position, rootElement);
        if (name) modeling.updateProperties(newShape, { name });
      }
    } catch (e) {
      console.error("Auto-fix failed", e);
    }
  };

  if (!isOpen) return null;

  const highlightElements = (ids?: string[]) => {
    if (!ids || ids.length === 0 || !modelerRef.current) return;
    try {
      const canvas = modelerRef.current.get('canvas');
      ids.forEach(id => {
        canvas.addMarker(id, 'highlight-error');
        setTimeout(() => {
          try { canvas.removeMarker(id, 'highlight-error'); } catch(e){}
        }, 3000);
      });
    } catch(e) {}
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pass': return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      case 'fail': return <XCircle className="w-4 h-4 text-red-500" />;
      case 'warning': return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      default: return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pass': return 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30';
      case 'fail': return 'border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30';
      case 'warning': return 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30';
      default: return 'border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900';
    }
  };

  const overallStatus = results.some(r => r.status === 'fail') ? 'fail' : (results.some(r => r.status === 'warning') ? 'warning' : 'pass');

  return (
    <div className="absolute inset-y-0 left-0 w-80 bg-white dark:bg-gray-900 shadow-2xl border-r border-gray-200 dark:border-gray-800 flex flex-col z-40 animate-slide-in-left">
      <style dangerouslySetInnerHTML={{__html: `
        .highlight-error .djs-visual > * { stroke: #ef4444 !important; stroke-width: 4px !important; }
      `}} />
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
        <h2 className="text-sm font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          Freight Compliance Validator
        </h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className={`p-3 rounded-lg border flex items-start gap-3 ${
          overallStatus === 'pass' 
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900' 
            : overallStatus === 'fail' 
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900' 
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900'
        }`}>
          <div className="mt-0.5">{getStatusIcon(overallStatus)}</div>
          <div>
            <h3 className={`text-xs font-bold ${
              overallStatus === 'pass' 
                ? 'text-emerald-800 dark:text-emerald-300' 
                : overallStatus === 'fail' 
                  ? 'text-red-800 dark:text-red-300' 
                  : 'text-amber-800 dark:text-amber-300'
            }`}>
              {overallStatus === 'pass' ? 'All Rules Passed' : overallStatus === 'fail' ? 'Compliance Violations Found' : 'Warnings Detected'}
            </h3>
            <p className={`text-[10px] mt-0.5 leading-relaxed ${
              overallStatus === 'pass' 
                ? 'text-emerald-600 dark:text-emerald-400' 
                : overallStatus === 'fail' 
                  ? 'text-red-600 dark:text-red-400' 
                  : 'text-amber-600 dark:text-amber-400'
            }`}>
              {overallStatus === 'pass' 
                ? 'Process diagram satisfies international supply chain and active extension rules.' 
                : 'Review the violations and recommendations below to ensure operational validity.'}
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/50 dark:bg-gray-900/50">
        {results.map(rule => (
          <div 
            key={rule.id}
            className={`p-3 rounded-lg border ${getStatusColor(rule.status)} transition-all ${rule.elements && rule.elements.length > 0 ? 'cursor-pointer hover:shadow-md' : ''}`}
            onClick={() => highlightElements(rule.elements)}
          >
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5">{getStatusIcon(rule.status)}</div>
              <div className="flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className={`text-xs font-bold ${
                    rule.status === 'pass' 
                      ? 'text-emerald-800 dark:text-emerald-300' 
                      : rule.status === 'fail' 
                        ? 'text-red-800 dark:text-red-300' 
                        : 'text-amber-800 dark:text-amber-300'
                  }`}>
                    {rule.title}
                  </h4>
                  {rule.isExtension && (
                    <span className="text-[9px] bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.2 rounded font-bold">
                      Plugin
                    </span>
                  )}
                </div>
                <p className={`text-[10px] mt-1 leading-relaxed ${
                  rule.status === 'pass' 
                    ? 'text-emerald-600 dark:text-emerald-400' 
                    : rule.status === 'fail' 
                      ? 'text-red-600 dark:text-red-400' 
                      : 'text-amber-600 dark:text-amber-400'
                }`}>
                  {rule.description}
                </p>
                
                <div className="flex gap-2 mt-2">
                  {rule.elements && rule.elements.length > 0 && rule.status !== 'pass' && (
                    <button 
                      className="text-[10px] font-bold uppercase tracking-wider bg-white/80 dark:bg-gray-800 hover:bg-white dark:hover:bg-gray-700 px-2 py-0.5 rounded text-red-700 dark:text-red-300 transition-colors border border-red-200 dark:border-red-800"
                    >
                      Highlight Node
                    </button>
                  )}
                  {rule.canAutoFix && (
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleAutoFix(rule.id); }}
                      className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 dark:bg-blue-900/50 hover:bg-blue-200 dark:hover:bg-blue-800 px-2 py-0.5 rounded text-blue-800 dark:text-blue-200 transition-colors border border-blue-200 dark:border-blue-700 shadow-2xs"
                    >
                      Apply Correction
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
