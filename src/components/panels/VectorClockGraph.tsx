import React, { useState } from 'react';
import { VersionSnapshot } from '../../lib/storage';
import { GitCommit, Activity, ZoomIn, ZoomOut, RefreshCw } from 'lucide-react';

interface VectorClockGraphProps {
  versions: VersionSnapshot[];
  onSelectVersion?: (id: string) => void;
}

export default function VectorClockGraph({ versions, onSelectVersion }: VectorClockGraphProps) {
  const [zoom, setZoom] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  if (!versions || versions.length === 0) {
    return (
      <div className="p-8 text-center text-gray-500 dark:text-gray-400 text-xs">
        No version history available for vector clock dependency graph.
      </div>
    );
  }

  // Sort versions by timestamp ascending
  const sorted = [...versions].sort((a, b) => a.timestamp - b.timestamp);

  const handleNodeClick = (v: VersionSnapshot) => {
    setSelectedNodeId(v.id);
    if (onSelectVersion) onSelectVersion(v.id);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-950 rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden text-xs">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-indigo-500" />
          <span className="font-semibold text-gray-800 dark:text-gray-200">Vector Clock Dependency Graph</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 font-mono">
            {sorted.length} versions
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(0.6, z - 0.15))}
            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[10px] text-gray-500 w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(1.8, z + 0.15))}
            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Graph Area */}
      <div className="flex-1 overflow-auto p-6 relative bg-gray-50/50 dark:bg-gray-900/30 flex items-center justify-center min-h-[300px]">
        <div 
          className="flex flex-col items-center gap-6 transition-transform duration-200"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
        >
          {sorted.map((v, idx) => {
            const isSelected = selectedNodeId === v.id;
            const hasPrev = idx > 0;
            const vcStr = v.vectorClock 
              ? Object.entries(v.vectorClock).map(([k, val]) => `${k}:${val}`).join(', ') 
              : 'v:1';

            return (
              <React.Fragment key={v.id}>
                {hasPrev && (
                  <div className="w-0.5 h-8 bg-indigo-300 dark:bg-indigo-800 relative flex items-center justify-center">
                    <span className="absolute text-[8px] text-gray-400 font-mono bg-white dark:bg-gray-900 px-1 rounded">
                      causal link
                    </span>
                  </div>
                )}
                <div
                  onClick={() => handleNodeClick(v)}
                  className={`w-96 p-3 rounded-lg border cursor-pointer transition-all shadow-xs flex flex-col gap-1.5 ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/80 border-indigo-500 ring-2 ring-indigo-400/30'
                      : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <GitCommit className={`w-3.5 h-3.5 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-400'}`} />
                      <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">
                        {v.id.slice(0, 8)}...
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {v.tag && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 font-medium">
                          {v.tag}
                        </span>
                      )}
                      <span className="text-[10px] text-gray-400 font-mono">
                        {new Date(v.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>

                  <p className="text-gray-600 dark:text-gray-300 text-[11px] truncate">
                    {v.description || 'No description'}
                  </p>

                  <div className="flex items-center justify-between pt-1 border-t border-gray-100 dark:border-gray-800 text-[10px]">
                    <span className="text-gray-400 font-medium">Author: {v.author}</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1 rounded">
                      [{vcStr}]
                    </span>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
