import type { ModelType, VersionSnapshot } from './storage';

export interface CrossTabSyncMessage {
  senderId: string;
  kind: 'snapshot-saved' | 'workspace-persisted' | 'lock-toggled';
  tab?: ModelType;
  lockTab?: string;
  locked?: boolean;
  lockOwner?: string;
  lockedAt?: number;
  snapshot?: VersionSnapshot;
  summary?: string;
  timestamp: number;
}

export interface CrossTabLayerUpdate {
  timestamp: number;
  summary?: string;
  snapshot?: VersionSnapshot;
}

export interface CrossTabNoticeState {
  latestTimestamp: number;
  latestSummary?: string;
  updatedLayers: Partial<Record<ModelType, CrossTabLayerUpdate>>;
  hasGeneralWorkspaceUpdate: boolean;
}

export interface CrossTabLayerConflictDiff {
  layer: ModelType;
  label: string;
  timestamp: number;
  summary?: string;
  snapshot?: VersionSnapshot;
  hasLocalConflict: boolean;
}

export interface CrossTabConflictSummary {
  layerDiffs: CrossTabLayerConflictDiff[];
  conflictingLayers: CrossTabLayerConflictDiff[];
  cleanLayers: CrossTabLayerConflictDiff[];
  localUnsavedLayers: ModelType[];
  hasAnyLocalUnsaved: boolean;
  canRehydrateInPlace: boolean;
}

const LAYER_LABELS: Record<ModelType, string> = {
  bpmn: 'BPMN',
  dmn: 'DMN',
  form: 'Form',
};

const MODEL_LAYER_ORDER: ModelType[] = ['bpmn', 'dmn', 'form'];

const CHANNEL_NAME = 'seaflow-workspace-sync-v1';

const TAB_INSTANCE_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export function getCurrentTabShortId(): string {
  return TAB_INSTANCE_ID.replace(/^tab-/, '').slice(0, 6);
}

let sharedChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

/**
 * Accumulates incoming cross-tab messages so multiple layer updates from another tab
 * (e.g. BPMN followed by DMN) remain visible together for conflict diffing.
 */
export function mergeCrossTabNotice(
  prev: CrossTabNoticeState | null,
  message: CrossTabSyncMessage
): CrossTabNoticeState | null {
  if (message.kind === 'lock-toggled') {
    return prev;
  }

  const nextLayers: Partial<Record<ModelType, CrossTabLayerUpdate>> = {
    ...(prev?.updatedLayers || {}),
  };

  if (message.tab === 'bpmn' || message.tab === 'dmn' || message.tab === 'form') {
    nextLayers[message.tab] = {
      timestamp: message.timestamp,
      summary: message.summary,
      snapshot: message.snapshot || prev?.updatedLayers?.[message.tab]?.snapshot,
    };
  }

  return {
    latestTimestamp: Math.max(prev?.latestTimestamp || 0, message.timestamp),
    latestSummary: message.summary || prev?.latestSummary,
    updatedLayers: nextLayers,
    hasGeneralWorkspaceUpdate:
      Boolean(prev?.hasGeneralWorkspaceUpdate) ||
      (message.kind === 'workspace-persisted' && !message.tab),
  };
}

/**
 * Removes a single selectively reloaded layer from the cross-tab notice banner.
 * Returns null if no pending layer updates or general workspace updates remain.
 */
export function removeLayerFromCrossTabNotice(
  prev: CrossTabNoticeState | null,
  layer: ModelType
): CrossTabNoticeState | null {
  if (!prev) return null;
  const nextLayers: Partial<Record<ModelType, CrossTabLayerUpdate>> = {
    ...prev.updatedLayers,
  };
  delete nextLayers[layer];

  const hasRemainingLayers = Object.keys(nextLayers).length > 0;
  if (!hasRemainingLayers && !prev.hasGeneralWorkspaceUpdate) {
    return null;
  }

  return {
    ...prev,
    updatedLayers: nextLayers,
  };
}

/**
 * Compares remote layer updates from another browser tab against this tab's local
 * `unsavedChanges` flags to highlight per-layer conflicts and determine whether
 * in-place metadata rehydration is safe.
 */
export function evaluateCrossTabConflicts(
  notice: CrossTabNoticeState,
  unsavedChanges: Record<ModelType, boolean> | undefined
): CrossTabConflictSummary {
  const layerDiffs: CrossTabLayerConflictDiff[] = [];

  for (const layer of MODEL_LAYER_ORDER) {
    const entry = notice.updatedLayers[layer];
    if (!entry) continue;
    layerDiffs.push({
      layer,
      label: LAYER_LABELS[layer],
      timestamp: entry.timestamp,
      summary: entry.summary,
      snapshot: entry.snapshot,
      hasLocalConflict: Boolean(unsavedChanges?.[layer]),
    });
  }

  const conflictingLayers = layerDiffs.filter((d) => d.hasLocalConflict);
  const cleanLayers = layerDiffs.filter((d) => !d.hasLocalConflict);
  const localUnsavedLayers = MODEL_LAYER_ORDER.filter((layer) => Boolean(unsavedChanges?.[layer]));
  const hasAnyLocalUnsaved = localUnsavedLayers.length > 0;

  return {
    layerDiffs,
    conflictingLayers,
    cleanLayers,
    localUnsavedLayers,
    hasAnyLocalUnsaved,
    canRehydrateInPlace: !hasAnyLocalUnsaved,
  };
}

