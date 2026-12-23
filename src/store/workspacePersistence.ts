import type { StateStorage } from 'zustand/middleware';
import { db } from '../lib/db';
import { broadcastWorkspaceUpdate } from '../lib/workspaceCrossTabSync';
import {
  readWorkspaceSnapshotJsonFromSqlite,
  syncWorkspaceToSqlite,
  type WorkspaceStoreSnapshotInput,
} from '../lib/sqlitePersistence';

export const STORAGE_QUOTA_EXCEEDED_EVENT = 'workspace-storage-quota-exceeded';
export const STORAGE_QUOTA_RECOVERED_EVENT = 'workspace-storage-quota-recovered';

export interface StorageQuotaErrorDetail {
  source: 'workspace-state' | 'snapshot-payload';
  message: string;
  timestamp: number;
}

export interface SqliteMirrorHook {
  isEnabled: () => boolean;
  getSnapshotState: () => WorkspaceStoreSnapshotInput;
  onMirrorComplete?: () => void;
}

let saveTimeout: ReturnType<typeof setTimeout> | null = null;
let sqliteMirrorTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingResolvers: Array<() => void> = [];
let latestPendingWrite: { name: string; value: string } | null = null;
let lastPersistedSerializedValue: string | null = null;
let unloadListenersRegistered = false;
let hasActiveQuotaError = false;
let registeredSqliteMirrorHook: SqliteMirrorHook | null = null;

/**
 * Connects the Zustand workspace store to the debounced SQLite WASM relational backup adapter.
 */
export function registerSqliteMirrorHook(hook: SqliteMirrorHook): void {
  registeredSqliteMirrorHook = hook;
}

/**
 * Schedules a debounced, non-blocking relational SQLite WASM backup whenever
 * workspace models, templates, resources, or metadata are persisted.
 */
export function scheduleSqliteRelationalMirror(
  reason = 'workspace_persisted',
  serializedStoreJson?: string
): void {
  if (typeof window === 'undefined') return;
  if (!registeredSqliteMirrorHook || !registeredSqliteMirrorHook.isEnabled()) return;

  if (sqliteMirrorTimeout) {
    clearTimeout(sqliteMirrorTimeout);
  }

  sqliteMirrorTimeout = setTimeout(() => {
    sqliteMirrorTimeout = null;
    if (!registeredSqliteMirrorHook || !registeredSqliteMirrorHook.isEnabled()) return;
    const snapshot = registeredSqliteMirrorHook.getSnapshotState();
    void syncWorkspaceToSqlite(reason, snapshot, serializedStoreJson)
      .then(() => {
        registeredSqliteMirrorHook?.onMirrorComplete?.();
      })
      .catch((err) => {
        console.warn('Background SQLite WASM relational mirror skipped:', err);
      });
  }, 2000);
}

/**
 * Detects browser and Dexie IndexedDB QuotaExceededError variants.
 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as {
    name?: string;
    message?: string;
    code?: number;
    inner?: { name?: string; message?: string; code?: number };
  };

  const names = [candidate.name, candidate.inner?.name].filter(Boolean);
  if (
    names.some(
      (n) =>
        n === 'QuotaExceededError' ||
        n === 'NS_ERROR_DOM_QUOTA_REACHED'
    )
  ) {
    return true;
  }

  if (candidate.code === 22 || candidate.code === 1014 || candidate.inner?.code === 22 || candidate.inner?.code === 1014) {
    return true;
  }

  const messages = [candidate.message, candidate.inner?.message].filter(Boolean).join(' ').toLowerCase();
  return messages.includes('quota') && (messages.includes('exceed') || messages.includes('full'));
}

export function notifyStorageQuotaExceeded(
  source: StorageQuotaErrorDetail['source'],
  err?: unknown
): void {
  hasActiveQuotaError = true;
  if (typeof window === 'undefined') return;
  const rawMessage =
    err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string'
      ? (err as any).message
      : 'Browser IndexedDB storage quota has been reached.';

  window.dispatchEvent(
    new CustomEvent<StorageQuotaErrorDetail>(STORAGE_QUOTA_EXCEEDED_EVENT, {
      detail: {
        source,
        message: rawMessage,
        timestamp: Date.now(),
      },
    })
  );
}

export function notifyStorageQuotaRecovered(): void {
  if (!hasActiveQuotaError) return;
  hasActiveQuotaError = false;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_RECOVERED_EVENT));
}

/**
 * Immediately commits any queued debounced IndexedDB write and resolves all waiting promises.
 * Called automatically on `pagehide`, `visibilitychange` (hidden), and `beforeunload` so rapid
 * edits made right before closing or backgrounding the tab are preserved.
 */
