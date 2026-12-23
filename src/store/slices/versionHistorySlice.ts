import type { ModelType, VersionSnapshot } from '../../lib/storage';
import { db } from '../../lib/db';
import { getNextVersionIdentifier } from '../../lib/versionUtils';
import { computePayloadChecksum } from '../../lib/snapshotIntegrity';
import { broadcastWorkspaceUpdate } from '../../lib/workspaceCrossTabSync';
import {
  isQuotaExceededError,
  notifyStorageQuotaExceeded,
  notifyStorageQuotaRecovered,
  scheduleSqliteRelationalMirror,
} from '../workspacePersistence';
import type { AutoPruneLogEntry, VersionHistorySlice, WorkspaceSliceCreator } from './types';

const MAX_AUTO_PRUNE_LOG_ENTRIES = 10;

function getVersionListKey(type: ModelType): 'bpmnVersions' | 'dmnVersions' | 'formVersions' {
  if (type === 'dmn') return 'dmnVersions';
  if (type === 'form') return 'formVersions';
  return 'bpmnVersions';
}

export const createVersionHistorySlice: WorkspaceSliceCreator<VersionHistorySlice> = (set, get) => ({
  bpmnVersions: [],
  dmnVersions: [],
  formVersions: [],
  historyPruneLimit: 50,
  setHistoryPruneLimit: (limit: number) => set({ historyPruneLimit: limit }),
  pruneProtectedTags: true,
  setPruneProtectedTags: (val: boolean) => set({ pruneProtectedTags: val }),
  autoPruneOnHighStorage: false,
  setAutoPruneOnHighStorage: (enabled: boolean) => set({ autoPruneOnHighStorage: enabled }),
  autoPruneThresholdPercent: 85,
  setAutoPruneThresholdPercent: (percent: number) => {
    const safe = Number.isFinite(percent) ? Math.max(50, Math.min(95, Math.round(percent))) : 85;
    set({ autoPruneThresholdPercent: safe });
  },
  autoPruneKeepLatestPerTab: 5,
  setAutoPruneKeepLatestPerTab: (count: number) => {
    const safe = Number.isFinite(count) ? Math.max(1, Math.min(50, Math.round(count))) : 5;
    set({ autoPruneKeepLatestPerTab: safe });
  },
  autoPruneLog: [],
  recordAutoPruneRun: (entry) => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `prune-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const nextEntry: AutoPruneLogEntry = {
      id,
      ...entry,
    };
    set((state) => ({
      autoPruneLog: [nextEntry, ...(Array.isArray(state.autoPruneLog) ? state.autoPruneLog : [])].slice(
        0,
        MAX_AUTO_PRUNE_LOG_ENTRIES
      ),
    }));
  },
  clearAutoPruneLog: () => set({ autoPruneLog: [] }),

  saveSnapshot: (
    type,
    data,
    author,
    description = 'Auto-save',
    tag,
    isPinned = false,
    viewport,
    version
  ) => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `snap-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const checksum = computePayloadChecksum(data);
    const payloadLength = data.length;

    const listKey = getVersionListKey(type);
    const currentList = get()[listKey] || [];
    const assignedVersion =
      version && version.trim()
        ? version.trim().startsWith('v')
          ? version.trim()
          : `v${version.trim()}`
        : getNextVersionIdentifier(currentList);

    const activeViewport = viewport || get().getTabViewport(type);
    const newVersion: VersionSnapshot = {
      id,
      version: assignedVersion,
      schemaVersion: 1,
      timestamp: Date.now(),
      type,
      author,
      description,
      tag,
      isPinned,
      checksum,
      payloadLength,
      viewport: activeViewport
        ? {
            zoom: activeViewport.zoom || 1,
            scroll: { x: activeViewport.scroll?.x || 0, y: activeViewport.scroll?.y || 0 },
            viewbox: activeViewport.viewbox,
            updatedAt: Date.now(),
          }
        : undefined,
    };

    set({ syncStatus: 'saving', isAutoSaving: true });
    db.payloads
      .put({ id, data, checksum, payloadLength })
      .then(() => {
        notifyStorageQuotaRecovered();
        broadcastWorkspaceUpdate({
          kind: 'snapshot-saved',
          tab: type,
          snapshot: newVersion,
          summary: `${type.toUpperCase()} snapshot saved (${description})`,
        });
        scheduleSqliteRelationalMirror('model_snapshot');
        setTimeout(() => {
          get().setSyncStatus('saved');
        }, 600);
      })
      .catch((err) => {
        if (isQuotaExceededError(err)) {
          notifyStorageQuotaExceeded('snapshot-payload', err);
        }
        console.error('Failed to persist snapshot payload', err);
        get().setSyncStatus('saved');
      });

    set((state) => {
      const targetKey = getVersionListKey(type);
      const updated = [newVersion, ...state[targetKey]];
      const limit = state.historyPruneLimit;

      if (limit > 0 && updated.length > limit) {
        const toKeep: VersionSnapshot[] = [];
        const toDeleteIds: string[] = [];
        let count = 0;

        for (const item of updated) {
          const isProtected = item.isPinned || (state.pruneProtectedTags && Boolean(item.tag));
          if (count < limit || isProtected) {
            toKeep.push(item);
            count++;
          } else {
            toDeleteIds.push(item.id);
          }
        }

        if (toDeleteIds.length > 0) {
          db.payloads.bulkDelete(toDeleteIds).catch(console.error);
        }
        return {
          [targetKey]: toKeep,
          unsavedChanges: { ...state.unsavedChanges, [type]: false },
        };
      }

      return {
        [targetKey]: updated,
        unsavedChanges: { ...state.unsavedChanges, [type]: false },
      };
    });

    return { ...newVersion, data };
  },

  deleteSnapshot: (type, id) => {
    db.payloads.delete(id).catch(console.error);
    set((state) => {
      if (type === 'bpmn') return { bpmnVersions: state.bpmnVersions.filter((v) => v.id !== id) };
      if (type === 'dmn') return { dmnVersions: state.dmnVersions.filter((v) => v.id !== id) };
      if (type === 'form') return { formVersions: state.formVersions.filter((v) => v.id !== id) };
      return state;
    });
  },

  updateSnapshotTag: (type, id, tag) => {
    set((state) => {
      const listKey = getVersionListKey(type);
      return {
        [listKey]: state[listKey].map((v) => (v.id === id ? { ...v, tag } : v)),
      };
    });
  },

  togglePinSnapshot: (type, id) => {
    set((state) => {
      const listKey = getVersionListKey(type);
      return {
        [listKey]: state[listKey].map((v) => (v.id === id ? { ...v, isPinned: !v.isPinned } : v)),
      };
    });
  },

  pruneSnapshots: async (type?: ModelType) => {
    const state = get();
    const limit = state.historyPruneLimit;
    if (limit <= 0) return 0;

    const typesToPrune: ModelType[] = type ? [type] : ['bpmn', 'dmn', 'form'];
    let totalPruned = 0;

    for (const t of typesToPrune) {
      const listKey = getVersionListKey(t);
      const list = state[listKey];
      if (list.length <= limit) continue;

      const toKeep: VersionSnapshot[] = [];
      const toDeleteIds: string[] = [];
      let count = 0;

      for (const item of list) {
        const isProtected = item.isPinned || (state.pruneProtectedTags && Boolean(item.tag));
        if (count < limit || isProtected) {
          toKeep.push(item);
          count++;
        } else {
          toDeleteIds.push(item.id);
        }
      }

      if (toDeleteIds.length > 0) {
        await db.payloads.bulkDelete(toDeleteIds).catch(console.error);
        set({ [listKey]: toKeep });
        totalPruned += toDeleteIds.length;
      }
    }

    return totalPruned;
  },

  applyPrunedSnapshots: (keptByTab) => {
    set({
      bpmnVersions: keptByTab.bpmn,
      dmnVersions: keptByTab.dmn,
      formVersions: keptByTab.form,
    });
  },
});