export function formatLayerLabel(layer: ModelType): string {
  return LAYER_LABELS[layer];
}

export function formatLockTabLabel(tab: string): string {
  if (tab === 'bpmn' || tab === 'dmn' || tab === 'form') {
    return LAYER_LABELS[tab];
  }
  return tab.toUpperCase();
}

/**
 * Broadcasts a lightweight local workspace update notice to other open tabs
 * sharing the same origin so they can warn before overwriting newer snapshots
 * or apply live read-only lock changes immediately.
 */
export function broadcastWorkspaceUpdate(
  payload: Omit<CrossTabSyncMessage, 'senderId' | 'timestamp'> & { timestamp?: number }
): void {
  const channel = getBroadcastChannel();
  if (!channel) return;

  const message: CrossTabSyncMessage = {
    senderId: TAB_INSTANCE_ID,
    kind: payload.kind,
    tab: payload.tab,
    lockTab: payload.lockTab,
    locked: payload.locked,
    lockOwner: payload.lockOwner,
    lockedAt: payload.lockedAt,
    snapshot: payload.snapshot,
    summary: payload.summary,
    timestamp: payload.timestamp ?? Date.now(),
  };

  try {
    channel.postMessage(message);
  } catch {
    // Ignore closed channel or serialization errors in restricted contexts
  }
}

/**
 * Subscribes to workspace updates broadcast by OTHER browser tabs.
 * Messages originating from the current tab are filtered out automatically.
 */
export function subscribeToCrossTabUpdates(
  listener: (message: CrossTabSyncMessage) => void
): () => void {
  const channel = getBroadcastChannel();
  if (!channel) {
    return () => {};
  }

  const handleMessage = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<CrossTabSyncMessage> | null;
    if (!data || typeof data !== 'object') return;
    if (!data.senderId || data.senderId === TAB_INSTANCE_ID) return;
    if (
      data.kind !== 'snapshot-saved' &&
      data.kind !== 'workspace-persisted' &&
      data.kind !== 'lock-toggled'
    ) {
      return;
    }

    if (
      data.kind === 'lock-toggled' &&
      (typeof data.lockTab !== 'string' || typeof data.locked !== 'boolean')
    ) {
      return;
    }

    listener({
      senderId: data.senderId,
      kind: data.kind,
      tab: data.tab,
      lockTab: typeof data.lockTab === 'string' ? data.lockTab : undefined,
      locked: typeof data.locked === 'boolean' ? data.locked : undefined,
      lockOwner: typeof data.lockOwner === 'string' ? data.lockOwner : undefined,
      lockedAt: typeof data.lockedAt === 'number' ? data.lockedAt : undefined,
      snapshot: data.snapshot && typeof data.snapshot === 'object' ? data.snapshot : undefined,
      summary: typeof data.summary === 'string' ? data.summary : undefined,
      timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
    });
  };

  channel.addEventListener('message', handleMessage);
  return () => {
    channel.removeEventListener('message', handleMessage);
  };
}

export interface CrossTabPresenceMessage {
  senderId: string;
  kind: 'presence-hello' | 'presence-heartbeat' | 'presence-bye';
  activeTab?: string;
  timestamp: number;
}

const WORKSPACE_TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  bpmn: 'BPMN Workflows',
  dmn: 'DMN Decisions',
  form: 'Form Builder',
  simulation: 'Simulation',
  insights: 'Insights',
};

export function formatWorkspaceTabLabel(tab: string | undefined): string {
  if (!tab) return 'Workspace';
  return WORKSPACE_TAB_LABELS[tab] || tab.toUpperCase();
}

/**
 * Broadcasts a lightweight tab presence heartbeat over BroadcastChannel so other
 * open tabs on the same origin can track how many active workspace tabs are open
 * and which layer each tab is currently viewing.
 */
export function broadcastTabPresence(
  kind: CrossTabPresenceMessage['kind'],
  activeTab?: string
): void {
  const channel = getBroadcastChannel();
  if (!channel) return;

  const message: CrossTabPresenceMessage = {
    senderId: TAB_INSTANCE_ID,
    kind,
    activeTab,
    timestamp: Date.now(),
  };

  try {
    channel.postMessage(message);
  } catch {
    // Ignore closed channel or serialization errors in restricted contexts
  }
}

/**
 * Subscribes to presence heartbeats from OTHER browser tabs viewing the same workspace.
 */
export function subscribeToTabPresence(
  listener: (message: CrossTabPresenceMessage) => void
): () => void {
  const channel = getBroadcastChannel();
  if (!channel) {
    return () => {};
  }

  const handleMessage = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<CrossTabPresenceMessage> | null;
    if (!data || typeof data !== 'object') return;
    if (!data.senderId || data.senderId === TAB_INSTANCE_ID) return;
    if (
      data.kind !== 'presence-hello' &&
      data.kind !== 'presence-heartbeat' &&
      data.kind !== 'presence-bye'
    ) {
      return;
    }

    listener({
      senderId: data.senderId,
      kind: data.kind,
      activeTab: typeof data.activeTab === 'string' ? data.activeTab : undefined,
      timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
    });
  };

  channel.addEventListener('message', handleMessage);
  return () => {
    channel.removeEventListener('message', handleMessage);
  };
}
