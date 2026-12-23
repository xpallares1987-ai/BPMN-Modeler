import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ModelType } from '../../lib/storage';
import { useWorkspaceStore, type TabViewportState } from '../../store/workspaceStore';
import {
  isCanvasContainerVisible,
  sanitizeScroll,
  sanitizeViewbox,
  sanitizeZoom,
} from '../../lib/viewportUtils';

export const BEFORE_TAB_SWITCH_EVENT = 'workspace-before-tab-switch';

export interface UseViewportPersistenceOptions {
  type: ModelType;
  isActive: boolean;
  modeler: any;
  modelerRef: React.MutableRefObject<any>;
  containerNode: HTMLDivElement | null;
  zoom?: number;
}

function getModelerCanvas(type: ModelType, modeler: any): any {
  if (!modeler) return null;
  try {
    if (type === 'bpmn') {
      return typeof modeler.get === 'function' ? modeler.get('canvas', false) : null;
    }
    if (type === 'dmn') {
      const viewer = typeof modeler.getActiveViewer === 'function' ? modeler.getActiveViewer() : null;
      if (viewer && typeof viewer.get === 'function') {
        return viewer.get('canvas', false);
      }
      return typeof modeler.get === 'function' ? modeler.get('canvas', false) : null;
    }
  } catch {
    return null;
  }
  return null;
}

function isElementVisible(node: HTMLElement | null): boolean {
  if (!node) return false;
  try {
    const rect = node.getBoundingClientRect();
    return Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0;
  } catch {
    return false;
  }
}

/**
 * Captures a strictly finite viewport snapshot using the active BPMN/DMN modeler canvas API
 * (or the Form container's zoom & scroll geometry). Returns `null` if the container is hidden
 * (`display: none` / 0x0) or if any coordinate/zoom value is non-finite.
 */
export function captureDiagramViewport(
  type: ModelType,
  modeler: any,
  containerNode: HTMLDivElement | null,
  formZoom?: number
): TabViewportState | null {
  if (type === 'bpmn' || type === 'dmn') {
    const canvas = getModelerCanvas(type, modeler);
    if (canvas && isCanvasContainerVisible(canvas)) {
      try {
        const rawViewbox = typeof canvas.viewbox === 'function' ? canvas.viewbox() : undefined;
        const cleanViewbox = sanitizeViewbox(rawViewbox);
        const rawZoom =
          cleanViewbox?.scale ?? (typeof canvas.zoom === 'function' ? canvas.zoom() : undefined);

        if (cleanViewbox) {
          return {
            zoom: sanitizeZoom(rawZoom, 1),
            scroll: sanitizeScroll({ x: cleanViewbox.x, y: cleanViewbox.y }, { x: 0, y: 0 }),
            viewbox: cleanViewbox,
            updatedAt: Date.now(),
          };
        }

        if (typeof rawZoom === 'number' && Number.isFinite(rawZoom) && rawZoom > 0.05 && rawZoom <= 20) {
          return {
            zoom: rawZoom,
            scroll: { x: 0, y: 0 },
            updatedAt: Date.now(),
          };
        }
      } catch {
        // Fall through to container scroll fallback for DMN decision tables
      }
    }

    // DMN Decision Table / Literal Expression views do not expose a diagram-js canvas service
    if (type === 'dmn' && isElementVisible(containerNode)) {
      const tableElem = containerNode!.querySelector(
        '.tjs-table-container, .tjs-container, .dmn-decision-table-container'
      ) as HTMLElement | null;
      const scrollSource = tableElem || containerNode!;
      const existing = useWorkspaceStore.getState().getTabViewport('dmn');
      return {
        zoom: sanitizeZoom(existing?.zoom, 1),
        scroll: sanitizeScroll(
          { x: scrollSource.scrollLeft, y: scrollSource.scrollTop },
          { x: 0, y: 0 }
        ),
        viewbox: sanitizeViewbox(existing?.viewbox),
        updatedAt: Date.now(),
      };
    }

    return null;
  }

  // Form editor viewport capture
  if (type === 'form' && isElementVisible(containerNode)) {
    return {
      zoom: sanitizeZoom(formZoom, 1),
      scroll: sanitizeScroll(
        { x: containerNode!.scrollLeft, y: containerNode!.scrollTop },
        { x: 0, y: 0 }
      ),
      updatedAt: Date.now(),
    };
  }

  return null;
}

/**
 * Captures the diagram viewport using the BPMN/DMN modeler API (or Form container state)
 * and persists strictly finite bounds into `workspaceStore.tabViewports` before switching tabs,
 * on visibility changes, and on unmount to prevent non-finite viewport errors on re-mount.
 */
