import React, { useState, useCallback, Suspense, useEffect } from 'react';
import MetadataPanel from './components/panels/Metadata/MetadataPanel';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import ErrorBoundary from './components/layout/ErrorBoundary';
import WorkspaceHealthBanners from './components/layout/WorkspaceHealthBanners';
import { ThemeProvider } from './context/ThemeContext';
import { ValidationProvider, useValidation } from './context/ValidationContext';
import { Maximize, Minimize, Loader2 } from 'lucide-react';
import { useWorkspaceStore } from './store/workspaceStore';
import { useWorkspaceHydration } from './hooks/shared/useWorkspaceHydration';
import { BEFORE_TAB_SWITCH_EVENT } from './hooks/shared/useViewportPersistence';
import { useBrowserUnloadGuard } from './hooks/shared/useBrowserUnloadGuard';
import { useCrossTabPresence } from './hooks/shared/useCrossTabPresence';
import {
  SAVE_ALL_DIRTY_BINDING_ID,
  SAVE_ALL_DIRTY_LAYERS_EVENT,
  getDirtyModelTabs,
  saveAllDirtyLayers,
} from './lib/batchSaveDirtyLayers';
import { matchesShortcutBinding } from './lib/shortcutConflictUtils';
import { subscribeToCrossTabUpdates } from './lib/workspaceCrossTabSync';
import { runWithoutPersisting } from './store/workspacePersistence';
import QuickStartTourModal from './components/modals/QuickStartTourModal';
const SettingsModal = React.lazy(() => import('./components/modals/SettingsModal'));
const ShortcutsModal = React.lazy(() => import('./components/modals/ShortcutsModal'));
const ZipBundlePreviewModal = React.lazy(() => import('./components/modals/ZipBundlePreviewModal'));
const CrossLayerSplitPreviewModal = React.lazy(() =>
  import('./components/layout/CrossLayerSplitPreviewModal').then((m) => ({ default: m.CrossLayerSplitPreviewModal }))
);
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';

NProgress.configure({ showSpinner: false, minimum: 0.2 });

const BpmnTab = React.lazy(() => import('./components/tabs/BpmnTab'));
const DmnTab = React.lazy(() => import('./components/tabs/DmnTab'));
const FormTab = React.lazy(() => import('./components/tabs/FormTab'));
const InsightsTab = React.lazy(() => import('./components/tabs/InsightsTab'));
const SimulationTab = React.lazy(() => import('./components/tabs/SimulationTab'));
const DashboardHome = React.lazy(() => import('./components/layout/DashboardHome'));
const GlobalOmniSearch = React.lazy(() => import('./components/shared/GlobalOmniSearch'));

function Loader() {
  useEffect(() => {
    NProgress.start();
    return () => {
      NProgress.done();
    };
  }, []);

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-white/50 dark:bg-gray-950/50 text-gray-500 dark:text-gray-400 backdrop-blur-sm">
      <Loader2 className="w-8 h-8 animate-spin text-blue-500 mb-4" />
      <p className="text-sm font-medium">Loading Modeler...</p>
    </div>
  );
}

