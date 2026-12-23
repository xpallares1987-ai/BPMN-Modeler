import * as Diff from 'diff';
import type { ModelType } from './storage';

export type DiffCellKind = 'unchanged' | 'removed' | 'added' | 'empty';

export interface InlineDiffSegment {
  text: string;
  emphasized: boolean;
}

export interface SideBySideDiffRow {
  kind: 'line';
  rowIndex: number;
  leftLineNo: number | null;
  leftText: string;
  leftType: DiffCellKind;
  leftSegments?: InlineDiffSegment[];
  rightLineNo: number | null;
  rightText: string;
  rightType: DiffCellKind;
  rightSegments?: InlineDiffSegment[];
}

export interface DiffSeparatorRow {
  kind: 'separator';
  startRowIndex: number;
  endRowIndex: number;
  hiddenCount: number;
}

export type DisplayDiffRow = SideBySideDiffRow | DiffSeparatorRow;

export interface SideBySideDiffResult {
  rows: SideBySideDiffRow[];
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
  isIdentical: boolean;
}

const MAX_INLINE_DIFF_LINE_LENGTH = 2000;

/**
 * Formats XML or JSON payloads consistently so side-by-side line comparisons
 * highlight semantic edits instead of formatting whitespace noise.
 */
export function formatLayerPayloadForDiff(layer: ModelType, raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';

  if (layer === 'form') {
    try {
      const parsed = JSON.parse(normalized);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return normalized;
    }
  }

  return normalized;
}

function splitLinesPreservingContent(chunk: string): string[] {
  const lines = chunk.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * Computes word-level inline diff segments between a paired removed (local) line and
 * added (remote) line so single-property XML attribute or JSON value edits stand out.
 */
export function computeInlineWordDiff(
  leftText: string,
  rightText: string
): { leftSegments: InlineDiffSegment[]; rightSegments: InlineDiffSegment[] } | null {
  if (
    !leftText ||
    !rightText ||
    leftText.length > MAX_INLINE_DIFF_LINE_LENGTH ||
    rightText.length > MAX_INLINE_DIFF_LINE_LENGTH
  ) {
    return null;
  }

  const parts = Diff.diffWordsWithSpace(leftText, rightText);
  const leftSegments: InlineDiffSegment[] = [];
  const rightSegments: InlineDiffSegment[] = [];

  for (const part of parts) {
    if (part.removed) {
      leftSegments.push({ text: part.value, emphasized: true });
    } else if (part.added) {
      rightSegments.push({ text: part.value, emphasized: true });
    } else {
      leftSegments.push({ text: part.value, emphasized: false });
      rightSegments.push({ text: part.value, emphasized: false });
    }
  }

  return { leftSegments, rightSegments };
}

/**
 * Computes aligned side-by-side diff rows comparing local unsaved payload (left)
 * against a newer snapshot from another browser tab (right), including inline
 * word-level diff segments for paired modified lines.
 */
export function buildSideBySideDiff(localText: string, remoteText: string): SideBySideDiffResult {
  const changes = Diff.diffLines(localText, remoteText);
  const rows: SideBySideDiffRow[] = [];

  let leftLine = 1;
  let rightLine = 1;
  let addedLines = 0;
  let removedLines = 0;
  let unchangedLines = 0;

  let i = 0;
  while (i < changes.length) {
    const part = changes[i];

    if (part.removed) {
      const removed = splitLinesPreservingContent(part.value);
      const next = changes[i + 1];
      const added = next && next.added ? splitLinesPreservingContent(next.value) : [];
      if (next && next.added) {
        i += 2;
      } else {
        i += 1;
      }

      const maxLen = Math.max(removed.length, added.length);
      for (let j = 0; j < maxLen; j++) {
        const hasLeft = j < removed.length;
        const hasRight = j < added.length;
        if (hasLeft) removedLines += 1;
        if (hasRight) addedLines += 1;

        const leftStr = hasLeft ? removed[j] : '';
        const rightStr = hasRight ? added[j] : '';
        const inlineDiff =
          hasLeft && hasRight ? computeInlineWordDiff(leftStr, rightStr) : null;

        rows.push({
          kind: 'line',
          rowIndex: rows.length,
          leftLineNo: hasLeft ? leftLine++ : null,
          leftText: leftStr,
          leftType: hasLeft ? 'removed' : 'empty',
          leftSegments: inlineDiff?.leftSegments,
          rightLineNo: hasRight ? rightLine++ : null,
          rightText: rightStr,
          rightType: hasRight ? 'added' : 'empty',
          rightSegments: inlineDiff?.rightSegments,
        });
      }
      continue;
    }

    if (part.added) {
      const added = splitLinesPreservingContent(part.value);
      for (const line of added) {
        addedLines += 1;
        rows.push({
          kind: 'line',
          rowIndex: rows.length,
          leftLineNo: null,
          leftText: '',
          leftType: 'empty',
          rightLineNo: rightLine++,
          rightText: line,
          rightType: 'added',
        });
      }
      i += 1;
      continue;
    }

    const unchanged = splitLinesPreservingContent(part.value);
    for (const line of unchanged) {
      unchangedLines += 1;
      rows.push({
        kind: 'line',
        rowIndex: rows.length,
        leftLineNo: leftLine++,
        leftText: line,
        leftType: 'unchanged',
        rightLineNo: rightLine++,
        rightText: line,
        rightType: 'unchanged',
      });
    }
    i += 1;
  }

  return {
    rows,
    addedLines,
    removedLines,
    unchangedLines,
    isIdentical: addedLines === 0 && removedLines === 0,
  };
}

export interface DiffHunk {
  id: number;
  startRowIndex: number;
  endRowIndex: number;
  localLines: string[];
  remoteLines: string[];
  removedCount: number;
  addedCount: number;
}

/**
 * Collapses long stretches of unchanged lines into clickable separator rows while keeping
 * `contextLines` surrounding lines around every changed hunk plus any user-expanded or
 * search-matched rows.
 */
export function filterChangedDiffRows(
  rows: SideBySideDiffRow[],
  contextLines = 3,
  expandedRowIndices?: ReadonlySet<number>,
  forcedVisibleRowIndices?: ReadonlySet<number>
): DisplayDiffRow[] {
  if (rows.length === 0) return [];

  const visibleIndices = new Set<number>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.leftType !== 'unchanged' || row.rightType !== 'unchanged') {
      const start = Math.max(0, i - contextLines);
      const end = Math.min(rows.length - 1, i + contextLines);
      for (let k = start; k <= end; k++) {
        visibleIndices.add(k);
      }
    }
  }

  if (expandedRowIndices) {
    for (const idx of expandedRowIndices) {
      if (idx >= 0 && idx < rows.length) {
        visibleIndices.add(idx);
      }
    }
  }

  if (forcedVisibleRowIndices) {
    for (const idx of forcedVisibleRowIndices) {
      if (idx >= 0 && idx < rows.length) {
        visibleIndices.add(idx);
      }
    }
  }

  if (visibleIndices.size === 0) {
    return [];
  }

  const display: DisplayDiffRow[] = [];
  let hiddenStart: number | null = null;

  for (let i = 0; i < rows.length; i++) {
    if (visibleIndices.has(i)) {
      if (hiddenStart !== null) {
        const endRowIndex = i - 1;
        display.push({
          kind: 'separator',
          startRowIndex: hiddenStart,
          endRowIndex,
          hiddenCount: endRowIndex - hiddenStart + 1,
        });
        hiddenStart = null;
      }
      display.push(rows[i]);
    } else if (hiddenStart === null) {
      hiddenStart = i;
    }
  }

  if (hiddenStart !== null) {
    const endRowIndex = rows.length - 1;
    display.push({
      kind: 'separator',
      startRowIndex: hiddenStart,
      endRowIndex,
      hiddenCount: endRowIndex - hiddenStart + 1,
    });
  }

  return display;
}