export function useViewportPersistence({
  type,
  isActive,
  modeler,
  modelerRef,
  containerNode,
  zoom,
}: UseViewportPersistenceOptions) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const containerRef = useRef(containerNode);
  containerRef.current = containerNode;

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const lastValidViewportRef = useRef<TabViewportState | null>(null);

  const captureAndSaveViewport = useCallback((): TabViewportState | null => {
    const live = captureDiagramViewport(
      type,
      modelerRef.current,
      containerRef.current,
      zoomRef.current
    );

    const viewportToPersist = live ?? lastValidViewportRef.current;
    if (!viewportToPersist) {
      return null;
    }

    const sanitized: TabViewportState = {
      zoom: sanitizeZoom(viewportToPersist.zoom, 1),
      scroll: sanitizeScroll(viewportToPersist.scroll, { x: 0, y: 0 }),
      viewbox: sanitizeViewbox(viewportToPersist.viewbox),
      updatedAt: Date.now(),
    };

    lastValidViewportRef.current = sanitized;
    useWorkspaceStore.getState().setTabViewport(type, sanitized);
    return sanitized;
  }, [type, modelerRef]);

  // Continuously cache valid finite viewports while the canvas is active and visible
  useEffect(() => {
    if (!isActive) return;

    if (type === 'form') {
      const snapshot = captureDiagramViewport('form', modelerRef.current, containerNode, zoom);
      if (snapshot) {
        lastValidViewportRef.current = snapshot;
      }
      if (!containerNode) return;
      const onScroll = () => {
        const next = captureDiagramViewport('form', modelerRef.current, containerNode, zoomRef.current);
        if (next) {
          lastValidViewportRef.current = next;
        }
      };
      containerNode.addEventListener('scroll', onScroll, { passive: true });
      return () => containerNode.removeEventListener('scroll', onScroll);
    }

    if (!modeler) return;

    const recordLiveCanvas = () => {
      if (!isActiveRef.current) return;
      const next = captureDiagramViewport(type, modeler, containerRef.current);
      if (next) {
        lastValidViewportRef.current = next;
      }
    };

    let attachedViewer: any = null;

    const attachViewerListener = () => {
      const viewer =
        type === 'dmn' && typeof modeler.getActiveViewer === 'function'
          ? modeler.getActiveViewer()
          : modeler;

      if (attachedViewer && attachedViewer !== viewer && typeof attachedViewer.off === 'function') {
        try {
          attachedViewer.off('canvas.viewbox.changed', recordLiveCanvas);
        } catch {
          // ignore
        }
      }

      attachedViewer = viewer;
      if (viewer && typeof viewer.on === 'function') {
        viewer.on('canvas.viewbox.changed', recordLiveCanvas);
      }
      recordLiveCanvas();
    };

    attachViewerListener();

    if (type === 'dmn' && typeof modeler.on === 'function') {
      modeler.on('views.changed', attachViewerListener);
    }

    return () => {
      if (attachedViewer && typeof attachedViewer.off === 'function') {
        try {
          attachedViewer.off('canvas.viewbox.changed', recordLiveCanvas);
        } catch {
          // ignore
        }
      }
      if (type === 'dmn' && typeof modeler.off === 'function') {
        try {
          modeler.off('views.changed', attachViewerListener);
        } catch {
          // ignore
        }
      }
    };
  }, [type, isActive, modeler, modelerRef, containerNode, zoom]);

  // Capture live viewport synchronously BEFORE tab switch hides the container (`display: none`)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeTabSwitch = (event: Event) => {
      const detail = (event as CustomEvent<{ from?: string; to?: string }>)?.detail;
      if (isActiveRef.current && (!detail?.from || detail.from === type)) {
        captureAndSaveViewport();
      }
    };

    const handlePageHide = () => {
      if (isActiveRef.current) {
        captureAndSaveViewport();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && isActiveRef.current) {
        captureAndSaveViewport();
      }
    };

    window.addEventListener(BEFORE_TAB_SWITCH_EVENT, handleBeforeTabSwitch);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener(BEFORE_TAB_SWITCH_EVENT, handleBeforeTabSwitch);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [type, captureAndSaveViewport]);

  // Persist viewport on deactivation (`isActive: true -> false`) and on component unmount
  useLayoutEffect(() => {
    if (!isActive) return;
    return () => {
      captureAndSaveViewport();
    };
  }, [isActive, captureAndSaveViewport]);

  return { captureAndSaveViewport };
}
