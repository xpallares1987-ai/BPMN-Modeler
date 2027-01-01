import ErrorBoundary from '../layout/ErrorBoundary';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useModeler } from '../../hooks/shared/useModeler';
import { bpmnXml } from '../../data/schemas';
import { VersionSnapshot } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useValidation } from '../../context/ValidationContext';
import { validateBpmn } from '../../lib/validation';
import { validateUploadFileSize, sanitizeUploadedXml } from '../../lib/uploadSanitizer';
import {
  DEFAULT_MODELER_USER,
  loadInitialModelData,
  resolveVersionPayload,
  formatRestoreSnapshotDescription,
  exportModelToFile,
  safeApplyCanvasViewport,
  ensureBpmnDiagramLayout
} from '../../config/modelerUtils';

import CompliancePanel from '../panels/CompliancePanel';
import ExtensionsDrawer from '../drawers/ExtensionsDrawer';
import RadialQuickActionMenu from '../modeler/RadialQuickActionMenu';

const CompareModal = React.lazy(() => import('../modals/CompareModal'));
const TemplatesDrawer = React.lazy(() => import('../drawers/TemplatesDrawer'));
const LayoutSnapshotsPanel = React.lazy(() => import('../panels/LayoutSnapshotsPanel'));
const InfoDrawer = React.lazy(() => import('../drawers/InfoDrawer'));
import BpmnPresetsPalette from '../modeler/BpmnPresetsPalette';
import BpmnSimulatorDrawer from '../drawers/BpmnSimulatorDrawer';
import BpmnSimulationModeOverlay from '../bpmn/BpmnSimulationModeOverlay';
const CommentsDrawer = React.lazy(() => import('../drawers/CommentsDrawer'));
import ModelerToolbar from '../modeler/ModelerToolbar';
const DocumentationModal = React.lazy(() => import('../modals/DocumentationModal'));
import HistoryPanel from '../panels/HistoryPanel';
import BpmnBreadcrumbs from '../modeler/BpmnBreadcrumbs';
import GhostBpmnViewer from '../modeler/GhostBpmnViewer';
import DiagramLockBanner from '../modeler/DiagramLockBanner';
import { Info, Compass, Puzzle, StickyNote, Wand2, RotateCcw, GitBranch, Play } from 'lucide-react';
import { useShortcuts } from '../../hooks/shared/useShortcuts';
import { useBpmnHistory } from '../../hooks/bpmn/useBpmnHistory';
import { useBpmnAutoLayout } from '../../hooks/bpmn/useBpmnAutoLayout';
import { useGlobalSearch } from '../../hooks/shared/useGlobalSearch';
import { useBpmnLint } from '../../hooks/bpmn/useBpmnLint';
import { useDiagramThumbnail } from '../../hooks/shared/useDiagramThumbnail';
import { useCleanupOrphans } from '../../hooks/bpmn/useCleanupOrphans';
import { useBpmnOverlays } from '../../hooks/bpmn/useBpmnOverlays';
import { useAdvancedPdfExport } from '../../hooks/export/useAdvancedPdfExport';
import { useMarkdownExport } from '../../hooks/export/useMarkdownExport';
import { useImageExport } from '../../hooks/export/useImageExport';
import FloatingNavControls from '../layout/FloatingNavControls';
import { useCanvasFileDrop } from '../../hooks/shared/useCanvasFileDrop';
import { useUnsavedGuard } from '../../hooks/shared/useUnsavedGuard';
import CanvasFileDropOverlay from '../modeler/CanvasFileDropOverlay';
import DiagramLoadingOverlay from '../modeler/DiagramLoadingOverlay';
import UnsavedChangesGuardBanner from '../modeler/UnsavedChangesGuardBanner';
import { useTabViewportControls } from '../../hooks/shared/useTabViewportControls';
import { useViewportPersistence } from '../../hooks/shared/useViewportPersistence';
import CostTrackerOverlay from '../modeler/CostTrackerOverlay';
import BpmnValidationOverlay from '../modeler/BpmnValidationOverlay';
import ValidationSummaryPanel from '../panels/ValidationSummaryPanel';
import { useCostTracker } from '../../hooks/shared/useCostTracker';
const IncotermsSyncModal = React.lazy(() => import('../modals/IncotermsSyncModal'));
const InteractiveDmnSimulator = React.lazy(() => import('../modeler/InteractiveDmnSimulator'));
const BpmnGatewayConditionModal = React.lazy(() => import('../bpmn/BpmnGatewayConditionModal'));

interface BpmnTabProps {
  isActive?: boolean;
}

