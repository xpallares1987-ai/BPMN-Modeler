import type { StateCreator } from 'zustand';
import type {
  VersionSnapshot,
  Comment,
  Template,
  ModelType,
  CameraBookmark,
  LogisticsResource,
  TaskResourceAssignment,
} from '../../lib/storage';
import type {
  RecordSimulationRunInput,
  SqliteBackupStats,
  SqliteImportSummary,
  SqliteSyncSummary,
  SqliteTableCounts,
} from '../../lib/sqlitePersistence';

export interface ExtensionPlugin {
  id: string;
  name: string;
  description: string;
  category: 'Linter' | 'Properties' | 'Palette' | 'Automation';
  type: 'bpmn-lint' | 'properties-panel' | 'custom-palette' | 'script';
  version: string;
  author: string;
  enabled: boolean;
  code: string;
  tags: string[];
  createdAt: number;
  isBuiltIn?: boolean;
}

export interface BpmnPreset {
  id: string;
  name: string;
  category?: string;
  elementType: string;
  color?: string;
}

export interface ElementLayout {
  id: string;
  type: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  waypoints?: { x: number; y: number }[];
}

export interface LayoutSnapshot {
  id: string;
  name: string;
  timestamp: number;
  elements: ElementLayout[];
}

export interface ModelMetadata {
  title?: string;
  description?: string;
  author?: string;
  lastUpdated?: number;
}

export interface DiagramLockMetadata {
  lockedBy: string;
  lockedAt: number;
  tabId?: string;
}

export interface TabViewportState {
  zoom: number;
  scroll: { x: number; y: number };
  viewbox?: { x: number; y: number; width: number; height: number; scale?: number };
  updatedAt?: number;
}

export type SyncStatus = 'saved' | 'saving';
export type AutoSaveMode = 'realtime' | 'periodic';
export type SettingsSection = 'autosave' | 'general' | 'storage';
export type SqliteBackupStatus = 'idle' | 'initializing' | 'syncing' | 'ready' | 'error';

export interface PendingTemplateLoad {
  data: string;
  name?: string;
  queuedAt: number;
}

export interface ViewportBookmarksActions {
  setTabViewport: (tab: 'bpmn' | 'dmn' | 'form', viewport: Partial<TabViewportState>) => void;
  getTabViewport: (tab: 'bpmn' | 'dmn' | 'form') => TabViewportState;
  resetTabViewport: (tab: 'bpmn' | 'dmn' | 'form') => void;
  saveLayoutSnapshot: (type: ModelType, name: string, elements: ElementLayout[]) => void;
  deleteLayoutSnapshot: (type: ModelType, id: string) => void;
  addCameraBookmark: (type: ModelType, name: string, viewport?: TabViewportState) => CameraBookmark;
  deleteCameraBookmark: (id: string) => void;
}

export interface ViewportBookmarksSlice extends ViewportBookmarksActions {
  tabViewports: Record<'bpmn' | 'dmn' | 'form', TabViewportState>;
  layoutSnapshots: Record<string, LayoutSnapshot[]>;
  cameraBookmarks: CameraBookmark[];
}

export interface AutoPruneLogEntry {
  id: string;
  timestamp: number;
  removedSnapshots: number;
  removedOrphanPayloads: number;
  freedBytes: number;
  percentBefore: number;
  thresholdPercent: number;
  keepLatestPerTab: number;
}

export interface VersionHistoryActions {
  saveSnapshot: (
    type: ModelType,
    data: string,
    author: string,
    description?: string,
    tag?: string,
    isPinned?: boolean,
    viewport?: TabViewportState,
    version?: string
  ) => VersionSnapshot;
  deleteSnapshot: (type: ModelType, id: string) => void;
  updateSnapshotTag: (type: ModelType, id: string, tag?: string) => void;
  togglePinSnapshot: (type: ModelType, id: string) => void;
  setHistoryPruneLimit: (limit: number) => void;
  setPruneProtectedTags: (val: boolean) => void;
  setAutoPruneOnHighStorage: (enabled: boolean) => void;
  setAutoPruneThresholdPercent: (percent: number) => void;
  setAutoPruneKeepLatestPerTab: (count: number) => void;
  recordAutoPruneRun: (entry: Omit<AutoPruneLogEntry, 'id'>) => void;
  clearAutoPruneLog: () => void;
  pruneSnapshots: (type?: ModelType) => Promise<number>;
  applyPrunedSnapshots: (keptByTab: Record<ModelType, VersionSnapshot[]>) => void;
}

