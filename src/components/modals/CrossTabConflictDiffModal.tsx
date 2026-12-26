import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileDown,
  Filter,
  GitMerge,
  Loader2,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CrossTabLayerConflictDiff } from '../../lib/workspaceCrossTabSync';
import type { VersionSnapshot } from '../../lib/storage';
import { requestLiveModelContent } from '../../lib/activeModelResolver';
import { readLatestRemoteLayerSnapshot } from '../../lib/selectiveLayerReload';
import { resolveVersionPayload } from '../../config/modelerUtils';
import { useWorkspaceStore } from '../../store/workspaceStore';
import {
  applyCherryPickedHunks,
  buildLocalDraftExportMeta,
  buildSideBySideDiff,
  extractDiffHunkRowIndices,
  extractDiffHunks,
  filterChangedDiffRows,
  filterMatchedDiffRows,
  findMatchingRowIndices,
  formatLayerPayloadForDiff,
  validateMergedLayerPayload,
  type DiffHunk,
  type DisplayDiffRow,
  type InlineDiffSegment,
} from '../../lib/conflictDiffUtils';

export interface CrossTabConflictDiffModalProps {
  diff: CrossTabLayerConflictDiff | null;
  onClose: () => void;
  onKeepLocal: (diff: CrossTabLayerConflictDiff) => void;
  onOverwriteWithRemote: (diff: CrossTabLayerConflictDiff) => Promise<void>;
  onApplyCherryPick?: (
    diff: CrossTabLayerConflictDiff,
    mergedPayload: string,
    pickedCount: number
  ) => Promise<{ ok: boolean; error?: string }>;
}

const EXPAND_STEP_LINES = 10;

function renderTextWithSearchHighlight(text: string, query: string, keyPrefix: string) {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  if (!lowerText.includes(lowerQuery)) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let partIdx = 0;

  while (cursor < text.length) {
    const matchPos = lowerText.indexOf(lowerQuery, cursor);
    if (matchPos === -1) {
      nodes.push(text.slice(cursor));
      break;
    }
    if (matchPos > cursor) {
      nodes.push(text.slice(cursor, matchPos));
    }
    nodes.push(
      <mark
        key={`${keyPrefix}-q-${partIdx++}`}
        className="bg-amber-300/95 dark:bg-amber-500/80 text-gray-950 rounded-xs px-0.5 font-semibold"
      >
        {text.slice(matchPos, matchPos + trimmed.length)}
      </mark>
    );
    cursor = matchPos + trimmed.length;
  }

  return nodes;
}

function renderHighlightedSegments(
  segments: InlineDiffSegment[] | undefined,
  fallbackText: string,
  side: 'left' | 'right',
  searchQuery = ''
) {
  if (!segments || segments.length === 0) {
    return renderTextWithSearchHighlight(fallbackText, searchQuery, `${side}-plain`);
  }
  const emphasisClass =
    side === 'left'
      ? 'bg-rose-200/90 dark:bg-rose-800/80 text-rose-950 dark:text-white rounded-xs px-0.5 font-semibold'
      : 'bg-emerald-200/90 dark:bg-emerald-800/80 text-emerald-950 dark:text-white rounded-xs px-0.5 font-semibold';

  return segments.map((seg, i) =>
    seg.emphasized ? (
      <mark key={i} className={emphasisClass}>
        {renderTextWithSearchHighlight(seg.text, searchQuery, `${side}-seg-${i}`)}
      </mark>
    ) : (
      <React.Fragment key={i}>
        {renderTextWithSearchHighlight(seg.text, searchQuery, `${side}-txt-${i}`)}
      </React.Fragment>
    )
  );
}

