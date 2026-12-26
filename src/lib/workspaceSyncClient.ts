/**
 * @fileoverview Client utilities for inspecting workspace sync endpoint health
 * (`/api/sync/status`) and triggering manual workspace synchronization (`POST /api/sync`).
 */

import { db } from './db';
import { useWorkspaceStore } from '../store/workspaceStore';
import { createSecureToken } from './idUtils';

const CLIENT_ID_STORAGE_KEY = 'atlas-sync-client-id';
const LAST_SYNC_AT_STORAGE_KEY = 'atlas-last-sync-at';

export interface SyncEndpointStatus {
  online: boolean;
  serverTime?: string;
  persistence?: string;
  recordsCount?: number;
  pendingQueueCount: number;
  lastSyncedAt: string | null;
  error?: string;
}

export interface ManualSyncResult {
  ok: boolean;
  syncedCount: number;
  conflictsCount: number;
  serverTime?: string;
  persistence?: string;
  error?: string;
}

function getOrCreateSyncClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9._:@/-]{3,80}$/.test(existing)) {
      return existing;
    }
    const generated = `atlas-web-${createSecureToken(8)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'atlas-web-client';
  }
}

export function getLastSyncedTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_AT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveLastSyncedTimestamp(isoTimestamp: string): void {
  try {
    localStorage.setItem(LAST_SYNC_AT_STORAGE_KEY, isoTimestamp);
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}

/**
 * Checks `/api/sync/status` along with local Dexie offline sync queue count.
 */
export async function fetchSyncEndpointStatus(): Promise<SyncEndpointStatus> {
  let pendingQueueCount = 0;
  try {
    pendingQueueCount = await db.syncQueue.count();
  } catch {
    pendingQueueCount = 0;
  }

  const lastSyncedAt = getLastSyncedTimestamp();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      online: false,
      pendingQueueCount,
      lastSyncedAt,
      error: 'Browser is currently offline. Changes remain safely stored in IndexedDB.',
    };
  }

  try {
    const response = await fetch('/api/sync/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return {
        online: false,
        pendingQueueCount,
        lastSyncedAt,
        error: `Sync endpoint returned HTTP ${response.status}.`,
      };
    }

    const data = await response.json();
    return {
      online: true,
      serverTime: data.serverTime,
      persistence: data.persistence,
      recordsCount: typeof data.recordsCount === 'number' ? data.recordsCount : 0,
      pendingQueueCount,
      lastSyncedAt,
    };
  } catch (err: any) {
    return {
      online: false,
      pendingQueueCount,
      lastSyncedAt,
      error: err?.message || 'Unable to reach the workspace sync endpoint.',
    };
  }
}

/**
 * Pushes pending offline queue records and the active workspace summary state
 * to `POST /api/sync`, updating last sync metadata on success.
 */
export async function triggerManualWorkspaceSync(): Promise<ManualSyncResult> {
  const clientId = getOrCreateSyncClientId();
  const state = useWorkspaceStore.getState();

  state.setSyncStatus('saving');

  try {
    const queuedRecords = await db.syncQueue.toArray().catch(() => []);
    const nowIso = new Date().toISOString();

    const items: Array<{
      id: string;
      data: string;
      vectorClock: Record<string, number>;
      updatedAt: string;
      author: string;
    }> = [];

    // Include queued offline mutations (capped to fit sync batch constraints cleanly)
    for (const q of queuedRecords.slice(0, 50)) {
      const serialized =
        typeof q.payload === 'string' ? q.payload : JSON.stringify(q.payload ?? {});
      items.push({
        id: `queue-${q.event || 'event'}-${q.id ?? q.timestamp}`,
        data: serialized.slice(0, 500_000),
        vectorClock: { [clientId]: Math.max(1, Number(q.id) || 1) },
        updatedAt: new Date(q.timestamp || Date.now()).toISOString(),
        author: state.modelMetadata?.bpmn?.author || 'Workspace User',
      });
    }

    // Always include a lightweight workspace state checkpoint item so manual sync validates round-trip
    const workspaceCheckpoint = {
      modelMetadata: state.modelMetadata,
      snapshotCounts: {
        bpmn: state.bpmnVersions?.length || 0,
        dmn: state.dmnVersions?.length || 0,
        form: state.formVersions?.length || 0,
      },
      lastModified: state.lastModified,
      resourceCount: state.logisticsResources?.length || 0,
    };

    items.push({
      id: 'workspace-manifest-checkpoint',
      data: JSON.stringify(workspaceCheckpoint),
      vectorClock: { [clientId]: Math.floor(Date.now() / 1000) },
      updatedAt: nowIso,
      author: state.modelMetadata?.bpmn?.author || 'Workspace User',
    });

    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, items }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      state.setSyncStatus('saved');
      return {
        ok: false,
        syncedCount: 0,
        conflictsCount: 0,
        error: data?.error || `Sync failed with HTTP ${response.status}.`,
      };
    }

    // Clear flushed queue items on successful sync
    const syncedQueueIds = queuedRecords
      .slice(0, 50)
      .map((q) => q.id)
      .filter((id): id is number => typeof id === 'number');
    if (syncedQueueIds.length > 0) {
      await db.syncQueue.bulkDelete(syncedQueueIds).catch(() => {});
    }

    const syncedTime = typeof data.serverTime === 'string' ? data.serverTime : nowIso;
    saveLastSyncedTimestamp(syncedTime);
    state.setSyncStatus('saved');

    return {
      ok: true,
      syncedCount: typeof data.syncedCount === 'number' ? data.syncedCount : items.length,
      conflictsCount: typeof data.conflictsCount === 'number' ? data.conflictsCount : 0,
      serverTime: syncedTime,
      persistence: data.persistence,
    };
  } catch (err: any) {
    state.setSyncStatus('saved');
    return {
      ok: false,
      syncedCount: 0,
      conflictsCount: 0,
      error: err?.message || 'Network error while contacting /api/sync.',
    };
  }
}
