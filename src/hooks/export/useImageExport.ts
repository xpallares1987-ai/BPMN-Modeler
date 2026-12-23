import { useState, useCallback, useRef } from 'react';
import * as htmlToImage from 'html-to-image';
import { downloadBlob, downloadDataUrl } from '../../lib/storage';

export interface ImageExportOptions {
  modelerRef: React.RefObject<any> | { current: any };
  containerNode: HTMLDivElement | null;
  type: 'bpmn' | 'dmn';
  defaultTitle?: string;
}

export interface ExportNotification {
  type: 'success' | 'error' | 'info';
  message: string;
}

/**
 * Enterprise hook to export BPMN process models and DMN decision models as SVG and PNG.
 * Provides high-resolution vector and 2x retina raster graphics suitable for
 * architecture documentation, external audit reports, and specification handoffs.
 */
export function useImageExport({
  modelerRef,
  containerNode,
  type,
  defaultTitle
}: ImageExportOptions) {
  const [isExporting, setIsExporting] = useState<'svg' | 'png' | null>(null);
  const [notification, setNotification] = useState<ExportNotification | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showNotification = useCallback((notif: ExportNotification) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setNotification(notif);
    toastTimeoutRef.current = setTimeout(() => {
      setNotification(null);
    }, 4000);
  }, []);

  const dismissNotification = useCallback(() => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setNotification(null);
  }, []);

  const getCleanBaseFilename = useCallback(() => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const prefix = type === 'bpmn' ? 'bpmn-workflow' : 'dmn-decision';
    return defaultTitle
      ? `${defaultTitle.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}-${timestamp}`
      : `${prefix}-${timestamp}`;
  }, [type, defaultTitle]);

  /**
   * Helper to convert SVG string to a high-resolution PNG Blob via Canvas
   */
  const renderSvgToPngBlob = useCallback(async (svgString: string, scale = 2): Promise<Blob> => {
    const parser = new DOMParser();
    const svgDoc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = svgDoc.documentElement;

    let width = parseFloat(svgEl.getAttribute('width') || '0');
    let height = parseFloat(svgEl.getAttribute('height') || '0');
    const viewBox = svgEl.getAttribute('viewBox');

    if (viewBox && (!width || !height)) {
      const vb = viewBox.split(/\s+/).map(Number);
      if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
        width = vb[2];
        height = vb[3];
      }
    }

    if (!width || !height) {
      width = containerNode?.clientWidth || 1200;
      height = containerNode?.clientHeight || 800;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize 2D canvas context for image export');
    }

    // Scale drawing context for sharp retina rendering
    ctx.scale(scale, scale);

    // Clean white canvas background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Draw SVG image
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(svgBlob);
    const img = new Image();

    await new Promise<void>((resolve, reject) => {
      img.onload = () => {
        try {
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(blobUrl);
          resolve();
        } catch (e) {
          URL.revokeObjectURL(blobUrl);
          reject(e);
        }
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(blobUrl);
        reject(new Error('Failed to rasterize SVG into Canvas Image: ' + String(e)));
      };
      img.src = blobUrl;
    });

    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to generate PNG blob from canvas'));
      }, 'image/png');
    });
  }, [containerNode]);

  /**
   * Export the active model as SVG
   */
  const exportSVG = useCallback(async (customFilename?: string): Promise<boolean> => {
    if (!modelerRef.current) {
      showNotification({ type: 'error', message: 'Modeler engine is not loaded yet.' });
      return false;
    }

    setIsExporting('svg');
    const filename = customFilename || `${getCleanBaseFilename()}.svg`;

    try {
      if (type === 'bpmn') {
        const modeler = modelerRef.current;
        if (typeof modeler.saveSVG !== 'function') {
          throw new Error('saveSVG is not available on active BPMN modeler instance.');
        }

        const { svg } = await modeler.saveSVG({ format: true });
        if (!svg) throw new Error('Empty SVG generated from BPMN modeler.');

        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        downloadBlob(blob, filename);

        showNotification({
          type: 'success',
          message: `BPMN vector diagram exported as ${filename}`
        });
        return true;
      } else {
        // DMN type
        const activeViewer = modelerRef.current.getActiveViewer
          ? modelerRef.current.getActiveViewer()
          : modelerRef.current;

        if (activeViewer && typeof activeViewer.saveSVG === 'function') {
          // DRD or SVG-supported viewer
          const { svg } = await activeViewer.saveSVG({ format: true });
          if (!svg) throw new Error('Empty SVG generated from DMN DRD viewer.');

          const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
          downloadBlob(blob, filename);

          showNotification({
            type: 'success',
            message: `DMN vector model exported as ${filename}`
          });
          return true;
        } else {
          // Decision Table or Literal Expression (HTML/DOM-based)
          const targetEl = (containerNode?.querySelector('.dmn-decision-table-container') ||
            containerNode?.querySelector('.tjs-table-container') ||
            containerNode?.querySelector('.dmn-literal-expression-container') ||
            containerNode?.querySelector('.dmn-drd-container') ||
            containerNode) as HTMLElement | null;

          if (!targetEl) {
            throw new Error('Could not locate decision table container element for SVG export.');
          }

          const svgDataUrl = await htmlToImage.toSvg(targetEl, {
            backgroundColor: '#ffffff',
            filter: (node: any) => !node?.classList?.contains('djs-overlay-container')
          });

          downloadDataUrl(svgDataUrl, filename);

          showNotification({
            type: 'success',
            message: `DMN decision table exported as SVG (${filename})`
          });
          return true;
        }
      }
    } catch (err: any) {
      console.error('Export SVG failed:', err);
      showNotification({
        type: 'error',
        message: `Failed to export SVG: ${err.message || 'Unknown error'}`
      });
      return false;
    } finally {
      setIsExporting(null);
    }
  }, [modelerRef, containerNode, type, getCleanBaseFilename, showNotification]);

  /**
   * Export the active model as PNG
   */
  const exportPNG = useCallback(async (customFilename?: string, scale = 2): Promise<boolean> => {
    if (!modelerRef.current) {
      showNotification({ type: 'error', message: 'Modeler engine is not loaded yet.' });
      return false;
    }

    setIsExporting('png');
    const filename = customFilename || `${getCleanBaseFilename()}.png`;

    try {
      if (type === 'bpmn') {
        const modeler = modelerRef.current;
        let blob: Blob | null = null;

        // Try direct high-resolution SVG rasterization first
        if (typeof modeler.saveSVG === 'function') {
          try {
            const { svg } = await modeler.saveSVG({ format: true });
            if (svg) {
              blob = await renderSvgToPngBlob(svg, scale);
            }
          } catch (svgErr) {
            console.warn('SVG-to-Canvas rasterization fallback triggered:', svgErr);
          }
        }

        // Resilient fallback via htmlToImage
        if (!blob) {
          const targetEl = (containerNode?.querySelector('.bjs-container') ||
            containerNode) as HTMLElement | null;
          if (!targetEl) throw new Error('Canvas container element not found.');

          blob = await htmlToImage.toBlob(targetEl, {
            backgroundColor: '#ffffff',
            pixelRatio: scale,
            filter: (node: any) => !node?.classList?.contains('djs-overlay-container')
          });
        }

        if (!blob) throw new Error('Could not create PNG image blob.');

        downloadBlob(blob, filename);
        showNotification({
          type: 'success',
          message: `BPMN diagram exported as high-resolution PNG (${filename})`
        });
        return true;
      } else {
        // DMN type
        const activeViewer = modelerRef.current.getActiveViewer
          ? modelerRef.current.getActiveViewer()
          : modelerRef.current;

        let blob: Blob | null = null;

        // If DRD view with saveSVG support
        if (activeViewer && typeof activeViewer.saveSVG === 'function') {
          try {
            const { svg } = await activeViewer.saveSVG({ format: true });
            if (svg) {
              blob = await renderSvgToPngBlob(svg, scale);
            }
          } catch (svgErr) {
            console.warn('DMN DRD SVG-to-Canvas rasterization fallback triggered:', svgErr);
          }
        }

        // Decision table view or fallback
        if (!blob) {
          const targetEl = (containerNode?.querySelector('.dmn-decision-table-container') ||
            containerNode?.querySelector('.tjs-table-container') ||
            containerNode?.querySelector('.dmn-literal-expression-container') ||
            containerNode?.querySelector('.dmn-drd-container') ||
            containerNode) as HTMLElement | null;

          if (!targetEl) {
            throw new Error('Could not locate DMN container element for PNG export.');
          }

          blob = await htmlToImage.toBlob(targetEl, {
            backgroundColor: '#ffffff',
            pixelRatio: scale,
            filter: (node: any) => !node?.classList?.contains('djs-overlay-container')
          });
        }

        if (!blob) throw new Error('Could not create PNG image blob for DMN model.');

        downloadBlob(blob, filename);
        showNotification({
          type: 'success',
          message: `DMN decision model exported as high-resolution PNG (${filename})`
        });
        return true;
      }
    } catch (err: any) {
      console.error('Export PNG failed:', err);
      showNotification({
        type: 'error',
        message: `Failed to export PNG: ${err.message || 'Unknown error'}`
      });
      return false;
    } finally {
      setIsExporting(null);
    }
  }, [modelerRef, containerNode, type, getCleanBaseFilename, renderSvgToPngBlob, showNotification]);

  return {
    exportSVG,
    exportPNG,
    isExporting,
    notification,
    dismissNotification
  };
}