export default function BpmnTab({ isActive = true }: BpmnTabProps = {}) {
  const user = DEFAULT_MODELER_USER;
  const canEdit = user.canEdit;
  const [containerNode, setContainerNode] = useState<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{ elementId: string, x: number, y: number, initialName: string, elementType: string } | null>(null);
  const [initialData, setInitialData] = useState<string | undefined>(undefined);
  const [busyLoadingMessage, setBusyLoadingMessage] = useState<string | null>(null);

  useEffect(() => {
    const queued = useWorkspaceStore.getState().consumePendingTemplateLoad('bpmn');
    if (queued?.data) {
      setInitialData(queued.data);
      if (queued.name) {
        useWorkspaceStore.getState().setModelMetadata('bpmn', { title: queued.name });
        setBpmnToast({ message: `Loaded template "${queued.name}".`, type: 'success' });
      }
      return;
    }
    loadInitialModelData('bpmn', bpmnXml).then(setInitialData);
  }, []);

  const {
    modeler,
    modelerRef,
    remoteCursors,
    isLoading: isModelerLoading,
    loadingMessage: modelerLoadingMessage,
  } = useModeler({
    type: 'bpmn',
    container: containerNode,
    canEdit,
    userName: user?.name || 'User',
    initialData
  });

  const [showHistory, setShowHistory] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState<VersionSnapshot[]>([]);
  const [selectedElement, setSelectedElement] = useState<{ id: string; type: string; name: string } | null>(null);
  
  // Drawers & Modals
  const [isRulesPanelOpen, setIsRulesPanelOpen] = useState(false);
  const [isLintingEnabled, setIsLintingEnabled] = useState(true);
  const [isIncotermsSyncOpen, setIsIncotermsSyncOpen] = useState(false);
  const [isInteractiveDmnOpen, setIsInteractiveDmnOpen] = useState(false);
  const [isExtensionsOpen, setIsExtensionsOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
    const [isDocsModalOpen, setIsDocsModalOpen] = useState(false);
  const [docsContent, setDocsContent] = useState('');
  const [isDocsLoading, setIsDocsLoading] = useState(false);
  const [isLayoutSnapshotsOpen, setIsLayoutSnapshotsOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [isStepSimulationOpen, setIsStepSimulationOpen] = useState(false);
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const snapToGrid = useWorkspaceStore(state => state.snapToGrid);
  const toggleSnapToGrid = useWorkspaceStore(state => state.toggleSnapToGrid);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [hiddenAnnotationCount, setHiddenAnnotationCount] = useState(0);
  const [gridToast, setGridToast] = useState<string | null>(null);
  const [bpmnToast, setBpmnToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' | 'error' } | null>(null);
  const [isGatewayEditorOpen, setIsGatewayEditorOpen] = useState(false);
  const [gatewayEditorXml, setGatewayEditorXml] = useState('');

  const handleOpenGatewayEditor = useCallback(async () => {
    try {
      if (modelerRef.current) {
        const { xml } = await modelerRef.current.saveXML({ format: true });
        setGatewayEditorXml(xml || bpmnXml);
      } else {
        setGatewayEditorXml(bpmnXml);
      }
      setIsGatewayEditorOpen(true);
    } catch (err) {
      console.error('Failed to read BPMN XML for gateway editor:', err);
      setBpmnToast({ message: 'Unable to open gateway condition editor right now.', type: 'error' });
    }
  }, [modelerRef]);

  const handleApplyGatewayXml = useCallback(async (updatedXml: string, summary: string) => {
    if (!modelerRef.current) return;
    try {
      await modelerRef.current.importXML(updatedXml);
      setIsGatewayEditorOpen(false);
      setBpmnToast({ message: summary, type: 'success' });
    } catch (err: any) {
      console.error('Failed to apply updated BPMN gateway XML:', err);
      setBpmnToast({ message: 'Failed to apply gateway conditions: ' + (err?.message || 'Invalid XML'), type: 'error' });
    }
  }, [modelerRef]);

  useEffect(() => {
    if (bpmnToast) {
      const timer = setTimeout(() => setBpmnToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [bpmnToast]);
  
  // Touch / Radial Menu State
  const [radialMenuState, setRadialMenuState] = useState<{
    isOpen: boolean;
    position: { x: number; y: number };
  }>({ isOpen: false, position: { x: 0, y: 0 } });
  const [touchRipple, setTouchRipple] = useState<{ x: number; y: number } | null>(null);
  const touchTimerRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const { validationErrors, setValidationErrors } = useValidation();
  const versions = useWorkspaceStore(state => state.bpmnVersions);
  const isLocked = useWorkspaceStore(state => state.lockedDiagrams?.['bpmn'] || false);

  useEffect(() => {
    if (!modeler) return;
    
    // bpmn-js relies on eventBus
    const attachLongPress = () => {
      const eventBus = modeler.get('eventBus');
      if (!eventBus) return;
      
      let pressTimer: any;
      let isPressing = false;
      let startX = 0;
      let startY = 0;

      const handlePointerDown = (e: any) => {
        const { element, originalEvent } = e;
        if (!element || element.type === 'bpmn:Process' || element.type === 'bpmn:Collaboration') return;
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

    const cleanup = attachLongPress();
    
    // Sometimes importXML replaces the event bus or elements, so we attach after import event too
    modeler.on('import.done', () => {
      if (cleanup) cleanup();
      attachLongPress();
    });

    return () => {
      if (cleanup) cleanup();
    };
  }, [modeler, canEdit]);

  const {
    pendingAction: pendingGuardAction,
    isProcessing: isGuardProcessing,
    requestGuardedAction,
    confirmSaveAndProceed,
    confirmDiscardAndProceed,
    cancelPendingAction,
  } = useUnsavedGuard('bpmn');

  useEffect(() => {
    const handleRestore = async (e: any) => {
      if (e.detail?.tab === 'bpmn') {
        const v = e.detail.version;
        const skipGuard = Boolean(e.detail?.skipGuard);
        const fromBundle = Boolean(e.detail?.fromBundle);
        const fromCrossTab = Boolean(e.detail?.fromCrossTab);
        const skipSnapshot = Boolean(e.detail?.skipSnapshot) || fromBundle || fromCrossTab;
        const silent = Boolean(e.detail?.silent);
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
              ? 'Restoring BPMN from ZIP bundle...'
              : fromCrossTab
              ? `Reloading latest BPMN (${verLabel})...`
              : `Loading ${verLabel}...`
          );
          try {
            if (fromBundle) {
              useWorkspaceStore.getState().consumePendingTemplateLoad('bpmn');
            }
            const rawXml = await resolveVersionPayload(v);
            if (!rawXml || !modelerRef.current) {
              if (!silent) {
                setBpmnToast({
                  message: 'Skipped corrupted or unavailable BPMN snapshot payload.',
                  type: 'error',
                });
              }
              onComplete?.({ ok: false, error: 'BPMN snapshot payload is unavailable.' });
              return;
            }
            if (!/<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(rawXml)) {
              setBusyLoadingMessage('Synthesizing missing BPMN diagram layout...');
            }
            const xml = await ensureBpmnDiagramLayout(rawXml);
            await modelerRef.current.importXML(xml);
            if (!skipSnapshot) {
              useWorkspaceStore.getState().saveSnapshot(
                'bpmn',
                xml,
                user.name,
                v.timestamp ? formatRestoreSnapshotDescription(v.timestamp) : `Restored ${verLabel}`
              );
            } else {
              useWorkspaceStore.getState().setUnsavedChanges('bpmn', false);
            }
            window.dispatchEvent(new CustomEvent('provide-model-xml', { detail: { tab: 'bpmn', xml } }));
            const canvas = modelerRef.current.get('canvas');
            if (canvas) safeApplyCanvasViewport(canvas, v.viewport, { fallbackFit: true });
            if (!silent) {
              setBpmnToast({
                message: fromBundle
                  ? 'Restored BPMN model from ZIP project bundle.'
                  : fromCrossTab
                  ? `Reloaded BPMN model (${verLabel}) from local storage.`
                  : `Restored BPMN model to ${verLabel}.`,
                type: 'success',
              });
            }
            onComplete?.({ ok: true });
          } catch (err: any) {
            console.error('Failed to restore:', err);
            if (!silent) {
              setBpmnToast({ message: 'Failed to restore BPMN version.', type: 'error' });
            }
            onComplete?.({ ok: false, error: 'Failed to reload BPMN model.' });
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
    window.addEventListener('restore-version', handleRestore);
    return () => window.removeEventListener('restore-version', handleRestore);
  }, [user.name, requestGuardedAction]);

  const handleContextMenuSave = (newName: string) => {
    if (contextMenu && modelerRef.current) {
      const modeling = modelerRef.current.get('modeling');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const element = elementRegistry.get(contextMenu.elementId);
      if (element) {
        modeling.updateProperties(element, { name: newName });
      }
    }
    setContextMenu(null);
  };

  const handleViewportResetToast = useCallback(() => {
    setBpmnToast({ message: 'Viewport reset and BPMN diagram recentered.', type: 'info' });
  }, []);

  const {
    handlePan,
    handleZoomIn,
    handleZoomOut,
    handleResetZoom,
    handleResetViewport,
  } = useTabViewportControls({
    type: 'bpmn',
    isActive,
    modelerRef,
    onViewportReset: handleViewportResetToast,
  });

  useViewportPersistence({
    type: 'bpmn',
    isActive,
    modeler,
    modelerRef,
    containerNode,
  });

  const { totalCost, costBreakdown, isLoading: isCostLoading } = useCostTracker(modelerRef);
  const bpmnComments = useWorkspaceStore(state => state.comments.bpmn);
  const allComments = bpmnComments || {};
  const { handleUndo, handleRedo, canUndo, canRedo } = useBpmnHistory(modelerRef, canEdit, modeler);
  const saveSnapshot = useWorkspaceStore(state => state.saveSnapshot);


  const handleGenerateDocs = async () => {
    if (!modelerRef.current) return;
    setIsDocsModalOpen(true);
    setIsDocsLoading(true);
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      // Zero-cost local parsing fallback
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xml, "text/xml");
      
      let markdown = "# Process Documentation\n\n";
      
      const processElements = xmlDoc.getElementsByTagName("bpmn:process");
      if (processElements.length > 0) {
        markdown += "## Processes Found\n";
        for (let i = 0; i < processElements.length; i++) {
          const id = processElements[i].getAttribute("id");
          const name = processElements[i].getAttribute("name") || id;
          markdown += `- **${name}**\n`;
        }
      }

      const tasks = xmlDoc.getElementsByTagName("bpmn:task");
      if (tasks.length > 0) {
        markdown += "\n## Key Tasks\n";
        for (let i = 0; i < tasks.length; i++) {
          const name = tasks[i].getAttribute("name");
          if (name) markdown += `- ${name.replace(/\n/g, ' ')}\n`;
        }
      }

      setDocsContent(markdown || 'No structural elements found.');
    } catch (e) {
      console.error(e);
      setDocsContent('Failed to generate documentation locally.');
    } finally {
      setIsDocsLoading(false);
    }
  };

  // Auto-color lanes on load or change
  useEffect(() => {
    if (!modeler || !canEdit) return;
    
    const applyLaneColors = () => {
      try {
        const elementRegistry = modeler.get('elementRegistry');
        const modeling = modeler.get('modeling');
        if (!elementRegistry || !modeling) return;

        const lanes = elementRegistry.filter((e: any) => e.type === 'bpmn:Lane');
        if (lanes.length === 0) return;

        // Distinct colors for roles
        const colors = [
          { fill: '#f0fdf4', stroke: '#22c55e' }, // green
          { fill: '#eff6ff', stroke: '#3b82f6' }, // blue
          { fill: '#fef2f2', stroke: '#ef4444' }, // red
          { fill: '#fffbeb', stroke: '#f59e0b' }, // amber
          { fill: '#fdf4ff', stroke: '#d946ef' }, // fuchsia
          { fill: '#f5f3ff', stroke: '#8b5cf6' }, // violet
        ];

        let colorIdx = 0;
        const roleColorMap = new Map<string, any>();

        const elementsToColor: Array<{ element: any; color: { fill: string; stroke: string } }> = [];

        for (const lane of lanes) {
          const role = lane.businessObject.name || lane.id;
          if (!roleColorMap.has(role)) {
            roleColorMap.set(role, colors[colorIdx % colors.length]);
            colorIdx++;
          }
          const c = roleColorMap.get(role);
          
          // Check if already colored to avoid infinite loops if triggered on change
          const di = lane.di;
          if (di.get('fill') !== c.fill || di.get('stroke') !== c.stroke) {
            elementsToColor.push({ element: lane, color: c });
          }
        }
        
        if (elementsToColor.length > 0) {
          // Group by color to apply efficiently
          for (const c of colors) {
             const group = elementsToColor.filter(x => x.color === c).map(x => x.element);
             if (group.length > 0) {
               modeling.setColor(group, c);
             }
          }
        }

      } catch (err) {
        // ignore
      }
    };

    modeler.on('import.done', applyLaneColors);
    modeler.on('commandStack.lane.add.postExecute', applyLaneColors);
    modeler.on('commandStack.elements.create.postExecute', applyLaneColors);

    // Initial check in case it's already imported
    applyLaneColors();

    return () => {
      modeler.off('import.done', applyLaneColors);
      modeler.off('commandStack.lane.add.postExecute', applyLaneColors);
      modeler.off('commandStack.elements.create.postExecute', applyLaneColors);
    };
  }, [modeler, canEdit]);

  // Toggle descriptive text annotations & associations to reduce visual clutter
  useEffect(() => {
    if (!modeler) return;
    const canvas = modeler.get('canvas');
    const elementRegistry = modeler.get('elementRegistry');
    if (!canvas || !elementRegistry) return;

    const updateAnnotationVisibility = () => {
      try {
        const allElements = elementRegistry.getAll();
        const annotationShapes = allElements.filter((e: any) => e.type === 'bpmn:TextAnnotation');
        const annotationIds = new Set(annotationShapes.map((e: any) => e.id));
        
        const annotationAssociations = allElements.filter((e: any) => 
          e.type === 'bpmn:Association' && (annotationIds.has(e.source?.id) || annotationIds.has(e.target?.id))
        );

        const targetElements = [...annotationShapes, ...annotationAssociations];
        setHiddenAnnotationCount(annotationShapes.length);

        targetElements.forEach((el: any) => {
          if (!showAnnotations) {
            canvas.addMarker(el.id, 'djs-annotation-hidden');
          } else {
            canvas.removeMarker(el.id, 'djs-annotation-hidden');
          }
        });
      } catch (e) {
        console.error('Failed to update annotation visibility', e);
      }
    };

    updateAnnotationVisibility();

    const eventBus = modeler.get('eventBus');
    eventBus.on('elements.changed', updateAnnotationVisibility);
    eventBus.on('root.set', updateAnnotationVisibility);
    eventBus.on('import.done', updateAnnotationVisibility);
    eventBus.on('commandStack.changed', updateAnnotationVisibility);

    return () => {
      eventBus.off('elements.changed', updateAnnotationVisibility);
      eventBus.off('root.set', updateAnnotationVisibility);
      eventBus.off('import.done', updateAnnotationVisibility);
      eventBus.off('commandStack.changed', updateAnnotationVisibility);
    };
  }, [modeler, showAnnotations]);

  const { 
    handleAutoLayout, 
    handleUndoAutoLayout, 
    handleCleanup, 
    isLayouting, 
    layoutNotification, 
    dismissNotification: dismissLayoutNotification, 
    handleAlign, 
    handleSnapSelectedToGrid, 
    previewXml, 
    acceptLayout, 
    rejectLayout 
  } = useBpmnAutoLayout(modelerRef, canEdit, saveSnapshot, user.name);

  const handleToggleSnapToGrid = useCallback(() => {
    toggleSnapToGrid();
    const isNowActive = useWorkspaceStore.getState().snapToGrid;
    setGridToast(isNowActive ? 'Snap to Grid: Active (10px alignment)' : 'Snap to Grid: Disabled');
    setTimeout(() => {
      setGridToast(null);
    }, 2000);
  }, [toggleSnapToGrid]);

  useEffect(() => {
    const onOpenShortcuts = () => setIsShortcutsOpen(true);
    window.addEventListener('open-shortcuts', onOpenShortcuts);

    const onOpenHistory = (e: any) => {
      if (!e.detail || e.detail.tab === 'bpmn') {
        setShowHistory(true);
      }
    };
    window.addEventListener('open-history-sidebar', onOpenHistory);

    const onAutoLayout = (e: any) => {
      if (!e.detail || e.detail.tab === 'bpmn') {
        handleAutoLayout();
      }
    };
    window.addEventListener('trigger-auto-layout', onAutoLayout);

    const onApplyBatchTags = (e: any) => {
      if (e.detail.tab === 'bpmn') {
        const { tag } = e.detail;
        if (!modelerRef.current) return;
        
        const selection = modelerRef.current.get('selection').get();
        if (selection.length === 0) return;

        const modeling = modelerRef.current.get('modeling');
        const bpmnFactory = modelerRef.current.get('bpmnFactory');
        
        selection.forEach((el: any) => {
          const bo = el.businessObject;
          const currentDocs = bo.get('documentation');
          let text = currentDocs && currentDocs.length > 0 ? currentDocs[0].text : '';
          text = text ? `${text}\n\nResource Tag: ${tag}` : `Resource Tag: ${tag}`;
          
          const newDoc = bpmnFactory.create('bpmn:Documentation', { text });
          
          let newName = bo.name || '';
          if (!newName.includes(`[${tag}]`)) {
             newName = `[${tag}] ${newName}`.trim();
          }

          modeling.updateProperties(el, {
            name: newName,
            documentation: [newDoc]
          });
        });
        
        try {
          modeling.setColor(selection, {
            fill: '#f3e8ff',
            stroke: '#7e22ce'
          });
        } catch(e) {
          console.warn('Coloring not supported on all elements');
        }
        
        modelerRef.current.saveXML({ format: true }).then(({ xml }: any) => { saveSnapshot('bpmn', xml, user.name, `Applied batch tag: ${tag}`); });
      }
    };
    window.addEventListener('apply-batch-tags', onApplyBatchTags);

    return () => {
      window.removeEventListener('trigger-auto-layout', onAutoLayout);
      window.removeEventListener('apply-batch-tags', onApplyBatchTags);
      window.removeEventListener('open-shortcuts', onOpenShortcuts);
      window.removeEventListener('open-history-sidebar', onOpenHistory);
    };
  }, [handleAutoLayout]);
  const { renderOverlays } = useBpmnOverlays(modelerRef, isCommentsOpen);
  useGlobalSearch(modelerRef, 'bpmn');
  useBpmnLint(modelerRef, isLintingEnabled);
  useDiagramThumbnail(modelerRef, 'bpmn');
  useCleanupOrphans(modelerRef, 'bpmn');
  const { exportPDF } = useAdvancedPdfExport(modelerRef, containerNode, user.name);
  const { exportMD } = useMarkdownExport(modelerRef, user.name, 'bpmn');
  const {
    exportSVG: handleExportSVG,
    exportPNG: handleExportPNG,
    isExporting: isImageExporting,
    notification: imageExportNotification,
    dismissNotification: dismissImageExportNotification
  } = useImageExport({
    modelerRef,
    containerNode,
    type: 'bpmn',
    defaultTitle: 'bpmn-workflow'
  });

  useEffect(() => {
    const onExportImage = (e: any) => {
      if (!e.detail || e.detail.tab === 'bpmn') {
        if (e.detail?.format === 'png') {
          handleExportPNG();
        } else {
          handleExportSVG();
        }
      }
    };
    const onSaveSnapshotRequest = async (e: any) => {
      if (!e.detail || e.detail.tab === 'bpmn') {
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
          const saved = saveSnapshot('bpmn', xml, user.name, desc, tag, isPinned, undefined, version);
          if (!e.detail?.silent) {
            setBpmnToast({ message: `Version ${saved.version || ''} saved successfully.`.trim(), type: 'success' });
          }
          e.detail?.onComplete?.(true);
        } catch (err) {
          console.error('Error saving snapshot:', err);
          if (!e.detail?.silent) {
            setBpmnToast({ message: 'Failed to save BPMN version snapshot.', type: 'error' });
          }
          e.detail?.onComplete?.(false);
        }
      }
    };
    const onRequestXml = async (e: any) => {
      if (!e.detail || e.detail.tab === 'bpmn') {
        if (!modelerRef.current) return;
        try {
          const { xml } = await modelerRef.current.saveXML({ format: false });
          window.dispatchEvent(new CustomEvent('provide-model-xml', {
            detail: { tab: 'bpmn', xml }
          }));
        } catch (err) {
          // ignore
        }
      }
    };
    window.addEventListener('trigger-export-image', onExportImage);
    window.addEventListener('save-snapshot-request', onSaveSnapshotRequest);
    window.addEventListener('request-model-xml', onRequestXml);
    return () => {
      window.removeEventListener('trigger-export-image', onExportImage);
      window.removeEventListener('save-snapshot-request', onSaveSnapshotRequest);
      window.removeEventListener('request-model-xml', onRequestXml);
    };
  }, [handleExportSVG, handleExportPNG, user.name, saveSnapshot]);

  useShortcuts({
    'ctrl+s, cmd+s': (e) => { e.preventDefault(); handleSave(); },
    'ctrl+z, cmd+z': (e) => { e.preventDefault(); handleUndo(); },
    'ctrl+y, cmd+y, ctrl+shift+z, cmd+shift+z': (e) => { e.preventDefault(); handleRedo(); },
    'shift+a, alt+a': (e) => { e.preventDefault(); setShowAnnotations(prev => !prev); },
    'alt+h': (e) => { e.preventDefault(); setShowHistory(prev => !prev); },
    'alt+g, shift+g': (e) => { e.preventDefault(); handleToggleSnapToGrid(); },
    'alt+l': (e) => { e.preventDefault(); handleAutoLayout(); },
    'alt+s': (e) => {
      e.preventDefault();
      setIsSimulatorOpen(false);
      setIsStepSimulationOpen(prev => !prev);
    },
    'alt+shift+s': (e) => { e.preventDefault(); handleExportSVG(); },
    'alt+shift+p': (e) => { e.preventDefault(); handleExportPNG(); },
    'shift+?': (e) => { e.preventDefault(); setIsShortcutsOpen(prev => !prev); },
  }, [canEdit, modeler, handleUndo, handleRedo, handleToggleSnapToGrid, handleAutoLayout, handleExportSVG, handleExportPNG], isActive);

  
  
  // Touch Long-Press detection for Mobile Radial Menu
  useEffect(() => {
    const container = containerNode;
    if (!container) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };

      // Check if touching an element
      if (modelerRef.current) {
        try {
          const elementRegistry = modelerRef.current.get('elementRegistry');
          const selection = modelerRef.current.get('selection');
          const target = document.elementFromPoint(touch.clientX, touch.clientY);
          const djsElement = target?.closest('.djs-element');
          const elementId = djsElement?.getAttribute('data-element-id');
          if (elementId && elementRegistry) {
            const el = elementRegistry.get(elementId);
            if (el && el.type !== 'bpmn:Process' && el.type !== 'bpmn:Collaboration') {
              selection.select(el);
              setSelectedElement({
                id: el.id,
                type: el.type,
                name: el.businessObject?.name || ''
              });
            }
          }
        } catch(err) {}
      }

      setTouchRipple({ x: touch.clientX, y: touch.clientY });

      if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
      touchTimerRef.current = setTimeout(() => {
        if (touchStartPosRef.current) {
          setRadialMenuState({
            isOpen: true,
            position: { x: touchStartPosRef.current.x, y: touchStartPosRef.current.y }
          });
        }
        setTouchRipple(null);
      }, 420);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!touchStartPosRef.current) return;
      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
      const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
      if (dx > 12 || dy > 12) {
        if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
        setTouchRipple(null);
      }
    };

    const handleTouchEnd = () => {
      if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
      setTouchRipple(null);
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd);
    container.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [containerNode]);

  // Comment badge clicks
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
            const elementRegistry = modelerRef.current.get('elementRegistry');
            const selection = modelerRef.current.get('selection');
            const element = elementRegistry.get(elId);
            if (element && selection) {
              selection.select(element);
            }
          } catch (err) {}
        }
      }

      const resourcePill = target.closest('.bpmn-resource-pill') as HTMLElement | null;
      if (resourcePill) {
        e.stopPropagation();
        const taskId = resourcePill.getAttribute('data-task-id');
        if (taskId && modelerRef.current) {
          try {
            const elementRegistry = modelerRef.current.get('elementRegistry');
            const selection = modelerRef.current.get('selection');
            const element = elementRegistry.get(taskId);
            if (element && selection) {
              selection.select(element);
            }
          } catch (err) {}
        }
        window.dispatchEvent(new CustomEvent('open-resources-tab'));
      }
    };

    container.addEventListener('click', handleBadgeClick);
    return () => container.removeEventListener('click', handleBadgeClick);
  }, [containerNode]);

  // Modeler selection listener & RBAC visual locking
  useEffect(() => {
    if (!modeler) return;

    modeler.on('selection.changed', (ev: any) => {
      const selection = ev.newSelection;
      if (selection && selection.length > 0) {
        const item = {
          id: selection[0].id,
          type: selection[0].type,
          name: selection[0].businessObject?.name || ''
        };
        setSelectedElement(item);
        window.dispatchEvent(new CustomEvent('bpmn-selection-changed', {
          detail: { element: item }
        }));
      } else {
        setSelectedElement(null);
        window.dispatchEvent(new CustomEvent('bpmn-selection-changed', {
          detail: { element: null }
        }));
      }
    });

    const onFocusElement = (e: any) => {
      if (e.detail?.elementId && modelerRef.current) {
        try {
          const selection = modelerRef.current.get('selection');
          const elementRegistry = modelerRef.current.get('elementRegistry');
          const canvas = modelerRef.current.get('canvas');
          const el = elementRegistry.get(e.detail.elementId);
          if (el && selection && canvas) {
            selection.select(el);
            canvas.scrollToElement(el);
          }
        } catch (err) {}
      }
    };
    window.addEventListener('focus-bpmn-element', onFocusElement);

    const eventBus = modeler.get('eventBus');
    const canvas = modeler.get('canvas');
    const elementRegistry = modeler.get('elementRegistry');

    if (eventBus && canvas && elementRegistry) {
      const updateVisualLocks = () => {
        const lanes = elementRegistry.filter((e: any) => e.type === 'bpmn:Lane');
        lanes.forEach((lane: any) => {
          const laneName = lane.businessObject.name?.toLowerCase() || '';
          let allowed = true;
          
          if (user.role !== 'Admin') {
            if (laneName.includes('forwarder') && user.role !== 'Freight Forwarder') allowed = false;
            if (laneName.includes('custom') && user.role !== 'Customs Agent') allowed = false;
            if (laneName.includes('shipper') && user.role !== 'Shipper') allowed = false;
          }

          if (!allowed) {
            canvas.addMarker(lane.id, 'rbac-locked');
            lane.children?.forEach((child: any) => {
              canvas.addMarker(child.id, 'rbac-locked-child');
            });
          } else {
            canvas.removeMarker(lane.id, 'rbac-locked');
            lane.children?.forEach((child: any) => {
              canvas.removeMarker(child.id, 'rbac-locked-child');
            });
          }
        });
      };

      updateVisualLocks();
      eventBus.on('elements.changed', updateVisualLocks);

      const enforceRole = (ev: any) => {
        if (user.role === 'Admin') return;
        
        const context = ev.context;
        const elements = context.elements || (context.shape ? [context.shape] : (context.element ? [context.element] : []));
        
        for (const element of elements) {
          if (!element) continue;
          
          let parent = element.parent;
          let laneName = '';
          while (parent) {
            if (parent.type === 'bpmn:Lane') {
              laneName = parent.businessObject.name || '';
              break;
            }
            parent = parent.parent;
          }
          
          if (laneName) {
            const laneLower = laneName.toLowerCase();
            const isForwarderLane = laneLower.includes('forwarder');
            const isCustomsLane = laneLower.includes('custom');
            const isShipperLane = laneLower.includes('shipper');
            
            let allowed = true;
            if (isForwarderLane && user.role !== 'Freight Forwarder') allowed = false;
            if (isCustomsLane && user.role !== 'Customs Agent') allowed = false;
            if (isShipperLane && user.role !== 'Shipper') allowed = false;
            
            if (!allowed) {
               setBpmnToast({
                 message: `RBAC Blocked: Your role (${user.role}) is not authorized to modify the "${laneName}" swimlane.`,
                 type: 'warning'
               });
               throw new Error("RBAC_UNAUTHORIZED");
            }
          }
        }
      };

      const rbacEvents = [
        'commandStack.shape.move.preExecute', 
        'commandStack.shape.delete.preExecute', 
        'commandStack.element.updateProperties.preExecute',
        'commandStack.connection.create.preExecute'
      ];
      eventBus.on(rbacEvents, 10000, enforceRole);

      return () => {
        window.removeEventListener('focus-bpmn-element', onFocusElement);
        eventBus.off('elements.changed', updateVisualLocks);
        eventBus.off(rbacEvents, enforceRole);
      };
    }
  }, [modeler, user.role]);

  // ==========================================
  // --- Radial Quick Actions Execution ---
  // ==========================================

  const handleAppendTask = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementFactory = modelerRef.current.get('elementFactory');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const source = elementRegistry.get(selectedElement.id);
      if (source && modeling && elementFactory) {
        const shape = elementFactory.createShape({ type: 'bpmn:UserTask' });
        const targetPos = { x: source.x + source.width + 120, y: source.y };
        modeling.appendShape(source, shape, targetPos, source.parent);
      }
    } catch(err) {
      console.error('Failed to append task', err);
    }
  };

  const handleAppendGateway = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementFactory = modelerRef.current.get('elementFactory');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const source = elementRegistry.get(selectedElement.id);
      if (source && modeling && elementFactory) {
        const shape = elementFactory.createShape({ type: 'bpmn:ExclusiveGateway' });
        const targetPos = { x: source.x + source.width + 90, y: source.y + 15 };
        modeling.appendShape(source, shape, targetPos, source.parent);
      }
    } catch(err) {
      console.error('Failed to append gateway', err);
    }
  };

  const handleAppendEvent = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementFactory = modelerRef.current.get('elementFactory');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const source = elementRegistry.get(selectedElement.id);
      if (source && modeling && elementFactory) {
        const shape = elementFactory.createShape({ type: 'bpmn:IntermediateCatchEvent' });
        const targetPos = { x: source.x + source.width + 90, y: source.y + 20 };
        modeling.appendShape(source, shape, targetPos, source.parent);
      }
    } catch(err) {
      console.error('Failed to append event', err);
    }
  };

  const handleRenameElement = (newName: string) => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const element = elementRegistry.get(selectedElement.id);
      if (element && modeling) {
        modeling.updateProperties(element, { name: newName });
        if (modeling.updateLabel) {
          modeling.updateLabel(element, newName);
        }
        setSelectedElement({ ...selectedElement, name: newName });
      }
    } catch(err) {
      console.error('Failed to rename element', err);
    }
  };

  const handleColorizeElement = (color: { fill: string; stroke: string }) => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const element = elementRegistry.get(selectedElement.id);
      if (element && modeling) {
        modeling.setColor([element], { stroke: color.stroke, fill: color.fill });
      }
    } catch(err) {
      console.error('Failed to colorize element', err);
    }
  };

  const handleDuplicateElement = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementFactory = modelerRef.current.get('elementFactory');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const element = elementRegistry.get(selectedElement.id);
      if (element && modeling && elementFactory) {
        const newShape = elementFactory.createShape({
          type: element.type,
          width: element.width,
          height: element.height
        });
        const pos = { x: element.x + 50, y: element.y + 50 };
        const created = modeling.createShape(newShape, pos, element.parent);
        if (element.businessObject?.name) {
          modeling.updateProperties(created, { name: `${element.businessObject.name} (Copy)` });
        }
      }
    } catch(err) {
      console.error('Failed to duplicate element', err);
    }
  };

  const handleStickyNote = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementFactory = modelerRef.current.get('elementFactory');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const sourceElement = elementRegistry.get(selectedElement.id);
      
      if (sourceElement && sourceElement.parent) {
        const textAnnotation = elementFactory.createShape({ type: 'bpmn:TextAnnotation' });
        const position = {
          x: sourceElement.x + (sourceElement.width || 100) + 50,
          y: sourceElement.y - 50
        };
        
        const newShape = modeling.createShape(textAnnotation, position, sourceElement.parent);
        modeling.updateProperties(newShape, { text: 'New Note' });
        try {
          modeling.setColor(newShape, { fill: '#fef08a', stroke: '#ca8a04' });
        } catch(e) {}
        
        modeling.createConnection(
          sourceElement,
          newShape,
          { type: 'bpmn:Association' },
          sourceElement.parent
        );
        
        const selection = modelerRef.current.get('selection');
        selection.select(newShape);
        
        try {
          const directEditing = modelerRef.current.get('directEditing');
          if (directEditing) {
            directEditing.activate(newShape);
          }
        } catch (ex) {
          // ignore
        }
      }
    } catch (err) {
      console.error('Failed to attach sticky note:', err);
    }
  };

  const handleDeleteElement = () => {
    if (!modelerRef.current || !selectedElement) return;
    try {
      const modeling = modelerRef.current.get('modeling');
      const elementRegistry = modelerRef.current.get('elementRegistry');
      const element = elementRegistry.get(selectedElement.id);
      if (element && modeling) {
        modeling.removeElements([element]);
        setSelectedElement(null);
      }
    } catch(err) {
      console.error('Failed to delete element', err);
    }
  };

  const openRadialMenuForSelected = () => {
    if (!selectedElement && modelerRef.current) {
      // Pick first shape in diagram if none selected
      try {
        const registry = modelerRef.current.get('elementRegistry');
        const tasks = registry.filter((e: any) => e.type.includes('Task'));
        if (tasks.length > 0) {
          const selection = modelerRef.current.get('selection');
          selection.select(tasks[0]);
          setSelectedElement({
            id: tasks[0].id,
            type: tasks[0].type,
            name: tasks[0].businessObject?.name || ''
          });
        }
      } catch(e) {}
    }
    setRadialMenuState({
      isOpen: true,
      position: { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    });
  };

  // Standard File and View Operations
  const handleSave = async () => {
    if (!canEdit) {
      setBpmnToast({ message: 'Permission denied: Viewers cannot save changes.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const saved = saveSnapshot('bpmn', xml, user.name, 'Manual Save');
      const titleSlug = (useWorkspaceStore.getState().modelMetadata?.bpmn?.title || 'bpmn-process')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'bpmn-process';
      exportModelToFile('bpmn', xml, `${titleSlug}-${saved.version || 'v1.0.0'}`);
      setBpmnToast({ message: `BPMN ${saved.version || ''} saved and downloaded as .bpmn.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving BPMN', err);
      setBpmnToast({ message: 'Failed to save BPMN model.', type: 'error' });
    }
  };

  const handleSaveSnapshot = async (desc: string, tag?: string, isPinned?: boolean, version?: string) => {
    if (!canEdit) {
      setBpmnToast({ message: 'Permission denied: Edit mode required.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const saved = saveSnapshot('bpmn', xml, user.name, desc, tag, isPinned, undefined, version);
      setBpmnToast({ message: `BPMN version ${saved.version || ''} saved successfully.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving snapshot', err);
      setBpmnToast({ message: 'Failed to create snapshot.', type: 'error' });
    }
  };

  
  // Viewport pan/zoom/reset/bookmark controls are managed by useTabViewportControls above.

  const handleExport = async () => {
    if (!modelerRef.current) {
      setBpmnToast({ message: 'BPMN modeler is still initializing.', type: 'warning' });
      return;
    }
    try {
      const { xml } = await modelerRef.current.saveXML({ format: true });
      const titleSlug = (useWorkspaceStore.getState().modelMetadata?.bpmn?.title || 'bpmn-process')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'bpmn-process';
      const latestVer = useWorkspaceStore.getState().bpmnVersions?.[0]?.version;
      exportModelToFile('bpmn', xml, latestVer ? `${titleSlug}-${latestVer}` : titleSlug);
      setBpmnToast({ message: 'BPMN diagram downloaded as .bpmn file.', type: 'success' });
    } catch (err) {
      console.error('Error exporting BPMN:', err);
      setBpmnToast({ message: 'Failed to download .bpmn file.', type: 'error' });
    }
  };

  const processUploadedFile = useCallback((file: File) => {
    if (!canEdit) {
      setBpmnToast({ message: 'Permission denied: Viewers cannot import schemas.', type: 'error' });
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xml' && ext !== 'bpmn') {
      setBpmnToast({ message: 'Invalid file type. Please upload a .bpmn or .xml file.', type: 'error' });
      return;
    }

    const sizeCheck = validateUploadFileSize(file);
    if (!sizeCheck.ok) {
      setBpmnToast({ message: sizeCheck.error || 'Uploaded BPMN file exceeds size limit.', type: 'error' });
      return;
    }

    if (!modelerRef.current) {
      setBpmnToast({ message: 'BPMN modeler is not ready yet. Please try again.', type: 'warning' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawXml = ev.target?.result as string;
      const sanitizedResult = sanitizeUploadedXml(rawXml, 'bpmn');
      if (!sanitizedResult.ok || !sanitizedResult.sanitized) {
        setBpmnToast({
          message: sanitizedResult.error || 'Uploaded .bpmn file was rejected by safety checks.',
          type: 'error',
        });
        return;
      }

      const xml = sanitizedResult.sanitized;
      const errors = validateBpmn(xml);
      if (errors.length > 0) {
        setBpmnToast({ message: 'Validation failed for uploaded .bpmn file: ' + errors[0], type: 'error' });
        return;
      }

      const applyImport = async () => {
        if (!modelerRef.current) return;
        setBusyLoadingMessage(`Importing ${file.name}...`);
        try {
          if (!/<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(xml)) {
            setBusyLoadingMessage('Synthesizing missing BPMN diagram layout...');
          }
          const layoutReadyXml = await ensureBpmnDiagramLayout(xml);
          await modelerRef.current.importXML(layoutReadyXml);
          const saved = saveSnapshot('bpmn', layoutReadyXml, user.name, `Uploaded ${file.name}`);
          setSelectedElement(null);
          const sanitizeNote =
            sanitizedResult.warnings.length > 0
              ? ` (sanitized: ${sanitizedResult.warnings[0]})`
              : '';
          setBpmnToast({
            message: `Loaded ${file.name} (${saved.version || 'v1.0.0'}) — ready to resume modeling.${sanitizeNote}`,
            type: sanitizedResult.warnings.length > 0 ? 'warning' : 'success',
          });
          window.dispatchEvent(new CustomEvent('provide-model-xml', {
            detail: { tab: 'bpmn', xml: layoutReadyXml }
          }));
          try {
            const canvas = modelerRef.current.get('canvas');
            safeApplyCanvasViewport(canvas, null, { fallbackFit: true });
          } catch (err) {}
        } catch (err: any) {
          console.error('Import failed', err);
          setBpmnToast({ message: 'Failed to load uploaded .bpmn diagram: ' + (err.message || 'Invalid BPMN 2.0 XML'), type: 'error' });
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
      setBpmnToast({ message: 'Failed to read the selected .bpmn file.', type: 'error' });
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
    acceptedExtensions: ['bpmn', 'xml'],
    onFileDrop: processUploadedFile,
    onInvalidFile: (fileName) => {
      setBpmnToast({
        message: `Unsupported file "${fileName}". Drop a .bpmn or .xml diagram onto the BPMN canvas.`,
        type: 'error',
      });
    },
  });

  const handleRevert = (v: VersionSnapshot) => {
    if (!canEdit) {
      setBpmnToast({ message: 'Permission denied: Viewers cannot revert schemas.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    const verLabel = v.version ? `${v.version} (${new Date(v.timestamp).toLocaleTimeString()})` : new Date(v.timestamp).toLocaleString();

    const executeRevert = async () => {
      if (!modelerRef.current) return;
      try {
        const rawXml = await resolveVersionPayload(v);
        if (!rawXml) {
          setBpmnToast({ message: 'Version payload not found in local storage.', type: 'error' });
          return;
        }
        const xml = await ensureBpmnDiagramLayout(rawXml);
        await modelerRef.current.importXML(xml);
        saveSnapshot('bpmn', xml, user.name, `Restored from ${verLabel}`, undefined, false, v.viewport);
        setBpmnToast({ message: `Restored BPMN model to ${verLabel}.`, type: 'success' });
        window.dispatchEvent(new CustomEvent('provide-model-xml', {
          detail: { tab: 'bpmn', xml }
        }));
        try {
          const canvas = modelerRef.current.get('canvas');
          if (canvas) {
            safeApplyCanvasViewport(canvas, v.viewport, { fallbackFit: true });
          }
        } catch (e) {}
      } catch (err: any) {
        setBpmnToast({ message: 'Failed to revert version: ' + (err?.message || 'Corrupted data'), type: 'error' });
      }
      setShowHistory(false);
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
        type: 'bpmn'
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
      setBpmnToast({ message: 'Permission denied: Viewers cannot load templates.', type: 'error' });
      return;
    }
    
    if (mode === 'merge' && modelerRef.current) {
        try {
            const { xml: currentXml } = await modelerRef.current.saveXML({ format: true });
            const parser = new DOMParser();
            const currentDoc = parser.parseFromString(currentXml, 'text/xml');
            const newDoc = parser.parseFromString(data, 'text/xml');
            
            const currentProcess = currentDoc.getElementsByTagName('process')[0] || currentDoc.getElementsByTagName('bpmn:process')[0];
            const newProcess = newDoc.getElementsByTagName('process')[0] || newDoc.getElementsByTagName('bpmn:process')[0];
            
            if (currentProcess && newProcess) {
                // simple merge: copy children of process
                Array.from(newProcess.children).forEach(child => {
                    currentProcess.appendChild(child.cloneNode(true));
                });
                
                // merge diagram info (simplified)
                const currentPlane = currentDoc.getElementsByTagName('bpmndi:BPMNPlane')[0];
                const newPlane = newDoc.getElementsByTagName('bpmndi:BPMNPlane')[0];
                if (currentPlane && newPlane) {
                    Array.from(newPlane.children).forEach((child: any) => {
                        const cloned = child.cloneNode(true);
                        const bounds = cloned.getElementsByTagName('dc:Bounds')[0];
                        if (bounds) {
                            const curX = parseFloat(bounds.getAttribute('x') || '0');
                            const curY = parseFloat(bounds.getAttribute('y') || '0');
                            bounds.setAttribute('x', String(curX + 300));
                            bounds.setAttribute('y', String(curY + 300));
                        }
                        currentPlane.appendChild(cloned);
                    });
                }
                
                const serializer = new XMLSerializer();
                const mergedXml = serializer.serializeToString(currentDoc);
                await modelerRef.current.importXML(mergedXml);
                renderOverlays();
                return;
            }
        } catch (e) {
            console.error("Merge failed", e);
        }
    }
    
    if (modelerRef.current) {
      try {
        const layoutReadyXml = await ensureBpmnDiagramLayout(data);
        await modelerRef.current.importXML(layoutReadyXml);
        renderOverlays();
      } catch (err: any) {
        console.error(err);
        setBpmnToast({ message: 'Failed to load BPMN template.', type: 'error' });
      }
    }
  };

  
  ;

  return (
    <div className="relative w-full h-full flex flex-col">
        {previewXml && (
          <GhostBpmnViewer 
            xml={previewXml} 
            mainModeler={modelerRef.current} 
            onAccept={acceptLayout} 
            onReject={rejectLayout} 
          />
        )}
      <ModelerToolbar 
        onLayoutToggle={handleAutoLayout} 
        isLayouting={isLayouting}
        onAlignElements={handleAlign}
        onToggleSnapGrid={handleToggleSnapToGrid}
        snapToGrid={snapToGrid}
        onSnapSelectedToGrid={handleSnapSelectedToGrid}
        type="bpmn"
        canEdit={canEdit}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onExportXML={handleExport}
        onExportSVG={handleExportSVG}
        onExportPNG={handleExportPNG}
        onExportPDF={() => exportPDF(allComments, validationErrors)}
        onExportMD={() => exportMD(allComments, validationErrors)}
        onShortcutsToggle={() => setIsShortcutsOpen(true)}
        onValidateRules={() => setIsRulesPanelOpen(!isRulesPanelOpen)}
        onToggleLinting={() => setIsLintingEnabled(!isLintingEnabled)}
        isLintingEnabled={isLintingEnabled}
        onSyncBpmn={() => setIsIncotermsSyncOpen(true)}
        onExtensionsToggle={() => setIsExtensionsOpen(!isExtensionsOpen)}
        onRadialMenuToggle={openRadialMenuForSelected}
        onImport={handleImport}
        importAccept=".bpmn,.xml"
        onInteractiveDmnToggle={() => setIsInteractiveDmnOpen(true)}
        onStepSimulationToggle={() => {
          setIsSimulatorOpen(false);
          setIsStepSimulationOpen((prev) => !prev);
        }}
        isStepSimulationActive={isStepSimulationOpen}
        onSimulatorToggle={() => {
          setIsStepSimulationOpen(false);
          setIsSimulatorOpen((prev) => !prev);
        }}
        onTemplatesToggle={() => setIsTemplatesOpen(!isTemplatesOpen)}
        onLayoutSnapshotsToggle={() => setIsLayoutSnapshotsOpen(!isLayoutSnapshotsOpen)}
        
        onGenerateDocs={handleGenerateDocs}
        onToggleAnnotations={() => setShowAnnotations(prev => !prev)}
        showAnnotations={showAnnotations}
        onHistoryToggle={() => setShowHistory(!showHistory)}
        onInfoToggle={() => setIsInfoOpen(!isInfoOpen)}
        onCommentsToggle={() => setIsCommentsOpen(!isCommentsOpen)}
        onLoadTemplate={handleLoadExample}
        onResetViewport={handleResetViewport}
      />

            <ErrorBoundary>
        <div
          {...dropZoneProps}
          className="w-full h-full relative"
          style={{ overflow: 'hidden' }}
        >
          <DiagramLockBanner layer="bpmn" />

          {modeler && <BpmnBreadcrumbs modeler={modeler} />}

          {/* Quick Canvas Actions: Step Simulation Mode & Gateway Conditions */}
          {!isStepSimulationOpen && (
            <div className="absolute top-16 right-4 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsSimulatorOpen(false);
                  setIsStepSimulationOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white border border-sky-600 shadow-sm text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Launch step-by-step BPMN Simulation Mode with GSID & DMN Carrier Selection (Alt+S)"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Simulation Mode</span>
              </button>
              {canEdit && !isLocked && (
                <button
                  type="button"
                  onClick={handleOpenGatewayEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-slate-800/95 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Open visual editor for BPMN gateway conditions"
                >
                  <GitBranch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Gateway Conditions</span>
                </button>
              )}
            </div>
          )}

          <div 
            ref={setContainerNode}
            className={`w-full h-full ${snapToGrid ? 'bpmn-canvas-grid' : ''} ${!showAnnotations ? 'hide-text-annotations' : ''} ${isLocked ? 'locked-diagram' : ''}`}
          />

          <DiagramLoadingOverlay
            type="bpmn"
            isVisible={isModelerLoading || isLayouting || Boolean(busyLoadingMessage)}
            message={
              isLayouting
                ? 'Organizing BPMN diagram layout...'
                : busyLoadingMessage || modelerLoadingMessage
            }
          />

          <CanvasFileDropOverlay
            type="bpmn"
            isVisible={isDraggingOver}
            fileName={draggedFileName}
          />

          <UnsavedChangesGuardBanner
            type="bpmn"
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

          {/* Snap-to-Grid Status Notification Toast */}
          {gridToast && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3.5 py-1.5 bg-gray-900/90 dark:bg-gray-800/90 text-white text-xs font-semibold rounded-full shadow-lg border border-indigo-500/40 backdrop-blur-md animate-fade-in pointer-events-none">
              <span className={`w-2 h-2 rounded-full ${snapToGrid ? 'bg-emerald-400 animate-ping' : 'bg-gray-400'}`} />
              <span>{gridToast}</span>
            </div>
          )}

          {/* Image Export Notification Toast */}
          {imageExportNotification && (
            <div className={`absolute top-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md animate-fade-in pointer-events-auto ${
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

          {/* Auto-Layout Notification Toast */}
          {layoutNotification && (
            <div className={`absolute top-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md animate-fade-in pointer-events-auto ${
              layoutNotification.type === 'success'
                ? 'bg-purple-950/90 border-purple-500/50 text-purple-100'
                : layoutNotification.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : 'bg-gray-900/90 border-gray-700 text-gray-100'
            }`}>
              <Wand2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span className="text-xs font-semibold">{layoutNotification.message}</span>
              {layoutNotification.canUndo && (
                <button
                  onClick={handleUndoAutoLayout}
                  className="ml-2 px-2.5 py-0.5 bg-purple-700 hover:bg-purple-600 text-white text-[11px] font-bold rounded-full transition-colors flex items-center gap-1 shadow-xs"
                  title="Revert to previous diagram layout"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              )}
              <button
                onClick={dismissLayoutNotification}
                className="ml-1 text-white/70 hover:text-white text-xs font-bold px-1"
                aria-label="Close auto-layout notification"
              >
                ✕
              </button>
            </div>
          )}

          {/* Operational Feedback Toast */}
          {bpmnToast && (
            <div className={`absolute top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md animate-fade-in pointer-events-auto ${
              bpmnToast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
                : bpmnToast.type === 'warning'
                ? 'bg-amber-950/95 border-amber-500/50 text-amber-100'
                : bpmnToast.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                : 'bg-gray-900/95 border-gray-700 text-gray-100'
            }`}>
              <span className={`w-2 h-2 rounded-full ${
                bpmnToast.type === 'success' ? 'bg-emerald-400' :
                bpmnToast.type === 'warning' ? 'bg-amber-400' :
                bpmnToast.type === 'error' ? 'bg-rose-400' : 'bg-blue-400'
              }`} />
              <span className="text-xs font-semibold">{bpmnToast.message}</span>
              <button
                onClick={() => setBpmnToast(null)}
                className="ml-2 text-white/70 hover:text-white text-xs font-bold px-1"
                aria-label="Close notification"
              >
                ✕
              </button>
            </div>
          )}

          {/* Visual Validation Overlay with Red Pulsing Borders */}
          <BpmnValidationOverlay 
            modelerRef={modelerRef}
            isLintingEnabled={isLintingEnabled}
            onEnableLinting={() => setIsLintingEnabled(true)}
            onSelectElement={(elementId) => {
              // Optionally track selected element
            }}
          />

          {/* Active Validation Errors Summary Panel (Bottom-Right Corner) */}
          <ValidationSummaryPanel
            modelerRef={modelerRef}
            tabType="bpmn"
            isLintingEnabled={isLintingEnabled}
            onToggleLinting={() => setIsLintingEnabled(prev => !prev)}
          />

          {/* Floating Annotation Clutter-Free Status Indicator */}
          {!showAnnotations && hiddenAnnotationCount > 0 && (
            <div className="absolute top-14 right-6 z-30 flex items-center gap-2 px-3 py-1.5 bg-amber-500/90 hover:bg-amber-600 text-white text-xs font-medium rounded-full shadow-md backdrop-blur transition-all pointer-events-auto border border-amber-400/50">
              <StickyNote className="w-3.5 h-3.5" />
              <span>Annotations Hidden ({hiddenAnnotationCount})</span>
              <button 
                onClick={() => setShowAnnotations(true)} 
                className="ml-1 px-1.5 py-0.5 bg-amber-600 hover:bg-amber-700 rounded text-[11px] font-semibold transition-colors"
                title="Reveal all text annotations on the canvas"
              >
                Show Notes
              </button>
            </div>
          )}

          {/* Touch Ripple Wave Effect */}
          {touchRipple && (
            <div 
              className="absolute pointer-events-none w-14 h-14 -ml-7 -mt-7 rounded-full bg-blue-500/30 border-2 border-blue-400 touch-ripple-effect z-40"
              style={{ left: touchRipple.x, top: touchRipple.y }}
            />
          )}

          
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
          {/* Floating Touch Radial Quick Actions Trigger (for mobile/tablet convenience) */}
          {selectedElement && (
            <button
              onClick={openRadialMenuForSelected}
              className="md:hidden absolute bottom-20 left-6 z-40 p-3 bg-blue-600 text-white rounded-full shadow-xl flex items-center gap-1.5 text-xs font-bold active:scale-95 transition-transform"
              title="Radial Quick Action Menu"
            >
              <Compass className="w-5 h-5" />
              <span>Actions</span>
            </button>
          )}
        </div>
      </ErrorBoundary>

      {/* Touch-Optimized Radial Quick Action Menu */}
      <RadialQuickActionMenu
        isOpen={radialMenuState.isOpen}
        position={radialMenuState.position}
        selectedElement={selectedElement}
        onAppendTask={handleAppendTask}
        onAppendGateway={handleAppendGateway}
        onAppendEvent={handleAppendEvent}
        onRename={handleRenameElement}
        onColorize={handleColorizeElement}
        onDuplicate={handleDuplicateElement}
        onComment={() => { setIsCommentsOpen(true); }}
        onStickyNote={handleStickyNote}
        onDelete={handleDeleteElement}
        onAssignResource={() => window.dispatchEvent(new CustomEvent('open-resources-tab'))}
        onClose={() => setRadialMenuState({ isOpen: false, position: { x: 0, y: 0 } })}
      />

      {/* Compliance & Custom Extension Linter Panel */}
      <CompliancePanel 
        isOpen={isRulesPanelOpen} 
        onClose={() => setIsRulesPanelOpen(false)} 
        modelerRef={modelerRef} 
      />

      {/* Runtime Extensions & Plugins Drawer */}
      <ExtensionsDrawer
        isOpen={isExtensionsOpen}
        onClose={() => setIsExtensionsOpen(false)}
      />

      <BpmnSimulatorDrawer isOpen={isSimulatorOpen} onClose={() => setIsSimulatorOpen(false)} modeler={modeler} />
      <BpmnSimulationModeOverlay
        isOpen={isStepSimulationOpen}
        onClose={() => setIsStepSimulationOpen(false)}
        modeler={modeler}
      />
      <InfoDrawer element={selectedElement} isOpen={isInfoOpen} onClose={() => setIsInfoOpen(false)} />
      <CommentsDrawer 
        modelType="bpmn" 
        element={selectedElement} 
        isOpen={isCommentsOpen} 
        onClose={() => setIsCommentsOpen(false)} 
        onCommentAdded={renderOverlays}
      />
      <BpmnPresetsPalette modelerRef={modelerRef} />

      {showHistory && (
        <HistoryPanel
          type="bpmn"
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

      {selectedForCompare.length === 2 && (
        <React.Suspense fallback={<div className="fixed inset-0 z-100 flex items-center justify-center bg-gray-900/50 backdrop-blur-xs"><div className="bg-white p-6 rounded-lg shadow-xl text-sm font-medium text-gray-700 flex items-center"><svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Loading Diff Engine...</div></div>}>
          <CompareModal
            type="bpmn"
            versionA={selectedForCompare[1]}
            versionB={selectedForCompare[0]}
            onClose={() => setSelectedForCompare([])}
          />
        </React.Suspense>
      )}

      <React.Suspense fallback={null}>
        <TemplatesDrawer
          type="bpmn"
          isOpen={isTemplatesOpen}
          canEdit={canEdit}
          onClose={() => setIsTemplatesOpen(false)}
          onLoadTemplate={(data) => { 
             handleLoadExample(data);
             setIsTemplatesOpen(false);
          }}
          onSaveCurrent={handleGetXMLForTemplate}
        />
        <React.Suspense fallback={null}>
        <IncotermsSyncModal
          isOpen={isIncotermsSyncOpen}
          onClose={() => setIsIncotermsSyncOpen(false)}
          modeler={modeler}
        />
      </React.Suspense>
      <React.Suspense fallback={null}>
        <InteractiveDmnSimulator
          isOpen={isInteractiveDmnOpen}
          onClose={() => setIsInteractiveDmnOpen(false)}
          modeler={modeler}
        />
      </React.Suspense>
      <React.Suspense fallback={null}>
        <BpmnGatewayConditionModal
          isOpen={isGatewayEditorOpen}
          onClose={() => setIsGatewayEditorOpen(false)}
          bpmnXml={gatewayEditorXml}
          onApplyXml={handleApplyGatewayXml}
        />
      </React.Suspense>
      </React.Suspense>

      {isLayoutSnapshotsOpen && (
        <React.Suspense fallback={null}>
          <LayoutSnapshotsPanel
            type="bpmn"
            modeler={modeler}
            onClose={() => setIsLayoutSnapshotsOpen(false)}
            canEdit={canEdit}
          />
        </React.Suspense>
      )}

      
      {isDocsModalOpen && (
        <React.Suspense fallback={null}>
          <DocumentationModal
            isOpen={isDocsModalOpen}
            onClose={() => setIsDocsModalOpen(false)}
            markdown={docsContent}
            isLoading={isDocsLoading}
          />
        </React.Suspense>
      )}

      
      <CostTrackerOverlay totalCost={totalCost} breakdown={costBreakdown} isLoading={isCostLoading} />
      <FloatingNavControls onPan={handlePan} onResetZoom={handleResetZoom} onZoomIn={handleZoomIn} onZoomOut={handleZoomOut} />
    </div>
  );
}
