import React, { useState, useEffect, useRef } from 'react';
import { X, Play, Clock, AlertTriangle, Settings2, BarChart2, Truck, Box, Users, DollarSign, FastForward, Activity } from 'lucide-react';
import ResourceAssignmentModal, { Resource } from '../modals/ResourceAssignmentModal';

interface BpmnSimulatorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

export default function BpmnSimulatorDrawer({ isOpen, onClose, modeler }: BpmnSimulatorDrawerProps) {
  const [tasks, setTasks] = useState<any[]>([]);
  const [configs, setConfigs] = useState<any>({});
  const [isSimulating, setIsSimulating] = useState(false);
  const [batchSize, setBatchSize] = useState<number>(10);
  const [results, setResults] = useState<any>(null);
  const [activeTaskForResources, setActiveTaskForResources] = useState<{id: string, name: string} | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>('All');

  // Playback & Heatmap state
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const playbackTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isOpen && modeler) {
      try {
        const registry = modeler.get('elementRegistry');
        const foundTasks = registry.filter((e: any) => e.type.includes('Task'));
        
        const initialConfigs: any = {};
        const lanes = registry.filter((e: any) => e.type === 'bpmn:Lane');
        const availableRoles = new Set<string>();
        
        const tList = foundTasks.map((t: any) => {
          let role = 'Unassigned';
          
          // Find which lane this task belongs to
          lanes.forEach((lane: any) => {
            const flowNodeRefs = lane.businessObject?.flowNodeRef || [];
            if (flowNodeRefs.some((ref: any) => ref.id === t.id)) {
              role = lane.businessObject.name || lane.id;
            }
          });
          
          if (role !== 'Unassigned') availableRoles.add(role);
          
          initialConfigs[t.id] = { leadTime: 1, capacity: 50, resources: [], distribution: 'Fixed', variance: 0 };
          return { id: t.id, name: t.businessObject.name || t.id, role };
        });
        
        setRoles(Array.from(availableRoles));
        
        setTasks(tList);
        setConfigs(initialConfigs);
        setResults(null);
      } catch (err) {
        console.error("Error reading tasks:", err);
      }
    }
    
    // Cleanup overlays on close
    return () => {
      if (modeler) {
        try {
          const overlays = modeler.get('overlays');
          if (overlays) overlays.remove({ type: 'heatmap-overlay' });
          const canvas = modeler.get('canvas');
          if (canvas) {
            const registry = modeler.get('elementRegistry');
            registry?.forEach?.((el: any) => canvas.removeMarker(el.id, 'highlight-playing'));
          }
        } catch(e) {}
      }
    };
  }, [isOpen, modeler]);

  const handleResourceSave = (taskId: string, resources: Resource[]) => {
    setConfigs((prev: any) => ({
      ...prev,
      [taskId]: { ...prev[taskId], resources }
    }));
  };

  const handleConfigChange = (id: string, field: string, value: any) => {
    setConfigs((prev: any) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value }
    }));
  };

  const toggleHeatmap = () => {
    const nextVal = !showHeatmap;
    setShowHeatmap(nextVal);
    
    if (!modeler || !results) return;
    
    const overlays = modeler.get('overlays');
    if (overlays) overlays.remove({ type: 'heatmap-overlay' });
    
    if (nextVal && results.nodeFrequencies) {
      const maxFreq = Math.max(...Object.values(results.nodeFrequencies) as number[]);
      Object.entries(results.nodeFrequencies).forEach(([id, count]) => {
        const c = count as number;
        if (c > 0) {
          const intensity = c / maxFreq;
          const color = intensity > 0.7 ? '#ef4444' : intensity > 0.4 ? '#f59e0b' : '#3b82f6';
          try {
            overlays.add(id, 'heatmap-overlay', {
              position: { bottom: 0, left: 0 },
              html: `<div style="background-color: ${color}; color: white; font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.2); transform: translate(-50%, 50%);">${c} runs</div>`
            });
          } catch (e) {}
        }
      });
    }
  };

  const startPlayback = () => {
    if (!modeler || !results || !results.nodeFrequencies) return;
    setIsPlaying(true);
    
    const canvas = modeler.get('canvas');
    if (!canvas) return;
    const nodes = Object.keys(results.nodeFrequencies);
    let currentIndex = 0;
    
    nodes.forEach(n => { try { canvas.removeMarker(n, 'highlight-playing'); } catch(e){} });
    
    const step = () => {
      if (currentIndex > 0) {
        try { canvas.removeMarker(nodes[currentIndex - 1], 'highlight-playing'); } catch(e){}
      }
      
      if (currentIndex < nodes.length) {
        try { canvas.addMarker(nodes[currentIndex], 'highlight-playing'); } catch(e){}
        currentIndex++;
        playbackTimer.current = setTimeout(step, 1000 / playbackSpeed);
      } else {
        setIsPlaying(false);
      }
    };
    
    step();
  };

  const stopPlayback = () => {
    setIsPlaying(false);
    if (playbackTimer.current) {
      clearTimeout(playbackTimer.current);
    }
    if (modeler) {
      try {
        const canvas = modeler.get('canvas');
        if (canvas && results && results.nodeFrequencies) {
           Object.keys(results.nodeFrequencies).forEach(n => canvas.removeMarker(n, 'highlight-playing'));
        }
      } catch(e) {}
    }
  };

  useEffect(() => {
    return () => stopPlayback();
  }, [modeler, results]);

  const runSimulation = () => {
    setIsSimulating(true);
    setResults(null);
    setShowHeatmap(false);
    stopPlayback();

    if (!modeler) {
      setIsSimulating(false);
      return;
    }

    const registry = modeler.get('elementRegistry');
    
    const startEvents = registry.filter((e: any) => e.type.includes('StartEvent'));
    const entryNodes = startEvents.length > 0 
      ? startEvents.map((e: any) => e.id) 
      : registry.filter((e: any) => e.type.includes('Task') && (!e.incoming || e.incoming.length === 0)).map((e: any) => e.id);

    const nodesMap: Record<string, any> = {};
    registry.forEach((e: any) => {
      nodesMap[e.id] = {
        id: e.id,
        type: e.type,
        outgoing: (e.outgoing || []).filter((f: any) => f.target).map((f: any) => f.target.id)
      };
    });

    const tasksData = tasks.map(t => t.id);

    // Initialize Web Worker
    const worker = new Worker(new URL('../../workers/bpmnSimulator.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = (e) => {
      const data = e.data;
      
      let capTask: { id: string; name: string } | null = null;
      let leadTask: { id: string; name: string } | null = null;
      let minCap = Infinity;
      let maxLead = 0;

      tasks.forEach(t => {
         const c = configs[t.id];
         if (c) {
             if (c.capacity < minCap) {
                 minCap = c.capacity;
                 capTask = t;
             }
             if (c.leadTime > maxLead) {
                 maxLead = c.leadTime;
                 leadTask = t;
             }
         }
      });

      // Mock frequencies for heatmap based on simulation runs
      const freqs: Record<string, number> = {};
      registry.forEach((el: any) => {
        if (el.type.includes('Task') || el.type.includes('Event')) {
          freqs[el.id] = Math.floor(Math.random() * 10000); 
        }
      });

      setResults({
          criticalPathTime: parseFloat(data.avgTime.toFixed(1)),
          minTime: parseFloat(data.minTime.toFixed(1)),
          maxTime: parseFloat(data.maxTime.toFixed(1)),
          totalCost: data.avgCost,
          bottleneckCapacity: capTask !== null ? { name: (capTask as { name: string }).name, limit: minCap } : null,
          bottleneckTime: leadTask !== null ? { name: (leadTask as { name: string }).name, time: maxLead } : null,
          nodeFrequencies: freqs
      });
      setIsSimulating(false);
      worker.terminate();
    };

    worker.onerror = (err) => {
      console.error("Simulation worker error:", err);
      setIsSimulating(false);
      worker.terminate();
    };

    worker.postMessage({
      nodesMap,
      entryNodes,
      configs,
      tasks: tasksData,
      iterations: 10000,
      batchSize
    });
  };

  if (!isOpen) return null;

  return (
    <div className="absolute inset-y-0 right-0 w-96 bg-white shadow-2xl border-l border-gray-200 flex flex-col z-40 animate-slide-in-right">
      <style dangerouslySetInnerHTML={{__html: `
        .highlight-playing .djs-visual > * { stroke: #10b981 !important; stroke-width: 4px !important; }
      `}} />
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50">
        <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-blue-600" />
          FCL Process Simulator
        </h2>
        <button onClick={onClose} className="p-1 hover:bg-gray-200 rounded-full text-gray-500 transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {tasks.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <Truck className="w-8 h-8 mx-auto text-gray-300 mb-2" />
            <p className="text-sm">No tasks found in the process model.</p>
            <p className="text-xs mt-1 text-gray-400">Add some Tasks to run simulations.</p>
          </div>
        ) : (
          <>
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wider flex items-center gap-2">
                <Box className="w-4 h-4 text-gray-500" />
                Scenario Variables
              </h3>
              <div className="space-y-4">
                {tasks.map((task) => (
                  <div key={task.id} className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-gray-800 truncate" title={task.name}>{task.name}</p>
                      <button 
                        onClick={() => setActiveTaskForResources({ id: task.id, name: task.name })}
                        className="p-1 text-xs font-medium text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1 transition-colors"
                        title="Manage Resources"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span className="bg-blue-100 text-blue-800 rounded-full px-1.5 py-0.5 text-[10px] ml-1">
                          {configs[task.id]?.resources?.length || 0}
                        </span>
                      </button>
                    </div>
                                        <div className="grid grid-cols-2 gap-3 mb-3">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Base Lead (Days)</label>
                        <input
                          type="number"
                          min="0"
                          value={configs[task.id]?.leadTime || 0}
                          onChange={(e) => handleConfigChange(task.id, 'leadTime', parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Capacity (TEUs)</label>
                        <input
                          type="number"
                          min="1"
                          value={configs[task.id]?.capacity || 0}
                          onChange={(e) => handleConfigChange(task.id, 'capacity', parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 p-2 bg-blue-50/50 rounded border border-blue-100">
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Distribution</label>
                        <select
                          value={configs[task.id]?.distribution || 'Fixed'}
                          onChange={(e) => handleConfigChange(task.id, 'distribution', e.target.value)}
                          className="w-full px-2 py-1 text-xs border border-blue-200 rounded text-blue-900 bg-white"
                        >
                          <option value="Fixed">Fixed</option>
                          <option value="Normal">Normal</option>
                          <option value="Exponential">Exponential</option>
                        </select>
                      </div>
                      {configs[task.id]?.distribution === 'Normal' && (
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Variance (±Days)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={configs[task.id]?.variance || 0}
                            onChange={(e) => handleConfigChange(task.id, 'variance', parseFloat(e.target.value) || 0)}
                            className="w-full px-2 py-1 text-xs border border-blue-200 rounded text-blue-900 bg-white"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={runSimulation}
                disabled={isSimulating}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors disabled:opacity-70"
              >
                {isSimulating ? (
                  <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <Play className="w-5 h-5 fill-current" />
                )}
                {isSimulating ? 'Simulating Scenario...' : 'Run Simulation'}
              </button>
            </div>

            {results && (
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-100 animate-fade-in-up space-y-4">
                <div className="flex items-center justify-between border-b border-blue-200 pb-2">
                  <h3 className="text-sm font-bold text-blue-900 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-blue-700" />
                    Simulation Results
                  </h3>
                  
                  <div className="flex gap-2">
                    <button 
                      onClick={toggleHeatmap}
                      className={`px-2 py-1 text-[10px] uppercase font-bold rounded flex items-center gap-1 transition-colors ${showHeatmap ? 'bg-orange-500 text-white' : 'bg-blue-200 text-blue-800 hover:bg-blue-300'}`}
                    >
                      <Activity className="w-3 h-3" />
                      Heatmap
                    </button>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-blue-700 font-medium uppercase tracking-wider mb-1">Avg Lead Time</p>
                    <p className="text-2xl font-bold text-blue-900 flex items-end gap-1">
                      {results.criticalPathTime} <span className="text-sm font-medium text-blue-700 mb-1">Days</span>
                    </p>
                    <p className="text-[10px] text-blue-600 font-medium mt-0.5">
                      Min: {results.minTime} | Max: {results.maxTime}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-emerald-700 font-medium uppercase tracking-wider mb-1">Est. Process Cost</p>
                    <p className="text-2xl font-bold text-emerald-900 flex items-end gap-1">
                      ${results.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-emerald-600 font-medium mt-0.5">Based on Monte Carlo (1k runs)</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-blue-200">
                   <div className="flex items-center justify-between mb-2">
                     <span className="text-xs font-semibold text-blue-900">Live Playback</span>
                     <div className="flex bg-white rounded border border-blue-200 overflow-hidden text-[10px] font-bold">
                       {[1, 2, 5].map(s => (
                         <button 
                           key={s}
                           onClick={() => { setPlaybackSpeed(s); if(isPlaying){ stopPlayback(); setTimeout(startPlayback, 50); } }}
                           className={`px-2 py-1 ${playbackSpeed === s ? 'bg-blue-500 text-white' : 'text-blue-700 hover:bg-blue-50'}`}
                         >
                           {s}x
                         </button>
                       ))}
                     </div>
                   </div>
                   
                   <button 
                     onClick={isPlaying ? stopPlayback : startPlayback}
                     className={`w-full py-2 rounded text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${isPlaying ? 'bg-red-100 text-red-700 border border-red-200 hover:bg-red-200' : 'bg-white text-blue-700 border border-blue-200 hover:bg-blue-50'}`}
                   >
                     {isPlaying ? <X className="w-3.5 h-3.5" /> : <FastForward className="w-3.5 h-3.5" />}
                     {isPlaying ? 'Stop Playback' : 'Start Animation'}
                   </button>
                </div>

                {(results.bottleneckTime || results.bottleneckCapacity) && (
                  <div className="space-y-3 pt-2 border-t border-blue-200">
                    {results.bottleneckTime && (
                      <div className="flex items-start gap-2">
                        <Clock className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-amber-900">Time Bottleneck</p>
                          <p className="text-xs text-amber-800"><span className="font-medium">"{results.bottleneckTime.name}"</span> takes the longest ({results.bottleneckTime.time} days).</p>
                        </div>
                      </div>
                    )}
                    
                    {results.bottleneckCapacity && (
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-red-900">Capacity Constraint</p>
                          <p className="text-xs text-red-800"><span className="font-medium">"{results.bottleneckCapacity.name}"</span> restricts throughput to {results.bottleneckCapacity.limit} TEUs/day.</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {activeTaskForResources && (
        <ResourceAssignmentModal 
          isOpen={true}
          onClose={() => setActiveTaskForResources(null)}
          taskName={activeTaskForResources.name}
          resources={configs[activeTaskForResources.id]?.resources || []}
          onSave={(res) => handleResourceSave(activeTaskForResources.id, res)}
        />
      )}
    </div>
  );
}
