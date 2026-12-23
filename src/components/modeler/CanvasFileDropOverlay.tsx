import React from 'react';
import { Upload, FileCode, Table, FileJson, Archive } from 'lucide-react';
import { ModelType } from '../../lib/storage';

interface CanvasFileDropOverlayProps {
  type: ModelType;
  isVisible: boolean;
  fileName?: string | null;
}

const MODEL_DROP_META: Record<
  ModelType,
  {
    title: string;
    subtitle: string;
    extensions: string;
    accentBorder: string;
    accentBg: string;
    accentBadge: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  bpmn: {
    title: 'Drop BPMN file or Project Bundle (.zip)',
    subtitle: 'Loads a BPMN diagram directly, or opens a selective preview for .zip project bundles.',
    extensions: '.bpmn / .xml / .zip',
    accentBorder: 'border-blue-500 dark:border-blue-400',
    accentBg: 'bg-blue-50/90 dark:bg-blue-950/85',
    accentBadge: 'bg-blue-600 text-white',
    Icon: FileCode,
  },
  dmn: {
    title: 'Drop DMN file or Project Bundle (.zip)',
    subtitle: 'Imports decision tables & DRDs directly, or opens a selective preview for .zip bundles.',
    extensions: '.dmn / .xml / .zip',
    accentBorder: 'border-emerald-500 dark:border-emerald-400',
    accentBg: 'bg-emerald-50/90 dark:bg-emerald-950/85',
    accentBadge: 'bg-emerald-600 text-white',
    Icon: Table,
  },
  form: {
    title: 'Drop Form JSON or Project Bundle (.zip)',
    subtitle: 'Loads form fields & rules directly, or opens a selective preview for .zip bundles.',
    extensions: '.json / .zip',
    accentBorder: 'border-indigo-500 dark:border-indigo-400',
    accentBg: 'bg-indigo-50/90 dark:bg-indigo-950/85',
    accentBadge: 'bg-indigo-600 text-white',
    Icon: FileJson,
  },
};

export default function CanvasFileDropOverlay({
  type,
  isVisible,
  fileName,
}: CanvasFileDropOverlayProps) {
  if (!isVisible) return null;

  const isZipDrop = Boolean(fileName && fileName.toLowerCase().endsWith('.zip'));
  const meta = MODEL_DROP_META[type];
  const Icon = isZipDrop ? Archive : meta.Icon;

  const borderClass = isZipDrop ? 'border-orange-500 dark:border-orange-400' : meta.accentBorder;
  const bgClass = isZipDrop ? 'bg-orange-50/90 dark:bg-orange-950/85' : meta.accentBg;
  const badgeClass = isZipDrop ? 'bg-orange-600 text-white' : meta.accentBadge;
  const titleText = isZipDrop ? 'Drop Project Bundle (.zip) to preview' : meta.title;
  const subtitleText = isZipDrop
    ? 'Inspect included BPMN, DMN, Form, and Resource layers and choose which ones to restore.'
    : meta.subtitle;

  return (
    <div
      className={`absolute inset-3 z-40 pointer-events-none rounded-xl border-2 border-dashed ${borderClass} ${bgClass} backdrop-blur-sm flex items-center justify-center transition-all duration-150 shadow-lg`}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center text-center max-w-sm px-6 py-6 bg-white/90 dark:bg-gray-900/90 rounded-xl border border-gray-200/80 dark:border-gray-700/80 shadow-md">
        <div className={`w-12 h-12 rounded-xl ${badgeClass} flex items-center justify-center shadow-sm mb-3`}>
          {isZipDrop ? <Archive className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
        </div>
        <div className="flex items-center gap-1.5 text-sm font-bold text-gray-900 dark:text-gray-100">
          <Icon className="w-4 h-4 shrink-0" />
          <span>{titleText}</span>
        </div>
        <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5 leading-relaxed">
          {subtitleText}
        </p>
        <div className="mt-3 flex items-center gap-2 text-[11px] font-mono text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded border border-gray-200 dark:border-gray-700">
          <span>Accepted: {meta.extensions}</span>
          {fileName && (
            <>
              <span className="text-gray-400">|</span>
              <span className="truncate max-w-[160px] font-semibold text-gray-900 dark:text-white">
                {fileName}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
