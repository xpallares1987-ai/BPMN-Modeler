import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  Keyboard, 
  Search, 
  Save, 
  RotateCcw, 
  Sliders, 
  Compass, 
  Table2, 
  Layers, 
  Sparkles,
  AlertTriangle,
  ArrowLeftRight,
  Unlink,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import {
  UNBOUND_SHORTCUT,
  findAllActiveShortcutConflicts,
  findShortcutConflicts,
  getPrimaryActiveBinding,
  isShortcutUnbound,
} from '../../lib/shortcutConflictUtils';
import {
  exportShortcutProfile,
  parseAndValidateShortcutProfile,
} from '../../lib/shortcutProfileUtils';
import { SAVE_ALL_DIRTY_BINDING_ID } from '../../lib/batchSaveDirtyLayers';

export interface ShortcutsModalProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export type ShortcutCategory = 'all' | 'conflicts' | 'navigation' | 'modeler' | 'execution' | 'table' | 'custom';

export interface ShortcutItem {
  id: string;
  defaultKeys: string[];
  macKeys?: string[];
  action: string;
  description: string;
  category: 'navigation' | 'modeler' | 'execution' | 'table';
  scope: string;
  isCustomizable?: boolean;
  bindingId?: string; // used for customShortcuts map lookup
}

