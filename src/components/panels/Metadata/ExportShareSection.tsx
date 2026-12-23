import React, { useRef, useState } from 'react';
import {
  Share2,
  Download,
  Upload,
  Loader2,
  Image as ImageIcon,
  FileCode,
  Copy,
  Check,
  CheckCircle,
  Archive,
} from 'lucide-react';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { exportVersionBundleZip } from '../../../lib/bulkExport';

interface ExportShareSectionProps {
  activeTab: string;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900';

export default function ExportShareSection({ activeTab }: ExportShareSectionProps) {
  const [exportFormat, setExportFormat] = useState<'svg' | 'png'>('svg');
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [exportedToast, setExportedToast] = useState<string | null>(null);
  const [copiedImage, setCopiedImage] = useState(false);
  const [isExportingBundle, setIsExportingBundle] = useState(false);
  const [bundleExportToast, setBundleExportToast] = useState<string | null>(null);

  const [isZipDragOver, setIsZipDragOver] = useState(false);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const handleExportDiagramImage = (format?: 'svg' | 'png') => {
    const targetFormat = format || exportFormat;
    setIsExportingImage(true);
    window.dispatchEvent(
      new CustomEvent('trigger-export-image', {
        detail: { tab: activeTab, format: targetFormat },
      })
    );
    setTimeout(() => {
      setIsExportingImage(false);
      setExportedToast(`Exported ${targetFormat.toUpperCase()}`);
      setTimeout(() => setExportedToast(null), 3000);
    }, 700);
  };

  const handleCopyDiagramImage = async () => {
    const thumbnailUrl = useWorkspaceStore.getState().thumbnailUrl;
    if (!thumbnailUrl) return;
    try {
      const res = await fetch(thumbnailUrl);
      const blob = await res.blob();
      if (navigator.clipboard && (window as any).ClipboardItem) {
        await navigator.clipboard.write([
          new (window as any).ClipboardItem({ 'image/png': blob }),
        ]);
        setCopiedImage(true);
        setTimeout(() => setCopiedImage(false), 2000);
      }
    } catch (err) {
      console.warn('Could not copy image to clipboard:', err);
    }
  };

  const handleExportBundle = async () => {
    if (isExportingBundle) return;
    setIsExportingBundle(true);
    try {
      const res = await exportVersionBundleZip();
      setBundleExportToast(`Bundled ${res.includedFiles.length} files (${res.versions.bpmn})`);
      setTimeout(() => setBundleExportToast(null), 4000);
    } catch (err) {
      console.error('Bundle export failed:', err);
    } finally {
      setIsExportingBundle(false);
    }
  };

  const openZipPreviewModal = (file: File | undefined | null) => {
    if (!file) return;
    window.dispatchEvent(
      new CustomEvent('open-zip-bundle-preview', { detail: { file } })
    );
  };

  const handleZipInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      openZipPreviewModal(file);
    }
  };

  const handleZipDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsZipDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      openZipPreviewModal(file);
    }
  };

  return (
    <>
      {/* Export Diagram for Sharing (SVG / PNG) */}
      {(activeTab === 'bpmn' || activeTab === 'dmn') && (
        <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
              <Share2 className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
              Export &amp; Share Diagram
            </h3>
            <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded p-0.5 border border-gray-200 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setExportFormat('svg')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${FOCUS_RING} ${
                  exportFormat === 'svg'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                SVG
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('png')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${FOCUS_RING} ${
                  exportFormat === 'png'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                PNG
              </button>
            </div>
          </div>

          <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2.5 leading-relaxed">
            {exportFormat === 'svg'
              ? 'Export lossless vector SVG for architecture docs, embedding, and infinite scaling.'
              : 'Export 2x retina PNG raster image for instant sharing via email, Slack, or slide decks.'}
          </p>

          <div className="space-y-1.5">
            <button
              id="export-diagram-image-button"
              type="button"
              onClick={() => handleExportDiagramImage(exportFormat)}
              disabled={isExportingImage}
              className={`w-full flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 ${FOCUS_RING}`}
            >
              {isExportingImage ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating {exportFormat.toUpperCase()}...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Export as {exportFormat.toUpperCase()} File</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleExportDiagramImage(exportFormat === 'svg' ? 'png' : 'svg')}
                disabled={isExportingImage}
                className={`flex items-center justify-center gap-1 py-1 px-2 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[10px] font-medium text-gray-700 dark:text-gray-300 transition-colors ${FOCUS_RING}`}
              >
                {exportFormat === 'svg' ? (
                  <>
                    <ImageIcon className="w-3 h-3 text-indigo-500" />
                    <span>Export PNG</span>
                  </>
                ) : (
                  <>
                    <FileCode className="w-3 h-3 text-blue-500" />
                    <span>Export SVG</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyDiagramImage}
                className={`flex items-center justify-center gap-1 py-1 px-2 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[10px] font-medium text-gray-700 dark:text-gray-300 transition-colors ${FOCUS_RING}`}
                title="Copy diagram PNG image to clipboard for instant pasting"
              >
                {copiedImage ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-gray-500" />
                    <span>Copy Image</span>
                  </>
                )}
              </button>
            </div>

            {exportedToast && (
              <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 pt-1 animate-in fade-in duration-200">
                <CheckCircle className="w-3 h-3" />
                <span>{exportedToast} successfully downloaded!</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Version Bundle Export & Selective Workspace Restore (ZIP) */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-2.5">
        <div>
          <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-1.5 flex items-center">
            <Archive className="w-3.5 h-3.5 mr-1.5 text-orange-500" />
            Project Bundle (ZIP)
          </h3>
          <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed">
            Package or selectively restore BPMN, DMN, Form schemas, Resource Allocations, and manifest.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportBundle}
          disabled={isExportingBundle}
          className={`w-full flex items-center justify-center gap-1.5 bg-orange-50 dark:bg-orange-900/30 hover:bg-orange-100 dark:hover:bg-orange-900/50 disabled:opacity-60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/50 px-3 py-1.5 rounded text-xs font-medium transition-colors ${FOCUS_RING}`}
        >
          {isExportingBundle ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Archive className="w-3.5 h-3.5" />
          )}
          <span>{isExportingBundle ? 'Building ZIP Bundle...' : 'Export Project Bundle (.zip)'}</span>
        </button>

        {bundleExportToast && (
          <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle className="w-3 h-3" />
            <span>{bundleExportToast}</span>
          </div>
        )}

        {/* Drag-and-Drop or Click ZIP Preview & Selective Restore Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isZipDragOver) setIsZipDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsZipDragOver(false);
          }}
          onDrop={handleZipDrop}
          className={`rounded-lg border border-dashed p-2.5 transition-colors ${
            isZipDragOver
              ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/50'
              : 'border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40'
          }`}
        >
          <input
            ref={zipInputRef}
            id="import-project-bundle-zip-input"
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            onChange={handleZipInputChange}
            className="hidden"
          />
          <button
            type="button"
            id="import-project-bundle-zip-btn"
            onClick={() => zipInputRef.current?.click()}
            className={`w-full flex items-center justify-center gap-1.5 bg-white dark:bg-gray-900 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${FOCUS_RING}`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Preview &amp; Restore Bundle (.zip)</span>
          </button>
          <p className="text-[10px] text-center text-gray-500 dark:text-gray-400 mt-1.5">
            {isZipDragOver ? 'Drop .zip bundle to inspect layers' : 'Drop .zip here or onto any active canvas'}
          </p>
        </div>
      </div>
    </>
  );
}
