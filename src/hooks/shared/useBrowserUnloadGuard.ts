import { useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

/**
 * Pairs `unsavedChanges` across BPMN, DMN, and Form tabs with a configurable
 * `beforeunload` browser confirmation prompt whenever un-snapshotted edits exist.
 */
export function useBrowserUnloadGuard(): boolean {
  const unsavedChanges = useWorkspaceStore((state) => state.unsavedChanges);
  const warnOnUnsavedUnload = useWorkspaceStore((state) => state.warnOnUnsavedUnload);

  const hasUnsavedModels = Boolean(
    unsavedChanges?.bpmn || unsavedChanges?.dmn || unsavedChanges?.form
  );
  const isGuardActive = Boolean(warnOnUnsavedUnload && hasUnsavedModels);

  useEffect(() => {
    if (!isGuardActive || typeof window === 'undefined') return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Required by Chromium/Safari/Firefox to trigger the native unsaved-changes dialog
      event.returnValue = '';
      return '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isGuardActive]);

  return isGuardActive;
}
