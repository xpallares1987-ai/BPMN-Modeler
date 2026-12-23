import React, { useCallback, useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { safeApplyCanvasViewport, sanitizeViewbox } from '../../lib/viewportUtils';
import { useCanvasZoomShortcuts } from './useCanvasZoomShortcuts';
import { useShortcuts } from './useShortcuts';

interface UseTabViewportControlsOptions {
  type: 'bpmn' | 'dmn';
  isActive: boolean;
  modelerRef: React.MutableRefObject<any>;
  containerNode?: HTMLDivElement | null;
  onViewportReset?: () => void;
}

function getActiveCanvasAndSelection(type: 'bpmn' | 'dmn', modeler: any) {
  if (!modeler) return { canvas: null, selectionService: null };
  try {
    if (type === 'dmn') {
      const viewer = typeof modeler.getActiveViewer === 'function' ? modeler.getActiveViewer() : null;
      if (!viewer || typeof viewer.get !== 'function') {
        return { canvas: null, selectionService: null };
      }
      return {
        canvas: viewer.get('canvas', false),
        selectionService: viewer.get('selection', false),
      };
    }
    return {
      canvas: typeof modeler.get === 'function' ? modeler.get('canvas', false) : null,
      selectionService: typeof modeler.get === 'function' ? modeler.get('selection', false) : null,
    };
  } catch {
    return { canvas: null, selectionService: null };
  }
}

function persistCanvasViewport(type: 'bpmn' | 'dmn', canvas: any) {
  if (!canvas) return;
  try {
    const cleanVb = sanitizeViewbox(canvas.viewbox?.());
    const rawZoom = typeof canvas.zoom === 'function' ? canvas.zoom() : 1;
    useWorkspaceStore.getState().setTabViewport(type, {
      zoom: typeof rawZoom === 'number' && Number.isFinite(rawZoom) ? rawZoom : 1,
      scroll: { x: cleanVb?.x ?? 0, y: cleanVb?.y ?? 0 },
      viewbox: cleanVb,
    });
  } catch {
    // ignore transient canvas read failures
  }
}

/**
 * Shared viewport control hook for BPMN and DMN tabs.
 * Handles tab-activation viewport restoration, pan/zoom/selection-fit actions,
 * camera bookmark restoration, keyboard zoom shortcuts, and one-click Reset Viewport.
 */
export function useTabViewportControls({
  type,
  isActive,
  modelerRef,
  containerNode,
  onViewportReset,
}: UseTabViewportControlsOptions) {
  // Restore viewport safely upon tab activation
  useEffect(() => {
    if (!isActive || !modelerRef.current) return;
    let frameId: number | null = null;
    const timer = setTimeout(() => {
      frameId = requestAnimationFrame(() => {
        if (!modelerRef.current) return;
        try {
          const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
          const saved = useWorkspaceStore.getState().getTabViewport(type);
          if (saved) {
            if (canvas) {
              safeApplyCanvasViewport(canvas, saved, { callResized: true });
            }
            if (
              type === 'dmn' &&
              containerNode &&
              saved.scroll &&
              Number.isFinite(saved.scroll.x) &&
              Number.isFinite(saved.scroll.y)
            ) {
              containerNode.scrollLeft = saved.scroll.x;
              containerNode.scrollTop = saved.scroll.y;
              const tableElem = containerNode.querySelector(
                '.tjs-table-container, .tjs-container, .dmn-decision-table-container'
              );
              if (tableElem) {
                tableElem.scrollLeft = saved.scroll.x;
                tableElem.scrollTop = saved.scroll.y;
              }
            }
          }
        } catch (err) {
          console.warn(`Could not restore ${type.toUpperCase()} viewport upon tab activation`, err);
        }
      });
    }, 50);

    return () => {
      clearTimeout(timer);
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, [type, isActive, modelerRef, containerNode]);

  const handlePan = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
      if (!canvas) return;

      const panStep = 50;
      let dx = 0;
      let dy = 0;
      switch (direction) {
        case 'up':
          dy = panStep;
          break;
        case 'down':
          dy = -panStep;
          break;
        case 'left':
          dx = panStep;
          break;
        case 'right':
          dx = -panStep;
          break;
      }
      try {
        canvas.scroll({ dx, dy });
        persistCanvasViewport(type, canvas);
      } catch {
        // ignore
      }
    },
    [type, modelerRef]
  );

  const handleResetZoom = useCallback(() => {
    const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
    if (!canvas) return;
    try {
      if (typeof canvas.resized === 'function') {
        canvas.resized();
      }
      canvas.zoom('fit-viewport', 'auto');
      persistCanvasViewport(type, canvas);
    } catch {
      // ignore
    }
  }, [type, modelerRef]);

  /**
   * Clears any corrupted or off-screen persisted viewport from sessionStorage & store,
   * recalculates canvas bounds, and recenters the active diagram or table.
   */
  const handleResetViewport = useCallback(() => {
    useWorkspaceStore.getState().resetTabViewport(type);

    if (type === 'dmn' && containerNode) {
      containerNode.scrollLeft = 0;
      containerNode.scrollTop = 0;
      const tableElem = containerNode.querySelector(
        '.tjs-table-container, .tjs-container, .dmn-decision-table-container'
      );
      if (tableElem) {
        tableElem.scrollLeft = 0;
        tableElem.scrollTop = 0;
      }
    }

    const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
    if (canvas) {
      try {
        if (typeof canvas.resized === 'function') {
          canvas.resized();
        }
        canvas.zoom('fit-viewport', 'auto');
        persistCanvasViewport(type, canvas);
      } catch {
        // ignore
      }
    }

    onViewportReset?.();
  }, [type, modelerRef, containerNode, onViewportReset]);

  const handleZoomIn = useCallback(() => {
    const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
    if (!canvas) return;
    try {
      const current = canvas.zoom();
      if (typeof current === 'number' && Number.isFinite(current)) {
        canvas.zoom(Math.min(3, current * 1.2));
        persistCanvasViewport(type, canvas);
      }
    } catch {
      // ignore
    }
  }, [type, modelerRef]);

  const handleZoomOut = useCallback(() => {
    const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
    if (!canvas) return;
    try {
      const current = canvas.zoom();
      if (typeof current === 'number' && Number.isFinite(current)) {
        canvas.zoom(Math.max(0.2, current / 1.2));
        persistCanvasViewport(type, canvas);
      }
    } catch {
      // ignore
    }
  }, [type, modelerRef]);

  const handleZoomToSelection = useCallback(() => {
    const { canvas, selectionService } = getActiveCanvasAndSelection(type, modelerRef.current);
    if (!canvas) return;
    try {
      const selection = selectionService ? selectionService.get() : [];
      if (selection && selection.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        selection.forEach((el: any) => {
          if (typeof el.x === 'number' && typeof el.y === 'number') {
            minX = Math.min(minX, el.x);
            minY = Math.min(minY, el.y);
            maxX = Math.max(maxX, el.x + (el.width || 100));
            maxY = Math.max(maxY, el.y + (el.height || 80));
          }
        });

        if (Number.isFinite(minX) && Number.isFinite(maxX)) {
          const pad = type === 'bpmn' ? 80 : 60;
          const bbox = {
            x: minX - pad,
            y: minY - pad,
            width: Math.max(160, maxX - minX + pad * 2),
            height: Math.max(120, maxY - minY + pad * 2),
          };
          safeApplyCanvasViewport(canvas, { viewbox: bbox });
          persistCanvasViewport(type, canvas);
          return;
        }
      }
      handleResetZoom();
    } catch (err) {
      console.error(`Failed to zoom to selection in ${type.toUpperCase()}`, err);
    }
  }, [type, modelerRef, handleResetZoom]);

  const allowPlainArrowPan = useCallback(() => {
    const modeler = modelerRef.current;
    if (!modeler) return false;
    if (type === 'dmn') {
      try {
        const activeView = typeof modeler.getActiveView === 'function' ? modeler.getActiveView() : null;
        if (activeView && activeView.type !== 'drd') {
          return false;
        }
      } catch {
        return false;
      }
    }
    const { canvas, selectionService } = getActiveCanvasAndSelection(type, modeler);
    if (!canvas) return false;
    try {
      const selected = selectionService ? selectionService.get() : [];
      return !selected || selected.length === 0;
    } catch {
      return true;
    }
  }, [type, modelerRef]);

  useCanvasZoomShortcuts({
    isActive,
    onZoomIn: handleZoomIn,
    onZoomOut: handleZoomOut,
    onResetZoom: handleResetZoom,
    onZoomToSelection: handleZoomToSelection,
    onPan: handlePan,
    allowPlainArrowPan,
  });

  useShortcuts(
    {
      'alt+shift+0': (e) => {
        e.preventDefault();
        handleResetViewport();
      },
    },
    [handleResetViewport],
    isActive
  );

  // Listen for Camera Bookmark restore event
  useEffect(() => {
    const handleRestoreBookmark = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.type !== type || !detail?.bookmark) return;
      const { bookmark } = detail;
      const { canvas } = getActiveCanvasAndSelection(type, modelerRef.current);
      try {
        if (canvas) {
          safeApplyCanvasViewport(canvas, bookmark);
          persistCanvasViewport(type, canvas);
        }
        if (type === 'dmn' && containerNode && bookmark.scroll) {
          if (Number.isFinite(bookmark.scroll.x)) containerNode.scrollLeft = bookmark.scroll.x;
          if (Number.isFinite(bookmark.scroll.y)) containerNode.scrollTop = bookmark.scroll.y;
          const tableElem = containerNode.querySelector(
            '.tjs-table-container, .tjs-container, .dmn-decision-table-container'
          );
          if (tableElem) {
            if (Number.isFinite(bookmark.scroll.x)) tableElem.scrollLeft = bookmark.scroll.x;
            if (Number.isFinite(bookmark.scroll.y)) tableElem.scrollTop = bookmark.scroll.y;
          }
        }
      } catch (err) {
        console.error(`Failed to restore camera bookmark in ${type.toUpperCase()}`, err);
      }
    };
    window.addEventListener('restore-camera-bookmark', handleRestoreBookmark);
    return () => window.removeEventListener('restore-camera-bookmark', handleRestoreBookmark);
  }, [type, modelerRef, containerNode]);

  return {
    handlePan,
    handleZoomIn,
    handleZoomOut,
    handleResetZoom,
    handleResetViewport,
    handleZoomToSelection,
  };
}
