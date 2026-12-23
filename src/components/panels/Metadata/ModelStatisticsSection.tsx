import React, { useState } from 'react';
import {
  BarChart2,
  Layers,
  GitFork,
  CheckSquare,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ModelStatistics } from '../../../lib/modelStatistics';

interface ModelStatisticsSectionProps {
  modelStats: ModelStatistics;
}

export default function ModelStatisticsSection({ modelStats }: ModelStatisticsSectionProps) {
  const [isConnectionDetailsOpen, setIsConnectionDetailsOpen] = useState(true);

  return (
    <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
          <BarChart2 className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
          Statistics
        </h3>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-800/40">
          {modelStats.totalElements} Total
        </span>
      </div>

      {/* 4 KPI Grid Cards */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="bg-gradient-to-br from-violet-50/70 to-purple-50/30 dark:from-violet-950/20 dark:to-purple-950/10 border border-violet-200/70 dark:border-violet-800/40 rounded-lg p-2.5 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-violet-700 dark:text-violet-300 font-semibold">
              Total Elements
            </div>
            <div className="text-xl font-black text-violet-950 dark:text-violet-100 mt-0.5 leading-none">
              {modelStats.totalElements}
            </div>
          </div>
          <div className="w-7 h-7 rounded-full bg-violet-100 dark:bg-violet-900/60 text-violet-600 dark:text-violet-300 flex items-center justify-center flex-shrink-0">
            <Layers className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-50/70 to-orange-50/30 dark:from-amber-950/20 dark:to-orange-950/10 border border-amber-200/70 dark:border-amber-800/40 rounded-lg p-2.5 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-300 font-semibold">
              Gateways
            </div>
            <div className="text-xl font-black text-amber-950 dark:text-amber-100 mt-0.5 leading-none">
              {modelStats.totalGateways}
            </div>
          </div>
          <div className="w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
            <GitFork className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="bg-gradient-to-br from-blue-50/70 to-cyan-50/30 dark:from-blue-950/20 dark:to-cyan-950/10 border border-blue-200/70 dark:border-blue-800/40 rounded-lg p-2.5 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-300 font-semibold">
              Tasks
            </div>
            <div className="text-xl font-black text-blue-950 dark:text-blue-100 mt-0.5 leading-none">
              {modelStats.totalTasks}
            </div>
          </div>
          <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-300 flex items-center justify-center flex-shrink-0">
            <CheckSquare className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-50/70 to-teal-50/30 dark:from-emerald-950/20 dark:to-teal-950/10 border border-emerald-200/70 dark:border-emerald-800/40 rounded-lg p-2.5 flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300 font-semibold">
              Connections
            </div>
            <div className="text-xl font-black text-emerald-950 dark:text-emerald-100 mt-0.5 leading-none">
              {modelStats.totalConnections}
            </div>
          </div>
          <div className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center flex-shrink-0">
            <ArrowRightLeft className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      {/* Connection Types Breakdown */}
      <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-2.5 border border-gray-100 dark:border-gray-800 space-y-2">
        <div
          onClick={() => setIsConnectionDetailsOpen((prev) => !prev)}
          className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer select-none"
        >
          <span className="flex items-center gap-1.5">
            <ArrowRightLeft className="w-3 h-3 text-emerald-500" />
            Connection Types
          </span>
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-mono text-gray-400">
              {modelStats.connectionTypes.length} types &bull; {modelStats.totalConnections}
            </span>
            {isConnectionDetailsOpen ? (
              <ChevronUp className="w-3 h-3 text-gray-400" />
            ) : (
              <ChevronDown className="w-3 h-3 text-gray-400" />
            )}
          </div>
        </div>

        {isConnectionDetailsOpen &&
          (modelStats.connectionTypes.length === 0 ? (
            <p className="text-[10px] text-gray-400 italic pt-1">No connection edges detected</p>
          ) : (
            <div className="space-y-1.5 pt-1">
              {modelStats.connectionTypes.map((c) => {
                const pct =
                  modelStats.totalConnections > 0
                    ? Math.round((c.count / modelStats.totalConnections) * 100)
                    : 0;
                return (
                  <div key={c.type} className="text-xs">
                    <div className="flex justify-between items-center text-[10px] mb-0.5">
                      <span className="text-gray-600 dark:text-gray-300 font-medium">{c.label}</span>
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-gray-800 dark:text-gray-200">{c.count}</span>
                        <span className="text-gray-400 text-[9px]">({pct}%)</span>
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-emerald-500 dark:bg-emerald-400 h-1.5 rounded-full transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </div>

      {/* Gateways & Tasks Breakdown */}
      {(modelStats.gatewayTypes.length > 0 || modelStats.taskTypes.length > 0) && (
        <div className="mt-2.5 space-y-2">
          {modelStats.gatewayTypes.length > 0 && (
            <div>
              <div className="text-[9px] uppercase font-bold text-gray-500 dark:text-gray-400 mb-1 tracking-wider">
                Gateway Types
              </div>
              <div className="flex flex-wrap gap-1">
                {modelStats.gatewayTypes.map((g) => (
                  <span
                    key={g.type}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/50"
                  >
                    <span className="font-medium">{g.label}:</span>
                    <span className="font-bold">{g.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {modelStats.taskTypes.length > 0 && (
            <div>
              <div className="text-[9px] uppercase font-bold text-gray-500 dark:text-gray-400 mb-1 tracking-wider">
                Task &amp; Activity Types
              </div>
              <div className="flex flex-wrap gap-1">
                {modelStats.taskTypes.map((t) => (
                  <span
                    key={t.type}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/50"
                  >
                    <span className="font-medium">{t.label}:</span>
                    <span className="font-bold">{t.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
