import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  Database,
  Download,
  HardDrive,
  Loader2,
  Lock,
  RefreshCw,
  Unlock,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import {
  STORAGE_QUOTA_EXCEEDED_EVENT,
  STORAGE_QUOTA_RECOVERED_EVENT,
  type StorageQuotaErrorDetail,
} from '../../store/workspacePersistence';
import {
  evaluateCrossTabConflicts,
  formatLayerLabel,
  formatLockTabLabel,
  mergeCrossTabNotice,
  removeLayerFromCrossTabNotice,
  subscribeToCrossTabUpdates,
  type CrossTabLayerConflictDiff,
  type CrossTabNoticeState,
} from '../../lib/workspaceCrossTabSync';
import {
  applyMergedLayerPayload,
  reloadSingleLayerFromStorage,
} from '../../lib/selectiveLayerReload';
import {
  STORAGE_AUTO_PRUNED_EVENT,
  useStorageQuotaMonitor,
  type StorageAutoPruneDetail,
} from '../../hooks/shared/useStorageQuotaMonitor';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import type { ModelType } from '../../lib/storage';
import CrossTabConflictDiffModal from '../modals/CrossTabConflictDiffModal';

interface FeedbackNotice {
  kind: 'success' | 'error' | 'lock';
  locked?: boolean;
  message: string;
}

/**
 * Non-blocking workspace health notices displayed beneath the main header:
 * 1. IndexedDB QuotaExceededError recovery banner linking directly to Settings -> Storage cleanup.
 * 2. Proactive storage quota warning banner when browser storage usage crosses 80% of quota,
 *    plus confirmation notices when opt-in 85% auto-pruning frees space.
 * 3. Cross-tab BroadcastChannel sync notice with per-layer conflict diff, selective single-layer
 *    reload for clean layers, side-by-side conflict resolution modal, safe in-place metadata
 *    rehydration, and live cross-tab lock awareness.
 */
