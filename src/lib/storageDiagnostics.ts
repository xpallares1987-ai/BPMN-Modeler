/**
 * @fileoverview Storage Quota & Cleanup Controls for offline IndexedDB persistence.
 *
 * Computes estimated browser storage quota, exact Dexie payload footprint,
 * snapshot protection statistics, and provides safe one-click pruning of old
 * unpinned auto-save snapshots while preserving pinned and tagged releases.
 */

import { saveAs } from 'file-saver';
import { db } from './db';
import { ModelType, VersionSnapshot } from './storage';
import { useWorkspaceStore } from '../store/workspaceStore';
import type { AutoPruneLogEntry } from '../store/slices/types';
import { verifyPayloadIntegrity } from './snapshotIntegrity';
import { formatUploadBytes } from './uploadSanitizer';

export type AutoPruneTimeRangeFilter = 'all' | 'today' | '7d';

export interface IntegrityRepairDetail {
  tab: ModelType;
  id: string;
  version?: string;
  reason: string;
}

export interface IntegrityRepairResult {
  scannedSnapshots: number;
  healthySnapshots: number;
  repairedCorruptedSnapshots: number;
  removedMissingPayloads: number;
  removedOrphanPayloads: number;
  freedBytes: number;
  details: IntegrityRepairDetail[];
}

export interface StorageUsageReport {
  quotaBytes: number | null;
  browserUsageBytes: number | null;
  dexiePayloadsBytes: number;
  dexieKeyvalBytes: number;
  totalLocalBytes: number;
  payloadRecordCount: number;
  orphanPayloadCount: number;
  syncQueueCount: number;
  snapshotCounts: {
    bpmn: number;
    dmn: number;
    form: number;
    total: number;
    pinned: number;
    tagged: number;
    verifiedChecksums: number;
  };
  estimatedPrunableCount: number;
  estimatedPrunableBytes: number;
  collectedAt: number;
}

export interface PruneOptions {
  keepLatestPerTab: number;
  protectTagged: boolean;
}

export interface PruneResult {
  removedSnapshots: number;
  removedOrphanPayloads: number;
  freedBytes: number;
}

function estimateStringBytes(str: string | undefined): number {
  if (!str) return 0;
  try {
    return new Blob([str]).size;
  } catch {
    return str.length * 2;
  }
}

/**
 * Determines whether a snapshot is protected from manual/automatic pruning.
 * Pinned snapshots are always protected. When `protectTagged` is enabled, any
 * snapshot carrying a release/custom tag (other than generic 'Draft (Auto)') is preserved.
 */
export function isSnapshotProtected(snapshot: VersionSnapshot, protectTagged: boolean): boolean {
  if (snapshot.isPinned) return true;
  if (protectTagged && snapshot.tag && snapshot.tag.trim().length > 0 && snapshot.tag !== 'Draft (Auto)') {
    return true;
  }
  return false;
}

/**
 * Splits a tab's snapshot list into kept vs prunable items while respecting
 * `keepLatestPerTab`, pinned snapshots, and protected release tags.
 */
function partitionSnapshotsForPrune(
  list: VersionSnapshot[],
  keepLatestPerTab: number,
  protectTagged: boolean
): { kept: VersionSnapshot[]; removed: VersionSnapshot[] } {
  const kept: VersionSnapshot[] = [];
  const removed: VersionSnapshot[] = [];
  let unpinnedKeptCount = 0;

  for (const item of list) {
    if (isSnapshotProtected(item, protectTagged)) {
      kept.push(item);
    } else if (unpinnedKeptCount < keepLatestPerTab) {
      kept.push(item);
      unpinnedKeptCount++;
    } else {
      removed.push(item);
    }
  }

  return { kept, removed };
}

/**
 * Inspects browser storage quota and Dexie IndexedDB tables to build a live usage report.
 */
