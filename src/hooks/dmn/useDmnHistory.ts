import { useCallback, useEffect, useState } from 'react';

export function useDmnHistory(modelerRef: any, canEdit: boolean, modelerInstance?: any) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const getActiveModeler = useCallback(() => {
    return modelerInstance || modelerRef.current;
  }, [modelerInstance, modelerRef]);

  const updateState = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler) {
      try {
        const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
        if (viewer && viewer.get) {
          const commandStack = viewer.get('commandStack', false);
          if (commandStack) {
            setCanUndo(Boolean(commandStack.canUndo && commandStack.canUndo()));
            setCanRedo(Boolean(commandStack.canRedo && commandStack.canRedo()));
            return;
          }
        }
      } catch (e) {}
    }
    setCanUndo(false);
    setCanRedo(false);
  }, [getActiveModeler]);

  useEffect(() => {
    const modeler = getActiveModeler();
    if (!modeler) return;

    let currentViewerEventBus: any = null;

    const attachToViewer = () => {
      try {
        if (currentViewerEventBus) {
          currentViewerEventBus.off('commandStack.changed', updateState);
        }
        const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
        if (viewer && viewer.get) {
          currentViewerEventBus = viewer.get('eventBus', false);
          if (currentViewerEventBus) {
            currentViewerEventBus.on('commandStack.changed', updateState);
          }
        }
      } catch (e) {}
      updateState();
    };

    if (typeof modeler.on === 'function') {
      modeler.on('views.changed', attachToViewer);
      modeler.on('import.done', attachToViewer);
    }
    attachToViewer();

    return () => {
      try {
        if (typeof modeler.off === 'function') {
          modeler.off('views.changed', attachToViewer);
          modeler.off('import.done', attachToViewer);
        }
        if (currentViewerEventBus) {
          currentViewerEventBus.off('commandStack.changed', updateState);
        }
      } catch (e) {}
    };
  }, [getActiveModeler, updateState]);

  const handleUndo = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler && canEdit) {
      try {
        const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
        if (viewer && viewer.get) {
          const commandStack = viewer.get('commandStack', false);
          if (commandStack && commandStack.canUndo && commandStack.canUndo()) {
            commandStack.undo();
            updateState();
          } else if (commandStack && commandStack.undo) {
            commandStack.undo();
            updateState();
          }
        }
      } catch (e) { console.error('DMN undo failed:', e); }
    }
  }, [getActiveModeler, canEdit, updateState]);

  const handleRedo = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler && canEdit) {
      try {
        const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
        if (viewer && viewer.get) {
          const commandStack = viewer.get('commandStack', false);
          if (commandStack && commandStack.canRedo && commandStack.canRedo()) {
            commandStack.redo();
            updateState();
          } else if (commandStack && commandStack.redo) {
            commandStack.redo();
            updateState();
          }
        }
      } catch (e) { console.error('DMN redo failed:', e); }
    }
  }, [getActiveModeler, canEdit, updateState]);

  return { handleUndo, handleRedo, canUndo, canRedo, updateState };
}
