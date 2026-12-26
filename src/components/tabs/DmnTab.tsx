import ErrorBoundary from '../layout/ErrorBoundary';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useModeler } from '../../hooks/shared/useModeler';
import { dmnXml } from '../../data/schemas';
import { VersionSnapshot } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useValidation } from '../../context/ValidationContext';
import { useAdvancedPdfExport } from '../../hooks/export/useAdvancedPdfExport';
import { useMarkdownExport } from '../../hooks/export/useMarkdownExport';
import { useImageExport } from '../../hooks/export/useImageExport';
import { useGlobalSearch } from '../../hooks/shared/useGlobalSearch';
import { validateDmn } from '../../lib/validation';
import { validateUploadFileSize, sanitizeUploadedXml } from '../../lib/uploadSanitizer';
import {
  DEFAULT_MODELER_USER,
  loadInitialModelData,
  resolveVersionPayload,
  formatRestoreSnapshotDescription,
  exportModelToFile,
  safeApplyCanvasViewport,
  ensureDmnDiagramLayout
} from '../../config/modelerUtils';
const CompareModal = React.lazy(() => import('../modals/CompareModal'));
const TemplatesDrawer = React.lazy(() => import('../drawers/TemplatesDrawer'));
const LayoutSnapshotsPanel = React.lazy(() => import('../panels/LayoutSnapshotsPanel'));
const InfoDrawer = React.lazy(() => import('../drawers/InfoDrawer'));
import DmnRulesPanel from '../panels/DmnRulesPanel';
import DmnSpreadsheetEditor from '../modeler/DmnSpreadsheetEditor';
import IncotermsPanel from '../panels/IncotermsPanel';
import DmnSimulatorDrawer from '../drawers/DmnSimulatorDrawer';
const CommentsDrawer = React.lazy(() => import('../drawers/CommentsDrawer'));

import { useDmnRuleAnalysis } from '../../hooks/dmn/useDmnRuleAnalysis';
import { useDmnTableVisualWarnings } from '../../hooks/dmn/useDmnTableVisualWarnings';
import { useDmnTableKeyboardNav } from '../../hooks/dmn/useDmnTableKeyboardNav';
import { useDmnLint } from '../../hooks/dmn/useDmnLint';
import ValidationSummaryPanel from '../panels/ValidationSummaryPanel';
import { useTabViewportControls } from '../../hooks/shared/useTabViewportControls';
import { useViewportPersistence } from '../../hooks/shared/useViewportPersistence';
import { DecisionTableConflictBar } from '../modeler/DecisionTableConflictBar';
import { RuleSuggestionModal } from '../modeler/RuleSuggestionModal';
import { RuleIssue } from '../../lib/dmn/dmnConflictAnalyzer';

import ModelerToolbar from '../modeler/ModelerToolbar';
import DiagramLockBanner from '../modeler/DiagramLockBanner';
import HistoryPanel from '../panels/HistoryPanel';
import { Info, FileSpreadsheet, Code2 } from 'lucide-react';
const DmnRateSheetCsvImporterModal = React.lazy(() => import('../dmn/DmnRateSheetCsvImporterModal'));
const FeelSandboxModal = React.lazy(() => import('../dmn/FeelSandboxModal'));
import { useShortcuts } from '../../hooks/shared/useShortcuts';
import { useDmnHistory } from '../../hooks/dmn/useDmnHistory';
import { useCanvasFileDrop } from '../../hooks/shared/useCanvasFileDrop';
import { useUnsavedGuard } from '../../hooks/shared/useUnsavedGuard';
import CanvasFileDropOverlay from '../modeler/CanvasFileDropOverlay';
import DiagramLoadingOverlay from '../modeler/DiagramLoadingOverlay';
import UnsavedChangesGuardBanner from '../modeler/UnsavedChangesGuardBanner';
import { useDiagramThumbnail } from '../../hooks/shared/useDiagramThumbnail';
import { useCleanupOrphans } from '../../hooks/bpmn/useCleanupOrphans';
import FloatingNavControls from '../layout/FloatingNavControls';

interface DmnTabProps {
  isActive?: boolean;
}

