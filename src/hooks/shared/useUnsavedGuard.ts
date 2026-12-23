import { useCallback, useState } from 'react';
import { ModelType } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';

export interface PendingGuardAction {
  kind: 'upload' | 'restore';
  label: string;
  execute: () => void | Promise<void>;
}

/**
 * Guards destructive canvas replacements (file upload or version restore)
 * when there are unsaved edits since the last snapshot.
 */
export function useUnsavedGuard(type: ModelType) {
  const [pendingAction, setPendingAction] = useState<PendingGuardAction | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const requestGuardedAction = useCallback(
    (action: PendingGuardAction) => {
      const hasUnsaved = useWorkspaceStore.getState().unsavedChanges?.[type];
      if (!hasUnsaved) {
        action.execute();
        return;
      }
      setPendingAction(action);
    },
    [type]
  );

  const confirmSaveAndProceed = useCallback(
    async (saveCurrentSnapshot: () => Promise<void>) => {
      if (!pendingAction) return;
      const actionToRun = pendingAction;
      setIsProcessing(true);
      try {
        await saveCurrentSnapshot();
        setPendingAction(null);
        await actionToRun.execute();
      } finally {
        setIsProcessing(false);
      }
    },
    [pendingAction]
  );

  const confirmDiscardAndProceed = useCallback(async () => {
    if (!pendingAction) return;
    const actionToRun = pendingAction;
    setIsProcessing(true);
    try {
      setPendingAction(null);
      await actionToRun.execute();
    } finally {
      setIsProcessing(false);
    }
  }, [pendingAction]);

  const cancelPendingAction = useCallback(() => {
    setPendingAction(null);
  }, []);

  return {
    pendingAction,
    isProcessing,
    requestGuardedAction,
    confirmSaveAndProceed,
    confirmDiscardAndProceed,
    cancelPendingAction,
  };
}
