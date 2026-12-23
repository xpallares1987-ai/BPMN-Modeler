import { useEffect } from 'react';
import hotkeys from 'hotkeys-js';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { UNBOUND_SHORTCUT } from '../../lib/shortcutConflictUtils';

hotkeys.filter = function(event: any) {
  const target = event.target || event.srcElement;
  if (!target) return true;
  const isEditable = Boolean(target.isContentEditable || target.getAttribute?.('contenteditable') === 'true');
  const tagName = target.tagName;
  return !(isEditable || tagName === 'INPUT' || tagName === 'SELECT' || tagName === 'TEXTAREA');
};

type ShortcutAction = (event: KeyboardEvent, handler: any) => void;

export function useShortcuts(
  keyMap: Record<string, ShortcutAction>, 
  deps: any[] = [], 
  enabled: boolean = true
) {
  const customShortcuts = useWorkspaceStore(state => state.customShortcuts);

  useEffect(() => {
    if (!enabled) return;

    const boundKeys: string[] = [];
    Object.entries(keyMap).forEach(([defaultKeys, action]) => {
      // We use the defaultKeys string as the ID to lookup in customShortcuts
      const customBinding = customShortcuts[defaultKeys];
      if (customBinding === UNBOUND_SHORTCUT) {
        return;
      }
      const keysToBind = customBinding || defaultKeys;
      boundKeys.push(keysToBind);
      hotkeys(keysToBind, {
        keyup: false,
        keydown: true
      }, action);
    });

    return () => {
      boundKeys.forEach(keys => {
        hotkeys.unbind(keys);
      });
    };
  }, [...deps, customShortcuts, enabled]);
}
