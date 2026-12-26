import { useEffect, useCallback } from 'react';
import { useValidation, BpmnValidationError } from '../../context/ValidationContext';

function createLintBadgeNode(severity: 'error' | 'warning', message: string): HTMLDivElement {
  const badge = document.createElement('div');
  const color =
    severity === 'error'
      ? 'text-red-600 bg-red-100 border-red-300'
      : 'text-amber-600 bg-amber-100 border-amber-300';
  badge.className = `flex items-center justify-center rounded-full border shadow-sm cursor-help p-1 ${color}`;
  badge.title = message;
  badge.style.transform = 'translate(-50%, 50%)';
  badge.style.zIndex = '10';

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  if (severity === 'error') {
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '10');
    const l1 = document.createElementNS(svgNS, 'line');
    l1.setAttribute('x1', '15');
    l1.setAttribute('y1', '9');
    l1.setAttribute('x2', '9');
    l1.setAttribute('y2', '15');
    const l2 = document.createElementNS(svgNS, 'line');
    l2.setAttribute('x1', '9');
    l2.setAttribute('y1', '9');
    l2.setAttribute('x2', '15');
    l2.setAttribute('y2', '15');
    svg.append(circle, l1, l2);
  } else {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z');
    const l1 = document.createElementNS(svgNS, 'line');
    l1.setAttribute('x1', '12');
    l1.setAttribute('y1', '9');
    l1.setAttribute('x2', '12');
    l1.setAttribute('y2', '13');
    const l2 = document.createElementNS(svgNS, 'line');
    l2.setAttribute('x1', '12');
    l2.setAttribute('y1', '17');
    l2.setAttribute('x2', '12.01');
    l2.setAttribute('y2', '17');
    svg.append(path, l1, l2);
  }

  badge.appendChild(svg);
  return badge;
}

export function useBpmnLint(modelerRef: any, isEnabled: boolean) {
  const { setValidationErrors, setValidationDetails, detectDisconnectedFlows } = useValidation();
  const runLint = useCallback(() => {
    if (!modelerRef.current) return;
    const modeler = modelerRef.current;
    
    try {
      const elementRegistry = modeler.get('elementRegistry');
      const overlays = modeler.get('overlays');
      
      // Clear existing lint overlays
      overlays.remove({ type: 'lint-warning' });
      overlays.remove({ type: 'lint-error' });
      
      if (!isEnabled) {
        setValidationErrors([]);
        setValidationDetails([]);
        return;
      }
      
      const elements = elementRegistry.getAll();
      const currentErrors: string[] = [];
      const detailedErrors: BpmnValidationError[] = [];
      const seenElementIssues = new Set<string>();

      // 1. Run the Disconnected Flows validation rule from ValidationContext
      const disconnectedFlowIssues = detectDisconnectedFlows 
        ? detectDisconnectedFlows(elements) 
        : [];

      disconnectedFlowIssues.forEach((issue) => {
        const key = `${issue.elementId}::${issue.message}`;
        if (!seenElementIssues.has(key)) {
          seenElementIssues.add(key);
          detailedErrors.push(issue);
          currentErrors.push(`${issue.severity.toUpperCase()}: ${issue.message} (Element: ${issue.elementName || issue.elementId})`);

          // Add canvas lint overlay icon
          const el = elementRegistry.get(issue.elementId);
          if (el) {
            const isConnection = !!(el.waypoints && el.waypoints.length > 0);
            const position = isConnection && el.waypoints && el.waypoints.length >= 2
              ? {
                  left: Math.round((el.waypoints[0].x + el.waypoints[el.waypoints.length - 1].x) / 2),
                  top: Math.round((el.waypoints[0].y + el.waypoints[el.waypoints.length - 1].y) / 2)
                }
              : { bottom: 0, left: 0 };

            try {
              overlays.add(el.id, `lint-${issue.severity}`, {
                position,
                html: createLintBadgeNode(issue.severity === 'error' ? 'error' : 'warning', issue.message)
              });
            } catch (err) {
              // Ignore overlay placement if element not ready
            }
          }
        }
      });
      
      // 2. Run complementary semantic rules (naming, gateway split/merge, improper flow directions)
      elements.forEach((element: any) => {
        // Skip root element, labels, connections, etc.
        if (element.type === 'bpmn:Process' || element.type === 'bpmn:Collaboration' || element.type === 'bpmn:Participant' || element.type === 'bpmn:Lane' || element.labelTarget || element.waypoints) {
          return;
        }

        const incoming = element.incoming || [];
        const outgoing = element.outgoing || [];
        
        let issue: string | null = null;
        let severity = 'warning';
        let category: 'flow' | 'naming' | 'gateway' | 'event' | 'general' = 'general';

        const hasName = element.businessObject && element.businessObject.name && element.businessObject.name.trim().length > 0;

        if (element.type.includes('StartEvent')) {
          if (incoming.length > 0) {
            issue = 'Start events should not have incoming flows.';
            severity = 'warning';
            category = 'event';
          }
        } else if (element.type.includes('EndEvent')) {
          if (outgoing.length > 0) {
            issue = 'End events should not have outgoing flows.';
            severity = 'warning';
            category = 'event';
          }
        } else if (element.type.includes('Task')) {
          if (!hasName) {
            issue = 'Task is missing a label/name.';
            severity = 'error';
            category = 'naming';
          }
        } else if (element.type.includes('Gateway')) {
          if (incoming.length === 1 && outgoing.length === 1) {
            issue = 'Gateway should merge or split flows, but has only 1 incoming and 1 outgoing flow.';
            severity = 'warning';
            category = 'gateway';
          }
        }

        if (issue) {
          const elName = hasName ? element.businessObject.name : element.id;
          const key = `${element.id}::${issue}`;
          
          if (!seenElementIssues.has(key)) {
            seenElementIssues.add(key);
            currentErrors.push(`${severity.toUpperCase()}: ${issue} (Element: ${elName})`);
            
            detailedErrors.push({
              id: `${element.id}-${detailedErrors.length}`,
              elementId: element.id,
              elementName: hasName ? element.businessObject.name : undefined,
              elementType: element.type,
              message: issue,
              severity: severity as 'error' | 'warning',
              category,
              timestamp: Date.now()
            });

            try {
              overlays.add(element.id, `lint-${severity}`, {
                position: { bottom: 0, left: 0 },
                html: createLintBadgeNode(severity === 'error' ? 'error' : 'warning', issue)
              });
            } catch (err) {}
          }
        }
      });

      setValidationDetails(detailedErrors);
      setValidationErrors(currentErrors);
    } catch (e) {
      console.error('Linting error:', e);
    }
  }, [modelerRef, isEnabled, detectDisconnectedFlows, setValidationDetails, setValidationErrors]);

  useEffect(() => {
    if (!modelerRef.current) return;
    
    const eventBus = modelerRef.current.get('eventBus');
    if(!eventBus) return;
    
    // Subscribe to events that should trigger linting
    eventBus.on('elements.changed', runLint);
    eventBus.on('import.done', runLint);
    eventBus.on('commandStack.changed', runLint);
    
    runLint();
    
    return () => {
      eventBus.off('elements.changed', runLint);
      eventBus.off('import.done', runLint);
      eventBus.off('commandStack.changed', runLint);
    };
  }, [modelerRef, isEnabled, runLint]);

  return { runLint };
}
