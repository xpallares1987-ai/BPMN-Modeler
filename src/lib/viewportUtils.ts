/**
 * Pure viewport validation and safe diagram-js canvas application utilities.
 * Prevents `TypeError: The provided float value is non-finite` in SVGMatrix / Canvas._changeViewbox
 * when restoring or recording viewports on hidden (display: none) or transitioning containers.
 */

export interface SafeViewbox {
  x: number;
  y: number;
  width: number;
  height: number;
  scale?: number;
}

export interface ViewboxCandidate {
  x?: unknown;
  y?: unknown;
  width?: unknown;
  height?: unknown;
  scale?: unknown;
  outer?: { width?: unknown; height?: unknown } | null;
}

export interface DiagramCanvasLike {
  _container?: HTMLElement | null;
  viewbox?: (vb?: SafeViewbox) => ViewboxCandidate | undefined;
  resized?: () => void;
  zoom?: (scale?: number | 'fit-viewport', center?: string | { x: number; y: number }) => number;
  scroll?: (delta: { dx: number; dy: number }) => void;
}

export interface ViewportLike {
  zoom?: number;
  scroll?: { x: number; y: number };
  viewbox?: ViewboxCandidate;
}

/**
 * Validates and strips a diagram-js viewbox to finite numeric bounds with positive dimensions.
 * Rejects viewboxes captured from 0x0 / hidden containers (outer width/height <= 0) or non-finite values.
 */
export function sanitizeViewbox(vb: unknown): SafeViewbox | undefined {
  if (!vb || typeof vb !== 'object') return undefined;

  const { x, y, width, height, scale, outer } = vb as ViewboxCandidate;

  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }

  if (outer && typeof outer === 'object') {
    if (
      typeof outer.width !== 'number' ||
      typeof outer.height !== 'number' ||
      !Number.isFinite(outer.width) ||
      !Number.isFinite(outer.height) ||
      outer.width <= 0 ||
      outer.height <= 0
    ) {
      return undefined;
    }
  }

  if (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0)) {
    return undefined;
  }

  const clean: SafeViewbox = { x, y, width, height };
  if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
    clean.scale = scale;
  }
  return clean;
}

/**
 * Ensures a zoom level is a positive finite number within safe bounds.
 */
export function sanitizeZoom(zoom: unknown, fallback = 1): number {
  if (typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0.05 && zoom <= 20) {
    return zoom;
  }
  return fallback;
}

/**
 * Ensures scroll offsets are finite numbers.
 */
export function sanitizeScroll(
  scroll: { x?: unknown; y?: unknown } | undefined,
  fallback: { x: number; y: number } = { x: 0, y: 0 }
): { x: number; y: number } {
  const x = typeof scroll?.x === 'number' && Number.isFinite(scroll.x) ? scroll.x : fallback.x;
  const y = typeof scroll?.y === 'number' && Number.isFinite(scroll.y) ? scroll.y : fallback.y;
  return { x, y };
}

/**
 * Checks whether a diagram-js canvas container is currently laid out with positive dimensions.
 * Calling canvas.viewbox() or canvas.zoom() when the container is 0x0 causes division-by-zero NaN/Infinity.
 */
export function isCanvasContainerVisible(canvas: DiagramCanvasLike | null | undefined): boolean {
  if (!canvas) return false;
  try {
    const container: HTMLElement | null | undefined = canvas._container;
    if (container) {
      const rect = container.getBoundingClientRect();
      if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) {
        return false;
      }
      return true;
    }
    if (typeof canvas.viewbox === 'function') {
      const current = canvas.viewbox();
      const outer = current?.outer;
      return Boolean(
        outer &&
        typeof outer.width === 'number' &&
        typeof outer.height === 'number' &&
        Number.isFinite(outer.width) &&
        Number.isFinite(outer.height) &&
        outer.width > 0 &&
        outer.height > 0
      );
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Safely applies a saved viewport (viewbox or zoom/scroll) to a diagram-js canvas.
 * Guards against hidden/zero-size containers and corrupted non-finite viewport coordinates.
 */
export function safeApplyCanvasViewport(
  canvas: DiagramCanvasLike | null | undefined,
  viewport?: ViewportLike | null,
  options?: { fallbackFit?: boolean; callResized?: boolean }
): boolean {
  if (!canvas || !isCanvasContainerVisible(canvas)) {
    return false;
  }

  try {
    if (options?.callResized && typeof canvas.resized === 'function') {
      canvas.resized();
      if (!isCanvasContainerVisible(canvas)) {
        return false;
      }
    }

    const cleanViewbox = sanitizeViewbox(viewport?.viewbox);
    if (cleanViewbox && typeof canvas.viewbox === 'function') {
      // Pass only x, y, width, height so diagram-js calculates scale cleanly from live outer bounds
      canvas.viewbox({
        x: cleanViewbox.x,
        y: cleanViewbox.y,
        width: cleanViewbox.width,
        height: cleanViewbox.height,
      });
      return true;
    }

    if (
      typeof viewport?.zoom === 'number' &&
      Number.isFinite(viewport.zoom) &&
      viewport.zoom > 0.05 &&
      viewport.zoom <= 20 &&
      typeof canvas.zoom === 'function'
    ) {
      canvas.zoom(viewport.zoom);
      if (
        viewport.scroll &&
        Number.isFinite(viewport.scroll.x) &&
        Number.isFinite(viewport.scroll.y) &&
        typeof canvas.scroll === 'function'
      ) {
        canvas.scroll({ dx: viewport.scroll.x, dy: viewport.scroll.y });
      }
      return true;
    }

    if (options?.fallbackFit && typeof canvas.zoom === 'function') {
      canvas.zoom('fit-viewport', 'auto');
      return true;
    }

    return false;
  } catch (err) {
    console.warn('[viewportUtils] Skipped invalid viewport restoration:', err);
    return false;
  }
}