const ALL_SHORTCUTS: ShortcutItem[] = [
  // Global Navigation
  {
    id: 'nav-bpmn',
    defaultKeys: ['Alt', '1'],
    macKeys: ['⌥', '1'],
    action: 'Switch to BPMN Workflows',
    description: 'Activate the BPMN 2.0 process flow diagram modeler',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-dmn',
    defaultKeys: ['Alt', '2'],
    macKeys: ['⌥', '2'],
    action: 'Switch to DMN Decisions',
    description: 'Activate the DMN 1.3 decision table and business logic engine',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-form',
    defaultKeys: ['Alt', '3'],
    macKeys: ['⌥', '3'],
    action: 'Switch to Form Builder',
    description: 'Activate the interactive Form schema designer and inspector',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-properties',
    defaultKeys: ['Alt', 'M'],
    macKeys: ['⌥', 'M'],
    action: 'Toggle Properties Drawer',
    description: 'Slide the metadata, execution history, and properties drawer in or out',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-omnisearch',
    defaultKeys: ['Ctrl', 'K'],
    macKeys: ['⌘', 'K'],
    action: 'Command Palette / OmniSearch',
    description: 'Instant fuzzy search across diagrams, tags, elements, and comments',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-settings',
    defaultKeys: ['Ctrl', ','],
    macKeys: ['⌘', ','],
    action: 'Workspace Settings & Auto-Save',
    description: 'Open workspace configuration, auto-save timers, and engine options',
    category: 'navigation',
    scope: 'Global'
  },
  {
    id: 'nav-help',
    defaultKeys: ['Shift', '?'],
    action: 'Open Keyboard Shortcuts Help',
    description: 'Display this complete hotkey reference guide from anywhere',
    category: 'navigation',
    scope: 'Global'
  },

  // Modeler & Canvas
  {
    id: 'modeler-save',
    bindingId: 'ctrl+s, cmd+s',
    defaultKeys: ['Ctrl', 'S'],
    macKeys: ['⌘', 'S'],
    action: 'Save / Export XML',
    description: 'Commit diagram changes to IndexedDB history ledger',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-save-all-dirty',
    bindingId: SAVE_ALL_DIRTY_BINDING_ID,
    defaultKeys: ['Ctrl', 'Shift', 'S'],
    macKeys: ['⌘', '⇧', 'S'],
    action: 'Save All Dirty Layers',
    description: 'Snapshot every modified BPMN, DMN, and Form layer in one step',
    category: 'modeler',
    scope: 'Global',
    isCustomizable: true
  },
  {
    id: 'modeler-undo',
    bindingId: 'ctrl+z, cmd+z',
    defaultKeys: ['Ctrl', 'Z'],
    macKeys: ['⌘', 'Z'],
    action: 'Undo Last Action',
    description: 'Revert the most recent modeling action in the active canvas',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-redo',
    bindingId: 'ctrl+y, cmd+y, ctrl+shift+z, cmd+shift+z',
    defaultKeys: ['Ctrl', 'Y'],
    macKeys: ['⌘', 'Shift', 'Z'],
    action: 'Redo Action',
    description: 'Reapply the previously undone modeling action',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-delete',
    bindingId: 'delete, backspace',
    defaultKeys: ['Delete'],
    action: 'Delete Selected Element',
    description: 'Remove the currently selected shape, gateway, task, or sequence flow',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-edit',
    bindingId: 'e',
    defaultKeys: ['E'],
    action: 'Direct Edit Label',
    description: 'Activate direct inline text editing on the selected diagram element',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-hand',
    bindingId: 'h',
    defaultKeys: ['H'],
    action: 'Hand Tool (Pan Canvas)',
    description: 'Click and drag to pan smoothly across the canvas viewport',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-lasso',
    bindingId: 'l',
    defaultKeys: ['L'],
    action: 'Lasso Selection Tool',
    description: 'Drag a marquee box to select multiple nodes, connections, or annotations',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-space',
    bindingId: 's',
    defaultKeys: ['S'],
    action: 'Space Tool (Insert/Compress Space)',
    description: 'Dynamically add or remove canvas space between elements',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-connect',
    bindingId: 'c',
    defaultKeys: ['C'],
    action: 'Global Connect Tool',
    description: 'Draw sequence flows or associations between source and target nodes',
    category: 'modeler',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-snap-grid',
    bindingId: 'alt+g, shift+g',
    defaultKeys: ['Alt', 'G'],
    macKeys: ['⌥', 'G'],
    action: 'Toggle Snap-to-Grid',
    description: 'Toggle node and sequence flow alignment against the 10px canvas grid',
    category: 'modeler',
    scope: 'BPMN Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-auto-layout',
    bindingId: 'alt+l',
    defaultKeys: ['Alt', 'L'],
    macKeys: ['⌥', 'L'],
    action: 'Auto-Layout Process Diagram',
    description: 'Instantly organize complex process diagrams with bpmn-js-auto-layout in a single click',
    category: 'modeler',
    scope: 'BPMN Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-export-svg',
    bindingId: 'alt+shift+s',
    defaultKeys: ['Alt', 'Shift', 'S'],
    macKeys: ['⌥', '⇧', 'S'],
    action: 'Export as SVG (Vector Graphic)',
    description: 'Download the current BPMN or DMN model as an SVG vector file',
    category: 'modeler',
    scope: 'BPMN / DMN Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-export-png',
    bindingId: 'alt+shift+p',
    defaultKeys: ['Alt', 'Shift', 'P'],
    macKeys: ['⌥', '⇧', 'P'],
    action: 'Export as PNG (High-Resolution Image)',
    description: 'Download the active model as a 2x retina PNG for documentation and slides',
    category: 'modeler',
    scope: 'BPMN / DMN Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-zoom-in',
    defaultKeys: ['Ctrl', '+'],
    macKeys: ['⌘', '+'],
    action: 'Zoom In Viewport',
    description: 'Magnify the active diagram or form canvas smoothly',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },
  {
    id: 'modeler-zoom-out',
    defaultKeys: ['Ctrl', '-'],
    macKeys: ['⌘', '-'],
    action: 'Zoom Out Viewport',
    description: 'Demagnify the active canvas to view broader workflow topology',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },
  {
    id: 'modeler-zoom-reset',
    defaultKeys: ['Ctrl', '0'],
    macKeys: ['⌘', '0'],
    action: 'Reset Zoom (Fit to Viewport)',
    description: 'Fit the entire process diagram or form schema to the screen',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },
  {
    id: 'modeler-reset-viewport',
    bindingId: 'alt+shift+0',
    defaultKeys: ['Alt', 'Shift', '0'],
    macKeys: ['⌥', '⇧', '0'],
    action: 'Reset Viewport & Recenter',
    description: 'Clear saved session viewport coordinates and recenter the active diagram or form',
    category: 'modeler',
    scope: 'Universal Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'modeler-pan-alt-arrows',
    defaultKeys: ['Alt', '↑ / ↓ / ← / →'],
    macKeys: ['⌥', '↑ / ↓ / ← / →'],
    action: 'Pan Canvas (Always Active)',
    description: 'Pan the BPMN, DMN, or Form canvas with arrow keys without nudging selected elements',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },
  {
    id: 'modeler-pan-arrows',
    defaultKeys: ['↑ / ↓ / ← / →'],
    action: 'Pan Canvas (When Unselected)',
    description: 'Pan the canvas directly with arrow keys when no element or input field is active',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },
  {
    id: 'modeler-zoom-selection',
    defaultKeys: ['Shift', '1'],
    macKeys: ['⇧', '1'],
    action: 'Zoom to Current Selection',
    description: 'Instantly pan and frame the camera around selected tasks or form fields',
    category: 'modeler',
    scope: 'Universal Modeler Canvas'
  },

  // SCM Execution & Enterprise Decisions
  {
    id: 'exec-evaluator',
    bindingId: 'alt+e',
    defaultKeys: ['Alt', 'E'],
    macKeys: ['⌥', 'E'],
    action: 'DMN Decision Test Bench',
    description: 'Toggle the live DMN decision evaluator and rule test bench',
    category: 'execution',
    scope: 'DMN Modeler',
    isCustomizable: true
  },
  {
    id: 'exec-annotations',
    bindingId: 'shift+a, alt+a',
    defaultKeys: ['Shift', 'A'],
    macKeys: ['⇧', 'A'],
    action: 'Toggle Text Annotations',
    description: 'Show or hide diagram text annotations and documentation notes',
    category: 'execution',
    scope: 'Modeler Canvas',
    isCustomizable: true
  },
  {
    id: 'exec-quick-new',
    defaultKeys: ['Alt', 'N'],
    macKeys: ['⌥', 'N'],
    action: 'Quick Create / New Job',
    description: 'Shortcut for rapid creation in enterprise SCM workflows',
    category: 'execution',
    scope: 'Global'
  },
  {
    id: 'exec-quick-save',
    defaultKeys: ['Alt', 'S'],
    macKeys: ['⌥', 'S'],
    action: 'Validate & Engine Check',
    description: 'Trigger fast offline schema verification and engine deployment check',
    category: 'execution',
    scope: 'Global'
  },

  // DMN Spreadsheet & Decision Table Navigation
  {
    id: 'table-arrows',
    defaultKeys: ['↑', '↓', '←', '→'],
    action: 'Navigate Between Cells',
    description: 'Spreadsheet-like directional cursor movement across inputs and outputs',
    category: 'table',
    scope: 'DMN Table'
  },
  {
    id: 'table-enter',
    defaultKeys: ['Enter'],
    action: 'Edit Cell / Commit & Advance',
    description: 'Enter text edit mode, or commit change and move to the row below',
    category: 'table',
    scope: 'DMN Table'
  },
  {
    id: 'table-tab',
    defaultKeys: ['Tab'],
    action: 'Next Column / Auto-Add Rule',
    description: 'Jump to next cell; appends a new rule row automatically when on last cell',
    category: 'table',
    scope: 'DMN Table'
  },
  {
    id: 'table-shift-tab',
    defaultKeys: ['Shift', 'Tab'],
    macKeys: ['⇧', 'Tab'],
    action: 'Previous Column',
    description: 'Move focus backward to the previous input/output column cell',
    category: 'table',
    scope: 'DMN Table'
  },
  {
    id: 'table-escape',
    defaultKeys: ['Escape'],
    action: 'Exit Cell Editing',
    description: 'Cancel current cell text edit and return to cell navigation mode',
    category: 'table',
    scope: 'DMN Table'
  }
];

