/**
 * Workspace Storage Schema Versioning & Migration Utility.
 * Ensures older IndexedDB persisted snapshots upgrade cleanly across app updates
 * without breaking action functions, corrupted viewports, or missing map keys.
 */

import { CameraBookmark, ModelType, VersionSnapshot } from './storage';
import { sanitizeScroll, sanitizeViewbox, sanitizeZoom } from './viewportUtils';

export const WORKSPACE_STORAGE_VERSION = 3;

export const TRANSIENT_WORKSPACE_KEYS = new Set([
  'isAutoSaving',
  'syncStatus',
  'unsavedChanges',
  'isOffline',
  'syncQueue',
  'isSettingsOpen',
  'settingsSection',
  'isShortcutsOpen',
  'tabViewports',
  'pendingTemplateLoads',
  'orphanedElementsCount',
  'globalSearchQuery',
  'thumbnailUrl',
  'sqliteBackupStatus',
  'sqliteLastError',
  'sqliteStats',
]);

const TRANSIENT_KEYS = TRANSIENT_WORKSPACE_KEYS;

function normalizeVersionList(list: unknown, expectedType: ModelType): VersionSnapshot[] {
  if (!Array.isArray(list)) return [];
  const normalized: VersionSnapshot[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, any>;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : `${expectedType}_${Date.now()}_${normalized.length}`;
    const timestamp =
      typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
        ? raw.timestamp
        : Date.now();

    const viewport =
      raw.viewport && typeof raw.viewport === 'object'
        ? {
            zoom: sanitizeZoom(raw.viewport.zoom, 1),
            scroll: sanitizeScroll(raw.viewport.scroll, { x: 0, y: 0 }),
            viewbox: sanitizeViewbox(raw.viewport.viewbox),
            updatedAt:
              typeof raw.viewport.updatedAt === 'number' && Number.isFinite(raw.viewport.updatedAt)
                ? raw.viewport.updatedAt
                : timestamp,
          }
        : undefined;

    normalized.push({
      ...raw,
      id,
      type: raw.type === 'bpmn' || raw.type === 'dmn' || raw.type === 'form' ? raw.type : expectedType,
      timestamp,
      author: typeof raw.author === 'string' && raw.author.trim() ? raw.author : 'Admin',
      description: typeof raw.description === 'string' ? raw.description : 'Snapshot',
      data: typeof raw.data === 'string' ? raw.data : '',
      ...(viewport ? { viewport } : {}),
    } as VersionSnapshot);
  }

  return normalized;
}

function ensurePlainRecord(val: unknown): Record<string, any> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, any>;
  }
  return {};
}

function sanitizeBookmarkEntry(raw: unknown, fallbackType: ModelType, index: number): CameraBookmark | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, any>;
  const type: ModelType =
    obj.type === 'bpmn' || obj.type === 'dmn' || obj.type === 'form' ? obj.type : fallbackType;
  const id =
    typeof obj.id === 'string' && obj.id.trim() ? obj.id : `bm-${type}-${Date.now()}-${index}`;
  const name =
    typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `View ${index + 1}`;

  return {
    id,
    name,
    type,
    zoom: sanitizeZoom(obj.zoom, 1),
    scroll: sanitizeScroll(obj.scroll, { x: 0, y: 0 }),
    ...(obj.viewbox ? { viewbox: sanitizeViewbox(obj.viewbox) } : {}),
    createdAt:
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now(),
  };
}

/**
 * Normalizes `cameraBookmarks` into a flat `CameraBookmark[]` array.
 * Handles both standard arrays and legacy v2 object-shaped maps (`{ bpmn, dmn, form }`).
 * Returns `undefined` if input was a non-array with no recoverable entries so callers
 * can fall back to default starter bookmarks.
 */
export function normalizeCameraBookmarks(raw: unknown): CameraBookmark[] | undefined {
  if (Array.isArray(raw)) {
    const cleaned: CameraBookmark[] = [];
    raw.forEach((entry, idx) => {
      const bm = sanitizeBookmarkEntry(entry, 'bpmn', idx);
      if (bm) cleaned.push(bm);
    });
    return cleaned;
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const flattened: CameraBookmark[] = [];
    (['bpmn', 'dmn', 'form'] as ModelType[]).forEach((tabType) => {
      const list = obj[tabType];
      if (Array.isArray(list)) {
        list.forEach((entry, idx) => {
          const bm = sanitizeBookmarkEntry(entry, tabType, flattened.length + idx);
          if (bm) flattened.push(bm);
        });
      }
    });
    return flattened.length > 0 ? flattened : undefined;
  }

  return undefined;
}

