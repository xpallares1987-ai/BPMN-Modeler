import type { ModelType } from './storage';

const MODEL_TABS: ModelType[] = ['bpmn', 'dmn', 'form'];

export const SAVE_ALL_DIRTY_LAYERS_EVENT = 'trigger-save-all-dirty-layers';
export const SAVE_ALL_DIRTY_BINDING_ID = 'ctrl+shift+s, cmd+shift+s';

export const MODEL_TAB_LABELS: Record<ModelType, string> = {
  bpmn: 'BPMN',
  dmn: 'DMN',
  form: 'Form',
};

export interface BatchSaveDirtyLayersResult {
  savedTabs: ModelType[];
  failedTabs: ModelType[];
}

export function getDirtyModelTabs(
  unsavedChanges: Partial<Record<ModelType, boolean>> | undefined
): ModelType[] {
  if (!unsavedChanges) return [];
  return MODEL_TABS.filter((tab) => Boolean(unsavedChanges[tab]));
}

function saveSingleDirtyTab(tab: ModelType, description: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(ok);
    };

    const timeoutId = setTimeout(() => finish(false), 3500);

    window.dispatchEvent(
      new CustomEvent('save-snapshot-request', {
        detail: {
          tab,
          description,
          silent: true,
          onComplete: (ok: boolean) => finish(Boolean(ok)),
        },
      })
    );
  });
}

/**
 * Triggers a coordinated snapshot save across every dirty BPMN, DMN, and Form layer
 * currently mounted in the workspace, returning which layers succeeded or failed.
 */
export async function saveAllDirtyLayers(
  dirtyTabs: ModelType[],
  description = 'Batch Save (All Dirty Layers)'
): Promise<BatchSaveDirtyLayersResult> {
  if (dirtyTabs.length === 0 || typeof window === 'undefined') {
    return { savedTabs: [], failedTabs: [] };
  }

  const results = await Promise.all(
    dirtyTabs.map(async (tab) => ({
      tab,
      ok: await saveSingleDirtyTab(tab, description),
    }))
  );

  return {
    savedTabs: results.filter((r) => r.ok).map((r) => r.tab),
    failedTabs: results.filter((r) => !r.ok).map((r) => r.tab),
  };
}
