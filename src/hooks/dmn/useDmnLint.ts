import { useEffect, useCallback } from 'react';
import { useValidation, BpmnValidationError } from '../../context/ValidationContext';

export function useDmnLint(modelerRef: any, isEnabled: boolean) {
  const { setValidationErrors, setValidationDetails } = useValidation();
  const runLint = useCallback(() => {
    if (!modelerRef.current) return;
    const modeler = modelerRef.current;
    const activeView = typeof modeler.getActiveView === 'function' ? modeler.getActiveView() : null;
    if (activeView && activeView.type !== 'drd') return;

    const viewer = modeler.getActiveViewer();
    if (!viewer) return;

    try {
      const elementRegistry = viewer.get('elementRegistry', false);
      const overlays = viewer.get('overlays', false);
      const canvas = viewer.get('canvas', false);
      if (!elementRegistry || !overlays || !canvas) return;

      // Ensure the DRD canvas root element is initialized before calling overlays.remove/add
      let rootElement: any = null;
      try {
        rootElement = typeof canvas.getRootElement === 'function' ? canvas.getRootElement() : null;
      } catch {
        return;
      }
      if (!rootElement) return;
      
      // Clear existing lint overlays
      try {
        overlays.remove({ type: 'lint-warning' });
        overlays.remove({ type: 'lint-error' });
      } catch {
        // Ignore transient removal errors while canvas is re-initializing
      }
      
      if (!isEnabled) {
        setValidationErrors([]);
        setValidationDetails([]);
        return;
      }
      
      const elements = elementRegistry.getAll();
      const currentErrors: string[] = [];
      const detailedErrors: BpmnValidationError[] = [];
      
      elements.forEach((element: any) => {
        if (element.type === 'dmn:Definitions' || element.type === 'dmn:InformationRequirement' || element.type === 'dmn:AuthorityRequirement') {
          return;
        }

        const incoming = element.incoming || [];
        const outgoing = element.outgoing || [];
        
        let issue: string | null = null;
        let severity = 'warning';

        const hasName = element.businessObject && element.businessObject.name && element.businessObject.name.trim().length > 0;

        if (element.type === 'dmn:Decision') {
          if (!hasName) {
            issue = 'Decision is missing a name.';
            severity = 'error';
          } else if (incoming.length === 0 && outgoing.length === 0) {
            issue = 'Decision is completely disconnected.';
          } else if (incoming.length === 0) {
            issue = 'Decision has no inputs.';
          }
        } else if (element.type === 'dmn:InputData') {
          if (!hasName) {
            issue = 'Input Data is missing a name.';
            severity = 'error';
          } else if (outgoing.length === 0) {
            issue = 'Input Data is not connected to any Decision.';
          }
        } else if (element.type === 'dmn:KnowledgeSource') {
          if (!hasName) {
            issue = 'Knowledge Source is missing a name.';
            severity = 'error';
          }
        }

        if (issue) {
          const hasName = element.businessObject && element.businessObject.name;
          currentErrors.push(`${severity.toUpperCase()}: ${issue} (Element: ${hasName ? element.businessObject.name : element.id})`);
          
          detailedErrors.push({
            id: `dmn-${element.id}-${detailedErrors.length}`,
            elementId: element.id,
            elementName: hasName ? element.businessObject.name : undefined,
            elementType: element.type,
            message: issue,
            severity: severity as 'error' | 'warning',
            category: element.type.includes('Decision') ? 'rule' : 'naming',
            timestamp: Date.now()
          });

          if (elementRegistry.get(element.id)) {
            try {
              const badge = document.createElement('div');
              const color =
                severity === 'error'
                  ? 'text-red-600 bg-red-100 border-red-300'
                  : 'text-amber-600 bg-amber-100 border-amber-300';
              badge.className = `flex items-center justify-center rounded-full border shadow-sm cursor-help p-1 ${color}`;
              badge.title = issue;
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

              overlays.add(element.id, `lint-${severity}`, {
                position: { bottom: 0, left: 0 },
                html: badge
              });
            } catch {
              // Skip overlay attachment if canvas root was swapped mid-render
            }
          }
        }
      });
      setValidationDetails(detailedErrors);
      setValidationErrors(currentErrors);
    } catch (e) {
      console.error('DMN Linting error:', e);
    }
  }, [modelerRef, isEnabled, setValidationErrors, setValidationDetails]);

  useEffect(() => {
    if (!modelerRef.current) return;
    const modeler = modelerRef.current;
    
    const attachToViewer = (viewer: any) => {
      const eventBus = viewer.get('eventBus', false);
      if(!eventBus) return;
      
      eventBus.on('elements.changed', runLint);
      eventBus.on('commandStack.changed', runLint);
      eventBus.on('root.added', runLint);
      
      runLint();
      
      return () => {
        eventBus.off('elements.changed', runLint);
        eventBus.off('commandStack.changed', runLint);
        eventBus.off('root.added', runLint);
      };
    };

    let cleanup: any;
    
    const handleViewsChanged = () => {
      if (cleanup) cleanup();
      const viewer = modeler.getActiveViewer();
      if (viewer) cleanup = attachToViewer(viewer);
    };

    modeler.on('views.changed', handleViewsChanged);
    modeler.on('import.done', handleViewsChanged);
    
    // Initial run
    handleViewsChanged();

    return () => {
      if (cleanup) cleanup();
      modeler.off('views.changed', handleViewsChanged);
      modeler.off('import.done', handleViewsChanged);
    };
  }, [modelerRef, isEnabled, runLint]);

  return { runLint };
}