const CATEGORIES: { id: ShortcutCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'all', label: 'All Shortcuts', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'navigation', label: 'Navigation', icon: <Compass className="w-3.5 h-3.5" /> },
  { id: 'modeler', label: 'Canvas & Modeler', icon: <Sliders className="w-3.5 h-3.5" /> },
  { id: 'execution', label: 'SCM & Decisions', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'table', label: 'Decision Table', icon: <Table2 className="w-3.5 h-3.5" /> },
  { id: 'custom', label: 'Customizable', icon: <Keyboard className="w-3.5 h-3.5" /> },
];

export default function ShortcutsModal({ isOpen: propIsOpen, onClose: propOnClose }: ShortcutsModalProps) {
  const storeIsOpen = useWorkspaceStore(state => state.isShortcutsOpen);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const customShortcuts = useWorkspaceStore(state => state.customShortcuts);
  const updateShortcut = useWorkspaceStore(state => state.updateShortcut);
  const setCustomShortcuts = useWorkspaceStore(state => state.setCustomShortcuts);

  const isModalOpen = propIsOpen !== undefined ? propIsOpen : storeIsOpen;

  const [activeCategory, setActiveCategory] = useState<ShortcutCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingBindingId, setEditingBindingId] = useState<string | null>(null);
  const [tempKey, setTempKey] = useState<string>('');
  const [profileNotice, setProfileNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const modalContentRef = useRef<HTMLDivElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  const isMac = useMemo(() => {
    return typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  }, []);

  const handleClose = () => {
    if (propOnClose) {
      propOnClose();
    }
    setIsShortcutsOpen(false);
    setEditingBindingId(null);
    setTempKey('');
  };

  // Keyboard listener for Escape & outside events
  useEffect(() => {
    if (!isModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingBindingId) {
          setEditingBindingId(null);
          setTempKey('');
        } else {
          handleClose();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, editingBindingId]);

  // Focus search input when modal opens
  useEffect(() => {
    if (isModalOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearchQuery('');
      setEditingBindingId(null);
      setProfileNotice(null);
    }
  }, [isModalOpen]);

  useEffect(() => {
    if (!profileNotice) return;
    const timer = setTimeout(() => setProfileNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [profileNotice]);

  const handleRecordKeyDown = (e: React.KeyboardEvent) => {
    if (!editingBindingId) return;
    e.preventDefault();
    e.stopPropagation();

    const keys: string[] = [];
    if (e.ctrlKey) keys.push('ctrl');
    if (e.shiftKey) keys.push('shift');
    if (e.altKey) keys.push('alt');
    if (e.metaKey) keys.push('cmd');
    
    if (e.key !== 'Control' && e.key !== 'Shift' && e.key !== 'Alt' && e.key !== 'Meta') {
      keys.push(e.key.toLowerCase());
      setTempKey(keys.join('+'));
    }
  };

  const recordedConflicts = useMemo(() => {
    if (!editingBindingId || !tempKey) return [];
    return findShortcutConflicts(tempKey, editingBindingId, ALL_SHORTCUTS, customShortcuts);
  }, [editingBindingId, tempKey, customShortcuts]);

  const activeConflictsMap = useMemo(() => {
    return findAllActiveShortcutConflicts(ALL_SHORTCUTS, customShortcuts);
  }, [customShortcuts]);

  const conflictingRowCount = activeConflictsMap.size;

  // Automatically leave the Conflicts filter tab once all collisions are resolved
  useEffect(() => {
    if (activeCategory === 'conflicts' && conflictingRowCount === 0) {
      setActiveCategory('all');
    }
  }, [activeCategory, conflictingRowCount]);

  const conflictingCustomizedBindingIds = useMemo(() => {
    const ids: string[] = [];
    for (const item of ALL_SHORTCUTS) {
      if (
        item.bindingId &&
        customShortcuts[item.bindingId] &&
        customShortcuts[item.bindingId] !== item.bindingId &&
        activeConflictsMap.has(item.id)
      ) {
        ids.push(item.bindingId);
      }
    }
    return ids;
  }, [activeConflictsMap, customShortcuts]);

  const canSwapRecordedConflict = useMemo(() => {
    if (!editingBindingId || !tempKey || recordedConflicts.length !== 1) return false;
    const conflictTarget = recordedConflicts[0];
    if (!conflictTarget.bindingId) return false;
    return Boolean(getPrimaryActiveBinding(editingBindingId, customShortcuts));
  }, [editingBindingId, tempKey, recordedConflicts, customShortcuts]);

  const saveCustomKey = () => {
    if (editingBindingId && tempKey) {
      updateShortcut(editingBindingId, tempKey);
      setEditingBindingId(null);
      setTempKey('');
    }
  };

  const swapWithConflictingShortcut = () => {
    if (!editingBindingId || !tempKey || recordedConflicts.length !== 1) return;
    const conflictItem = recordedConflicts[0];
    if (!conflictItem.bindingId) return;
    const previousEditingCombo = getPrimaryActiveBinding(editingBindingId, customShortcuts);
    if (!previousEditingCombo) return;

    setCustomShortcuts({
      ...customShortcuts,
      [editingBindingId]: tempKey,
      [conflictItem.bindingId]: previousEditingCombo,
    });
    setProfileNotice({
      type: 'success',
      message: `Swapped shortcut with "${conflictItem.action}" (${previousEditingCombo.toUpperCase()}).`,
    });
    setEditingBindingId(null);
    setTempKey('');
  };

  const clearConflictingAndAssign = () => {
    if (!editingBindingId || !tempKey) return;
    const nextBindings = { ...customShortcuts, [editingBindingId]: tempKey };
    let clearedCount = 0;
    recordedConflicts.forEach((conflictItem) => {
      if (conflictItem.bindingId) {
        nextBindings[conflictItem.bindingId] = UNBOUND_SHORTCUT;
        clearedCount += 1;
      }
    });
    setCustomShortcuts(nextBindings);
    setProfileNotice({
      type: 'success',
      message: `Assigned ${tempKey.toUpperCase()} and cleared ${clearedCount} conflicting shortcut${clearedCount === 1 ? '' : 's'}.`,
    });
    setEditingBindingId(null);
    setTempKey('');
  };

  const resetConflictingKeys = () => {
    const nextBindings = { ...customShortcuts };
    conflictingCustomizedBindingIds.forEach((bindingId) => {
      delete nextBindings[bindingId];
    });
    setCustomShortcuts(nextBindings);
  };

  const resetSingleKey = (bindingId: string) => {
    const nextBindings = { ...customShortcuts };
    delete nextBindings[bindingId];
    setCustomShortcuts(nextBindings);
  };

  const resetAllCustomKeys = () => {
    setCustomShortcuts({});
    setProfileNotice({
      type: 'success',
      message: 'All keyboard shortcuts restored to defaults.',
    });
  };

  const handleExportProfile = () => {
    const { fileName, exportedCount } = exportShortcutProfile(customShortcuts, ALL_SHORTCUTS);
    setProfileNotice({
      type: 'success',
      message:
        exportedCount > 0
          ? `Exported ${fileName} with ${exportedCount} custom binding${exportedCount === 1 ? '' : 's'}.`
          : `Exported ${fileName} (default keymap profile).`,
    });
  };

  const handleImportProfileFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateShortcutProfile(text, ALL_SHORTCUTS);
      if ('error' in result) {
        setProfileNotice({ type: 'error', message: result.error });
        return;
      }

      setCustomShortcuts(result.bindings);
      if (result.conflictCount > 0) {
        setActiveCategory('conflicts');
      }
      const ignoredSuffix =
        result.ignoredCount > 0 ? `, skipped ${result.ignoredCount} unrecognized` : '';
      const conflictSuffix =
        result.conflictCount > 0
          ? ` — ${result.conflictCount} conflict${result.conflictCount === 1 ? '' : 's'} detected`
          : '';
      setProfileNotice({
        type: 'success',
        message: `Imported ${result.appliedCount} custom binding${result.appliedCount === 1 ? '' : 's'}${ignoredSuffix}${conflictSuffix}.`,
      });
    } catch {
      setProfileNotice({
        type: 'error',
        message: 'Could not read the selected shortcut profile file.',
      });
    }
  };

  const hasAnyCustomizations = useMemo(() => {
    return Object.keys(customShortcuts).some(key => customShortcuts[key] && customShortcuts[key] !== key);
  }, [customShortcuts]);

  // Filter shortcuts based on category and search query
  const filteredShortcuts = useMemo(() => {
    return ALL_SHORTCUTS.filter(item => {
      // Category filter
      if (activeCategory === 'conflicts' && !activeConflictsMap.has(item.id)) {
        return false;
      }
      if (activeCategory === 'custom' && !item.isCustomizable) {
        return false;
      }
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'custom' &&
        activeCategory !== 'conflicts' &&
        item.category !== activeCategory
      ) {
        return false;
      }

      // Search filter
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase().trim();
      const actionMatch = item.action.toLowerCase().includes(q);
      const descMatch = item.description.toLowerCase().includes(q);
      const scopeMatch = item.scope.toLowerCase().includes(q);
      const keysMatch = item.defaultKeys.some(k => k.toLowerCase().includes(q)) || 
        (item.macKeys && item.macKeys.some(k => k.toLowerCase().includes(q))) ||
        (item.bindingId && item.bindingId.toLowerCase().includes(q));

      return actionMatch || descMatch || scopeMatch || keysMatch;
    });
  }, [activeCategory, searchQuery, activeConflictsMap]);

  if (!isModalOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[70] flex items-center justify-center bg-gray-950/60 backdrop-blur-xs p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
    >
      <div 
        ref={modalContentRef}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden text-gray-900 dark:text-gray-100 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/70 dark:bg-gray-900/80">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="shortcuts-modal-title" className="text-base font-semibold text-gray-900 dark:text-gray-100 tracking-tight">
                  Keyboard Shortcuts
                </h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">·</span>
                <span className="text-xs text-gray-500 dark:text-gray-400 font-normal">
                  Atlas-Logistics SCM
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Quick reference for global navigation, modeler tools, and decision tables
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <kbd className="hidden sm:inline-block px-2 py-0.5 text-[11px] font-mono font-medium text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded shadow-2xs">
              ESC
            </kbd>
            <button
              onClick={handleClose}
              className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search, Profile Import/Export & Category Filter */}
        <div className="px-6 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shortcuts by action, key (e.g., Alt, Ctrl, K), or scope..."
                className="w-full text-sm pl-9 pr-9 py-2 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-gray-900 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={importFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportProfileFile}
                className="hidden"
                aria-label="Import shortcut profile JSON file"
              />
              <button
                type="button"
                id="shortcuts-import-profile-btn"
                onClick={() => importFileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                title="Import team keyboard shortcut profile (.json)"
              >
                <Upload className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
                <span>Import JSON</span>
              </button>
              <button
                type="button"
                id="shortcuts-export-profile-btn"
                onClick={handleExportProfile}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                title="Export customized keyboard shortcut profile (.json)"
              >
                <Download className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          {profileNotice && (
            <div
              role={profileNotice.type === 'error' ? 'alert' : 'status'}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                profileNotice.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {profileNotice.type === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{profileNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setProfileNotice(null)}
                className="p-0.5 opacity-70 hover:opacity-100"
                aria-label="Dismiss message"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Category Tabs (Segmented Button Group - Anti-Slop Compliant) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {conflictingRowCount > 0 && (
              <button
                id="shortcuts-filter-conflicts-btn"
                type="button"
                onClick={() => setActiveCategory('conflicts')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                  activeCategory === 'conflicts'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Conflicts</span>
                <span
                  className={`text-[10px] ${
                    activeCategory === 'conflicts'
                      ? 'text-amber-100'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  ({conflictingRowCount})
                </span>
              </button>
            )}
            {CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat.id;
              const count = cat.id === 'all' 
                ? ALL_SHORTCUTS.length 
                : cat.id === 'custom'
                ? ALL_SHORTCUTS.filter(s => s.isCustomizable).length
                : ALL_SHORTCUTS.filter(s => s.category === cat.id).length;

              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                >
                  {cat.icon}
                  <span>{cat.label}</span>
                  <span className={`text-[10px] ${isActive ? 'text-blue-100' : 'text-gray-400 dark:text-gray-500'}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
          {/* Active Saved Conflicts Alert Banner */}
          {conflictingCustomizedBindingIds.length > 0 && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>
                    {conflictingCustomizedBindingIds.length} custom shortcut{' '}
                    {conflictingCustomizedBindingIds.length === 1 ? 'conflict' : 'conflicts'}
                  </strong>{' '}
                  detected with existing modeler or global bindings.
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeCategory !== 'conflicts' && (
                  <button
                    type="button"
                    onClick={() => setActiveCategory('conflicts')}
                    className="px-2.5 py-1 rounded-md bg-white dark:bg-amber-950/80 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold text-[11px] transition-colors"
                  >
                    View Conflicts ({conflictingRowCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetConflictingKeys}
                  className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] transition-colors"
                >
                  Reset Conflicting Keys
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Shortcuts List Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3 divide-y divide-gray-100 dark:divide-gray-800/80">
          {filteredShortcuts.length === 0 ? (
            <div className="py-12 text-center">
              <Keyboard className="w-10 h-10 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                No shortcuts found
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                No shortcuts match "{searchQuery}". Try searching for generic terms like "Alt", "Ctrl", "Tab", or "Save".
              </p>
              <button
                onClick={() => { setSearchQuery(''); setActiveCategory('all'); }}
                className="mt-4 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-md transition-colors"
              >
                Reset filters
              </button>
            </div>
          ) : (
            filteredShortcuts.map((item) => {
              const isUnbound = isShortcutUnbound(item.bindingId, customShortcuts);
              const isCustomized = Boolean(
                item.bindingId &&
                customShortcuts[item.bindingId] &&
                customShortcuts[item.bindingId] !== item.bindingId
              );
              const currentBoundString = item.bindingId ? (customShortcuts[item.bindingId] || item.bindingId) : null;
              const isEditing = editingBindingId === item.bindingId;

              // Format keys for display
              let displayedKeys: string[] = isMac && item.macKeys ? item.macKeys : item.defaultKeys;
              if (currentBoundString && isCustomized && !isUnbound) {
                displayedKeys = currentBoundString.split('+').map(k => k.toUpperCase());
              }

              const activeRowConflicts = activeConflictsMap.get(item.id) || [];

              return (
                <div 
                  key={item.id} 
                  className="pt-3 first:pt-0 flex flex-col gap-2 group hover:bg-gray-50/50 dark:hover:bg-gray-800/30 -mx-3 px-3 py-2 rounded-lg transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 flex-1 min-w-0 pr-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 tracking-tight">
                          {item.action}
                        </span>
                        {item.isCustomizable && (
                          <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono">
                            · Customizable
                          </span>
                        )}
                        {activeRowConflicts.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[10px] font-semibold"
                            title={`Conflicts with: ${activeRowConflicts.map((c) => `${c.action} (${c.scope})`).join(', ')}`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            <span>
                              Conflicts with {activeRowConflicts[0].action}
                              {activeRowConflicts.length > 1 ? ` +${activeRowConflicts.length - 1}` : ''}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1">
                        {item.description}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-gray-400 dark:text-gray-500">
                        <span>{item.scope}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{item.category}</span>
                      </div>
                    </div>

                    {/* Keys / Binding Controller */}
                    <div className="flex items-center space-x-2 shrink-0 self-start sm:self-center">
                      {isEditing ? (
                        <div 
                          className={`flex items-center space-x-2 rounded-lg px-3 py-1.5 outline-none ring-2 ${
                            recordedConflicts.length > 0
                              ? 'bg-amber-50 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-600 ring-amber-500/20'
                              : 'bg-blue-50 dark:bg-blue-950/60 border border-blue-400 dark:border-blue-600 ring-blue-500/20'
                          }`}
                          tabIndex={0}
                          onKeyDown={handleRecordKeyDown}
                          autoFocus
                        >
                          <span
                            className={`text-xs font-mono font-semibold min-w-[90px] text-center ${
                              recordedConflicts.length > 0
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {tempKey || 'Press keys...'}
                          </span>
                          <button 
                            type="button"
                            onClick={saveCustomKey}
                            disabled={!tempKey}
                            className={`p-1 transition-colors disabled:opacity-40 ${
                              recordedConflicts.length > 0
                                ? 'text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100'
                                : 'text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-200'
                            }`}
                            title={recordedConflicts.length > 0 ? 'Save anyway (overrides conflicting key)' : 'Save key binding'}
                            aria-label={recordedConflicts.length > 0 ? 'Save anyway' : 'Save key binding'}
                          >
                            <Save className="w-4 h-4" />
                          </button>
                          <button 
                            type="button"
                            onClick={() => { setEditingBindingId(null); setTempKey(''); }}
                            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                            title="Cancel"
                            aria-label="Cancel recording"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center gap-1">
                            {isUnbound ? (
                              <span className="inline-flex items-center px-2 py-1 text-[11px] font-mono italic text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-800/60 border border-dashed border-gray-300 dark:border-gray-700 rounded-md">
                                Unassigned
                              </span>
                            ) : (
                              displayedKeys.map((key, i) => (
                                <React.Fragment key={i}>
                                  <kbd className="inline-flex items-center justify-center min-w-[24px] px-2 py-1 text-xs font-mono font-semibold text-gray-800 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-md shadow-2xs">
                                    {key}
                                  </kbd>
                                  {i < displayedKeys.length - 1 && (
                                    <span className="text-gray-400 dark:text-gray-600 text-xs font-semibold">+</span>
                                  )}
                                </React.Fragment>
                              ))
                            )}
                          </div>

                          {item.isCustomizable && item.bindingId && (
                            <div className="flex items-center ml-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBindingId(item.bindingId!);
                                  setTempKey('');
                                }}
                                className="px-2 py-1 text-[11px] font-medium text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors"
                                title="Customize key binding"
                              >
                                Edit
                              </button>
                              {isCustomized && (
                                <button
                                  type="button"
                                  onClick={() => resetSingleKey(item.bindingId!)}
                                  className="p-1 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                                  title="Reset to default key"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Live Shortcut Conflict Warning */}
                  {isEditing && recordedConflicts.length > 0 && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200 text-[11px]"
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Shortcut conflict:</strong>{' '}
                          <kbd className="font-mono font-semibold uppercase px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70">
                            {tempKey}
                          </kbd>{' '}
                          is already assigned to{' '}
                          {recordedConflicts.map((c, idx) => (
                            <React.Fragment key={c.id}>
                              {idx > 0 && ', '}
                              <strong>{c.action}</strong> ({c.scope})
                            </React.Fragment>
                          ))}
                          . Press a different key combo or click Save to keep it anyway.
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {canSwapRecordedConflict && (
                          <button
                            type="button"
                            onClick={swapWithConflictingShortcut}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[10px] transition-colors"
                            title={`Swap shortcuts with "${recordedConflicts[0].action}"`}
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>Swap Keys</span>
                          </button>
                        )}
                        {recordedConflicts.every((c) => Boolean(c.bindingId)) && (
                          <button
                            type="button"
                            onClick={clearConflictingAndAssign}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-800 dark:bg-slate-600 dark:hover:bg-slate-500 text-white font-semibold text-[10px] transition-colors"
                            title="Assign this shortcut here and clear (unbind) the conflicting shortcut(s)"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>Clear Conflicting</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={saveCustomKey}
                          className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[10px] transition-colors"
                        >
                          Save Anyway
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
          <div className="flex items-center gap-2">
            <span>💡 Discoverability Tip:</span>
            <span>
              Press <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded shadow-2xs font-semibold text-gray-700 dark:text-gray-300">Shift</kbd> + <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded shadow-2xs font-semibold text-gray-700 dark:text-gray-300">?</kbd> anywhere in the application to bring up this dialog.
            </span>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {hasAnyCustomizations && (
              <button
                onClick={resetAllCustomKeys}
                className="px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 rounded-lg transition-colors flex items-center gap-1 font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset All to Defaults</span>
              </button>
            )}
            <button
              onClick={handleClose}
              className="px-4 py-1.5 bg-gray-900 dark:bg-gray-100 hover:bg-gray-800 dark:hover:bg-white text-white dark:text-gray-900 font-medium rounded-lg text-xs transition-colors shadow-2xs"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
