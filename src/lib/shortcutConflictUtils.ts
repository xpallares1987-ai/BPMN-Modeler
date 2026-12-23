/**
 * @fileoverview Shortcut normalization and collision detection utilities for
 * warning users when a newly recorded custom shortcut conflicts with any existing
 * modeler or global hotkey.
 */

export const UNBOUND_SHORTCUT = '__unbound__';

export interface ShortcutDescriptor {
  id: string;
  action: string;
  scope: string;
  defaultKeys: string[];
  macKeys?: string[];
  bindingId?: string;
}

export function isShortcutUnbound(
  bindingId: string | undefined,
  customShortcuts: Record<string, string>
): boolean {
  return Boolean(bindingId && customShortcuts[bindingId] === UNBOUND_SHORTCUT);
}

const MODIFIER_ORDER = ['ctrl', 'cmd', 'alt', 'shift'] as const;

const TOKEN_ALIASES: Record<string, string> = {
  control: 'ctrl',
  meta: 'cmd',
  command: 'cmd',
  '⌘': 'cmd',
  option: 'alt',
  '⌥': 'alt',
  '⇧': 'shift',
  del: 'delete',
  esc: 'escape',
  ' ': 'space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};

/**
 * Normalizes a single shortcut combination (e.g. "Shift+Alt+0" or "Ctrl+S") into
 * a canonical modifier-sorted lowercase string (e.g. "alt+shift+0", "ctrl+s").
 */
export function normalizeSingleCombo(combo: string): string {
  const tokens = combo
    .split('+')
    .map((part) => {
      const lowered = part.trim().toLowerCase();
      return TOKEN_ALIASES[lowered] ?? lowered;
    })
    .filter(Boolean);

  const modifiers = new Set<string>();
  const primaryKeys: string[] = [];

  for (const token of tokens) {
    if ((MODIFIER_ORDER as readonly string[]).includes(token)) {
      modifiers.add(token);
    } else {
      primaryKeys.push(token);
    }
  }

  const orderedModifiers = MODIFIER_ORDER.filter((mod) => modifiers.has(mod));
  return [...orderedModifiers, ...primaryKeys].join('+');
}

/**
 * Splits a hotkeys-js comma-separated binding string (e.g. "ctrl+s, cmd+s") into
 * normalized individual combos.
 */
function expandBindingCombos(bindingString: string): string[] {
  return bindingString
    .split(',')
    .map((part) => normalizeSingleCombo(part))
    .filter(Boolean);
}

/**
 * Computes all effective normalized key combinations currently active for a
 * given shortcut item (respecting user overrides and explicitly unbound shortcuts).
 */
export function getActiveNormalizedCombos(
  item: ShortcutDescriptor,
  customShortcuts: Record<string, string>
): string[] {
  if (item.bindingId) {
    const customValue = customShortcuts[item.bindingId];
    if (customValue === UNBOUND_SHORTCUT) {
      return [];
    }
    const bound = customValue || item.bindingId;
    return expandBindingCombos(bound);
  }

  // Non-customizable global/canvas/table shortcut: derive from defaultKeys & macKeys
  const combos = new Set<string>();
  if (item.defaultKeys.length > 0 && !item.defaultKeys.some((k) => k.includes('/'))) {
    combos.add(normalizeSingleCombo(item.defaultKeys.join('+')));
  }
  if (item.macKeys && item.macKeys.length > 0 && !item.macKeys.some((k) => k.includes('/'))) {
    combos.add(normalizeSingleCombo(item.macKeys.join('+')));
  }
  return Array.from(combos);
}

/**
 * Returns the primary active binding string for a customizable shortcut, or null
 * if it is currently unbound. Used when swapping two customizable hotkeys on conflict.
 */
export function getPrimaryActiveBinding(
  bindingId: string,
  customShortcuts: Record<string, string>
): string | null {
  const current = customShortcuts[bindingId];
  if (current === UNBOUND_SHORTCUT) return null;
  const effective = current || bindingId;
  const primary = effective
    .split(',')
    .map((part) => part.trim())
    .find(Boolean);
  return primary ? normalizeSingleCombo(primary) : null;
}

/**
 * Detects all shortcuts (customizable or fixed global/canvas hotkeys) that collide
 * with `recordedCombo`, excluding the shortcut currently being edited.
 */
export function findShortcutConflicts<T extends ShortcutDescriptor>(
  recordedCombo: string,
  editingBindingId: string | null,
  allShortcuts: T[],
  customShortcuts: Record<string, string>
): T[] {
  if (!recordedCombo || !recordedCombo.trim()) return [];
  const normalizedTarget = normalizeSingleCombo(recordedCombo);
  if (!normalizedTarget) return [];

  const conflicts: T[] = [];
  for (const item of allShortcuts) {
    if (editingBindingId && item.bindingId === editingBindingId) {
      continue;
    }
    const activeCombos = getActiveNormalizedCombos(item, customShortcuts);
    if (activeCombos.includes(normalizedTarget)) {
      conflicts.push(item);
    }
  }
  return conflicts;
}

/**
 * Scans all shortcuts to detect any active collisions involving at least one
 * customized user binding. Returns a map of shortcut `id` -> colliding shortcuts.
 */
export function findAllActiveShortcutConflicts<T extends ShortcutDescriptor>(
  allShortcuts: T[],
  customShortcuts: Record<string, string>
): Map<string, T[]> {
  const comboToItems = new Map<string, T[]>();

  for (const item of allShortcuts) {
    const combos = getActiveNormalizedCombos(item, customShortcuts);
    for (const combo of combos) {
      const list = comboToItems.get(combo) || [];
      if (!list.some((existing) => existing.id === item.id)) {
        list.push(item);
      }
      comboToItems.set(combo, list);
    }
  }

  const conflictMap = new Map<string, T[]>();
  for (const items of comboToItems.values()) {
    if (items.length < 2) continue;
    // Flag collisions whenever at least one participating shortcut has been customized
    const involvesCustom = items.some(
      (it) =>
        it.bindingId &&
        customShortcuts[it.bindingId] &&
        customShortcuts[it.bindingId] !== it.bindingId &&
        customShortcuts[it.bindingId] !== UNBOUND_SHORTCUT
    );
    if (!involvesCustom) continue;

    for (const item of items) {
      const others = items.filter((other) => other.id !== item.id);
      const prev = conflictMap.get(item.id) || [];
      for (const other of others) {
        if (!prev.some((p) => p.id === other.id)) {
          prev.push(other);
        }
      }
      conflictMap.set(item.id, prev);
    }
  }

  return conflictMap;
}

/**
 * Converts a live browser KeyboardEvent into a canonical normalized shortcut string
 * matching `normalizeSingleCombo` (e.g., "ctrl+shift+s" or "alt+shift+a").
 * Returns null for modifier-only keydown events.
 */
export function serializeKeyboardEventToCombo(event: KeyboardEvent): string | null {
  const rawKey = event.key;
  if (
    !rawKey ||
    rawKey === 'Control' ||
    rawKey === 'Shift' ||
    rawKey === 'Alt' ||
    rawKey === 'Meta'
  ) {
    return null;
  }

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('ctrl');
  if (event.metaKey) parts.push('cmd');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(rawKey.toLowerCase());

  return normalizeSingleCombo(parts.join('+'));
}

/**
 * Evaluates whether a KeyboardEvent matches the active keybinding for `bindingId`,
 * honoring both user custom overrides and explicit unbinding (`UNBOUND_SHORTCUT`).
 */
export function matchesShortcutBinding(
  event: KeyboardEvent,
  bindingId: string,
  customShortcuts: Record<string, string> | undefined
): boolean {
  const customValue = customShortcuts?.[bindingId];
  if (customValue === UNBOUND_SHORTCUT) {
    return false;
  }

  const pressedCombo = serializeKeyboardEventToCombo(event);
  if (!pressedCombo) return false;

  const effectiveBinding = customValue || bindingId;
  const activeCombos = expandBindingCombos(effectiveBinding);
  return activeCombos.includes(pressedCombo);
}

/**
 * Formats the primary active binding for tooltips (e.g. "Ctrl+Shift+S" or "Alt+Shift+A"),
 * returning null if the shortcut has been explicitly unbound.
 */
export function formatBindingForDisplay(
  bindingId: string,
  customShortcuts: Record<string, string> | undefined
): string | null {
  const primary = getPrimaryActiveBinding(bindingId, customShortcuts || {});
  if (!primary) return null;
  return primary
    .split('+')
    .map((token) => {
      if (token === 'ctrl') return 'Ctrl';
      if (token === 'cmd') return 'Cmd';
      if (token === 'alt') return 'Alt';
      if (token === 'shift') return 'Shift';
      if (token === 'space') return 'Space';
      return token.length === 1 ? token.toUpperCase() : token.charAt(0).toUpperCase() + token.slice(1);
    })
    .join('+');
}