/**
 * Filters diff rows to only lines matching a search query plus optional surrounding context
 * and any user-expanded rows.
 */
export function filterMatchedDiffRows(
  rows: SideBySideDiffRow[],
  matchedRowIndices: ReadonlySet<number>,
  contextLines = 1,
  expandedRowIndices?: ReadonlySet<number>
): DisplayDiffRow[] {
  if (rows.length === 0 || matchedRowIndices.size === 0) return [];

  const visibleIndices = new Set<number>();
  for (const idx of matchedRowIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(rows.length - 1, idx + contextLines);
    for (let k = start; k <= end; k++) {
      visibleIndices.add(k);
    }
  }

  if (expandedRowIndices) {
    for (const idx of expandedRowIndices) {
      if (idx >= 0 && idx < rows.length) {
        visibleIndices.add(idx);
      }
    }
  }

  const display: DisplayDiffRow[] = [];
  let hiddenStart: number | null = null;

  for (let i = 0; i < rows.length; i++) {
    if (visibleIndices.has(i)) {
      if (hiddenStart !== null) {
        const endRowIndex = i - 1;
        display.push({
          kind: 'separator',
          startRowIndex: hiddenStart,
          endRowIndex,
          hiddenCount: endRowIndex - hiddenStart + 1,
        });
        hiddenStart = null;
      }
      display.push(rows[i]);
    } else if (hiddenStart === null) {
      hiddenStart = i;
    }
  }

  if (hiddenStart !== null) {
    const endRowIndex = rows.length - 1;
    display.push({
      kind: 'separator',
      startRowIndex: hiddenStart,
      endRowIndex,
      hiddenCount: endRowIndex - hiddenStart + 1,
    });
  }

  return display;
}

/**
 * Finds all row indices in `rows` whose local or incoming text matches `query` (case-insensitive).
 */
export function findMatchingRowIndices(rows: SideBySideDiffRow[], query: string): number[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const matches: number[] = [];
  for (const row of rows) {
    if (
      row.leftText.toLowerCase().includes(needle) ||
      row.rightText.toLowerCase().includes(needle)
    ) {
      matches.push(row.rowIndex);
    }
  }
  return matches;
}

