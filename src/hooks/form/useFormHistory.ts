import { useCallback, useEffect, useState, useRef } from 'react';

export function useFormHistory(modelerRef: any, canEdit: boolean, editorInstance?: any) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Fallback state stack in case of direct schema manipulations
  const historyStackRef = useRef<string[]>([]);
  const pointerRef = useRef<number>(-1);
  const isExecutingHistoryRef = useRef<boolean>(false);

  const getActiveEditor = useCallback(() => {
    return editorInstance || modelerRef.current;
  }, [editorInstance, modelerRef]);

  const updateState = useCallback(() => {
    const editor = getActiveEditor();
    if (editor) {
      try {
        const commandStack = editor.get ? editor.get('commandStack', false) : null;
        if (commandStack && typeof commandStack.canUndo === 'function') {
          setCanUndo(Boolean(commandStack.canUndo()));
          setCanRedo(Boolean(commandStack.canRedo()));
          return;
        }
      } catch (e) {}

      // Fallback evaluation
      setCanUndo(pointerRef.current > 0);
      setCanRedo(pointerRef.current < historyStackRef.current.length - 1);
      return;
    }
    setCanUndo(false);
    setCanRedo(false);
  }, [getActiveEditor]);

  useEffect(() => {
    const editor = getActiveEditor();
    if (!editor) return;

    const recordSnapshot = () => {
      if (isExecutingHistoryRef.current) return;
      try {
        const schema = editor.getSchema ? editor.getSchema() : (editor._state?.schema || null);
        if (schema) {
          const schemaStr = JSON.stringify(schema);
          const currentHead = historyStackRef.current[pointerRef.current];
          if (currentHead !== schemaStr) {
            const newStack = historyStackRef.current.slice(0, pointerRef.current + 1);
            newStack.push(schemaStr);
            if (newStack.length > 50) newStack.shift();
            historyStackRef.current = newStack;
            pointerRef.current = newStack.length - 1;
          }
        }
      } catch (e) {}
    };

    const handleChanged = () => {
      recordSnapshot();
      updateState();
    };

    try {
      const eventBus = editor.get ? editor.get('eventBus', false) : null;
      if (eventBus && typeof eventBus.on === 'function') {
        eventBus.on('commandStack.changed', updateState);
        eventBus.on('import.done', handleChanged);
      }
      if (typeof editor.on === 'function') {
        editor.on('changed', handleChanged);
        editor.on('import.done', handleChanged);
      }
    } catch (e) {}

    recordSnapshot();
    updateState();

    return () => {
      try {
        const eventBus = editor.get ? editor.get('eventBus', false) : null;
        if (eventBus && typeof eventBus.off === 'function') {
          eventBus.off('commandStack.changed', updateState);
          eventBus.off('import.done', handleChanged);
        }
        if (typeof editor.off === 'function') {
          editor.off('changed', handleChanged);
          editor.off('import.done', handleChanged);
        }
      } catch (e) {}
    };
  }, [getActiveEditor, updateState]);

  const handleUndo = useCallback(() => {
    const editor = getActiveEditor();
    if (!editor || !canEdit) return;
    try {
      const commandStack = editor.get ? editor.get('commandStack', false) : null;
      if (commandStack && typeof commandStack.canUndo === 'function') {
        if (commandStack.canUndo()) {
          commandStack.undo();
          updateState();
          return;
        }
      }
      const editorActions = editor.get ? editor.get('editorActions', false) : null;
      if (editorActions && typeof editorActions.trigger === 'function') {
        editorActions.trigger('undo');
        updateState();
        return;
      }

      // Fallback schema stack undo
      if (pointerRef.current > 0) {
        pointerRef.current -= 1;
        const targetSchemaStr = historyStackRef.current[pointerRef.current];
        if (targetSchemaStr && editor.importSchema) {
          isExecutingHistoryRef.current = true;
          editor.importSchema(JSON.parse(targetSchemaStr)).finally(() => {
            isExecutingHistoryRef.current = false;
            updateState();
          });
        }
      }
    } catch (e) {
      console.error('Form undo error:', e);
    }
  }, [getActiveEditor, canEdit, updateState]);

  const handleRedo = useCallback(() => {
    const editor = getActiveEditor();
    if (!editor || !canEdit) return;
    try {
      const commandStack = editor.get ? editor.get('commandStack', false) : null;
      if (commandStack && typeof commandStack.canRedo === 'function') {
        if (commandStack.canRedo()) {
          commandStack.redo();
          updateState();
          return;
        }
      }
      const editorActions = editor.get ? editor.get('editorActions', false) : null;
      if (editorActions && typeof editorActions.trigger === 'function') {
        editorActions.trigger('redo');
        updateState();
        return;
      }

      // Fallback schema stack redo
      if (pointerRef.current < historyStackRef.current.length - 1) {
        pointerRef.current += 1;
        const targetSchemaStr = historyStackRef.current[pointerRef.current];
        if (targetSchemaStr && editor.importSchema) {
          isExecutingHistoryRef.current = true;
          editor.importSchema(JSON.parse(targetSchemaStr)).finally(() => {
            isExecutingHistoryRef.current = false;
            updateState();
          });
        }
      }
    } catch (e) {
      console.error('Form redo error:', e);
    }
  }, [getActiveEditor, canEdit, updateState]);

  return { handleUndo, handleRedo, canUndo, canRedo, updateState };
}