export default function DmnTab({ isActive = true }: DmnTabProps = {}) {
  const user = DEFAULT_MODELER_USER;
  const canEdit = user.canEdit;
  const [containerNode, setContainerNode] = useState<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{ elementId: string, x: number, y: number, initialName: string, elementType: string } | null>(null);
  const [initialData, setInitialData] = useState<string | undefined>(undefined);
  const [busyLoadingMessage, setBusyLoadingMessage] = useState<string | null>(null);

  useEffect(() => {
    const queued = useWorkspaceStore.getState().consumePendingTemplateLoad('dmn');
    if (queued?.data) {
      const { xml: recoveredXml } = ensureDmnDiagramLayout(queued.data);
      setInitialData(recoveredXml);
      setCurrentXml(recoveredXml);
      if (queued.name) {
        useWorkspaceStore.getState().setModelMetadata('dmn', { title: queued.name });
        setDmnToast({ message: `Loaded template "${queued.name}".`, type: 'success' });
      }
      return;
    }
    loadInitialModelData('dmn', dmnXml).then(payload => {
      const { xml: recoveredXml } = ensureDmnDiagramLayout(payload);
      setInitialData(recoveredXml);
      setCurrentXml(recoveredXml);
    });
  }, []);
  const {
    modeler,
    modelerRef,
    remoteCursors,
    isLoading: isModelerLoading,
    loadingMessage: modelerLoadingMessage,
  } = useModeler({
    type: 'dmn',
    container: containerNode,
    canEdit,
    userName: user?.name || 'User',
    initialData
  });

  const { handleUndo, handleRedo, canUndo, canRedo } = useDmnHistory(modelerRef, canEdit, modeler);

  const handleViewportResetToast = useCallback(() => {
    setDmnToast({ message: 'Viewport reset and DMN view recentered.', type: 'info' });
  }, []);

  const {
    handlePan,
    handleZoomIn,
    handleZoomOut,
    handleResetZoom,
    handleResetViewport,
  } = useTabViewportControls({
    type: 'dmn',
    isActive,
    modelerRef,
    containerNode,
    onViewportReset: handleViewportResetToast,
  });

  useViewportPersistence({
    type: 'dmn',
    isActive,
    modeler,
    modelerRef,
    containerNode,
  });

  // Capture table/container scroll events in DMN
  useEffect(() => {
    if (!containerNode) return;
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && (target === containerNode || target.classList?.contains('tjs-table-container') || target.classList?.contains('tjs-container'))) {
        useWorkspaceStore.getState().setTabViewport('dmn', {
          scroll: { x: target.scrollLeft, y: target.scrollTop }
        });
      }
    };
    containerNode.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => {
      containerNode.removeEventListener('scroll', handleScroll, { capture: true });
    };
  }, [containerNode]);
  const [showHistory, setShowHistory] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState<VersionSnapshot[]>([]);
  const [selectedElement, setSelectedElement] = useState<{ id: string; type: string; name: string } | null>(null);
  const [isRulesPanelOpen, setIsRulesPanelOpen] = useState(false);
  const [isSpreadsheetOpen, setIsSpreadsheetOpen] = useState(false);
  const [isIncotermsOpen, setIsIncotermsOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [dmnToast, setDmnToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' | 'error' } | null>(null);
  const [isCsvImporterOpen, setIsCsvImporterOpen] = useState(false);
  const [csvImporterXml, setCsvImporterXml] = useState('');
  const [isFeelSandboxOpen, setIsFeelSandboxOpen] = useState(false);

  useEffect(() => {
    if (dmnToast) {
      const timer = setTimeout(() => setDmnToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [dmnToast]);

  const handleOpenCsvImporter = useCallback(async () => {
    try {
      if (modelerRef.current) {
        const { xml } = await modelerRef.current.saveXML({ format: true });
        setCsvImporterXml(xml || dmnXml);
      } else {
        setCsvImporterXml(dmnXml);
      }
      setIsCsvImporterOpen(true);
    } catch (err) {
      console.error('Failed to read DMN XML for CSV importer:', err);
      setDmnToast({ message: 'Unable to open rate sheet CSV importer right now.', type: 'error' });
    }
  }, [modelerRef]);

  const handleApplyCsvXml = useCallback(async (updatedXml: string, summary: string) => {
    try {
      setCurrentXml(updatedXml);
      if (modelerRef.current) {
        await modelerRef.current.importXML(updatedXml);
      }
      setIsCsvImporterOpen(false);
      setDmnToast({ message: summary, type: 'success' });
    } catch (err: any) {
      console.error('Failed to apply imported CSV rules to DMN:', err);
      setDmnToast({ message: 'Failed to apply CSV rules: ' + (err?.message || 'Invalid DMN XML'), type: 'error' });
    }
  }, [modelerRef]);
  const [isLayoutSnapshotsOpen, setIsLayoutSnapshotsOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [activeDecisionId, setActiveDecisionId] = useState<string | undefined>(undefined);
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const [currentXml, setCurrentXml] = useState<string>('');
  const [activeView, setActiveView] = useState<string>('drd');
  const [selectedRuleIssue, setSelectedRuleIssue] = useState<RuleIssue | null>(null);
  const [isLintingEnabled, setIsLintingEnabled] = useState(true);
  const { validationErrors, setValidationErrors } = useValidation();

  // Active validation linting for DMN diagrams
  useDmnLint(modelerRef, isLintingEnabled);

  // Re-import XML and preserve view when applying rule suggestions
  const handleXmlChange = async (newXml: string) => {
    if (!modelerRef.current) return;
    try {
      setCurrentXml(newXml);
      await modelerRef.current.importXML(newXml);
      if (activeView === 'decisionTable' && activeDecisionId) {
        const views = modelerRef.current.getViews();
        const targetView = views.find((v: any) => v.id === activeDecisionId || v.element?.id === activeDecisionId);
        if (targetView) {
          await modelerRef.current.open(targetView);
        }
      }
    } catch (err) {
      console.error('Error importing updated XML after resolution:', err);
    }
  };

  // Rule conflict and overlap analyzer
  const {
    tables,
    activeTableAnalysis,
    analysisResults,
    totalConflicts,
    totalOverlaps,
    totalShadows,
    totalGaps,
    hasIssues,
    applySuggestion,
    injectSampleConflict,
    autoResolveSafeIssues
  } = useDmnRuleAnalysis({
    xml: currentXml || initialData || dmnXml,
    activeDecisionId,
    onXmlChange: handleXmlChange
  });

  // Inject visual warning indicators directly into decision table row numbers
  useDmnTableVisualWarnings({
    containerNode,
    activeView,
    tableAnalysis: activeTableAnalysis,
    onSelectIssue: (issue) => setSelectedRuleIssue(issue)
  });

  // Comprehensive keyboard navigation (Arrow keys, Enter to edit, Tab to jump next col)
  useDmnTableKeyboardNav({
    containerNode,
    activeView,
    modeler: modelerRef.current || modeler,
    canEdit
  });

  useEffect(() => {
    if (!modelerRef.current) return;
    
    const attachLongPress = (viewer: any) => {
      const eventBus = viewer.get('eventBus', false);
      if (!eventBus) return;
      
      let pressTimer: any;
      let isPressing = false;
      let startX = 0;
      let startY = 0;

      const handlePointerDown = (e: any) => {
        const { element, originalEvent } = e;
        if (!element || element.type === 'dmn:Definitions') return;
        if (originalEvent.button !== 0) return; // Only left click / touch
        
        isPressing = true;
        startX = originalEvent.clientX;
        startY = originalEvent.clientY;
        
        pressTimer = setTimeout(() => {
          if (isPressing && canEdit) {
            const businessObject = element.businessObject;
            setContextMenu({
              elementId: element.id,
              x: originalEvent.clientX,
              y: originalEvent.clientY,
              initialName: businessObject.name || '',
              elementType: element.type
            });
            isPressing = false;
          }
        }, 600);
      };

      const handlePointerUp = () => {
        isPressing = false;
        if (pressTimer) clearTimeout(pressTimer);
      };

      const handlePointerMove = (e: any) => {
        if (isPressing) {
          const dx = Math.abs(e.originalEvent.clientX - startX);
          const dy = Math.abs(e.originalEvent.clientY - startY);
          if (dx > 5 || dy > 5) {
            isPressing = false;
            if (pressTimer) clearTimeout(pressTimer);
          }
        }
      };

      eventBus.on('element.mousedown', handlePointerDown);
      eventBus.on('element.mouseup', handlePointerUp);
      eventBus.on('element.mousemove', handlePointerMove);
      eventBus.on('element.click', handlePointerUp);

      return () => {
        eventBus.off('element.mousedown', handlePointerDown);
        eventBus.off('element.mouseup', handlePointerUp);
        eventBus.off('element.mousemove', handlePointerMove);
        eventBus.off('element.click', handlePointerUp);
      };
    };

    let cleanup: any;
    
    const onViewsChanged = () => {
      if (cleanup) cleanup();
      const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
      if (viewer && viewer.get('eventBus', false)) {
        cleanup = attachLongPress(viewer);
      }
    };

    // In DMN, views.changed is fired when switching between DRD and Decision Table
    if (typeof modeler.on === 'function') {
      modeler.on('views.changed', onViewsChanged);
    }

    return () => {
      if (cleanup) cleanup();
      if (typeof modeler.off === 'function') {
        modeler.off('views.changed', onViewsChanged);
      }
    };
  }, [modeler, canEdit]);

  const {
    pendingAction: pendingGuardAction,
    isProcessing: isGuardProcessing,
    requestGuardedAction,
    confirmSaveAndProceed,
    confirmDiscardAndProceed,
    cancelPendingAction,
  } = useUnsavedGuard('dmn');

  useEffect(() => {
    const handleRestore = async (e: any) => {
      if (e.detail?.tab === 'dmn') {
        const v = e.detail.version;
        const skipGuard = Boolean(e.detail?.skipGuard);
        const fromBundle = Boolean(e.detail?.fromBundle);
        const fromCrossTab = Boolean(e.detail?.fromCrossTab);
        const skipSnapshot = Boolean(e.detail?.skipSnapshot) || fromBundle || fromCrossTab;
        const silent = Boolean(e.detail?.silent);
        const openDecisionId = typeof e.detail?.openDecisionId === 'string' ? e.detail.openDecisionId : '';
        const onClaim = typeof e.detail?.onClaim === 'function' ? e.detail.onClaim : undefined;
        const onComplete = typeof e.detail?.onComplete === 'function' ? e.detail.onComplete : undefined;
        if (!v || !modelerRef.current) return;
        onClaim?.();
        const verLabel = v.version
          ? `${v.version}${v.timestamp ? ` (${new Date(v.timestamp).toLocaleTimeString()})` : ''}`
          : (v.description || (v.timestamp ? new Date(v.timestamp).toLocaleString() : 'selected version'));

        const performRestore = async () => {
          setBusyLoadingMessage(
            fromBundle
              ? 'Restoring DMN from ZIP bundle...'
              : fromCrossTab
              ? `Reloading latest DMN (${verLabel})...`
              : `Loading ${verLabel}...`
          );
          try {
            if (fromBundle) {
              useWorkspaceStore.getState().consumePendingTemplateLoad('dmn');
            }
            const rawXml = await resolveVersionPayload(v);
            if (!rawXml || !modelerRef.current) {
              if (!silent) {
                setDmnToast({
                  message: 'Skipped corrupted or unavailable DMN snapshot payload.',
                  type: 'error',
                });
              }
              onComplete?.({ ok: false, error: 'DMN snapshot payload is unavailable.' });
              return;
            }
            const { xml, recovered } = ensureDmnDiagramLayout(rawXml);
            if (recovered) {
              setBusyLoadingMessage('Synthesizing missing DMN diagram layout...');
            }
            await modelerRef.current.importXML(xml);
            setCurrentXml(xml);
            if (!skipSnapshot) {
              useWorkspaceStore.getState().saveSnapshot(
                'dmn',
                xml,
                user.name,
                v.timestamp ? formatRestoreSnapshotDescription(v.timestamp) : `Restored ${verLabel}`
              );
            } else {
              useWorkspaceStore.getState().setUnsavedChanges('dmn', false);
            }
            window.dispatchEvent(new CustomEvent('provide-model-xml', { detail: { tab: 'dmn', xml } }));
            const views = modelerRef.current.getViews();
            if (views && views.length > 0) {
              const targetTableView = openDecisionId
                ? views.find(
                    (vw: any) =>
                      vw.type === 'decisionTable' && vw.element?.id === openDecisionId
                  )
                : null;
              modelerRef.current.open(targetTableView || views[0]);
            }
            if (!silent) {
              setDmnToast({
                message: fromBundle
                  ? `Restored DMN model from ZIP project bundle.${recovered ? ' Auto-generated missing DRD layout.' : ''}`
                  : fromCrossTab
                  ? `Reloaded DMN model (${verLabel}) from local storage.${recovered ? ' Auto-generated missing DRD layout.' : ''}`
                  : `Restored DMN model to ${verLabel}.${recovered ? ' Auto-generated missing DRD layout.' : ''}`,
                type: 'success',
              });
            }
            onComplete?.({ ok: true });
          } catch (err: any) {
            console.error('Failed to restore:', err);
            if (!silent) {
              setDmnToast({ message: 'Failed to restore DMN version.', type: 'error' });
            }
            onComplete?.({ ok: false, error: 'Failed to reload DMN model.' });
          } finally {
            setBusyLoadingMessage(null);
          }
        };

        if (skipGuard) {
          await performRestore();
          return;
        }

        requestGuardedAction({
          kind: 'restore',
          label: verLabel,
          execute: performRestore,
        });
      }
    };
    const handleOpenDecision = (e: Event) => {
      const decisionId = (e as CustomEvent)?.detail?.decisionId;
      if (!decisionId || !modelerRef.current) return;
      try {
        const views = modelerRef.current.getViews?.() || [];
        const targetView =
          views.find((vw: any) => vw.type === 'decisionTable' && vw.element?.id === decisionId) ||
          views.find((vw: any) => vw.type === 'decisionTable');
        if (targetView) {
          modelerRef.current.open(targetView);
        }
      } catch {
        // Ignore if modeler is still initializing
      }
    };
    window.addEventListener('restore-version', handleRestore);
    window.addEventListener('open-dmn-decision', handleOpenDecision);
    return () => {
      window.removeEventListener('restore-version', handleRestore);
      window.removeEventListener('open-dmn-decision', handleOpenDecision);
    };
  }, [user.name, requestGuardedAction]);

  const handleContextMenuSave = (newName: string) => {
    if (contextMenu && modelerRef.current) {
      const viewer = modelerRef.current.getActiveViewer();
      if (viewer) {
        const modeling = viewer.get('modeling', false);
        const elementRegistry = viewer.get('elementRegistry', false);
        if (modeling && elementRegistry) {
          const element = elementRegistry.get(contextMenu.elementId);
          if (element) {
            modeling.updateProperties(element, { name: newName });
          }
        }
      }
    }
    setContextMenu(null);
  };

  const { exportPDF } = useAdvancedPdfExport(modelerRef, containerNode, user.name);
  const { exportMD } = useMarkdownExport(modelerRef, user.name, 'dmn');
  const {
    exportSVG: handleExportSVG,
    exportPNG: handleExportPNG,
    isExporting: isImageExporting,
    notification: imageExportNotification,
    dismissNotification: dismissImageExportNotification
  } = useImageExport({
    modelerRef,
    containerNode,
    type: 'dmn',
    defaultTitle: 'dmn-decision'
  });
  useGlobalSearch(modelerRef, 'dmn');
  useDiagramThumbnail(modelerRef, 'dmn');
  useCleanupOrphans(modelerRef, 'dmn');
  useEffect(() => {
    const onOpenShortcuts = () => setIsShortcutsOpen(true);
    window.addEventListener('open-shortcuts', onOpenShortcuts);

    const onApplyBatchTags = (e: any) => {
      if (e.detail.tab === 'dmn') {
        const { tag } = e.detail;
        if (!modelerRef.current) return;
        
        const activeViewer = modelerRef.current.getActiveViewer();
        if (!activeViewer || !activeViewer.get) return;
        
        try {
          const selection = activeViewer.get('selection').get();
          if (selection && selection.length > 0) {
            const modeling = activeViewer.get('modeling');
            
            selection.forEach((el: any) => {
              const bo = el.businessObject;
              let newName = bo.name || '';
              if (!newName.includes(`[${tag}]`)) {
                 newName = `[${tag}] ${newName}`.trim();
              }
              modeling.updateProperties(el, { name: newName });
            });
            modelerRef.current.saveXML({ format: true }).then(({ xml }: any) => { saveSnapshot('dmn', xml, user.name, `Applied batch tag: ${tag}`); });
          }
        } catch(err) {
          // Ignore if selection or modeling is not available in current DMN view (e.g. decision table)
        }
      }
    };
    window.addEventListener('apply-batch-tags', onApplyBatchTags);

    const onOpenHistory = (e: any) => {
      if (!e.detail || e.detail.tab === 'dmn') {
        setShowHistory(true);
      }
    };
    window.addEventListener('open-history-sidebar', onOpenHistory);

    const onExportImage = (e: any) => {
      if (!e.detail || e.detail.tab === 'dmn') {
        if (e.detail?.format === 'png') {
          handleExportPNG();
        } else {
          handleExportSVG();
        }
      }
    };
    window.addEventListener('trigger-export-image', onExportImage);

    const onSaveSnapshotRequest = async (e: any) => {
      if (!e.detail || e.detail.tab === 'dmn') {
        if (!modelerRef.current) {
          e.detail?.onComplete?.(false);
          return;
        }
        try {
          const { xml } = await modelerRef.current.saveXML({ format: true });
          const desc = e.detail?.description || 'Manual Snapshot';
          const tag = e.detail?.tag;
          const isPinned = e.detail?.isPinned || false;
          const version = e.detail?.version;
          const saved = useWorkspaceStore.getState().saveSnapshot('dmn', xml, user.name, desc, tag, isPinned, undefined, version);
          if (!e.detail?.silent) {
            setDmnToast({ message: `DMN version ${saved.version || ''} saved successfully.`.replace(/\s+/g, ' '), type: 'success' });
          }
          e.detail?.onComplete?.(true);
        } catch (err) {
          console.error('Error saving snapshot:', err);
          if (!e.detail?.silent) {
            setDmnToast({ message: 'Failed to save DMN version snapshot.', type: 'error' });
          }
          e.detail?.onComplete?.(false);
        }
      }
    };
    const onRequestXml = async (e: any) => {
      if (!e.detail || e.detail.tab === 'dmn') {
        if (!modelerRef.current) return;
        try {
          const { xml } = await modelerRef.current.saveXML({ format: false });
          window.dispatchEvent(new CustomEvent('provide-model-xml', {
            detail: { tab: 'dmn', xml }
          }));
        } catch (err) {
          // ignore
        }
      }
    };
    window.addEventListener('save-snapshot-request', onSaveSnapshotRequest);
    window.addEventListener('request-model-xml', onRequestXml);

    return () => {
      window.removeEventListener('open-shortcuts', onOpenShortcuts);
      window.removeEventListener('apply-batch-tags', onApplyBatchTags);
      window.removeEventListener('open-history-sidebar', onOpenHistory);
      window.removeEventListener('trigger-export-image', onExportImage);
      window.removeEventListener('save-snapshot-request', onSaveSnapshotRequest);
      window.removeEventListener('request-model-xml', onRequestXml);
    };
  }, [handleExportSVG, handleExportPNG, user.name]);

  useShortcuts({
    'ctrl+s, cmd+s': (e) => { e.preventDefault(); handleSave(); },
    'ctrl+z, cmd+z': (e) => { e.preventDefault(); handleUndo(); },
    'ctrl+y, cmd+y, ctrl+shift+z, cmd+shift+z': (e) => { e.preventDefault(); handleRedo(); },
    'alt+h': (e) => { e.preventDefault(); setShowHistory(prev => !prev); },
    'alt+e': (e) => { e.preventDefault(); setIsSimulatorOpen(prev => !prev); },
    'alt+shift+s': (e) => { e.preventDefault(); handleExportSVG(); },
    'alt+shift+p': (e) => { e.preventDefault(); handleExportPNG(); },
    'shift+?': (e) => { e.preventDefault(); setIsShortcutsOpen(prev => !prev); },
  }, [canEdit, modeler, handleUndo, handleRedo, handleExportSVG, handleExportPNG], isActive);

  
  const versions = useWorkspaceStore(state => state.dmnVersions);
  const isLocked = useWorkspaceStore(state => state.lockedDiagrams?.['dmn'] || false);
  const saveSnapshot = useWorkspaceStore(state => state.saveSnapshot);

  const renderOverlays = React.useCallback(() => {
    if (!modelerRef.current) return;
    try {
      const activeViewer = modelerRef.current.getActiveViewer();
      if (!activeViewer) return;
      const overlays = activeViewer.get('overlays');
      if (!overlays) return;
      
      overlays.remove({ type: 'comment-badge' });

      if (isCommentsOpen) {
        const allComments = useWorkspaceStore.getState().comments.dmn || {};
        Object.entries(allComments).forEach(([elId, comments]) => {
          if (comments && (comments as any).length > 0) {
            try {
              const badge = document.createElement('div');
              badge.className = 'comment-badge';
              badge.setAttribute('data-element-id', elId);
              badge.textContent = String((comments as any).length);
              overlays.add(elId, 'comment-badge', {
                position: { bottom: 0, right: 0 },
                html: badge
              });
            } catch (e) {}
          }
        });
      }
    } catch (e) {}
  }, [isCommentsOpen]);

  useEffect(() => {
    renderOverlays();
  }, [renderOverlays, isCommentsOpen]);

  useEffect(() => {
    const container = containerNode;
    if (!container) return;

    const handleBadgeClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains('comment-badge')) {
        e.stopPropagation();
        const elId = target.getAttribute('data-element-id');
        if (elId && modelerRef.current) {
          try {
            const activeViewer = modelerRef.current.getActiveViewer();
            if (activeViewer) {
              const elementRegistry = activeViewer.get('elementRegistry');
              const selection = activeViewer.get('selection');
              const element = elementRegistry.get(elId);
              if (element && selection) {
                selection.select(element);
              }
            }
          } catch (err) {}
        }
      }
    };

    container.addEventListener('click', handleBadgeClick);
    return () => container.removeEventListener('click', handleBadgeClick);
  }, []);

  useEffect(() => {
    if (!modeler) return;
    
    let isMounted = true;
    let cleanupViewerListeners: (() => void) | null = null;

    const handleViewsChanged = (e: any) => {
      if (cleanupViewerListeners) {
        cleanupViewerListeners();
        cleanupViewerListeners = null;
      }

      const activeViewer = modeler.getActiveViewer();
      if (!activeViewer) return;
      
      const eventBus = activeViewer.get('eventBus', false);
      
      renderOverlays();
      setActiveView(e.activeView.type);

      // Sync latest XML to keep conflict analyzer continuously updated
      const syncCurrentXml = () => {
        modeler.saveXML({ format: true }).then(({ xml }: any) => {
          if (xml && isMounted) setCurrentXml(xml);
        }).catch(() => {});
      };

      syncCurrentXml();

      const detachFns: Array<() => void> = [];

      if (eventBus && typeof eventBus.on === 'function') {
        eventBus.on('commandStack.changed', syncCurrentXml);
        detachFns.push(() => eventBus.off('commandStack.changed', syncCurrentXml));

        if (e.activeView.type === 'drd') {
          const handleSelectionChanged = (ev: any) => {
            const selection = ev.newSelection;
            if (selection && selection.length > 0) {
              setSelectedElement({
                id: selection[0].id,
                type: selection[0].type,
                name: selection[0].businessObject?.name || ''
              });
              if (selection[0].type === 'dmn:Decision') {
                setActiveDecisionId(selection[0].id);
              }
            } else {
              setSelectedElement(null);
            }
          };
          eventBus.on('selection.changed', handleSelectionChanged);
          detachFns.push(() => eventBus.off('selection.changed', handleSelectionChanged));
        } else if (e.activeView.type === 'decisionTable') {
          const decId = e.activeView.element?.id || e.activeView.id;
          if (decId) {
            setActiveDecisionId(decId);
          }
          const handleCellSelectionChanged = () => {
            setSelectedElement({
              id: 'decision-table-cell',
              type: 'dmn:DecisionTable',
              name: 'Decision Logic Ruleset'
            });
          };
          eventBus.on('cellSelection.changed', handleCellSelectionChanged);
          detachFns.push(() => eventBus.off('cellSelection.changed', handleCellSelectionChanged));
        }
      }

      cleanupViewerListeners = () => {
        detachFns.forEach((fn) => {
          try {
            fn();
          } catch {
            // ignore cleanup errors on destroyed viewer
          }
        });
      };
    };
    
    modeler.on('views.changed', handleViewsChanged);

    return () => {
      isMounted = false;
      if (cleanupViewerListeners) {
        cleanupViewerListeners();
        cleanupViewerListeners = null;
      }
      if (typeof modeler.off === 'function') {
        modeler.off('views.changed', handleViewsChanged);
      }
    };
  }, [modeler]);

    useEffect(() => {
    const container = containerNode;
    if (container) {
      
    }
    return () => {
      if (container) {
        
      }
    };
  }, [user.name]);

  const handleSave = async () => {
    if (!canEdit) {
      setDmnToast({ message: 'Permission denied: Viewers cannot save changes.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const saved = saveSnapshot('dmn', xml, user.name, 'Manual Save');
      exportModelToFile('dmn', xml, `dmn-table-${saved.version || 'v1.0.0'}`);
      setDmnToast({ message: `DMN ${saved.version || ''} saved and downloaded as .dmn.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving DMN', err);
      setDmnToast({ message: 'Failed to save DMN model.', type: 'error' });
    }
  };

  const handleOpenDiff = async () => {
    const dmnVersions = useWorkspaceStore.getState().dmnVersions;
    let currentXml = '';
    try {
      if (modelerRef.current) {
        const res = await modelerRef.current.saveXML({ format: true });
        currentXml = res.xml;
      }
    } catch (e) {
      console.warn('Could not get current XML for diff', e);
    }

    if (dmnVersions.length >= 2) {
      setSelectedForCompare([dmnVersions[0], dmnVersions[1]]);
    } else if (dmnVersions.length === 1 && currentXml) {
      const currentSnapshot: VersionSnapshot = {
        id: 'current-working-copy',
        type: 'dmn',
        timestamp: Date.now(),
        data: currentXml,
        author: user.name || 'You (Current)',
        description: 'Current Working Copy'
      };
      setSelectedForCompare([currentSnapshot, dmnVersions[0]]);
    } else if (currentXml) {
      const baselineSnapshot: VersionSnapshot = {
        id: 'baseline-template',
        type: 'dmn',
        timestamp: Date.now() - 3600000,
        data: dmnXml,
        author: 'System Baseline',
        description: 'Standard SCM Template'
      };
      const currentSnapshot: VersionSnapshot = {
        id: 'current-working-copy',
        type: 'dmn',
        timestamp: Date.now(),
        data: currentXml,
        author: user.name || 'You (Current)',
        description: 'Current Working Copy'
      };
      setSelectedForCompare([currentSnapshot, baselineSnapshot]);
    } else {
      setShowHistory(true);
    }
  };

  const handleSaveSnapshot = async (desc: string, tag?: string, isPinned?: boolean, version?: string) => {
    if (!canEdit) {
      setDmnToast({ message: 'Permission denied: Edit mode required.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const saved = saveSnapshot('dmn', xml, user.name, desc, tag, isPinned, undefined, version);
      setDmnToast({ message: `DMN version ${saved.version || ''} saved successfully.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving snapshot', err);
      setDmnToast({ message: 'Failed to save snapshot.', type: 'error' });
    }
  };

  // Viewport pan/zoom/reset/bookmark controls are managed by useTabViewportControls above.

  const handleExport = async () => {
    if (!modelerRef.current) {
      setDmnToast({ message: 'DMN modeler is still initializing.', type: 'warning' });
      return;
    }
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const latestVer = useWorkspaceStore.getState().dmnVersions?.[0]?.version;
      exportModelToFile('dmn', xml, latestVer ? `dmn-table-${latestVer}` : undefined);
      setDmnToast({ message: 'DMN model downloaded as .dmn file.', type: 'success' });
    } catch (err) {
      console.error(err);
      setDmnToast({ message: 'Failed to download .dmn file.', type: 'error' });
    }
  };

  const processUploadedFile = useCallback((file: File) => {
    if (!canEdit) {
      setDmnToast({ message: 'Permission denied: Viewers cannot import schemas.', type: 'error' });
      return;
    }

    // File extension validation
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xml' && ext !== 'dmn') {
      setDmnToast({ message: 'Invalid file type. Please upload a .dmn or .xml file.', type: 'error' });
      return;
    }

    const sizeCheck = validateUploadFileSize(file);
    if (!sizeCheck.ok) {
      setDmnToast({ message: sizeCheck.error || 'Uploaded DMN file exceeds size limit.', type: 'error' });
      return;
    }

    if (!modelerRef.current) {
      setDmnToast({ message: 'DMN modeler is not ready yet. Please try again.', type: 'warning' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawXml = ev.target?.result as string;
      const sanitizedResult = sanitizeUploadedXml(rawXml, 'dmn');
      if (!sanitizedResult.ok || !sanitizedResult.sanitized) {
        setDmnToast({
          message: sanitizedResult.error || 'Uploaded .dmn file was rejected by safety checks.',
          type: 'error',
        });
        return;
      }

      const xml = sanitizedResult.sanitized;

      // Strict schema/content validation
      const errors = validateDmn(xml);
      if (errors.length > 0) {
        setDmnToast({ message: 'Validation failed for imported DMN: ' + errors[0], type: 'error' });
        return;
      }

      const applyImport = async () => {
        if (!modelerRef.current) return;
        setBusyLoadingMessage(`Importing ${file.name}...`);
        try {
          const { xml: layoutReadyXml, recovered } = ensureDmnDiagramLayout(xml);
          if (recovered) {
            setBusyLoadingMessage('Synthesizing missing DMN diagram layout...');
          }
          await modelerRef.current.importXML(layoutReadyXml);
          setCurrentXml(layoutReadyXml);
          const saved = saveSnapshot('dmn', layoutReadyXml, user.name, `Uploaded ${file.name}`);
          const notes: string[] = [];
          if (recovered) notes.push('auto-generated missing DRD layout');
          if (sanitizedResult.warnings.length > 0) notes.push(`sanitized: ${sanitizedResult.warnings[0]}`);
          const noteSuffix = notes.length > 0 ? ` (${notes.join('; ')})` : '';
          setDmnToast({
            message: `Loaded ${file.name} (${saved.version || 'v1.0.0'}) successfully.${noteSuffix}`,
            type: sanitizedResult.warnings.length > 0 ? 'warning' : 'success',
          });
          window.dispatchEvent(new CustomEvent('provide-model-xml', {
            detail: { tab: 'dmn', xml: layoutReadyXml }
          }));
          const views = modelerRef.current.getViews();
          if (views && views.length > 0) {
            modelerRef.current.open(views[0]);
          }
        } catch (err: any) {
          console.error('Import failed', err);
          setDmnToast({ message: 'Failed to display imported DMN table: ' + (err.message || 'Invalid DMN XML'), type: 'error' });
        } finally {
          setBusyLoadingMessage(null);
        }
      };

      requestGuardedAction({
        kind: 'upload',
        label: file.name,
        execute: applyImport,
      });
    };
    reader.onerror = () => {
      setDmnToast({ message: 'Failed to read the selected .dmn file.', type: 'error' });
    };
    reader.readAsText(file);
  }, [canEdit, requestGuardedAction, saveSnapshot, user.name]);

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processUploadedFile(file);
    }
    e.target.value = '';
  };

  const { isDraggingOver, draggedFileName, dropZoneProps } = useCanvasFileDrop({
    enabled: canEdit && !isLocked,
    acceptedExtensions: ['dmn', 'xml'],
    onFileDrop: processUploadedFile,
    onInvalidFile: (fileName) => {
      setDmnToast({
        message: `Unsupported file "${fileName}". Drop a .dmn or .xml decision file onto the DMN canvas.`,
        type: 'error',
      });
    },
  });

  const handleRevert = (v: VersionSnapshot) => {
    if (!canEdit) {
      setDmnToast({ message: 'Permission denied: Viewers cannot revert schemas.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    const verLabel = v.version ? `${v.version} (${new Date(v.timestamp).toLocaleTimeString()})` : new Date(v.timestamp).toLocaleString();

    const executeRevert = async () => {
      if (!modelerRef.current) return;
      setBusyLoadingMessage(`Restoring ${verLabel}...`);
      try {
        const rawXml = await resolveVersionPayload(v);
        if (!rawXml) {
          setDmnToast({ message: 'Version payload not found in local storage.', type: 'error' });
          return;
        }
        const { xml, recovered } = ensureDmnDiagramLayout(rawXml);
        await modelerRef.current.importXML(xml);
        setCurrentXml(xml);
        saveSnapshot('dmn', xml, user.name, `Restored from ${verLabel}`, undefined, false, v.viewport);
        setDmnToast({
          message: `Restored DMN model to ${verLabel}.${recovered ? ' Auto-generated missing DRD layout.' : ''}`,
          type: 'success',
        });
        window.dispatchEvent(new CustomEvent('provide-model-xml', {
          detail: { tab: 'dmn', xml }
        }));
        const views = modelerRef.current.getViews();
        if (views && views.length > 0) {
          modelerRef.current.open(views[0]);
        }
        if (v.viewport) {
          setTimeout(() => {
            const viewer = modelerRef.current?.getActiveViewer ? modelerRef.current.getActiveViewer() : null;
            const canvas = viewer?.get ? viewer.get('canvas', false) : null;
            if (canvas) {
              safeApplyCanvasViewport(canvas, v.viewport);
            }
            if (containerNode && v.viewport?.scroll && Number.isFinite(v.viewport.scroll.x) && Number.isFinite(v.viewport.scroll.y)) {
              containerNode.scrollLeft = v.viewport.scroll.x;
              containerNode.scrollTop = v.viewport.scroll.y;
            }
          }, 60);
        }
        setShowHistory(false);
      } catch (err: any) {
        setDmnToast({ message: 'Failed to revert version: ' + (err?.message || 'Corrupted data'), type: 'error' });
      } finally {
        setBusyLoadingMessage(null);
      }
    };

    requestGuardedAction({
      kind: 'restore',
      label: verLabel,
      execute: executeRevert,
    });
  };

  const handleCompareSelect = (v: VersionSnapshot) => {
    if (selectedForCompare.find((x) => x.id === v.id)) {
      setSelectedForCompare(selectedForCompare.filter((x) => x.id !== v.id));
    } else {
      if (selectedForCompare.length < 2) {
        setSelectedForCompare([...selectedForCompare, v]);
      }
    }
  };

  const handleCompareToCurrent = async (v: VersionSnapshot) => {
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const currentSnapshot = {
        id: 'current',
        timestamp: Date.now(),
        author: 'Current Workspace',
        description: 'Unsaved Changes',
        data: xml,
        type: 'dmn'
      };
      setSelectedForCompare([currentSnapshot as any, v]);
    } catch (e) {
      console.error(e);
    }
  };

  
  const handleGetXMLForTemplate = async () => {
    if (!modelerRef.current) return;
    const { xml } = await modelerRef.current.saveXML({ format: true });
    let svg = undefined;
    try {
      const viewer = modelerRef.current.getActiveViewer();
      if (viewer && typeof viewer.saveSVG === 'function') {
        const result = await viewer.saveSVG();
        svg = result.svg;
      }
    } catch (e) {}
    return { data: xml, svg };
  };

  const handleLoadExample = async (data: string, mode: 'replace' | 'merge' = 'replace') => {
    if (!canEdit) {
      setDmnToast({ message: 'Permission denied: Viewers cannot load templates.', type: 'error' });
      return;
    }
    
    if (mode === 'merge' && modelerRef.current) {
      try {
        const { xml: currentXml } = await modelerRef.current.saveXML({ format: true });
        
        const parser = new DOMParser();
        const currentDoc = parser.parseFromString(currentXml, 'text/xml');
        const newDoc = parser.parseFromString(data, 'text/xml');
        
        const currentDefinitions = currentDoc.getElementsByTagName('definitions')[0] || currentDoc.getElementsByTagName('dmn:definitions')[0];
        const newDefinitions = newDoc.getElementsByTagName('definitions')[0] || newDoc.getElementsByTagName('dmn:definitions')[0];
        
        if (currentDefinitions && newDefinitions) {
            // Append decisions
            const decisions = Array.from(newDefinitions.getElementsByTagName('decision') as any);
            decisions.forEach((d: any) => currentDefinitions.appendChild(d.cloneNode(true)));
            
            // Append DI shapes
            const currentDi = currentDoc.getElementsByTagName('dmndi:DMNDiagram')[0];
            const newDi = newDoc.getElementsByTagName('dmndi:DMNDiagram')[0];
            
            if (currentDi && newDi) {
                const shapes = Array.from(newDi.getElementsByTagName('dmndi:DMNShape'));
                shapes.forEach((s: any) => {
                    const cloned = s.cloneNode(true) as any;
                    // Offset standard merge to avoid overlap
                    const bounds = cloned.getElementsByTagName('dc:Bounds')[0];
                    if (bounds) {
                        const curX = parseFloat(bounds.getAttribute('x') || '0');
                        const curY = parseFloat(bounds.getAttribute('y') || '0');
                        bounds.setAttribute('x', String(curX + 300));
                        bounds.setAttribute('y', String(curY + 300));
                    }
                    currentDi.appendChild(cloned);
                });
            }
            
            const serializer = new XMLSerializer();
            const mergedXml = serializer.serializeToString(currentDoc);
            
            await modelerRef.current.importXML(mergedXml);
            const views = modelerRef.current.getViews();
            if (views && views.length > 0) {
              await modelerRef.current.open(views[0]);
              renderOverlays();
            }
            return;
        }
      } catch (e) {
        console.error("Merge failed", e);
      }
    }

    if (modelerRef.current) {
      setBusyLoadingMessage('Loading DMN template...');
      try {
        const { xml: layoutReadyXml } = ensureDmnDiagramLayout(data);
        await modelerRef.current.importXML(layoutReadyXml);
        setCurrentXml(layoutReadyXml);
        const views = modelerRef.current?.getViews();
        if (views && views.length > 0) {
          await modelerRef.current?.open(views[0]);
          renderOverlays();
        }
      } catch (err: any) {
        console.error(err);
        setDmnToast({ message: 'Failed to load DMN template.', type: 'error' });
      } finally {
        setBusyLoadingMessage(null);
      }
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col">
      <ModelerToolbar
        type="dmn"
        canEdit={canEdit}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onExportXML={handleExport}
        onExportSVG={handleExportSVG}
        onExportPNG={handleExportPNG}
        onShortcutsToggle={() => setIsShortcutsOpen(true)}
        onValidateRules={() => setIsRulesPanelOpen(!isRulesPanelOpen)}
        ruleIssuesCount={totalConflicts + totalOverlaps}
        onIncotermsToggle={() => setIsIncotermsOpen(!isIncotermsOpen)}
        onImport={handleImport}
        importAccept=".xml,.dmn"
        onSimulatorToggle={() => setIsSimulatorOpen(!isSimulatorOpen)}
        onTemplatesToggle={() => setIsTemplatesOpen(!isTemplatesOpen)}
        onLayoutSnapshotsToggle={() => setIsLayoutSnapshotsOpen(!isLayoutSnapshotsOpen)}
        onHistoryToggle={() => setShowHistory(!showHistory)}
        onDiffToggle={handleOpenDiff}
        onExportPDF={() => exportPDF(useWorkspaceStore.getState().comments['dmn'] || {}, validationErrors)}
        onInfoToggle={() => setIsInfoOpen(!isInfoOpen)}
        onCommentsToggle={() => setIsCommentsOpen(!isCommentsOpen)}
        onLoadTemplate={handleLoadExample}
        onResetViewport={handleResetViewport}
      />
      <ErrorBoundary>
        <div
          {...dropZoneProps}
          className="w-full h-full relative flex flex-col"
          style={{ overflow: 'hidden' }}
        >
          {/* Decision Table Conflict & Overlap Warning Bar */}
          {activeView === 'decisionTable' && (
            <DecisionTableConflictBar
              tableAnalysis={activeTableAnalysis}
              onApplySuggestion={applySuggestion}
              onInjectSampleConflict={injectSampleConflict}
              onAutoResolveSafe={autoResolveSafeIssues}
              onOpenRulesPanel={() => setIsRulesPanelOpen(true)}
              onOpenDiff={handleOpenDiff}
              canEdit={canEdit}
            />
          )}

          <DiagramLockBanner layer="dmn" />

          {/* Quick DMN Authoring Triggers */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsFeelSandboxOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-slate-800/95 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-semibold transition-colors cursor-pointer"
              title="Open interactive FEEL expression sandbox with live validation"
            >
              <Code2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>FEEL Sandbox</span>
            </button>
            {canEdit && !isLocked && (
              <button
                type="button"
                onClick={handleOpenCsvImporter}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-slate-800/95 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-semibold transition-colors cursor-pointer"
                title="Import carrier rate sheet CSV directly into DMN decision rules"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Import CSV Rates</span>
              </button>
            )}
          </div>

          <div 
            ref={setContainerNode} 
            className={`w-full h-full flex-1 ${isLocked ? 'locked-diagram' : ''}`}
          />

          <DiagramLoadingOverlay
            type="dmn"
            isVisible={isModelerLoading || Boolean(busyLoadingMessage)}
            message={busyLoadingMessage || modelerLoadingMessage}
          />

          <CanvasFileDropOverlay
            type="dmn"
            isVisible={isDraggingOver}
            fileName={draggedFileName}
          />

          <UnsavedChangesGuardBanner
            type="dmn"
            pendingAction={pendingGuardAction}
            isProcessing={isGuardProcessing}
            onSaveAndProceed={() =>
              confirmSaveAndProceed(() =>
                handleSaveSnapshot('Snapshot before upload/restore', 'Backup')
              )
            }
            onDiscardAndProceed={confirmDiscardAndProceed}
            onCancel={cancelPendingAction}
          />

          {/* Image Export Notification Toast */}
          {imageExportNotification && (
            <div className={`absolute top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md animate-fade-in pointer-events-auto ${
              imageExportNotification.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-100'
                : 'bg-rose-950/90 border-rose-500/50 text-rose-100'
            }`}>
              <span className={`w-2 h-2 rounded-full ${imageExportNotification.type === 'success' ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              <span className="text-xs font-semibold">{imageExportNotification.message}</span>
              <button
                onClick={dismissImageExportNotification}
                className="ml-2 text-white/70 hover:text-white text-xs font-bold px-1"
                aria-label="Close notification"
              >
                ✕
              </button>
            </div>
          )}

          {/* DMN Operational Feedback Toast */}
          {dmnToast && (
            <div className={`absolute top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md animate-fade-in pointer-events-auto ${
              dmnToast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
                : dmnToast.type === 'warning'
                ? 'bg-amber-950/95 border-amber-500/50 text-amber-100'
                : dmnToast.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                : 'bg-slate-900/95 border-slate-700 text-slate-100'
            }`}>
              <span className={`w-2 h-2 rounded-full ${
                dmnToast.type === 'success' ? 'bg-emerald-400' :
                dmnToast.type === 'warning' ? 'bg-amber-400' :
                dmnToast.type === 'error' ? 'bg-rose-400' : 'bg-blue-400'
              }`} />
              <span className="text-xs font-semibold">{dmnToast.message}</span>
              <button
                onClick={() => setDmnToast(null)}
                className="ml-2 text-white/70 hover:text-white text-xs font-bold px-1"
                aria-label="Close notification"
              >
                ✕
              </button>
            </div>
          )}

          {/* Active Validation Errors Summary Panel (Bottom-Right Corner) */}
          <ValidationSummaryPanel
            modelerRef={modelerRef}
            tabType="dmn"
            isLintingEnabled={isLintingEnabled}
            onToggleLinting={() => setIsLintingEnabled(prev => !prev)}
          />

          {/* Remote Collaboration Cursors */}
          {Object.values(remoteCursors).map((cursor, i) => {
             const colors = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#d946ef', '#f43f5e'];
             const color = colors[cursor.name.length % colors.length] || '#10b981';
             return (
            <div 
              key={i} 
              className="absolute pointer-events-none z-50 transition-all duration-100 ease-linear flex flex-col items-start"
              style={{ left: cursor.x, top: cursor.y }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="transform -rotate-12" style={{ color: color, fill: color }}>
                <path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
              </svg>
              <div className="text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap ml-2 mt-1" style={{ backgroundColor: color }}>
                {cursor.name}
              </div>
            </div>
          )})}

          {Object.values(remoteCursors).map((cursor, i) => (
            <div 
              key={i} 
              className="absolute pointer-events-none z-50 transition-all duration-100 ease-linear flex flex-col items-start"
              style={{ left: cursor.x, top: cursor.y }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-500 fill-emerald-500 transform -rotate-12">
                <path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
              </svg>
              <div className="bg-emerald-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap ml-2 mt-1">
                {cursor.name}
              </div>
            </div>
          ))}
        </div>
      </ErrorBoundary>

      <DmnSimulatorDrawer 
        isOpen={isSimulatorOpen} 
        onClose={() => setIsSimulatorOpen(false)} 
        modeler={modelerRef.current || modeler}
        dmnXml={currentXml || (versions.length > 0 ? versions[0].data : dmnXml)} 
        activeDecisionId={activeDecisionId || selectedElement?.id}
      />
      <InfoDrawer element={selectedElement} isOpen={isInfoOpen} onClose={() => setIsInfoOpen(false)} />
      <CommentsDrawer 
        modelType="dmn" 
        element={selectedElement} 
        isOpen={isCommentsOpen} 
        onClose={() => setIsCommentsOpen(false)} 
        onCommentAdded={renderOverlays}
      />

      <IncotermsPanel
        isOpen={isIncotermsOpen}
        onClose={() => setIsIncotermsOpen(false)}
        modeler={modeler}
      />
      <DmnSpreadsheetEditor isOpen={isSpreadsheetOpen} onClose={() => setIsSpreadsheetOpen(false)} modeler={modeler} />
      <DmnRulesPanel 
        isOpen={isRulesPanelOpen} 
        onClose={() => setIsRulesPanelOpen(false)} 
        modeler={modeler} 
      />
      <RuleSuggestionModal
        isOpen={Boolean(selectedRuleIssue)}
        onClose={() => setSelectedRuleIssue(null)}
        issue={selectedRuleIssue}
        tableAnalysis={activeTableAnalysis}
        onApplySuggestion={applySuggestion}
      />
      {showHistory && (
        <HistoryPanel
          type="dmn"
          versions={versions}
          canEdit={canEdit}
          userName={user.name}
          onClose={() => { setShowHistory(false); setCompareMode(false); setSelectedForCompare([]); }}
          onRevert={handleRevert}
          onSaveSnapshot={handleSaveSnapshot}
          compareMode={compareMode}
          onCompareToggle={(enabled) => { setCompareMode(enabled); setSelectedForCompare([]); }}
          selectedForCompare={selectedForCompare}
          onCompareSelect={handleCompareSelect}
          onCompareToCurrent={handleCompareToCurrent}
          getCurrentPayload={async () => {
            if (!modelerRef.current) return undefined;
            const { xml } = await modelerRef.current.saveXML({ format: true });
            return xml;
          }}
        />
      )}


      {activeView === 'drd' && (
        <div className="absolute bottom-6 left-1/2 transform -translate-x-1/2 bg-white/95 backdrop-blur px-5 py-2.5 rounded-full shadow-lg border border-blue-200 text-sm text-blue-800 flex items-center space-x-2 pointer-events-none z-10 animate-fade-in-up">
          <Info className="w-4 h-4 text-blue-600" />
          <span className="font-medium">Double-click the Decision shape (or click the table icon) to edit the routing rules.</span>
        </div>
      )}
      {selectedForCompare.length === 2 && (
        <React.Suspense fallback={<div className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/50 backdrop-blur-sm"><div className="bg-white p-6 rounded-lg shadow-xl text-sm font-medium text-gray-700 flex items-center"><svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Loading Diff Engine...</div></div>}>
          <CompareModal
          type="dmn"
          versionA={selectedForCompare[1]} // older
          versionB={selectedForCompare[0]} // newer
          onClose={() => setSelectedForCompare([])}
        />
        </React.Suspense>
      )}
      <React.Suspense fallback={null}>
        
        <TemplatesDrawer
          type="dmn"
          isOpen={isTemplatesOpen}
          canEdit={canEdit}
          onClose={() => setIsTemplatesOpen(false)}
          onLoadTemplate={(data, mode) => {
             handleLoadExample(data); // mode support?
             setIsTemplatesOpen(false);
          }}
          onSaveCurrent={handleGetXMLForTemplate}
        />
      </React.Suspense>
      {isLayoutSnapshotsOpen && (
        <React.Suspense fallback={null}>
          <LayoutSnapshotsPanel
            type="dmn"
            modeler={modeler}
            onClose={() => setIsLayoutSnapshotsOpen(false)}
            canEdit={canEdit}
          />
        </React.Suspense>
      )}
      <React.Suspense fallback={null}>
        <DmnRateSheetCsvImporterModal
          isOpen={isCsvImporterOpen}
          onClose={() => setIsCsvImporterOpen(false)}
          dmnXml={csvImporterXml}
          onApplyXml={handleApplyCsvXml}
        />
        <FeelSandboxModal
          isOpen={isFeelSandboxOpen}
          onClose={() => setIsFeelSandboxOpen(false)}
        />
      </React.Suspense>
      <FloatingNavControls onPan={handlePan} onResetZoom={handleResetZoom} onZoomIn={handleZoomIn} onZoomOut={handleZoomOut} />
    </div>
  );
}
