import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Terminal,
  Play,
  Activity,
  Trash2,
  ChevronDown,
  ChevronUp,
  HardDrive,
} from 'lucide-react';
import {
  runReadOnlySqlQuery,
  type SqliteQueryResult,
} from '../../lib/sqlitePersistence';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import {
  exportLocalStorageBackup,
  getLocalStorageUsageSummary,
  importLocalStorageBackup,
} from '../../lib/localStorageRegistry';

const PRESET_QUERIES: Array<{ id: string; label: string; sql: string }> = [
  {
    id: 'versions',
    label: 'Model Versions',
    sql: `SELECT model_type, version_label, author, tag, payload_bytes, datetime(timestamp/1000, 'unixepoch') AS saved_utc\nFROM model_versions\nORDER BY timestamp DESC\nLIMIT 25;`,
  },
  {
    id: 'simulations',
    label: 'Simulation Runs',
    sql: `SELECT destination, priority, samples_count, p50_days, p90_days, risk_percentage, top_bottleneck, datetime(created_at/1000, 'unixepoch') AS run_utc\nFROM simulation_runs\nORDER BY created_at DESC\nLIMIT 25;`,
  },
  {
    id: 'quotes',
    label: 'FCL Quotes',
    sql: `SELECT carrier_name, origin_port, destination_port, container_size, incoterm, total_landed_usd, cost_per_teu_usd, transit_days\nFROM fcl_quotes\nORDER BY cost_per_teu_usd ASC;`,
  },
  {
    id: 'freight_quotes',
    label: 'Customer Quotes',
    sql: `SELECT quote_ref, customer_name, trade_lane, equipment_type, selected_carrier, sell_total_usd, margin_pct, validity_date\nFROM freight_quotes\nORDER BY created_at DESC\nLIMIT 25;`,
  },
  {
    id: 'active_shipments',
    label: 'Active Shipments',
    sql: `SELECT booking_ref, customer_name, carrier, trade_lane, current_stage, status, etd, eta, demurrage_risk_usd\nFROM active_shipments\nORDER BY updated_at DESC\nLIMIT 25;`,
  },
  {
    id: 'audit',
    label: 'Audit Trail',
    sql: `SELECT event_type, summary, datetime(created_at/1000, 'unixepoch') AS logged_utc\nFROM audit_events\nORDER BY created_at DESC\nLIMIT 25;`,
  },
  {
    id: 'schema',
    label: 'SQLite Tables',
    sql: `SELECT type, name FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY type, name;`,
  },
];

