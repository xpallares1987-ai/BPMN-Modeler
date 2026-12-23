import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  GitFork, 
  Clock, 
  Edit3, 
  Palette, 
  Copy, 
  MessageSquare, 
  Trash2, 
  X, 
  Check, 
  Layers,
  Sparkles,
  StickyNote,
  Truck
} from 'lucide-react';

export interface RadialActionProps {
  isOpen: boolean;
  position: { x: number; y: number };
  selectedElement: { id: string; type: string; name?: string } | null;
  onAppendTask: () => void;
  onAppendGateway: () => void;
  onAppendEvent: () => void;
  onRename: (newName: string) => void;
  onColorize: (color: { fill: string; stroke: string }) => void;
  onDuplicate: () => void;
  onComment: () => void;
  onStickyNote: () => void;
  onDelete: () => void;
  onClose: () => void;
  onAssignResource?: () => void;
}

const COLOR_PRESETS = [
  { name: 'Emerald', fill: '#dcfce7', stroke: '#16a34a' },
  { name: 'Amber', fill: '#fef3c7', stroke: '#d97706' },
  { name: 'Sky Blue', fill: '#e0f2fe', stroke: '#0284c7' },
  { name: 'Rose', fill: '#ffe4e6', stroke: '#e11d48' },
  { name: 'Violet', fill: '#f3e8ff', stroke: '#7c3aed' },
  { name: 'Default Slate', fill: '#f8fafc', stroke: '#64748b' }
];

