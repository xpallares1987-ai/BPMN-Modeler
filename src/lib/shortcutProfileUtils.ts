/**
 * @fileoverview Export and sanitized JSON import utilities for sharing
 * customized keyboard shortcut profiles across teams.
 */

import { saveAs } from 'file-saver';
import {
  ShortcutDescriptor,
  UNBOUND_SHORTCUT,
  findAllActiveShortcutConflicts,
  normalizeSingleCombo,
} from './shortcutConflictUtils';

export interface ShortcutProfileV1 {
  schemaVersion: 1;
  app: 'atlas-logistics-scm';
  exportedAt: string;
  profileName: string;
  bindings: Record<string, string>;
}

export interface ShortcutProfileImportResult {
  ok: true;
  bindings: Record<string, string>;
  appliedCount: number;
  ignoredCount: number;
  conflictCount: number;
  profileName?: string;
}

export interface ShortcutProfileImportError {
  ok: false;
  error: string;
}

export const MAX_SHORTCUT_PROFILE_BYTES = 64 * 1024; // 64 KB
const SAFE_COMBO_REGEX = /^[a-z0-9+\-,\s[\];'./`\\=]+$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Exports all customized (or explicitly unbound) keyboard shortcuts to a portable JSON file.
 */
export function exportShortcutProfile<T extends ShortcutDescriptor>(
  customShortcuts: Record<string, string>,
  allShortcuts: T[],
  profileName = 'Atlas-Logistics Team Keymap'
): { fileName: string; exportedCount: number } {
  const allowedBindingIds = new Set(
    allShortcuts.map((item) => item.bindingId).filter((id): id is string => Boolean(id))
  );

  const bindings: Record<string, string> = {};
  for (const [bindingId, value] of Object.entries(customShortcuts)) {
    if (!allowedBindingIds.has(bindingId)) continue;
    if (typeof value !== 'string' || !value.trim()) continue;
    if (value !== bindingId) {
      bindings[bindingId] = value;
    }
  }

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');

  const payload: ShortcutProfileV1 = {
    schemaVersion: 1,
    app: 'atlas-logistics-scm',
    exportedAt: now.toISOString(),
    profileName,
    bindings,
  };

  const fileName = `atlas-shortcuts-profile-${stamp}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  saveAs(blob, fileName);

  return { fileName, exportedCount: Object.keys(bindings).length };
}

/**
 * Validates and sanitizes an imported keyboard shortcut profile JSON string.
 * Enforces file size limits, allowlisted binding IDs, safe key syntax, and
 * prototype-pollution guards.
 */
export function parseAndValidateShortcutProfile<T extends ShortcutDescriptor>(
  rawText: string,
  allShortcuts: T[],
  maxBytes = MAX_SHORTCUT_PROFILE_BYTES
): ShortcutProfileImportResult | ShortcutProfileImportError {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'Shortcut profile file is empty.' };
  }

  const byteSize = new Blob([rawText]).size;
  if (byteSize > maxBytes) {
    return {
      ok: false,
      error: `Shortcut profile exceeds the ${Math.round(maxBytes / 1024)} KB size limit.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Please upload a valid shortcut profile.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Shortcut profile must be a JSON object.' };
  }

  const root = parsed as Record<string, unknown>;
  let rawBindings: unknown = root;
  let profileName: string | undefined;

  if ('bindings' in root) {
    if (!root.bindings || typeof root.bindings !== 'object' || Array.isArray(root.bindings)) {
      return { ok: false, error: 'The "bindings" field must be an object mapping shortcuts to keys.' };
    }
    rawBindings = root.bindings;
    if (typeof root.profileName === 'string' && root.profileName.trim()) {
      profileName = root.profileName.trim().slice(0, 80);
    }
  }

  const allowedBindingIds = new Set(
    allShortcuts.map((item) => item.bindingId).filter((id): id is string => Boolean(id))
  );

  const sanitizedBindings: Record<string, string> = {};
  let appliedCount = 0;
  let ignoredCount = 0;

  for (const [bindingId, rawValue] of Object.entries(rawBindings as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(bindingId) || !allowedBindingIds.has(bindingId)) {
      ignoredCount += 1;
      continue;
    }

    if (typeof rawValue !== 'string') {
      ignoredCount += 1;
      continue;
    }

    const trimmed = rawValue.trim();
    if (!trimmed || trimmed.length > 80) {
      ignoredCount += 1;
      continue;
    }

    if (trimmed === UNBOUND_SHORTCUT) {
      sanitizedBindings[bindingId] = UNBOUND_SHORTCUT;
      appliedCount += 1;
      continue;
    }

    if (!SAFE_COMBO_REGEX.test(trimmed)) {
      ignoredCount += 1;
      continue;
    }

    const normalizedParts = trimmed
      .split(',')
      .map((part) => normalizeSingleCombo(part))
      .filter(Boolean);

    if (normalizedParts.length === 0) {
      ignoredCount += 1;
      continue;
    }

    const normalizedValue = normalizedParts.join(', ');
    if (normalizedValue !== bindingId) {
      sanitizedBindings[bindingId] = normalizedValue;
      appliedCount += 1;
    }
  }

  if (appliedCount === 0 && ignoredCount > 0 && !('bindings' in root)) {
    return {
      ok: false,
      error: 'No recognized customizable shortcut bindings were found in this JSON file.',
    };
  }

  const conflictsMap = findAllActiveShortcutConflicts(allShortcuts, sanitizedBindings);
  const conflictCount = Array.from(conflictsMap.keys()).filter((id) => {
    const item = allShortcuts.find((s) => s.id === id);
    return Boolean(item?.bindingId && sanitizedBindings[item.bindingId]);
  }).length;

  return {
    ok: true,
    bindings: sanitizedBindings,
    appliedCount,
    ignoredCount,
    conflictCount,
    profileName,
  };
}
