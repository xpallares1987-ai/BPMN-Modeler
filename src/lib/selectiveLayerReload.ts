import type { ModelType, VersionSnapshot } from './storage';
import { useWorkspaceStore } from '../store/workspaceStore';
import {
  runWithoutPersisting,
  workspaceIdbStorage,
} from '../store/workspacePersistence';
import { resolveVersionPayload } from '../config/modelerUtils';
import { formatLayerLabel } from './workspaceCrossTabSync';
import { validateMergedLayerPayload } from './conflictDiffUtils';

export interface SelectiveLayerReloadResult {
  ok: boolean;
  layer: ModelType;
  versionLabel?: string;
  appliedToMountedModeler: boolean;
  error?: string;
}

const WORKSPACE_STORAGE_KEY = 'seaflow-workspace-storage';
const RESTORE_TIMEOUT_MS = 6000;

function getVersionListKey(layer: ModelType): 'bpmnVersions' | 'dmnVersions' | 'formVersions' {
  if (layer === 'dmn') return 'dmnVersions';
  if (layer === 'form') return 'formVersions';
  return 'bpmnVersions';
}

async function readPersistedLayerVersions(layer: ModelType): Promise<VersionSnapshot[]> {
  try {
    const raw = await workspaceIdbStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const listKey = getVersionListKey(layer);
    const list = parsed?.state?.[listKey];
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn(`Failed to read persisted ${layer} versions from IndexedDB:`, err);
    return [];
  }
}

export interface RemoteLayerSnapshotData {
  snapshot: VersionSnapshot;
  payload: string;
  mergedVersions: VersionSnapshot[];
}

export interface SelectiveLayerReloadOptions {
  /** Allow overwriting a layer with local unsaved edits after explicit user confirmation. */
  forceOverwrite?: boolean;
}

/**
 * Reads the newest snapshot metadata & payload written by another browser tab for `layer`
 * without mutating local Zustand state or overwriting unsaved canvas edits.
 */
export async function readLatestRemoteLayerSnapshot(
  layer: ModelType,
  broadcastSnapshot?: VersionSnapshot
): Promise<RemoteLayerSnapshotData | null> {
  const currentState = useWorkspaceStore.getState();
  const listKey = getVersionListKey(layer);
  const persistedVersions = await readPersistedLayerVersions(layer);
  const existingVersions = currentState[listKey] || [];
  let mergedVersions: VersionSnapshot[] =
    persistedVersions.length > 0 ? [...persistedVersions] : [...existingVersions];

  if (
    broadcastSnapshot &&
    broadcastSnapshot.id &&
    !mergedVersions.some((item) => item.id === broadcastSnapshot.id)
  ) {
    mergedVersions = [broadcastSnapshot, ...mergedVersions];
  }

  if (mergedVersions.length === 0) {
    return null;
  }

  const latestSnapshot = mergedVersions[0];
  const payload = await resolveVersionPayload(latestSnapshot);
  if (!payload) {
    return null;
  }

  return {
    snapshot: latestSnapshot,
    payload,
    mergedVersions,
  };
}

/**
 * Selectively reloads a single layer (`bpmn`, `dmn`, or `form`) from IndexedDB
 * directly into its mounted modeler without refreshing the page or overwriting other
 * layers' unsaved local edits. Blocks dirty layers unless `options.forceOverwrite` is true.
 */