export default function SqliteBackupPanel() {
  const stats = useWorkspaceStore((state) => state.sqliteStats);
  const backupStatus = useWorkspaceStore((state) => state.sqliteBackupStatus);
  const storeError = useWorkspaceStore((state) => state.sqliteLastError);
  const sqliteAutoBackupEnabled = useWorkspaceStore((state) => state.sqliteAutoBackupEnabled);
  const setSqliteAutoBackupEnabled = useWorkspaceStore((state) => state.setSqliteAutoBackupEnabled);
  const refreshSqliteBackupStats = useWorkspaceStore((state) => state.refreshSqliteBackupStats);
  const syncWorkspaceBackupToSqlite = useWorkspaceStore((state) => state.syncWorkspaceBackupToSqlite);
  const exportSqliteBackupFile = useWorkspaceStore((state) => state.exportSqliteBackupFile);
  const importSqliteBackupFile = useWorkspaceStore((state) => state.importSqliteBackupFile);
  const resetSqliteBackupMirror = useWorkspaceStore((state) => state.resetSqliteBackupMirror);

  const isLoading = backupStatus === 'initializing' && !stats;
  const [isSyncing, setIsSyncing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Read-only SQL explorer state
  const [showInspector, setShowInspector] = useState(false);
  const [sqlInput, setSqlInput] = useState(PRESET_QUERIES[0].sql);
  const [isQueryRunning, setIsQueryRunning] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<SqliteQueryResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const localSettingsInputRef = useRef<HTMLInputElement>(null);
  const [localStorageSummary, setLocalStorageSummary] = useState(() => getLocalStorageUsageSummary());

  const handleExportLocalSettings = () => {
    try {
      const payload = exportLocalStorageBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `seaflow-local-settings-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setLocalStorageSummary(getLocalStorageUsageSummary());
      setNotice({
        kind: 'success',
        message: `Exported ${Object.keys(payload.entries).length} local preference & cache entries.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to export local settings.',
      });
    }
  };

  const handleImportLocalSettings = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const { restoredCount, skippedCount } = importLocalStorageBackup(parsed);
      setLocalStorageSummary(getLocalStorageUsageSummary());
      setNotice({
        kind: 'success',
        message: `Restored ${restoredCount} local entries${skippedCount > 0 ? ` (${skippedCount} skipped)` : ''}. Refresh to apply all preferences.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Invalid local settings backup file.',
      });
    }
  };

  const refreshStats = useCallback(
    async (autoSyncIfEmpty = false) => {
      await refreshSqliteBackupStats(autoSyncIfEmpty);
    },
    [refreshSqliteBackupStats]
  );

  useEffect(() => {
    void refreshStats(true);
  }, [refreshStats]);

  useEffect(() => {
    if (storeError && !notice) {
      setNotice({ kind: 'error', message: storeError });
    }
  }, [storeError, notice]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleSyncNow = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setNotice(null);
    try {
      const summary = await syncWorkspaceBackupToSqlite('manual_snapshot');
      if (summary) {
        setNotice({
          kind: 'success',
          message: `Snapshot saved to browser SQLite (${formatUploadBytes(summary.sizeBytes)} · ${summary.tables.model_versions} model versions, ${summary.tables.simulation_runs} simulation runs).`,
        });
      }
    } catch (err: any) {
      setNotice({
        kind: 'error',
        message: err?.message || 'Failed to sync workspace into SQLite WASM.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportDb = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setNotice(null);
    try {
      const res = await exportSqliteBackupFile();
      setNotice({
        kind: 'success',
        message: `Downloaded ${res.fileName} (${formatUploadBytes(res.sizeBytes)}) — ready for offline archive or DB Browser for SQLite.`,
      });
    } catch (err: any) {
      setNotice({
        kind: 'error',
        message: err?.message || 'Failed to export SQLite .db file.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setPendingRestoreFile(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile || isImporting) return;
    setIsImporting(true);
    setNotice(null);
    try {
      const summary = await importSqliteBackupFile(pendingRestoreFile);
      setPendingRestoreFile(null);
      setNotice({
        kind: 'success',
        message: `Restored "${summary.fileName}": ${summary.restoredVersions} versions, ${summary.restoredTemplates} templates, ${summary.restoredQuotes} FCL quotes, ${summary.simulationRunsAvailable} simulation runs.`,
      });
    } catch (err: any) {
      setNotice({
        kind: 'error',
        message: err?.message || 'Failed to restore SQLite .db backup.',
      });
      setPendingRestoreFile(null);
    } finally {
      setIsImporting(false);
    }
  };

  const handleResetMirror = async () => {
    setConfirmReset(false);
    setNotice(null);
    try {
      await resetSqliteBackupMirror();
      setQueryResult(null);
      setNotice({
        kind: 'success',
        message: 'Local SQLite mirror reset. Active models remain untouched until your next snapshot.',
      });
    } catch (err: any) {
      setNotice({
        kind: 'error',
        message: err?.message || 'Failed to reset SQLite mirror.',
      });
    }
  };

  const handleRunSql = async (overrideSql?: string) => {
    const query = overrideSql ?? sqlInput;
    setIsQueryRunning(true);
    setQueryError(null);
    try {
      const result = await runReadOnlySqlQuery(query);
      setQueryResult(result);
    } catch (err: any) {
      setQueryResult(null);
      setQueryError(err?.message || 'SQL query execution failed.');
    } finally {
      setIsQueryRunning(false);
    }
  };

  const tableCards = stats
    ? [
        { label: 'Model Versions', count: stats.tables.model_versions },
        { label: 'Simulation Runs', count: stats.tables.simulation_runs },
        { label: 'Customer Quotes', count: stats.tables.freight_quotes || 0 },
        { label: 'Active Shipments', count: stats.tables.active_shipments || 0 },
        { label: 'FCL Quotes', count: stats.tables.fcl_quotes },
        { label: 'Templates', count: stats.tables.templates },
        { label: 'Resources', count: stats.tables.logistics_resources },
        { label: 'Audit Events', count: stats.tables.audit_events },
      ]
    : [];

  return (
    <div
      id="sqlite-wasm-backup-panel"
      className="p-4 bg-gradient-to-br from-slate-50 to-indigo-50/40 dark:from-gray-800/70 dark:to-indigo-950/20 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                In-Browser SQLite 3 WASM Backup (.db)
              </h3>
              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70">
                Zero Cost · Local
              </span>
              {stats && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${
                    stats.integrityOk
                      ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{stats.integrityOk ? 'PRAGMA OK' : 'Check Failed'}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
              Self-contained relational SQLite database persisted in IndexedDB. Export or restore a portable{' '}
              <code className="font-mono text-[10px] px-1 py-0.5 rounded bg-white/80 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                .db
              </code>{' '}
              file anytime with zero backend dependencies.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 font-mono bg-white/90 dark:bg-gray-900/80 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700">
          <HardDrive className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>{stats ? formatUploadBytes(stats.sizeBytes) : isLoading ? 'Loading…' : '—'}</span>
        </div>
      </div>

      {/* Automatic Store Mirror Toggle */}
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white/80 dark:bg-gray-900/70 border border-indigo-100 dark:border-indigo-900/50">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-gray-800 dark:text-gray-200">
            Auto-Mirror Workspace Store to SQLite WASM
          </div>
          <div className="text-[10px] text-gray-500 dark:text-gray-400">
            Automatically backs up model saves, templates, resources, and workspace metadata into local SQLite with automatic fallback recovery.
          </div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer shrink-0">
          <input
            id="sqlite-auto-backup-toggle"
            type="checkbox"
            checked={sqliteAutoBackupEnabled}
            onChange={(e) => setSqliteAutoBackupEnabled(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-600"></div>
        </label>
      </div>

      {/* Primary Action Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          id="sqlite-sync-now-btn"
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={isSyncing || isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-300 dark:border-gray-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Snapshotting…' : 'Snapshot Workspace'}</span>
        </button>

        <button
          id="sqlite-export-db-btn"
          type="button"
          onClick={() => void handleExportDb()}
          disabled={isExporting || isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isExporting ? 'Building .db…' : 'Download .db Backup'}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".db,.sqlite,.sqlite3"
          onChange={handleFileSelected}
          className="hidden"
        />
        <button
          id="sqlite-import-db-btn"
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isImporting || isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{isImporting ? 'Restoring…' : 'Restore .db File'}</span>
        </button>

        <button
          id="sqlite-toggle-inspector-btn"
          type="button"
          onClick={() => setShowInspector((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 text-xs font-semibold transition-colors cursor-pointer ml-auto"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>SQL Explorer</span>
          {showInspector ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {/* Inline Restore Confirmation */}
      {pendingRestoreFile && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="text-amber-900 dark:text-amber-200">
            <span className="font-semibold">Restore "{pendingRestoreFile.name}"</span> (
            {formatUploadBytes(pendingRestoreFile.size)})? This validates SQLite integrity and hydrates saved models,
            templates, FCL quotes, and simulation runs.
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleConfirmRestore()}
              disabled={isImporting}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] disabled:opacity-50 cursor-pointer"
            >
              {isImporting ? 'Restoring…' : 'Confirm Restore'}
            </button>
            <button
              type="button"
              onClick={() => setPendingRestoreFile(null)}
              disabled={isImporting}
              className="px-2.5 py-1 rounded-md bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 font-medium text-[11px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Status Notice */}
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[11px] ${
            notice.kind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {notice.kind === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* Relational Table Metrics Grid */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {tableCards.map((item) => (
            <div
              key={item.label}
              className="px-2.5 py-2 rounded-lg bg-white dark:bg-gray-900/80 border border-gray-200/90 dark:border-gray-700/80"
            >
              <div className="text-[10px] font-medium text-gray-500 dark:text-gray-400 truncate">
                {item.label}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums text-gray-900 dark:text-white mt-0.5">
                {item.count}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recent Simulation Runs Relational Preview */}
      {stats && stats.recentSimulations.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Logged Simulation Runs ({stats.tables.simulation_runs})</span>
            </span>
            <span className="text-[10px] text-gray-500 dark:text-gray-400">
              Auto-recorded from Monte Carlo Worker
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/80">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-gray-50 dark:bg-gray-800/80 text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400 sticky top-0">
                <tr>
                  <th className="px-2.5 py-1.5 font-semibold">Run Time</th>
                  <th className="px-2.5 py-1.5 font-semibold">Lane / Priority</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">P50 / P90</th>
                  <th className="px-2.5 py-1.5 font-semibold text-right">SLA Risk</th>
                  <th className="px-2.5 py-1.5 font-semibold">Top Driver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {stats.recentSimulations.slice(0, 6).map((run) => (
                  <tr key={run.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40">
                    <td className="px-2.5 py-1.5 font-mono text-[10px] text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {new Date(run.created_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-2.5 py-1.5 text-gray-800 dark:text-gray-200 whitespace-nowrap">
                      {run.destination} · {run.priority} ({run.fcl_volume} FCL)
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-right text-gray-800 dark:text-gray-200 whitespace-nowrap">
                      {run.p50_days.toFixed(1)}d / {run.p90_days.toFixed(1)}d
                    </td>
                    <td
                      className={`px-2.5 py-1.5 font-mono font-semibold text-right whitespace-nowrap ${
                        run.risk_percentage >= 25
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {run.risk_percentage.toFixed(1)}%
                    </td>
                    <td className="px-2.5 py-1.5 text-gray-600 dark:text-gray-400 truncate max-w-[160px]">
                      {run.top_bottleneck}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collapsible Read-Only SQL Explorer */}
      {showInspector && (
        <div className="pt-3 border-t border-indigo-200/70 dark:border-indigo-900/60 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200">
              Read-Only SQLite Inspector (SELECT / PRAGMA)
            </span>
            <div className="flex flex-wrap gap-1">
              {PRESET_QUERIES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSqlInput(preset.sql);
                    void handleRunSql(preset.sql);
                  }}
                  className="px-2 py-0.5 text-[10px] font-medium rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <textarea
              value={sqlInput}
              onChange={(e) => setSqlInput(e.target.value)}
              rows={3}
              spellCheck={false}
              className="w-full font-mono text-[11px] p-2.5 rounded-lg bg-slate-950 text-emerald-300 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
              placeholder="SELECT * FROM model_versions LIMIT 10;"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] text-gray-500 dark:text-gray-400">
                {queryResult
                  ? `${queryResult.rowCount} row${queryResult.rowCount === 1 ? '' : 's'} returned in ${queryResult.durationMs} ms${queryResult.truncated ? ' (capped at 100)' : ''}`
                  : 'Queries execute locally in WebAssembly with zero network requests.'}
              </div>
              <button
                id="sqlite-run-query-btn"
                type="button"
                onClick={() => void handleRunSql()}
                disabled={isQueryRunning}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>{isQueryRunning ? 'Running…' : 'Run Query'}</span>
              </button>
            </div>
          </div>

          {queryError && (
            <div className="px-2.5 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-mono">
              {queryError}
            </div>
          )}

          {queryResult && (
            <div className="max-h-48 overflow-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
              {queryResult.columns.length === 0 ? (
                <div className="p-3 text-[11px] text-gray-500 italic">
                  Query executed with 0 rows returned.
                </div>
              ) : (
                <table className="w-full text-left text-[11px] font-mono border-collapse">
                  <thead className="bg-gray-100 dark:bg-gray-800 text-[10px] text-gray-600 dark:text-gray-300 sticky top-0">
                    <tr>
                      {queryResult.columns.map((col) => (
                        <th key={col} className="px-2.5 py-1.5 border-b border-gray-200 dark:border-gray-700 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {queryResult.rows.map((row, rowIdx) => (
                      <tr key={rowIdx} className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30">
                        {row.map((cell, cellIdx) => (
                          <td
                            key={cellIdx}
                            className="px-2.5 py-1 text-gray-800 dark:text-gray-200 whitespace-nowrap max-w-[220px] truncate"
                            title={cell === null ? 'NULL' : String(cell)}
                          >
                            {cell === null ? (
                              <span className="text-gray-400 italic">NULL</span>
                            ) : (
                              String(cell)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {/* Centralized Local Settings & Draft Backup */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/60 dark:border-indigo-900/50">
        <div className="text-[11px] text-gray-600 dark:text-gray-300">
          <span className="font-semibold">Local Settings &amp; Drafts</span>{' '}
          <span className="text-gray-500 dark:text-gray-400">
            ({localStorageSummary.presentKeys}/{localStorageSummary.totalRegisteredKeys} keys ·{' '}
            {formatUploadBytes(localStorageSummary.totalBytes)})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={localSettingsInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportLocalSettings(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportLocalSettings}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-gray-900 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => localSettingsInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            <span>Restore JSON</span>
          </button>
        </div>
      </div>

      {/* Footer Meta & Reset Control */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/60 dark:border-indigo-900/50 text-[10px] text-gray-500 dark:text-gray-400">
        <span>
          Last snapshot:{' '}
          <strong className="text-gray-700 dark:text-gray-200">
            {stats?.lastSyncedAt
              ? new Date(stats.lastSyncedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : 'Not snapshotted yet'}
          </strong>
        </span>

        {confirmReset ? (
          <div className="flex items-center gap-1.5">
            <span className="text-rose-600 dark:text-rose-400 font-medium">Reset local .db mirror?</span>
            <button
              type="button"
              onClick={() => void handleResetMirror()}
              className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-2 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1 text-gray-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Reset .db Mirror</span>
          </button>
        )}
      </div>
    </div>
  );
}