export async function getStorageUsageReport(
  previewPruneOptions: PruneOptions = { keepLatestPerTab: 5, protectTagged: true }
): Promise<StorageUsageReport> {
  let quotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)) {
        quotaBytes = estimate.quota;
      }
      if (typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)) {
        browserUsageBytes = estimate.usage;
      }
    } catch {
      // Browser storage API may be restricted in certain contexts
    }
  }

  const state = useWorkspaceStore.getState();
  const bpmnVersions = state.bpmnVersions || [];
  const dmnVersions = state.dmnVersions || [];
  const formVersions = state.formVersions || [];
  const templates = state.templates || [];

  const allSnapshots = [...bpmnVersions, ...dmnVersions, ...formVersions];
  const referencedIds = new Set<string>();
  allSnapshots.forEach((s) => referencedIds.add(s.id));
  templates.forEach((t) => referencedIds.add(t.id));

  const payloadSizeById = new Map<string, number>();
  let dexiePayloadsBytes = 0;
  let payloadRecordCount = 0;
  let orphanPayloadCount = 0;
  let orphanBytes = 0;

  try {
    const payloads = await db.payloads.toArray();
    payloadRecordCount = payloads.length;
    for (const rec of payloads) {
      const recBytes =
        estimateStringBytes(rec.data) +
        estimateStringBytes(rec.svg) +
        estimateStringBytes(rec.id) +
        estimateStringBytes(rec.checksum);
      dexiePayloadsBytes += recBytes;
      payloadSizeById.set(rec.id, recBytes);
      if (!referencedIds.has(rec.id)) {
        orphanPayloadCount++;
        orphanBytes += recBytes;
      }
    }
  } catch (err) {
    console.warn('[storageDiagnostics] Failed to inspect db.payloads:', err);
  }

  let dexieKeyvalBytes = 0;
  try {
    const kvRecords = await db.keyval.toArray();
    for (const rec of kvRecords) {
      const serialized = typeof rec.value === 'string' ? rec.value : JSON.stringify(rec.value || '');
      dexieKeyvalBytes += estimateStringBytes(rec.key) + estimateStringBytes(serialized);
    }
  } catch (err) {
    console.warn('[storageDiagnostics] Failed to inspect db.keyval:', err);
  }

  let syncQueueCount = 0;
  try {
    syncQueueCount = await db.syncQueue.count();
  } catch {
    // ignore
  }

  let pinned = 0;
  let tagged = 0;
  let verifiedChecksums = 0;
  for (const snap of allSnapshots) {
    if (snap.isPinned) pinned++;
    if (snap.tag && snap.tag.trim().length > 0 && snap.tag !== 'Draft (Auto)') tagged++;
    if (snap.checksum) verifiedChecksums++;
  }

  const bpmnPart = partitionSnapshotsForPrune(bpmnVersions, previewPruneOptions.keepLatestPerTab, previewPruneOptions.protectTagged);
  const dmnPart = partitionSnapshotsForPrune(dmnVersions, previewPruneOptions.keepLatestPerTab, previewPruneOptions.protectTagged);
  const formPart = partitionSnapshotsForPrune(formVersions, previewPruneOptions.keepLatestPerTab, previewPruneOptions.protectTagged);
  const prunable = [...bpmnPart.removed, ...dmnPart.removed, ...formPart.removed];

  let estimatedPrunableBytes = orphanBytes;
  for (const snap of prunable) {
    estimatedPrunableBytes += payloadSizeById.get(snap.id) || 0;
  }

  return {
    quotaBytes,
    browserUsageBytes,
    dexiePayloadsBytes,
    dexieKeyvalBytes,
    totalLocalBytes: dexiePayloadsBytes + dexieKeyvalBytes,
    payloadRecordCount,
    orphanPayloadCount,
    syncQueueCount,
    snapshotCounts: {
      bpmn: bpmnVersions.length,
      dmn: dmnVersions.length,
      form: formVersions.length,
      total: allSnapshots.length,
      pinned,
      tagged,
      verifiedChecksums,
    },
    estimatedPrunableCount: prunable.length,
    estimatedPrunableBytes,
    collectedAt: Date.now(),
  };
}

/**
 * Prunes old unpinned auto-save snapshots across BPMN, DMN, and Form while preserving
 * pinned snapshots, tagged releases (when enabled), and the latest `keepLatestPerTab`
 * drafts per tab. Also sweeps unreferenced orphaned payloads from IndexedDB.
 */
