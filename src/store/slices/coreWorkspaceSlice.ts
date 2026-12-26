import type { Comment, Template } from '../../lib/storage';
import { db } from '../../lib/db';
import {
  broadcastWorkspaceUpdate,
  formatLockTabLabel,
  getCurrentTabShortId,
} from '../../lib/workspaceCrossTabSync';
import type { CoreWorkspaceSlice, SettingsSection, WorkspaceSliceCreator } from './types';
import { createSecureId } from '../../lib/idUtils';

export const createCoreWorkspaceSlice: WorkspaceSliceCreator<CoreWorkspaceSlice> = (set, get) => ({
  unsavedChanges: { bpmn: false, dmn: false, form: false },
  setUnsavedChanges: (tab, dirty) =>
    set((state) => {
      const current = state.unsavedChanges || { bpmn: false, dmn: false, form: false };
      if (current[tab] === dirty) return state;
      return {
        unsavedChanges: {
          ...current,
          [tab]: dirty,
        },
      };
    }),

  warnOnUnsavedUnload: true,
  setWarnOnUnsavedUnload: (enabled) => set({ warnOnUnsavedUnload: enabled }),

  pendingTemplateLoads: {},
  queueTemplateLoad: (tab, data, name) =>
    set((state) => ({
      pendingTemplateLoads: {
        ...(state.pendingTemplateLoads || {}),
        [tab]: { data, name, queuedAt: Date.now() },
      },
    })),
  consumePendingTemplateLoad: (tab) => {
    const current = get().pendingTemplateLoads?.[tab] || null;
    if (current) {
      set((state) => {
        const next = { ...(state.pendingTemplateLoads || {}) };
        delete next[tab];
        return { pendingTemplateLoads: next };
      });
    }
    return current;
  },

  thumbnailUrl: null,
  setThumbnailUrl: (url) => set({ thumbnailUrl: url }),
  applyBatchTag: (tab, tag) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('apply-batch-tags', { detail: { tab, tag } }));
    }
  },
  orphanedElementsCount: { bpmn: 0, dmn: 0, form: 0 },
  setOrphanedElementsCount: (tab, count) =>
    set((state) => ({
      orphanedElementsCount: { ...state.orphanedElementsCount, [tab]: count },
    })),
  triggerCleanupOrphans: (tab) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cleanup-orphaned-elements', { detail: { tab } }));
    }
  },

  diagramTags: { bpmn: [], dmn: [], form: [] },
  addDiagramTag: (type, tag) =>
    set((state) => {
      const current = state.diagramTags[type] || [];
      if (!current.includes(tag)) {
        return { diagramTags: { ...state.diagramTags, [type]: [...current, tag] } };
      }
      return state;
    }),
  removeDiagramTag: (type, tag) =>
    set((state) => {
      const current = state.diagramTags[type] || [];
      return { diagramTags: { ...state.diagramTags, [type]: current.filter((t) => t !== tag) } };
    }),

  globalSearchQuery: '',
  setGlobalSearchQuery: (query) => set({ globalSearchQuery: query }),
  customShortcuts: {},
  updateShortcut: (actionId, keys) =>
    set((state) => ({ customShortcuts: { ...state.customShortcuts, [actionId]: keys } })),
  setCustomShortcuts: (shortcuts) => set({ customShortcuts: { ...shortcuts } }),

  hasSeenTour: false,
  setHasSeenTour: (val) => set({ hasSeenTour: val }),
  lowPowerMode: false,
  setLowPowerMode: (val) => set({ lowPowerMode: val }),
  snapToGrid: true,
  setSnapToGrid: (enabled: boolean) => set({ snapToGrid: enabled }),
  toggleSnapToGrid: () => set((state) => ({ snapToGrid: !state.snapToGrid })),

  syncStatus: 'saved',
  setSyncStatus: (status) => set({ syncStatus: status, isAutoSaving: status === 'saving' }),
  autoSaveEnabled: true,
  setAutoSaveEnabled: (enabled) => set({ autoSaveEnabled: enabled }),
  autoSaveMode: 'periodic',
  setAutoSaveMode: (mode) => set({ autoSaveMode: mode }),
  autoSaveInterval: 30,
  setAutoSaveInterval: (interval) => set({ autoSaveInterval: interval }),
  autoSaveRealtimeDelay: 1200,
  setAutoSaveRealtimeDelay: (delay) => set({ autoSaveRealtimeDelay: delay }),

  isSettingsOpen: false,
  settingsSection: 'autosave',
  setIsSettingsOpen: (open) =>
    set((state) => ({
      isSettingsOpen: open,
      settingsSection: open ? state.settingsSection : 'autosave',
    })),
  setSettingsSection: (section: SettingsSection) => set({ settingsSection: section }),
  openSettingsAt: (section: SettingsSection = 'autosave') =>
    set({ settingsSection: section, isSettingsOpen: true }),

  isShortcutsOpen: false,
  setIsShortcutsOpen: (open) =>
    set((state) => ({
      isShortcutsOpen: typeof open === 'function' ? open(state.isShortcutsOpen) : open,
    })),
  isAutoSaving: false,
  setIsAutoSaving: (val) => set({ isAutoSaving: val, syncStatus: val ? 'saving' : 'saved' }),

  lockedDiagrams: {},
  diagramLockMeta: {},
  toggleDiagramLock: (tab, owner) => {
    const state = get();
    const nextLocked = !state.lockedDiagrams?.[tab];
    const resolvedOwner =
      owner?.trim() || state.modelMetadata?.[tab]?.author?.trim() || 'Admin';
    const lockedAt = Date.now();
    const tabId = getCurrentTabShortId();

    set((prev) => {
      const nextMeta = { ...(prev.diagramLockMeta || {}) };
      if (nextLocked) {
        nextMeta[tab] = { lockedBy: resolvedOwner, lockedAt, tabId };
      } else {
        delete nextMeta[tab];
      }
      return {
        lockedDiagrams: { ...prev.lockedDiagrams, [tab]: nextLocked },
        diagramLockMeta: nextMeta,
      };
    });

    broadcastWorkspaceUpdate({
      kind: 'lock-toggled',
      lockTab: tab,
      locked: nextLocked,
      lockOwner: resolvedOwner,
      lockedAt,
      summary: `${formatLockTabLabel(tab)} diagram ${nextLocked ? 'locked' : 'unlocked'} by ${resolvedOwner}`,
    });
  },
  setDiagramLock: (tab, locked, meta) =>
    set((state) => {
      const prevLocked = Boolean(state.lockedDiagrams?.[tab]);
      const prevMeta = state.diagramLockMeta?.[tab];
      const nextMetaMap = { ...(state.diagramLockMeta || {}) };

      if (locked) {
        nextMetaMap[tab] = meta || prevMeta || {
          lockedBy: state.modelMetadata?.[tab]?.author?.trim() || 'Another tab',
          lockedAt: Date.now(),
        };
      } else {
        delete nextMetaMap[tab];
      }

      if (prevLocked === locked && (!locked || (prevMeta?.lockedBy === nextMetaMap[tab]?.lockedBy && prevMeta?.lockedAt === nextMetaMap[tab]?.lockedAt))) {
        return state;
      }

      return {
        lockedDiagrams: { ...state.lockedDiagrams, [tab]: locked },
        diagramLockMeta: nextMetaMap,
      };
    }),
  lastModified: {},
  setLastModified: (tab, timestamp) =>
    set((state) => ({ lastModified: { ...state.lastModified, [tab]: timestamp } })),

  modelMetadata: {
    bpmn: {
      title: 'Ocean Freight FCL Export Workflow',
      description:
        'End-to-end multimodal export process covering booking, VGM SOLAS, customs clearance, and BL release.',
      author: 'Admin',
    },
    dmn: {
      title: 'Routing & Container Selection Matrix',
      description:
        'Operational decision table evaluating payload weight, hazmat classification, and trade lane SLA.',
      author: 'Admin',
    },
    form: {
      title: 'Export Booking Request Specification',
      description:
        'Standardized freight forwarding booking intake form with weight and dangerous goods validation.',
      author: 'Admin',
    },
  },
  setModelMetadata: (tab, metadata) =>
    set((state) => ({
      modelMetadata: {
        ...state.modelMetadata,
        [tab]: {
          ...(state.modelMetadata?.[tab] || {}),
          ...metadata,
          lastUpdated: Date.now(),
        },
      },
    })),

  isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  setIsOffline: (val) => set({ isOffline: val }),
  syncQueue: 0,
  incrementSyncQueue: () => set((state) => ({ syncQueue: state.syncQueue + 1 })),
  clearSyncQueue: () => set({ syncQueue: 0 }),
  processSyncQueue: async () => {
    if (get().isAutoSaving) return;
    set({ isAutoSaving: true, syncStatus: 'saving' });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    set({ syncQueue: 0, isAutoSaving: false, syncStatus: 'saved' });
  },

  comments: { bpmn: {}, dmn: {}, form: {} },
  addComment: (type, elementId, author, text) => {
    const newComment: Comment = {
      id: createSecureId('cmt', 7),
      author,
      text,
      timestamp: Date.now(),
    };

    set((state) => {
      const typeComments = state.comments[type] || {};
      const elementComments = typeComments[elementId] || [];
      return {
        comments: {
          ...state.comments,
          [type]: {
            ...typeComments,
            [elementId]: [...elementComments, newComment],
          },
        },
      };
    });

    return newComment;
  },

  templates: [],
  bpmnPresets: [
    {
      id: 'seed-preset-1',
      name: 'Container Terminal Gate',
      category: 'Port Operations',
      elementType: 'bpmn:Task',
      color: '#eef2ff',
    },
    {
      id: 'seed-preset-2',
      name: 'Carrier Milestone',
      category: 'Freight',
      elementType: 'bpmn:IntermediateCatchEvent',
      color: '#f0fdf4',
    },
  ],
  addBpmnPreset: (preset) =>
    set((state) => ({ bpmnPresets: [...state.bpmnPresets, { ...preset, id: crypto.randomUUID() }] })),
  removeBpmnPreset: (id) =>
    set((state) => ({ bpmnPresets: state.bpmnPresets.filter((p) => p.id !== id) })),

  saveTemplate: (type, name, description, data, author, isPublished = false, version = '1.0.0', svg) => {
    const id = crypto.randomUUID();
    db.payloads.put({ id, data, svg }).catch(console.error);
    const newTemplate: Template = {
      id,
      schemaVersion: 1,
      name,
      description,
      type,
      author,
      timestamp: Date.now(),
      isPublished,
      version,
      rating: isPublished ? Math.random() * 2 + 3 : undefined,
      downloads: isPublished ? Math.floor(Math.random() * 500) : undefined,
    };

    set((state) => ({ templates: [newTemplate, ...state.templates] }));
    return { ...newTemplate, data, svg };
  },

  deleteTemplate: (id) => {
    db.payloads.delete(id).catch(console.error);
    set((state) => ({ templates: state.templates.filter((t) => t.id !== id) }));
  },
});