/**
 * Migrates persisted workspace state from legacy schema versions (v0 / v1 / v2) up to
 * WORKSPACE_STORAGE_VERSION, sanitizing snapshots and guaranteeing required structures.
 */
export function migrateWorkspaceState(persistedState: unknown, version: number): Record<string, any> {
  if (!persistedState || typeof persistedState !== 'object') {
    return {};
  }

  const next: Record<string, any> = {};
  for (const [key, value] of Object.entries(persistedState as Record<string, any>)) {
    // Strip transient runtime keys and any accidental non-serializable entries
    if (TRANSIENT_KEYS.has(key) || typeof value === 'function') continue;
    next[key] = value;
  }

  // v0 / v1 -> v2 migration: normalize version snapshots, sanitize stored viewports,
  // and guarantee structural maps & auto-save settings.
  if (version < 2) {
    next.bpmnVersions = normalizeVersionList(next.bpmnVersions, 'bpmn');
    next.dmnVersions = normalizeVersionList(next.dmnVersions, 'dmn');
    next.formVersions = normalizeVersionList(next.formVersions, 'form');

    next.modelMetadata = ensurePlainRecord(next.modelMetadata);
    next.diagramTags = ensurePlainRecord(next.diagramTags);
    next.lockedDiagrams = ensurePlainRecord(next.lockedDiagrams);
    next.lastModified = ensurePlainRecord(next.lastModified);
    next.customShortcuts = ensurePlainRecord(next.customShortcuts);
    next.taskResourceAssignments = ensurePlainRecord(next.taskResourceAssignments);

    const rawComments = ensurePlainRecord(next.comments);
    next.comments = {
      bpmn: ensurePlainRecord(rawComments.bpmn),
      dmn: ensurePlainRecord(rawComments.dmn),
      form: ensurePlainRecord(rawComments.form),
    };

    const rawLayouts = ensurePlainRecord(next.layoutSnapshots);
    next.layoutSnapshots = {
      bpmn: Array.isArray(rawLayouts.bpmn) ? rawLayouts.bpmn : [],
      dmn: Array.isArray(rawLayouts.dmn) ? rawLayouts.dmn : [],
      form: Array.isArray(rawLayouts.form) ? rawLayouts.form : [],
    };

    if (next.autoSaveMode !== 'realtime' && next.autoSaveMode !== 'periodic') {
      next.autoSaveMode = 'realtime';
    }
    if (typeof next.autoSaveInterval !== 'number' || !Number.isFinite(next.autoSaveInterval) || next.autoSaveInterval < 5) {
      next.autoSaveInterval = 30;
    }
    if (
      typeof next.autoSaveRealtimeDelay !== 'number' ||
      !Number.isFinite(next.autoSaveRealtimeDelay) ||
      next.autoSaveRealtimeDelay < 300
    ) {
      next.autoSaveRealtimeDelay = 1200;
    }
    if (typeof next.autoSaveEnabled !== 'boolean') {
      next.autoSaveEnabled = true;
    }
  }

  // v2 -> v3 migration: repair cameraBookmarks that v2 mistakenly stored as an object map
  if (version < 3) {
    const normalizedBookmarks = normalizeCameraBookmarks(next.cameraBookmarks);
    if (normalizedBookmarks !== undefined) {
      next.cameraBookmarks = normalizedBookmarks;
    } else {
      delete next.cameraBookmarks;
    }
  }

  return next;
}

/**
 * Safely merges rehydrated persisted workspace state into the live Zustand store state.
 * Guarantees that every action method from `currentState` is preserved last so no
 * persisted or migrated payload can ever drop or shadow store methods (e.g., setUnsavedChanges).
 */
