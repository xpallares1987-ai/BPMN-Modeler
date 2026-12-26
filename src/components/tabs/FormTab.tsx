import ErrorBoundary from '../layout/ErrorBoundary';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useModeler } from '../../hooks/shared/useModeler';
import { formJson } from '../../data/schemas';
import { VersionSnapshot } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useValidation } from '../../context/ValidationContext';
import { useAdvancedPdfExport } from '../../hooks/export/useAdvancedPdfExport';
import { useMarkdownExport } from '../../hooks/export/useMarkdownExport';
import { validateForm } from '../../lib/validation';
import { validateUploadFileSize, sanitizeUploadedFormJson } from '../../lib/uploadSanitizer';
import { createSecureToken } from '../../lib/idUtils';
import ModelerToolbar from '../modeler/ModelerToolbar';
const TemplatesDrawer = React.lazy(() => import('../drawers/TemplatesDrawer'));
const CompareModal = React.lazy(() => import('../modals/CompareModal'));
import HistoryPanel from '../panels/HistoryPanel';
import { toSvg } from 'html-to-image';
import FormPreviewModal from '../modals/FormPreviewModal';
import { useFormHistory } from '../../hooks/form/useFormHistory';
import { useShortcuts } from '../../hooks/shared/useShortcuts';
import FloatingNavControls from '../layout/FloatingNavControls';
import FormMinimap from '../form/FormMinimap';
import { useCanvasZoomShortcuts } from '../../hooks/shared/useCanvasZoomShortcuts';
import { useViewportPersistence } from '../../hooks/shared/useViewportPersistence';
import { useCanvasFileDrop } from '../../hooks/shared/useCanvasFileDrop';
import { useUnsavedGuard } from '../../hooks/shared/useUnsavedGuard';
import CanvasFileDropOverlay from '../modeler/CanvasFileDropOverlay';
import DiagramLoadingOverlay from '../modeler/DiagramLoadingOverlay';
import DiagramLockBanner from '../modeler/DiagramLockBanner';
import UnsavedChangesGuardBanner from '../modeler/UnsavedChangesGuardBanner';
import {
  DEFAULT_MODELER_USER,
  loadInitialModelData,
  resolveVersionPayload,
  formatRestoreSnapshotDescription,
  exportModelToFile
} from '../../config/modelerUtils';

interface FormTabProps {
  isActive?: boolean;
}

