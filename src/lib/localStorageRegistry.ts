/**
 * @fileoverview Centralized registry of all browser localStorage keys used by the workspace.
 * Enables unified inspection, backup export, and safe restore across modules.
 */

export const LOCAL_STORAGE_KEYS = {
  theme: 'theme',
  draftBpmn: 'seaflow-draft-bpmn-v1',
  draftDmn: 'seaflow-draft-dmn-v1',
  draftForm: 'seaflow-draft-form-v1',
  dmnHistory: 'bpmn_dmn_evaluator_history_v1',
  fclActiveSnapshot: 'seaflow-fcl-active-executive-snapshot-v1',
  fclMonteCarloConfig: 'seaflow-fcl-montecarlo-config-v1',
  fclSavedQuotes: 'seaflow-fcl-saved-quotes-v1',
  carrierRateCards: 'seaflow-carrier-rate-cards-v1',
  runnerPresets: 'seaflow-runner-presets-v1',
  fxRates: 'seaflow-fx-rates-v1',
  activeCurrency: 'seaflow-active-currency-v1',
  freightOpsSync: 'seaflow-freight-ops-sync-v1',
  marginApprovalState: 'seaflow-margin-approval-state-v1',
  exceptionsClaims: 'seaflow-exceptions-claims-v1',
  portalApprovals: 'seaflow-portal-approvals-v1',
  localePrefs: 'seaflow-locale-prefs-v1',
  rfqTenders: 'seaflow-rfq-tenders-v1',
  cfsConsolidations: 'seaflow-cfs-consolidations-v1',
  syncClientId: 'atlas-sync-client-id',
  lastSyncAt: 'atlas-last-sync-at',
} as const;

export type LocalStorageKeyName = keyof typeof LOCAL_STORAGE_KEYS;
export type LocalStorageKeyString = (typeof LOCAL_STORAGE_KEYS)[LocalStorageKeyName];

const ALL_REGISTERED_KEYS = Object.values(LOCAL_STORAGE_KEYS) as readonly string[];
const REGISTERED_KEY_SET = new Set<string>(ALL_REGISTERED_KEYS);

export interface LocalStorageBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  entries: Record<string, string>;
}

export interface LocalStorageUsageSummary {
  presentKeys: number;
  totalRegisteredKeys: number;
  totalBytes: number;
}

export function getLocalStorageUsageSummary(): LocalStorageUsageSummary {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { presentKeys: 0, totalRegisteredKeys: ALL_REGISTERED_KEYS.length, totalBytes: 0 };
  }
  let presentKeys = 0;
  let totalBytes = 0;
  for (const key of ALL_REGISTERED_KEYS) {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) {
        presentKeys += 1;
        totalBytes += key.length + val.length;
      }
    } catch (err) {
      console.warn(`[localStorageRegistry] Failed reading key "${key}":`, err);
    }
  }
  return { presentKeys, totalRegisteredKeys: ALL_REGISTERED_KEYS.length, totalBytes };
}

export function exportLocalStorageBackup(): LocalStorageBackupPayload {
  const entries: Record<string, string> = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    for (const key of ALL_REGISTERED_KEYS) {
      try {
        const val = window.localStorage.getItem(key);
        if (val !== null) {
          entries[key] = val;
        }
      } catch (err) {
        console.warn(`[localStorageRegistry] Failed exporting key "${key}":`, err);
      }
    }
  }
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    entries,
  };
}

export function importLocalStorageBackup(payload: unknown): {
  restoredCount: number;
  skippedCount: number;
} {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { restoredCount: 0, skippedCount: 0 };
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid local settings backup file.');
  }
  const obj = payload as Record<string, unknown>;
  const rawEntries = obj.entries;
  if (!rawEntries || typeof rawEntries !== 'object' || Array.isArray(rawEntries)) {
    throw new Error('Backup file is missing an "entries" object.');
  }

  let restoredCount = 0;
  let skippedCount = 0;
  for (const [key, value] of Object.entries(rawEntries as Record<string, unknown>)) {
    if (!REGISTERED_KEY_SET.has(key) || typeof value !== 'string') {
      skippedCount += 1;
      continue;
    }
    try {
      window.localStorage.setItem(key, value);
      restoredCount += 1;
    } catch (err) {
      console.warn(`[localStorageRegistry] Failed restoring key "${key}":`, err);
      skippedCount += 1;
    }
  }
  return { restoredCount, skippedCount };
}