function Dashboard() {
  const [activeTab, setActiveTab] = useState(() => sessionStorage.getItem('activeTab') || 'dashboard');
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set([sessionStorage.getItem('activeTab') || 'dashboard']));
  const [isPanelOpen, setIsPanelOpen] = useState(() => sessionStorage.getItem('isPanelOpen') !== 'false');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSplitPreviewOpen, setIsSplitPreviewOpen] = useState(false);
  const { setValidationErrors } = useValidation();
  const isSettingsOpen = useWorkspaceStore(state => state.isSettingsOpen);
  const setIsSettingsOpen = useWorkspaceStore(state => state.setIsSettingsOpen);
  const settingsSection = useWorkspaceStore(state => state.settingsSection);
  const isShortcutsOpen = useWorkspaceStore(state => state.isShortcutsOpen);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const tabViewports = useWorkspaceStore(state => state.tabViewports);
  const snapToGrid = useWorkspaceStore(state => state.snapToGrid);
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);
  const isWorkspaceHydrated = useWorkspaceHydration();
  const crossTabPresence = useCrossTabPresence(activeTab);
  useBrowserUnloadGuard();

  // Reactive zoom-aware infinite dot grid: scales the base 20px grid by the active modeler zoom factor
  const activeZoom = (activeTab === 'bpmn' || activeTab === 'dmn' || activeTab === 'form')
    ? (tabViewports[activeTab as 'bpmn' | 'dmn' | 'form']?.zoom || 1)
    : 1;
  const dynamicGridSize = Math.max(8, Math.min(80, Math.round(20 * activeZoom)));
  const dotColor = snapToGrid ? 'var(--dot-color-active, #818cf8)' : 'var(--dot-color, #cbd5e1)';

  const switchTab = useCallback((tab: string) => {
    setActiveTab((prevTab) => {
      if (tab !== prevTab) {
        window.dispatchEvent(
          new CustomEvent(BEFORE_TAB_SWITCH_EVENT, { detail: { from: prevTab, to: tab } })
        );
      }
      return tab;
    });
    sessionStorage.setItem('activeTab', tab);
    setVisitedTabs(prev => (prev.has(tab) ? prev : new Set(prev).add(tab)));
    setValidationErrors([]); // Reset errors until new tab reports
  }, [setValidationErrors]);

  React.useEffect(() => {
    const handleOpenShortcuts = () => setIsShortcutsOpen(true);
    const handleNavigateToTab = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab && typeof detail.tab === 'string') {
        switchTab(detail.tab);
        if (detail.tab === 'dmn' && detail.decisionId) {
          setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent('open-dmn-decision', {
                detail: { decisionId: detail.decisionId },
              })
            );
          }, 180);
        }
      }
    };
    window.addEventListener('open-shortcuts', handleOpenShortcuts);
    window.addEventListener('navigate-to-tab', handleNavigateToTab);
    return () => {
      window.removeEventListener('open-shortcuts', handleOpenShortcuts);
      window.removeEventListener('navigate-to-tab', handleNavigateToTab);
    };
  }, [setIsShortcutsOpen, switchTab]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isEditableTarget =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;
      const hasCommandModifier = e.ctrlKey || e.metaKey || e.altKey;

      if (
        !isShortcutsOpen &&
        (!isEditableTarget || hasCommandModifier) &&
        matchesShortcutBinding(
          e,
          SAVE_ALL_DIRTY_BINDING_ID,
          useWorkspaceStore.getState().customShortcuts
        )
      ) {
        e.preventDefault();
        const triggerEvent = new CustomEvent(SAVE_ALL_DIRTY_LAYERS_EVENT, { cancelable: true });
        window.dispatchEvent(triggerEvent);
        if (!triggerEvent.defaultPrevented) {
          const dirty = getDirtyModelTabs(useWorkspaceStore.getState().unsavedChanges);
          if (dirty.length > 0) {
            void saveAllDirtyLayers(dirty);
          }
        }
        return;
      }
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }
      if ((e.key === ',' || e.key === ';') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setIsSettingsOpen(true);
        return;
      }
      if (e.key === '?' || (e.key === '/' && (e.shiftKey || e.ctrlKey || e.metaKey))) {
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable)) {
          e.preventDefault();
          setIsShortcutsOpen(true);
          return;
        }
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      
      if (e.altKey) {
        switch (e.key.toLowerCase()) {
          case '1':
            e.preventDefault();
            switchTab('bpmn');
            break;
          case '2':
            e.preventDefault();
            switchTab('dmn');
            break;
          case '3':
            e.preventDefault();
            switchTab('form');
            break;
          case 'm':
            e.preventDefault();
            setIsPanelOpen(prev => {
              const next = !prev;
              sessionStorage.setItem('isPanelOpen', String(next));
              return next;
            });
            break;
          case 'n':
            e.preventDefault();
            window.dispatchEvent(new CustomEvent('quick-new-job', { detail: { tab: activeTab } }));
            break;
          case 's':
            e.preventDefault();
            window.dispatchEvent(new CustomEvent('quick-save-validate', { detail: { tab: activeTab } }));
            break;
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [switchTab, activeTab, isShortcutsOpen, setIsSettingsOpen, setIsShortcutsOpen]);

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-[#F8F9FA] dark:bg-gray-900 text-[#202124] dark:text-gray-100 font-sans">
      <Suspense fallback={null}>
        {isSettingsOpen && (
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            defaultSection={settingsSection}
          />
        )}
        {isShortcutsOpen && (
          <ShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
        )}
        <ZipBundlePreviewModal />
        {isSplitPreviewOpen && (
          <CrossLayerSplitPreviewModal
            isOpen={isSplitPreviewOpen}
            onClose={() => setIsSplitPreviewOpen(false)}
            onNavigateTab={switchTab}
          />
        )}
      </Suspense>
      {!isFullscreen && (
        <>
          <Suspense fallback={null}>
            <GlobalOmniSearch
              isOpen={isSearchOpen}
              onClose={() => setIsSearchOpen(false)}
              switchTab={switchTab}
              onOpenSplitPreview={() => setIsSplitPreviewOpen(true)}
            />
          </Suspense>
          <Header 
          activeTab={activeTab} 
          switchTab={switchTab} 
          isPanelOpen={isPanelOpen} 
          setIsPanelOpen={(val: boolean | ((prev: boolean) => boolean)) => {
            const newVal = typeof val === 'function' ? val(isPanelOpen) : val;
            setIsPanelOpen(newVal);
            sessionStorage.setItem('isPanelOpen', String(newVal));
          }} 
          onOpenSplitPreview={() => setIsSplitPreviewOpen(true)}
          crossTabPresence={crossTabPresence}
          />
          <WorkspaceHealthBanners />
        </>
      )}

      <main 
        className="flex-1 relative bg-white dark:bg-gray-950 overflow-hidden flex transition-[background-size] duration-150 ease-out"
        style={{ 
          backgroundImage: `radial-gradient(${dotColor} 1.2px, transparent 1.2px)`, 
          backgroundSize: `${dynamicGridSize}px ${dynamicGridSize}px` 
        }}
      >
        <button
          onClick={() => setIsFullscreen(!isFullscreen)}
          className="absolute bottom-6 left-6 z-50 p-2.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full shadow-md text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
          title={isFullscreen ? "Exit Focus Mode" : "Enter Focus Mode"}
          aria-label={isFullscreen ? "Exit Focus Mode" : "Enter Focus Mode"}
        >
          {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
        </button>

        <div className="flex-1 relative bg-white/50 dark:bg-gray-950/50 backdrop-blur-[1px] h-full flex flex-col min-w-0 overflow-hidden">
          {!isWorkspaceHydrated ? (
            <div
              role="status"
              aria-live="polite"
              className="w-full h-full flex flex-col items-center justify-center bg-white/80 dark:bg-gray-950/85 backdrop-blur-sm text-gray-600 dark:text-gray-300 px-6"
            >
              <div className="w-11 h-11 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/20 flex items-center justify-center mb-4">
                <Loader2 className={`w-6 h-6 text-blue-600 dark:text-blue-400 ${!lowPowerMode ? 'animate-spin' : ''}`} />
              </div>
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                Restoring workspace...
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Hydrating saved snapshots, camera bookmarks, and resource allocations
              </p>
            </div>
          ) : (
            <Suspense fallback={<Loader />}>
              {activeTab === 'dashboard' && (
                <div className="w-full h-full">
                  <ErrorBoundary label="Dashboard" onGoHome={() => switchTab('dashboard')}>
                    <DashboardHome
                      onNavigateTab={switchTab}
                      onSelectTemplate={(type, data, name) => {
                      if (visitedTabs.has(type)) {
                        window.dispatchEvent(new CustomEvent('restore-version', {
                          detail: { tab: type, version: { data, description: name || 'Template' } }
                        }));
                      } else if (type === 'bpmn' || type === 'dmn' || type === 'form') {
                        useWorkspaceStore.getState().queueTemplateLoad(type, data, name);
                      }
                      switchTab(type);
                    }} />
                  </ErrorBoundary>
                </div>
              )}
              {activeTab === 'insights' && (
                <div className="w-full h-full">
                  <ErrorBoundary label="Insights & SLA Analytics" onGoHome={() => switchTab('dashboard')}>
                    <InsightsTab />
                  </ErrorBoundary>
                </div>
              )}
              {activeTab === 'simulation' && (
                <div className="w-full h-full">
                  <ErrorBoundary label="Simulation & Freight Ops" onGoHome={() => switchTab('dashboard')}>
                    <SimulationTab />
                  </ErrorBoundary>
                </div>
              )}

              {/* Independent modelers with isolated undo/redo stacks kept alive */}
              {visitedTabs.has('bpmn') && (
                <div className={`w-full h-full ${activeTab === 'bpmn' ? 'block' : 'hidden'}`}>
                  <ErrorBoundary label="BPMN Modeler" onGoHome={() => switchTab('dashboard')}>
                    <BpmnTab isActive={activeTab === 'bpmn'} />
                  </ErrorBoundary>
                </div>
              )}
              {visitedTabs.has('dmn') && (
                <div className={`w-full h-full ${activeTab === 'dmn' ? 'block' : 'hidden'}`}>
                  <ErrorBoundary label="DMN Decision Modeler" onGoHome={() => switchTab('dashboard')}>
                    <DmnTab isActive={activeTab === 'dmn'} />
                  </ErrorBoundary>
                </div>
              )}
              {visitedTabs.has('form') && (
                <div className={`w-full h-full ${activeTab === 'form' ? 'block' : 'hidden'}`}>
                  <ErrorBoundary label="Form Builder" onGoHome={() => switchTab('dashboard')}>
                    <FormTab isActive={activeTab === 'form'} />
                  </ErrorBoundary>
                </div>
              )}
            </Suspense>
          )}
        </div>

        {isWorkspaceHydrated && activeTab !== 'dashboard' && (
          <ErrorBoundary label="Metadata Panel">
            <MetadataPanel activeTab={activeTab} isOpen={isPanelOpen} onClose={() => setIsPanelOpen(false)} />
          </ErrorBoundary>
        )}
      </main>

      {!isFullscreen && <Footer activeTab={activeTab} crossTabPresence={crossTabPresence} />}
    </div>
  );
}

export default function App() {
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);
  const setIsOffline = useWorkspaceStore(state => state.setIsOffline);
  const processSyncQueue = useWorkspaceStore(state => state.processSyncQueue);

  React.useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      if (useWorkspaceStore.getState().syncQueue > 0) {
        processSyncQueue();
      }
    };
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [processSyncQueue, setIsOffline]);
  
  React.useEffect(() => {
    return subscribeToCrossTabUpdates((message) => {
      if (message.kind === 'lock-toggled' && message.lockTab && typeof message.locked === 'boolean') {
        const targetTab = message.lockTab;
        const nextLocked = message.locked;
        const lockMeta = nextLocked
          ? {
              lockedBy: message.lockOwner || 'Another tab',
              lockedAt: message.lockedAt || message.timestamp,
              tabId: message.senderId.replace(/^tab-/, '').slice(0, 6),
            }
          : undefined;
        runWithoutPersisting(() => {
          useWorkspaceStore.getState().setDiagramLock(targetTab, nextLocked, lockMeta);
        });
      }
    });
  }, []);

  React.useEffect(() => {
    if (lowPowerMode) {
      document.documentElement.classList.add('low-power');
    } else {
      document.documentElement.classList.remove('low-power');
    }
  }, [lowPowerMode]);

  return (
    <ThemeProvider>
      <ValidationProvider>
        <Dashboard />
        <QuickStartTourModal />
      </ValidationProvider>
    </ThemeProvider>
  );
}
