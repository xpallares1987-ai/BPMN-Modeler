import { create, type Mutate, type StoreApi, type UseBoundStore } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ModelType } from '../lib/storage';
import {
  WORKSPACE_STORAGE_VERSION,
  TRANSIENT_WORKSPACE_KEYS,
  migrateWorkspaceState,
  mergeWorkspaceState,
} from '../lib/workspaceMigration';
import {
  workspaceIdbStorage,
  flushPendingWorkspaceWrite,
  registerSqliteMirrorHook,
} from './workspacePersistence';
import { registerWorkspaceStoreBridge } from '../lib/sqlitePersistence';
import { createCoreWorkspaceSlice } from './slices/coreWorkspaceSlice';
import {
  createViewportBookmarksSlice,
  VIEWPORT_SESSION_KEY_PREFIX,
  loadSessionViewport,
  saveSessionViewport,
} from './slices/viewportBookmarksSlice';
import { createVersionHistorySlice } from './slices/versionHistorySlice';
import { createPluginsSlice, defaultBuiltInPlugins } from './slices/pluginsSlice';
import {
  createLogisticsResourcesSlice,
  defaultLogisticsResources,
} from './slices/logisticsResourcesSlice';
import { createSqliteBackupSlice } from './slices/sqliteBackupSlice';
import type {
  WorkspaceActions,
  WorkspaceState,
  ExtensionPlugin,
  BpmnPreset,
  ElementLayout,
  LayoutSnapshot,
  ModelMetadata,
  TabViewportState,
  SyncStatus,
  AutoSaveMode,
  SettingsSection,
  PendingTemplateLoad,
  SqliteBackupStatus,
} from './slices/types';

export {
  VIEWPORT_SESSION_KEY_PREFIX,
  loadSessionViewport,
  saveSessionViewport,
  defaultBuiltInPlugins,
  defaultLogisticsResources,
  flushPendingWorkspaceWrite,
};

export type {
  WorkspaceActions,
  WorkspaceState,
  ExtensionPlugin,
  BpmnPreset,
  ElementLayout,
  LayoutSnapshot,
  ModelMetadata,
  TabViewportState,
  SyncStatus,
  AutoSaveMode,
  SettingsSection,
  PendingTemplateLoad,
  SqliteBackupStatus,
};

export type WorkspaceStore = UseBoundStore<
  Mutate<StoreApi<WorkspaceState>, [['zustand/persist', Partial<WorkspaceState>]]>
> & {
  setUnsavedChanges: WorkspaceActions['setUnsavedChanges'];
};

const baseWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get, api) => ({
      ...createCoreWorkspaceSlice(set, get, api),
      ...createViewportBookmarksSlice(set, get, api),
      ...createVersionHistorySlice(set, get, api),
      ...createPluginsSlice(set, get, api),
      ...createLogisticsResourcesSlice(set, get, api),
      ...createSqliteBackupSlice(set, get, api),
    }),
    {
      name: 'seaflow-workspace-storage',
      version: WORKSPACE_STORAGE_VERSION,
      storage: createJSONStorage(() => workspaceIdbStorage),
      migrate: (persistedState, version) =>
        migrateWorkspaceState(persistedState, version) as Partial<WorkspaceState>,
      partialize: (state): Partial<WorkspaceState> => {
        const persisted: Record<string, any> = {};
        for (const [key, value] of Object.entries(state)) {
          if (TRANSIENT_WORKSPACE_KEYS.has(key) || typeof value === 'function') {
            continue;
          }
          persisted[key] = value;
        }
        return persisted as Partial<WorkspaceState>;
      },
      merge: (persistedState, currentState) => mergeWorkspaceState(persistedState, currentState),
      onRehydrateStorage: () => (rehydratedState) => {
        if (!rehydratedState) return;
        const initialActions = extractWorkspaceActions(baseWorkspaceStore.getInitialState());
        if (typeof rehydratedState.setUnsavedChanges !== 'function') {
          baseWorkspaceStore.setState(initialActions);
        }
      },
    }
  )
);

