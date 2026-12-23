/**
 * @fileoverview BPMN Model KPI Overlay & Analytics Sidebar - Atlas-Logistics Platform
 * 
 * Provides production-grade real-time process performance indicators derived directly from
 * the current active BPMN model diagram:
 * - Throughput (Little's Law, TEU/day, monthly projection, bottleneck capacity limit)
 * - Bottleneck Probability (Goldratt Theory of Constraints, task queueing risk, canvas focus)
 * - Cycle Time Variance (Standard deviation, Coefficient of Variation, P90 SLA confidence)
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  Activity,
  Gauge,
  AlertTriangle,
  Clock,
  Layers,
  ChevronDown,
  ChevronUp,
  Focus,
  BarChart3,
  TrendingUp,
  ShieldAlert,
  ArrowRight,
  Sparkles,
  Info
} from 'lucide-react';
import { DURATIONS } from '../../data/simulationConstants';

export interface BpmnTaskMetric {
  id: string;
  name: string;
  type: string;
  baseDurationDays: number;
  bottleneckProbability: number; // 0 - 100%
  varianceDays: number; // standard deviation contribution
  queueFactor: number;
  isCriticalPath: boolean;
}

export interface BpmnModelKpiSummary {
  modelName: string;
  totalTasksCount: number;
  gatewaysCount: number;
  lanesCount: number;
  // Key Metrics
  throughputTeuPerDay: number;
  throughputMonthlyProjection: number;
  theoreticalMaxCapacity: number;
  throughputEfficiencyPercent: number;
  overallBottleneckProbability: number;
  topBottleneckTask: string;
  bottleneckTasks: BpmnTaskMetric[];
  meanCycleTimeDays: number;
  cycleTimeVarianceDays: number; // sigma
  coefficientOfVariationPercent: number; // CV%
  p50Days: number;
  p90Days: number;
  p99Days: number;
}

interface BpmnModelKpiOverlayProps {
  currentXml: string;
  viewerRef: React.MutableRefObject<any>;
  fclVolume: number;
  priority: string;
  volatility: string;
  totalTime?: number;
  isSimulating?: boolean;
  className?: string;
}

/**
 * Extracts and analyzes tasks, gateways, and topology from raw BPMN 2.0 XML.
 */