export async function pruneUnpinnedAutoSaveSnapshots(options: PruneOptions): Promise<PruneResult> {
  const keepLatest = Math.max(1, Math.floor(options.keepLatestPerTab));
  const state = useWorkspaceStore.getState();

  const tabs: { type: ModelType; list: VersionSnapshot[] }[] = [
    { type: 'bpmn', list: state.bpmnVersions || [] },
    { type: 'dmn', list: state.dmnVersions || [] },
    { type: 'form', list: state.formVersions || [] },
  ];

  const keptByTab: Record<ModelType, VersionSnapshot[]> = {
    bpmn: state.bpmnVersions || [],
    dmn: state.dmnVersions || [],
    form: state.formVersions || [],
  };

  const toDeleteIds = new Set<string>();
  let removedSnapshots = 0;

  for (const { type, list } of tabs) {
    const { kept, removed } = partitionSnapshotsForPrune(list, keepLatest, options.protectTagged);
    keptByTab[type] = kept;
    removedSnapshots += removed.length;
    removed.forEach((snap) => toDeleteIds.add(snap.id));
  }

  // Also detect any orphaned payload records not referenced by any surviving snapshot or template
  const survivingIds = new Set<string>();
  [...keptByTab.bpmn, ...keptByTab.dmn, ...keptByTab.form].forEach((s) => survivingIds.add(s.id));
  (state.templates || []).forEach((t) => survivingIds.add(t.id));

  let freedBytes = 0;
  let removedOrphanPayloads = 0;

  try {
    const allPayloads = await db.payloads.toArray();
    for (const rec of allPayloads) {
      const isMarkedForDelete = toDeleteIds.has(rec.id);
      const isOrphan = !survivingIds.has(rec.id);
      if (isMarkedForDelete || isOrphan) {
        freedBytes += estimateStringBytes(rec.data) + estimateStringBytes(rec.svg);
        if (!isMarkedForDelete && isOrphan) {
          removedOrphanPayloads++;
          toDeleteIds.add(rec.id);
        }
      }
    }

    if (toDeleteIds.size > 0) {
      await db.payloads.bulkDelete(Array.from(toDeleteIds));
    }
  } catch (err) {
    console.error('[storageDiagnostics] Failed deleting pruned payloads:', err);
    throw err;
  }

  state.applyPrunedSnapshots(keptByTab);

  return {
    removedSnapshots,
    removedOrphanPayloads,
    freedBytes,
  };
}

/**
 * Scans all persisted BPMN, DMN, and Form snapshots in IndexedDB, verifying payload
 * existence, length, checksum integrity, and basic structural completeness. Removes
 * unreadable/corrupted snapshot entries and orphaned IndexedDB payloads on demand.
 */
export async function verifyAndRepairLocalSnapshots(): Promise<IntegrityRepairResult> {
  const state = useWorkspaceStore.getState();
  const tabs: { type: ModelType; list: VersionSnapshot[] }[] = [
    { type: 'bpmn', list: state.bpmnVersions || [] },
    { type: 'dmn', list: state.dmnVersions || [] },
    { type: 'form', list: state.formVersions || [] },
  ];

  const healthyByTab: Record<ModelType, VersionSnapshot[]> = {
    bpmn: [],
    dmn: [],
    form: [],
  };

  const details: IntegrityRepairDetail[] = [];
  const badPayloadIds = new Set<string>();
  let scannedSnapshots = 0;
  let healthySnapshots = 0;
  let repairedCorruptedSnapshots = 0;
  let removedMissingPayloads = 0;
  let freedBytes = 0;

  const payloadMap = new Map<string, { data?: string; svg?: string; checksum?: string; payloadLength?: number }>();
  try {
    const allRecords = await db.payloads.toArray();
    for (const rec of allRecords) {
      payloadMap.set(rec.id, rec);
    }
  } catch (err) {
    console.error('[storageDiagnostics] Failed reading db.payloads during integrity scan:', err);
    throw err;
  }

  for (const { type, list } of tabs) {
    for (const snap of list) {
      scannedSnapshots++;
      const record = payloadMap.get(snap.id);
      if (!record || typeof record.data !== 'string' || record.data.trim().length === 0) {
        removedMissingPayloads++;
        repairedCorruptedSnapshots++;
        if (record) {
          badPayloadIds.add(snap.id);
          freedBytes += estimateStringBytes(record.data) + estimateStringBytes(record.svg);
        }
        details.push({
          tab: type,
          id: snap.id,
          version: snap.version,
          reason: 'Missing or empty IndexedDB payload record.',
        });
        continue;
      }

      const check = verifyPayloadIntegrity(record.data, {
        expectedChecksum: snap.checksum || record.checksum,
        expectedLength: snap.payloadLength || record.payloadLength,
        expectedType: type,
      });

      if (check.valid) {
        healthySnapshots++;
        healthyByTab[type].push(snap);
      } else {
        repairedCorruptedSnapshots++;
        badPayloadIds.add(snap.id);
        freedBytes += estimateStringBytes(record.data) + estimateStringBytes(record.svg);
        details.push({
          tab: type,
          id: snap.id,
          version: snap.version,
          reason: check.reason || 'Integrity verification failed.',
        });
      }
    }
  }

  // Sweep orphaned payloads not referenced by any surviving healthy snapshot or template
  const survivingIds = new Set<string>();
  [...healthyByTab.bpmn, ...healthyByTab.dmn, ...healthyByTab.form].forEach((s) => survivingIds.add(s.id));
  (state.templates || []).forEach((t) => survivingIds.add(t.id));

  let removedOrphanPayloads = 0;
  for (const [id, rec] of payloadMap.entries()) {
    if (!survivingIds.has(id) && !badPayloadIds.has(id)) {
      removedOrphanPayloads++;
      badPayloadIds.add(id);
      freedBytes += estimateStringBytes(rec.data) + estimateStringBytes(rec.svg);
    }
  }

  if (badPayloadIds.size > 0) {
    await db.payloads.bulkDelete(Array.from(badPayloadIds));
  }

  if (repairedCorruptedSnapshots > 0) {
    state.applyPrunedSnapshots(healthyByTab);
  }

  return {
    scannedSnapshots,
    healthySnapshots,
    repairedCorruptedSnapshots,
    removedMissingPayloads,
    removedOrphanPayloads,
    freedBytes,
    details,
  };
}