function extractWorkspaceActions(state: WorkspaceState): Partial<WorkspaceActions> {
  const actions: Partial<WorkspaceActions> = {};
  for (const [key, value] of Object.entries(state)) {
    if (typeof value === 'function') {
      (actions as Record<string, unknown>)[key] = value;
    }
  }
  return actions;
}

/**
 * Static store initializer:
 * Ensures all action methods (including `setUnsavedChanges`) are permanently bound on
 * both `useWorkspaceStore.getState()` and the exported store object itself.
 */
function initializeWorkspaceStore(): WorkspaceStore {
  const initialState = baseWorkspaceStore.getInitialState();
  const canonicalActions = extractWorkspaceActions(initialState);

  const fallbackSetUnsavedChanges: WorkspaceActions['setUnsavedChanges'] = (tab, dirty) => {
    baseWorkspaceStore.setState((state) => {
      const current = state.unsavedChanges || { bpmn: false, dmn: false, form: false };
      if (current[tab] === dirty) return state;
      return {
        unsavedChanges: {
          ...current,
          [tab]: dirty,
        },
      };
    });
  };

  const boundSetUnsavedChanges: WorkspaceActions['setUnsavedChanges'] =
    typeof canonicalActions.setUnsavedChanges === 'function'
      ? canonicalActions.setUnsavedChanges
      : fallbackSetUnsavedChanges;

  if (typeof baseWorkspaceStore.getState().setUnsavedChanges !== 'function') {
    baseWorkspaceStore.setState({
      ...canonicalActions,
      setUnsavedChanges: boundSetUnsavedChanges,
    });
  }

  const rawGetState = baseWorkspaceStore.getState.bind(baseWorkspaceStore);
  let cachedRawState: WorkspaceState | undefined;
  let cachedPatchedState: WorkspaceState | undefined;

  baseWorkspaceStore.getState = (): WorkspaceState => {
    const current = rawGetState();
    if (current && typeof current.setUnsavedChanges === 'function') {
      return current;
    }
    if (current === cachedRawState && cachedPatchedState) {
      return cachedPatchedState;
    }
    const patched: WorkspaceState = {
      ...initialState,
      ...current,
      ...canonicalActions,
      setUnsavedChanges: boundSetUnsavedChanges,
    };
    cachedRawState = current;
    cachedPatchedState = patched;
    return patched;
  };

  return Object.assign(baseWorkspaceStore, {
    setUnsavedChanges: (tab: ModelType, dirty: boolean) => {
      baseWorkspaceStore.getState().setUnsavedChanges(tab, dirty);
    },
  }) as WorkspaceStore;
}

export const useWorkspaceStore: WorkspaceStore = initializeWorkspaceStore();

// Connect the zero-dependency SQLite WASM persistence adapter to the live Zustand store
registerWorkspaceStoreBridge({
  getState: () => {
    const state = useWorkspaceStore.getState();
    return {
      bpmnVersions: state.bpmnVersions,
      dmnVersions: state.dmnVersions,
      formVersions: state.formVersions,
      templates: state.templates,
      logisticsResources: state.logisticsResources,
      modelMetadata: state.modelMetadata,
      diagramTags: state.diagramTags,
      lastModified: state.lastModified,
      queueTemplateLoad: state.queueTemplateLoad,
    };
  },
  setState: (patch) => {
    useWorkspaceStore.setState(patch);
  },
});

registerSqliteMirrorHook({
  isEnabled: () => Boolean(useWorkspaceStore.getState().sqliteAutoBackupEnabled),
  getSnapshotState: () => {
    const state = useWorkspaceStore.getState();
    return {
      bpmnVersions: state.bpmnVersions,
      dmnVersions: state.dmnVersions,
      formVersions: state.formVersions,
      templates: state.templates,
      logisticsResources: state.logisticsResources,
      modelMetadata: state.modelMetadata,
      diagramTags: state.diagramTags,
      lastModified: state.lastModified,
    };
  },
  onMirrorComplete: () => {
    void useWorkspaceStore.getState().refreshSqliteBackupStats(false);
  },
});

/**
 * Static state accessor for non-React modules (e.g., hooks, modeler utilities, and services),
 * guaranteed to expose `setUnsavedChanges` and all canonical workspace actions.
 */
export const getState = (): WorkspaceState => useWorkspaceStore.getState();
