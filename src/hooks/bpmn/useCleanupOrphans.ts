/**
 * @fileoverview Orphaned Elements Detection & Cleanup Hook - Atlas-Logistics Platform
 * 
 * Provides automated detection of isolated/disconnected elements in BPMN processes
 * and DMN decision models, maintaining structural diagram integrity:
 * - Detects floating shapes without incoming or outgoing sequence/information flows
 * - Synchronizes real-time orphan count into workspace store
 * - Listens for global cleanup events to safely prune disconnected nodes via commandStack
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import { useEffect, useRef } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

/**
 * React hook to detect, monitor, and clean up orphaned elements from a BPMN or DMN canvas.
 *
 * @param modelerRef - Mutable React reference holding the BPMN or DMN modeler instance.
 * @param type - Modeler domain classification ('bpmn' or 'dmn').
 */
export function useCleanupOrphans(modelerRef: React.MutableRefObject<any>, type: 'bpmn' | 'dmn') {
  const setOrphanedElementsCount = useWorkspaceStore(state => state.setOrphanedElementsCount);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!modelerRef.current) return;

    const getModeler = () => {
      if (type === 'dmn') {
        return modelerRef.current?.getActiveViewer?.() || modelerRef.current;
      }
      return modelerRef.current;
    };

    const countOrphans = () => {
      const modeler = getModeler();
      if (!modeler) return 0;
      
      try {
        const elementRegistry = modeler.get('elementRegistry');
        if (!elementRegistry) return 0;
        
        const orphans = elementRegistry.filter((el: any) => {
          // General check: must be a shape, not a label, not a root element
          if (!el.type || el.type === 'label' || el.waypoints || el.type.includes('Flow') || el.type.includes('Association')) return false;
          if (el.type === 'bpmn:Process' || el.type === 'bpmn:Collaboration' || el.type === 'bpmn:Participant' || el.type === 'bpmn:Lane' || el.type === 'bpmn:Group') return false;
          if (el.type === 'dmn:Definitions' || el.type === 'dmn:InformationItem' || el.type === 'dmn:ItemDefinition') return false;

          const incomingCount = el.incoming ? el.incoming.length : 0;
          const outgoingCount = el.outgoing ? el.outgoing.length : 0;
          
          return incomingCount === 0 && outgoingCount === 0;
        });
        
        return orphans.length;
      } catch {
        return 0;
      }
    };

    const updateStore = () => {
      const count = countOrphans();
      setOrphanedElementsCount(type, count);
    };

    const onCleanup = (e: any) => {
      if (e?.detail?.tab === type) {
        const modeler = getModeler();
        if (!modeler) return;
        
        try {
          const elementRegistry = modeler.get('elementRegistry');
          const modeling = modeler.get('modeling');
          
          if (!elementRegistry || !modeling) return;

          const orphans = elementRegistry.filter((el: any) => {
            if (!el.type || el.type === 'label' || el.waypoints || el.type.includes('Flow') || el.type.includes('Association')) return false;
            if (el.type === 'bpmn:Process' || el.type === 'bpmn:Collaboration' || el.type === 'bpmn:Participant' || el.type === 'bpmn:Lane' || el.type === 'bpmn:Group') return false;
            if (el.type === 'dmn:Definitions' || el.type === 'dmn:InformationItem' || el.type === 'dmn:ItemDefinition') return false;

            const incomingCount = el.incoming ? el.incoming.length : 0;
            const outgoingCount = el.outgoing ? el.outgoing.length : 0;
            
            return incomingCount === 0 && outgoingCount === 0;
          });

          if (orphans.length > 0) {
            modeling.removeElements(orphans);
            updateStore();
          }
        } catch (e) {
          console.warn('Failed to cleanup orphans', e);
        }
      }
    };

    const eventBus = getModeler()?.get('eventBus');
    if (!eventBus) {
       timerRef.current = setTimeout(updateStore, 500);
    } else {
       eventBus.on('elements.changed', updateStore);
       eventBus.on('import.done', updateStore);
       eventBus.on('commandStack.changed', updateStore);
    }

    const onViewsChanged = () => {
      timerRef.current = setTimeout(updateStore, 200);
    };

    if (type === 'dmn' && typeof modelerRef.current?.on === 'function') {
       modelerRef.current.on('views.changed', onViewsChanged);
    }

    window.addEventListener('cleanup-orphaned-elements', onCleanup);
    
    // Initial check
    const initialTimer = setTimeout(updateStore, 800);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      clearTimeout(initialTimer);
      window.removeEventListener('cleanup-orphaned-elements', onCleanup);
      if (eventBus) {
        eventBus.off('elements.changed', updateStore);
        eventBus.off('import.done', updateStore);
        eventBus.off('commandStack.changed', updateStore);
      }
      if (type === 'dmn' && typeof modelerRef.current?.off === 'function') {
        modelerRef.current.off('views.changed', onViewsChanged);
      }
    };
  }, [modelerRef, type, setOrphanedElementsCount]);
}