export default function CrossTabConflictDiffModal({
  diff,
  onClose,
  onKeepLocal,
  onOverwriteWithRemote,
  onApplyCherryPick,
}: CrossTabConflictDiffModalProps) {
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode);
  const [isLoading, setIsLoading] = useState(false);
  const [isApplyingOverwrite, setIsApplyingOverwrite] = useState(false);
  const [isApplyingCherryPick, setIsApplyingCherryPick] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cherryPickError, setCherryPickError] = useState<string | null>(null);
  const [localPayload, setLocalPayload] = useState<string>('');
  const [remotePayload, setRemotePayload] = useState<string>('');
  const [remoteSnapshot, setRemoteSnapshot] = useState<VersionSnapshot | null>(null);
  const [viewMode, setViewMode] = useState<'changes' | 'full'>('changes');
  const [expandedRowIndices, setExpandedRowIndices] = useState<Set<number>>(() => new Set());
  const [activeHunkIndex, setActiveHunkIndex] = useState<number>(0);
  const [exportedDraftName, setExportedDraftName] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMatchesOnly, setFilterMatchesOnly] = useState<boolean>(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(0);
  const [selectedHunkIds, setSelectedHunkIds] = useState<Set<number>>(() => new Set());
  const [showMergedPreview, setShowMergedPreview] = useState<boolean>(false);
  const [copiedHunkKey, setCopiedHunkKey] = useState<string | null>(null);

  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!diff) return;

    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setCherryPickError(null);
    setLocalPayload('');
    setRemotePayload('');
    setRemoteSnapshot(diff.snapshot || null);
    setViewMode('changes');
    setExpandedRowIndices(new Set());
    setActiveHunkIndex(0);
    setExportedDraftName(null);
    setSearchQuery('');
    setFilterMatchesOnly(false);
    setActiveMatchIndex(0);
    setSelectedHunkIds(new Set());
    setShowMergedPreview(false);
    setCopiedHunkKey(null);

    const loadPayloads = async () => {
      try {
        const [liveLocal, remoteData] = await Promise.all([
          requestLiveModelContent(diff.layer, 500),
          readLatestRemoteLayerSnapshot(diff.layer, diff.snapshot),
        ]);

        let resolvedLocal = liveLocal;
        if (!resolvedLocal) {
          const state = useWorkspaceStore.getState();
          const versions =
            diff.layer === 'dmn'
              ? state.dmnVersions
              : diff.layer === 'form'
              ? state.formVersions
              : state.bpmnVersions;
          if (versions.length > 0) {
            resolvedLocal = (await resolveVersionPayload(versions[0])) ?? null;
          }
        }

        if (cancelled) return;

        if (!remoteData) {
          setLoadError(
            `Could not locate the latest ${diff.label} snapshot payload from the other tab in IndexedDB.`
          );
          setIsLoading(false);
          return;
        }

        setLocalPayload(formatLayerPayloadForDiff(diff.layer, resolvedLocal || ''));
        setRemotePayload(formatLayerPayloadForDiff(diff.layer, remoteData.payload));
        setRemoteSnapshot(remoteData.snapshot);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load cross-tab conflict diff payloads:', err);
          setLoadError('Failed to load XML/JSON payloads for comparison.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadPayloads();

    return () => {
      cancelled = true;
    };
  }, [diff]);

  const diffResult = useMemo(() => {
    if (!diff || isLoading || loadError) return null;
    return buildSideBySideDiff(localPayload, remotePayload);
  }, [diff, isLoading, loadError, localPayload, remotePayload]);

  const hunks = useMemo<DiffHunk[]>(
    () => (diffResult ? extractDiffHunks(diffResult.rows) : []),
    [diffResult]
  );

  const hunkByStartRowIndex = useMemo(() => {
    const map = new Map<number, DiffHunk>();
    for (const hunk of hunks) {
      map.set(hunk.startRowIndex, hunk);
    }
    return map;
  }, [hunks]);

  const hunkByRowIndex = useMemo(() => {
    const map = new Map<number, DiffHunk>();
    for (const hunk of hunks) {
      for (let r = hunk.startRowIndex; r <= hunk.endRowIndex; r++) {
        map.set(r, hunk);
      }
    }
    return map;
  }, [hunks]);

  const matchedRowIndices = useMemo(
    () => (diffResult ? findMatchingRowIndices(diffResult.rows, searchQuery) : []),
    [diffResult, searchQuery]
  );

  const matchedRowSet = useMemo(() => new Set(matchedRowIndices), [matchedRowIndices]);

  const mergedPreview = useMemo(() => {
    if (!diff || !diffResult || selectedHunkIds.size === 0) return null;
    const text = applyCherryPickedHunks(diffResult.rows, hunks, selectedHunkIds);
    const validation = validateMergedLayerPayload(diff.layer, text);
    return {
      text,
      lines: text.split('\n'),
      validation,
    };
  }, [diff, diffResult, hunks, selectedHunkIds]);

  useEffect(() => {
    if (selectedHunkIds.size === 0 && showMergedPreview) {
      setShowMergedPreview(false);
    }
  }, [selectedHunkIds.size, showMergedPreview]);

  const hasActiveSearch = searchQuery.trim().length > 0;

  const displayRows: DisplayDiffRow[] = useMemo(() => {
    if (!diffResult) return [];
    if (filterMatchesOnly && hasActiveSearch) {
      return filterMatchedDiffRows(diffResult.rows, matchedRowSet, 1, expandedRowIndices);
    }
    if (viewMode === 'full' || diffResult.isIdentical) {
      return diffResult.rows;
    }
    return filterChangedDiffRows(
      diffResult.rows,
      3,
      expandedRowIndices,
      hasActiveSearch ? matchedRowSet : undefined
    );
  }, [diffResult, viewMode, expandedRowIndices, filterMatchesOnly, hasActiveSearch, matchedRowSet]);

  const hunkRowIndices = useMemo(() => extractDiffHunkRowIndices(displayRows), [displayRows]);

  useEffect(() => {
    setActiveHunkIndex((prev) =>
      hunkRowIndices.length === 0 ? 0 : Math.min(prev, hunkRowIndices.length - 1)
    );
  }, [hunkRowIndices.length, viewMode, filterMatchesOnly]);

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery]);

  const expandHiddenRange = useCallback((start: number, end: number) => {
    setExpandedRowIndices((prev) => {
      const next = new Set(prev);
      for (let i = start; i <= end; i++) {
        next.add(i);
      }
      return next;
    });
  }, []);

  const scrollToRowIndex = useCallback(
    (rawRowIndex: number) => {
      const rowEl = rowRefs.current.get(rawRowIndex);
      if (rowEl) {
        rowEl.scrollIntoView({
          behavior: lowPowerMode ? 'auto' : 'smooth',
          block: 'center',
        });
      }
    },
    [lowPowerMode]
  );

  const jumpToHunk = useCallback(
    (targetIndex: number) => {
      if (hunkRowIndices.length === 0) return;
      const wrapped =
        ((targetIndex % hunkRowIndices.length) + hunkRowIndices.length) % hunkRowIndices.length;
      setActiveHunkIndex(wrapped);
      const displayIdx = hunkRowIndices[wrapped];
      const targetRow = displayRows[displayIdx];
      if (targetRow && targetRow.kind === 'line') {
        scrollToRowIndex(targetRow.rowIndex);
      }
    },
    [hunkRowIndices, displayRows, scrollToRowIndex]
  );

  const handleNextHunk = useCallback(() => {
    jumpToHunk(activeHunkIndex + 1);
  }, [activeHunkIndex, jumpToHunk]);

  const handlePrevHunk = useCallback(() => {
    jumpToHunk(activeHunkIndex - 1);
  }, [activeHunkIndex, jumpToHunk]);

  const jumpToMatch = useCallback(
    (targetIndex: number) => {
      if (matchedRowIndices.length === 0) return;
      const wrapped =
        ((targetIndex % matchedRowIndices.length) + matchedRowIndices.length) %
        matchedRowIndices.length;
      setActiveMatchIndex(wrapped);
      const rawRowIndex = matchedRowIndices[wrapped];
      scrollToRowIndex(rawRowIndex);
    },
    [matchedRowIndices, scrollToRowIndex]
  );

  const handleNextMatch = useCallback(() => {
    jumpToMatch(activeMatchIndex + 1);
  }, [activeMatchIndex, jumpToMatch]);

  const handlePrevMatch = useCallback(() => {
    jumpToMatch(activeMatchIndex - 1);
  }, [activeMatchIndex, jumpToMatch]);

  const isBusy = isApplyingOverwrite || isApplyingCherryPick;

  const handleToggleHunkPick = useCallback((hunkId: number) => {
    setCherryPickError(null);
    setSelectedHunkIds((prev) => {
      const next = new Set(prev);
      if (next.has(hunkId)) {
        next.delete(hunkId);
      } else {
        next.add(hunkId);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!diff) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const isTypingInInput =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      if (e.key === 'Escape' && !isBusy) {
        if (isTypingInInput && searchQuery) {
          setSearchQuery('');
          setFilterMatchesOnly(false);
          return;
        }
        onClose();
        return;
      }

      if (hunkRowIndices.length === 0 || showMergedPreview) return;

      const isTogglePickKey =
        !isTypingInInput &&
        !isBusy &&
        Boolean(onApplyCherryPick) &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key.toLowerCase() === 'p' ||
          (e.key === ' ' && !(e.target instanceof HTMLButtonElement)));

      if (isTogglePickKey) {
        const displayIdx = hunkRowIndices[activeHunkIndex] ?? hunkRowIndices[0];
        const targetRow = displayRows[displayIdx];
        if (targetRow && targetRow.kind === 'line') {
          const targetHunk = hunkByRowIndex.get(targetRow.rowIndex);
          if (targetHunk) {
            e.preventDefault();
            handleToggleHunkPick(targetHunk.id);
            return;
          }
        }
      }

      const isNextKey =
        (e.key === 'F7' && !e.shiftKey) ||
        (e.altKey && e.key === 'ArrowDown') ||
        (!isTypingInInput && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'j');
      const isPrevKey =
        (e.key === 'F7' && e.shiftKey) ||
        (e.altKey && e.key === 'ArrowUp') ||
        (!isTypingInInput && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'k');

      if (isNextKey) {
        e.preventDefault();
        handleNextHunk();
      } else if (isPrevKey) {
        e.preventDefault();
        handlePrevHunk();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    diff,
    isBusy,
    onClose,
    searchQuery,
    hunkRowIndices,
    activeHunkIndex,
    displayRows,
    hunkByRowIndex,
    showMergedPreview,
    onApplyCherryPick,
    handleToggleHunkPick,
    handleNextHunk,
    handlePrevHunk,
  ]);

  useEffect(() => {
    if (!exportedDraftName) return;
    const timer = setTimeout(() => setExportedDraftName(null), 4000);
    return () => clearTimeout(timer);
  }, [exportedDraftName]);

  useEffect(() => {
    if (!copiedHunkKey) return;
    const timer = setTimeout(() => setCopiedHunkKey(null), 2000);
    return () => clearTimeout(timer);
  }, [copiedHunkKey]);

  if (!diff) return null;

  const formatLabel = diff.layer === 'form' ? 'JSON Schema' : `${diff.label} XML`;
  const activeHunkDisplayIdx =
    hunkRowIndices.length > 0 ? hunkRowIndices[activeHunkIndex] ?? hunkRowIndices[0] : -1;
  const activeSearchMatchRowIndex =
    matchedRowIndices.length > 0
      ? matchedRowIndices[activeMatchIndex] ?? matchedRowIndices[0]
      : -1;


  const handleSelectAllHunks = () => {
    if (hunks.length === 0) return;
    setCherryPickError(null);
    setSelectedHunkIds(new Set(hunks.map((h) => h.id)));
  };

  const handleInvertHunkPicks = () => {
    if (hunks.length === 0) return;
    setCherryPickError(null);
    setSelectedHunkIds((prev) => {
      const next = new Set<number>();
      for (const h of hunks) {
        if (!prev.has(h.id)) {
          next.add(h.id);
        }
      }
      return next;
    });
  };

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.className = 'sr-only';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedHunkKey(key);
    } catch (err) {
      console.error('Failed to copy text:', err);
    }
  };

  const handleCopyHunk = async (hunkId: number, side: 'local' | 'remote', lines: string[]) => {
    await handleCopyText(`${hunkId}:${side}`, lines.join('\n'));
  };

  const handleExportLocalDraft = () => {
    if (!localPayload) return;
    const { fileName, mimeType } = buildLocalDraftExportMeta(diff.layer, 'local-draft');
    const blob = new Blob([localPayload], { type: mimeType });
    saveAs(blob, fileName);
    setExportedDraftName(fileName);
  };

  const handleDownloadMergedDraft = () => {
    if (!mergedPreview?.text) return;
    const { fileName, mimeType } = buildLocalDraftExportMeta(diff.layer, 'merged-draft');
    const blob = new Blob([mergedPreview.text], { type: mimeType });
    saveAs(blob, fileName);
    setExportedDraftName(fileName);
  };

  const handleConfirmOverwrite = async () => {
    if (isBusy) return;
    setCherryPickError(null);
    setIsApplyingOverwrite(true);
    try {
      await onOverwriteWithRemote(diff);
    } finally {
      setIsApplyingOverwrite(false);
    }
  };

  const handleConfirmCherryPick = async () => {
    if (!diffResult || selectedHunkIds.size === 0 || !onApplyCherryPick || isBusy) return;
    setCherryPickError(null);
    setIsApplyingCherryPick(true);
    try {
      const mergedPayload = applyCherryPickedHunks(diffResult.rows, hunks, selectedHunkIds);
      const result = await onApplyCherryPick(diff, mergedPayload, selectedHunkIds.size);
      if (!result.ok) {
        setCherryPickError(
          result.error ||
            'Could not apply the selected hunks. Include companion structural hunks or copy the hunk manually.'
        );
      }
    } finally {
      setIsApplyingCherryPick(false);
    }
  };

  return (
    <div
      id="cross-tab-conflict-diff-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        id="cross-tab-conflict-diff-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cross-tab-conflict-diff-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xl w-full max-w-6xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 shrink-0">
              <Columns2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="cross-tab-conflict-diff-title"
                  className="text-sm font-bold text-gray-900 dark:text-white"
                >
                  Resolve {diff.label} Cross-Tab Conflict
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-800">
                  {formatLabel}
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
                Compare your local unsaved edits against the newer snapshot saved in another browser tab before deciding.
              </p>
            </div>
          </div>

          <button
            id="cross-tab-conflict-diff-close-btn"
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            aria-label="Close conflict diff modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary, Inline Search, Hunk Navigation & Filter Toolbar */}
        <div className="px-5 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col gap-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {diffResult && (
                <>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                    -{diffResult.removedLines} local
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                    +{diffResult.addedLines} other tab
                  </span>
                  <span className="text-[11px] text-gray-500 dark:text-gray-400">
                    {hunks.length} {hunks.length === 1 ? 'hunk' : 'hunks'} • {diffResult.unchangedLines} unchanged
                  </span>
                  {selectedHunkIds.size > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700">
                      <GitMerge className="w-3 h-3" />
                      <span>
                        {selectedHunkIds.size} of {hunks.length} picked
                      </span>
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Bulk Hunk Selection Controls */}
              {onApplyCherryPick && hunks.length > 0 && diffResult && !diffResult.isIdentical && (
                <div
                  className="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden"
                  aria-label="Bulk hunk selection"
                >
                  <button
                    id="conflict-diff-select-all-hunks-btn"
                    type="button"
                    onClick={handleSelectAllHunks}
                    disabled={isBusy || selectedHunkIds.size === hunks.length}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors disabled:opacity-45 cursor-pointer"
                    title="Select all incoming hunks for cherry-pick merge"
                  >
                    <CheckSquare className="w-3 h-3" />
                    <span>Pick All</span>
                  </button>
                  <button
                    id="conflict-diff-invert-hunks-btn"
                    type="button"
                    onClick={handleInvertHunkPicks}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 border-l border-gray-200 dark:border-gray-700 transition-colors disabled:opacity-45 cursor-pointer"
                    title="Invert selected and unselected hunks"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Invert</span>
                  </button>
                </div>
              )}

              {/* Hunk Jump Controls */}
              {hunkRowIndices.length > 0 && !showMergedPreview && (
                <div
                  className="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden"
                  aria-label="Navigate diff changes"
                >
                  <button
                    id="conflict-diff-prev-change-btn"
                    type="button"
                    onClick={handlePrevHunk}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-200/70 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                    title="Previous Change (Alt+↑, Shift+F7, or K)"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>
                  <span className="px-2 py-1 text-[10px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 border-x border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 tabular-nums select-none">
                    {activeHunkIndex + 1} / {hunkRowIndices.length}
                  </span>
                  <button
                    id="conflict-diff-next-change-btn"
                    type="button"
                    onClick={handleNextHunk}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-200/70 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                    title="Next Change (Alt+↓, F7, or J)"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-gray-50 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowMergedPreview(false);
                    setViewMode('changes');
                    setFilterMatchesOnly(false);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    !showMergedPreview && viewMode === 'changes' && !filterMatchesOnly
                      ? 'bg-indigo-600 text-white'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  Changes Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMergedPreview(false);
                    setViewMode('full');
                    setFilterMatchesOnly(false);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    !showMergedPreview && viewMode === 'full' && !filterMatchesOnly
                      ? 'bg-indigo-600 text-white'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  Full {formatLabel}
                </button>
                {onApplyCherryPick && hunks.length > 0 && (
                  <button
                    id="conflict-diff-merged-preview-toggle-btn"
                    type="button"
                    onClick={() => setShowMergedPreview((prev) => !prev)}
                    disabled={selectedHunkIds.size === 0}
                    title={
                      selectedHunkIds.size > 0
                        ? 'Preview the combined resulting XML/JSON before clicking Apply Selected Hunks'
                        : 'Pick one or more incoming hunks first to preview the combined merged result'
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border-l border-gray-200 dark:border-gray-700 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      showMergedPreview
                        ? 'bg-emerald-600 text-white'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700 dark:hover:text-emerald-300'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Merged Preview</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Inline Search & Filter Row */}
          {diffResult && !diffResult.isIdentical && (
            <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-gray-100 dark:border-gray-800/80">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  id="conflict-diff-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSearchQuery(next);
                    if (!next.trim()) {
                      setFilterMatchesOnly(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && matchedRowIndices.length > 0) {
                      e.preventDefault();
                      if (e.shiftKey) {
                        handlePrevMatch();
                      } else {
                        handleNextMatch();
                      }
                    }
                  }}
                  placeholder={`Search ${formatLabel} by element ID, task name, or JSON key... (Ctrl+F)`}
                  className="w-full pl-8 pr-7 py-1 text-xs rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-gray-900"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilterMatchesOnly(false);
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                    aria-label="Clear diff search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {hasActiveSearch && (
                <>
                  <div className="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden">
                    <button
                      id="conflict-diff-prev-match-btn"
                      type="button"
                      onClick={handlePrevMatch}
                      disabled={matchedRowIndices.length === 0}
                      className="px-1.5 py-1 text-gray-700 dark:text-gray-200 hover:bg-gray-200/70 dark:hover:bg-gray-700 disabled:opacity-40 cursor-pointer"
                      title="Previous search match (Shift+Enter)"
                      aria-label="Previous search match"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2 py-1 text-[10px] font-mono font-semibold border-x border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 tabular-nums select-none text-amber-700 dark:text-amber-300">
                      {matchedRowIndices.length > 0
                        ? `${activeMatchIndex + 1} / ${matchedRowIndices.length} match${
                            matchedRowIndices.length === 1 ? '' : 'es'
                          }`
                        : '0 matches'}
                    </span>
                    <button
                      id="conflict-diff-next-match-btn"
                      type="button"
                      onClick={handleNextMatch}
                      disabled={matchedRowIndices.length === 0}
                      className="px-1.5 py-1 text-gray-700 dark:text-gray-200 hover:bg-gray-200/70 dark:hover:bg-gray-700 disabled:opacity-40 cursor-pointer"
                      title="Next search match (Enter)"
                      aria-label="Next search match"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    id="conflict-diff-filter-matches-btn"
                    type="button"
                    onClick={() => setFilterMatchesOnly((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      filterMatchesOnly
                        ? 'bg-amber-500 text-white border-amber-600'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                    }`}
                    title="Filter table to only show lines matching your search query"
                  >
                    <Filter className="w-3 h-3" />
                    <span>Matches Only</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Column Headers */}
        {showMergedPreview && mergedPreview ? (
          <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-emerald-50/60 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <GitMerge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-semibold text-emerald-900 dark:text-emerald-100">
                Combined {formatLabel} Preview
              </span>
              <span className="text-[10px] text-emerald-800/80 dark:text-emerald-200/80">
                ({selectedHunkIds.size} incoming + {Math.max(0, hunks.length - selectedHunkIds.size)} local hunks • {mergedPreview.lines.length} lines)
              </span>
              {mergedPreview.validation.valid ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border border-emerald-300/80 dark:border-emerald-700">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Valid {formatLabel}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Syntax Check Failed</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                id="conflict-diff-download-merged-btn"
                type="button"
                onClick={handleDownloadMergedDraft}
                disabled={isBusy || !mergedPreview.text}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 text-white text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                title={`Download the selectively merged ${diff.label} ${formatLabel} before applying it to the canvas`}
              >
                <FileDown className="w-3 h-3" />
                <span>Download Merged</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyText('merged-preview', mergedPreview.text)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-emerald-300/80 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold transition-colors cursor-pointer"
              >
                {copiedHunkKey === 'merged-preview' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>Copied Result</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy Result</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowMergedPreview(false)}
                className="px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 text-[10px] font-semibold transition-colors cursor-pointer"
              >
                Back to Side-by-Side
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-850 text-[11px] font-semibold">
            <div className="px-4 py-2 border-r border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2 text-rose-800 dark:text-rose-200 bg-rose-50/50 dark:bg-rose-950/20">
              <span className="flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>Your Local Unsaved Edits (This Tab)</span>
              </span>
              <span className="text-[10px] font-normal text-rose-700/80 dark:text-rose-300/80">
                In-memory canvas
              </span>
            </div>
            <div className="px-4 py-2 flex items-center justify-between gap-2 text-emerald-800 dark:text-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20">
              <span className="flex items-center gap-1.5 truncate">
                <FileCode2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  Newer Snapshot From Other Tab
                  {remoteSnapshot?.version ? ` (${remoteSnapshot.version})` : ''}
                </span>
              </span>
              <span className="text-[10px] font-normal text-emerald-700/80 dark:text-emerald-300/80 shrink-0">
                {new Date(remoteSnapshot?.timestamp || diff.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>
          </div>
        )}

        {/* Side-by-Side Diff Content or Combined Merged Preview */}
        <div className="flex-1 overflow-auto bg-white dark:bg-gray-950 font-mono text-[11px] leading-5">
          {isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-gray-500 dark:text-gray-400 font-sans">
              <Loader2 className={`w-6 h-6 text-indigo-500 ${!lowPowerMode ? 'animate-spin' : ''}`} />
              <span className="text-xs">Loading local canvas and remote snapshot payloads...</span>
            </div>
          ) : loadError ? (
            <div className="p-8 flex flex-col items-center justify-center text-center gap-2 font-sans">
              <AlertTriangle className="w-7 h-7 text-rose-500" />
              <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">{loadError}</p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 max-w-md">
                You can keep your local unsaved edits safely or refresh the workspace if you want to pull the latest state from storage.
              </p>
            </div>
          ) : diffResult?.isIdentical ? (
            <div className="p-8 flex flex-col items-center justify-center text-center gap-2 font-sans">
              <CheckCircle2 className="w-7 h-7 text-emerald-500" />
              <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                Payloads are identical
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 max-w-md">
                Your local {diff.label} model matches the snapshot saved in the other browser tab with no textual differences.
              </p>
            </div>
          ) : showMergedPreview && mergedPreview ? (
            <div id="conflict-diff-merged-preview-pane" className="w-full">
              {!mergedPreview.validation.valid && mergedPreview.validation.error && (
                <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 font-sans text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{mergedPreview.validation.error}</span>
                </div>
              )}
              <table className="w-full border-collapse">
                <colgroup>
                  <col className="w-12" />
                  <col />
                </colgroup>
                <tbody>
                  {mergedPreview.lines.map((line, lineIdx) => (
                    <tr
                      key={`merged-line-${lineIdx}`}
                      className="border-b border-gray-100/70 dark:border-gray-900/80 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20"
                    >
                      <td className="px-2 py-0.5 text-right select-none text-[10px] bg-gray-50 dark:bg-gray-900 text-gray-400 dark:text-gray-600 border-r border-gray-200/70 dark:border-gray-800/70">
                        {lineIdx + 1}
                      </td>
                      <td className="px-3 py-0.5 whitespace-pre-wrap break-all text-gray-800 dark:text-gray-200">
                        {renderTextWithSearchHighlight(line, searchQuery, `merged-${lineIdx}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : filterMatchesOnly && hasActiveSearch && matchedRowIndices.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center text-center gap-2 font-sans">
              <Search className="w-7 h-7 text-gray-400" />
              <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                No lines match &ldquo;{searchQuery.trim()}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterMatchesOnly(false);
                }}
                className="px-3 py-1 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
              >
                Clear Search Filter
              </button>
            </div>
          ) : (
            <table className="w-full border-collapse table-fixed">
              <colgroup>
                <col className="w-11" />
                <col className="w-1/2" />
                <col className="w-11" />
                <col className="w-1/2" />
              </colgroup>
              <tbody>
                {displayRows.map((row, idx) => {
                  if (row.kind === 'separator') {
                    const isLargeGap = row.hiddenCount > EXPAND_STEP_LINES * 2;
                    return (
                      <tr
                        key={`sep-${row.startRowIndex}-${row.endRowIndex}`}
                        className="bg-gray-100/90 dark:bg-gray-900 border-y border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 font-sans text-[10px]"
                      >
                        <td colSpan={4} className="px-4 py-1 text-center">
                          <div className="inline-flex flex-wrap items-center justify-center gap-2">
                            {isLargeGap && (
                              <button
                                type="button"
                                onClick={() =>
                                  expandHiddenRange(
                                    row.startRowIndex,
                                    Math.min(
                                      row.endRowIndex,
                                      row.startRowIndex + EXPAND_STEP_LINES - 1
                                    )
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium transition-colors cursor-pointer"
                                title={`Reveal ${EXPAND_STEP_LINES} lines from top of hidden block`}
                              >
                                <ChevronDown className="w-3 h-3" />
                                <span>+{EXPAND_STEP_LINES} top</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => expandHiddenRange(row.startRowIndex, row.endRowIndex)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-white/80 dark:bg-gray-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-gray-300/90 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium transition-colors cursor-pointer"
                              title={`Expand all ${row.hiddenCount} hidden unchanged line${row.hiddenCount === 1 ? '' : 's'} inline`}
                            >
                              <ChevronsUpDown className="w-3 h-3 text-indigo-500" />
                              <span>
                                Expand {row.hiddenCount} hidden unchanged line
                                {row.hiddenCount === 1 ? '' : 's'}
                              </span>
                            </button>

                            {isLargeGap && (
                              <button
                                type="button"
                                onClick={() =>
                                  expandHiddenRange(
                                    Math.max(
                                      row.startRowIndex,
                                      row.endRowIndex - EXPAND_STEP_LINES + 1
                                    ),
                                    row.endRowIndex
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium transition-colors cursor-pointer"
                                title={`Reveal ${EXPAND_STEP_LINES} lines from bottom of hidden block`}
                              >
                                <ChevronUp className="w-3 h-3" />
                                <span>+{EXPAND_STEP_LINES} bottom</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const startingHunk = hunkByStartRowIndex.get(row.rowIndex);
                  const owningHunk = hunkByRowIndex.get(row.rowIndex);
                  const isHunkPicked = owningHunk ? selectedHunkIds.has(owningHunk.id) : false;
                  const isActiveHunkAnchor = idx === activeHunkDisplayIdx;
                  const isActiveSearchMatch = row.rowIndex === activeSearchMatchRowIndex;

                  const leftBg =
                    row.leftType === 'removed'
                      ? isHunkPicked
                        ? 'bg-rose-50/45 dark:bg-rose-950/25 text-rose-800/60 dark:text-rose-200/50 line-through'
                        : 'bg-rose-50 dark:bg-rose-950/45 text-rose-950 dark:text-rose-100'
                      : row.leftType === 'empty'
                      ? 'bg-gray-50/70 dark:bg-gray-900/50 text-gray-400'
                      : 'text-gray-800 dark:text-gray-300';

                  const rightBg =
                    row.rightType === 'added'
                      ? isHunkPicked
                        ? 'bg-emerald-100/90 dark:bg-emerald-950/75 text-emerald-950 dark:text-emerald-50'
                        : 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-950 dark:text-emerald-100'
                      : row.rightType === 'empty'
                      ? 'bg-gray-50/70 dark:bg-gray-900/50 text-gray-400'
                      : 'text-gray-800 dark:text-gray-300';

                  return (
                    <React.Fragment key={`line-${row.rowIndex}`}>
                      {startingHunk && (
                        <tr
                          className={`border-y font-sans text-[10px] ${
                            selectedHunkIds.has(startingHunk.id)
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/45 border-emerald-200 dark:border-emerald-800/70'
                              : 'bg-slate-50/95 dark:bg-gray-900 border-gray-200/90 dark:border-gray-800'
                          }`}
                        >
                          <td colSpan={4} className="px-3 py-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-gray-700 dark:text-gray-200">
                                  Hunk #{startingHunk.id + 1}
                                </span>
                                <span className="font-mono text-[10px] text-rose-700 dark:text-rose-300">
                                  -{startingHunk.removedCount}
                                </span>
                                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                                  +{startingHunk.addedCount}
                                </span>
                                {selectedHunkIds.has(startingHunk.id) && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-semibold text-[9px] uppercase tracking-wider">
                                    Using Incoming Hunk
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {startingHunk.localLines.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyHunk(
                                        startingHunk.id,
                                        'local',
                                        startingHunk.localLines
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-rose-700 dark:hover:text-rose-300 font-medium transition-colors cursor-pointer"
                                    title="Copy your local lines for this hunk to clipboard"
                                  >
                                    {copiedHunkKey === `${startingHunk.id}:local` ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-600" />
                                        <span>Copied Local</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy Local</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                {startingHunk.remoteLines.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyHunk(
                                        startingHunk.id,
                                        'remote',
                                        startingHunk.remoteLines
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:text-emerald-700 dark:hover:text-emerald-300 font-medium transition-colors cursor-pointer"
                                    title="Copy incoming tab's lines for this hunk to clipboard"
                                  >
                                    {copiedHunkKey === `${startingHunk.id}:remote` ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-600" />
                                        <span>Copied Incoming</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy Incoming</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                {onApplyCherryPick && (
                                  <button
                                    id={`conflict-diff-pick-hunk-${startingHunk.id}-btn`}
                                    type="button"
                                    onClick={() => handleToggleHunkPick(startingHunk.id)}
                                    disabled={isBusy}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                      selectedHunkIds.has(startingHunk.id)
                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
                                        : 'bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700'
                                    }`}
                                    title={
                                      selectedHunkIds.has(startingHunk.id)
                                        ? 'Unselect this incoming hunk and keep your local lines here'
                                        : 'Cherry-pick this incoming hunk into your local layer without overwriting other hunks'
                                    }
                                  >
                                    {selectedHunkIds.has(startingHunk.id) ? (
                                      <>
                                        <Check className="w-3 h-3" />
                                        <span>Picked</span>
                                      </>
                                    ) : (
                                      <>
                                        <GitMerge className="w-3 h-3" />
                                        <span>Pick Incoming</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      <tr
                        ref={(el) => {
                          if (el) {
                            rowRefs.current.set(row.rowIndex, el);
                          } else {
                            rowRefs.current.delete(row.rowIndex);
                          }
                        }}
                        data-active-diff-hunk={isActiveHunkAnchor ? 'true' : undefined}
                        data-active-search-match={isActiveSearchMatch ? 'true' : undefined}
                        className={`border-b border-gray-100/70 dark:border-gray-900/80 ${
                          isActiveSearchMatch
                            ? 'ring-2 ring-inset ring-amber-500/85 dark:ring-amber-400/85'
                            : isActiveHunkAnchor
                            ? 'ring-1 ring-inset ring-indigo-500/70 dark:ring-indigo-400/70'
                            : ''
                        }`}
                      >
                        <td
                          className={`px-2 py-0.5 text-right select-none text-[10px] border-r border-gray-200/70 dark:border-gray-800/70 ${
                            isActiveSearchMatch
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 font-bold'
                              : isActiveHunkAnchor
                              ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-bold'
                              : row.leftType === 'removed'
                              ? 'bg-rose-100/70 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                              : 'bg-gray-50 dark:bg-gray-900 text-gray-400 dark:text-gray-600'
                          }`}
                        >
                          {row.leftLineNo ?? ''}
                        </td>
                        <td
                          className={`px-2.5 py-0.5 whitespace-pre-wrap break-all border-r border-gray-200 dark:border-gray-800 align-top ${leftBg}`}
                        >
                          {row.leftType === 'removed' && (
                            <span className="select-none text-rose-500 mr-1.5 font-bold">-</span>
                          )}
                          {renderHighlightedSegments(
                            row.leftSegments,
                            row.leftText,
                            'left',
                            searchQuery
                          )}
                        </td>
                        <td
                          className={`px-2 py-0.5 text-right select-none text-[10px] border-r border-gray-200/70 dark:border-gray-800/70 ${
                            isActiveSearchMatch
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 font-bold'
                              : isActiveHunkAnchor
                              ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-bold'
                              : row.rightType === 'added'
                              ? 'bg-emerald-100/70 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-gray-50 dark:bg-gray-900 text-gray-400 dark:text-gray-600'
                          }`}
                        >
                          {row.rightLineNo ?? ''}
                        </td>
                        <td
                          className={`px-2.5 py-0.5 whitespace-pre-wrap break-all align-top ${rightBg}`}
                        >
                          {row.rightType === 'added' && (
                            <span className="select-none text-emerald-500 mr-1.5 font-bold">+</span>
                          )}
                          {renderHighlightedSegments(
                            row.rightSegments,
                            row.rightText,
                            'right',
                            searchQuery
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {cherryPickError && (
          <div
            role="alert"
            className="px-5 py-2 bg-rose-50 dark:bg-rose-950/60 border-t border-rose-200 dark:border-rose-800/80 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{cherryPickError}</span>
            </span>
            <button
              type="button"
              onClick={() => setCherryPickError(null)}
              className="p-0.5 rounded hover:bg-rose-200/70 dark:hover:bg-rose-900/60 shrink-0"
              aria-label="Dismiss merge validation error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Action Footer */}
        <div className="px-5 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-2 min-w-0">
            {exportedDraftName ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-medium truncate">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Exported {exportedDraftName}</span>
              </span>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>
                  Use{' '}
                  <kbd className="px-1 py-0.5 bg-gray-200/80 dark:bg-gray-800 rounded text-[10px] font-mono">
                    Ctrl+F
                  </kbd>{' '}
                  to search,{' '}
                  <kbd className="px-1 py-0.5 bg-gray-200/80 dark:bg-gray-800 rounded text-[10px] font-mono">
                    J
                  </kbd>
                  /
                  <kbd className="px-1 py-0.5 bg-gray-200/80 dark:bg-gray-800 rounded text-[10px] font-mono">
                    K
                  </kbd>{' '}
                  to step changes
                  {onApplyCherryPick ? (
                    <>
                      , and{' '}
                      <kbd className="px-1 py-0.5 bg-gray-200/80 dark:bg-gray-800 rounded text-[10px] font-mono">
                        P
                      </kbd>
                      /
                      <kbd className="px-1 py-0.5 bg-gray-200/80 dark:bg-gray-800 rounded text-[10px] font-mono">
                        Space
                      </kbd>{' '}
                      to toggle the focused hunk.
                    </>
                  ) : (
                    '.'
                  )}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              id="conflict-diff-export-local-draft-btn"
              type="button"
              onClick={handleExportLocalDraft}
              disabled={isLoading || !localPayload || isBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-750 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              title={`Download your local unsaved ${diff.label} draft (${formatLabel}) before resolving this conflict`}
            >
              <FileDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Export Local Draft</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-750 text-xs font-medium transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            {onApplyCherryPick && selectedHunkIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHunkIds(new Set());
                    setCherryPickError(null);
                  }}
                  disabled={isBusy}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                >
                  Clear Picks
                </button>
                <button
                  id="conflict-diff-apply-cherry-pick-btn"
                  type="button"
                  onClick={() => void handleConfirmCherryPick()}
                  disabled={isLoading || Boolean(loadError) || isBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  {isApplyingCherryPick ? (
                    <Loader2 className={`w-3.5 h-3.5 ${!lowPowerMode ? 'animate-spin' : ''}`} />
                  ) : (
                    <GitMerge className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isApplyingCherryPick
                      ? 'Applying Merge...'
                      : `Apply ${selectedHunkIds.size} Selected Hunk${selectedHunkIds.size === 1 ? '' : 's'}`}
                  </span>
                </button>
              </>
            )}
            <button
              id="conflict-diff-keep-local-btn"
              type="button"
              onClick={() => onKeepLocal(diff)}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Keep Local Edits</span>
            </button>
            <button
              id="conflict-diff-overwrite-remote-btn"
              type="button"
              onClick={() => void handleConfirmOverwrite()}
              disabled={isLoading || Boolean(loadError) || isBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              {isApplyingOverwrite ? (
                <Loader2 className={`w-3.5 h-3.5 ${!lowPowerMode ? 'animate-spin' : ''}`} />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {isApplyingOverwrite ? 'Overwriting...' : "Overwrite with Other Tab's Snapshot"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
