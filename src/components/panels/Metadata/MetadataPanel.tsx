import React, { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  Sliders,
  Activity,
  History,
  RotateCcw,
  Wand2,
  Keyboard,
  GitCompare,
  Maximize2,
  Minimize2,
  Truck,
  Loader2,
} from 'lucide-react';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';
import { useValidation } from '../../../context/ValidationContext';
import { useLiveModelData } from '../../../hooks/metadata/useLiveModelData';
import { computeModelStatistics } from '../../../lib/modelStatistics';
import { IntegrityChecker } from './IntegrityChecker';
import { LivePreview } from './LivePreview';
import { ResourceAssigner } from './ResourceAssigner';
import { CleanupHelper } from './CleanupHelper';
import ModelInfoSection from './ModelInfoSection';
import ModelStatisticsSection from './ModelStatisticsSection';
import ExportShareSection from './ExportShareSection';
import TaggingAndIdSection from './TaggingAndIdSection';

const VersionComparisonView = React.lazy(() => import('./VersionComparisonView'));
const VersionHistoryView = React.lazy(() => import('./VersionHistoryView'));
const ResourcesView = React.lazy(() => import('./ResourcesView'));

interface Props {
  activeTab: string;
  isOpen: boolean;
  onClose: () => void;
}

const LazyViewFallback = (
  <div className="flex-1 flex items-center justify-center p-8 text-xs text-gray-500 dark:text-gray-400 gap-2">
    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
    <span>Loading view...</span>
  </div>
);

const selectAssignedTaskCount = (state: WorkspaceState): number =>
  state.taskResourceAssignments ? Object.keys(state.taskResourceAssignments).length : 0;

