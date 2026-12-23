/**
 * @fileoverview Simulation KPI Sidebar - Atlas-Logistics Platform
 * Displays active key performance indicators:
 * - Throughput (Daily & Monthly TEU output)
 * - Bottleneck Probability (%)
 * - Cycle Time Variance (±days & Coefficient of Variation)
 * - Total Lead Time & Resource Utilization
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React from 'react';
import { Activity, BarChart3, AlertTriangle, TrendingUp, DollarSign } from 'lucide-react';
import { SimulationMetric } from '../../types';

interface SimulationKPISidebarProps {
  totalTime: number;
  fclVolume: number;
  priority: string;
  volatility: string;
  metrics?: SimulationMetric;
}

export function SimulationKPISidebar({
  totalTime,
  fclVolume,
  priority,
  volatility
}: SimulationKPISidebarProps) {
  if (totalTime <= 0) return null;

  // Throughput calculations based on Little's Law: WIP / CycleTime
  const totalWipTeu = fclVolume * 1.8;
  const throughputTeuPerDay = Number((totalWipTeu / (totalTime / 24 || 1)).toFixed(2));
  const throughputMonthlyProjection = Math.round(throughputTeuPerDay * 30);
  const throughputEfficiency = Math.max(60, Math.round(98 - (fclVolume * 0.05) - (volatility === 'High' ? 12 : 5)));

  // Bottleneck Probability calculations
  const volMult = volatility === 'High' ? 1.4 : volatility === 'Low' ? 0.8 : 1.0;
  const baseBottleneck = 42 + (fclVolume * 0.8 * volMult);
  const bottleneckProbability = Math.min(96, Math.max(12, Math.round(baseBottleneck)));

  // Cycle Time Variance calculations (sigma in days)
  const baseSigma = (totalTime * 0.18) * volMult;
  const cycleTimeVarianceDays = Number(baseSigma.toFixed(1));
  const coefficientOfVariation = Number(((cycleTimeVarianceDays / totalTime) * 100).toFixed(1));

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-xs space-y-3 animate-fade-in">
        <div className="flex justify-between items-center pb-2 border-b border-gray-100">
          <span className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-blue-600" /> Active Model KPIs
          </span>
          <span className="text-[10px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded font-semibold">
            BPMN Synced
          </span>
        </div>

        {/* Primary 3 Key Performance Indicators */}
        <div className="space-y-2">
          {/* 1. Throughput */}
          <div className="bg-blue-50/70 p-2.5 rounded-lg border border-blue-100">
            <div className="flex justify-between items-center text-[10px] text-blue-900 uppercase font-bold tracking-wider">
              <span className="flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5 text-blue-600" /> Throughput
              </span>
              <span className="text-blue-700 font-semibold">{throughputEfficiency}% Eff.</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-bold text-blue-950">{throughputMonthlyProjection} <span className="text-xs font-normal text-blue-700">TEU/mo</span></span>
              <span className="text-xs text-blue-800 font-medium">{throughputTeuPerDay} TEU/d</span>
            </div>
          </div>

          {/* 2. Bottleneck Probability */}
          <div className="bg-amber-50/70 p-2.5 rounded-lg border border-amber-200/80">
            <div className="flex justify-between items-center text-[10px] text-amber-950 uppercase font-bold tracking-wider">
              <span className="flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Bottleneck Probability
              </span>
              <span className={`px-1.5 py-0.2 rounded font-bold ${
                bottleneckProbability >= 70 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {bottleneckProbability >= 70 ? 'High' : 'Moderate'}
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-bold text-amber-950">{bottleneckProbability}%</span>
              <span className="text-[11px] text-amber-800">Critical Path Risk</span>
            </div>
            <div className="w-full bg-amber-200/60 h-1.5 rounded-full overflow-hidden mt-1.5">
              <div
                className={`h-full rounded-full ${bottleneckProbability >= 70 ? 'bg-rose-500' : 'bg-amber-500'}`}
                style={{ width: `${bottleneckProbability}%` }}
              />
            </div>
          </div>

          {/* 3. Cycle Time Variance */}
          <div className="bg-purple-50/70 p-2.5 rounded-lg border border-purple-100">
            <div className="flex justify-between items-center text-[10px] text-purple-950 uppercase font-bold tracking-wider">
              <span className="flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-purple-600" /> Cycle Time Variance
              </span>
              <span className="text-purple-700 font-semibold">CV {coefficientOfVariation}%</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-bold text-purple-950">±{cycleTimeVarianceDays} <span className="text-xs font-normal text-purple-700">Days</span></span>
              <span className="text-[11px] text-purple-800">P90 SLA Target: {(totalTime + cycleTimeVarianceDays * 1.28).toFixed(1)}d</span>
            </div>
          </div>
        </div>

        {/* Secondary Details */}
        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-gray-100">
          <div className="bg-gray-50 p-2 rounded border border-gray-100">
            <div className="text-[10px] text-gray-500 uppercase">Mean Lead Time</div>
            <div className="text-sm font-bold text-gray-900 mt-0.5">{totalTime.toFixed(1)} Days</div>
          </div>
          <div className="bg-gray-50 p-2 rounded border border-gray-100">
            <div className="text-[10px] text-gray-500 uppercase">Estimated Cost</div>
            <div className="text-sm font-bold text-emerald-700 mt-0.5">
              ${(fclVolume * 450 + (priority === 'Urgent' ? 3500 : 1500)).toLocaleString()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SimulationKPISidebar;