export async function reloadSingleLayerFromStorage(
  layer: ModelType,
  broadcastSnapshot?: VersionSnapshot,
  options?: SelectiveLayerReloadOptions
): Promise<SelectiveLayerReloadResult> {
  const currentState = useWorkspaceStore.getState();
  if (currentState.unsavedChanges?.[layer] && !options?.forceOverwrite) {
    return {
      ok: false,
      layer,
      appliedToMountedModeler: false,
      error: `${formatLayerLabel(layer)} has unsaved local edits and cannot be silently overwritten.`,
    };
  }

  const remoteData = await readLatestRemoteLayerSnapshot(layer, broadcastSnapshot);
  if (!remoteData) {
    return {
      ok: false,
      layer,
      appliedToMountedModeler: false,
      error: `Latest ${formatLayerLabel(layer)} snapshot payload is unavailable in IndexedDB.`,
    };
  }

  const { snapshot: latestSnapshot, payload, mergedVersions } = remoteData;
  const listKey = getVersionListKey(layer);

  // Update only the target layer's version history in memory without triggering a
  // redundant IndexedDB write back over another tab's persisted workspace state.
  runWithoutPersisting(() => {
    useWorkspaceStore.setState({
      [listKey]: mergedVersions,
    });
  });

  const versionLabel =
    latestSnapshot.version ||
    latestSnapshot.description ||
    new Date(latestSnapshot.timestamp).toLocaleTimeString();

  if (typeof window === 'undefined') {
    return {
      ok: true,
      layer,
      versionLabel,
      appliedToMountedModeler: false,
    };
  }

  return new Promise<SelectiveLayerReloadResult>((resolve) => {
    let settled = false;
    let claimedByMountedModeler = false;

    const finish = (result: SelectiveLayerReloadResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        layer,
        versionLabel,
        appliedToMountedModeler: claimedByMountedModeler,
        error: `Timed out while reloading ${formatLayerLabel(layer)} modeler.`,
      });
    }, RESTORE_TIMEOUT_MS);

    window.dispatchEvent(
      new CustomEvent('restore-version', {
        detail: {
          tab: layer,
          version: { ...latestSnapshot, data: payload },
          skipGuard: true,
          skipSnapshot: true,
          fromCrossTab: true,
          silent: true,
          onClaim: () => {
            claimedByMountedModeler = true;
          },
          onComplete: (outcome?: { ok?: boolean; error?: string }) => {
            if (outcome && outcome.ok === false) {
              finish({
                ok: false,
                layer,
                versionLabel,
                appliedToMountedModeler: true,
                error:
                  outcome.error ||
                  `Failed to reload ${formatLayerLabel(layer)} into the active canvas.`,
              });
              return;
            }
            finish({
              ok: true,
              layer,
              versionLabel,
              appliedToMountedModeler: true,
            });
          },
        },
      })
    );

    // If no mounted modeler claimed the event synchronously, updating the store's
    // version history above is already sufficient for the next time the user opens the tab.
    if (!claimedByMountedModeler) {
      finish({
        ok: true,
        layer,
        versionLabel,
        appliedToMountedModeler: false,
      });
    }
  });
}

/**
 * Validates and injects a selectively cherry-picked XML/JSON payload directly into the
 * target layer's mounted modeler without overwriting unrelated hunks.
 */
export async function applyMergedLayerPayload(
  layer: ModelType,
  mergedPayload: string,
  description = 'Cherry-picked cross-tab merge'
): Promise<SelectiveLayerReloadResult> {
  const validation = validateMergedLayerPayload(layer, mergedPayload);
  if (!validation.valid) {
    return {
      ok: false,
      layer,
      appliedToMountedModeler: false,
      error: validation.error || `Merged ${formatLayerLabel(layer)} payload is invalid.`,
    };
  }

  if (typeof window === 'undefined') {
    useWorkspaceStore.getState().saveSnapshot(layer, mergedPayload, 'Local Merge', description);
    return {
      ok: true,
      layer,
      versionLabel: description,
      appliedToMountedModeler: false,
    };
  }

  return new Promise<SelectiveLayerReloadResult>((resolve) => {
    let settled = false;
    let claimedByMountedModeler = false;

    const finish = (result: SelectiveLayerReloadResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        layer,
        versionLabel: description,
        appliedToMountedModeler: claimedByMountedModeler,
        error: `Timed out while applying merged ${formatLayerLabel(layer)} changes.`,
      });
    }, RESTORE_TIMEOUT_MS);

    const syntheticSnapshot: VersionSnapshot = {
      id: `cherry-pick-${Date.now()}`,
      type: layer,
      timestamp: Date.now(),
      author: 'Local Merge',
      description,
      data: mergedPayload,
    };

    window.dispatchEvent(
      new CustomEvent('restore-version', {
        detail: {
          tab: layer,
          version: syntheticSnapshot,
          skipGuard: true,
          skipSnapshot: true,
          fromCrossTab: true,
          silent: true,
          onClaim: () => {
            claimedByMountedModeler = true;
          },
          onComplete: (outcome?: { ok?: boolean; error?: string }) => {
            if (outcome && outcome.ok === false) {
              finish({
                ok: false,
                layer,
                versionLabel: description,
                appliedToMountedModeler: true,
                error:
                  outcome.error ||
                  `Modeler rejected the cherry-picked ${formatLayerLabel(layer)} payload. Include matching structural hunks or copy the hunk manually.`,
              });
              return;
            }
            useWorkspaceStore.getState().setUnsavedChanges(layer, true);
            finish({
              ok: true,
              layer,
              versionLabel: description,
              appliedToMountedModeler: true,
            });
          },
        },
      })
    );

    if (!claimedByMountedModeler) {
      useWorkspaceStore.getState().saveSnapshot(layer, mergedPayload, 'Local Merge', description);
      finish({
        ok: true,
        layer,
        versionLabel: description,
        appliedToMountedModeler: false,
      });
    }
  });
}
