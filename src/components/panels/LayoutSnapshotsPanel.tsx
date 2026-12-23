import React, { useState } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { Camera, X, Trash2, CheckCircle2 } from 'lucide-react';
import { ModelType } from '../../lib/storage';

interface LayoutSnapshotsPanelProps {
  type: ModelType;
  modeler: any;
  onClose: () => void;
  canEdit: boolean;
}

const EMPTY_LAYOUT_SNAPSHOTS: any[] = [];

export default function LayoutSnapshotsPanel({ type, modeler, onClose, canEdit }: LayoutSnapshotsPanelProps) {
  const [snapshotName, setSnapshotName] = useState('');
  const snapshots = useWorkspaceStore(state => state.layoutSnapshots[type]) ?? EMPTY_LAYOUT_SNAPSHOTS;
  const saveSnapshot = useWorkspaceStore(state => state.saveLayoutSnapshot);
  const deleteSnapshot = useWorkspaceStore(state => state.deleteLayoutSnapshot);

  const handleCreateSnapshot = () => {
    if (!modeler || !snapshotName.trim()) return;
    try {
      const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : modeler;
      if (!viewer) return;
      const elementRegistry = viewer.get('elementRegistry');
      const elements = elementRegistry.getAll();
      
      const layoutData = elements.map((e: any) => ({
        id: e.id,
        type: e.type,
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        waypoints: e.waypoints ? e.waypoints.map((w: any) => ({x: w.x, y: w.y})) : undefined
      }));
      
      saveSnapshot(type, snapshotName.trim(), layoutData);
      setSnapshotName('');
    } catch(err) {
      console.error('Error creating layout snapshot', err);
    }
  };

  const handleRestore = (layoutElements: any[]) => {
    if (!modeler || !canEdit) return;
    try {
      const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : modeler;
      if (!viewer) return;
      
      const modeling = viewer.get('modeling');
      const elementRegistry = viewer.get('elementRegistry');
      
      viewer.get('commandStack').execute('layout.restore', () => {
        layoutElements.forEach((data) => {
          const el = elementRegistry.get(data.id);
          if (el) {
            if (data.waypoints && el.waypoints) {
              // It's a connection
              modeling.updateWaypoints(el, data.waypoints);
            } else if (data.x !== undefined && data.y !== undefined) {
              // It's a shape
              // If sizing is supported
              if (data.width && data.height) {
                 try { modeling.resizeShape(el, { x: data.x, y: data.y, width: data.width, height: data.height }); } catch(e) {}
              }
              // Always move just in case resize is not enough or doesn't move it
              const dx = data.x - el.x;
              const dy = data.y - el.y;
              if (dx !== 0 || dy !== 0) {
                 try { modeling.moveElements([el], { x: dx, y: dy }); } catch(e) {}
              }
            }
          }
        });
      });
    } catch(err) {
      console.error('Error restoring layout', err);
      // Fallback without commandStack grouping if the above fails
      const viewer = modeler.getActiveViewer ? modeler.getActiveViewer() : modeler;
      const modeling = viewer.get('modeling');
      const elementRegistry = viewer.get('elementRegistry');
      layoutElements.forEach((data) => {
        const el = elementRegistry.get(data.id);
        if (el) {
          if (data.waypoints && el.waypoints) {
            try { modeling.updateWaypoints(el, data.waypoints); } catch(e) {}
          } else if (data.x !== undefined && data.y !== undefined) {
            const dx = data.x - el.x;
            const dy = data.y - el.y;
            if (dx !== 0 || dy !== 0) {
               try { modeling.moveElements([el], { x: dx, y: dy }); } catch(e) {}
            }
          }
        }
      });
    }
  };

  return (
    <div className="absolute top-16 right-4 w-80 bg-white shadow-xl border border-gray-200 rounded-lg p-4 max-h-[80%] flex flex-col z-20 animate-fade-in">
      <div className="flex justify-between items-center mb-4 flex-shrink-0">
        <h3 className="text-sm font-bold text-gray-800 flex items-center">
          <Camera className="w-4 h-4 mr-2 text-indigo-600" /> Layout Snapshots
        </h3>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      {canEdit && (
        <div className="mb-4 flex gap-2">
          <input 
            type="text" 
            placeholder="Snapshot name..." 
            value={snapshotName}
            onChange={(e) => setSnapshotName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleCreateSnapshot(); }}
            className="flex-1 text-xs border border-gray-200 rounded px-2 py-1.5 focus:outline-none focus:border-indigo-500"
          />
          <button 
            onClick={handleCreateSnapshot}
            disabled={!snapshotName.trim()}
            className="bg-indigo-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            Save
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pr-2 space-y-3">
        {snapshots.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-4">No layout snapshots saved yet.</p>
        ) : (
          snapshots.map(snap => (
            <div key={snap.id} className="bg-gray-50 rounded border border-gray-100 p-2.5 hover:border-indigo-200 transition-colors group">
              <div className="flex justify-between items-start mb-1">
                <span className="font-semibold text-xs text-gray-800">{snap.name}</span>
                <span className="text-[10px] text-gray-400 font-mono">
                  {new Date(snap.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <div className="flex justify-between items-center mt-2">
                <span className="text-[10px] text-gray-500">{snap.elements.length} elements</span>
                <div className="flex space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => handleRestore(snap.elements)}
                    className="p-1 hover:bg-indigo-100 text-indigo-600 rounded flex items-center justify-center transition-colors"
                    title="Restore Layout"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => deleteSnapshot(type, snap.id)}
                    className="p-1 hover:bg-red-100 text-red-600 rounded flex items-center justify-center transition-colors"
                    title="Delete Snapshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
