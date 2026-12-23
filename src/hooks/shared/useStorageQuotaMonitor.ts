import { useCallback, useEffect, useState } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { pruneUnpinnedAutoSaveSnapshots } from '../../lib/storageDiagnostics';

export const STORAGE_QUOTA_WARNING_THRESHOLD = 0.8;
export const STORAGE_AUTO_PRUNE_THRESHOLD = 0.85;
export const STORAGE_QUOTA_RECHECK_EVENT = 'storage-quota-recheck';
export const STORAGE_AUTO_PRUNED_EVENT = 'workspace-storage-auto-pruned';

export interface StorageAutoPruneDetail {
  removedSnapshots: number;
  removedOrphanPayloads: number;
  freedBytes: number;
  percentBefore: number;
  thresholdPercent: number;
  keepLatestPerTab: number;
  timestamp: number;
}

export interface StorageQuotaWarningState {
  isApproachingQuota: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  ratio: number;
  percentUsed: number;
}

const INITIAL_STATE: StorageQuotaWarningState = {
  isApproachingQuota: false,
  usageBytes: null,
  quotaBytes: null,
  ratio: 0,
  percentUsed: 0,
};

const AUTO_PRUNE_COOLDOWN_MS = 60_000;
const DEFAULT_AUTO_PRUNE_THRESHOLD_PERCENT = 85;
const DEFAULT_AUTO_PRUNE_KEEP_LATEST_PER_TAB = 5;

let isAutoPruneRunning = false;
let lastAutoPruneAttemptAt = 0;

/**
 * Proactively monitors estimated browser storage usage via `navigator.storage.estimate()`.
 * Flags `isApproachingQuota` whenever estimated usage crosses 80% of available quota,
 * and—when the user opts into `autoPruneOnHighStorage`—automatically prunes oldest unpinned
 * auto-saves once usage reaches the configured threshold percentage.
 */
export function useStorageQuotaMonitor(): StorageQuotaWarningState & { recheckQuota: () => Promise<void> } {
  const [state, setState] = useState<StorageQuotaWarningState>(INITIAL_STATE);
  const lowPowerMode = useWorkspaceStore((s) => s.lowPowerMode);
  const autoPruneOnHighStorage = useWorkspaceStore((s) => s.autoPruneOnHighStorage);
  const autoPruneThresholdPercent = useWorkspaceStore((s) => s.autoPruneThresholdPercent);
  const autoPruneKeepLatestPerTab = useWorkspaceStore((s) => s.autoPruneKeepLatestPerTab);
  const pruneProtectedTags = useWorkspaceStore((s) => s.pruneProtectedTags);
  const snapshotTotalCount = useWorkspaceStore(
    (s) =>
      (s.bpmnVersions?.length || 0) +
      (s.dmnVersions?.length || 0) +
      (s.formVersions?.length || 0)
  );

  const recheckQuota = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.estimate !== 'function'
    ) {
      return;
    }

    try {
      const estimate = await navigator.storage.estimate();
      const usage =
        typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)
          ? estimate.usage
          : null;
      const quota =
        typeof estimate.quota === 'number' && Number.isFinite(estimate.quota) && estimate.quota > 0
          ? estimate.quota
          : null;

      if (usage === null || quota === null) {
        return;
      }

      const ratio = usage / quota;
      const percentUsed = Math.min(100, Math.round(ratio * 100));
      setState({
        isApproachingQuota: ratio >= STORAGE_QUOTA_WARNING_THRESHOLD,
        usageBytes: usage,
        quotaBytes: quota,
        ratio,
        percentUsed,
      });

      const storeState = useWorkspaceStore.getState();
      const thresholdPercent =
        typeof storeState.autoPruneThresholdPercent === 'number' &&
        Number.isFinite(storeState.autoPruneThresholdPercent)
          ? storeState.autoPruneThresholdPercent
          : DEFAULT_AUTO_PRUNE_THRESHOLD_PERCENT;
      const keepLatestPerTab =
        typeof storeState.autoPruneKeepLatestPerTab === 'number' &&
        Number.isFinite(storeState.autoPruneKeepLatestPerTab)
          ? storeState.autoPruneKeepLatestPerTab
          : DEFAULT_AUTO_PRUNE_KEEP_LATEST_PER_TAB;
      const thresholdRatio = thresholdPercent / 100;

      const now = Date.now();
      if (
        storeState.autoPruneOnHighStorage &&
        ratio >= thresholdRatio &&
        !isAutoPruneRunning &&
        now - lastAutoPruneAttemptAt >= AUTO_PRUNE_COOLDOWN_MS
      ) {
        isAutoPruneRunning = true;
        lastAutoPruneAttemptAt = now;
        try {
          const result = await pruneUnpinnedAutoSaveSnapshots({
            keepLatestPerTab,
            protectTagged: storeState.pruneProtectedTags,
          });
          if (result.removedSnapshots > 0 || result.removedOrphanPayloads > 0) {
            const detail: StorageAutoPruneDetail = {
              removedSnapshots: result.removedSnapshots,
              removedOrphanPayloads: result.removedOrphanPayloads,
              freedBytes: result.freedBytes,
              percentBefore: percentUsed,
              thresholdPercent,
              keepLatestPerTab,
              timestamp: Date.now(),
            };
            const latestStore = useWorkspaceStore.getState();
            if (typeof latestStore.recordAutoPruneRun === 'function') {
              latestStore.recordAutoPruneRun(detail);
            }
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent<StorageAutoPruneDetail>(STORAGE_AUTO_PRUNED_EVENT, {
                  detail,
                })
              );
              window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_RECHECK_EVENT));
            }
          }
        } catch (err) {
          console.error('Automatic high-storage snapshot pruning failed:', err);
        } finally {
          isAutoPruneRunning = false;
        }
      }
    } catch {
      // Browser storage API may be restricted in private/iframe contexts
    }
  }, []);

  useEffect(() => {
    void recheckQuota();
  }, [
    recheckQuota,
    snapshotTotalCount,
    autoPruneOnHighStorage,
    autoPruneThresholdPercent,
    autoPruneKeepLatestPerTab,
    pruneProtectedTags,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleRecheck = () => {
      void recheckQuota();
    };
    window.addEventListener(STORAGE_QUOTA_RECHECK_EVENT, handleRecheck);

    const intervalMs = lowPowerMode ? 180_000 : 60_000;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void recheckQuota();
      }
    }, intervalMs);

    return () => {
      window.removeEventListener(STORAGE_QUOTA_RECHECK_EVENT, handleRecheck);
      clearInterval(timer);
    };
  }, [recheckQuota, lowPowerMode]);

  return { ...state, recheckQuota };
}
