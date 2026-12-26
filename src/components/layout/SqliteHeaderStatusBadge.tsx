import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Database, Loader2, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { formatUploadBytes } from '../../lib/uploadSanitizer';

function formatRelativeTime(timestamp: number | null, nowMs: number): string {
  if (!timestamp) return 'Not synced';
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 8) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatClockTime(timestamp: number | null): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function SqliteHeaderStatusBadge() {
  const stats = useWorkspaceStore((state) => state.sqliteStats);
  const status = useWorkspaceStore((state) => state.sqliteBackupStatus);
  const lastError = useWorkspaceStore((state) => state.sqliteLastError);
  const autoBackupEnabled = useWorkspaceStore((state) => state.sqliteAutoBackupEnabled);
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode);
  const refreshSqliteBackupStats = useWorkspaceStore((state) => state.refreshSqliteBackupStats);
  const openSettingsAt = useWorkspaceStore((state) => state.openSettingsAt);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [justSyncedFlash, setJustSyncedFlash] = useState(false);
  const prevSyncedAtRef = useRef<number | null>(null);

  // Hydrate initial SQLite WASM snapshot stats in background and live-refresh when quotes/shipments mutate
  useEffect(() => {
    if (!stats && status === 'idle') {
      void refreshSqliteBackupStats(true);
    }
  }, [stats, status, refreshSqliteBackupStats]);

  useEffect(() => {
    const handleSqliteMutation = () => {
      void refreshSqliteBackupStats(false);
    };
    window.addEventListener('sqlite-data-updated', handleSqliteMutation);
    return () => window.removeEventListener('sqlite-data-updated', handleSqliteMutation);
  }, [refreshSqliteBackupStats]);

  // Real-time relative timestamp ticker
  useEffect(() => {
    if (!stats?.lastSyncedAt) return;
    setNowMs(Date.now());
    const intervalMs = lowPowerMode ? 30000 : 10000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [stats?.lastSyncedAt, lowPowerMode]);

  // Trigger a brief animated confirmation pulse whenever a fresh SQLite snapshot completes
  useEffect(() => {
    const syncedAt = stats?.lastSyncedAt ?? null;
    if (syncedAt && prevSyncedAtRef.current !== null && syncedAt > prevSyncedAtRef.current) {
      setJustSyncedFlash(true);
      setNowMs(Date.now());
      const timer = window.setTimeout(() => setJustSyncedFlash(false), 1800);
      prevSyncedAtRef.current = syncedAt;
      return () => window.clearTimeout(timer);
    }
    if (syncedAt !== null) {
      prevSyncedAtRef.current = syncedAt;
    }
  }, [stats?.lastSyncedAt]);

  const totalRecords = useMemo(() => {
    if (!stats?.tables) return 0;
    return (
      stats.tables.model_versions +
      stats.tables.templates +
      stats.tables.simulation_runs +
      stats.tables.fcl_quotes +
      (stats.tables.freight_quotes || 0) +
      (stats.tables.active_shipments || 0) +
      stats.tables.logistics_resources +
      stats.tables.audit_events
    );
  }, [stats]);

  const isBusy = status === 'syncing' || status === 'initializing';
  const isError = status === 'error';
  const lastSyncedAt = stats?.lastSyncedAt ?? null;
  const relativeLabel = formatRelativeTime(lastSyncedAt, nowMs);
  const exactClock = formatClockTime(lastSyncedAt);

  const toneClasses = isError
    ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 focus-visible:ring-rose-500'
    : isBusy
      ? 'border-indigo-300 dark:border-indigo-700/80 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 focus-visible:ring-indigo-500'
      : !autoBackupEnabled
        ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 focus-visible:ring-amber-500'
        : justSyncedFlash
          ? 'border-emerald-400 dark:border-emerald-500 bg-emerald-100/90 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 shadow-sm ring-2 ring-emerald-400/35 focus-visible:ring-emerald-500'
          : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 focus-visible:ring-emerald-500';

  const statusTooltip = isError
    ? `SQLite WASM Backup Error: ${lastError || 'Unknown error'} — Click to inspect`
    : stats
      ? `SQLite 3 WASM (.db) · ${totalRecords} records (${formatUploadBytes(stats.sizeBytes)}) · Last snapshot ${exactClock} (${relativeLabel}) · Click to export, restore, or query`
      : 'In-Browser SQLite WASM Relational Backup (.db Export / Restore / SQL Inspector)';

  return (
    <div className="relative group">
      <motion.button
        id="header-sqlite-backup-button"
        type="button"
        onClick={() => openSettingsAt('storage')}
        animate={
          !lowPowerMode && justSyncedFlash
            ? { scale: [1, 1.035, 1] }
            : { scale: 1 }
        }
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className={`flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${toneClasses}`}
        title={statusTooltip}
        aria-label={statusTooltip}
      >
        {/* Live status dot + DB icon */}
        <span className="relative flex items-center justify-center shrink-0">
          {isBusy ? (
            <Loader2 className={`w-3.5 h-3.5 ${!lowPowerMode ? 'animate-spin' : ''}`} />
          ) : isError ? (
            <AlertCircle className="w-3.5 h-3.5" />
          ) : (
            <Database className="w-3.5 h-3.5" />
          )}
          {!isBusy && !isError && (
            <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
              {!lowPowerMode && autoBackupEnabled && (
                <span
                  className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    justSyncedFlash
                      ? 'animate-ping bg-emerald-400'
                      : 'animate-pulse bg-emerald-400/70'
                  }`}
                />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  autoBackupEnabled ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </span>
          )}
        </span>

        {/* Real-time snapshot timestamp + animated record count */}
        <div className="hidden lg:flex items-center gap-1.5 leading-none">
          <span className="font-semibold tracking-tight whitespace-nowrap">
            {isBusy ? 'Syncing…' : isError ? 'SQLite Err' : 'SQLite'}
          </span>

          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={stats ? `rec-${totalRecords}` : 'rec-init'}
              initial={lowPowerMode ? false : { opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={lowPowerMode ? undefined : { opacity: 0, y: 5 }}
              transition={{ duration: 0.2 }}
              className="font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/80 dark:bg-gray-900/75 border border-current/15 whitespace-nowrap"
            >
              {stats ? `${totalRecords} rec` : '…'}
            </motion.span>
          </AnimatePresence>

          <span
            className="hidden xl:inline font-mono text-[10px] opacity-85 tabular-nums whitespace-nowrap"
            data-testid="header-sqlite-timestamp"
          >
            {lastSyncedAt ? exactClock : relativeLabel}
          </span>
        </div>
      </motion.button>

      {/* Live Relational Snapshot Hover Popover */}
      <div className="absolute right-0 mt-1.5 w-68 p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-xl z-50 opacity-0 invisible translate-y-1 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-150 pointer-events-none">
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="text-[11px] font-bold text-gray-900 dark:text-white">
              SQLite 3 WASM Snapshot
            </span>
          </div>
          {stats?.integrityOk ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70">
              <ShieldCheck className="w-2.5 h-2.5" />
              OK
            </span>
          ) : (
            <span className="text-[9px] font-mono text-gray-400">
              {isBusy ? 'Syncing' : 'Local'}
            </span>
          )}
        </div>

        <div className="space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between text-gray-600 dark:text-gray-400">
            <span>Last Snapshot</span>
            <span className="font-mono font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
              {lastSyncedAt ? `${exactClock} (${relativeLabel})` : 'Not synced yet'}
            </span>
          </div>
          <div className="flex items-center justify-between text-gray-600 dark:text-gray-400">
            <span>Total Records</span>
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {totalRecords} rows{stats ? ` · ${formatUploadBytes(stats.sizeBytes)}` : ''}
            </span>
          </div>
        </div>

        {stats && (
          <div className="grid grid-cols-4 gap-1.5 mt-2.5 pt-2 border-t border-gray-100 dark:border-gray-800 text-center">
            <div className="px-1 py-1 rounded bg-gray-50 dark:bg-gray-800/80">
              <div className="text-[9px] text-gray-500 dark:text-gray-400">Models</div>
              <div className="font-mono text-[11px] font-bold text-gray-900 dark:text-white tabular-nums">
                {stats.tables.model_versions}
              </div>
            </div>
            <div className="px-1 py-1 rounded bg-gray-50 dark:bg-gray-800/80">
              <div className="text-[9px] text-gray-500 dark:text-gray-400">Runs</div>
              <div className="font-mono text-[11px] font-bold text-gray-900 dark:text-white tabular-nums">
                {stats.tables.simulation_runs}
              </div>
            </div>
            <div className="px-1 py-1 rounded bg-gray-50 dark:bg-gray-800/80">
              <div className="text-[9px] text-gray-500 dark:text-gray-400">Quotes</div>
              <div className="font-mono text-[11px] font-bold text-gray-900 dark:text-white tabular-nums">
                {(stats.tables.freight_quotes || 0) + stats.tables.fcl_quotes}
              </div>
            </div>
            <div className="px-1 py-1 rounded bg-gray-50 dark:bg-gray-800/80">
              <div className="text-[9px] text-gray-500 dark:text-gray-400">Shipments</div>
              <div className="font-mono text-[11px] font-bold text-gray-900 dark:text-white tabular-nums">
                {stats.tables.active_shipments || 0}
              </div>
            </div>
          </div>
        )}

        <div className="mt-2 pt-1.5 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            {autoBackupEnabled ? 'Auto-mirror active' : 'Auto-mirror paused'}
          </span>
          <span className="font-medium text-indigo-600 dark:text-indigo-400">
            Click for .db tools
          </span>
        </div>
      </div>
    </div>
  );
}
