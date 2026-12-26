import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Settings, 
  Clock, 
  Zap, 
  Database, 
  BatteryCharging, 
  Check, 
  Loader2, 
  Info,
  Sliders,
  Sparkles,
  Grid,
  ShieldAlert,
  History,
  Trash2,
  Download,
  FileSpreadsheet,
  Globe
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import {
  exportAutoPruneAuditLogCsv,
  exportAutoPruneAuditLogJson,
  type AutoPruneTimeRangeFilter,
} from '../../lib/storageDiagnostics';
import {
  SUPPORTED_LOCALES,
  loadLocalePreferences,
  saveLocalePreferences,
  formatLocalizedDateTime,
  formatLocalizedCurrency,
  type LocalePreferences,
  type SupportedLocaleId,
  type DateStylePreference,
} from '../../lib/localeFormatter';
import StorageQuotaPanel from './StorageQuotaPanel';
import WorkspaceSyncPanel from './WorkspaceSyncPanel';
import SqliteBackupPanel from './SqliteBackupPanel';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSection?: 'autosave' | 'general' | 'storage';
}

const INTERVAL_PRESETS = [
  { value: 15, label: '15 sec', desc: 'High frequency (Active drafting)' },
  { value: 30, label: '30 sec', desc: 'Standard (Recommended balance)' },
  { value: 60, label: '1 min', desc: 'Moderate (Standard projects)' },
  { value: 120, label: '2 min', desc: 'Conservative (Long sessions)' },
  { value: 300, label: '5 min', desc: 'Low frequency (Lightweight)' }
];

const REALTIME_DELAY_PRESETS = [
  { value: 800, label: '0.8s', desc: 'Fastest (Instantaneous)' },
  { value: 1200, label: '1.2s', desc: 'Balanced (Default)' },
  { value: 2000, label: '2.0s', desc: 'Gentle (Reduced writes)' }
];