export default function MetadataPanel({ activeTab, isOpen, onClose }: Props) {
  const { validationErrors } = useValidation();
  const { setIsShortcutsOpen, toggleDiagramLock } = useWorkspaceStore(
    useShallow((state) => ({
      setIsShortcutsOpen: state.setIsShortcutsOpen,
      toggleDiagramLock: state.toggleDiagramLock,
    }))
  );
  const totalAssignedTasksCount = useWorkspaceStore(selectAssignedTaskCount);

  const selectLastModified = useCallback(
    (state: WorkspaceState) => state.lastModified?.[activeTab],
    [activeTab]
  );
  const selectIsLocked = useCallback(
    (state: WorkspaceState) => Boolean(state.lockedDiagrams?.[activeTab]),
    [activeTab]
  );

  const lastModifiedTime = useWorkspaceStore(selectLastModified);
  const isLocked = useWorkspaceStore(selectIsLocked);

  const [panelView, setPanelView] = useState<'metadata' | 'history' | 'comparison' | 'resources'>('metadata');
  const [isComparisonExpanded, setIsComparisonExpanded] = useState<boolean>(false);

  // Event-driven store + modeler change subscription (zero polling intervals)
  const { historyList, latest, rawModelData } = useLiveModelData(activeTab, isOpen);

  useEffect(() => {
    const handleOpenComparison = () => setPanelView('comparison');
    const handleOpenHistory = () => setPanelView('history');
    const handleOpenResources = () => setPanelView('resources');

    window.addEventListener('open-version-comparison', handleOpenComparison);
    window.addEventListener('open-version-history', handleOpenHistory);
    window.addEventListener('open-resources-tab', handleOpenResources);
    return () => {
      window.removeEventListener('open-version-comparison', handleOpenComparison);
      window.removeEventListener('open-version-history', handleOpenHistory);
      window.removeEventListener('open-resources-tab', handleOpenResources);
    };
  }, []);

  const modelStats = useMemo(
    () => (isOpen ? computeModelStatistics(rawModelData, activeTab) : computeModelStatistics('', activeTab)),
    [isOpen, rawModelData, activeTab]
  );

  const handleToggleLock = useCallback(() => {
    toggleDiagramLock(activeTab);
  }, [toggleDiagramLock, activeTab]);

  if (!isOpen) return null;

  let errorCount = 0;
  let warningCount = 0;
  validationErrors.forEach((err) => {
    if (typeof err === 'string') {
      if (err.startsWith('ERROR')) errorCount++;
      else if (err.startsWith('WARNING')) warningCount++;
      else errorCount++;
    } else if (err && typeof err === 'object' && (err as any).message) {
      errorCount++;
    }
  });

  const healthScore = Math.max(0, 100 - errorCount * 15 - warningCount * 5);
  let healthColor = 'text-green-500';
  let healthBg = 'bg-green-50 dark:bg-green-900/30';
  let healthBorder = 'border-green-200 dark:border-green-800';
  if (healthScore < 50) {
    healthColor = 'text-red-600 dark:text-red-400';
    healthBg = 'bg-red-50 dark:bg-red-900/30';
    healthBorder = 'border-red-200 dark:border-red-800';
  } else if (healthScore < 85) {
    healthColor = 'text-amber-600 dark:text-amber-400';
    healthBg = 'bg-amber-50 dark:bg-amber-900/30';
    healthBorder = 'border-amber-200 dark:border-amber-800';
  }

  const payloadForSize = latest?.data || rawModelData || '';
  const fileSize = payloadForSize ? new Blob([payloadForSize]).size : 0;
  const formattedSize = fileSize > 1024 ? (fileSize / 1024).toFixed(2) + ' KB' : fileSize + ' B';

  return (
    <aside
      className={`${
        panelView === 'comparison'
          ? isComparisonExpanded
            ? 'w-[360px] sm:w-[540px] md:w-[740px] lg:w-[900px]'
            : 'w-[320px] sm:w-[480px] md:w-[620px]'
          : panelView === 'resources'
          ? 'w-[360px] sm:w-[440px]'
          : panelView === 'history'
          ? 'w-[340px] sm:w-[420px]'
          : 'w-[320px]'
      } bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 flex flex-col flex-shrink-0 shadow-sm z-20 h-full transition-all duration-200 ease-in-out`}
    >
      <div className="p-2.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 flex justify-between items-center flex-shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            id="tab-metadata-properties"
            onClick={() => setPanelView('metadata')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-colors ${
              panelView === 'metadata'
                ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 flex-shrink-0" />
            <span>Properties</span>
          </button>

          <button
            type="button"
            id="tab-metadata-resources"
            onClick={() => setPanelView('resources')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-colors ${
              panelView === 'resources'
                ? 'bg-white dark:bg-gray-700 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
            title="Define and Assign Freight Forwarder Roles or Shipping Assets to BPMN Tasks"
          >
            <Truck className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
            <span className="whitespace-nowrap">Resources</span>
            {totalAssignedTasksCount > 0 && (
              <span className="text-[10px] px-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-mono flex-shrink-0">
                {totalAssignedTasksCount}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-metadata-history"
            onClick={() => setPanelView('history')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-colors ${
              panelView === 'history'
                ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
            title="Version History & Restore from Local Storage"
          >
            <History className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
            <span className="whitespace-nowrap">Version History</span>
            {historyList.length > 0 && (
              <span className="text-[10px] px-1 rounded-full bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 font-mono flex-shrink-0">
                {historyList.length}
              </span>
            )}
          </button>

          <button
            type="button"
            id="tab-metadata-comparison"
            onClick={() => setPanelView('comparison')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-colors ${
              panelView === 'comparison'
                ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
            title="Visual Version Comparison with Side-by-Side Diff"
          >
            <GitCompare className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
            <span>Compare</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {panelView === 'comparison' && (
            <button
              type="button"
              onClick={() => setIsComparisonExpanded((prev) => !prev)}
              className="p-1 text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 rounded transition-colors"
              title={isComparisonExpanded ? 'Collapse to compact width' : 'Expand to wide side-by-side mode'}
            >
              {isComparisonExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-lg leading-none p-1 rounded"
            aria-label="Close properties panel"
          >
            &times;
          </button>
        </div>
      </div>

      {panelView === 'comparison' ? (
        <Suspense fallback={LazyViewFallback}>
          <VersionComparisonView
            activeTab={activeTab}
            onClose={onClose}
            onSwitchToMetadata={() => setPanelView('metadata')}
            isExpanded={isComparisonExpanded}
            onToggleExpand={() => setIsComparisonExpanded((prev) => !prev)}
          />
        </Suspense>
      ) : panelView === 'history' ? (
        <Suspense fallback={LazyViewFallback}>
          <VersionHistoryView
            activeTab={activeTab}
            versions={historyList}
            onClose={onClose}
            onSwitchToComparison={() => setPanelView('comparison')}
          />
        </Suspense>
      ) : panelView === 'resources' ? (
        <Suspense fallback={LazyViewFallback}>
          <ResourcesView
            activeTab={activeTab}
            onClose={onClose}
            onSwitchToMetadata={() => setPanelView('metadata')}
          />
        </Suspense>
      ) : (
        <div className="flex-1 p-4 space-y-5 overflow-y-auto">
          <ModelInfoSection
            activeTab={activeTab}
            latest={latest}
            formattedSize={formattedSize}
            lastModifiedTime={lastModifiedTime}
            isLocked={isLocked}
            onToggleLock={handleToggleLock}
          />

          {/* Diagram Thumbnail Preview */}
          <LivePreview activeTab={activeTab} />

          {/* Model Health Score & Integrity Checker */}
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
                <Activity className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                Model Health Score
              </h3>
              <span className={`text-xs font-black ${healthColor}`}>{healthScore}%</span>
            </div>

            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-3 overflow-hidden">
              <div
                className="bg-indigo-500 h-2 rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${healthScore}%`,
                  backgroundColor: healthScore < 50 ? '#ef4444' : healthScore < 85 ? '#f59e0b' : '#22c55e',
                }}
              />
            </div>

            <div className={`flex justify-between p-2.5 rounded border ${healthBg} ${healthBorder}`}>
              <div className="text-center">
                <div className={`text-lg font-bold ${healthColor}`}>{errorCount}</div>
                <div className="text-[9px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mt-0.5">
                  Errors
                </div>
              </div>
              <div className="w-px bg-gray-300 dark:bg-gray-600 opacity-50" />
              <div className="text-center">
                <div className={`text-lg font-bold ${healthColor}`}>{warningCount}</div>
                <div className="text-[9px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mt-0.5">
                  Warnings
                </div>
              </div>
            </div>

            <IntegrityChecker />
          </div>

          {/* Quick Version History Log */}
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center mb-3">
              <History className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
              <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200">Version History</h3>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {historyList.length === 0 ? (
                <p className="text-[10px] text-gray-500 italic">No versions saved yet.</p>
              ) : (
                historyList.map((v, i) => (
                  <div
                    key={v.id}
                    className="flex flex-col bg-gray-50 dark:bg-gray-800/50 p-2 rounded border border-gray-100 dark:border-gray-800"
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
                        {new Date(v.timestamp).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {i === 0 && (
                          <span className="ml-1.5 text-[9px] bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 px-1 rounded">
                            Latest
                          </span>
                        )}
                      </span>
                      {i !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent('restore-version', { detail: { tab: activeTab, version: v } })
                            );
                          }}
                          className="text-[9px] flex items-center text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300"
                        >
                          <RotateCcw className="w-2.5 h-2.5 mr-0.5" /> Restore
                        </button>
                      )}
                    </div>
                    <div className="text-[9px] text-gray-500 line-clamp-1">{v.description || 'Auto-save'}</div>
                    <div className="text-[9px] text-gray-400 mt-0.5">
                      By {v.author} &bull; {Math.round(new Blob([v.data || '']).size / 1024)} KB
                    </div>
                  </div>
                ))
              )}
            </div>
            <button
              type="button"
              id="open-history-sidebar-from-metadata-button"
              onClick={() => setPanelView('history')}
              className="w-full mt-2 py-1.5 px-2.5 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-blue-200/60 dark:border-blue-800/40"
            >
              <History className="w-3.5 h-3.5" />
              <span>View Full Version History ({historyList.length})</span>
            </button>
            <button
              type="button"
              id="open-version-comparison-button"
              onClick={() => setPanelView('comparison')}
              className="w-full mt-1.5 py-1.5 px-2.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-purple-700 dark:text-purple-300 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-purple-200/60 dark:border-purple-800/40"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare Versions (Visual Diff)</span>
            </button>
          </div>

          <ExportShareSection activeTab={activeTab} />

          {/* Keyboard Shortcuts Configuration */}
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
            <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-2 flex items-center">
              <Keyboard className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
              Keyboard Shortcuts
            </h3>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-relaxed">
              Configure custom key bindings for common modeling actions.
            </p>
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(true)}
              className="w-full flex items-center justify-center gap-1.5 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50 px-3 py-1.5 rounded text-xs font-medium transition-colors"
            >
              <Keyboard className="w-3.5 h-3.5" />
              Manage Key Bindings
            </button>
          </div>

          {/* Auto-Layout Action */}
          {activeTab === 'bpmn' && (
            <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-2 flex items-center">
                <Wand2 className="w-3.5 h-3.5 mr-1.5 text-purple-500" />
                Auto-Layout
              </h3>
              <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-relaxed">
                Instantly clean up messy nodes and connectors using the layout engine.
              </p>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('trigger-auto-layout', { detail: { tab: activeTab } }))}
                className="w-full flex items-center justify-center gap-1.5 bg-purple-50 dark:bg-purple-900/30 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50 px-3 py-1.5 rounded text-xs font-medium transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Clean Up Diagram
              </button>
            </div>
          )}

          <ModelStatisticsSection modelStats={modelStats} />

          <TaggingAndIdSection activeTab={activeTab} />

          {/* Cleanup Helper */}
          <CleanupHelper activeTab={activeTab} />

          {/* Resource Assignment */}
          <ResourceAssigner activeTab={activeTab} />

          {(activeTab === 'bpmn' || activeTab === 'dmn') && (
            <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-3">Process Variables</h3>
              <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40 rounded text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">Primary Key:</span>
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-300">GSID</span>
                </div>
                {activeTab === 'dmn' && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-600 dark:text-gray-400">Inputs:</span>
                      <span className="font-mono font-bold text-[10px] text-gray-800 dark:text-gray-200">
                        POL, POD, ContainerType
                      </span>
                    </div>
                    <div className="flex justify-between mt-1">
                      <span className="text-gray-600 dark:text-gray-400">Outputs:</span>
                      <span className="font-mono font-bold text-[10px] text-gray-800 dark:text-gray-200">
                        CarrierName, TransitTime, BaseRate
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1 tracking-wider">
              Documentation / Notes
            </label>
            <textarea
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 rounded text-sm h-24 italic text-gray-600 dark:text-gray-300 focus:outline-none"
              placeholder="Optional business rule context..."
              readOnly
              value={latest?.description || 'Default system configuration.'}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