export default function FormTab({ isActive = true }: FormTabProps = {}) {
  const user = DEFAULT_MODELER_USER;
  const canEdit = user.canEdit;
  const [containerNode, setContainerNode] = useState<HTMLDivElement | null>(null);
  const [propertiesNode, setPropertiesNode] = useState<HTMLDivElement | null>(null);
  const [initialData, setInitialData] = useState<string | undefined>(undefined);
  const [formToast, setFormToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' | 'error' } | null>(null);

  useEffect(() => {
    if (formToast) {
      const timer = setTimeout(() => setFormToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [formToast]);

  useEffect(() => {
    const queued = useWorkspaceStore.getState().consumePendingTemplateLoad('form');
    if (queued?.data) {
      const dataStr = typeof queued.data === 'string' ? queued.data : JSON.stringify(queued.data, null, 2);
      setInitialData(dataStr);
      if (queued.name) {
        useWorkspaceStore.getState().setModelMetadata('form', { title: queued.name });
        setFormToast({ message: `Loaded template "${queued.name}".`, type: 'success' });
      }
      return;
    }
    loadInitialModelData('form', JSON.stringify(formJson)).then(setInitialData);
  }, []);
  const {
    modeler: editor,
    modelerRef,
    remoteCursors,
    isLoading: isModelerLoading,
    loadingMessage: modelerLoadingMessage,
  } = useModeler({
    type: 'form',
    container: containerNode,
    propertiesContainer: propertiesNode,
    canEdit,
    userName: user?.name || 'User',
    initialData
  });
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [selectedForCompare, setSelectedForCompare] = useState<VersionSnapshot[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const [currentSchema, setCurrentSchema] = useState<any>(null);
  const { validationErrors, setValidationErrors } = useValidation();
  const { exportPDF } = useAdvancedPdfExport(modelerRef, containerNode, user.name);
  const { exportMD } = useMarkdownExport(modelerRef, user.name, 'form');
  const formComments = useWorkspaceStore(state => state.comments.form);
  const allComments = formComments || {};
  
  const versions = useWorkspaceStore(state => state.formVersions);
  const isLocked = useWorkspaceStore(state => state.lockedDiagrams?.['form'] || false);
  const saveSnapshot = useWorkspaceStore(state => state.saveSnapshot);

  const { handleUndo, handleRedo, canUndo, canRedo } = useFormHistory(modelerRef, canEdit, editor);

  const initialViewport = useWorkspaceStore.getState().getTabViewport('form');
  const [formZoom, setFormZoom] = useState(
    typeof initialViewport?.zoom === 'number' && Number.isFinite(initialViewport.zoom)
      ? initialViewport.zoom
      : 1
  );

  useViewportPersistence({
    type: 'form',
    isActive,
    modeler: editor,
    modelerRef,
    containerNode,
    zoom: formZoom,
  });

  // Restore zoom and scroll position when returning to this previously visited tab
  useEffect(() => {
    if (isActive) {
      const timer = setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        const saved = useWorkspaceStore.getState().getTabViewport('form');
        if (saved) {
          if (typeof saved.zoom === 'number' && Number.isFinite(saved.zoom) && saved.zoom !== formZoom) {
            setFormZoom(saved.zoom);
          }
          if (
            containerNode &&
            saved.scroll &&
            Number.isFinite(saved.scroll.x) &&
            Number.isFinite(saved.scroll.y)
          ) {
            containerNode.scrollLeft = saved.scroll.x;
            containerNode.scrollTop = saved.scroll.y;
          }
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isActive, containerNode]);

  // Persist scroll position as the user scrolls the form container
  useEffect(() => {
    if (!containerNode) return;
    const handleScroll = () => {
      useWorkspaceStore.getState().setTabViewport('form', {
        zoom: formZoom,
        scroll: { x: containerNode.scrollLeft, y: containerNode.scrollTop }
      });
    };
    containerNode.addEventListener('scroll', handleScroll, { passive: true });
    return () => containerNode.removeEventListener('scroll', handleScroll);
  }, [containerNode, formZoom]);

  // Apply form zoom styling to .fjs-container
  useEffect(() => {
    if (!containerNode) return;
    const fjs = containerNode.querySelector('.fjs-container') as HTMLElement;
    if (fjs) {
      if (formZoom === 1) {
        fjs.style.transform = '';
        fjs.style.transformOrigin = '';
        fjs.style.width = '';
      } else {
        fjs.style.transform = `scale(${formZoom})`;
        fjs.style.transformOrigin = 'top left';
        fjs.style.width = `${100 / formZoom}%`;
      }
    }
  }, [containerNode, formZoom, editor]);

  const handlePan = React.useCallback((direction: 'up' | 'down' | 'left' | 'right') => {
    if (!containerNode) return;
    const panStep = 60;
    let dx = 0, dy = 0;
    switch (direction) {
      case 'up': dy = -panStep; break;
      case 'down': dy = panStep; break;
      case 'left': dx = -panStep; break;
      case 'right': dx = panStep; break;
    }
    containerNode.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
    setTimeout(() => {
      useWorkspaceStore.getState().setTabViewport('form', {
        zoom: formZoom,
        scroll: { x: containerNode.scrollLeft, y: containerNode.scrollTop }
      });
    }, 120);
  }, [containerNode, formZoom]);

  const handleResetZoom = React.useCallback(() => {
    setFormZoom(1);
    if (containerNode) {
      containerNode.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
    useWorkspaceStore.getState().setTabViewport('form', {
      zoom: 1,
      scroll: { x: 0, y: 0 }
    });
  }, [containerNode]);

  const handleResetViewport = React.useCallback(() => {
    useWorkspaceStore.getState().resetTabViewport('form');
    setFormZoom(1);
    if (containerNode) {
      containerNode.scrollLeft = 0;
      containerNode.scrollTop = 0;
    }
    setFormToast({ message: 'Viewport reset and Form canvas recentered.', type: 'info' });
  }, [containerNode]);

  const handleZoomIn = React.useCallback(() => {
    setFormZoom(prev => {
      const nextZoom = Math.min(2.0, Math.round((prev + 0.1) * 10) / 10);
      useWorkspaceStore.getState().setTabViewport('form', {
        zoom: nextZoom,
        scroll: containerNode ? { x: containerNode.scrollLeft, y: containerNode.scrollTop } : { x: 0, y: 0 }
      });
      return nextZoom;
    });
  }, [containerNode]);

  const handleZoomOut = React.useCallback(() => {
    setFormZoom(prev => {
      const nextZoom = Math.max(0.5, Math.round((prev - 0.1) * 10) / 10);
      useWorkspaceStore.getState().setTabViewport('form', {
        zoom: nextZoom,
        scroll: containerNode ? { x: containerNode.scrollLeft, y: containerNode.scrollTop } : { x: 0, y: 0 }
      });
      return nextZoom;
    });
  }, [containerNode]);

  // Universal Zoom to Selection for Form (focuses selected field)
  const handleZoomToSelection = React.useCallback(() => {
    if (!containerNode) return;
    try {
      const activeField = containerNode.querySelector('.fjs-form-field:focus-within, .fjs-form-field.is-selected, .fjs-form-field:hover') as HTMLElement | null;
      if (activeField) {
        activeField.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const targetZoom = 1.15;
        setFormZoom(targetZoom);
        useWorkspaceStore.getState().setTabViewport('form', {
          zoom: targetZoom,
          scroll: { x: containerNode.scrollLeft, y: containerNode.scrollTop }
        });
        return;
      }
      handleResetZoom();
    } catch (e) {
      console.error('Failed to zoom to selection in Form', e);
    }
  }, [containerNode, handleResetZoom]);

  // Hook up universal keyboard shortcuts (Ctrl++, Ctrl+-, Ctrl+0, Shift+1, Arrow Pan)
  const allowPlainArrowPan = React.useCallback(() => Boolean(containerNode), [containerNode]);
  useCanvasZoomShortcuts({
    isActive,
    onZoomIn: handleZoomIn,
    onZoomOut: handleZoomOut,
    onResetZoom: handleResetZoom,
    onZoomToSelection: handleZoomToSelection,
    onPan: handlePan,
    allowPlainArrowPan,
  });

  // Listen for Camera Bookmark restore event
  useEffect(() => {
    const handleRestoreBookmark = (e: any) => {
      if (e.detail?.type === 'form' && e.detail?.bookmark) {
        const { bookmark } = e.detail;
        if (typeof bookmark.zoom === 'number') {
          setFormZoom(bookmark.zoom);
        }
        if (containerNode && bookmark.scroll) {
          containerNode.scrollTo({
            left: bookmark.scroll.x,
            top: bookmark.scroll.y,
            behavior: 'smooth'
          });
        }
        useWorkspaceStore.getState().setTabViewport('form', {
          zoom: bookmark.zoom || 1,
          scroll: bookmark.scroll || { x: 0, y: 0 }
        });
      }
    };
    window.addEventListener('restore-camera-bookmark', handleRestoreBookmark);
    return () => window.removeEventListener('restore-camera-bookmark', handleRestoreBookmark);
  }, [containerNode]);

  useShortcuts({
    'ctrl+s, cmd+s': (e) => { e.preventDefault(); handleSave(); },
    'ctrl+z, cmd+z': (e) => { e.preventDefault(); handleUndo(); },
    'ctrl+y, cmd+y, ctrl+shift+z, cmd+shift+z': (e) => { e.preventDefault(); handleRedo(); },
    'alt+h': (e) => { e.preventDefault(); setShowHistory(prev => !prev); },
    'alt+shift+0': (e) => { e.preventDefault(); handleResetViewport(); },
    'shift+?': (e) => { e.preventDefault(); setIsShortcutsOpen(prev => !prev); },
  }, [canEdit, editor, handleUndo, handleRedo, handleResetViewport], isActive);

  useEffect(() => {
    if (!editor) return;
    
    let isMounted = true;
    
    // Any extra form-specific listeners could go here
    
    return () => {
      isMounted = false;
    };
  }, [editor]);

  const {
    pendingAction: pendingGuardAction,
    isProcessing: isGuardProcessing,
    requestGuardedAction,
    confirmSaveAndProceed,
    confirmDiscardAndProceed,
    cancelPendingAction,
  } = useUnsavedGuard('form');

  useEffect(() => {
    const handleRestore = async (e: any) => {
      if (e.detail?.tab === 'form') {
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
          try {
            if (fromBundle) {
              useWorkspaceStore.getState().consumePendingTemplateLoad('form');
            }
            const dataStr = await resolveVersionPayload(v);
            if (!dataStr || !modelerRef.current) {
              if (!silent) {
                setFormToast({
                  message: 'Skipped corrupted or unavailable Form snapshot payload.',
                  type: 'error',
                });
              }
              onComplete?.({ ok: false, error: 'Form snapshot payload is unavailable.' });
              return;
            }
            const schema = typeof dataStr === 'string' ? JSON.parse(dataStr) : dataStr;
            await modelerRef.current.importSchema(schema);
            setCurrentSchema(schema);
            if (!skipSnapshot) {
              useWorkspaceStore.getState().saveSnapshot(
                'form',
                dataStr,
                user.name,
                v.timestamp ? formatRestoreSnapshotDescription(v.timestamp) : `Restored ${verLabel}`
              );
            } else {
              useWorkspaceStore.getState().setUnsavedChanges('form', false);
            }
            window.dispatchEvent(new CustomEvent('provide-model-xml', { detail: { tab: 'form', xml: dataStr } }));
            if (!silent) {
              setFormToast({
                message: fromBundle
                  ? 'Restored Form schema from ZIP project bundle.'
                  : fromCrossTab
                  ? `Reloaded Form schema (${verLabel}) from local storage.`
                  : `Form schema restored to ${verLabel}.`,
                type: 'success',
              });
            }
            onComplete?.({ ok: true });
          } catch (err: any) {
            console.error('Failed to restore:', err);
            if (!silent) {
              setFormToast({ message: 'Failed to restore form schema.', type: 'error' });
            }
            onComplete?.({ ok: false, error: 'Failed to reload form schema.' });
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

  useEffect(() => {
    const onOpenHistory = (e: any) => {
      if (!e.detail || e.detail.tab === 'form') {
        setShowHistory(true);
      }
    };
    window.addEventListener('open-history-sidebar', onOpenHistory);

    const onSaveSnapshotRequest = async (e: any) => {
      if (!e.detail || e.detail.tab === 'form') {
        if (!modelerRef.current) {
          e.detail?.onComplete?.(false);
          return;
        }
        try {
          const schema = modelerRef.current.getSchema();
          const jsonStr = JSON.stringify(schema, null, 2);
          const desc = e.detail?.description || 'Manual Snapshot';
          const tag = e.detail?.tag;
          const isPinned = e.detail?.isPinned || false;
          const version = e.detail?.version;
          const saved = saveSnapshot('form', jsonStr, user.name, desc, tag, isPinned, undefined, version);
          if (!e.detail?.silent) {
            setFormToast({ message: `Form version ${saved.version || ''} saved successfully.`.replace(/\s+/g, ' '), type: 'success' });
          }
          e.detail?.onComplete?.(true);
        } catch (err) {
          console.error('Error saving snapshot:', err);
          if (!e.detail?.silent) {
            setFormToast({ message: 'Failed to save Form version snapshot.', type: 'error' });
          }
          e.detail?.onComplete?.(false);
        }
      }
    };
    const onRequestXml = (e: any) => {
      if (!e.detail || e.detail.tab === 'form') {
        if (!modelerRef.current) return;
        try {
          const schema = modelerRef.current.getSchema();
          window.dispatchEvent(new CustomEvent('provide-model-xml', {
            detail: { tab: 'form', xml: JSON.stringify(schema, null, 2) }
          }));
        } catch (err) {
          // ignore
        }
      }
    };
    window.addEventListener('save-snapshot-request', onSaveSnapshotRequest);
    window.addEventListener('request-model-xml', onRequestXml);

    return () => {
      window.removeEventListener('open-history-sidebar', onOpenHistory);
      window.removeEventListener('save-snapshot-request', onSaveSnapshotRequest);
      window.removeEventListener('request-model-xml', onRequestXml);
    };
  }, [user.name, saveSnapshot]);

  const handleSave = async () => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot save changes.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const schema = modelerRef.current.getSchema();
      const jsonStr = JSON.stringify(schema, null, 2);
      const saved = saveSnapshot('form', jsonStr, user.name, 'Manual Save');
      exportModelToFile('form', jsonStr, `form-schema-${saved.version || 'v1.0.0'}`);
      setFormToast({ message: `Form ${saved.version || ''} saved and downloaded as .json.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving Form', err);
      setFormToast({ message: 'Failed to save Form schema.', type: 'error' });
    }
  };

  const handleSaveSnapshot = async (desc?: string, tag?: string, isPinned?: boolean, version?: string) => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Edit mode required.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    try {
      const schema = modelerRef.current.getSchema();
      const jsonStr = JSON.stringify(schema, null, 2);
      const saved = saveSnapshot('form', jsonStr, user.name, desc || 'Sidebar Snapshot', tag, isPinned, undefined, version);
      setFormToast({ message: `Form version ${saved.version || ''} saved.`.replace(/\s+/g, ' '), type: 'success' });
    } catch (err) {
      console.error('Error saving snapshot', err);
      setFormToast({ message: 'Failed to save snapshot.', type: 'error' });
    }
  };

  const handleExport = async () => {
    if (!modelerRef.current) {
      setFormToast({ message: 'Form editor is still initializing.', type: 'warning' });
      return;
    }
    try {
      const schema = modelerRef.current.getSchema();
      const jsonStr = JSON.stringify(schema, null, 2);
      const latestVer = useWorkspaceStore.getState().formVersions?.[0]?.version;
      exportModelToFile('form', jsonStr, latestVer ? `form-schema-${latestVer}` : undefined);
      setFormToast({ message: 'Form schema downloaded as .json file.', type: 'success' });
    } catch (err) {
      console.error('Error exporting Form', err);
      setFormToast({ message: 'Failed to export Form schema.', type: 'error' });
    }
  };

  const processUploadedFile = useCallback((file: File) => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot import schemas.', type: 'error' });
      return;
    }

    // File extension validation
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'json') {
      setFormToast({ message: 'Invalid file type. Please upload a .json file.', type: 'error' });
      return;
    }

    const sizeCheck = validateUploadFileSize(file);
    if (!sizeCheck.ok) {
      setFormToast({ message: sizeCheck.error || 'Uploaded Form JSON exceeds size limit.', type: 'error' });
      return;
    }

    if (!modelerRef.current) {
      setFormToast({ message: 'Form editor is not ready yet. Please try again.', type: 'warning' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const rawJsonStr = ev.target?.result as string;
        const sanitizedResult = sanitizeUploadedFormJson(rawJsonStr);
        if (!sanitizedResult.ok || !sanitizedResult.sanitizedJson || !sanitizedResult.parsed) {
          setFormToast({
            message: sanitizedResult.error || 'Uploaded Form JSON was rejected by safety checks.',
            type: 'error',
          });
          return;
        }

        const jsonStr = sanitizedResult.sanitizedJson;
        const schema = sanitizedResult.parsed;

        // Strict schema/content validation
        const errors = validateForm(jsonStr);
        if (errors.length > 0) {
          setFormToast({ message: 'Validation failed for uploaded Form JSON: ' + errors[0], type: 'error' });
          return;
        }

        const applyImport = async () => {
          if (!modelerRef.current) return;
          try {
            await modelerRef.current.importSchema(schema);
            setCurrentSchema(schema);
            const saved = saveSnapshot('form', jsonStr, user.name, `Uploaded ${file.name}`);
            const sanitizeNote =
              sanitizedResult.warnings.length > 0
                ? ` (sanitized: ${sanitizedResult.warnings[0]})`
                : '';
            setFormToast({
              message: `Loaded ${file.name} (${saved.version || 'v1.0.0'}) successfully.${sanitizeNote}`,
              type: sanitizedResult.warnings.length > 0 ? 'warning' : 'success',
            });
            window.dispatchEvent(new CustomEvent('provide-model-xml', {
              detail: { tab: 'form', xml: jsonStr }
            }));
          } catch (err: any) {
            console.error('Import failed', err);
            setFormToast({ message: 'Failed to display uploaded Form schema: ' + (err.message || 'Invalid form schema structure'), type: 'error' });
          }
        };

        requestGuardedAction({
          kind: 'upload',
          label: file.name,
          execute: applyImport,
        });
      } catch (err: any) {
        setFormToast({ message: 'Invalid JSON schema file: ' + (err?.message || 'Parse error'), type: 'error' });
      }
    };
    reader.onerror = () => {
      setFormToast({ message: 'Failed to read the selected .json file.', type: 'error' });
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
    acceptedExtensions: ['json'],
    onFileDrop: processUploadedFile,
    onInvalidFile: (fileName) => {
      setFormToast({
        message: `Unsupported file "${fileName}". Drop a .json form schema onto the Form canvas.`,
        type: 'error',
      });
    },
  });

  const handleRevert = (v: VersionSnapshot) => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot revert schemas.', type: 'error' });
      return;
    }
    if (!modelerRef.current) return;
    const verLabel = v.version ? `${v.version} (${new Date(v.timestamp).toLocaleTimeString()})` : new Date(v.timestamp).toLocaleString();

    const executeRevert = async () => {
      if (!modelerRef.current) return;
      try {
        const dataStr = await resolveVersionPayload(v);
        if (!dataStr) {
          setFormToast({ message: 'Version payload not found in local storage.', type: 'error' });
          return;
        }
        const schema = JSON.parse(dataStr);
        await modelerRef.current.importSchema(schema);
        setCurrentSchema(schema);
        saveSnapshot('form', dataStr, user.name, `Restored from ${verLabel}`, undefined, false, v.viewport);
        setFormToast({ message: `Restored Form schema to ${verLabel}.`, type: 'success' });
        window.dispatchEvent(new CustomEvent('provide-model-xml', {
          detail: { tab: 'form', xml: dataStr }
        }));
        if (v.viewport) {
          if (typeof v.viewport.zoom === 'number') {
            setFormZoom(v.viewport.zoom);
          }
          if (containerNode && v.viewport.scroll) {
            containerNode.scrollTo({
              left: v.viewport.scroll.x,
              top: v.viewport.scroll.y,
              behavior: 'smooth'
            });
          }
        }
        setShowHistory(false);
      } catch (e) {
        console.error('Failed to revert Form version:', e);
        setFormToast({ message: 'Failed to parse or restore version JSON.', type: 'error' });
      }
    };

    requestGuardedAction({
      kind: 'restore',
      label: verLabel,
      execute: executeRevert,
    });
  };

  
  const handleGetJSONForTemplate = async () => {
    if (!modelerRef.current) return;
    const schema = modelerRef.current.getSchema();
    let svg: string | undefined = undefined;
    if (containerNode) {
      try {
        const el = containerNode.querySelector('.fjs-container') || containerNode;
        svg = await toSvg(el as HTMLElement, { backgroundColor: '#ffffff', style: { margin: '0' } });
      } catch (err) {
        console.warn('Failed to capture form preview', err);
      }
    }
    return { data: JSON.stringify(schema, null, 2), svg };
  };

  const handleLoadExample = (schema: any, mode: 'replace' | 'merge' = 'replace') => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot load templates.', type: 'error' });
      return;
    }
    
    if (mode === 'merge' && modelerRef.current) {
      try {
        const currentSchema = modelerRef.current.getSchema();
        const incomingSchema = typeof schema === 'string' ? JSON.parse(schema) : schema;
        
        // Merge components array
        const mergedComponents = [
            ...(currentSchema.components || []),
            ...(incomingSchema.components || []).map((c: any) => ({ ...c, key: `${c.key}_${createSecureToken(5)}` }))
        ];
        
        const mergedSchema = { ...currentSchema, components: mergedComponents };
        modelerRef.current.importSchema(mergedSchema).catch((err: any) => console.error(err));
        return;
      } catch(e) {
        console.error("Form merge failed", e);
      }
    }

    if (modelerRef.current) {
      modelerRef.current.importSchema(typeof schema === 'string' ? JSON.parse(schema) : schema).catch((err: any) => console.error(err));
    }
  };

  const handleSyncFromBpmn = () => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot modify schemas.', type: 'error' });
      return;
    }
    const bpmnSnaps = useWorkspaceStore.getState().bpmnVersions;
    if (bpmnSnaps.length === 0) {
      setFormToast({ message: 'No BPMN models saved to sync from.', type: 'warning' });
      return;
    }
    
    try {
      const xml = bpmnSnaps[0].data ?? '';
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');
      
      const tasks = Array.from(doc.querySelectorAll('userTask, serviceTask, task, manualTask, businessRuleTask'));
      
      if (tasks.length === 0) {
        setFormToast({ message: 'No tasks found in the latest BPMN model.', type: 'info' });
        return;
      }
      
      const currentSchema = modelerRef.current.getSchema();
      const newComponents = [...(currentSchema.components || [])];
      let added = 0;
      
      tasks.forEach((task: any) => {
        const name = task.getAttribute('name');
        if (!name) return;
        
        const key = name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        
        // Check if field already exists
        if (!newComponents.find((c: any) => c.key === key)) {
          const isUserTask = task.tagName.includes('userTask');
          newComponents.push({
            type: isUserTask ? 'textfield' : 'checkbox',
            key: key,
            label: isUserTask ? `Assignee: ${name}` : `Completed: ${name}`
          });
          added++;
        }
      });
      
      if (added > 0) {
        const newSchema = { ...currentSchema, components: newComponents };
        modelerRef.current.importSchema(newSchema).then(() => {
          setFormToast({ message: `Successfully synced ${added} new variable(s) from BPMN.`, type: 'success' });
        }).catch((e: any) => console.error('Import failed', e));
      } else {
        setFormToast({ message: 'No new tasks to sync from BPMN.', type: 'info' });
      }
    } catch (e) {
      console.error('Failed to sync from BPMN', e);
      setFormToast({ message: 'Error parsing BPMN XML.', type: 'error' });
    }
  };

  const handleSyncFromDmn = () => {
    if (!canEdit) {
      setFormToast({ message: 'Permission denied: Viewers cannot modify schemas.', type: 'error' });
      return;
    }
    const dmnSnaps = useWorkspaceStore.getState().dmnVersions;
    if (dmnSnaps.length === 0) {
      setFormToast({ message: 'No DMN models saved to sync from.', type: 'warning' });
      return;
    }
    
    try {
      const xml = dmnSnaps[0].data ?? '';
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');
      const outputs = doc.querySelectorAll('output');
      
      if (outputs.length === 0) {
        setFormToast({ message: 'No output variables found in the latest DMN model.', type: 'info' });
        return;
      }

      const currentSchema = modelerRef.current.getSchema();
      const newComponents = [...(currentSchema.components || [])];
      let added = 0;

      outputs.forEach(out => {
        const name = out.getAttribute('name') || out.getAttribute('label');
        if (!name) return;
        
        // Check if field already exists
        if (!newComponents.find((c: any) => c.key === name)) {
          const typeRef = out.getAttribute('typeRef');
          const type = (typeRef === 'integer' || typeRef === 'number') ? 'number' : 
                       (typeRef === 'boolean') ? 'checkbox' : 'textfield';
          
          newComponents.push({
            type,
            key: name,
            label: out.getAttribute('label') || name
          });
          added++;
        }
      });

      if (added > 0) {
        const newSchema = { ...currentSchema, components: newComponents };
        modelerRef.current.importSchema(newSchema).then(() => {
          setFormToast({ message: `Successfully synced ${added} new variable(s) from DMN.`, type: 'success' });
        }).catch((e: any) => console.error('Import failed', e));
      } else {
        setFormToast({ message: 'All DMN output variables are already in the form.', type: 'info' });
      }
    } catch(e) {
      console.error('Failed to sync from DMN', e);
      setFormToast({ message: 'Error parsing DMN XML.', type: 'error' });
    }
  };

  const handleOpenPreview = () => {
    try {
      if (modelerRef.current) {
        const schema = modelerRef.current.getSchema();
        setCurrentSchema(schema);
        setShowPreview(true);
      }
    } catch (e) {
      console.error('Failed to get schema for preview', e);
    }
  };

  const handleCompareSelect = (v: VersionSnapshot) => {
    if (selectedForCompare.find((x) => x.id === v.id)) {
      setSelectedForCompare(selectedForCompare.filter((x) => x.id !== v.id));
    } else if (selectedForCompare.length < 2) {
      setSelectedForCompare([...selectedForCompare, v]);
    }
  };

  const handleCompareToCurrent = async (v: VersionSnapshot) => {
    if (!modelerRef.current) return;
    try {
      const schema = modelerRef.current.getSchema();
      const currentSnapshot = {
        id: 'current',
        timestamp: Date.now(),
        author: 'Current Workspace',
        description: 'Unsaved Changes',
        data: JSON.stringify(schema, null, 2),
        type: 'form',
      };
      setSelectedForCompare([currentSnapshot as any, v]);
    } catch (e) {
      console.error('Failed to compare form against current schema:', e);
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col p-4 bg-gray-50/50 dark:bg-slate-950">
      <ModelerToolbar
        type="form"
        canEdit={canEdit}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onShortcutsToggle={() => setIsShortcutsOpen(true)}
        onExportJSON={handleExport}
        onImport={handleImport}
        importAccept=".json"
        onSimulatorToggle={handleOpenPreview}
        onTemplatesToggle={() => setIsTemplatesOpen(!isTemplatesOpen)}
        onHistoryToggle={() => setShowHistory(!showHistory)}
        onExportPDF={() => exportPDF(useWorkspaceStore.getState().comments['form'] || {}, validationErrors)}
        onExportMD={() => exportMD(useWorkspaceStore.getState().comments['form'] || {}, validationErrors)}
        onSyncDmn={handleSyncFromDmn}
        onSyncBpmn={handleSyncFromBpmn}
        onLoadTemplate={handleLoadExample}
        onResetViewport={handleResetViewport}
      />
      <ErrorBoundary>
        <div className="flex w-full h-full gap-4 overflow-hidden">
          <div {...dropZoneProps} className="flex-1 relative overflow-hidden">
            <DiagramLockBanner layer="form" />
            <div 
              ref={setContainerNode} 
              className={`w-full h-full bg-white dark:bg-slate-900 rounded-lg shadow-sm border border-gray-200 dark:border-slate-700 overflow-auto ${isLocked ? 'locked-diagram' : ''}`} 
            />

            <DiagramLoadingOverlay
              type="form"
              isVisible={isModelerLoading}
              message={modelerLoadingMessage}
            />

            <CanvasFileDropOverlay
              type="form"
              isVisible={isDraggingOver}
              fileName={draggedFileName}
            />

            <UnsavedChangesGuardBanner
              type="form"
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

            {/* Interactive Vertical Floating Minimap for Form Editor */}
            <FormMinimap containerNode={containerNode} formZoom={formZoom} />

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
</div>
          {canEdit && (
            <div 
              ref={setPropertiesNode} 
              className="w-80 bg-white dark:bg-slate-900 rounded-lg shadow-sm border border-gray-200 dark:border-slate-700 overflow-y-auto" 
            />
          )}
        </div>
      </ErrorBoundary>

      
      <React.Suspense fallback={null}>
        <TemplatesDrawer
          type="form"
          isOpen={isTemplatesOpen}
          canEdit={canEdit}
          onClose={() => setIsTemplatesOpen(false)}
          onLoadTemplate={(data) => {
             handleLoadExample(data);
             setIsTemplatesOpen(false);
          }}
          onSaveCurrent={handleGetJSONForTemplate}
        />
      </React.Suspense>

      {showHistory && (
        <HistoryPanel
          type="form"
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
            const schema = modelerRef.current.getSchema();
            return JSON.stringify(schema, null, 2);
          }}
        />
      )}

      {selectedForCompare.length === 2 && (
        <React.Suspense fallback={<div className="fixed inset-0 z-100 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs"><div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 rounded-lg shadow-xl text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center"><svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Loading Diff Engine...</div></div>}>
          <CompareModal
            type="form"
            versionA={selectedForCompare[1]}
            versionB={selectedForCompare[0]}
            onClose={() => setSelectedForCompare([])}
          />
        </React.Suspense>
      )}

      {showPreview && currentSchema && (
        <FormPreviewModal
          isOpen={showPreview}
          onClose={() => setShowPreview(false)}
          schema={currentSchema}
        />
      )}

      {/* Form Action Toast Notification */}
      {formToast && (
        <div className={`absolute top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full shadow-xl border backdrop-blur-md text-xs font-semibold animate-in fade-in slide-in-from-top-4 duration-200 ${
          formToast.type === 'error'
            ? 'bg-rose-50/95 dark:bg-rose-950/90 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-800'
            : formToast.type === 'success'
            ? 'bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800'
            : 'bg-blue-50/95 dark:bg-blue-950/90 text-blue-800 dark:text-blue-200 border-blue-300 dark:border-blue-800'
        }`}>
          <span>{formToast.message}</span>
        </div>
      )}

      <FloatingNavControls onPan={handlePan} onResetZoom={handleResetZoom} onZoomIn={handleZoomIn} onZoomOut={handleZoomOut} currentZoom={formZoom} />
    </div>
  );
}