/**
 * Generates and downloads a structured JSON Snapshot Integrity & Storage Diagnostics
 * report for local auditing or troubleshooting records.
 */
export function exportStorageIntegrityReportJson(
  usageReport: StorageUsageReport,
  repairReport?: IntegrityRepairResult | null
): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const fileName = `atlas-storage-integrity-report-${stamp}.json`;
  const payload = {
    reportVersion: '1.0.0',
    application: 'Atlas-Logistics SCM',
    generatedAt: now.toISOString(),
    storageQuota: {
      quotaBytes: usageReport.quotaBytes,
      browserUsageBytes: usageReport.browserUsageBytes,
      dexiePayloadsBytes: usageReport.dexiePayloadsBytes,
      dexieKeyvalBytes: usageReport.dexieKeyvalBytes,
      totalLocalBytes: usageReport.totalLocalBytes,
      payloadRecordCount: usageReport.payloadRecordCount,
      orphanPayloadCount: usageReport.orphanPayloadCount,
      syncQueueCount: usageReport.syncQueueCount,
      estimatedPrunableCount: usageReport.estimatedPrunableCount,
      estimatedPrunableBytes: usageReport.estimatedPrunableBytes,
      metricsCollectedAt: new Date(usageReport.collectedAt).toISOString(),
    },
    snapshots: usageReport.snapshotCounts,
    integrityScan: repairReport
      ? {
          status:
            repairReport.repairedCorruptedSnapshots === 0 && repairReport.removedOrphanPayloads === 0
              ? 'healthy'
              : 'repaired',
          ...repairReport,
        }
      : {
          status: 'not-run-in-session',
          note: 'Run "Verify & Repair Local Snapshots" before exporting to include a deep per-snapshot checksum audit.',
        },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  saveAs(blob, fileName);
  return fileName;
}

/**
 * Exports the recorded Auto-Prune Activity Log together with current retention policy
 * settings and live IndexedDB storage diagnostics as a structured JSON audit file.
 */
