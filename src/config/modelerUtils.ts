/**
 * @fileoverview Consolidated Modeler Configurations & Utilities - Atlas-Logistics Platform
 * 
 * Provides unified, shared configuration presets and lifecycle helpers for BPMN, DMN,
 * and Form modeling tabs, mitigating redundant initialization code and reducing bundle overhead:
 * - Centralized user permission defaults
 * - Asynchronous IndexedDB initial data hydration with fallback schemas
 * - Version snapshot payload resolution and restoration formatting
 * - Standardized diagram file export naming conventions and MIME dispatch
 * - Canvas viewport persistence, zoom limits, and grid-snapping options
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import { db } from '../lib/db';
import { downloadFile, ModelType, VersionSnapshot } from '../lib/storage';
import { useWorkspaceStore } from '../store/workspaceStore';
import { safeApplyCanvasViewport, sanitizeViewbox, isCanvasContainerVisible } from '../lib/viewportUtils';
import { ensureDmnDiagramLayout } from '../lib/dmnLayoutRecovery';
import { verifyPayloadIntegrity } from '../lib/snapshotIntegrity';
import { loadLocalModelDraft, saveLocalModelDraft } from '../lib/localDraftStorage';

export { safeApplyCanvasViewport, sanitizeViewbox, isCanvasContainerVisible, ensureDmnDiagramLayout };

/**
 * Standard operator profile for single-user offline-first enterprise modeling.
 */
export const DEFAULT_MODELER_USER = {
  name: 'Admin',
  role: 'Admin',
  canEdit: true
} as const;

/**
 * Common zoom boundary constants for diagram and form canvas viewports.
 */
export const MODELER_ZOOM_CONFIG = {
  MIN_ZOOM: 0.2,
  MAX_ZOOM: 4.0,
  ZOOM_STEP: 0.1,
  DEFAULT_ZOOM: 1.0,
  GRID_SPACING: 10
} as const;

/**
 * Modeler file type metadata mapping for exports and MIME dispatch.
 */
export const MODEL_FILE_METADATA: Record<ModelType, { extension: string; mimeType: string; defaultPrefix: string }> = {
  bpmn: {
    extension: 'bpmn',
    mimeType: 'application/xml',
    defaultPrefix: 'bpmn-process'
  },
  dmn: {
    extension: 'dmn',
    mimeType: 'application/xml',
    defaultPrefix: 'dmn-table'
  },
  form: {
    extension: 'json',
    mimeType: 'application/json',
    defaultPrefix: 'form-schema'
  }
};

/**
 * Asynchronously loads the initial diagram or form payload for a given modeler tab.
 * Prioritizes verified `localStorage` auto-saved drafts whenever they are present and at least
 * as fresh as the newest IndexedDB snapshot, then falls back cleanly to IndexedDB snapshots
 * and finally the embedded default template schema.
 *
 * @param tab - Active modeler domain ('bpmn' | 'dmn' | 'form').
 * @param fallbackSchema - The default schema XML or JSON string.
 * @returns Resolves with the verified initial payload string.
 */
export async function loadInitialModelData(tab: ModelType, fallbackSchema: string): Promise<string> {
  const localDraft = loadLocalModelDraft(tab);

  try {
    const storeState = useWorkspaceStore.getState();
    const versionList = tab === 'bpmn'
      ? storeState.bpmnVersions
      : tab === 'dmn'
        ? storeState.dmnVersions
        : storeState.formVersions;

    if (!Array.isArray(versionList) || versionList.length === 0) {
      return localDraft?.data ?? fallbackSchema;
    }

    for (const snapshot of versionList) {
      if (!snapshot?.id) continue;
      const payloadRecord = await db.payloads.get(snapshot.id);
      if (!payloadRecord || typeof payloadRecord.data !== 'string') {
        console.warn(`[modelerUtils] Skipping missing IndexedDB payload for ${tab} snapshot ${snapshot.id}.`);
        continue;
      }

      const check = verifyPayloadIntegrity(payloadRecord.data, {
        expectedChecksum: snapshot.checksum || payloadRecord.checksum,
        expectedLength: snapshot.payloadLength || payloadRecord.payloadLength,
        expectedType: tab,
      });

      if (check.valid) {
        const snapshotTs = typeof snapshot.timestamp === 'number' ? snapshot.timestamp : 0;
        if (localDraft && localDraft.updatedAt >= snapshotTs) {
          return localDraft.data;
        }
        saveLocalModelDraft(tab, payloadRecord.data, snapshotTs || Date.now());
        return payloadRecord.data;
      }

      console.warn(
        `[modelerUtils] Skipping corrupted/truncated ${tab.toUpperCase()} snapshot ${snapshot.id}: ${check.reason}`
      );
    }
  } catch (err) {
    console.warn(`[modelerUtils] Failed to hydrate initial payload from IndexedDB for ${tab}:`, err);
  }

  return localDraft?.data ?? fallbackSchema;
}

