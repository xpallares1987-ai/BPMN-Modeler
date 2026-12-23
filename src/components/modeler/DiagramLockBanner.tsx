import React from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { ModelType } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';

interface DiagramLockBannerProps {
  layer: ModelType;
}

const LAYER_LABELS: Record<ModelType, string> = {
  bpmn: 'BPMN',
  dmn: 'DMN',
  form: 'Form',
};

function formatLockTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Floating read-only lock banner displayed inside BPMN, DMN, and Form canvases
 * showing lock owner attribution, originating tab identifier, lock timestamp,
 * and a quick unlock control even when only a single browser tab is open.
 */
export default function DiagramLockBanner({ layer }: DiagramLockBannerProps) {
  const isLocked = useWorkspaceStore((state) => Boolean(state.lockedDiagrams?.[layer]));
  const lockMeta = useWorkspaceStore((state) => state.diagramLockMeta?.[layer]);
  const toggleDiagramLock = useWorkspaceStore((state) => state.toggleDiagramLock);

  if (!isLocked) return null;

  const layerLabel = LAYER_LABELS[layer];
  const formattedTime = lockMeta?.lockedAt ? formatLockTimestamp(lockMeta.lockedAt) : null;
  const fullTimestampTitle = lockMeta?.lockedAt
    ? new Date(lockMeta.lockedAt).toLocaleString()
    : undefined;

  return (
    <div
      id={`canvas-lock-banner-${layer}`}
      role="status"
      aria-live="polite"
      className="absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-2rem)] pointer-events-auto"
    >
      <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-amber-50/95 dark:bg-amber-950/90 border border-amber-300/90 dark:border-amber-700/80 shadow-md backdrop-blur-xs text-amber-950 dark:text-amber-100">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold shrink-0">
          <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{layerLabel} Read-Only</span>
        </span>

        <span
          className="text-[11px] text-amber-900/90 dark:text-amber-200/90 truncate"
          title={fullTimestampTitle}
        >
          {lockMeta ? (
            <>
              Locked by <span className="font-semibold">{lockMeta.lockedBy}</span>
              {lockMeta.tabId && !lockMeta.lockedBy.includes(lockMeta.tabId) ? (
                <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                  {' '}
                  (Tab {lockMeta.tabId})
                </span>
              ) : null}
              {formattedTime ? (
                <span className="tabular-nums text-amber-800/90 dark:text-amber-300/90">
                  {' '}
                  · {formattedTime}
                </span>
              ) : null}
            </>
          ) : (
            'Read-only protection enabled'
          )}
        </span>

        <button
          id={`canvas-lock-banner-unlock-${layer}-btn`}
          type="button"
          onClick={() => toggleDiagramLock(layer)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-amber-900/60 hover:bg-amber-100 dark:hover:bg-amber-800/70 border border-amber-300 dark:border-amber-700 text-[11px] font-semibold text-amber-900 dark:text-amber-100 transition-colors cursor-pointer shrink-0"
          title={`Unlock ${layerLabel} layer across open tabs`}
        >
          <Unlock className="w-3 h-3" />
          <span>Unlock</span>
        </button>
      </div>
    </div>
  );
}