/**
 * Groups contiguous changed rows in `rows` into discrete hunks with extracted local and
 * incoming text blocks for per-hunk copy and selective cherry-picking.
 */
export function extractDiffHunks(rows: SideBySideDiffRow[]): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;

  for (const row of rows) {
    const isChanged = row.leftType !== 'unchanged' || row.rightType !== 'unchanged';
    if (isChanged) {
      if (!current) {
        current = {
          id: hunks.length,
          startRowIndex: row.rowIndex,
          endRowIndex: row.rowIndex,
          localLines: [],
          remoteLines: [],
          removedCount: 0,
          addedCount: 0,
        };
        hunks.push(current);
      } else {
        current.endRowIndex = row.rowIndex;
      }

      if (row.leftType !== 'empty') {
        current.localLines.push(row.leftText);
        if (row.leftType === 'removed') current.removedCount += 1;
      }
      if (row.rightType !== 'empty') {
        current.remoteLines.push(row.rightText);
        if (row.rightType === 'added') current.addedCount += 1;
      }
    } else {
      current = null;
    }
  }

  return hunks;
}

/**
 * Produces a selectively merged payload by keeping local lines everywhere except for hunks
 * whose IDs are in `selectedHunkIds`, where the incoming tab's lines are adopted instead.
 */
export function applyCherryPickedHunks(
  rows: SideBySideDiffRow[],
  hunks: DiffHunk[],
  selectedHunkIds: ReadonlySet<number>
): string {
  const hunkIdByRow = new Map<number, number>();
  for (const hunk of hunks) {
    for (let r = hunk.startRowIndex; r <= hunk.endRowIndex; r++) {
      hunkIdByRow.set(r, hunk.id);
    }
  }

  const outputLines: string[] = [];
  for (const row of rows) {
    const hunkId = hunkIdByRow.get(row.rowIndex);
    const useRemote = hunkId !== undefined && selectedHunkIds.has(hunkId);

    if (useRemote) {
      if (row.rightType !== 'empty') {
        outputLines.push(row.rightText);
      }
    } else if (row.leftType !== 'empty') {
      outputLines.push(row.leftText);
    }
  }

  return outputLines.join('\n');
}

/**
 * Validates that a selectively cherry-picked XML or JSON payload is syntactically well-formed
 * before injecting it into the BPMN, DMN, or Form modeler.
 */
export function validateMergedLayerPayload(
  layer: ModelType,
  payload: string
): { valid: boolean; error?: string } {
  const trimmed = payload.trim();
  if (!trimmed) {
    return { valid: false, error: 'Merged payload is empty and cannot be applied.' };
  }

  if (layer === 'form') {
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        return { valid: false, error: 'Merged Form schema must be a valid JSON object.' };
      }
      return { valid: true };
    } catch {
      return {
        valid: false,
        error:
          'Selected hunks produce invalid JSON syntax (such as a trailing comma or unmatched brace). Include the companion hunk or copy the hunk manually.',
      };
    }
  }

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(trimmed, 'application/xml');
      const parseError = doc.querySelector('parsererror');
      if (parseError) {
        return {
          valid: false,
          error: `Selected hunks produce incomplete ${layer.toUpperCase()} XML syntax. Include any matching opening/closing tag hunks, or copy the hunk text instead.`,
        };
      }
    } catch {
      return {
        valid: false,
        error: `Could not validate merged ${layer.toUpperCase()} XML payload.`,
      };
    }
  }

  return { valid: true };
}

/**
 * Finds the starting row index in `displayRows` for every contiguous changed hunk
 * so Next Change / Previous Change buttons and keyboard shortcuts can jump cleanly.
 */
export function extractDiffHunkRowIndices(displayRows: DisplayDiffRow[]): number[] {
  const hunkStarts: number[] = [];
  let inChangedHunk = false;

  for (let i = 0; i < displayRows.length; i++) {
    const row = displayRows[i];
    const isChangedLine =
      row.kind === 'line' && (row.leftType !== 'unchanged' || row.rightType !== 'unchanged');

    if (isChangedLine) {
      if (!inChangedHunk) {
        hunkStarts.push(i);
        inChangedHunk = true;
      }
    } else {
      inChangedHunk = false;
    }
  }

  return hunkStarts;
}

/**
 * Generates a timestamped filename and MIME type for exporting a local unsaved draft
 * or a selectively merged cherry-picked draft before applying it to the canvas.
 */
export function buildLocalDraftExportMeta(
  layer: ModelType,
  variant: 'local-draft' | 'merged-draft' = 'local-draft'
): {
  fileName: string;
  mimeType: string;
} {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

  if (layer === 'form') {
    return {
      fileName: `seaflow-form-${variant}-${stamp}.json`,
      mimeType: 'application/json;charset=utf-8',
    };
  }
  if (layer === 'dmn') {
    return {
      fileName: `seaflow-dmn-${variant}-${stamp}.dmn`,
      mimeType: 'application/xml;charset=utf-8',
    };
  }
  return {
    fileName: `seaflow-bpmn-${variant}-${stamp}.bpmn`,
    mimeType: 'application/xml;charset=utf-8',
  };
}
