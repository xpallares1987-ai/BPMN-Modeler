import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { Save, GripVertical, Trash2, Box, ChevronDown, ChevronRight, X, Check } from 'lucide-react';

export default function BpmnPresetsPalette({ modelerRef }: { modelerRef: any }) {
  const { bpmnPresets, addBpmnPreset, removeBpmnPreset } = useWorkspaceStore(
    useShallow((state) => ({
      bpmnPresets: state.bpmnPresets,
      addBpmnPreset: state.addBpmnPreset,
      removeBpmnPreset: state.removeBpmnPreset,
    }))
  );
  const canEdit = true;
  
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [isSavingModalOpen, setIsSavingModalOpen] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('General');
  const [selectedElementData, setSelectedElementData] = useState<{ type: string; color?: string } | null>(null);

  const handleOpenSaveDialog = () => {
    if (!modelerRef.current || !canEdit) return;
    const selection = modelerRef.current.get('selection').get();
    
    if (selection.length === 0) {
      setPresetNotice('Please select an element on the canvas first.');
      setTimeout(() => setPresetNotice(null), 3000);
      return;
    }
    
    if (selection.length > 1) {
      setPresetNotice('Please select only one element for custom preset.');
      setTimeout(() => setPresetNotice(null), 3000);
      return;
    }
    
    const el = selection[0];
    const bo = el.businessObject;
    const di = bo.di;
    
    let color = undefined;
    if (di && (di.get('fill') || di.get('stroke'))) {
      color = di.get('fill') || di.get('stroke');
    }
    
    setSelectedElementData({ type: el.type, color });
    setPresetNameInput(bo.name || el.type.replace('bpmn:', ''));
    setCategoryInput('General');
    setIsSavingModalOpen(true);
    setPresetNotice(null);
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim() || !selectedElementData) return;

    addBpmnPreset({
      name: presetNameInput.trim(),
      category: categoryInput.trim() || 'General',
      elementType: selectedElementData.type,
      color: selectedElementData.color
    });

    setIsSavingModalOpen(false);
    setSelectedElementData(null);
    setPresetNameInput('');
  };
  
  const handleDragStart = (event: React.DragEvent, preset: any) => {
    if (!modelerRef.current || !canEdit) return;
    
    // We need to use bpmn-js create module to initiate drag
    const create = modelerRef.current.get('create');
    const elementFactory = modelerRef.current.get('elementFactory');
    
    const shape = elementFactory.createShape({ type: preset.elementType });
    shape.businessObject.name = preset.name;
    
    if (preset.color && shape.di) {
      shape.di.set('fill', preset.color);
    }
    
    event.preventDefault();
    create.start(event.nativeEvent, shape);
  };

  const toggleCategory = (category: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [category]: prev[category] === undefined ? false : !prev[category]
    }));
  };

  const groupedPresets = bpmnPresets.reduce((acc, preset) => {
    const cat = preset.category || 'General';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(preset);
    return acc;
  }, {} as Record<string, typeof bpmnPresets>);
  
  return (
    <div className="absolute left-4 top-20 z-10 w-56 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md shadow-md border border-gray-200 dark:border-gray-800 rounded-lg flex flex-col overflow-hidden text-gray-800 dark:text-gray-100">
      <div className="flex justify-between items-center p-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/80">
        <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1">
          <Box className="w-3 h-3 text-blue-500" /> Custom Palette
        </span>
        {canEdit && (
          <button 
            onClick={handleOpenSaveDialog} 
            className="text-blue-600 dark:text-blue-400 hover:text-blue-700 p-0.5 rounded hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors" 
            title="Save Selected Element as Preset"
            aria-label="Save Selected Element as Preset"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {presetNotice && (
        <div className="px-2 py-1 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-[10px] leading-tight animate-fade-in">
          {presetNotice}
        </div>
      )}

      {isSavingModalOpen && (
        <form onSubmit={handleConfirmSave} className="p-2 bg-blue-50/70 dark:bg-blue-950/50 border-b border-blue-200 dark:border-blue-800/70 space-y-1.5 animate-fade-in">
          <div className="text-[10px] font-bold text-blue-700 dark:text-blue-300">New Preset</div>
          <input
            type="text"
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder="Preset Name"
            className="w-full text-xs px-1.5 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-100 focus:outline-none focus:border-blue-500"
            autoFocus
            required
          />
          <input
            type="text"
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value)}
            placeholder="Category (e.g. Customs, Maritime)"
            className="w-full text-xs px-1.5 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-100 focus:outline-none focus:border-blue-500"
          />
          <div className="flex justify-end gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setIsSavingModalOpen(false)}
              className="px-2 py-0.5 text-[10px] text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-2 py-0.5 text-[10px] bg-blue-600 hover:bg-blue-700 text-white rounded font-medium shadow-2xs"
            >
              Save
            </button>
          </div>
        </form>
      )}
      
      <div className="max-h-80 overflow-y-auto p-1.5 space-y-1">
        {Object.keys(groupedPresets).length === 0 ? (
          <div className="text-xs text-gray-400 dark:text-gray-500 text-center py-4 italic">No items in custom palette.</div>
        ) : (
          Object.entries(groupedPresets).map(([category, items]) => {
            const isExpanded = expandedCategories[category] !== false; // true by default
            return (
              <div key={category} className="mb-2">
                <div 
                  className="flex items-center gap-1 text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider py-1 px-1 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors"
                  onClick={() => toggleCategory(category)}
                >
                  {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  {category}
                </div>
                {isExpanded && (
                  <div className="space-y-1 mt-1 pl-1">
                    {items.map(preset => (
                      <div 
                        key={preset.id} 
                        className="group flex items-center justify-between p-1.5 bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700/60 hover:border-blue-200 dark:hover:border-blue-500/50 rounded text-xs cursor-grab active:cursor-grabbing hover:bg-blue-50/50 dark:hover:bg-blue-900/30 transition-colors"
                        onDragStart={(e) => handleDragStart(e, preset)}
                        draggable={canEdit}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <GripVertical className="w-3 h-3 text-gray-300 dark:text-gray-600 group-hover:text-gray-500 flex-shrink-0" />
                          {preset.color && (
                            <span className="w-2.5 h-2.5 rounded-full border border-black/10 flex-shrink-0" style={{ backgroundColor: preset.color }}></span>
                          )}
                          <span className="truncate font-medium text-gray-700 dark:text-gray-200">{preset.name}</span>
                        </div>
                        {canEdit && (
                          <button 
                            onClick={() => removeBpmnPreset(preset.id)} 
                            className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity p-0.5 rounded flex-shrink-0"
                            title="Delete Preset"
                            aria-label={`Delete ${preset.name} preset`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
