import { useEffect } from 'react';

type PanDirection = 'up' | 'down' | 'left' | 'right';

interface UseCanvasZoomShortcutsOptions {
  isActive?: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomToSelection?: () => void;
  onPan?: (direction: PanDirection) => void;
  /**
   * Optional predicate returning true when plain Arrow keys (without Alt) are safe to pan
   * without colliding with diagram-js element nudging or DMN decision-table cell navigation.
   */
  allowPlainArrowPan?: () => boolean;
}

const ARROW_KEY_TO_DIRECTION: Record<string, PanDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/**
 * Universal Keyboard Shortcuts Hook for Canvas Zoom, Selection Centering, and Arrow-Key Panning.
 *
 * Intercepts:
 * - Ctrl/Cmd + + / = : Zoom In
 * - Ctrl/Cmd + -     : Zoom Out
 * - Ctrl/Cmd + 0     : Reset Zoom (Fit to Screen)
 * - Shift + 1        : Zoom to Current Selection
 * - Alt + Arrow Keys : Pan Canvas (always active across BPMN, DMN, and Form)
 * - Arrow Keys       : Pan Canvas when no diagram element is selected and no input/editor is focused
 */
export function useCanvasZoomShortcuts({
  isActive = true,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onZoomToSelection,
  onPan,
  allowPlainArrowPan,
}: UseCanvasZoomShortcutsOptions) {
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not intercept if user is typing inside an input, textarea, select, or contentEditable element
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable ||
        target?.closest?.('.djs-direct-editing-parent, [role="dialog"], [role="menu"]')
      ) {
        return;
      }

      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      // 1. Zoom In: Ctrl + + / Ctrl + = / Cmd + +
      if (isCtrlOrMeta && (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd' || e.code === 'Equal')) {
        e.preventDefault();
        e.stopPropagation();
        onZoomIn();
        return;
      }

      // 2. Zoom Out: Ctrl + - / Cmd + -
      if (isCtrlOrMeta && (e.key === '-' || e.code === 'NumpadSubtract' || e.code === 'Minus')) {
        e.preventDefault();
        e.stopPropagation();
        onZoomOut();
        return;
      }

      // 3. Reset Zoom: Ctrl + 0 / Cmd + 0
      if (isCtrlOrMeta && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
        e.preventDefault();
        e.stopPropagation();
        onResetZoom();
        return;
      }

      // 4. Zoom to Selection: Shift + 1
      if (e.shiftKey && !isCtrlOrMeta && !e.altKey && (e.key === '1' || e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        e.stopPropagation();
        if (onZoomToSelection) {
          onZoomToSelection();
        } else {
          onResetZoom();
        }
        return;
      }

      // 5. Accessible Arrow-Key Canvas Panning
      if (onPan && !isCtrlOrMeta && ARROW_KEY_TO_DIRECTION[e.key]) {
        const direction = ARROW_KEY_TO_DIRECTION[e.key];
        const isAltPan = e.altKey && !e.shiftKey;
        const isPlainPan =
          !e.altKey &&
          !e.shiftKey &&
          !(target instanceof HTMLButtonElement) &&
          !(target instanceof HTMLAnchorElement) &&
          (allowPlainArrowPan ? allowPlainArrowPan() : false);

        if (isAltPan || isPlainPan) {
          e.preventDefault();
          e.stopPropagation();
          onPan(direction);
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isActive, onZoomIn, onZoomOut, onResetZoom, onZoomToSelection, onPan, allowPlainArrowPan]);
}