export async function exportAutoPruneAuditLogJson(options?: {
  protectTagged?: boolean;
  entries?: AutoPruneLogEntry[];
  timeRange?: AutoPruneTimeRangeFilter;
}): Promise<{ fileName: string; entryCount: number }> {
  const state = useWorkspaceStore.getState();
  const fullAutoPruneLog = Array.isArray(state.autoPruneLog) ? state.autoPruneLog : [];
  const autoPruneLog = options?.entries ?? fullAutoPruneLog;
  const timeRange: AutoPruneTimeRangeFilter = options?.timeRange ?? 'all';
  const protectTagged = options?.protectTagged ?? state.pruneProtectedTags;
  const keepLatestPerTab = state.autoPruneKeepLatestPerTab || 5;

  const usageReport = await getStorageUsageReport({
    keepLatestPerTab,
    protectTagged,
  });

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const totals = autoPruneLog.reduce(
    (acc, entry) => {
      acc.totalSnapshotsRemoved += entry.removedSnapshots || 0;
      acc.totalOrphanPayloadsRemoved += entry.removedOrphanPayloads || 0;
      acc.totalBytesReclaimed += entry.freedBytes || 0;
      return acc;
    },
    {
      totalSnapshotsRemoved: 0,
      totalOrphanPayloadsRemoved: 0,
      totalBytesReclaimed: 0,
    }
  );

  const rangeSuffix = timeRange === 'today' ? '-today' : timeRange === '7d' ? '-last-7d' : '';
  const fileName = `atlas-auto-prune-audit-log${rangeSuffix}-${stamp}.json`;
  const payload = {
    reportVersion: '1.0.0',
    reportType: 'auto-prune-audit-and-storage-diagnostics',
    application: 'Atlas-Logistics SCM',
    generatedAt: now.toISOString(),
    timeRangeFilter: timeRange,
    retentionPolicy: {
      historyPruneLimit: state.historyPruneLimit,
      protectPinnedAndTaggedReleases: protectTagged,
      autoPruneOnHighStorage: state.autoPruneOnHighStorage,
      autoPruneThresholdPercent: state.autoPruneThresholdPercent,
      autoPruneKeepLatestPerTab: keepLatestPerTab,
    },
    autoPruneAuditSummary: {
      recordedRuns: autoPruneLog.length,
      totalRecordedRuns: fullAutoPruneLog.length,
      ...totals,
    },
    autoPruneActivityLog: autoPruneLog.map((entry) => ({
      ...entry,
      timestampIso: new Date(entry.timestamp).toISOString(),
    })),
    storageDiagnostics: {
      quotaBytes: usageReport.quotaBytes,
      browserUsageBytes: usageReport.browserUsageBytes,
      dexiePayloadsBytes: usageReport.dexiePayloadsBytes,
      dexieKeyvalBytes: usageReport.dexieKeyvalBytes,
      totalLocalBytes: usageReport.totalLocalBytes,
      payloadRecordCount: usageReport.payloadRecordCount,
      orphanPayloadCount: usageReport.orphanPayloadCount,
      syncQueueCount: usageReport.syncQueueCount,
      estimatedPrunableCount: usageReport.estimatedPrunableCount,
      estimatedPrunableBytes: usageReport.estimatedPrunableBytes,
      snapshots: usageReport.snapshotCounts,
      collectedAtIso: new Date(usageReport.collectedAt).toISOString(),
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  saveAs(blob, fileName);

  return { fileName, entryCount: autoPruneLog.length };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * Exports the recorded Auto-Prune Activity Log as a UTF-8 CSV spreadsheet suitable for
 * compliance reporting and offline audit review.
 */
export function exportAutoPruneAuditLogCsv(options?: {
  entries?: AutoPruneLogEntry[];
  timeRange?: AutoPruneTimeRangeFilter;
}): { fileName: string; entryCount: number } {
  const state = useWorkspaceStore.getState();
  const autoPruneLog =
    options?.entries ?? (Array.isArray(state.autoPruneLog) ? state.autoPruneLog : []);
  const timeRange: AutoPruneTimeRangeFilter = options?.timeRange ?? 'all';

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const headers = [
    'run_id',
    'timestamp_iso',
    'local_time',
    'storage_percent_before',
    'threshold_percent',
    'keep_latest_per_tab',
    'snapshots_removed',
    'orphan_payloads_removed',
    'bytes_reclaimed',
    'reclaimed_readable',
  ];

  const rows = autoPruneLog.map((entry) => [
    entry.id,
    new Date(entry.timestamp).toISOString(),
    new Date(entry.timestamp).toLocaleString(),
    entry.percentBefore,
    entry.thresholdPercent,
    entry.keepLatestPerTab,
    entry.removedSnapshots,
    entry.removedOrphanPayloads,
    entry.freedBytes,
    formatUploadBytes(entry.freedBytes),
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  const rangeSuffix = timeRange === 'today' ? '-today' : timeRange === '7d' ? '-last-7d' : '';
  const fileName = `atlas-auto-prune-audit-log${rangeSuffix}-${stamp}.csv`;
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  saveAs(blob, fileName);

  return { fileName, entryCount: autoPruneLog.length };
}



