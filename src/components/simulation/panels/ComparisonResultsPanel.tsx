import React from 'react';
import { GitCompare, AlertTriangle } from 'lucide-react';

interface ComparisonResultsPanelProps {
  runBResults: {
    leadTime: number;
    bottlenecks: { month: string; task: string }[];
  };
  totalTime: number;
}

export function ComparisonResultsPanel({ runBResults, totalTime }: ComparisonResultsPanelProps) {
  if (!runBResults) return null;
  return (
    <div className="bg-indigo-50/70 p-4 rounded-lg border border-indigo-200 space-y-3 animate-fade-in">
      <div className="flex justify-between items-center">
        <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
          <GitCompare className="w-4 h-4 text-indigo-600" /> Run B (Scenario) Results
        </span>
        <span className="text-xs font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded">
          {runBResults.leadTime.toFixed(1)} Days
        </span>
      </div>
      <div className="text-xs text-indigo-900 space-y-1.5 pt-1 border-t border-indigo-200/60">
        <div className="flex justify-between">
          <span>Lead Time Difference:</span>
          <span className={`font-bold ${runBResults.leadTime > totalTime ? 'text-red-600' : 'text-emerald-600'}`}>
            {runBResults.leadTime > totalTime ? '+' : ''}{(runBResults.leadTime - totalTime).toFixed(1)} Days
          </span>
        </div>
        <div className="flex justify-between">
          <span>Run B Bottlenecks:</span>
          <span className="font-bold">{runBResults.bottlenecks.length} detected</span>
        </div>
      </div>
      {runBResults.bottlenecks.length > 0 && (
        <div className="bg-white/90 p-2.5 rounded border border-indigo-100 text-[11px] space-y-1">
          <div className="font-semibold text-gray-800 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Bottleneck Occurrences (Run B):
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            {runBResults.bottlenecks.slice(0, 3).map((b, i) => (
              <span key={i} className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[9px] font-medium border border-amber-200">
                {b.month}: {b.task.substring(0, 15)}...
              </span>
            ))}
            {runBResults.bottlenecks.length > 3 && (
              <span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[9px] font-medium border border-gray-200">
                +{runBResults.bottlenecks.length - 3} more
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
