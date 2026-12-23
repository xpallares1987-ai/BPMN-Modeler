import React from 'react';
import { AlertTriangle, Save, Trash2, X, Loader2 } from 'lucide-react';
import { ModelType } from '../../lib/storage';
import { PendingGuardAction } from '../../hooks/shared/useUnsavedGuard';

interface UnsavedChangesGuardBannerProps {
  type: ModelType;
  pendingAction: PendingGuardAction | null;
  isProcessing?: boolean;
  onSaveAndProceed: () => void;
  onDiscardAndProceed: () => void;
  onCancel: () => void;
}

const MODEL_LABELS: Record<ModelType, string> = {
  bpmn: 'BPMN diagram',
  dmn: 'DMN decision model',
  form: 'Form schema',
};

export default function UnsavedChangesGuardBanner({
  type,
  pendingAction,
  isProcessing = false,
  onSaveAndProceed,
  onDiscardAndProceed,
  onCancel,
}: UnsavedChangesGuardBannerProps) {
  if (!pendingAction) return null;

  const modelLabel = MODEL_LABELS[type];
  const actionVerb = pendingAction.kind === 'upload' ? 'Loading' : 'Restoring';

  return (
    <div
      role="alert"
      className="absolute top-16 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl bg-amber-50/98 dark:bg-amber-950/95 border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-100 rounded-lg shadow-xl backdrop-blur-md px-4 py-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-2.5 flex-1 min-w-0">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed min-w-0">
            <p className="font-bold text-amber-950 dark:text-amber-50">
              Unsaved edits in your {modelLabel}
            </p>
            <p className="text-amber-800 dark:text-amber-200/90 mt-0.5 truncate sm:whitespace-normal">
              {actionVerb} <span className="font-semibold">{pendingAction.label}</span> will replace unsaved canvas changes since the last snapshot.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onSaveAndProceed}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-amber-950"
          >
            {isProcessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save Snapshot &amp; Proceed</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onDiscardAndProceed}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-amber-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-amber-300 dark:border-amber-700 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-amber-950"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Discard &amp; Proceed</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancel}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-amber-800 dark:text-amber-200 hover:bg-amber-200/60 dark:hover:bg-amber-900/60 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-amber-950"
            aria-label="Cancel and keep editing"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