/**
 * Resolves a snapshot's underlying payload data, fetching from IndexedDB (`db.payloads`)
 * if the snapshot only holds a reference ID, and verifying offline integrity checksums.
 *
 * @param version - Version snapshot object or reference.
 * @returns Resolves with the verified payload data string, or undefined if corrupted/unavailable.
 */
export async function resolveVersionPayload(
  version?: {
    data?: string;
    id?: string;
    checksum?: string;
    payloadLength?: number;
    type?: ModelType;
  } | null
): Promise<string | undefined> {
  if (!version) return undefined;

  if (version.data && version.data.trim().length > 0) {
    const check = verifyPayloadIntegrity(version.data, {
      expectedChecksum: version.checksum,
      expectedLength: version.payloadLength,
      expectedType: version.type,
    });
    if (check.valid) {
      return version.data;
    }
    console.warn(`[modelerUtils] Rejected corrupted inline snapshot payload (${version.id || 'unknown'}): ${check.reason}`);
    return undefined;
  }

  if (version.id) {
    try {
      const record = await db.payloads.get(version.id);
      if (!record?.data) return undefined;
      const check = verifyPayloadIntegrity(record.data, {
        expectedChecksum: version.checksum || record.checksum,
        expectedLength: version.payloadLength || record.payloadLength,
        expectedType: version.type,
      });
      if (!check.valid) {
        console.warn(`[modelerUtils] Rejected corrupted IndexedDB snapshot (${version.id}): ${check.reason}`);
        return undefined;
      }
      return record.data;
    } catch (err) {
      console.warn(`[modelerUtils] Failed to resolve payload for snapshot ${version.id}:`, err);
    }
  }
  return undefined;
}

/**
 * Formats a standard audit snapshot label when restoring previous diagram/decision versions.
 *
 * @param timestamp - Epoch millisecond timestamp of the restored version.
 * @returns Standardized audit log description string.
 */
export function formatRestoreSnapshotDescription(timestamp: number): string {
  const formattedDate = new Date(timestamp).toLocaleString();
  return `Restored to version from ${formattedDate}`;
}

/**
 * Dispatches a standard model diagram or schema download to the client browser.
 *
 * @param tab - Target modeler domain type.
 * @param content - Serialized XML or JSON content.
 * @param customPrefix - Optional custom file name prefix.
 */
export function exportModelToFile(tab: ModelType, content: string, customPrefix?: string): void {
  const meta = MODEL_FILE_METADATA[tab];
  const prefix = customPrefix || meta.defaultPrefix;
  const fileName = `${prefix}-${Date.now()}.${meta.extension}`;
  downloadFile(content, fileName, meta.mimeType);
}

/**
 * Synchronizes the canvas viewport zoom and scroll offsets from sessionStorage / workspace store.
 *
 * @param tab - Active tab identifier.
 * @param canvas - Modeler canvas module instance with viewbox/zoom methods.
 * @param containerNode - Optional HTML scroll container for form editor.
 */
export function applyRestoredViewport(
  tab: ModelType,
  canvas?: any,
  containerNode?: HTMLElement | null
): void {
  try {
    const saved = useWorkspaceStore.getState().getTabViewport(tab);
    if (!saved) return;

    if (canvas) {
      safeApplyCanvasViewport(canvas, saved);
    }

    if (containerNode && saved.scroll) {
      if (Number.isFinite(saved.scroll.x)) containerNode.scrollLeft = saved.scroll.x;
      if (Number.isFinite(saved.scroll.y)) containerNode.scrollTop = saved.scroll.y;
    }
  } catch (err) {
    console.warn(`[modelerUtils] Could not restore viewport for tab ${tab}:`, err);
  }
}

/**
 * Ensures BPMN XML includes a `<bpmndi:BPMNDiagram>` layout block before passing it to bpmn-js.
 * If DI coordinates are missing (which causes `Error: no diagram to display`), dynamically runs
 * `bpmn-auto-layout` to synthesize visual diagram shapes and waypoints.
 */
export async function ensureBpmnDiagramLayout(xml: string): Promise<string> {
  if (!xml || typeof xml !== 'string') return xml;
  if (/<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(xml)) {
    return xml;
  }
  try {
    const { layoutProcess } = await import('bpmn-auto-layout');
    const laidOut = await layoutProcess(xml);
    if (laidOut && /<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(laidOut)) {
      return laidOut;
    }
  } catch (err) {
    console.warn('[modelerUtils] Auto-layout fallback for DI-less BPMN failed:', err);
  }
  return xml;
}

