import React, { useCallback, useEffect, useState } from 'react';
import {
  HardDrive,
  RefreshCw,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Pin,
  Tag,
  Wrench,
  Download,
} from 'lucide-react';
import {
  exportStorageIntegrityReportJson,
  getStorageUsageReport,
  IntegrityRepairResult,
  pruneUnpinnedAutoSaveSnapshots,
  StorageUsageReport,
  verifyAndRepairLocalSnapshots,
} from '../../lib/storageDiagnostics';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import { STORAGE_QUOTA_RECHECK_EVENT } from '../../hooks/shared/useStorageQuotaMonitor';

interface StorageQuotaPanelProps {
  protectTagged: boolean;
}

export default function StorageQuotaPanel({ protectTagged }: StorageQuotaPanelProps) {
  const [keepLatestPerTab, setKeepLatestPerTab] = useState<number>(5);
  const [report, setReport] = useState<StorageUsageReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPruning, setIsPruning] = useState<boolean>(false);
  const [isRepairing, setIsRepairing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [repairReport, setRepairReport] = useState<IntegrityRepairResult | null>(null);
  const [repairError, setRepairError] = useState<string | null>(null);
  const [exportSuccessFile, setExportSuccessFile] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await getStorageUsageReport({
        keepLatestPerTab,
        protectTagged,
      });
      setReport(next);
    } catch (err) {
      console.error('Failed to collect storage diagnostics:', err);
    } finally {
      setIsLoading(false);
    }
  }, [keepLatestPerTab, protectTagged]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handlePruneNow = async () => {
    if (isPruning) return;
    setIsPruning(true);
    setFeedback(null);
    try {
      const result = await pruneUnpinnedAutoSaveSnapshots({
        keepLatestPerTab,
        protectTagged,
      });
      await loadReport();
      window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_RECHECK_EVENT));
      if (result.removedSnapshots === 0 && result.removedOrphanPayloads === 0) {
        setFeedback({
          type: 'info',
          message: 'No old unpinned auto-saves or orphaned payloads to prune.',
        });
      } else {
        const parts: string[] = [];
        if (result.removedSnapshots > 0) {
          parts.push(`removed ${result.removedSnapshots} unpinned auto-save${result.removedSnapshots === 1 ? '' : 's'}`);
        }
        if (result.removedOrphanPayloads > 0) {
          parts.push(`swept ${result.removedOrphanPayloads} orphan payload${result.removedOrphanPayloads === 1 ? '' : 's'}`);
        }
        setFeedback({
          type: 'success',
          message: `Cleanup complete: ${parts.join(' and ')} (freed ${formatUploadBytes(result.freedBytes)}).`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to prune IndexedDB snapshots.',
      });
    } finally {
      setIsPruning(false);
    }
  };

  const handleVerifyAndRepair = async () => {
    if (isRepairing) return;
    setIsRepairing(true);
    setRepairError(null);
    setRepairReport(null);
    setExportSuccessFile(null);
    try {
      const result = await verifyAndRepairLocalSnapshots();
      setRepairReport(result);
      await loadReport();
      window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_RECHECK_EVENT));
    } catch (err: any) {
      setRepairError(err?.message || 'Integrity scan failed while reading IndexedDB.');
    } finally {
      setIsRepairing(false);
    }
  };

  const handleExportReportJson = async () => {
    try {
      const latestReport =
        report ||
        (await getStorageUsageReport({
          keepLatestPerTab,
          protectTagged,
        }));
      const fileName = exportStorageIntegrityReportJson(latestReport, repairReport);
      setExportSuccessFile(fileName);
    } catch (err: any) {
      setRepairError(err?.message || 'Failed to export integrity report JSON.');
    }
  };

  const quotaPct =
    report?.quotaBytes && report.quotaBytes > 0 && report.browserUsageBytes !== null
      ? Math.min(100, Math.max(0.5, (report.browserUsageBytes / report.quotaBytes) * 100))
      : null;

  const canPrune =
    Boolean(report) &&
    ((report?.estimatedPrunableCount || 0) > 0 || (report?.orphanPayloadCount || 0) > 0);

  return (
    <div className="space-y-3">
      {/* Live IndexedDB Usage & Browser Quota */}
      <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-indigo-500" />
            <h4 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
              IndexedDB Quota &amp; Local Footprint
            </h4>
          </div>
          <button
            type="button"
            onClick={loadReport}
            disabled={isLoading}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-gray-700 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Refresh IndexedDB storage metrics"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {isLoading && !report ? (
          <div className="flex items-center gap-2 py-3 text-xs text-gray-500 dark:text-gray-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Measuring IndexedDB usage...</span>
          </div>
        ) : report ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 bg-white dark:bg-gray-900 rounded-lg border border-gray-200/80 dark:border-gray-700/80">
                <div className="text-[10px] font-medium text-gray-500 dark:text-gray-400">Workspace Data</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                  {formatUploadBytes(report.totalLocalBytes)}
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  {report.payloadRecordCount} payload{report.payloadRecordCount === 1 ? '' : 's'}
                </div>
              </div>

              <div className="p-2.5 bg-white dark:bg-gray-900 rounded-lg border border-gray-200/80 dark:border-gray-700/80">
                <div className="text-[10px] font-medium text-gray-500 dark:text-gray-400">Snapshots</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                  {report.snapshotCounts.total}
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">
                  {report.snapshotCounts.bpmn}B · {report.snapshotCounts.dmn}D · {report.snapshotCounts.form}F
                </div>
              </div>

              <div className="p-2.5 bg-white dark:bg-gray-900 rounded-lg border border-gray-200/80 dark:border-gray-700/80">
                <div className="text-[10px] font-medium text-gray-500 dark:text-gray-400 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-500" />
                  <span>Checksummed</span>
                </div>
                <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {report.snapshotCounts.verifiedChecksums}/{report.snapshotCounts.total}
                </div>
                <div className="text-[10px] text-gray-400 mt-0.5">Integrity protected</div>
              </div>
            </div>

            {report.quotaBytes !== null && report.browserUsageBytes !== null && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-400">
                  <span>Estimated Browser Origin Usage</span>
                  <span className="font-mono font-semibold text-gray-800 dark:text-gray-200">
                    {formatUploadBytes(report.browserUsageBytes)} / {formatUploadBytes(report.quotaBytes)}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      (quotaPct || 0) > 80 ? 'bg-rose-500' : (quotaPct || 0) > 50 ? 'bg-amber-500' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${quotaPct ?? 1}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-600 dark:text-gray-400 pt-1">
              <span className="inline-flex items-center gap-1">
                <Pin className="w-3 h-3 text-amber-500" />
                <span>{report.snapshotCounts.pinned} pinned</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Tag className="w-3 h-3 text-blue-500" />
                <span>{report.snapshotCounts.tagged} tagged release{report.snapshotCounts.tagged === 1 ? '' : 's'}</span>
              </span>
              {report.orphanPayloadCount > 0 && (
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  {report.orphanPayloadCount} orphaned payload{report.orphanPayloadCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Verify & Repair Local Snapshots */}
      <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Snapshot Integrity Check &amp; Repair</span>
            </h4>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Scans every BPMN, DMN, and Form snapshot in IndexedDB and removes any unreadable, truncated, or checksum-mismatched records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="settings-export-integrity-report-btn"
              onClick={handleExportReportJson}
              disabled={isLoading && !report}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-300 dark:border-gray-700 disabled:opacity-60 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900"
              title="Download Snapshot Integrity & Storage report as JSON"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Export Report (JSON)</span>
            </button>
            <button
              type="button"
              id="settings-verify-repair-snapshots-btn"
              onClick={handleVerifyAndRepair}
              disabled={isRepairing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900"
            >
              {isRepairing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
              <span>{isRepairing ? 'Scanning...' : 'Verify & Repair'}</span>
            </button>
          </div>
        </div>

        {exportSuccessFile && (
          <div
            role="status"
            className="flex items-start gap-2 p-2 rounded-lg text-[11px] font-medium border bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/60"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Downloaded <code className="font-mono">{exportSuccessFile}</code>.
            </span>
          </div>
        )}

        {repairError && (
          <div
            role="status"
            className="flex items-start gap-2 p-2.5 rounded-lg text-[11px] font-medium border bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800/60"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{repairError}</span>
          </div>
        )}

        {repairReport && (
          <div
            role="status"
            className={`p-2.5 rounded-lg text-[11px] border space-y-1.5 ${
              repairReport.repairedCorruptedSnapshots === 0 && repairReport.removedOrphanPayloads === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60'
            }`}
          >
            <div className="flex items-start gap-2 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {repairReport.repairedCorruptedSnapshots === 0 && repairReport.removedOrphanPayloads === 0
                  ? `All ${repairReport.scannedSnapshots} local snapshot${repairReport.scannedSnapshots === 1 ? '' : 's'} passed integrity verification.`
                  : `Scanned ${repairReport.scannedSnapshots} snapshot(s): ${repairReport.healthySnapshots} healthy, removed ${repairReport.repairedCorruptedSnapshots} corrupted/unreadable snapshot(s)${
                      repairReport.removedOrphanPayloads > 0
                        ? ` and ${repairReport.removedOrphanPayloads} orphan payload(s)`
                        : ''
                    } (freed ${formatUploadBytes(repairReport.freedBytes)}).`}
              </span>
            </div>
            {repairReport.details.length > 0 && (
              <ul className="pl-5 list-disc text-[10px] space-y-0.5 opacity-90">
                {repairReport.details.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    <span className="font-mono uppercase">{item.tab}</span>{' '}
                    {item.version ? `(${item.version})` : ''}: {item.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Prune Unpinned Auto-Save Snapshots */}
      <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-gray-900 dark:text-gray-100">
              Clean Up Old Auto-Save Snapshots
            </h4>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Removes older unpinned drafts and orphan payloads while keeping pinned{protectTagged ? ' and tagged' : ''} releases intact.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="settings-cleanup-keep-select" className="text-[11px] text-gray-600 dark:text-gray-400">
              Keep latest:
            </label>
            <select
              id="settings-cleanup-keep-select"
              value={keepLatestPerTab}
              onChange={(e) => setKeepLatestPerTab(Number(e.target.value))}
              className="text-xs py-1 px-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md text-gray-800 dark:text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <option value={3}>3 / tab</option>
              <option value={5}>5 / tab</option>
              <option value={10}>10 / tab</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-gray-200 dark:border-gray-700">
          <div className="text-[11px] text-gray-600 dark:text-gray-400">
            {report ? (
              canPrune ? (
                <span>
                  Ready to clean{' '}
                  <strong className="text-gray-900 dark:text-gray-100">
                    {report.estimatedPrunableCount} auto-save{report.estimatedPrunableCount === 1 ? '' : 's'}
                  </strong>
                  {report.orphanPayloadCount > 0 ? ` + ${report.orphanPayloadCount} orphan(s)` : ''} (~
                  {formatUploadBytes(report.estimatedPrunableBytes)})
                </span>
              ) : (
                <span>Storage is already tidy — all snapshots are recent, pinned, or tagged.</span>
              )
            ) : (
              <span>Calculating reclaimable space...</span>
            )}
          </div>

          <button
            type="button"
            id="settings-prune-autosaves-btn"
            onClick={handlePruneNow}
            disabled={isPruning || !canPrune}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-500 dark:disabled:text-gray-400 text-white text-xs font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900"
          >
            {isPruning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>{isPruning ? 'Pruning...' : 'Prune Auto-Saves'}</span>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2 p-2.5 rounded-lg text-[11px] font-medium border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                : feedback.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800/60'
                  : 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800/60'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