export default function SettingsModal({ isOpen, onClose, defaultSection = 'autosave' }: SettingsModalProps) {
  const autoSaveEnabled = useWorkspaceStore(state => state.autoSaveEnabled);
  const setAutoSaveEnabled = useWorkspaceStore(state => state.setAutoSaveEnabled);
  const autoSaveMode = useWorkspaceStore(state => state.autoSaveMode);
  const setAutoSaveMode = useWorkspaceStore(state => state.setAutoSaveMode);
  const autoSaveInterval = useWorkspaceStore(state => state.autoSaveInterval);
  const setAutoSaveInterval = useWorkspaceStore(state => state.setAutoSaveInterval);
  const autoSaveRealtimeDelay = useWorkspaceStore(state => state.autoSaveRealtimeDelay);
  const setAutoSaveRealtimeDelay = useWorkspaceStore(state => state.setAutoSaveRealtimeDelay);

  const syncStatus = useWorkspaceStore(state => state.syncStatus);
  const isAutoSaving = useWorkspaceStore(state => state.isAutoSaving);
  const lastModified = useWorkspaceStore(state => state.lastModified);
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);
  const setLowPowerMode = useWorkspaceStore(state => state.setLowPowerMode);
  const snapToGrid = useWorkspaceStore(state => state.snapToGrid);
  const setSnapToGrid = useWorkspaceStore(state => state.setSnapToGrid);
  const historyPruneLimit = useWorkspaceStore(state => state.historyPruneLimit);
  const setHistoryPruneLimit = useWorkspaceStore(state => state.setHistoryPruneLimit);
  const pruneProtectedTags = useWorkspaceStore(state => state.pruneProtectedTags);
  const setPruneProtectedTags = useWorkspaceStore(state => state.setPruneProtectedTags);
  const autoPruneOnHighStorage = useWorkspaceStore(state => state.autoPruneOnHighStorage);
  const setAutoPruneOnHighStorage = useWorkspaceStore(state => state.setAutoPruneOnHighStorage);
  const autoPruneThresholdPercent = useWorkspaceStore(state => state.autoPruneThresholdPercent);
  const setAutoPruneThresholdPercent = useWorkspaceStore(state => state.setAutoPruneThresholdPercent);
  const autoPruneKeepLatestPerTab = useWorkspaceStore(state => state.autoPruneKeepLatestPerTab);
  const setAutoPruneKeepLatestPerTab = useWorkspaceStore(state => state.setAutoPruneKeepLatestPerTab);
  const autoPruneLog = useWorkspaceStore(state => state.autoPruneLog);
  const clearAutoPruneLog = useWorkspaceStore(state => state.clearAutoPruneLog);
  const warnOnUnsavedUnload = useWorkspaceStore(state => state.warnOnUnsavedUnload);
  const setWarnOnUnsavedUnload = useWorkspaceStore(state => state.setWarnOnUnsavedUnload);

  const [activeSection, setActiveSection] = useState<'autosave' | 'general' | 'storage'>(defaultSection);
  const [isExportingAuditLog, setIsExportingAuditLog] = useState(false);
  const [auditExportNotice, setAuditExportNotice] = useState<string | null>(null);
  const [autoPruneTimeFilter, setAutoPruneTimeFilter] = useState<AutoPruneTimeRangeFilter>('all');
  const [localePrefs, setLocalePrefs] = useState<LocalePreferences>(() => loadLocalePreferences());

  const updateLocalePrefs = (patch: Partial<LocalePreferences>) => {
    setLocalePrefs((prev) => {
      const next: LocalePreferences = { ...prev, ...patch };
      saveLocalePreferences(next);
      return next;
    });
  };

  const { filteredAutoPruneLog, autoPruneCounts } = useMemo(() => {
    const now = new Date();
    const startOfTodayMs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;

    let todayCount = 0;
    let last7DaysCount = 0;
    for (const entry of autoPruneLog) {
      if (entry.timestamp >= startOfTodayMs) todayCount++;
      if (entry.timestamp >= sevenDaysAgoMs) last7DaysCount++;
    }

    const filtered =
      autoPruneTimeFilter === 'today'
        ? autoPruneLog.filter((entry) => entry.timestamp >= startOfTodayMs)
        : autoPruneTimeFilter === '7d'
        ? autoPruneLog.filter((entry) => entry.timestamp >= sevenDaysAgoMs)
        : autoPruneLog;

    return {
      filteredAutoPruneLog: filtered,
      autoPruneCounts: {
        all: autoPruneLog.length,
        today: todayCount,
        '7d': last7DaysCount,
      },
    };
  }, [autoPruneLog, autoPruneTimeFilter]);

  useEffect(() => {
    if (!auditExportNotice) return;
    const timer = setTimeout(() => setAuditExportNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [auditExportNotice]);

  const handleExportAutoPruneAuditLog = async () => {
    if (isExportingAuditLog) return;
    setIsExportingAuditLog(true);
    try {
      const { fileName } = await exportAutoPruneAuditLogJson({
        protectTagged: pruneProtectedTags,
        entries: filteredAutoPruneLog,
        timeRange: autoPruneTimeFilter,
      });
      setAuditExportNotice(`Exported ${fileName}`);
    } catch (err) {
      console.error('Failed to export auto-prune audit log:', err);
      setAuditExportNotice('Failed to export audit log JSON.');
    } finally {
      setIsExportingAuditLog(false);
    }
  };

  const handleExportAutoPruneAuditCsv = () => {
    try {
      const { fileName } = exportAutoPruneAuditLogCsv({
        entries: filteredAutoPruneLog,
        timeRange: autoPruneTimeFilter,
      });
      setAuditExportNotice(`Exported ${fileName}`);
    } catch (err) {
      console.error('Failed to export auto-prune audit log CSV:', err);
      setAuditExportNotice('Failed to export audit log CSV.');
    }
  };

  useEffect(() => {
    if (isOpen) {
      setActiveSection(defaultSection);
    }
  }, [isOpen, defaultSection]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div 
      id="settings-modal-backdrop" 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div 
        id="settings-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/70 dark:bg-gray-850">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 id="settings-modal-title" className="text-base font-bold text-gray-900 dark:text-white">
                Workspace & Auto-Save Settings
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Configure auto-save intervals, persistence strategy, and storage behavior
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Live Sync Badge */}
            <div 
              id="settings-sync-live-pill"
              className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                isAutoSaving
                  ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
              }`}
            >
              {isAutoSaving ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Syncing...</span>
                </>
              ) : (
                <>
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>All Saved</span>
                </>
              )}
            </div>

            <button 
              id="close-settings-modal-button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              aria-label="Close settings"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex border-b border-gray-200 dark:border-gray-800 px-6 bg-white dark:bg-gray-900">
          <button
            id="tab-settings-autosave"
            type="button"
            onClick={() => setActiveSection('autosave')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeSection === 'autosave'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Auto-Save Intervals & Strategy</span>
          </button>
          <button
            id="tab-settings-storage"
            type="button"
            onClick={() => setActiveSection('storage')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeSection === 'storage'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Storage & Retention</span>
          </button>
          <button
            id="tab-settings-general"
            type="button"
            onClick={() => setActiveSection('general')}
            className={`py-3 px-4 text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeSection === 'general'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Performance & Preferences</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">

          {activeSection === 'autosave' && (
            <div className="space-y-6">
              {/* Master Auto-save Toggle */}
              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      Enable Auto-Save
                    </span>
                    {autoSaveEnabled ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 rounded-full">
                        Active
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 rounded-full">
                        Paused
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Automatically persist changes and create version snapshots to offline IndexedDB storage.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    id="master-autosave-toggle"
                    type="checkbox" 
                    checked={autoSaveEnabled} 
                    onChange={e => setAutoSaveEnabled(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-600"></div>
                </label>
              </div>

              {/* Strategy Selector Toggle: Real-time vs Periodic */}
              <div className={`space-y-3 transition-opacity ${!autoSaveEnabled ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider block">
                      Auto-Save Mode & Cadence
                    </label>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Choose between instantaneous real-time sync or batched periodic background saving
                    </p>
                  </div>
                </div>

                {/* Segmented Control / Card Toggle */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {/* Option 1: Real-time Mode */}
                  <button
                    id="autosave-mode-realtime-button"
                    type="button"
                    onClick={() => setAutoSaveMode('realtime')}
                    className={`p-4 rounded-xl border-2 text-left transition-all relative flex flex-col justify-between ${
                      autoSaveMode === 'realtime'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs'
                        : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 bg-white dark:bg-gray-850'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`p-2 rounded-lg ${
                          autoSaveMode === 'realtime' 
                            ? 'bg-indigo-600 text-white' 
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                        }`}>
                          <Zap className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                            Real-Time Saving
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            Instantaneous trigger
                          </div>
                        </div>
                      </div>
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        autoSaveMode === 'realtime' 
                          ? 'border-indigo-600 bg-indigo-600 text-white' 
                          : 'border-gray-300 dark:border-gray-600'
                      }`}>
                        {autoSaveMode === 'realtime' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                    </div>

                    <p className="mt-3 text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                      Saves immediately after you stop editing (with a fast debounce buffer). Ensures no keystroke is lost during intensive modeling.
                    </p>
                  </button>

                  {/* Option 2: Periodic Mode */}
                  <button
                    id="autosave-mode-periodic-button"
                    type="button"
                    onClick={() => setAutoSaveMode('periodic')}
                    className={`p-4 rounded-xl border-2 text-left transition-all relative flex flex-col justify-between ${
                      autoSaveMode === 'periodic'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs'
                        : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 bg-white dark:bg-gray-850'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`p-2 rounded-lg ${
                          autoSaveMode === 'periodic' 
                            ? 'bg-indigo-600 text-white' 
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                        }`}>
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                            Periodic Background
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            Interval batching
                          </div>
                        </div>
                      </div>
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        autoSaveMode === 'periodic' 
                          ? 'border-indigo-600 bg-indigo-600 text-white' 
                          : 'border-gray-300 dark:border-gray-600'
                      }`}>
                        {autoSaveMode === 'periodic' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                    </div>

                    <p className="mt-3 text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                      Batches diagram modifications and persists in background at steady intervals. Minimizes local I/O and keeps version lists clean.
                    </p>
                  </button>
                </div>
              </div>

              {/* Sub-configuration for Periodic Interval */}
              {autoSaveMode === 'periodic' && (
                <div className={`p-4 bg-indigo-50/40 dark:bg-gray-800/40 rounded-xl border border-indigo-100 dark:border-gray-800 space-y-3 transition-opacity ${!autoSaveEnabled ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <label htmlFor="periodic-interval-select" className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Background Interval Frequency</span>
                      </label>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        How often the engine saves your work in the background during active sessions
                      </p>
                    </div>

                    <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-100/70 dark:bg-indigo-950 px-2 py-0.5 rounded">
                      Every {autoSaveInterval >= 60 ? `${autoSaveInterval / 60}m` : `${autoSaveInterval}s`}
                    </span>
                  </div>

                  {/* Preset Pills */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {INTERVAL_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        id={`interval-preset-${preset.value}s-button`}
                        type="button"
                        onClick={() => setAutoSaveInterval(preset.value)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 border ${
                          autoSaveInterval === preset.value
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-750'
                        }`}
                        title={preset.desc}
                      >
                        {autoSaveInterval === preset.value && <Check className="w-3 h-3" />}
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      Selected Cadence:
                    </span>
                    <span className="text-[11px] text-gray-700 dark:text-gray-300 font-medium">
                      {INTERVAL_PRESETS.find(p => p.value === autoSaveInterval)?.desc || `${autoSaveInterval} seconds`}
                    </span>
                  </div>
                </div>
              )}

              {/* Sub-configuration for Real-time Debounce Buffer */}
              {autoSaveMode === 'realtime' && (
                <div className={`p-4 bg-indigo-50/40 dark:bg-gray-800/40 rounded-xl border border-indigo-100 dark:border-gray-800 space-y-3 transition-opacity ${!autoSaveEnabled ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>Real-Time Inactivity Debounce</span>
                      </label>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        Wait time after your last mouse release or keystroke before triggering the save
                      </p>
                    </div>

                    <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-100/70 dark:bg-indigo-950 px-2 py-0.5 rounded">
                      {(autoSaveRealtimeDelay / 1000).toFixed(1)}s delay
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {REALTIME_DELAY_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        id={`realtime-delay-${preset.value}ms-button`}
                        type="button"
                        onClick={() => setAutoSaveRealtimeDelay(preset.value)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 border ${
                          autoSaveRealtimeDelay === preset.value
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-750'
                        }`}
                        title={preset.desc}
                      >
                        {autoSaveRealtimeDelay === preset.value && <Check className="w-3 h-3" />}
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Unsaved-Changes Browser Close Navigation Guard */}
              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                      Warn Before Closing Browser with Unsaved Edits
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Show a native browser confirmation dialog when closing or refreshing the tab while BPMN, DMN, or Form diagrams have un-snapshotted changes.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    id="settings-warn-unsaved-unload-toggle"
                    type="checkbox"
                    checked={warnOnUnsavedUnload}
                    onChange={(e) => setWarnOnUnsavedUnload(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-amber-600"></div>
                </label>
              </div>

              {/* Live Offline Sync Endpoint Status & Manual Retry */}
              <WorkspaceSyncPanel bpmnLastModified={lastModified['bpmn']} />
            </div>
          )}

          {activeSection === 'storage' && (
            <div className="space-y-4">
              <SqliteBackupPanel />

              <div className="space-y-1 pt-2">
                <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                  Retention & Auto-Prune Policy
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Control how many auto-saved iterations are kept locally before rolling retention cleans older drafts.
                </p>
              </div>

              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="settings-prune-limit-select" className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                    Retain latest snapshot history:
                  </label>
                  <select
                    id="settings-prune-limit-select"
                    value={historyPruneLimit}
                    onChange={e => setHistoryPruneLimit(Number(e.target.value))}
                    className="text-xs py-1 px-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value={15}>15 iterations</option>
                    <option value={25}>25 iterations</option>
                    <option value={50}>50 iterations (Standard Recommended)</option>
                    <option value={100}>100 iterations (High storage)</option>
                    <option value={0}>Disabled (Keep all history indefinitely)</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700 dark:text-gray-300">
                    <input
                      id="settings-protect-tags-checkbox"
                      type="checkbox"
                      checked={pruneProtectedTags}
                      onChange={e => setPruneProtectedTags(e.target.checked)}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Never delete pinned iterations or user-tagged releases during auto-pruning</span>
                  </label>
                </div>

                <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                          Auto-Prune on High Storage Threshold ({autoPruneThresholdPercent}%)
                        </span>
                        {autoPruneOnHighStorage ? (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 rounded-full">
                            Active (≥{autoPruneThresholdPercent}%)
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300 rounded-full">
                            Opt-in Off
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        Automatically prunes the oldest unpinned auto-saves (keeping the latest {autoPruneKeepLatestPerTab} per tab{pruneProtectedTags ? ' plus pinned & tagged releases' : ' plus pinned releases'}) whenever estimated browser storage crosses {autoPruneThresholdPercent}% capacity.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        id="settings-auto-prune-high-storage-toggle"
                        type="checkbox"
                        checked={autoPruneOnHighStorage}
                        onChange={e => setAutoPruneOnHighStorage(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-white dark:bg-gray-900/70 border border-gray-200/80 dark:border-gray-700/70 transition-opacity ${
                      !autoPruneOnHighStorage ? 'opacity-50' : 'opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="settings-auto-prune-threshold-select"
                        className="text-[11px] font-medium text-gray-700 dark:text-gray-300"
                      >
                        Trigger threshold:
                      </label>
                      <select
                        id="settings-auto-prune-threshold-select"
                        value={autoPruneThresholdPercent}
                        onChange={(e) => setAutoPruneThresholdPercent(Number(e.target.value))}
                        disabled={!autoPruneOnHighStorage}
                        className="text-xs py-1 px-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:cursor-not-allowed"
                      >
                        <option value={80}>80% (Early cleanup)</option>
                        <option value={85}>85% (Recommended)</option>
                        <option value={90}>90% (Conservative)</option>
                        <option value={95}>95% (Emergency only)</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="settings-auto-prune-keep-count-select"
                        className="text-[11px] font-medium text-gray-700 dark:text-gray-300"
                      >
                        Keep latest per tab:
                      </label>
                      <select
                        id="settings-auto-prune-keep-count-select"
                        value={autoPruneKeepLatestPerTab}
                        onChange={(e) => setAutoPruneKeepLatestPerTab(Number(e.target.value))}
                        disabled={!autoPruneOnHighStorage}
                        className="text-xs py-1 px-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:cursor-not-allowed"
                      >
                        <option value={3}>3 drafts / tab</option>
                        <option value={5}>5 drafts / tab (Recommended)</option>
                        <option value={10}>10 drafts / tab</option>
                        <option value={15}>15 drafts / tab</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <StorageQuotaPanel protectTagged={pruneProtectedTags} />

              {/* Auto-Prune Activity Log */}
              <div
                id="settings-auto-prune-activity-log"
                className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <h4 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                      Auto-Prune Activity Log
                    </h4>
                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-gray-200/80 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                      {autoPruneTimeFilter === 'all'
                        ? autoPruneLog.length
                        : `${filteredAutoPruneLog.length} / ${autoPruneLog.length}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      id="settings-export-auto-prune-csv-btn"
                      type="button"
                      onClick={handleExportAutoPruneAuditCsv}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-white dark:bg-gray-900/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 rounded-md transition-colors cursor-pointer"
                      title={
                        autoPruneTimeFilter === 'all'
                          ? 'Download Auto-Prune Activity Log as a spreadsheet-friendly CSV file'
                          : 'Download the filtered Auto-Prune Activity Log view as a CSV file'
                      }
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      id="settings-export-auto-prune-log-btn"
                      type="button"
                      onClick={() => void handleExportAutoPruneAuditLog()}
                      disabled={isExportingAuditLog}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-white dark:bg-gray-900/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/60 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                      title={
                        autoPruneTimeFilter === 'all'
                          ? 'Download Auto-Prune Activity Log alongside live storage diagnostics as JSON'
                          : 'Download the filtered Auto-Prune Activity Log view alongside live storage diagnostics as JSON'
                      }
                    >
                      {isExportingAuditLog ? (
                        <Loader2 className={`w-3 h-3 ${!lowPowerMode ? 'animate-spin' : ''}`} />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      <span>{isExportingAuditLog ? 'Exporting...' : 'Export JSON'}</span>
                    </button>
                    {autoPruneLog.length > 0 && (
                      <button
                        id="settings-clear-auto-prune-log-btn"
                        type="button"
                        onClick={clearAutoPruneLog}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-gray-600 dark:text-gray-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer"
                        title="Clear recorded auto-prune audit history"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Log</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Time-Range Filter Controls */}
                <div
                  id="settings-auto-prune-time-filters"
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter auto-prune activity log by time range"
                >
                  {(
                    [
                      { id: 'today', label: 'Today' },
                      { id: '7d', label: 'Last 7 Days' },
                      { id: 'all', label: 'All' },
                    ] as const
                  ).map((option) => {
                    const isSelected = autoPruneTimeFilter === option.id;
                    const count = autoPruneCounts[option.id];
                    return (
                      <button
                        key={option.id}
                        id={`settings-auto-prune-filter-${option.id}-btn`}
                        type="button"
                        onClick={() => setAutoPruneTimeFilter(option.id)}
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white dark:bg-gray-900/70 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800'
                        }`}
                      >
                        <span>{option.label}</span>
                        <span
                          className={`px-1 py-0 rounded text-[10px] font-mono tabular-nums ${
                            isSelected
                              ? 'bg-indigo-500/70 text-white'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {auditExportNotice && (
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{auditExportNotice}</span>
                  </p>
                )}

                {autoPruneLog.length === 0 ? (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-900/60 border border-dashed border-gray-200 dark:border-gray-700/80 rounded-lg px-3 py-3">
                    No automatic storage pruning runs recorded yet. When high-storage auto-pruning triggers, each run&apos;s timestamp, removed snapshots, and reclaimed space will be logged here.
                  </p>
                ) : filteredAutoPruneLog.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-900/60 border border-dashed border-gray-200 dark:border-gray-700/80 rounded-lg px-3 py-3">
                    <span>
                      No automatic storage pruning runs recorded for{' '}
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {autoPruneTimeFilter === 'today' ? 'Today' : 'Last 7 Days'}
                      </span>
                      .
                    </span>
                    <button
                      type="button"
                      onClick={() => setAutoPruneTimeFilter('all')}
                      className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 font-semibold transition-colors cursor-pointer"
                    >
                      Show All ({autoPruneLog.length})
                    </button>
                  </div>
                ) : (
                  <ul className="max-h-48 overflow-y-auto divide-y divide-gray-200/80 dark:divide-gray-700/70 rounded-lg border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-900/70">
                    {filteredAutoPruneLog.map((entry) => {
                      const runTime = new Date(entry.timestamp).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      });
                      return (
                        <li
                          key={entry.id}
                          className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-gray-800 dark:text-gray-100 tabular-nums">
                                {runTime}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-100/80 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-mono text-[10px]">
                                {entry.percentBefore}% ≥ {entry.thresholdPercent}%
                              </span>
                            </div>
                            <div className="text-gray-600 dark:text-gray-400">
                              Removed <span className="font-semibold text-gray-800 dark:text-gray-200">{entry.removedSnapshots}</span>{' '}
                              {entry.removedSnapshots === 1 ? 'snapshot' : 'snapshots'}
                              {entry.removedOrphanPayloads > 0 && (
                                <>
                                  {' '}
                                  + <span className="font-semibold text-gray-800 dark:text-gray-200">{entry.removedOrphanPayloads}</span>{' '}
                                  {entry.removedOrphanPayloads === 1 ? 'orphan payload' : 'orphan payloads'}
                                </>
                              )}
                              {' '}• kept {entry.keepLatestPerTab}/tab
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 font-mono font-semibold text-[10px] shrink-0">
                            {formatUploadBytes(entry.freedBytes)} reclaimed
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="p-3 bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40 rounded-lg flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <p>
                  All snapshots are stored purely offline in client-side IndexedDB databases under the <code>Atlas-Logistics</code> schema with integrity checksums. Storage is strictly local and never transmitted without explicit user export.
                </p>
              </div>
            </div>
          )}

          {activeSection === 'general' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                  Performance & Rendering
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Optimize runtime resource usage for low-power or industrial environments.
                </p>
              </div>

              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                    <Grid className="w-4 h-4 text-indigo-500" />
                    <span>Snap-to-Grid (BPMN Alignment)</span>
                    {snapToGrid ? (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300 rounded-full">
                        10px Grid Active
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300 rounded-full">
                        Disabled
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Aligns BPMN tasks, gateways, events, and sequence flow bendpoints to a 10px canvas grid for cleaner architectural diagrams.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    id="settings-snap-to-grid-toggle"
                    type="checkbox" 
                    checked={snapToGrid} 
                    onChange={e => setSnapToGrid(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-600"></div>
                </label>
              </div>

              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                    <BatteryCharging className="w-4 h-4 text-amber-500" />
                    <span>Low Power / Eco Mode</span>
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Disables continuous canvas animation effects and heavy background linting while on battery or low-spec hardware.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    id="settings-low-power-toggle"
                    type="checkbox" 
                    checked={lowPowerMode} 
                    onChange={e => setLowPowerMode(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-amber-600"></div>
                </label>
              </div>

              <div className="pt-2 space-y-1">
                <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
                  Regional Formatting
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Choose locale conventions for freight rates, shipment dates, and timestamps across the workspace.
                </p>
              </div>

              <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-indigo-500" />
                      Locale & Number Format
                    </span>
                    <select
                      id="settings-locale-select"
                      value={localePrefs.locale}
                      onChange={(e) =>
                        updateLocalePrefs({ locale: e.target.value as SupportedLocaleId })
                      }
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {SUPPORTED_LOCALES.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label} ({opt.decimalExample})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 block">
                      Date Style
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['short', 'medium', 'iso'] as DateStylePreference[]).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => updateLocalePrefs({ dateStyle: style })}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                            localePrefs.dateStyle === style
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800'
                          }`}
                        >
                          {style === 'iso' ? 'ISO' : style === 'short' ? 'Short' : 'Medium'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-gray-700/70">
                  <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                    <input
                      id="settings-24h-toggle"
                      type="checkbox"
                      checked={localePrefs.use24HourTime}
                      onChange={(e) => updateLocalePrefs({ use24HourTime: e.target.checked })}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Use 24-hour clock for cutoffs & timestamps</span>
                  </label>

                  <div className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                    {formatLocalizedCurrency(28450, 'USD', { locale: localePrefs.locale })} ·{' '}
                    {formatLocalizedDateTime(new Date('2026-10-15T14:35:00Z'), localePrefs)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-gray-50 dark:bg-gray-850 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between">
          <div className="text-[11px] text-gray-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Settings apply automatically in real-time</span>
          </div>

          <button
            id="done-settings-modal-button"
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