export default function WorkspaceHealthBanners() {
  const openSettingsAt = useWorkspaceStore((state) => state.openSettingsAt);
  const unsavedChanges = useWorkspaceStore((state) => state.unsavedChanges);
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode);

  const [quotaAlert, setQuotaAlert] = useState<StorageQuotaErrorDetail | null>(null);
  const [dismissedWarningThreshold, setDismissedWarningThreshold] = useState<number | null>(null);
  const [crossTabNotice, setCrossTabNotice] = useState<CrossTabNoticeState | null>(null);
  const [isRehydrating, setIsRehydrating] = useState(false);
  const [reloadingLayer, setReloadingLayer] = useState<ModelType | null>(null);
  const [activeConflictDiff, setActiveConflictDiff] = useState<CrossTabLayerConflictDiff | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<FeedbackNotice | null>(null);

  const quotaMonitor = useStorageQuotaMonitor();

  // Reset warning dismissal if usage drops below 80% again
  useEffect(() => {
    if (!quotaMonitor.isApproachingQuota && dismissedWarningThreshold !== null) {
      setDismissedWarningThreshold(null);
    }
  }, [quotaMonitor.isApproachingQuota, dismissedWarningThreshold]);

  useEffect(() => {
    const handleQuotaExceeded = (event: Event) => {
      const detail = (event as CustomEvent<StorageQuotaErrorDetail>)?.detail;
      setQuotaAlert(
        detail || {
          source: 'workspace-state',
          message: 'Local IndexedDB storage quota was exceeded while saving your workspace.',
          timestamp: Date.now(),
        }
      );
    };

    const handleQuotaRecovered = () => {
      setQuotaAlert(null);
      void quotaMonitor.recheckQuota();
    };

    const handleAutoPruned = (event: Event) => {
      const detail = (event as CustomEvent<StorageAutoPruneDetail>)?.detail;
      if (!detail) return;
      const parts: string[] = [];
      if (detail.removedSnapshots > 0) {
        parts.push(
          `${detail.removedSnapshots} oldest unpinned auto-save${detail.removedSnapshots === 1 ? '' : 's'}`
        );
      }
      if (detail.removedOrphanPayloads > 0) {
        parts.push(
          `${detail.removedOrphanPayloads} orphan payload${detail.removedOrphanPayloads === 1 ? '' : 's'}`
        );
      }
      if (parts.length > 0) {
        setFeedbackNotice({
          kind: 'success',
          message: `Storage reached ${detail.percentBefore}%: auto-pruned ${parts.join(' and ')} (freed ${formatUploadBytes(detail.freedBytes)}).`,
        });
      }
    };

    window.addEventListener(STORAGE_QUOTA_EXCEEDED_EVENT, handleQuotaExceeded);
    window.addEventListener(STORAGE_QUOTA_RECOVERED_EVENT, handleQuotaRecovered);
    window.addEventListener(STORAGE_AUTO_PRUNED_EVENT, handleAutoPruned);

    return () => {
      window.removeEventListener(STORAGE_QUOTA_EXCEEDED_EVENT, handleQuotaExceeded);
      window.removeEventListener(STORAGE_QUOTA_RECOVERED_EVENT, handleQuotaRecovered);
      window.removeEventListener(STORAGE_AUTO_PRUNED_EVENT, handleAutoPruned);
    };
  }, [quotaMonitor.recheckQuota]);

  useEffect(() => {
    return subscribeToCrossTabUpdates((message) => {
      if (message.kind === 'lock-toggled' && message.lockTab && typeof message.locked === 'boolean') {
        const targetTab = message.lockTab;
        const nextLocked = message.locked;
        const ownerName = message.lockOwner?.trim() || 'Another tab';
        const shortTabId = message.senderId.replace(/^tab-/, '').slice(0, 6);
        const lockTime = new Date(message.lockedAt || message.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setFeedbackNotice({
          kind: 'lock',
          locked: nextLocked,
          message: `${formatLockTabLabel(targetTab)} diagram was ${
            nextLocked ? 'locked (read-only)' : 'unlocked'
          } by ${ownerName} (Tab ${shortTabId}) at ${lockTime}.`,
        });
        return;
      }

      setCrossTabNotice((prev) => mergeCrossTabNotice(prev, message));
      setFeedbackNotice(null);
    });
  }, []);

  useEffect(() => {
    if (!feedbackNotice) return;
    const timer = setTimeout(() => setFeedbackNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [feedbackNotice]);

  const conflictSummary = useMemo(() => {
    if (!crossTabNotice) return null;
    return evaluateCrossTabConflicts(crossTabNotice, unsavedChanges);
  }, [crossTabNotice, unsavedChanges]);

  const showProactiveQuotaWarning =
    !quotaAlert &&
    quotaMonitor.isApproachingQuota &&
    (dismissedWarningThreshold === null || quotaMonitor.percentUsed >= dismissedWarningThreshold + 10);

  const handleSyncMetadataOnly = async () => {
    if (!conflictSummary?.canRehydrateInPlace || isRehydrating) return;
    setIsRehydrating(true);
    try {
      await useWorkspaceStore.persist.rehydrate();
      setCrossTabNotice(null);
      setFeedbackNotice({
        kind: 'success',
        message: 'Workspace metadata, bookmarks, and snapshot history synced in place.',
      });
    } catch (err) {
      console.error('Failed to rehydrate workspace metadata in place:', err);
      setFeedbackNotice({
        kind: 'error',
        message: 'Failed to sync workspace metadata from local storage.',
      });
    } finally {
      setIsRehydrating(false);
    }
  };

  const handleReloadSingleLayer = async (diff: CrossTabLayerConflictDiff) => {
    if (diff.hasLocalConflict || reloadingLayer !== null || isRehydrating) return;
    setReloadingLayer(diff.layer);
    try {
      const result = await reloadSingleLayerFromStorage(diff.layer, diff.snapshot);
      if (result.ok) {
        setCrossTabNotice((prev) => removeLayerFromCrossTabNotice(prev, diff.layer));
        const versionSuffix = result.versionLabel ? ` (${result.versionLabel})` : '';
        setFeedbackNotice({
          kind: 'success',
          message: result.appliedToMountedModeler
            ? `Reloaded ${diff.label}${versionSuffix} directly into the active modeler.`
            : `Synced latest ${diff.label}${versionSuffix} snapshot; it will appear when you open the ${diff.label} tab.`,
        });
      } else {
        setFeedbackNotice({
          kind: 'error',
          message: result.error || `Failed to reload ${diff.label} layer from local storage.`,
        });
      }
    } finally {
      setReloadingLayer(null);
    }
  };

  const handleKeepLocalConflict = (diff: CrossTabLayerConflictDiff) => {
    setActiveConflictDiff(null);
    setCrossTabNotice((prev) => removeLayerFromCrossTabNotice(prev, diff.layer));
    setFeedbackNotice({
      kind: 'success',
      message: `Kept your local unsaved ${diff.label} edits. Save a snapshot when ready to commit them.`,
    });
  };

  const handleOverwriteConflictWithRemote = async (diff: CrossTabLayerConflictDiff) => {
    const result = await reloadSingleLayerFromStorage(diff.layer, diff.snapshot, {
      forceOverwrite: true,
    });
    if (result.ok) {
      setActiveConflictDiff(null);
      setCrossTabNotice((prev) => removeLayerFromCrossTabNotice(prev, diff.layer));
      const versionSuffix = result.versionLabel ? ` (${result.versionLabel})` : '';
      setFeedbackNotice({
        kind: 'success',
        message: result.appliedToMountedModeler
          ? `Overwrote local ${diff.label} edits with the other tab's snapshot${versionSuffix}.`
          : `Accepted the other tab's ${diff.label} snapshot${versionSuffix}.`,
      });
    } else {
      setActiveConflictDiff(null);
      setFeedbackNotice({
        kind: 'error',
        message: result.error || `Failed to overwrite ${diff.label} with the other tab's snapshot.`,
      });
    }
  };

  const handleApplyCherryPick = async (
    diff: CrossTabLayerConflictDiff,
    mergedPayload: string,
    pickedCount: number
  ): Promise<{ ok: boolean; error?: string }> => {
    const result = await applyMergedLayerPayload(
      diff.layer,
      mergedPayload,
      `Cherry-picked ${pickedCount} hunk${pickedCount === 1 ? '' : 's'} from other tab`
    );
    if (result.ok) {
      setActiveConflictDiff(null);
      setCrossTabNotice((prev) => removeLayerFromCrossTabNotice(prev, diff.layer));
      setFeedbackNotice({
        kind: 'success',
        message: `Applied ${pickedCount} cherry-picked ${diff.label} hunk${
          pickedCount === 1 ? '' : 's'
        } into your local canvas. Save a snapshot when ready.`,
      });
      return { ok: true };
    }
    return {
      ok: false,
      error:
        result.error ||
        `Failed to apply cherry-picked ${diff.label} hunks. Include matching structural hunks or copy the hunk manually.`,
    };
  };

  if (
    !quotaAlert &&
    !showProactiveQuotaWarning &&
    !crossTabNotice &&
    !feedbackNotice &&
    !activeConflictDiff
  ) {
    return null;
  }

  return (
    <div className="w-full flex flex-col z-20 flex-shrink-0">
      <CrossTabConflictDiffModal
        diff={activeConflictDiff}
        onClose={() => setActiveConflictDiff(null)}
        onKeepLocal={handleKeepLocalConflict}
        onOverwriteWithRemote={handleOverwriteConflictWithRemote}
        onApplyCherryPick={handleApplyCherryPick}
      />

      {quotaAlert && (
        <div
          id="indexeddb-quota-exceeded-banner"
          role="alert"
          aria-live="assertive"
          className="px-4 py-2 bg-rose-50 dark:bg-rose-950/70 border-b border-rose-200 dark:border-rose-800/80 text-rose-900 dark:text-rose-100 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <p className="truncate">
              <span className="font-semibold">Local storage full (IndexedDB quota exceeded):</span>{' '}
              <span className="text-rose-800 dark:text-rose-200">
                Recent changes could not be saved locally. Prune old unpinned snapshots to free space.
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="quota-banner-open-cleanup-btn"
              type="button"
              onClick={() => openSettingsAt('storage')}
              className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Open Snapshot Cleanup
            </button>
            <button
              type="button"
              onClick={() => setQuotaAlert(null)}
              className="p-1 rounded hover:bg-rose-200/70 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 transition-colors"
              aria-label="Dismiss storage quota alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {showProactiveQuotaWarning && (
        <div
          id="storage-quota-threshold-banner"
          role="status"
          aria-live="polite"
          className="px-4 py-2 bg-orange-50 dark:bg-orange-950/55 border-b border-orange-200 dark:border-orange-800/70 text-orange-950 dark:text-orange-100 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
            <p className="truncate">
              <span className="font-semibold">
                Local storage approaching capacity ({quotaMonitor.percentUsed}% used):
              </span>{' '}
              <span className="text-orange-900 dark:text-orange-200">
                {quotaMonitor.usageBytes !== null && quotaMonitor.quotaBytes !== null
                  ? `${formatUploadBytes(quotaMonitor.usageBytes)} of ${formatUploadBytes(quotaMonitor.quotaBytes)} browser quota used. `
                  : ''}
                Prune older unpinned auto-saves before writes hit the storage limit.
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="quota-warning-open-cleanup-btn"
              type="button"
              onClick={() => openSettingsAt('storage')}
              className="px-2.5 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white font-semibold transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              Manage Snapshots
            </button>
            <button
              type="button"
              onClick={() => setDismissedWarningThreshold(quotaMonitor.percentUsed)}
              className="p-1 rounded hover:bg-orange-200/70 dark:hover:bg-orange-900/60 text-orange-800 dark:text-orange-300 transition-colors"
              aria-label="Dismiss storage capacity warning"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {crossTabNotice && conflictSummary && (
        <div
          id="cross-tab-sync-notice-banner"
          role="status"
          aria-live="polite"
          className="px-4 py-2 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-semibold whitespace-nowrap">
              Workspace updated in another tab
            </span>
            <span className="text-amber-900/80 dark:text-amber-200/85 whitespace-nowrap">
              ({new Date(crossTabNotice.latestTimestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })})
            </span>

            {/* Offline per-layer conflict diff badges with selective reload & side-by-side compare */}
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Updated layers conflict summary">
              {conflictSummary.layerDiffs.length > 0 ? (
                conflictSummary.layerDiffs.map((diff) => {
                  const isLayerReloading = reloadingLayer === diff.layer;
                  return (
                    <span
                      key={diff.layer}
                      data-cross-tab-layer={diff.layer}
                      data-cross-tab-conflict={diff.hasLocalConflict ? 'true' : 'false'}
                      className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-full text-[11px] font-medium border ${
                        diff.hasLocalConflict
                          ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-300/80 dark:border-emerald-700/70'
                      }`}
                      title={
                        diff.hasLocalConflict
                          ? `${diff.label} was updated in another tab AND has unsaved edits in this tab. Click Compare to preview changes side by side.`
                          : `${diff.label} was updated in another tab. No unsaved edits in this tab — safe to reload directly.`
                      }
                    >
                      <span className="font-semibold">{diff.label}:</span>
                      <span>{diff.hasLocalConflict ? 'Conflict' : 'Updated'}</span>
                      {diff.hasLocalConflict ? (
                        <button
                          id={`cross-tab-compare-conflict-${diff.layer}-btn`}
                          type="button"
                          onClick={() => setActiveConflictDiff(diff)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          title={`Compare local unsaved ${diff.label} changes side by side with the newer snapshot from the other tab`}
                        >
                          <Columns2 className="w-2.5 h-2.5" />
                          <span>Compare</span>
                        </button>
                      ) : (
                        <button
                          id={`cross-tab-reload-layer-${diff.layer}-btn`}
                          type="button"
                          onClick={() => handleReloadSingleLayer(diff)}
                          disabled={reloadingLayer !== null || isRehydrating}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                          title={`Reload latest ${diff.label} snapshot directly into the ${diff.label} modeler without refreshing the page`}
                        >
                          {isLayerReloading ? (
                            <Loader2 className={`w-2.5 h-2.5 ${!lowPowerMode ? 'animate-spin' : ''}`} />
                          ) : (
                            <Download className="w-2.5 h-2.5" />
                          )}
                          <span>{isLayerReloading ? 'Loading...' : 'Reload'}</span>
                        </button>
                      )}
                    </span>
                  );
                })
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border bg-amber-100/80 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700">
                  <span className="font-semibold">Metadata:</span>
                  <span>
                    {conflictSummary.hasAnyLocalUnsaved
                      ? `Local unsaved edits in ${conflictSummary.localUnsavedLayers.map(formatLayerLabel).join(', ')}`
                      : 'Updated (clean here)'}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="cross-tab-sync-metadata-btn"
              type="button"
              onClick={handleSyncMetadataOnly}
              disabled={!conflictSummary.canRehydrateInPlace || isRehydrating || reloadingLayer !== null}
              title={
                conflictSummary.canRehydrateInPlace
                  ? 'Rehydrate snapshots, bookmarks, and workspace metadata in place without reloading'
                  : `Save or clear unsaved edits (${conflictSummary.localUnsavedLayers.map(formatLayerLabel).join(', ')}) before syncing metadata in place`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold border transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                conflictSummary.canRehydrateInPlace
                  ? 'bg-white dark:bg-gray-900 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 cursor-pointer'
                  : 'bg-amber-100/50 dark:bg-amber-950/40 text-amber-700/60 dark:text-amber-400/50 border-amber-200/70 dark:border-amber-800/50 cursor-not-allowed'
              }`}
            >
              {isRehydrating ? (
                <Loader2 className={`w-3 h-3 ${!lowPowerMode ? 'animate-spin' : ''}`} />
              ) : (
                <Database className="w-3 h-3" />
              )}
              <span>{isRehydrating ? 'Syncing...' : 'Sync Metadata Only'}</span>
            </button>
            <button
              id="cross-tab-sync-refresh-btn"
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => setCrossTabNotice(null)}
              className="p-1 rounded hover:bg-amber-200/70 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 transition-colors"
              aria-label="Dismiss cross-tab sync notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {feedbackNotice && (
        <div
          id="cross-tab-rehydrate-feedback-banner"
          role="status"
          aria-live="polite"
          className={`px-4 py-1.5 border-b flex items-center justify-between gap-2 text-xs ${
            feedbackNotice.kind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-100'
              : feedbackNotice.kind === 'lock'
              ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800/70 text-indigo-900 dark:text-indigo-100'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedbackNotice.kind === 'error' ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : feedbackNotice.kind === 'lock' ? (
              feedbackNotice.locked ? (
                <Lock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              )
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="truncate font-medium">{feedbackNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Dismiss sync confirmation"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
