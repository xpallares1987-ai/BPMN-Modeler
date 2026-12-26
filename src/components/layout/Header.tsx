import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useValidation } from '../../context/ValidationContext';
import { 
  ChevronDown, 
  Clock, 
  Folder, 
  Check, 
  Search, 
  Tag, 
  X, 
  Globe, 
  Moon, 
  Sun,
  Loader2,
  Settings,
  Keyboard,
  CheckCircle2,
  AlertTriangle,
  Package,
  Sparkles,
  SaveAll,
  Users,
  Lock,
  Unlock,
  Columns2,
  HelpCircle,
  FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useTheme } from '../../context/ThemeContext';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useTranslation } from 'react-i18next';
import { exportVersionBundleZip } from '../../lib/bulkExport';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import { dmnXml as defaultDmnXml } from '../../data/schemas';
import { compileExecutiveSummaryData, exportExecutiveSummaryPdf } from '../../lib/executiveSummaryPdf';
import {
  SAVE_ALL_DIRTY_BINDING_ID,
  SAVE_ALL_DIRTY_LAYERS_EVENT,
  getDirtyModelTabs,
  MODEL_TAB_LABELS,
  saveAllDirtyLayers,
} from '../../lib/batchSaveDirtyLayers';
import { formatBindingForDisplay } from '../../lib/shortcutConflictUtils';
import type { CrossTabPresenceState } from '../../hooks/shared/useCrossTabPresence';
import SqliteHeaderStatusBadge from './SqliteHeaderStatusBadge';

interface HeaderProps {
  activeTab: string;
  switchTab: (tab: string) => void;
  isPanelOpen: boolean;
  setIsPanelOpen: (isOpen: boolean) => void;
  onToggleAiChat?: () => void;
  onOpenSplitPreview?: () => void;
  crossTabPresence?: CrossTabPresenceState;
}

