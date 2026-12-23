import React from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { ModelType } from '../../lib/storage';

interface DiagramLoadingOverlayProps {
  type: ModelType;
  isVisible: boolean;
  message?: string | null;
  subMessage?: string | null;
}

const DEFAULT_LABELS: Record<ModelType, string> = {
  bpmn: 'Loading BPMN diagram...',
  dmn: 'Loading DMN decision model...',
  form: 'Loading Form schema...',
};

export default function DiagramLoadingOverlay({
  type,
  isVisible,
  message,
  subMessage,
}: DiagramLoadingOverlayProps) {
  if (!isVisible) return null;

  const isLayoutSynthesis = Boolean(
    message && /layout|synthesiz|organiz|recover/i.test(message)
  );

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-30 flex items-center justify-center bg-white/75 dark:bg-gray-950/75 backdrop-blur-[2px] transition-opacity duration-150 pointer-events-auto"
    >
      <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-white/95 dark:bg-gray-900/95 border border-gray-200 dark:border-gray-700 shadow-lg max-w-sm">
        <div className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 flex-shrink-0">
          {isLayoutSynthesis ? (
            <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 animate-pulse" />
          ) : (
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate">
            {message || DEFAULT_LABELS[type]}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
            {subMessage ||
              (isLayoutSynthesis
                ? 'Computing visual layout coordinates...'
                : 'Preparing canvas and diagram elements...')}
          </p>
        </div>
      </div>
    </div>
  );
}
