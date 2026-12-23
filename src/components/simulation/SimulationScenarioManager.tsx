import React, { useState } from 'react';
import { Bookmark, Save, Play, Plus, Trash2, BarChart2, X } from 'lucide-react';
import { SimulationScenario } from '../../types';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';

interface SimulationScenarioManagerProps {
  fclVolume: number;
  priority: string;
  volatility: string;
  playbackSpeed: number;
  onLoadScenario: (scenario: SimulationScenario) => void;
}

export function SimulationScenarioManager({
  fclVolume,
  priority,
  volatility,
  playbackSpeed,
  onLoadScenario,
}: SimulationScenarioManagerProps) {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([
    {
      id: 'peak-season',
      name: 'Peak Season Congestion',
      description: 'High volume cargo with high volatility and strict priority.',
      fclVolume: 12,
      priority: 'Urgent',
      volatility: 'High',
      playbackSpeed: 2,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'off-peak',
      name: 'Off-Peak Routine',
      description: 'Standard volume with predictable low volatility conditions.',
      fclVolume: 4,
      priority: 'Normal',
      volatility: 'Low',
      playbackSpeed: 1,
      createdAt: new Date().toISOString(),
    },
  ]);

  const [newScenarioName, setNewScenarioName] = useState('');
  const [newScenarioDesc, setNewScenarioDesc] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  const handleSaveCurrent = () => {
    if (!newScenarioName.trim()) return;
    const scenario: SimulationScenario = {
      id: Date.now().toString(),
      name: newScenarioName.trim(),
      description: newScenarioDesc.trim() || 'Custom saved simulation parameter profile.',
      fclVolume,
      priority,
      volatility,
      playbackSpeed,
      createdAt: new Date().toISOString(),
    };
    setScenarios([...scenarios, scenario]);
    setNewScenarioName('');
    setNewScenarioDesc('');
    setShowSaveModal(false);
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setScenarios(scenarios.filter(s => s.id !== id));
    setCompareIds(compareIds.filter(cid => cid !== id));
  };

  const toggleCompareSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (compareIds.includes(id)) {
      setCompareIds(compareIds.filter(cid => cid !== id));
    } else {
      if (compareIds.length >= 2) {
        setCompareIds([compareIds[1], id]);
      } else {
        setCompareIds([...compareIds, id]);
      }
    }
  };

  const calculateScenarioKPIs = (scen: SimulationScenario) => {
    const leadTime = Number((scen.fclVolume * 1.8 + (scen.volatility === 'High' ? 6 : 2) + (scen.priority === 'Urgent' ? -1 : 3)).toFixed(1));
    const cost = scen.fclVolume * 450 + (scen.priority === 'Urgent' ? 3500 : 1500);
    const efficiency = Math.max(50, Math.round(98 - (scen.fclVolume * 0.4) - (scen.volatility === 'High' ? 12 : 3)));
    const risk = scen.volatility === 'High' ? 82 : scen.volatility === 'Medium' ? 45 : 18;
    return { leadTime, cost: Math.round(cost / 100), efficiency, risk };
  };

  const comparisonData = compareIds.length === 2 ? (() => {
    const s1 = scenarios.find(s => s.id === compareIds[0]);
    const s2 = scenarios.find(s => s.id === compareIds[1]);
    if (!s1 || !s2) return [];
    const kpi1 = calculateScenarioKPIs(s1);
    const kpi2 = calculateScenarioKPIs(s2);
    return [
      { metric: 'Lead Time (Days)', [s1.name]: kpi1.leadTime, [s2.name]: kpi2.leadTime },
      { metric: 'Est. Cost ($100s)', [s1.name]: kpi1.cost, [s2.name]: kpi2.cost },
      { metric: 'Efficiency (%)', [s1.name]: kpi1.efficiency, [s2.name]: kpi2.efficiency },
      { metric: 'Risk Index (%)', [s1.name]: kpi1.risk, [s2.name]: kpi2.risk },
    ];
  })() : [];

  const sName1 = scenarios.find(s => s.id === compareIds[0])?.name || '';
  const sName2 = scenarios.find(s => s.id === compareIds[1])?.name || '';

  return (
    <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-xs space-y-3 animate-fade-in">
      <div className="flex justify-between items-center pb-2 border-b border-gray-100">
        <span className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
          <Bookmark className="w-4 h-4 text-blue-600" /> Scenario Manager
        </span>
        <div className="flex gap-1.5">
          {compareIds.length === 2 && (
            <button
              onClick={() => setShowCompareModal(true)}
              className="text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 px-2 py-1 rounded font-medium flex items-center gap-1 transition-colors"
            >
              <BarChart2 className="w-3 h-3" /> Compare ({compareIds.length})
            </button>
          )}
          <button
            onClick={() => setShowSaveModal(!showSaveModal)}
            className="text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 px-2 py-1 rounded font-medium flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3 h-3" /> Save Current
          </button>
        </div>
      </div>

      {showSaveModal && (
        <div className="bg-blue-50/60 p-3 rounded-md border border-blue-100 space-y-2 text-xs">
          <div className="font-semibold text-blue-900">Save Parameter Set</div>
          <input
            type="text"
            placeholder="Scenario Name (e.g. Strike Impact)"
            value={newScenarioName}
            onChange={e => setNewScenarioName(e.target.value)}
            className="w-full bg-white px-2.5 py-1.5 rounded border border-gray-200 text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <input
            type="text"
            placeholder="Description (optional)"
            value={newScenarioDesc}
            onChange={e => setNewScenarioDesc(e.target.value)}
            className="w-full bg-white px-2.5 py-1.5 rounded border border-gray-200 text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              onClick={() => setShowSaveModal(false)}
              className="px-2.5 py-1 text-gray-600 hover:text-gray-800 font-medium"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveCurrent}
              className="bg-blue-600 text-white px-3 py-1 rounded font-medium hover:bg-blue-700 transition-colors shadow-xs"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {showCompareModal && compareIds.length === 2 && (
        <div className="bg-slate-900 text-white p-3.5 rounded-lg space-y-3 relative animate-fade-in text-xs border border-slate-700">
          <div className="flex justify-between items-center pb-2 border-b border-slate-800">
            <span className="font-bold flex items-center gap-1.5 text-blue-300">
              <BarChart2 className="w-4 h-4" /> Side-by-Side KPI Comparison
            </span>
            <button
              onClick={() => setShowCompareModal(false)}
              className="text-slate-400 hover:text-white p-1 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="h-[200px] w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis dataKey="metric" stroke="#94A3B8" fontSize={10} tickLine={false} />
                <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#1E293B', borderColor: '#334155', borderRadius: '6px', fontSize: '11px', color: '#fff' }}
                />
                <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '4px' }} />
                <Bar dataKey={sName1} fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey={sName2} fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="text-[11px] text-gray-500">
        Click items to load, or use checkboxes to select 2 scenarios for comparative analysis.
      </div>

      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
        {scenarios.map(scenario => {
          const isSelectedForCompare = compareIds.includes(scenario.id);
          return (
            <div
              key={scenario.id}
              onClick={() => onLoadScenario(scenario)}
              className={`group bg-gray-50 hover:bg-blue-50/50 p-2.5 rounded-md border transition-all flex justify-between items-center cursor-pointer ${
                isSelectedForCompare ? 'border-purple-400 bg-purple-50/40' : 'border-gray-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={isSelectedForCompare}
                  onChange={(e) => toggleCompareSelect(scenario.id, e as any)}
                  className="accent-purple-600 rounded cursor-pointer"
                  title="Select for comparison"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-gray-900 flex items-center gap-1.5">
                    {scenario.name}
                  </div>
                  <div className="text-[11px] text-gray-500 line-clamp-1">{scenario.description}</div>
                  <div className="flex gap-2 text-[10px] text-gray-400 font-mono pt-0.5">
                    <span>Vol: {scenario.fclVolume}k</span>
                    <span>Prio: {scenario.priority}</span>
                    <span>Var: {scenario.volatility}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onLoadScenario(scenario);
                  }}
                  className="p-1 text-blue-600 hover:bg-blue-100 rounded opacity-80 group-hover:opacity-100 transition-opacity"
                  title="Load Scenario"
                >
                  <Play className="w-3.5 h-3.5 fill-blue-600" />
                </button>
                {scenarios.length > 1 && (
                  <button
                    onClick={(e) => handleDelete(scenario.id, e)}
                    className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                    title="Delete Scenario"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
