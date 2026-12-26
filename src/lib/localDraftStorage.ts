/**
 * @fileoverview LocalStorage Draft Persistence for BPMN, DMN, and Form Modules.
 *
 * Provides fast, zero-dependency, synchronous client-side persistence so every edit
 * in BPMN 2.0, DMN 1.3, and Camunda Form tabs is immediately auto-saved to
 * `localStorage` and restored automatically on application initialization.
 */

import type { ModelType } from './storage';
import { verifyPayloadIntegrity } from './snapshotIntegrity';

export const LOCAL_DRAFT_KEYS: Record<ModelType, string> = {
  bpmn: 'seaflow-draft-bpmn-v1',
  dmn: 'seaflow-draft-dmn-v1',
  form: 'seaflow-draft-form-v1',
};

const MAX_LOCAL_DRAFT_CHARS = 1_600_000; // ~1.6 MB cap per module to respect 5 MB localStorage quota

export interface LocalModelDraftRecord {
  version: 1;
  tab: ModelType;
  data: string;
  updatedAt: number;
}

export interface LocalModelDraftMeta {
  tab: ModelType;
  updatedAt: number;
  byteLength: number;
}

function hasBrowserStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

/**
 * Persists the latest BPMN XML, DMN XML, or Form JSON draft directly to `localStorage`.
 * Safely handles quota limits and malformed inputs without throwing.
 */
export function saveLocalModelDraft(
  tab: ModelType,
  data: string,
  updatedAt: number = Date.now()
): boolean {
  if (!hasBrowserStorage() || typeof data !== 'string') return false;
  const trimmed = data.trim();
  if (!trimmed || data.length > MAX_LOCAL_DRAFT_CHARS) {
    return false;
  }

  const integrity = verifyPayloadIntegrity(data, { expectedType: tab });
  if (!integrity.valid) {
    return false;
  }

  const record: LocalModelDraftRecord = {
    version: 1,
    tab,
    data,
    updatedAt,
  };

  try {
    window.localStorage.setItem(LOCAL_DRAFT_KEYS[tab], JSON.stringify(record));
    window.dispatchEvent(
      new CustomEvent('local-model-draft-saved', {
        detail: {
          tab,
          updatedAt,
          byteLength: data.length,
        },
      })
    );
    return true;
  } catch (err) {
    console.warn(`[localDraftStorage] Could not save ${tab} draft to localStorage:`, err);
    return false;
  }
}

/**
 * Loads and integrity-verifies the persisted `localStorage` draft for a modeler tab.
 * Returns `null` if no valid draft exists.
 */
export function loadLocalModelDraft(tab: ModelType): LocalModelDraftRecord | null {
  if (!hasBrowserStorage()) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_DRAFT_KEYS[tab]);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<LocalModelDraftRecord> | null;
    if (!parsed || typeof parsed.data !== 'string' || parsed.data.trim().length === 0) {
      return null;
    }

    const integrity = verifyPayloadIntegrity(parsed.data, { expectedType: tab });
    if (!integrity.valid) {
      console.warn(
        `[localDraftStorage] Discarding corrupted ${tab.toUpperCase()} localStorage draft: ${integrity.reason}`
      );
      window.localStorage.removeItem(LOCAL_DRAFT_KEYS[tab]);
      return null;
    }

    return {
      version: 1,
      tab,
      data: parsed.data,
      updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
    };
  } catch (err) {
    console.warn(`[localDraftStorage] Failed reading ${tab} draft from localStorage:`, err);
    return null;
  }
}

/**
 * Returns lightweight metadata (last saved timestamp and size) for a tab's localStorage draft.
 */
export function getLocalDraftMeta(tab: ModelType): LocalModelDraftMeta | null {
  const draft = loadLocalModelDraft(tab);
  if (!draft) return null;
  return {
    tab,
    updatedAt: draft.updatedAt,
    byteLength: draft.data.length,
  };
}

/**
 * Clears the persisted `localStorage` draft for a specific modeler tab.
 */
export function clearLocalModelDraft(tab: ModelType): void {
  if (!hasBrowserStorage()) return;
  try {
    window.localStorage.removeItem(LOCAL_DRAFT_KEYS[tab]);
  } catch (err) {
    console.warn(`[localDraftStorage] Failed to clear draft for "${tab}":`, err);
  }
}
