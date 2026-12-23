import { useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

export function useGlobalSearch(modelerRef: any, type: 'bpmn' | 'dmn') {
  const globalSearchQuery = useWorkspaceStore(state => state.globalSearchQuery);

  useEffect(() => {
    if (!modelerRef.current) return;
    const query = (globalSearchQuery || '').toLowerCase().trim();

    try {
      if (type === 'bpmn') {
        const modeler = modelerRef.current;
        const elementRegistry = modeler.get('elementRegistry', false);
        const canvas = modeler.get('canvas', false);
        const selection = modeler.get('selection', false);
        
        if (!elementRegistry || !canvas || !selection) return;

        // Clear previous highlights
        const allElements = elementRegistry.getAll() || [];
        if (allElements.length === 0) return;

        // Guard against calling selection/canvas APIs before bpmn-js has initialized its root plane
        try {
          const roots = typeof canvas.getRootElements === 'function' ? canvas.getRootElements() : null;
          if (!roots || roots.length === 0) return;
        } catch {
          return;
        }

        allElements.forEach((el: any) => {
          try { canvas.removeMarker(el.id, 'highlight-search'); } catch (e) {}
        });

        if (!query) {
          const currentSel = typeof selection.get === 'function' ? selection.get() : [];
          if (currentSel && currentSel.length > 0) {
            selection.select([]);
          }
          return;
        }

        const matches = allElements.filter((el: any) => {
          if (el.type === 'bpmn:Process' || el.type === 'bpmn:Collaboration') return false;
          const name = el.businessObject?.name || el.id;
          return name.toLowerCase().includes(query);
        });

        if (matches.length > 0) {
          selection.select(matches);
          matches.forEach((el: any) => {
            try { canvas.addMarker(el.id, 'highlight-search'); } catch (e) {}
          });
          // Focus the first match
          const first = matches[0];
          if (first.x !== undefined && first.y !== undefined) {
             const viewbox = canvas.viewbox();
             if (viewbox && Number.isFinite(viewbox.width) && Number.isFinite(viewbox.height)) {
               canvas.viewbox({
                 x: first.x - viewbox.width / 2 + (first.width || 0) / 2,
                 y: first.y - viewbox.height / 2 + (first.height || 0) / 2,
                 width: viewbox.width,
                 height: viewbox.height
               });
             }
          }
        } else {
          const currentSel = typeof selection.get === 'function' ? selection.get() : [];
          if (currentSel && currentSel.length > 0) {
            selection.select([]);
          }
        }
      } else if (type === 'dmn') {
        // DMN handles active viewer depending on if it's DRD, DecisionTable or LiteralExpression
        const modeler = modelerRef.current;
        const activeViewer = modeler.getActiveViewer ? modeler.getActiveViewer() : modeler;
        if (!activeViewer || typeof activeViewer.get !== 'function') return;

        const elementRegistry = activeViewer.get('elementRegistry', false);
        const canvas = activeViewer.get('canvas', false);
        const selection = activeViewer.get('selection', false);

        if (!elementRegistry) return;

        // In DMN, clearing might vary depending on viewer
        const allElements = elementRegistry.getAll() || [];
        if (allElements.length === 0) return;

        if (canvas) {
          try {
            const roots = typeof canvas.getRootElements === 'function' ? canvas.getRootElements() : null;
            if (roots && roots.length === 0) return;
          } catch {
            return;
          }
          allElements.forEach((el: any) => {
            try { canvas.removeMarker(el.id, 'highlight-search'); } catch (e) {}
          });
        }

        if (!query) {
          const currentSel = selection && typeof selection.get === 'function' ? selection.get() : [];
          if (selection && currentSel && currentSel.length > 0) {
            selection.select([]);
          }
          return;
        }

        // For DMN rules (in decision table) it might be different. 
        // If it's a DRD:
        const matches = allElements.filter((el: any) => {
          if (el.type === 'dmn:Definitions') return false;
          const name = el.businessObject?.name || el.id;
          return name && name.toLowerCase().includes(query);
        });

        if (matches.length > 0) {
          if (selection) selection.select(matches);
          if (canvas) {
            matches.forEach((el: any) => {
              try { canvas.addMarker(el.id, 'highlight-search'); } catch (e) {}
            });
            const first = matches[0];
            if (first.x !== undefined && first.y !== undefined) {
               const viewbox = canvas.viewbox();
               if (viewbox && Number.isFinite(viewbox.width) && Number.isFinite(viewbox.height)) {
                 canvas.viewbox({
                   x: first.x - viewbox.width / 2 + (first.width || 0) / 2,
                   y: first.y - viewbox.height / 2 + (first.height || 0) / 2,
                   width: viewbox.width,
                   height: viewbox.height
                 });
               }
            }
          }
        } else {
          const currentSel = selection && typeof selection.get === 'function' ? selection.get() : [];
          if (selection && currentSel && currentSel.length > 0) {
            selection.select([]);
          }
        }
      }
    } catch (e) {
      console.error("Error applying global search", e);
    }
  }, [globalSearchQuery, modelerRef, type]);
}