export default function Header({ 
  activeTab, 
  switchTab, 
  isPanelOpen, 
  setIsPanelOpen,
  onToggleAiChat,
  onOpenSplitPreview,
  crossTabPresence
}: HeaderProps) {
  const { validationErrors } = useValidation();
  const { theme, toggleTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const globalSearchQuery = useWorkspaceStore(state => state.globalSearchQuery);
  const setGlobalSearchQuery = useWorkspaceStore(state => state.setGlobalSearchQuery);
  const isAutoSaving = useWorkspaceStore(state => state.isAutoSaving);
  const syncStatus = useWorkspaceStore(state => state.syncStatus);
  const syncQueue = useWorkspaceStore(state => state.syncQueue);
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);
  const autoSaveMode = useWorkspaceStore(state => state.autoSaveMode);
  const autoSaveInterval = useWorkspaceStore(state => state.autoSaveInterval);
  const autoSaveEnabled = useWorkspaceStore(state => state.autoSaveEnabled);
  const setIsSettingsOpen = useWorkspaceStore(state => state.setIsSettingsOpen);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const unsavedChanges = useWorkspaceStore(state => state.unsavedChanges);
  const lockedDiagrams = useWorkspaceStore(state => state.lockedDiagrams);
  const diagramLockMeta = useWorkspaceStore(state => state.diagramLockMeta);
  const toggleDiagramLock = useWorkspaceStore(state => state.toggleDiagramLock);
  const customShortcuts = useWorkspaceStore(state => state.customShortcuts);
  const saveAllShortcutLabel = formatBindingForDisplay(SAVE_ALL_DIRTY_BINDING_ID, customShortcuts);

  const isSaving = isAutoSaving || syncStatus === 'saving' || syncQueue > 0;
  const dirtyTabs = getDirtyModelTabs(unsavedChanges);
  const dirtyCount = dirtyTabs.length;
  const isActiveModelTab = activeTab === 'bpmn' || activeTab === 'dmn' || activeTab === 'form';
  const activeTabHasUnsaved = isActiveModelTab
    ? Boolean(unsavedChanges?.[activeTab])
    : false;
  const isActiveLayerLocked = isActiveModelTab ? Boolean(lockedDiagrams?.[activeTab]) : false;
  const activeLockMeta = isActiveModelTab ? diagramLockMeta?.[activeTab] : undefined;
  const activeLockTimeLabel = activeLockMeta?.lockedAt
    ? new Date(activeLockMeta.lockedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;
  const activeLockAttribution = activeLockMeta
    ? `${activeLockMeta.lockedBy}${activeLockMeta.tabId ? ` (Tab ${activeLockMeta.tabId})` : ''}${
        activeLockTimeLabel ? ` at ${activeLockTimeLabel}` : ''
      }`
    : null;
  const anyTabHasUnsaved = dirtyCount > 0;
  const sameLayerPeerCount = isActiveModelTab
    ? (crossTabPresence?.peerLayerBreakdown.find((item) => item.tab === activeTab)?.count ?? 0)
    : 0;
  const activeModelLabel = isActiveModelTab ? MODEL_TAB_LABELS[activeTab] : '';
  const [isExportingBundle, setIsExportingBundle] = useState(false);
  const [isBatchSavingDirty, setIsBatchSavingDirty] = useState(false);
  
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const [currentProject, setCurrentProject] = useState({ id: 'LOADED_FCL_EXP_01', name: 'Ocean Freight FCL' });
  const [searchQuery, setSearchQuery] = useState('');

  const [recentModels, setRecentModels] = useState([
    { id: 'LOADED_FCL_EXP_01', name: 'Ocean Freight FCL', type: 'BPMN', time: 'Just now', tags: [{ category: 'Client', label: 'Maersk' }, { category: 'Urgency', label: 'High' }] },
    { id: 'AIR_EXP_009', name: 'Air Freight Express', type: 'DMN', time: '2 hours ago', tags: [{ category: 'Workflow Stage', label: 'Draft' }] },
    { id: 'CUST_EU_042', name: 'Customs Clearance EU', type: 'Form', time: 'Yesterday', tags: [{ category: 'Client', label: 'DHL' }, { category: 'Workflow Stage', label: 'Deployed' }] },
    { id: 'WH_IN_112', name: 'Warehouse Inbound', type: 'BPMN', time: '3 days ago', tags: [{ category: 'Client', label: 'Amazon' }] }
  ]);
  const [taggingProjectId, setTaggingProjectId] = useState<string | null>(null);
  const [newTagCategory, setNewTagCategory] = useState('Urgency');
  const [newTagLabel, setNewTagLabel] = useState('');

  const handleAddTag = (projectId: string) => {
    if (!newTagLabel.trim()) return;
    setRecentModels(prev => prev.map(p => 
        p.id === projectId 
        ? { ...p, tags: [...(p.tags || []), { category: newTagCategory, label: newTagLabel.trim() }] } 
        : p
    ));
    setTaggingProjectId(null);
    setNewTagLabel('');
  };

  const handleRemoveTag = (projectId: string, tagIndex: number) => {
    setRecentModels(prev => prev.map(p => 
        p.id === projectId 
        ? { ...p, tags: p.tags.filter((_, i) => i !== tagIndex) } 
        : p
    ));
  };

  const filteredModels = recentModels.filter(m => 
    m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.time.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (m.tags && m.tags.some(t => t.label.toLowerCase().includes(searchQuery.toLowerCase()) || t.category.toLowerCase().includes(searchQuery.toLowerCase())))
  );

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsProjectMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);


  const [deployToast, setDeployToast] = useState<{
    type: 'success' | 'error';
    message: string;
    details?: string[];
  } | null>(null);

  useEffect(() => {
    if (deployToast) {
      const timer = setTimeout(() => setDeployToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [deployToast]);

  const handleDeploy = () => {
    if (validationErrors.length > 0) {
      setDeployToast({
        type: 'error',
        message: 'Cannot deploy: Please resolve active validation errors before deployment.',
        details: validationErrors.slice(0, 5)
      });
    } else {
      setDeployToast({
        type: 'success',
        message: 'Validation passed! Successfully deployed process models to Atlas-Logistics local execution engine.'
      });
    }
  };

  const handleExportBundle = async () => {
    if (isExportingBundle) return;
    setIsExportingBundle(true);
    try {
      const result = await exportVersionBundleZip({ projectName: currentProject.name });
      setDeployToast({
        type: 'success',
        message: `Exported ${result.fileName}`,
        details: [
          `BPMN ${result.versions.bpmn} • DMN ${result.versions.dmn} • Form ${result.versions.form}`,
          `${result.resourceCount} logistics resources (${result.assignedTaskCount} assigned tasks) + manifest.json`
        ]
      });
    } catch (err) {
      console.error('Failed to export version bundle ZIP:', err);
      setDeployToast({
        type: 'error',
        message: 'Failed to export project ZIP bundle.'
      });
    } finally {
      setIsExportingBundle(false);
    }
  };

  const [isExportingBriefing, setIsExportingBriefing] = useState(false);
  const handleExportBriefingPdf = async () => {
    if (isExportingBriefing) return;
    setIsExportingBriefing(true);
    try {
      const ws = useWorkspaceStore.getState();
      const dmnResolved = await resolveActiveModelContent('dmn', ws.dmnVersions, defaultDmnXml);
      const report = compileExecutiveSummaryData({
        dmnXml: dmnResolved.content,
        dmnVersions: ws.dmnVersions,
        bpmnVersions: ws.bpmnVersions,
        authorName: currentProject.name,
      });
      const fileName = exportExecutiveSummaryPdf(report);
      setDeployToast({
        type: 'success',
        message: `Generated Executive Briefing PDF: ${fileName}`,
      });
    } catch (err) {
      console.error('Failed to generate briefing PDF:', err);
      setDeployToast({
        type: 'error',
        message: 'Could not generate Executive Briefing PDF.',
      });
    } finally {
      setIsExportingBriefing(false);
    }
  };

  const isBatchSavingRef = useRef(false);

  const handleSaveAllDirtyLayers = useCallback(async (fromShortcut = false) => {
    if (isBatchSavingRef.current) return;
    const latestDirtyTabs = getDirtyModelTabs(useWorkspaceStore.getState().unsavedChanges);
    if (latestDirtyTabs.length === 0) {
      if (fromShortcut) {
        setDeployToast({
          type: 'success',
          message: 'All BPMN, DMN, and Form layers are already saved.',
        });
      }
      return;
    }

    isBatchSavingRef.current = true;
    setIsBatchSavingDirty(true);
    try {
      const { savedTabs, failedTabs } = await saveAllDirtyLayers(latestDirtyTabs);
      if (savedTabs.length > 0 && failedTabs.length === 0) {
        const labels = savedTabs.map((tab) => MODEL_TAB_LABELS[tab]).join(', ');
        setDeployToast({
          type: 'success',
          message: `Saved snapshots for ${savedTabs.length} dirty layer${savedTabs.length === 1 ? '' : 's'}: ${labels}.`,
        });
      } else if (savedTabs.length > 0) {
        setDeployToast({
          type: 'error',
          message: `Saved ${savedTabs.map((t) => MODEL_TAB_LABELS[t]).join(', ')}, but failed to snapshot ${failedTabs.map((t) => MODEL_TAB_LABELS[t]).join(', ')}.`,
        });
      } else {
        setDeployToast({
          type: 'error',
          message: 'Could not snapshot dirty layers. Make sure each modified modeler is ready.',
        });
      }
    } finally {
      isBatchSavingRef.current = false;
      setIsBatchSavingDirty(false);
    }
  }, []);

  useEffect(() => {
    const onTriggerSaveAll = (event: Event) => {
      event.preventDefault();
      void handleSaveAllDirtyLayers(true);
    };
    window.addEventListener(SAVE_ALL_DIRTY_LAYERS_EVENT, onTriggerSaveAll);
    return () => window.removeEventListener(SAVE_ALL_DIRTY_LAYERS_EVENT, onTriggerSaveAll);
  }, [handleSaveAllDirtyLayers]);

  return (
    <header className="h-14 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between px-4 flex-shrink-0 z-10">
      <div className="flex items-center space-x-6">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"></path>
            </svg>
          </div>
          <span className="font-bold text-lg tracking-tight">{t('app_title').split(' ')[0]} <span className="text-blue-600">{t('app_title').split(' ').slice(1).join(' ')}</span></span>
        </div>
        <nav className="flex space-x-1 h-full items-end" aria-label="Workspace views">
          {['dashboard', 'bpmn', 'simulation', 'dmn', 'form', 'insights'].map(tab => {
            const label =
              tab === 'dashboard'
                ? t('tabs.dashboard')
                : tab === 'bpmn'
                ? t('tabs.workflows')
                : tab === 'dmn'
                ? t('tabs.decisions')
                : tab === 'form'
                ? t('tabs.forms')
                : tab === 'insights'
                ? t('tabs.insights')
                : tab === 'simulation'
                ? t('tabs.simulation')
                : tab;
            const isModelTab = tab === 'bpmn' || tab === 'dmn' || tab === 'form';
            const hasUnsavedDot = isModelTab && Boolean(unsavedChanges?.[tab]);

            return (
              <button
                key={tab}
                onClick={() => switchTab(tab)}
                title={hasUnsavedDot ? `${label} • Unsaved changes` : label}
                className={`relative px-4 py-2 pb-3 text-sm font-medium transition-colors border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  activeTab === tab
                    ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border-blue-600 dark:border-blue-400'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 border-transparent hover:bg-gray-50 dark:hover:bg-gray-800/60'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span>{label}</span>
                  {hasUnsavedDot && (
                    <>
                      <span
                        data-unsaved-indicator={tab}
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400 ring-2 ring-amber-500/20 shrink-0"
                      />
                      <span className="sr-only"> (unsaved changes)</span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center space-x-3">
        {sameLayerPeerCount > 0 && (
          <div
            id="header-same-layer-peer-warning-pill"
            role="status"
            aria-live="polite"
            className={`inline-flex items-center rounded-full text-[11px] font-medium border shadow-2xs select-none overflow-hidden transition-colors ${
              isActiveLayerLocked
                ? 'bg-slate-100/95 dark:bg-slate-900/80 border-slate-300/90 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                : activeTabHasUnsaved
                ? 'bg-amber-50/95 dark:bg-amber-950/60 border-amber-300/90 dark:border-amber-700/70 text-amber-800 dark:text-amber-200'
                : 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-200/80 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300'
            }`}
          >
            <span
              title={`${sameLayerPeerCount} other browser ${sameLayerPeerCount === 1 ? 'tab is' : 'tabs are'} currently viewing the ${activeModelLabel} layer.${
                isActiveLayerLocked
                  ? activeLockAttribution
                    ? ` Locked (read-only) by ${activeLockAttribution}.`
                    : ' This layer is currently locked (read-only) across all tabs.'
                  : ' Concurrent edits may require conflict resolution when saving.'
              }`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1"
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isActiveLayerLocked
                    ? 'bg-slate-500'
                    : activeTabHasUnsaved
                    ? 'bg-amber-500'
                    : 'bg-indigo-500'
                } ${!lowPowerMode && !isActiveLayerLocked ? 'animate-pulse' : ''}`}
              />
              <Users className="w-3 h-3 shrink-0" />
              <span className="tracking-tight whitespace-nowrap">
                {isActiveLayerLocked && activeLockMeta
                  ? `Locked by ${activeLockMeta.lockedBy}${activeLockTimeLabel ? ` · ${activeLockTimeLabel}` : ''}`
                  : `${sameLayerPeerCount} other ${sameLayerPeerCount === 1 ? 'tab' : 'tabs'} on ${activeModelLabel}`}
              </span>
            </span>

            <button
              id="header-peer-lock-handoff-btn"
              type="button"
              onClick={() => {
                const nextLocked = !isActiveLayerLocked;
                toggleDiagramLock(activeTab);
                setDeployToast({
                  type: 'success',
                  message: nextLocked
                    ? `Locked ${activeModelLabel} across all open browser tabs (read-only).`
                    : `Unlocked ${activeModelLabel} across all open browser tabs.`,
                });
              }}
              title={
                isActiveLayerLocked
                  ? `Unlock ${activeModelLabel} across all open browser tabs${
                      activeLockAttribution ? ` (locked by ${activeLockAttribution})` : ''
                    }`
                  : `Lock ${activeModelLabel} across all open browser tabs (read-only protection)`
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border-l transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                isActiveLayerLocked
                  ? 'bg-slate-700 hover:bg-slate-800 text-white border-slate-600'
                  : activeTabHasUnsaved
                  ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-500/70'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-500/70'
              }`}
            >
              {isActiveLayerLocked ? (
                <>
                  <Unlock className="w-3 h-3 shrink-0" />
                  <span className="whitespace-nowrap">Unlock</span>
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3 shrink-0" />
                  <span className="whitespace-nowrap">Lock Layer</span>
                </>
              )}
            </button>
          </div>
        )}
        <div id="header-sync-status-container" className="flex items-center gap-1.5">
          <AnimatePresence mode="wait">
            {isSaving || isBatchSavingDirty ? (
              <motion.button
                key="saving"
                id="header-sync-status-indicator"
                onClick={() => setIsSettingsOpen(true)}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.15 }}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 shadow-2xs select-none hover:bg-blue-100/80 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                title={syncQueue > 0 ? `Syncing workspace (${syncQueue} pending) • Click to configure auto-save` : 'Saving workspace changes... • Click to configure auto-save'}
                aria-live="polite"
              >
                <Loader2 className={`w-3 h-3 text-blue-500 dark:text-blue-400 ${!lowPowerMode ? 'animate-spin' : ''}`} />
                <span className="text-[11px] font-medium tracking-tight">
                  {isBatchSavingDirty ? 'Saving all...' : 'Saving...'}
                </span>
              </motion.button>
            ) : (
              <motion.div
                key="saved"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.15 }}
                className={`inline-flex items-center rounded-full border shadow-2xs overflow-hidden ${
                  anyTabHasUnsaved
                    ? 'text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/60'
                    : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/50'
                }`}
              >
                <button
                  id="header-sync-status-indicator"
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className={`flex items-center space-x-1.5 px-2.5 py-1 text-xs font-medium select-none transition-colors cursor-pointer ${
                    anyTabHasUnsaved
                      ? 'hover:bg-amber-100/80 dark:hover:bg-amber-900/50'
                      : 'hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40'
                  }`}
                  title={
                    anyTabHasUnsaved
                      ? `Unsaved edits in ${dirtyTabs.map((t) => MODEL_TAB_LABELS[t]).join(', ')} • Click to configure auto-save`
                      : `Auto-save ${!autoSaveEnabled ? 'Paused' : autoSaveMode === 'realtime' ? 'Real-time' : `Periodic (${autoSaveInterval}s)`} • Click to change settings`
                  }
                  aria-live="polite"
                >
                  {anyTabHasUnsaved ? (
                    <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span className="text-[11px] font-medium tracking-tight">
                    {dirtyCount > 1
                      ? `${dirtyCount} layers unsaved`
                      : activeTabHasUnsaved || anyTabHasUnsaved
                      ? 'Unsaved edits'
                      : `Saved ${!autoSaveEnabled ? '(Paused)' : autoSaveMode === 'realtime' ? '(Live)' : `(${autoSaveInterval}s)`}`}
                  </span>
                </button>

                {dirtyCount > 1 && (
                  <button
                    id="header-save-all-dirty-layers-btn"
                    type="button"
                    onClick={() => void handleSaveAllDirtyLayers(false)}
                    disabled={isBatchSavingDirty}
                    title={`Snapshot all dirty layers (${dirtyTabs.map((t) => MODEL_TAB_LABELS[t]).join(', ')}) in one click${saveAllShortcutLabel ? ` (${saveAllShortcutLabel})` : ''}`}
                    className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white border-l border-amber-500/70 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  >
                    <SaveAll className="w-3 h-3" />
                    <span>Save All ({dirtyCount})</span>
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        
        {activeTab !== 'dashboard' && (
          <div className="relative mr-4 flex items-center">
            <Search className="w-4 h-4 text-gray-400 absolute left-2.5" />
            <input
              type="text"
              placeholder="Search elements by name..."
              value={globalSearchQuery || ''}
              onChange={(e) => setGlobalSearchQuery(e.target.value)}
              className="w-64 text-sm pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all shadow-sm"
            />
            {globalSearchQuery && (
              <button 
                onClick={() => setGlobalSearchQuery('')}
                className="absolute right-2 text-gray-400 hover:text-gray-600 focus:outline-none"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        {activeTab !== 'dashboard' && (
          <div className="relative" ref={menuRef}>
          <button 
            onClick={() => setIsProjectMenuOpen(!isProjectMenuOpen)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded text-sm text-gray-700 transition-colors border border-gray-200"
          >
            <Folder className="w-4 h-4 text-blue-600" />
            <span className="font-medium truncate max-w-[150px]">{currentProject.name}</span>
            <span className="text-[10px] font-mono text-gray-500 ml-1 bg-gray-200/50 px-1 rounded">{currentProject.id}</span>
            <ChevronDown className={`w-3.5 h-3.5 text-gray-500 transition-transform ${isProjectMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {isProjectMenuOpen && (
            <div className="absolute right-0 mt-1 w-[26rem] bg-white rounded-lg shadow-xl border border-gray-200 z-50 overflow-hidden animate-fade-in-up">
              <div className="px-4 py-2 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-gray-500" />
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Recent Models</span>
              </div>
              <div className="px-3 py-2 border-b border-gray-100 bg-white">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 transform -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by name, type, or date..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full text-xs pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                    autoFocus
                  />
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto p-1">
                {filteredModels.length === 0 ? (
                  <div className="px-4 py-6 text-center text-sm text-gray-500">
                    No models found matching "{searchQuery}"
                  </div>
                ) : (
                  filteredModels.map(proj => (
                    <div key={proj.id} className="relative group border-b border-gray-50 last:border-0">
                      <div className={`w-full text-left px-3 py-2.5 flex flex-col items-start justify-between transition-colors ${currentProject.id === proj.id ? 'bg-blue-50/30' : 'hover:bg-gray-50'}`}>
                        <div className="flex justify-between w-full cursor-pointer" onClick={() => {
                            setCurrentProject({ id: proj.id, name: proj.name });
                            setIsProjectMenuOpen(false);
                            setSearchQuery('');
                        }}>
                          <div className="flex flex-col">
                            <span className={`text-sm font-medium ${currentProject.id === proj.id ? 'text-blue-700' : 'text-gray-800'}`}>
                              {proj.name}
                            </span>
                            <span className="text-[10px] font-mono text-gray-500 mt-0.5">{proj.type} • {proj.id} • {proj.time}</span>
                          </div>
                          {currentProject.id === proj.id && (
                            <Check className="w-4 h-4 text-blue-600 mt-0.5" />
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1 mt-2 items-center w-full">
                          {proj.tags?.map((tag, i) => {
                            let colorClass = "bg-gray-200 text-gray-700";
                            if (tag.category === 'Urgency') colorClass = "bg-orange-100 text-orange-800 border border-orange-200";
                            if (tag.category === 'Client') colorClass = "bg-indigo-100 text-indigo-800 border border-indigo-200";
                            if (tag.category === 'Workflow Stage') colorClass = "bg-emerald-100 text-emerald-800 border border-emerald-200";

                            return (
                              <span key={i} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide ${colorClass}`}>
                                {tag.category}: {tag.label}
                                <button onClick={(e) => { e.stopPropagation(); handleRemoveTag(proj.id, i); }} className="hover:text-red-500 focus:outline-none"><X className="w-2.5 h-2.5"/></button>
                              </span>
                            );
                          })}
                          <button 
                            onClick={(e) => { e.stopPropagation(); setTaggingProjectId(proj.id); }} 
                            className={`opacity-0 group-hover:opacity-100 transition-opacity flex items-center text-[9px] font-bold uppercase tracking-wide text-blue-600 hover:text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 ${taggingProjectId === proj.id ? 'hidden' : ''}`}
                          >
                            <Tag className="w-2.5 h-2.5 mr-0.5" /> Add Tag
                          </button>
                        </div>
                        
                        {taggingProjectId === proj.id && (
                          <div className="mt-2 flex gap-1 w-full bg-white p-1.5 rounded border border-gray-200 shadow-sm animate-fade-in-up" onClick={e => e.stopPropagation()}>
                             <select value={newTagCategory} onChange={e => setNewTagCategory(e.target.value)} className="text-[10px] border border-gray-200 rounded px-1 py-1 focus:outline-none focus:border-blue-400">
                               <option>Urgency</option>
                               <option>Client</option>
                               <option>Workflow Stage</option>
                             </select>
                             <input type="text" value={newTagLabel} onChange={e => setNewTagLabel(e.target.value)} placeholder="Tag value..." className="text-[10px] border border-gray-200 rounded px-1.5 py-1 flex-1 min-w-0 focus:outline-none focus:border-blue-400" autoFocus onKeyDown={e => { if(e.key==='Enter') handleAddTag(proj.id); }} />
                             <button onClick={() => handleAddTag(proj.id)} className="text-[10px] bg-blue-600 hover:bg-blue-700 text-white px-2 rounded font-medium transition-colors">Save</button>
                             <button onClick={() => setTaggingProjectId(null)} className="text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-700 px-2 rounded font-medium transition-colors">Cancel</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="p-2 border-t border-gray-100 bg-gray-50">
                <button className="w-full py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors">
                  View All Projects →
                </button>
              </div>
            </div>
          )}
        </div>
        )}
        {activeTab !== 'dashboard' && (
          <>
            <button
              id="header-export-bundle-btn"
              onClick={handleExportBundle}
              disabled={isExportingBundle}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors border border-orange-200 dark:border-orange-800/70 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50 disabled:opacity-60 shadow-xs"
              title="Export complete ZIP package (BPMN, DMN, Form, Resource Allocations, and version manifest.json)"
            >
              {isExportingBundle ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Package className="w-4 h-4" />
              )}
              <span className="hidden xl:inline">{isExportingBundle ? 'Bundling...' : 'Export Bundle'}</span>
            </button>
            <button 
              onClick={handleDeploy}
              className={`px-4 py-1.5 rounded text-sm font-medium transition-colors shadow-sm ${
                validationErrors.length > 0 
                  ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              Deploy to Engine
            </button>
            <button 
              onClick={() => setIsPanelOpen(!isPanelOpen)}
              className={`p-1.5 rounded transition-colors border ${isPanelOpen ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'}`}
              title="Toggle Properties Panel"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
            </button>
          </>
        )}
                
        <div className="relative group">
          <button className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center justify-center" title={t('footer.language')}>
            <Globe className="w-5 h-5" />
          </button>
          <div className="absolute right-0 mt-1 w-32 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 z-50 overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
            <button onClick={() => i18n.changeLanguage('en')} className={`w-full text-left px-4 py-2 text-sm ${i18n.language === 'en' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>English</button>
            <button onClick={() => i18n.changeLanguage('es')} className={`w-full text-left px-4 py-2 text-sm ${i18n.language === 'es' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>Español</button>
            <button onClick={() => i18n.changeLanguage('de')} className={`w-full text-left px-4 py-2 text-sm ${i18n.language === 'de' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>Deutsch</button>
          </div>
        </div>

        <button 
          onClick={toggleTheme}
          className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
          title="Toggle Theme"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>

        <button
          id="header-shortcuts-button"
          onClick={() => setIsShortcutsOpen(true)}
          className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          title="Keyboard Shortcuts (Shift+?)"
          aria-label="Open Keyboard Shortcuts Guide"
        >
          <Keyboard className="w-5 h-5" />
        </button>

        {onOpenSplitPreview && (
          <button
            id="header-split-preview-button"
            type="button"
            onClick={onOpenSplitPreview}
            className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
            title="Split-Screen Preview (Form ↔ DMN ↔ BPMN)"
            aria-label="Open Split-Screen Live Preview"
          >
            <Columns2 className="w-5 h-5" />
          </button>
        )}

        <button
          id="header-briefing-pdf-button"
          type="button"
          disabled={isExportingBriefing}
          onClick={() => void handleExportBriefingPdf()}
          className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer disabled:opacity-50"
          title="Export Print-Ready Executive Briefing PDF"
          aria-label="Export Executive Briefing PDF"
        >
          {isExportingBriefing ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
        </button>

        <button
          id="header-guided-tour-button"
          type="button"
          onClick={() => useWorkspaceStore.getState().setHasSeenTour(false)}
          className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
          title="Guided Tour & Sample Scenarios"
          aria-label="Open Guided Tour"
        >
          <HelpCircle className="w-5 h-5" />
        </button>

        {onToggleAiChat && (
          <button
            id="header-ai-advisor-button"
            type="button"
            onClick={onToggleAiChat}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded transition-colors border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Open SCM & Process Advisor (Multi-Turn Chat + Web Grounding)"
            aria-label="Open SCM & Process Advisor"
          >
            <Sparkles className="w-4 h-4" />
            <span className="hidden lg:inline">Advisor</span>
          </button>
        )}

        <SqliteHeaderStatusBadge />

        <button
          id="header-settings-button"
          onClick={() => setIsSettingsOpen(true)}
          className="p-1.5 rounded transition-colors border bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-indigo-600 dark:hover:text-indigo-400"
          title="Auto-Save & Workspace Settings"
          aria-label="Open Workspace Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      {/* Deployment Status Floating Toast */}
      {deployToast && (
        <div className={`fixed top-16 right-6 z-50 max-w-md p-3 rounded-lg shadow-xl border backdrop-blur-md animate-fade-in ${
          deployToast.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
            : 'bg-rose-950/95 border-rose-500/50 text-rose-100'
        }`}>
          <div className="flex items-start gap-2.5">
            {deployToast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-xs">
              <p className="font-semibold">{deployToast.message}</p>
              {deployToast.details && deployToast.details.length > 0 && (
                <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-[11px] opacity-90">
                  {deployToast.details.map((d, i) => (
                    <li key={i}>{typeof d === 'string' ? d : JSON.stringify(d)}</li>
                  ))}
                </ul>
              )}
            </div>
            <button
              onClick={() => setDeployToast(null)}
              className="text-white/60 hover:text-white text-xs font-bold px-1"
              aria-label="Close notification"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
