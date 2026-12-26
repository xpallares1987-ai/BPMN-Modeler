import React, { useState } from 'react';
import { X, Plus, Trash2, Users, Monitor } from 'lucide-react';
import { createSecureToken } from '../../lib/idUtils';

export interface Resource {
  id: string;
  name: string;
  type: 'Human' | 'System';
  hourlyCost: number;
  availableFrom: string; // e.g. "09:00"
  availableTo: string;   // e.g. "17:00"
}

interface ResourceAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskName: string;
  resources: Resource[];
  onSave: (resources: Resource[]) => void;
}

export default function ResourceAssignmentModal({ isOpen, onClose, taskName, resources, onSave }: ResourceAssignmentModalProps) {
  const [localResources, setLocalResources] = useState<Resource[]>(resources || []);

  React.useEffect(() => {
    if (isOpen) {
      setLocalResources(resources || []);
    }
  }, [isOpen, resources]);

  const addResource = () => {
    setLocalResources([...localResources, {
      id: createSecureToken(8),
      name: '',
      type: 'Human',
      hourlyCost: 0,
      availableFrom: '09:00',
      availableTo: '17:00'
    }]);
  };

  const updateResource = (id: string, field: keyof Resource, value: any) => {
    setLocalResources(localResources.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  const removeResource = (id: string) => {
    setLocalResources(localResources.filter(r => r.id !== id));
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-[600px] max-w-[95vw] max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/50">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-semibold text-gray-900">
              Assign Resources
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="px-6 py-3 bg-blue-50/50 border-b border-blue-100">
          <p className="text-sm font-medium text-blue-900">
            Task: <span className="font-bold">{taskName}</span>
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50/30">
          {localResources.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-gray-200 rounded-xl">
              <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Monitor className="w-6 h-6 text-gray-400" />
              </div>
              <p className="text-sm text-gray-500 font-medium">No resources assigned yet.</p>
              <p className="text-xs text-gray-400 mt-1">Add human or system resources to track costs.</p>
            </div>
          ) : (
            localResources.map((res, i) => (
              <div key={res.id} className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm relative group animate-fade-in-up">
                <button 
                  onClick={() => removeResource(res.id)} 
                  className="absolute top-3 right-3 text-gray-300 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-12 sm:col-span-6">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Resource Name</label>
                    <input 
                      type="text" 
                      value={res.name}
                      onChange={(e) => updateResource(res.id, 'name', e.target.value)}
                      placeholder="e.g. Customs Broker"
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-3">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Type</label>
                    <select 
                      value={res.type}
                      onChange={(e) => updateResource(res.id, 'type', e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                    >
                      <option value="Human">Human</option>
                      <option value="System">System</option>
                    </select>
                  </div>
                  <div className="col-span-6 sm:col-span-3">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Cost / hr ($)</label>
                    <input 
                      type="number" 
                      min="0"
                      value={res.hourlyCost}
                      onChange={(e) => updateResource(res.id, 'hourlyCost', parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div className="col-span-6">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Availability Start</label>
                    <input 
                      type="time" 
                      value={res.availableFrom}
                      onChange={(e) => updateResource(res.id, 'availableFrom', e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div className="col-span-6">
                    <label className="block text-xs font-medium text-gray-700 mb-1">Availability End</label>
                    <input 
                      type="time" 
                      value={res.availableTo}
                      onChange={(e) => updateResource(res.id, 'availableTo', e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
            ))
          )}
          
          <button 
            onClick={addResource}
            className="w-full py-2.5 border-2 border-dashed border-gray-300 rounded-lg text-sm font-medium text-gray-600 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/50 transition-all flex items-center justify-center gap-2 mt-2"
          >
            <Plus className="w-4 h-4" />
            Add Resource
          </button>
        </div>
        
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3 rounded-b-xl">
          <button 
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors shadow-sm"
          >
            Cancel
          </button>
          <button 
            onClick={() => {
              onSave(localResources);
              onClose();
            }}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors shadow-sm"
          >
            Save Assignments
          </button>
        </div>
      </div>
    </div>
  );
}
