import {
  exportSqliteDatabaseFile,
  getSqliteBackupStats,
  importSqliteDatabaseFile,
  recordSimulationRunToSqlite,
  resetSqliteMirror,
  syncWorkspaceToSqlite,
} from '../../lib/sqlitePersistence';
import { runWithoutPersisting } from '../workspacePersistence';
import type { SqliteBackupSlice, WorkspaceSliceCreator } from './types';

export const createSqliteBackupSlice: WorkspaceSliceCreator<SqliteBackupSlice> = (set, get) => {
  const setTransient = (partial: Partial<SqliteBackupSlice>) => {
    runWithoutPersisting(() => {
      set(partial);
    });
  };

  return {
    sqliteAutoBackupEnabled: true,
    sqliteBackupStatus: 'idle',
    sqliteLastError: null,
    sqliteStats: null,

    setSqliteAutoBackupEnabled: (enabled: boolean) => {
      set({ sqliteAutoBackupEnabled: enabled });
      if (enabled) {
        void get().syncWorkspaceBackupToSqlite('auto_backup_enabled');
      }
    },

    refreshSqliteBackupStats: async (autoSyncIfEmpty = false) => {
      setTransient({ sqliteBackupStatus: 'initializing', sqliteLastError: null });
      try {
        let stats = await getSqliteBackupStats();
        if (
          autoSyncIfEmpty &&
          stats.tables.model_versions === 0 &&
          stats.tables.fcl_quotes === 0
        ) {
          const state = get();
          await syncWorkspaceToSqlite('initial_hydrate', {
            bpmnVersions: state.bpmnVersions,
            dmnVersions: state.dmnVersions,
            formVersions: state.formVersions,
            templates: state.templates,
            logisticsResources: state.logisticsResources,
            modelMetadata: state.modelMetadata,
            diagramTags: state.diagramTags,
            lastModified: state.lastModified,
          });
          stats = await getSqliteBackupStats();
        }
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return stats;
      } catch (err: any) {
        const message = err?.message || 'Failed to initialize in-browser SQLite WASM database.';
        setTransient({ sqliteBackupStatus: 'error', sqliteLastError: message });
        return null;
      }
    },

    syncWorkspaceBackupToSqlite: async (reason = 'manual_sync') => {
      setTransient({ sqliteBackupStatus: 'syncing', sqliteLastError: null });
      try {
        const state = get();
        const summary = await syncWorkspaceToSqlite(reason, {
          bpmnVersions: state.bpmnVersions,
          dmnVersions: state.dmnVersions,
          formVersions: state.formVersions,
          templates: state.templates,
          logisticsResources: state.logisticsResources,
          modelMetadata: state.modelMetadata,
          diagramTags: state.diagramTags,
          lastModified: state.lastModified,
        });
        const stats = await getSqliteBackupStats();
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return summary;
      } catch (err: any) {
        const message = err?.message || 'Failed to mirror workspace into SQLite WASM.';
        setTransient({ sqliteBackupStatus: 'error', sqliteLastError: message });
        return null;
      }
    },

    recordSimulationRun: async (input) => {
      try {
        const recorded = await recordSimulationRunToSqlite(input);
        const stats = await getSqliteBackupStats();
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return recorded;
      } catch (err: any) {
        const message = err?.message || 'Failed to record simulation run in SQLite WASM.';
        setTransient({ sqliteLastError: message });
        return null;
      }
    },

    exportSqliteBackupFile: async (projectSlug?: string) => {
      setTransient({ sqliteBackupStatus: 'syncing', sqliteLastError: null });
      try {
        const res = await exportSqliteDatabaseFile({
          syncBeforeExport: true,
          projectSlug,
        });
        const stats = await getSqliteBackupStats();
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return res;
      } catch (err: any) {
        const message = err?.message || 'Failed to export SQLite .db backup.';
        setTransient({ sqliteBackupStatus: 'error', sqliteLastError: message });
        throw err;
      }
    },

    importSqliteBackupFile: async (file: File) => {
      setTransient({ sqliteBackupStatus: 'syncing', sqliteLastError: null });
      try {
        const summary = await importSqliteDatabaseFile(file);
        const stats = await getSqliteBackupStats();
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return summary;
      } catch (err: any) {
        const message = err?.message || 'Failed to restore SQLite .db backup.';
        setTransient({ sqliteBackupStatus: 'error', sqliteLastError: message });
        throw err;
      }
    },

    resetSqliteBackupMirror: async () => {
      setTransient({ sqliteBackupStatus: 'syncing', sqliteLastError: null });
      try {
        const stats = await resetSqliteMirror();
        setTransient({ sqliteStats: stats, sqliteBackupStatus: 'ready', sqliteLastError: null });
        return stats;
      } catch (err: any) {
        const message = err?.message || 'Failed to reset SQLite WASM mirror.';
        setTransient({ sqliteBackupStatus: 'error', sqliteLastError: message });
        return null;
      }
    },
  };
};
