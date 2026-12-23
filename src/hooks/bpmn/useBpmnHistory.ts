import { useCallback, useEffect, useState } from 'react';

export function useBpmnHistory(modelerRef: any, canEdit: boolean, modelerInstance?: any) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const getActiveModeler = useCallback(() => {
    return modelerInstance || modelerRef.current;
  }, [modelerInstance, modelerRef]);

  const updateState = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler) {
      try {
        const commandStack = modeler.get ? modeler.get('commandStack', false) : null;
        if (commandStack) {
          setCanUndo(Boolean(commandStack.canUndo && commandStack.canUndo()));
          setCanRedo(Boolean(commandStack.canRedo && commandStack.canRedo()));
          return;
        }
      } catch (e) {}
    }
    setCanUndo(false);
    setCanRedo(false);
  }, [getActiveModeler]);

  useEffect(() => {
    const modeler = getActiveModeler();
    if (!modeler) return;

    const attachListeners = () => {
      try {
        const eventBus = modeler.get ? modeler.get('eventBus', false) : null;
        if (eventBus) {
          eventBus.on('commandStack.changed', updateState);
          eventBus.on('import.done', updateState);
        }
      } catch (e) {}
      updateState();
    };

    attachListeners();

    return () => {
      try {
        const eventBus = modeler.get ? modeler.get('eventBus', false) : null;
        if (eventBus) {
          eventBus.off('commandStack.changed', updateState);
          eventBus.off('import.done', updateState);
        }
      } catch (e) {}
    };
  }, [getActiveModeler, updateState]);

  const handleUndo = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler && canEdit) {
      try {
        const commandStack = modeler.get ? modeler.get('commandStack', false) : null;
        if (commandStack && commandStack.canUndo && commandStack.canUndo()) {
          commandStack.undo();
          updateState();
        }
      } catch (e) { console.error('BPMN undo failed:', e); }
    }
  }, [getActiveModeler, canEdit, updateState]);

  const handleRedo = useCallback(() => {
    const modeler = getActiveModeler();
    if (modeler && canEdit) {
      try {
        const commandStack = modeler.get ? modeler.get('commandStack', false) : null;
        if (commandStack && commandStack.canRedo && commandStack.canRedo()) {
          commandStack.redo();
          updateState();
        }
      } catch (e) { console.error('BPMN redo failed:', e); }
    }
  }, [getActiveModeler, canEdit, updateState]);

  return { handleUndo, handleRedo, canUndo, canRedo, updateState };
}