export interface VersionHistorySlice extends VersionHistoryActions {
  bpmnVersions: VersionSnapshot[];
  dmnVersions: VersionSnapshot[];
  formVersions: VersionSnapshot[];
  historyPruneLimit: number;
  pruneProtectedTags: boolean;
  autoPruneOnHighStorage: boolean;
  autoPruneThresholdPercent: number;
  autoPruneKeepLatestPerTab: number;
  autoPruneLog: AutoPruneLogEntry[];
}

export interface PluginsActions {
  addPlugin: (plugin: Omit<ExtensionPlugin, 'id' | 'createdAt'>) => ExtensionPlugin;
  togglePlugin: (id: string) => void;
  removePlugin: (id: string) => void;
  updatePluginCode: (id: string, code: string) => void;
  resetPlugins: () => void;
}

export interface PluginsSlice extends PluginsActions {
  plugins: ExtensionPlugin[];
}

export interface LogisticsResourcesActions {
  addLogisticsResource: (resource: Omit<LogisticsResource, 'id'>) => LogisticsResource;
  updateLogisticsResource: (id: string, updates: Partial<LogisticsResource>) => void;
  deleteLogisticsResource: (id: string) => void;
  assignResourceToTask: (
    tab: string,
    taskId: string,
    taskName: string,
    resourceId: string,
    taskType?: string
  ) => void;
  unassignResourceFromTask: (tab: string, taskId: string, resourceId: string) => void;
  clearTaskAssignments: (tab: string, taskId: string) => void;
  restoreWorkspaceResources: (
    resources: LogisticsResource[],
    assignments: Record<string, TaskResourceAssignment>
  ) => void;
}

export interface LogisticsResourcesSlice extends LogisticsResourcesActions {
  logisticsResources: LogisticsResource[];
  taskResourceAssignments: Record<string, TaskResourceAssignment>;
}

export interface CoreWorkspaceActions {
  setSyncStatus: (status: SyncStatus) => void;
  setUnsavedChanges: (tab: ModelType, dirty: boolean) => void;
  setWarnOnUnsavedUnload: (enabled: boolean) => void;
  queueTemplateLoad: (tab: ModelType, data: string, name?: string) => void;
  consumePendingTemplateLoad: (tab: ModelType) => PendingTemplateLoad | null;
  setAutoSaveEnabled: (enabled: boolean) => void;
  setAutoSaveMode: (mode: AutoSaveMode) => void;
  setAutoSaveInterval: (interval: number) => void;
  setAutoSaveRealtimeDelay: (delay: number) => void;
  setIsSettingsOpen: (open: boolean) => void;
  setSettingsSection: (section: SettingsSection) => void;
  openSettingsAt: (section?: SettingsSection) => void;
  setIsShortcutsOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  setOrphanedElementsCount: (tab: string, count: number) => void;
  triggerCleanupOrphans: (tab: string) => void;
  applyBatchTag: (tab: string, tag: string) => void;
  setThumbnailUrl: (url: string | null) => void;
  addDiagramTag: (type: string, tag: string) => void;
  removeDiagramTag: (type: string, tag: string) => void;
  updateShortcut: (actionId: string, keys: string) => void;
  setCustomShortcuts: (shortcuts: Record<string, string>) => void;
  setGlobalSearchQuery: (query: string) => void;
  setHasSeenTour: (val: boolean) => void;
  setLowPowerMode: (val: boolean) => void;
  setSnapToGrid: (enabled: boolean) => void;
  toggleSnapToGrid: () => void;
  toggleDiagramLock: (tab: string, owner?: string) => void;
  setDiagramLock: (tab: string, locked: boolean, meta?: DiagramLockMetadata) => void;
  setLastModified: (tab: string, timestamp: string) => void;
  setModelMetadata: (tab: string, metadata: Partial<ModelMetadata>) => void;
  setIsOffline: (val: boolean) => void;
  incrementSyncQueue: () => void;
  clearSyncQueue: () => void;
  setIsAutoSaving: (val: boolean) => void;
  processSyncQueue: () => Promise<void>;
  addComment: (type: ModelType, elementId: string, author: string, text: string) => Comment;
  addBpmnPreset: (preset: Omit<BpmnPreset, 'id'>) => void;
  removeBpmnPreset: (id: string) => void;
  saveTemplate: (
    type: ModelType,
    name: string,
    description: string,
    data: string,
    author: string,
    isPublished?: boolean,
    version?: string,
    svg?: string
  ) => Template;
  deleteTemplate: (id: string) => void;
}

