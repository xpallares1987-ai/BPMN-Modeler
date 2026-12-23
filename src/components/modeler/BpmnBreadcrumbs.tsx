import React, { useEffect, useState } from 'react';
import { ChevronRight, Home, LayoutList } from 'lucide-react';

interface Props {
  modeler: any;
}

interface Crumb {
  id: string;
  name: string;
  element: any;
}

export default function BpmnBreadcrumbs({ modeler }: Props) {
  const [breadcrumbs, setBreadcrumbs] = useState<Crumb[]>([]);

  useEffect(() => {
    if (!modeler) return;

    const eventBus = modeler.get('eventBus', false);
    const canvas = modeler.get('canvas', false);
    if (!eventBus || !canvas) return;

    const updateBreadcrumbs = () => {
      try {
        const rootElements = typeof canvas.getRootElements === 'function' ? canvas.getRootElements() : null;
        if (!rootElements || rootElements.length === 0) {
          setBreadcrumbs([]);
          return;
        }
        const rootElement = canvas.getRootElement();
        if (!rootElement) return;

        let current = rootElement.businessObject;
        const crumbs: Crumb[] = [];

        // In bpmn-js, when you drill down into a sub-process, the sub-process becomes the root element.
        // We can trace its $parent to find the top-level process.
        while (current) {
          if (current.$type === 'bpmn:Process' || current.$type === 'bpmn:SubProcess' || current.$type === 'bpmn:Collaboration') {
            crumbs.unshift({
              id: current.id,
              name: current.name || (current.$type === 'bpmn:Process' ? 'Main Process' : current.id),
              element: current
            });
          }
          current = current.$parent;
        }

        setBreadcrumbs(crumbs);
      } catch (e) {
        console.error("Failed to update breadcrumbs", e);
      }
    };

    eventBus.on('root.set', updateBreadcrumbs);
    eventBus.on('elements.changed', updateBreadcrumbs);
    eventBus.on('import.done', updateBreadcrumbs);

    // Initial check
    const initTimer = setTimeout(updateBreadcrumbs, 500);

    return () => {
      clearTimeout(initTimer);
      eventBus.off('root.set', updateBreadcrumbs);
      eventBus.off('elements.changed', updateBreadcrumbs);
      eventBus.off('import.done', updateBreadcrumbs);
    };
  }, [modeler]);

  if (breadcrumbs.length <= 1) return null; // Don't show if we are at the top level

  const handleCrumbClick = (crumb: Crumb, index: number) => {
    if (index === breadcrumbs.length - 1) return; // Already here
    
    try {
      const canvas = modeler.get('canvas');
      const elementRegistry = modeler.get('elementRegistry');
      // To navigate up, we set the root element to the selected parent crumb
      const shape = elementRegistry.get(crumb.id);
      if (shape) {
        canvas.setRootElement(shape);
      } else {
        // If the shape is not in the elementRegistry, it might be the top-level process.
        // Usually, canvas.setRootElement(canvas.getRootElements().find(e => e.id === crumb.id))
        const rootElements = canvas.getRootElements();
        const root = rootElements.find((e: any) => e.businessObject.id === crumb.id);
        if (root) {
          canvas.setRootElement(root);
        }
      }
    } catch (e) {
      console.error("Failed to navigate to crumb", e);
    }
  };

  return (
    <div className="absolute top-4 left-20 z-40 bg-white/90 backdrop-blur-md shadow-sm border border-gray-200 rounded-lg px-3 py-2 flex items-center gap-1 text-sm font-medium animate-fade-in">
      {breadcrumbs.map((crumb, idx) => {
        const isLast = idx === breadcrumbs.length - 1;
        return (
          <React.Fragment key={crumb.id}>
            <button
              onClick={() => handleCrumbClick(crumb, idx)}
              className={`flex items-center gap-1.5 transition-colors ${isLast ? 'text-blue-700 cursor-default font-bold' : 'text-gray-500 hover:text-gray-900'}`}
            >
              {idx === 0 ? <Home className="w-4 h-4" /> : <LayoutList className="w-4 h-4" />}
              <span className="max-w-[150px] truncate" title={crumb.name}>{crumb.name}</span>
            </button>
            {!isLast && <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0 mx-0.5" />}
          </React.Fragment>
        );
      })}
    </div>
  );
}