export default function RadialQuickActionMenu({
  isOpen,
  position,
  selectedElement,
  onAppendTask,
  onAppendGateway,
  onAppendEvent,
  onRename,
  onColorize,
  onDuplicate,
  onComment,
  onStickyNote,
  onDelete,
  onClose,
  onAssignResource
}: RadialActionProps) {
  const [showColorSubmenu, setShowColorSubmenu] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(selectedElement?.name || '');

  useEffect(() => {
    if (selectedElement) {
      setRenameValue(selectedElement.name || '');
    }
    setShowColorSubmenu(false);
    setIsRenaming(false);
  }, [selectedElement, isOpen]);

  // Haptic feedback on open
  useEffect(() => {
    if (isOpen && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(35);
      } catch(e) {}
    }
  }, [isOpen]);

  if (!isOpen || !selectedElement) return null;

  // Viewport clamping
  const menuRadius = 100;
  const padding = 20;
  const clampedX = Math.max(menuRadius + padding, Math.min(window.innerWidth - menuRadius - padding, position.x));
  const clampedY = Math.max(menuRadius + padding, Math.min(window.innerHeight - menuRadius - padding, position.y));

  const actions = [
    {
      id: 'task',
      label: 'Append Task',
      icon: Plus,
      color: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/30',
      onClick: () => { onAppendTask(); onClose(); }
    },
    {
      id: 'gateway',
      label: 'Append Gateway',
      icon: GitFork,
      color: 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-500/30',
      onClick: () => { onAppendGateway(); onClose(); }
    },
    {
      id: 'event',
      label: 'Append Event',
      icon: Clock,
      color: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/30',
      onClick: () => { onAppendEvent(); onClose(); }
    },
    {
      id: 'rename',
      label: 'Rename Node',
      icon: Edit3,
      color: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/30',
      onClick: () => setIsRenaming(true)
    },
    {
      id: 'color',
      label: 'Node Color',
      icon: Palette,
      color: 'bg-purple-600 hover:bg-purple-700 text-white shadow-purple-500/30',
      onClick: () => setShowColorSubmenu(!showColorSubmenu)
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: Copy,
      color: 'bg-teal-600 hover:bg-teal-700 text-white shadow-teal-500/30',
      onClick: () => { onDuplicate(); onClose(); }
    },
    {
      id: 'resources',
      label: 'Assign Assets & Role',
      icon: Truck,
      color: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/30 ring-2 ring-emerald-300 dark:ring-emerald-700',
      onClick: () => {
        if (onAssignResource) onAssignResource();
        else window.dispatchEvent(new CustomEvent('open-resources-tab'));
        onClose();
      }
    },
    {
      id: 'sticky-note',
      label: 'Attach Note',
      icon: StickyNote,
      color: 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/30',
      onClick: () => { onStickyNote(); onClose(); }
    },
    {
      id: 'comment',
      label: 'Comment',
      icon: MessageSquare,
      color: 'bg-sky-600 hover:bg-sky-700 text-white shadow-sky-500/30',
      onClick: () => { onComment(); onClose(); }
    },
    {
      id: 'delete',
      label: 'Delete Node',
      icon: Trash2,
      color: 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/30',
      onClick: () => { onDelete(); onClose(); }
    }
  ];

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRename(renameValue);
    setIsRenaming(false);
    onClose();
  };

  const getCleanType = (type: string) => {
    return type.replace('bpmn:', '').replace(/([A-Z])/g, ' $1').trim();
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-none">
      {/* Background touch dismiss layer */}
      <div 
        className="absolute inset-0 bg-black/20 dark:bg-black/40 pointer-events-auto backdrop-blur-2xs transition-opacity"
        onClick={onClose}
      />

      {/* Radial Menu Container */}
      <div 
        className="absolute pointer-events-auto select-none"
        style={{ left: clampedX, top: clampedY }}
      >
        <div className="relative -left-1/2 -top-1/2 flex items-center justify-center">

          {/* Central Node Hub */}
          <motion.div 
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 350, damping: 25 }}
            className="w-18 h-18 rounded-full bg-white dark:bg-gray-900 border-2 border-blue-500 shadow-2xl flex flex-col items-center justify-center p-1.5 text-center z-20 cursor-pointer relative group"
            onClick={onClose}
            title="Close radial menu"
          >
            <div className="p-1 bg-blue-50 dark:bg-blue-900/50 rounded-full text-blue-600 dark:text-blue-400 mb-0.5">
              <Layers className="w-4 h-4" />
            </div>
            <span className="text-[9px] font-bold text-gray-800 dark:text-gray-200 truncate w-14 leading-tight">
              {selectedElement.name || getCleanType(selectedElement.type)}
            </span>
            <div className="absolute inset-0 rounded-full bg-red-600/90 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <X className="w-5 h-5" />
            </div>
          </motion.div>

          {/* Orbital Action Buttons */}
          <AnimatePresence>
            {!showColorSubmenu && !isRenaming && actions.map((act, index) => {
              const total = actions.length;
              const angleDeg = (index * (360 / total)) - 90; // Start at top (12 o'clock)
              const angleRad = (angleDeg * Math.PI) / 180;
              const distance = 82; // Distance from center hub
              const x = Math.round(distance * Math.cos(angleRad));
              const y = Math.round(distance * Math.sin(angleRad));

              return (
                <motion.button
                  key={act.id}
                  initial={{ scale: 0, x: 0, y: 0, opacity: 0 }}
                  animate={{ scale: 1, x, y, opacity: 1 }}
                  exit={{ scale: 0, x: 0, y: 0, opacity: 0 }}
                  transition={{ 
                    type: 'spring', 
                    stiffness: 400, 
                    damping: 24, 
                    delay: index * 0.025 
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    act.onClick();
                  }}
                  className={`absolute w-11 h-11 rounded-full flex items-center justify-center shadow-lg border border-white/20 dark:border-gray-700 transition-transform active:scale-90 ${act.color}`}
                  title={act.label}
                >
                  <act.icon className="w-5 h-5" />
                  <span className="sr-only">{act.label}</span>
                </motion.button>
              );
            })}
          </AnimatePresence>

          {/* Sub-ring: Color Palette Picker */}
          <AnimatePresence>
            {showColorSubmenu && COLOR_PRESETS.map((color, index) => {
              const total = COLOR_PRESETS.length;
              const angleDeg = (index * (360 / total)) - 90;
              const angleRad = (angleDeg * Math.PI) / 180;
              const distance = 84;
              const x = Math.round(distance * Math.cos(angleRad));
              const y = Math.round(distance * Math.sin(angleRad));

              return (
                <motion.button
                  key={color.name}
                  initial={{ scale: 0, x: 0, y: 0, opacity: 0 }}
                  animate={{ scale: 1, x, y, opacity: 1 }}
                  exit={{ scale: 0, x: 0, y: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 25, delay: index * 0.03 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onColorize({ fill: color.fill, stroke: color.stroke });
                    setShowColorSubmenu(false);
                    onClose();
                  }}
                  className="absolute w-10 h-10 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800 transition-transform active:scale-90"
                  style={{ backgroundColor: color.fill, borderColor: color.stroke }}
                  title={color.name}
                >
                  <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: color.stroke }} />
                </motion.button>
              );
            })}
          </AnimatePresence>

          {/* Inline Rename Dialog */}
          <AnimatePresence>
            {isRenaming && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0, y: 10 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="absolute -top-16 left-1/2 -translate-x-1/2 bg-white dark:bg-gray-900 p-2.5 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 w-56 z-30 pointer-events-auto"
                onClick={e => e.stopPropagation()}
              >
                <form onSubmit={handleRenameSubmit} className="flex flex-col gap-2">
                  <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                    Rename Element
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={renameValue}
                    onChange={e => setRenameValue(e.target.value)}
                    placeholder="Enter element name..."
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsRenaming(false)}
                      className="px-2 py-1 text-[11px] text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-md flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" /> Save
                    </button>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>
    </div>
  );
}