export function mergeWorkspaceState<T extends Record<string, any>>(
  persistedState: unknown,
  currentState: T
): T {
  const preservedActions: Record<string, any> = {};
  for (const [key, value] of Object.entries(currentState)) {
    if (typeof value === 'function') {
      preservedActions[key] = value;
    }
  }

  if (!persistedState || typeof persistedState !== 'object') {
    return {
      ...currentState,
      ...preservedActions,
    };
  }

  const safePersisted: Record<string, any> = {};
  for (const [key, value] of Object.entries(persistedState as Record<string, any>)) {
    if (
      TRANSIENT_WORKSPACE_KEYS.has(key) ||
      typeof value === 'function' ||
      value === undefined ||
      typeof currentState[key] === 'function'
    ) {
      continue;
    }
    safePersisted[key] = value;
  }

  const normalizedBookmarks = normalizeCameraBookmarks(safePersisted.cameraBookmarks);
  const safeUnsavedChanges =
    currentState.unsavedChanges && typeof currentState.unsavedChanges === 'object'
      ? currentState.unsavedChanges
      : { bpmn: false, dmn: false, form: false };

  return {
    ...currentState,
    ...safePersisted,
    bpmnVersions: Array.isArray(safePersisted.bpmnVersions)
      ? safePersisted.bpmnVersions
      : currentState.bpmnVersions,
    dmnVersions: Array.isArray(safePersisted.dmnVersions)
      ? safePersisted.dmnVersions
      : currentState.dmnVersions,
    formVersions: Array.isArray(safePersisted.formVersions)
      ? safePersisted.formVersions
      : currentState.formVersions,
    autoPruneLog: Array.isArray(safePersisted.autoPruneLog)
      ? safePersisted.autoPruneLog
      : currentState.autoPruneLog,
    plugins: Array.isArray(safePersisted.plugins)
      ? safePersisted.plugins
      : currentState.plugins,
    logisticsResources: Array.isArray(safePersisted.logisticsResources)
      ? safePersisted.logisticsResources
      : currentState.logisticsResources,
    cameraBookmarks:
      normalizedBookmarks !== undefined ? normalizedBookmarks : currentState.cameraBookmarks,
    modelMetadata:
      safePersisted.modelMetadata && typeof safePersisted.modelMetadata === 'object' && !Array.isArray(safePersisted.modelMetadata)
        ? safePersisted.modelMetadata
        : currentState.modelMetadata,
    diagramTags:
      safePersisted.diagramTags && typeof safePersisted.diagramTags === 'object' && !Array.isArray(safePersisted.diagramTags)
        ? safePersisted.diagramTags
        : currentState.diagramTags,
    lockedDiagrams:
      safePersisted.lockedDiagrams && typeof safePersisted.lockedDiagrams === 'object' && !Array.isArray(safePersisted.lockedDiagrams)
        ? safePersisted.lockedDiagrams
        : currentState.lockedDiagrams,
    diagramLockMeta:
      safePersisted.diagramLockMeta && typeof safePersisted.diagramLockMeta === 'object' && !Array.isArray(safePersisted.diagramLockMeta)
        ? safePersisted.diagramLockMeta
        : currentState.diagramLockMeta,
    lastModified:
      safePersisted.lastModified && typeof safePersisted.lastModified === 'object' && !Array.isArray(safePersisted.lastModified)
        ? safePersisted.lastModified
        : currentState.lastModified,
    customShortcuts:
      safePersisted.customShortcuts && typeof safePersisted.customShortcuts === 'object' && !Array.isArray(safePersisted.customShortcuts)
        ? safePersisted.customShortcuts
        : currentState.customShortcuts,
    taskResourceAssignments:
      safePersisted.taskResourceAssignments && typeof safePersisted.taskResourceAssignments === 'object' && !Array.isArray(safePersisted.taskResourceAssignments)
        ? safePersisted.taskResourceAssignments
        : currentState.taskResourceAssignments,
    comments:
      safePersisted.comments && typeof safePersisted.comments === 'object' && !Array.isArray(safePersisted.comments)
        ? {
            bpmn: ensurePlainRecord(safePersisted.comments.bpmn),
            dmn: ensurePlainRecord(safePersisted.comments.dmn),
            form: ensurePlainRecord(safePersisted.comments.form),
          }
        : currentState.comments,
    layoutSnapshots:
      safePersisted.layoutSnapshots && typeof safePersisted.layoutSnapshots === 'object' && !Array.isArray(safePersisted.layoutSnapshots)
        ? {
            bpmn: Array.isArray(safePersisted.layoutSnapshots.bpmn) ? safePersisted.layoutSnapshots.bpmn : [],
            dmn: Array.isArray(safePersisted.layoutSnapshots.dmn) ? safePersisted.layoutSnapshots.dmn : [],
          }
        : currentState.layoutSnapshots,
    unsavedChanges: safeUnsavedChanges,
    tabViewports: currentState.tabViewports,
    pendingTemplateLoads: currentState.pendingTemplateLoads,
    isAutoSaving: currentState.isAutoSaving,
    syncStatus: currentState.syncStatus,
    sqliteAutoBackupEnabled:
      typeof safePersisted.sqliteAutoBackupEnabled === 'boolean'
        ? safePersisted.sqliteAutoBackupEnabled
        : currentState.sqliteAutoBackupEnabled,
    sqliteBackupStatus: currentState.sqliteBackupStatus,
    sqliteLastError: currentState.sqliteLastError,
    sqliteStats: currentState.sqliteStats,
    ...preservedActions,
  };
}

