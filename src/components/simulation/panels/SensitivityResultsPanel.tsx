import React from 'react';
import { Activity } from 'lucide-react';

interface SensitivityResultsPanelProps {
  sensitivityResults: {
    parameter: string;
    baseline: number;
    low: { val: string; time: number };
    mid: { val: string; time: number };
    high: { val: string; time: number };
  };
}

export function SensitivityResultsPanel({ sensitivityResults }: SensitivityResultsPanelProps) {
  if (!sensitivityResults) return null;
  return (
    <div className="bg-purple-50/80 p-4 rounded-lg border border-purple-200 space-y-3 animate-fade-in">
      <div className="flex items-center gap-1.5 mb-2">
        <Activity className="w-4 h-4 text-purple-600" />
        <span className="text-xs font-bold text-purple-900 uppercase tracking-wider">
          Sensitivity: {sensitivityResults.parameter}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 text-xs">
        <div className="bg-white p-2.5 rounded border border-purple-100 flex justify-between items-center">
          <div>
            <span className="font-semibold text-gray-700">Low Scenario:</span>
            <span className="text-gray-500 ml-1.5">({sensitivityResults.low.val})</span>
          </div>
          <span className="font-bold text-emerald-600">{sensitivityResults.low.time.toFixed(1)} Days</span>
        </div>
        <div className="bg-white p-2.5 rounded border border-purple-200 shadow-sm flex justify-between items-center relative overflow-hidden">
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-purple-500"></div>
          <div className="pl-2">
            <span className="font-semibold text-gray-700">Medium (Base):</span>
            <span className="text-gray-500 ml-1.5">({sensitivityResults.mid.val})</span>
          </div>
          <span className="font-bold text-blue-600">{sensitivityResults.mid.time.toFixed(1)} Days</span>
        </div>
        <div className="bg-white p-2.5 rounded border border-purple-100 flex justify-between items-center">
          <div>
            <span className="font-semibold text-gray-700">High Scenario:</span>
            <span className="text-gray-500 ml-1.5">({sensitivityResults.high.val})</span>
          </div>
          <span className="font-bold text-red-600">{sensitivityResults.high.time.toFixed(1)} Days</span>
        </div>
      </div>
      <div className="text-[11px] text-purple-900/80 bg-purple-100/50 p-2 rounded">
        📈 High variation delta: <span className="font-bold">±{Math.abs(sensitivityResults.high.time - sensitivityResults.low.time).toFixed(1)} days</span> across parameter bounds.
      </div>
    </div>
  );
}