function analyzeBpmnModel(
  xml: string,
  fclVolume: number,
  priority: string,
  volatility: string
): BpmnModelKpiSummary {
  let modelName = 'FCL Freight Process';
  const extractedTasks: { id: string; name: string; type: string }[] = [];
  let gatewaysCount = 0;
  let lanesCount = 0;

  if (xml && typeof xml === 'string' && xml.trim().length > 0) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');

      // Process or Collaboration name
      const processElem = doc.querySelector('process');
      if (processElem?.getAttribute('name')) {
        modelName = processElem.getAttribute('name')!;
      } else if (processElem?.getAttribute('id')) {
        modelName = processElem.getAttribute('id')!;
      }

      // Collect all task types
      const taskTags = [
        'task',
        'userTask',
        'serviceTask',
        'sendTask',
        'receiveTask',
        'businessRuleTask',
        'manualTask',
        'scriptTask'
      ];

      taskTags.forEach((tag) => {
        const elements = doc.getElementsByTagName(tag);
        for (let i = 0; i < elements.length; i++) {
          const el = elements[i];
          const name = el.getAttribute('name') || el.getAttribute('id') || `Task_${extractedTasks.length + 1}`;
          extractedTasks.push({
            id: el.getAttribute('id') || `task_${i}`,
            name: name.trim(),
            type: tag
          });
        }
        // Also check with bpmn: prefix
        const prefixedElements = doc.getElementsByTagName(`bpmn:${tag}`);
        for (let i = 0; i < prefixedElements.length; i++) {
          const el = prefixedElements[i];
          const id = el.getAttribute('id') || `task_${extractedTasks.length + 1}`;
          if (!extractedTasks.some(t => t.id === id)) {
            const name = el.getAttribute('name') || id;
            extractedTasks.push({
              id,
              name: name.trim(),
              type: tag
            });
          }
        }
      });

      // Count Gateways
      const gatewayTags = ['exclusiveGateway', 'parallelGateway', 'inclusiveGateway', 'eventBasedGateway'];
      gatewayTags.forEach((gTag) => {
        gatewaysCount += doc.getElementsByTagName(gTag).length;
        gatewaysCount += doc.getElementsByTagName(`bpmn:${gTag}`).length;
      });

      // Count Lanes / Participants
      lanesCount = doc.getElementsByTagName('participant').length + doc.getElementsByTagName('bpmn:participant').length;
      if (lanesCount === 0) {
        lanesCount = doc.getElementsByTagName('lane').length + doc.getElementsByTagName('bpmn:lane').length;
      }
    } catch (e) {
      console.warn('Error parsing BPMN XML for KPI analytics:', e);
    }
  }

  // Graceful fallback to default SCM tasks if model has no tasks
  if (extractedTasks.length === 0) {
    Object.keys(DURATIONS).forEach((dName, idx) => {
      extractedTasks.push({
        id: `default_task_${idx}`,
        name: dName,
        type: 'task'
      });
    });
  }

  // Multipliers based on operational conditions
  const priorityMult = priority === 'Urgent' ? 0.75 : priority === 'Low' ? 1.3 : 1.0;
  const volMult = volatility === 'High' ? 1.45 : volatility === 'Low' ? 0.8 : 1.0;

  // Process task metrics
  const taskMetrics: BpmnTaskMetric[] = extractedTasks.map((t, idx) => {
    // Determine base duration
    let baseDays = DURATIONS[t.name] ?? 1.2;
    const lowerName = t.name.toLowerCase();

    if (lowerName.includes('ocean') || lowerName.includes('vessel') || lowerName.includes('transit')) {
      baseDays = 14.0;
    } else if (lowerName.includes('custom')) {
      baseDays = 2.5;
    } else if (lowerName.includes('stuffing') || lowerName.includes('loading')) {
      baseDays = 1.8;
    } else if (lowerName.includes('gate-in') || lowerName.includes('terminal')) {
      baseDays = 1.2;
    } else if (lowerName.includes('clearance') || lowerName.includes('inspection')) {
      baseDays = 2.0;
    }

    const modifiedDays = baseDays * priorityMult;

    // Volume sensitivity
    const isVolumeSensitive = lowerName.includes('stuffing') || lowerName.includes('gate') || lowerName.includes('customs') || lowerName.includes('port');
    const volumePenalty = isVolumeSensitive ? (fclVolume * 0.12) : (fclVolume * 0.02);
    const queueFactor = 1 + volumePenalty;

    // Bottleneck Probability Calculation (%)
    let rawProb = (modifiedDays / 3.0) * 35 * queueFactor * volMult;
    if (lowerName.includes('customs')) rawProb += 22; // Administrative delay risk
    if (lowerName.includes('vessel') || lowerName.includes('port')) rawProb += 18;
    const bottleneckProbability = Math.min(96, Math.max(8, Math.round(rawProb)));

    // Variance calculation (standard deviation in days)
    let varianceDays = modifiedDays * 0.25 * volMult;
    if (lowerName.includes('customs')) varianceDays *= 1.8;
    if (lowerName.includes('vessel')) varianceDays *= 1.5;

    return {
      id: t.id,
      name: t.name,
      type: t.type,
      baseDurationDays: Number(modifiedDays.toFixed(2)),
      bottleneckProbability,
      varianceDays: Number(varianceDays.toFixed(2)),
      queueFactor: Number(queueFactor.toFixed(2)),
      isCriticalPath: idx < 8
    };
  });

  // Sort bottleneck candidates descending
  const sortedByBottleneck = [...taskMetrics].sort((a, b) => b.bottleneckProbability - a.bottleneckProbability);
  const overallBottleneckProbability = sortedByBottleneck[0]?.bottleneckProbability || 45;
  const topBottleneckTask = sortedByBottleneck[0]?.name || 'Customs Clearance';

  // Total Mean Cycle Time
  const totalDuration = taskMetrics.reduce((sum, t) => sum + t.baseDurationDays, 0);
  const meanCycleTimeDays = Number(Math.max(12, totalDuration + (fclVolume * 0.35)).toFixed(1));

  // Cycle Time Variance: combined sigma = sqrt(sum(sigma_i^2))
  const sumSquaredVariance = taskMetrics.reduce((sum, t) => sum + Math.pow(t.varianceDays, 2), 0);
  const cycleTimeVarianceDays = Number(Math.sqrt(sumSquaredVariance * (volatility === 'High' ? 1.6 : 1.0)).toFixed(2));

  // Coefficient of Variation
  const coefficientOfVariationPercent = Number(((cycleTimeVarianceDays / meanCycleTimeDays) * 100).toFixed(1));

  // Confidence intervals
  const p50Days = Number(meanCycleTimeDays.toFixed(1));
  const p90Days = Number((meanCycleTimeDays + 1.28 * cycleTimeVarianceDays).toFixed(1));
  const p99Days = Number((meanCycleTimeDays + 2.33 * cycleTimeVarianceDays).toFixed(1));

  // Throughput (Little's Law: Throughput = WIP / CycleTime)
  // Standard batch size of FCL volume in TEU (1 FCL = ~1.8 TEU equivalent)
  const totalWipTeu = fclVolume * 1.8;
  const throughputTeuPerDay = Number((totalWipTeu / (meanCycleTimeDays / 24 || 1)).toFixed(2));
  const throughputMonthlyProjection = Math.round(throughputTeuPerDay * 30);
  
  // Theoretical maximum capacity (limited by top bottleneck stage)
  const bottleneckDuration = Math.max(1, sortedByBottleneck[0]?.baseDurationDays || 2);
  const theoreticalMaxCapacity = Math.round((totalWipTeu / bottleneckDuration) * 30 * 1.35);
  const throughputEfficiencyPercent = Math.min(98, Math.max(45, Math.round((throughputMonthlyProjection / theoreticalMaxCapacity) * 100)));

  return {
    modelName,
    totalTasksCount: extractedTasks.length,
    gatewaysCount,
    lanesCount: Math.max(1, lanesCount),
    throughputTeuPerDay,
    throughputMonthlyProjection,
    theoreticalMaxCapacity,
    throughputEfficiencyPercent,
    overallBottleneckProbability,
    topBottleneckTask,
    bottleneckTasks: sortedByBottleneck,
    meanCycleTimeDays,
    cycleTimeVarianceDays,
    coefficientOfVariationPercent,
    p50Days,
    p90Days,
    p99Days
  };
}

