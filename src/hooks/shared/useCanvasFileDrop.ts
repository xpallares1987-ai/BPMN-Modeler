import React, { useCallback, useRef, useState } from 'react';

interface UseCanvasFileDropOptions {
  enabled: boolean;
  acceptedExtensions: string[];
  acceptZipBundle?: boolean;
  onFileDrop: (file: File) => void;
  onInvalidFile?: (fileName: string) => void;
}

function isFileDragEvent(e: React.DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

/**
 * Reusable drag-and-drop file hook for modeler canvases.
 * Tracks nested dragenter/dragleave depth to avoid flicker, ignores internal
 * palette/element drags, and automatically opens the pre-import ZIP bundle
 * preview modal when a `.zip` project bundle is dropped onto any canvas.
 */
export function useCanvasFileDrop({
  enabled,
  acceptedExtensions,
  acceptZipBundle = true,
  onFileDrop,
  onInvalidFile,
}: UseCanvasFileDropOptions) {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [draggedFileName, setDraggedFileName] = useState<string | null>(null);
  const dragDepthRef = useRef(0);

  const resetDragState = useCallback(() => {
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    setDraggedFileName(null);
  }, []);

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      if (!enabled || !isFileDragEvent(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current += 1;
      setIsDraggingOver(true);

      const firstItem = e.dataTransfer?.items?.[0];
      if (firstItem && firstItem.kind === 'file') {
        const maybeFile = firstItem.getAsFile?.();
        if (maybeFile?.name) {
          setDraggedFileName(maybeFile.name);
        }
      }
    },
    [enabled]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      if (!enabled || !isFileDragEvent(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      if (!isDraggingOver) {
        setIsDraggingOver(true);
      }
    },
    [enabled, isDraggingOver]
  );

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      if (!enabled || !isFileDragEvent(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingOver(false);
        setDraggedFileName(null);
      }
    },
    [enabled]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      if (!enabled || !isFileDragEvent(e)) return;
      e.preventDefault();
      e.stopPropagation();
      resetDragState();

      const file = e.dataTransfer?.files?.[0];
      if (!file) return;

      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (acceptZipBundle && ext === 'zip') {
        window.dispatchEvent(
          new CustomEvent('open-zip-bundle-preview', { detail: { file } })
        );
        return;
      }

      const normalizedAllowed = acceptedExtensions.map((x) => x.replace(/^\./, '').toLowerCase());
      if (!normalizedAllowed.includes(ext)) {
        onInvalidFile?.(file.name);
        return;
      }

      onFileDrop(file);
    },
    [enabled, acceptedExtensions, acceptZipBundle, onFileDrop, onInvalidFile, resetDragState]
  );

  return {
    isDraggingOver,
    draggedFileName,
    dropZoneProps: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  };
}
