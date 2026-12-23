import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Database,
  Clock,
  Server,
} from 'lucide-react';
import {
  SyncEndpointStatus,
  fetchSyncEndpointStatus,
  triggerManualWorkspaceSync,
} from '../../lib/workspaceSyncClient';

interface WorkspaceSyncPanelProps {
  bpmnLastModified?: string;
}

export default function WorkspaceSyncPanel({ bpmnLastModified }: WorkspaceSyncPanelProps) {
  const [status, setStatus] = useState<SyncEndpointStatus | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const refreshStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const next = await fetchSyncEndpointStatus();
      setStatus(next);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();

    const handleConnectivityChange = () => {
      refreshStatus();
    };
    window.addEventListener('online', handleConnectivityChange);
    window.addEventListener('offline', handleConnectivityChange);
    return () => {
      window.removeEventListener('online', handleConnectivityChange);
      window.removeEventListener('offline', handleConnectivityChange);
    };
  }, [refreshStatus]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleRetrySync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setFeedback(null);
    try {
      const result = await triggerManualWorkspaceSync();
      if (result.ok) {
        setFeedback({
          type: 'success',
          message: `Synced ${result.syncedCount} item${result.syncedCount === 1 ? '' : 's'}${
            result.conflictsCount > 0 ? ` (${result.conflictsCount} resolved)` : ''
          } with server.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: result.error || 'Sync retry failed.',
        });
      }
      await refreshStatus();
    } finally {
      setIsSyncing(false);
    }
  };

  const isOnline = Boolean(status?.online);
  const persistenceLabel =
    status?.persistence === 'memory'
      ? 'Zero-Cost Memory Relay'
      : 'Offline Browser-Only';

  return (
    <div
      id="workspace-sync-status-panel"
      className="p-4 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              isSyncing || isChecking
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                : isOnline
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
            }`}
          >
            {isOnline ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-gray-900 dark:text-gray-100">
                Offline-First Workspace Sync
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                  isSyncing || isChecking
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                    : isOnline
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isSyncing ? 'Syncing…' : isChecking ? 'Checking…' : isOnline ? 'Connected' : 'Offline'}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Browser IndexedDB + SQLite WASM persistence with optional local session relay
            </p>
          </div>
        </div>

        <button
          id="settings-manual-sync-retry-btn"
          type="button"
          onClick={handleRetrySync}
          disabled={isSyncing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold shadow-2xs transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Syncing…' : isOnline ? 'Sync Now' : 'Retry Sync'}</span>
        </button>
      </div>

      {/* Sync Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
        <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/80">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            <Clock className="w-3 h-3" />
            <span>Last Synced</span>
          </div>
          <div className="text-[11px] font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">
            {status?.lastSyncedAt
              ? new Date(status.lastSyncedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : 'Not synced yet'}
          </div>
        </div>

        <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/80">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            <Server className="w-3 h-3" />
            <span>Server Store</span>
          </div>
          <div className="text-[11px] font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">
            {isOnline
              ? `${persistenceLabel} (${status?.recordsCount ?? 0} rec${status?.recordsCount === 1 ? '' : 's'})`
              : 'Endpoint unreachable'}
          </div>
        </div>

        <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/80">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            <Database className="w-3 h-3" />
            <span>Local Queue &amp; BPMN</span>
          </div>
          <div className="text-[11px] font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">
            {status?.pendingQueueCount ?? 0} pending ·{' '}
            {bpmnLastModified ? new Date(bpmnLastModified).toLocaleTimeString() : 'No edits'}
          </div>
        </div>
      </div>

      {/* Offline warning or sync action feedback */}
      {feedback ? (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[11px] ${
            feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      ) : (
        !isChecking &&
        status &&
        !status.online &&
        status.error && (
          <div
            role="status"
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px]"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{status.error}</span>
          </div>
        )
      )}
    </div>
  );
}