export function BpmnModelKpiOverlay({
  currentXml,
  viewerRef,
  fclVolume,
  priority,
  volatility,
  totalTime = 0,
  isSimulating = false,
  className = ''
}: BpmnModelKpiOverlayProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'all' | 'throughput' | 'bottleneck' | 'variance'>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const kpis = useMemo(() => {
    return analyzeBpmnModel(currentXml, fclVolume, priority, volatility);
  }, [currentXml, fclVolume, priority, volatility]);

  // Center & highlight task in BPMN viewer
  const handleFocusTask = useCallback((taskId: string) => {
    setSelectedTaskId(taskId);
    if (!viewerRef.current) return;
    try {
      const canvas = viewerRef.current.get('canvas');
      const elementRegistry = viewerRef.current.get('elementRegistry');
      if (!canvas || !elementRegistry) return;

      const element = elementRegistry.get(taskId);
      if (element) {
        // Clear previous markers
        elementRegistry.getAll().forEach((el: any) => {
          canvas.removeMarker(el.id, 'highlight-node');
          canvas.removeMarker(el.id, 'highlight-error');
        });
        canvas.addMarker(taskId, 'highlight-node');
        canvas.scrollToElement(element);
      }
    } catch (e) {
      console.warn('Could not focus BPMN element:', e);
    }
  }, [viewerRef]);

  return (
    <div
      className={`absolute top-4 left-4 z-40 transition-all duration-300 pointer-events-auto ${className}`}
      style={{ maxWidth: isExpanded ? '380px' : '260px' }}
      aria-label="BPMN Model Process KPIs"
    >
      <div className="bg-white/95 backdrop-blur-md rounded-xl border border-gray-200/90 shadow-lg overflow-hidden text-gray-900">
        {/* Header bar */}
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0">
              <Activity className="w-3.5 h-3.5 text-blue-400" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate flex items-center gap-1.5 text-white">
                <span>Model Analytics</span>
                <span className="text-[10px] text-blue-300 font-mono font-normal">
                  ({kpis.totalTasksCount} tasks)
                </span>
              </div>
              <div className="text-[10px] text-slate-300 truncate">
                Active BPMN Architecture
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 text-slate-300 hover:text-white hover:bg-white/10 rounded transition-colors"
            title={isExpanded ? 'Collapse panel' : 'Expand panel'}
            aria-expanded={isExpanded}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {/* Collapsed State Quick Preview */}
        {!isExpanded && (
          <div className="p-3 text-xs space-y-2 bg-slate-50/80">
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-gray-500 font-medium">Throughput</span>
              <span className="font-bold text-gray-900">{kpis.throughputMonthlyProjection} TEU/mo</span>
            </div>
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-gray-500 font-medium">Bottleneck Risk</span>
              <span className={`font-bold ${kpis.overallBottleneckProbability > 65 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {kpis.overallBottleneckProbability}%
              </span>
            </div>
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-gray-500 font-medium">Cycle Variance</span>
              <span className="font-bold text-indigo-600">±{kpis.cycleTimeVarianceDays}d (CV {kpis.coefficientOfVariationPercent}%)</span>
            </div>
          </div>
        )}

        {/* Expanded View */}
        {isExpanded && (
          <div className="p-3.5 space-y-3.5 max-h-[75vh] overflow-y-auto">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1 p-0.5 bg-gray-100 rounded-lg text-[11px] font-medium text-gray-600">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`flex-1 py-1 px-1.5 rounded-md transition-colors text-center ${
                  activeTab === 'all' ? 'bg-white text-gray-900 font-semibold shadow-xs' : 'hover:text-gray-900'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('throughput')}
                className={`flex-1 py-1 px-1.5 rounded-md transition-colors text-center ${
                  activeTab === 'throughput' ? 'bg-white text-gray-900 font-semibold shadow-xs' : 'hover:text-gray-900'
                }`}
              >
                Throughput
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('bottleneck')}
                className={`flex-1 py-1 px-1.5 rounded-md transition-colors text-center ${
                  activeTab === 'bottleneck' ? 'bg-white text-gray-900 font-semibold shadow-xs' : 'hover:text-gray-900'
                }`}
              >
                Bottlenecks
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('variance')}
                className={`flex-1 py-1 px-1.5 rounded-md transition-colors text-center ${
                  activeTab === 'variance' ? 'bg-white text-gray-900 font-semibold shadow-xs' : 'hover:text-gray-900'
                }`}
              >
                Variance
              </button>
            </div>

            {/* KPI 1: THROUGHPUT */}
            {(activeTab === 'all' || activeTab === 'throughput') && (
              <div className="bg-gradient-to-br from-blue-50/70 to-indigo-50/40 p-3 rounded-lg border border-blue-100/90 space-y-2">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950 uppercase tracking-wider">
                    <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                    <span>Throughput (Little's Law)</span>
                  </div>
                  <span className="text-[10px] text-blue-700 font-semibold bg-blue-100/60 px-1.5 py-0.5 rounded">
                    {kpis.throughputEfficiencyPercent}% Eff.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white/80 p-2 rounded border border-blue-100">
                    <div className="text-[10px] text-gray-500 uppercase font-medium">Daily Rate</div>
                    <div className="text-base font-bold text-gray-900 mt-0.5">
                      {kpis.throughputTeuPerDay} <span className="text-[10px] font-normal text-gray-500">TEU/d</span>
                    </div>
                  </div>
                  <div className="bg-white/80 p-2 rounded border border-blue-100">
                    <div className="text-[10px] text-gray-500 uppercase font-medium">Monthly Output</div>
                    <div className="text-base font-bold text-blue-700 mt-0.5">
                      {kpis.throughputMonthlyProjection} <span className="text-[10px] font-normal text-blue-500">TEU</span>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-gray-600 flex items-center justify-between pt-1 border-t border-blue-100/60">
                  <span>Theoretical Max Limit:</span>
                  <span className="font-semibold text-gray-800">{kpis.theoreticalMaxCapacity} TEU/mo</span>
                </div>
              </div>
            )}

            {/* KPI 2: BOTTLENECK PROBABILITY */}
            {(activeTab === 'all' || activeTab === 'bottleneck') && (
              <div className="bg-gradient-to-br from-amber-50/70 to-orange-50/40 p-3 rounded-lg border border-amber-200/80 space-y-2.5">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950 uppercase tracking-wider">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Bottleneck Probability</span>
                  </div>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    kpis.overallBottleneckProbability >= 70
                      ? 'bg-rose-100 text-rose-800'
                      : kpis.overallBottleneckProbability >= 40
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {kpis.overallBottleneckProbability}% Max Risk
                  </span>
                </div>

                <div className="bg-white/80 p-2 rounded border border-amber-200/60 text-xs">
                  <div className="flex justify-between items-center text-[10px] text-gray-500 uppercase font-medium mb-1">
                    <span>Critical Chokepoint:</span>
                    <span className="text-amber-700 font-semibold">Priority 1</span>
                  </div>
                  <div className="font-bold text-gray-900 truncate">
                    {kpis.topBottleneckTask}
                  </div>
                </div>

                {/* Top 3 Bottleneck Tasks */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[10px] font-bold text-gray-600 uppercase tracking-wider flex items-center justify-between">
                    <span>Task Bottleneck Distribution</span>
                    <span className="text-[9px] text-gray-400 font-normal">Click to locate</span>
                  </div>
                  {kpis.bottleneckTasks.slice(0, 3).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleFocusTask(task.id)}
                      className={`w-full text-left p-1.5 rounded border transition-colors flex items-center justify-between gap-2 text-xs ${
                        selectedTaskId === task.id
                          ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-300'
                          : 'bg-white/90 border-gray-200/80 hover:bg-gray-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-gray-900 truncate text-[11px]">
                          {task.name}
                        </div>
                        <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full ${
                              task.bottleneckProbability >= 70
                                ? 'bg-rose-500'
                                : task.bottleneckProbability >= 45
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${task.bottleneckProbability}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-bold text-gray-900 block">
                          {task.bottleneckProbability}%
                        </span>
                        <span className="text-[9px] text-gray-400 block flex items-center justify-end gap-0.5">
                          <Focus className="w-2.5 h-2.5" /> View
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* KPI 3: CYCLE TIME VARIANCE */}
            {(activeTab === 'all' || activeTab === 'variance') && (
              <div className="bg-gradient-to-br from-purple-50/70 to-indigo-50/40 p-3 rounded-lg border border-purple-200/80 space-y-2">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-950 uppercase tracking-wider">
                    <TrendingUp className="w-3.5 h-3.5 text-purple-600" />
                    <span>Cycle Time Variance</span>
                  </div>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                    kpis.coefficientOfVariationPercent < 15
                      ? 'bg-emerald-100 text-emerald-800'
                      : kpis.coefficientOfVariationPercent < 30
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    CV {kpis.coefficientOfVariationPercent}%
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white/80 p-2 rounded border border-purple-100">
                    <div className="text-[10px] text-gray-500 uppercase font-medium">Std Deviation (σ)</div>
                    <div className="text-base font-bold text-purple-900 mt-0.5">
                      ±{kpis.cycleTimeVarianceDays} <span className="text-[10px] font-normal text-gray-500">Days</span>
                    </div>
                  </div>
                  <div className="bg-white/80 p-2 rounded border border-purple-100">
                    <div className="text-[10px] text-gray-500 uppercase font-medium">Mean Duration</div>
                    <div className="text-base font-bold text-gray-900 mt-0.5">
                      {kpis.meanCycleTimeDays} <span className="text-[10px] font-normal text-gray-500">Days</span>
                    </div>
                  </div>
                </div>

                {/* SLA Confidence intervals */}
                <div className="bg-white/80 p-2 rounded border border-purple-100/80 space-y-1 text-[11px]">
                  <div className="flex justify-between text-gray-600">
                    <span>P50 (Median SLA):</span>
                    <span className="font-semibold text-gray-900">{kpis.p50Days} Days</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>P90 (Safe Commitment):</span>
                    <span className="font-semibold text-purple-800">{kpis.p90Days} Days</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>P99 (Worst Case Risk):</span>
                    <span className="font-semibold text-rose-700">{kpis.p99Days} Days</span>
                  </div>
                </div>
              </div>
            )}

            {/* Model Architecture Metadata Footer */}
            <div className="pt-2 border-t border-gray-100 text-[10px] text-gray-500 flex items-center justify-between">
              <span className="flex items-center gap-1 text-gray-600">
                <Layers className="w-3 h-3 text-indigo-500" />
                <span>{kpis.lanesCount} Lanes · {kpis.gatewaysCount} Gateways</span>
              </span>
              <span className="font-mono text-gray-400">
                WIP: {fclVolume} FCL
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
export default BpmnModelKpiOverlay;