export const flushPendingWorkspaceWrite = async (): Promise<void> => {
  if (saveTimeout) {
    clearTimeout(saveTimeout);
    saveTimeout = null;
  }

  const entry = latestPendingWrite;
  const resolvers = pendingResolvers;
  latestPendingWrite = null;
  pendingResolvers = [];

  if (!entry && resolvers.length === 0) {
    return;
  }

  try {
    if (entry && entry.value !== lastPersistedSerializedValue) {
      await db.keyval.put({ key: entry.name, value: entry.value });
      lastPersistedSerializedValue = entry.value;
      notifyStorageQuotaRecovered();
      scheduleSqliteRelationalMirror('workspace_persisted', entry.value);
      broadcastWorkspaceUpdate({
        kind: 'workspace-persisted',
        summary: 'Workspace state updated in another tab',
      });
    }
  } catch (err) {
    if (isQuotaExceededError(err)) {
      notifyStorageQuotaExceeded('workspace-state', err);
    }
    console.error('Failed to flush workspace state to IndexedDB:', err);
  } finally {
    for (const done of resolvers) {
      done();
    }
  }
};

function ensureUnloadFlushListeners(): void {
  if (unloadListenersRegistered || typeof window === 'undefined') return;
  unloadListenersRegistered = true;

  const triggerFlush = () => {
    if (latestPendingWrite) {
      void flushPendingWorkspaceWrite();
    }
  };

  window.addEventListener('pagehide', triggerFlush);
  window.addEventListener('beforeunload', triggerFlush);

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        triggerFlush();
      }
    });
  }
}

/**
 * Debounced IndexedDB writer that never mutates Zustand store state re-entrantly,
 * resolves superseded promises so Zustand v5 hydration/migration never deadlocks,
 * catches QuotaExceededError for UI recovery, and flushes immediately on page unload.
 */
const debouncedSet = (name: string, value: string): Promise<void> => {
  ensureUnloadFlushListeners();

  return new Promise((resolve) => {
    latestPendingWrite = { name, value };
    pendingResolvers.push(resolve);

    if (saveTimeout) {
      clearTimeout(saveTimeout);
    }

    saveTimeout = setTimeout(() => {
      void flushPendingWorkspaceWrite();
    }, 800);
  });
};

let suppressPersistenceDepth = 0;

/**
 * Executes a synchronous store update (such as applying an incoming cross-tab lock
 * toggle or reloading a single clean layer from IndexedDB) without queueing a
 * redundant IndexedDB write back over another tab's persisted data.
 */
export function runWithoutPersisting(fn: () => void): void {
  suppressPersistenceDepth += 1;
  try {
    fn();
  } finally {
    suppressPersistenceDepth = Math.max(0, suppressPersistenceDepth - 1);
  }
}

export const workspaceIdbStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      const record = await db.keyval.get(name);
      if (record && typeof record.value === 'string') {
        lastPersistedSerializedValue = record.value;
        return record.value;
      }
      // Zero-dependency fallback: recover persisted workspace JSON from in-browser SQLite WASM backup if keyval is missing
      const sqliteFallback = await readWorkspaceSnapshotJsonFromSqlite();
      if (sqliteFallback) {
        lastPersistedSerializedValue = sqliteFallback;
      }
      return sqliteFallback;
    } catch (err) {
      console.error('Failed to read workspace state from IndexedDB:', err);
      return await readWorkspaceSnapshotJsonFromSqlite();
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (suppressPersistenceDepth > 0 || value === lastPersistedSerializedValue) {
      return;
    }
    await debouncedSet(name, value);
  },
  removeItem: async (name: string): Promise<void> => {
    if (latestPendingWrite?.name === name) {
      latestPendingWrite = null;
    }
    try {
      await db.keyval.delete(name);
    } catch (err) {
      console.error('Failed to remove workspace state from IndexedDB:', err);
    }
  },
};
