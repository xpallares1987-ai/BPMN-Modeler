import { useCallback, useState, useRef, useEffect } from 'react';
import { layoutProcess } from 'bpmn-auto-layout';

export interface LayoutNotification {
  message: string;
  type: 'success' | 'error' | 'info';
  canUndo?: boolean;
}

export function useBpmnAutoLayout(
  modelerRef: any,
  canEdit: boolean,
  saveSnapshot: (type: 'bpmn' | 'dmn' | 'form', xml: string, user: string, description: string) => void,
  userName: string
) {
  const [previewXml, setPreviewXml] = useState<string | null>(null);
  const [isLayouting, setIsLayouting] = useState<boolean>(false);
  const [layoutNotification, setLayoutNotification] = useState<LayoutNotification | null>(null);
  const previousXmlRef = useRef<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-dismiss notification after 6 seconds if not an error
  useEffect(() => {
    if (layoutNotification && layoutNotification.type !== 'error') {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setLayoutNotification(null);
      }, 6000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [layoutNotification]);

  const dismissNotification = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setLayoutNotification(null);
  }, []);

  /**
   * Instantly organize complex process diagrams with a single click using bpmn-js-auto-layout
   */
  const handleAutoLayout = useCallback(async () => {
    if (!canEdit) {
      setLayoutNotification({
        message: 'Permission denied: Viewers cannot modify process diagrams.',
        type: 'error'
      });
      return;
    }

    if (!modelerRef.current) return;
    if (isLayouting) return;

    setIsLayouting(true);
    try {
      // 1. Export current active XML formatted
      const { xml: currentXml } = await modelerRef.current.saveXML({ format: true });
      if (!currentXml || currentXml.trim().length === 0) {
        throw new Error('Diagram content is empty');
      }

      // Check if diagram has elements to layout
      const elementRegistry = modelerRef.current.get ? modelerRef.current.get('elementRegistry', false) : null;
      const allElements = elementRegistry ? elementRegistry.getAll() : [];
      const visibleShapes = allElements.filter((el: any) => 
        el.type !== 'bpmn:Process' && el.type !== 'bpmn:Collaboration' && el.type !== 'label'
      );

      if (visibleShapes.length === 0) {
        setLayoutNotification({
          message: 'No elements found in process to organize.',
          type: 'info'
        });
        setIsLayouting(false);
        return;
      }

      // 2. Save pre-layout snapshot for history and immediate 1-click undo
      saveSnapshot('bpmn', currentXml, userName, 'Before Auto-Layout');
      previousXmlRef.current = currentXml;

      // 3. Run layoutProcess from bpmn-auto-layout (bpmn-js-auto-layout engine)
      const layoutedXml = await layoutProcess(currentXml);

      // 4. Import the laid out XML into the active modeler
      await modelerRef.current.importXML(layoutedXml);

      // 5. Fit canvas viewport so the entire newly organized diagram is in view
      try {
        const canvas = modelerRef.current.get ? modelerRef.current.get('canvas', false) : null;
        if (canvas) {
          canvas.zoom('fit-viewport');
        }
      } catch (canvasErr) {
        console.warn('Could not reset canvas zoom after auto-layout:', canvasErr);
      }

      // 6. Save post-layout snapshot in history
      saveSnapshot('bpmn', layoutedXml, userName, 'Auto-Layout (bpmn-js-auto-layout)');

      // 7. Success notification with instant undo option
      setLayoutNotification({
        message: `Diagram auto-organized (${visibleShapes.length} elements positioned)`,
        type: 'success',
        canUndo: true
      });
    } catch (err: any) {
      console.error('Error during bpmn-js-auto-layout:', err);
      setLayoutNotification({
        message: `Auto-layout failed: ${err?.message || 'Could not layout process diagram'}`,
        type: 'error'
      });
    } finally {
      setIsLayouting(false);
    }
  }, [modelerRef, canEdit, isLayouting, saveSnapshot, userName]);

  /**
   * Instant undo of the last auto-layout operation
   */
  const handleUndoAutoLayout = useCallback(async () => {
    if (!previousXmlRef.current || !modelerRef.current) return;
    try {
      const xmlToRestore = previousXmlRef.current;
      await modelerRef.current.importXML(xmlToRestore);

      try {
        const canvas = modelerRef.current.get ? modelerRef.current.get('canvas', false) : null;
        if (canvas) {
          canvas.zoom('fit-viewport');
        }
      } catch (e) {}

      saveSnapshot('bpmn', xmlToRestore, userName, 'Revert Auto-Layout');
      previousXmlRef.current = null;
      setLayoutNotification({
        message: 'Reverted to previous diagram layout',
        type: 'info',
        canUndo: false
      });
    } catch (e: any) {
      console.error('Failed to undo auto-layout:', e);
      setLayoutNotification({
        message: 'Failed to restore previous layout',
        type: 'error'
      });
    }
  }, [modelerRef, saveSnapshot, userName]);

  // Backward compatibility alias for single-click execution
  const handleCleanup = handleAutoLayout;

  const acceptLayout = useCallback(async () => {
    if (!previewXml || !modelerRef.current) return;
    try {
      const { xml: oldXml } = await modelerRef.current.saveXML({ format: true });
      saveSnapshot('bpmn', oldXml, userName, 'Before Auto-Format');
      
      await modelerRef.current.importXML(previewXml);
      
      const { xml: newXml } = await modelerRef.current.saveXML({ format: true });
      saveSnapshot('bpmn', newXml, userName, 'After Auto-Format');
      
      setPreviewXml(null);
    } catch(e) {
      console.error(e);
    }
  }, [previewXml, modelerRef, saveSnapshot, userName]);
  
  const rejectLayout = useCallback(() => {
    setPreviewXml(null);
  }, []);

  const handleAlign = useCallback((type: "center" | "middle") => {
    if (!modelerRef.current) return;
    try {
      const selectionModule = modelerRef.current.get("selection");
      const alignElementsModule = modelerRef.current.get("alignElements");
      const selection = selectionModule.get();
      if (selection && selection.length > 1) {
        alignElementsModule.trigger(selection, type);
      } else {
        setLayoutNotification({
          message: "Please select multiple elements on the canvas to align.",
          type: "info"
        });
      }
    } catch (e) {
      console.error("Align failed", e);
    }
  }, [modelerRef]);

  const handleSnapSelectedToGrid = useCallback(() => {
    if (!modelerRef.current) return;
    try {
      const selectionModule = modelerRef.current.get("selection");
      const modeling = modelerRef.current.get("modeling");
      const selection = selectionModule.get();
      if (!selection || selection.length === 0) return;

      const SPACING = 10;
      selection.forEach((el: any) => {
        if (el && typeof el.x === 'number' && typeof el.y === 'number') {
          const targetX = Math.round(el.x / SPACING) * SPACING;
          const targetY = Math.round(el.y / SPACING) * SPACING;
          const dx = targetX - el.x;
          const dy = targetY - el.y;
          if (dx !== 0 || dy !== 0) {
            modeling.moveShape(el, { x: dx, y: dy });
          }
        }
      });
    } catch (e) {
      console.error("Snap selected to grid failed", e);
    }
  }, [modelerRef]);

  return {
    handleAutoLayout,
    handleUndoAutoLayout,
    handleCleanup,
    isLayouting,
    layoutNotification,
    dismissNotification,
    handleAlign,
    handleSnapSelectedToGrid,
    previewXml,
    acceptLayout,
    rejectLayout
  };
}