export interface CoreWorkspaceSlice extends CoreWorkspaceActions {
  syncStatus: SyncStatus;
  unsavedChanges: Record<ModelType, boolean>;
  warnOnUnsavedUnload: boolean;
  pendingTemplateLoads: Partial<Record<ModelType, PendingTemplateLoad>>;
  autoSaveEnabled: boolean;
  autoSaveMode: AutoSaveMode;
  autoSaveInterval: number;
  autoSaveRealtimeDelay: number;
  isSettingsOpen: boolean;
  settingsSection: SettingsSection;
  isShortcutsOpen: boolean;
  orphanedElementsCount: Record<string, number>;
  thumbnailUrl: string | null;
  diagramTags: Record<string, string[]>;
  globalSearchQuery: string;
  customShortcuts: Record<string, string>;
  hasSeenTour: boolean;
  lowPowerMode: boolean;
  snapToGrid: boolean;
  isAutoSaving: boolean;
  lockedDiagrams: Record<string, boolean>;
  diagramLockMeta: Record<string, DiagramLockMetadata>;
  lastModified: Record<string, string>;
  modelMetadata: Record<string, ModelMetadata>;
  isOffline: boolean;
  syncQueue: number;
  comments: Record<string, Record<string, Comment[]>>;
  templates: Template[];
  bpmnPresets: BpmnPreset[];
}

export interface SqliteBackupActions {
  setSqliteAutoBackupEnabled: (enabled: boolean) => void;
  refreshSqliteBackupStats: (autoSyncIfEmpty?: boolean) => Promise<SqliteBackupStats | null>;
  syncWorkspaceBackupToSqlite: (reason?: string) => Promise<SqliteSyncSummary | null>;
  recordSimulationRun: (
    input: RecordSimulationRunInput
  ) => Promise<{ id: string; sizeBytes: number } | null>;
  exportSqliteBackupFile: (
    projectSlug?: string
  ) => Promise<{ fileName: string; sizeBytes: number; tables: SqliteTableCounts }>;
  importSqliteBackupFile: (file: File) => Promise<SqliteImportSummary>;
  resetSqliteBackupMirror: () => Promise<SqliteBackupStats | null>;
}

export interface SqliteBackupSlice extends SqliteBackupActions {
  sqliteAutoBackupEnabled: boolean;
  sqliteBackupStatus: SqliteBackupStatus;
  sqliteLastError: string | null;
  sqliteStats: SqliteBackupStats | null;
}

export interface WorkspaceActions
  extends CoreWorkspaceActions,
    ViewportBookmarksActions,
    VersionHistoryActions,
    PluginsActions,
    LogisticsResourcesActions,
    SqliteBackupActions {}

export interface WorkspaceState
  extends CoreWorkspaceSlice,
    ViewportBookmarksSlice,
    VersionHistorySlice,
    PluginsSlice,
    LogisticsResourcesSlice,
    SqliteBackupSlice {}

export type WorkspaceSliceCreator<T> = StateCreator<WorkspaceState, [], [], T>;
