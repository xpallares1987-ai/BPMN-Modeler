import React, { useEffect, useState, useRef, lazy, Suspense, useCallback } from 'react';
import BpmnViewer from 'bpmn-js/lib/NavigatedViewer';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { bpmnXml } from '../../data/schemas';
import { Play, RotateCcw, Activity, Clock, MapPin, Truck, Ship, FileCheck, CheckCircle, Box, BarChart2, Cpu, Zap, Gauge, TrendingUp, GitCompare, AlertTriangle, Compass, DollarSign, FlaskConical, Scale } from 'lucide-react';
import ErrorBoundary from '../layout/ErrorBoundary';
import { SimulationKPISidebar } from '../simulation/SimulationKPISidebar';
import { SimulationPlaybackControl } from '../simulation/SimulationPlaybackControl';
import { SimulationScenarioManager } from '../simulation/SimulationScenarioManager';
import { AISuggestionEngine } from '../simulation/AISuggestionEngine';
import { RecoveryManager } from '../simulation/RecoveryManager';
import { SimulationAlertSystem } from '../simulation/SimulationAlertSystem';
import { SimulationLogsPanel } from '../simulation/SimulationLogsPanel';
import { MonteCarloResultsPanel } from '../simulation/panels/MonteCarloResultsPanel';
import { MonteCarloBottleneckPanel } from '../simulation/panels/MonteCarloBottleneckPanel';
import { SensitivityResultsPanel } from '../simulation/panels/SensitivityResultsPanel';
import { ComparisonResultsPanel } from '../simulation/panels/ComparisonResultsPanel';
import { FclFreightRateWidget } from '../simulation/panels/FclFreightRateWidget';
import { SimulationDmnEvaluator } from '../simulation/SimulationDmnEvaluator';
import { FormDmnBpmnRunner } from '../simulation/FormDmnBpmnRunner';
import { BpmnModelKpiOverlay } from '../simulation/BpmnModelKpiOverlay';
import { FreightQuoteBuilderPanel } from '../simulation/FreightQuoteBuilderPanel';
import { ActiveShipmentsPipelinePanel } from '../simulation/ActiveShipmentsPipelinePanel';
import { DisruptionPlaybooksPanel } from '../simulation/DisruptionPlaybooksPanel';
import { FreightOpsCalculatorsPanel } from '../simulation/FreightOpsCalculatorsPanel';
import { FreightExceptionsClaimsPanel } from '../simulation/FreightExceptionsClaimsPanel';
import { CustomsHsCodeEstimatorPanel } from '../simulation/CustomsHsCodeEstimatorPanel';
import { QuoteScenarioComparisonModal } from '../simulation/QuoteScenarioComparisonModal';
import { EndToEndScenarioRunnerModal } from '../simulation/EndToEndScenarioRunnerModal';
import {
  OPS_SUB_VIEW_ITEMS,
  SimulationNavRail,
  type SimulationOpsSubView,
  type SimulationViewTab,
} from '../simulation/SimulationNavRail';
import RfqTenderBidMatrixPanel from '../simulation/RfqTenderBidMatrixPanel';
import VesselScheduleCalendarPanel from '../simulation/VesselScheduleCalendarPanel';
import CfsConsolidationSchedulerPanel from '../simulation/CfsConsolidationSchedulerPanel';
import EdiXmlExporterModal from '../simulation/EdiXmlExporterModal';
import type { SqliteShipmentRow } from '../../lib/sqlitePersistence';
import MaritimeRouteMap from '../simulation/MaritimeRouteMap';
import ContainerLoadPlanner from '../simulation/ContainerLoadPlanner';
import { SimulationScenario } from '../../types';
import { formatUsd } from '../../lib/fclFreightCalculator';
import {
  FCL_SCENARIO_PRESETS,
  getInitialFclMonteCarloConfig,
  saveFclMonteCarloConfig,
  type FclMonteCarloConfig,
} from '../../lib/fclMonteCarloConfig';

const LeadTimeDistributionChart = lazy(() => import('../charts/LeadTimeDistributionChart'));
const ResourceAllocationChart = lazy(() => import('../charts/ResourceAllocationChart'));
const ThroughputChart = lazy(() => import('../charts/ThroughputChart'));
const BottleneckTimelineChart = lazy(() => import('../charts/BottleneckTimelineChart'));

import { useHeatmapVisuals } from '../../hooks/simulation/useHeatmapVisuals';
import { useSimulationEngine } from '../../hooks/simulation/useSimulationEngine';
import { DURATIONS, MONTHS } from '../../data/simulationConstants';

export default function SimulationTab() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  const {
    monteCarloResults,
    setMonteCarloResults,
    sensitivityResults,
    setSensitivityResults,
    runWorkerSimulation,
    runFclBottleneckMonteCarlo
  } = useSimulationEngine();
  const [currentXml, setCurrentXml] = useState<string>('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [totalTime, setTotalTime] = useState(0);
  const [logs, setLogs] = useState<{message: string, time: number, type?: 'info' | 'warning' | 'error' | 'decision' | 'success'}[]>([]);
  const [distributionData, setDistributionData] = useState<{range: string, count: number}[]>([]);
  const [resourceData, setResourceData] = useState<{actor: string, allocated: number, capacity: number}[]>([]);
  const [throughputData, setThroughputData] = useState<{month: string, expected: number, actual: number; bottleneckTask?: string}[]>([]);
  const [bottleneckEvents, setBottleneckEvents] = useState<{ time: number; task: string; severity: 'Critical' | 'Warning' | 'Moderate'; durationDays: number; }[]>([]);
  const [metrics, setMetrics] = useState({ memory: 0, fps: 0, latency: 0 });

  // Consolidated Simulation View State (default to interactive Form -> DMN -> BPMN Simulation Runner)
  const [activeViewTab, setActiveViewTab] = useState<SimulationViewTab>('runner');
  const [opsSubView, setOpsSubView] = useState<SimulationOpsSubView>('shipments');
  const [isE2eRunnerOpen, setIsE2eRunnerOpen] = useState(false);
  const [isScenarioCompareOpen, setIsScenarioCompareOpen] = useState(false);
  const [isEdiExporterOpen, setIsEdiExporterOpen] = useState(false);
  const [ediShipment, setEdiShipment] = useState<SqliteShipmentRow | null>(null);

  useEffect(() => {
    const handleSimDeepLink = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.simView) {
        setActiveViewTab(detail.simView);
        if (detail.simView === 'montecarlo') {
          setShowMonteCarloConfigPanel(true);
        }
      }
      if (detail?.opsSubView) {
        setOpsSubView(detail.opsSubView);
      }
    };
    const handleOpenEdi = () => {
      setEdiShipment(null);
      setIsEdiExporterOpen(true);
    };
    window.addEventListener('navigate-simulation-view', handleSimDeepLink);
    window.addEventListener('open-edi-xml-exporter', handleOpenEdi);
    return () => {
      window.removeEventListener('navigate-simulation-view', handleSimDeepLink);
      window.removeEventListener('open-edi-xml-exporter', handleOpenEdi);
    };
  }, []);
  const [liveDmnEvaluation, setLiveDmnEvaluation] = useState<{
    outputs: Record<string, any>;
    inputs: Record<string, any>;
  } | null>(null);
  const [lastLandedCostQuote, setLastLandedCostQuote] = useState<{
    totalLandedUsd: number;
    costPerTeuUsd: number;
    containerSize: string;
    containerCount: number;
  } | null>(null);
  const [originB, setOriginB] = useState('Shanghai (CNSHA)');
  const [destinationB, setDestinationB] = useState('Los Angeles (USLAX)');
  const [priorityB, setPriorityB] = useState('Urgent');
  const [volatilityB, setVolatilityB] = useState('High');
  const [fclVolumeB, setFclVolumeB] = useState<number>(25);
  const [runBResults, setRunBResults] = useState<any>(null);

  // Monte Carlo FCL Bottleneck Configuration State
  const [fclMonteCarloConfig, setFclMonteCarloConfig] = useState<FclMonteCarloConfig>(() =>
    getInitialFclMonteCarloConfig()
  );
  const [showMonteCarloConfigPanel, setShowMonteCarloConfigPanel] = useState<boolean>(true);

  const handleUpdateFclMonteCarloConfig = useCallback((next: FclMonteCarloConfig) => {
    setFclMonteCarloConfig(next);
    saveFclMonteCarloConfig(next);
  }, []);

  // Sensitivity Analysis State
  const [sensitivityParam, setSensitivityParam] = useState<'fuel' | 'congestion' | 'volume' | 'customs'>('congestion');

  // Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackDay, setPlaybackDay] = useState<number>(0);
  const playbackTimerRef = useRef<any>(null);

  // Watch Mode State
  const [watchMode, setWatchMode] = useState(false);

  // Heatmap State
  const [showHeatmap, setShowHeatmap] = useState(false);

  // BPMN Active Model KPI Overlay State
  const [showKpiOverlay, setShowKpiOverlay] = useState(true);

  useEffect(() => {
    if (watchMode && currentXml && !isSimulating) {
      runSimulation();
    }
  }, [currentXml, watchMode]);

  useEffect(() => {
    if (!isSimulating && !isPlaying) return;

    let frameId: number;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    
    const measure = () => {
      if (cancelled) return;
      const now = performance.now();
      frameCount++;
      
      if (now - lastFpsTime >= 1000) {
        const mem = (performance as any).memory ? Math.round((performance as any).memory.usedJSHeapSize / 1024 / 1024) : 0;
        
        const start = performance.now();
        timeoutId = setTimeout(() => {
          if (cancelled) return;
          const latency = performance.now() - start;
          setMetrics({ memory: mem, fps: frameCount, latency: Number(latency.toFixed(1)) });
          frameCount = 0;
          lastFpsTime = performance.now();
          frameId = requestAnimationFrame(measure);
        }, 0);
      } else {
        frameId = requestAnimationFrame(measure);
      }
    };

    frameId = requestAnimationFrame(measure);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [isSimulating, isPlaying]);

  // Simulation Inputs
  const [origin, setOrigin] = useState('Shanghai (CNSHA)');
  const [destination, setDestination] = useState('Rotterdam (NLRTM)');
  const [priority, setPriority] = useState('Standard');
  const [volatility, setVolatility] = useState('Medium');
  const [cargoReadyDate, setCargoReadyDate] = useState('2023-11-01');
  const [fclVolume, setFclVolume] = useState<number>(5);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  useEffect(() => {
    if (isPlaying) {
      playbackTimerRef.current = setInterval(() => {
        setPlaybackDay(prev => {
          const maxDays = Math.ceil(totalTime || 30);
          if (prev >= maxDays) {
            setIsPlaying(false);
            return maxDays;
          }
          return prev + 1;
        });
      }, 800 / playbackSpeed);
    } else {
      if (playbackTimerRef.current) clearInterval(playbackTimerRef.current);
    }
    return () => {
      if (playbackTimerRef.current) clearInterval(playbackTimerRef.current);
    };
  }, [isPlaying, totalTime, playbackSpeed]);

  const tasks = Object.keys(DURATIONS);

  const bpmnVersions = useWorkspaceStore(state => state.bpmnVersions);
  useEffect(() => {
    if (bpmnVersions && bpmnVersions.length > 0) {
      setCurrentXml(bpmnVersions[0].data ?? bpmnXml);
    } else {
      setCurrentXml(bpmnXml);
    }
  }, [bpmnVersions]);

  useEffect(() => {
    if (!containerRef.current || !currentXml) return;

    if (!viewerRef.current) {
      viewerRef.current = new BpmnViewer({
        container: containerRef.current
      });
    }

    viewerRef.current.importXML(currentXml).then(() => {
      const canvas = viewerRef.current.get('canvas');
      canvas.zoom('fit-viewport');
    }).catch(console.error);

    return () => {
      if (viewerRef.current) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
    };
  }, [currentXml]);

  useHeatmapVisuals(viewerRef, showHeatmap, bottleneckEvents, isSimulating, currentStep);

  const simulateScenario = useCallback(async (params: { origin: string; destination: string; priority: string; volatility: string; fclVolume: number }) => {
    const { destination: d, priority: pr, volatility: v, fclVolume: f } = params;
    
    let avgLeadTime = 28;
    try {
      const samples = await runWorkerSimulation(500, tasks, pr, d, f);
      avgLeadTime = samples.reduce((a, b) => a + b, 0) / samples.length;
    } catch (e) {
      console.error('simulateScenario worker error', e);
    }

    const bottlenecks: { month: string; task: string }[] = [];
    const throughput = MONTHS.map((month, index) => {
      const baseExpected = 1000 + Math.sin(index / 11 * Math.PI) * 500;
      const varianceMult = v === 'Low' ? 100 : v === 'Medium' ? 300 : 600;
      const actualVariance = (Math.random() - 0.3) * varianceMult; 
      const actual = Math.round(baseExpected + actualVariance);
      
      let bottleneckTask: string | undefined = undefined;
      if (actual < baseExpected - 30 && tasks.length > 0) {
        bottleneckTask = tasks[Math.floor(Math.random() * tasks.length)];
        bottlenecks.push({ month, task: bottleneckTask });
      }
      return { month, expected: Math.round(baseExpected), actual, bottleneckTask };
    });

    return {
      leadTime: avgLeadTime,
      throughputData: throughput,
      bottlenecks,
      params
    };
  }, [runWorkerSimulation, tasks]);

  const runMonteCarlo = async () => {
    if (isSimulating) return;
    setIsSimulating(true);

    try {
      const res = await runFclBottleneckMonteCarlo(fclMonteCarloConfig, {
        priority,
        destination,
        fclVolume,
      });

      setMonteCarloResults(res);
      setTotalTime(res.mean);
      setDistributionData(
        res.bins.map((b) => ({
          range: b.range,
          count: b.count,
        }))
      );

      // Map top simulated bottleneck drivers onto BPMN timeline events for cross-view heatmap parity
      const mappedBottlenecks = res.bottleneckBreakdown
        .filter((item) => item.avgContributionDays > 0.1)
        .slice(0, 5)
        .map((item, idx) => ({
          time: Math.round((idx + 1) * (res.mean / 6)),
          task: item.name,
          severity:
            item.avgContributionDays >= 2.5
              ? ('Critical' as const)
              : item.avgContributionDays >= 1.0
              ? ('Warning' as const)
              : ('Moderate' as const),
          durationDays: Number(item.avgDelayWhenTriggered.toFixed(1)),
        }));
      if (mappedBottlenecks.length > 0) {
        setBottleneckEvents(mappedBottlenecks);
      }

      const topDriver = res.bottleneckBreakdown[0];
      setLogs((prev) => [
        ...prev,
        {
          message: `FCL Monte Carlo (${res.samplesCount.toLocaleString()} runs, ${res.distributionModel}): P50 ${res.p50.toFixed(1)}d | P90 ${res.p90.toFixed(1)}d | SLA Breach ${res.riskPercentage.toFixed(1)}%${
            topDriver && topDriver.avgContributionDays > 0
              ? ` | Top bottleneck: ${topDriver.name} (+${topDriver.avgContributionDays.toFixed(1)}d)`
              : ''
          }`,
          time: res.mean,
          type: res.riskPercentage >= 25 ? 'warning' : 'success',
        },
      ]);

      // Persist simulation run through workspaceStore SQLite WASM persistence adapter
      const originCodeMatch = origin.match(/\(([A-Z]{5})\)/);
      const destCodeMatch = destination.match(/\(([A-Z]{5})\)/);
      const derivedTradeLane = `${originCodeMatch?.[1] || 'CNSHA'} → ${destCodeMatch?.[1] || 'NLRTM'}`;
      const derivedCarrier =
        (liveDmnEvaluation?.outputs?.CarrierName as string | undefined) ||
        (liveDmnEvaluation?.outputs?.carrier as string | undefined) ||
        'Maersk';
      const rawEq = (lastLandedCostQuote?.containerSize || '').toUpperCase();
      const derivedEquipment: '20DC' | '40DC' | '40HC' | 'LCL' =
        rawEq === '20DC' || rawEq === '40DC' || rawEq === '40HC'
          ? rawEq
          : fclVolume <= 1
            ? 'LCL'
            : fclVolume <= 6
              ? '20DC'
              : '40HC';

      void useWorkspaceStore
        .getState()
        .recordSimulationRun({
          runType: 'monte_carlo_fcl',
          priority,
          destination,
          fclVolume,
          result: res,
          config: fclMonteCarloConfig,
          carrier: derivedCarrier,
          tradeLane: derivedTradeLane,
          equipmentType: derivedEquipment,
        })
        .catch((sqliteErr) => {
          console.warn('Could not log Monte Carlo run to local SQLite WASM:', sqliteErr);
        });
    } catch (e) {
      console.error(e);
      setLogs((prev) => [
        ...prev,
        { message: 'Monte Carlo bottleneck simulation failed', time: totalTime, type: 'error' },
      ]);
    } finally {
      setIsSimulating(false);
    }
  };

  const runSensitivityAnalysis = async () => {
    if (isSimulating) return;
    setIsSimulating(true);
    await runSimulation(); // Get baseline totalTime

    setTimeout(() => {
      const base = totalTime || 28;
      let res = { parameter: sensitivityParam, baseline: base, low: { val: '' as any, time: 0 }, mid: { val: '' as any, time: 0 }, high: { val: '' as any, time: 0 } };

      if (sensitivityParam === 'congestion') {
        res.low = { val: '1.0x (Smooth)', time: base * 0.85 };
        res.mid = { val: '1.5x (Normal)', time: base };
        res.high = { val: '2.5x (Severe)', time: base * 1.35 };
      } else if (sensitivityParam === 'fuel') {
        res.low = { val: '$600/TEU', time: base * 0.95 };
        res.mid = { val: '$950/TEU', time: base };
        res.high = { val: '$1,450/TEU (Slow Steam)', time: base * 1.15 };
      } else if (sensitivityParam === 'volume') {
        res.low = { val: '10 TEUs', time: base * 0.90 };
        res.mid = { val: '25 TEUs', time: base };
        res.high = { val: '100 TEUs', time: base * 1.25 };
      } else {
        res.low = { val: 'Green Lane (5%)', time: base * 0.80 };
        res.mid = { val: 'Standard (20%)', time: base };
        res.high = { val: 'Strict (75%)', time: base * 1.40 };
      }

      setSensitivityResults(res);
      setIsSimulating(false);
      setLogs(prev => [...prev, { message: `Sensitivity analysis completed for parameter: ${sensitivityParam}`, time: totalTime }]);
    }, 400);
  };

  const runSimulation = async () => {
    if (isSimulating) return;
    setIsSimulating(true);
    setCurrentStep(0);
    setTotalTime(0);
    setLogs([]);
    setDistributionData([]);
    setResourceData([]);
    setThroughputData([]);

    const canvas = viewerRef.current?.get('canvas');
    const elementRegistry = viewerRef.current?.get('elementRegistry');
    
    // Clear previous highlights
    if (canvas && elementRegistry) {
      elementRegistry.getAll().forEach((el: any) => {
        canvas.removeMarker(el.id, 'highlight-node');
        canvas.removeMarker(el.id, 'highlight-node-success');
      });
    }

    // Generate Monte Carlo Distribution (1000 runs) for Histograms via Web Worker
    try {
      const samples = await runWorkerSimulation(1000, tasks, priority, destination, fclVolume);
      
      const min = Math.min(...samples);
      const max = Math.max(...samples);
      const binCount = 10;
      const binSize = (max - min) / binCount || 1;
      
      const bins = Array(binCount).fill(0).map((_, i) => ({
        range: `${(min + i * binSize).toFixed(1)}`,
        count: 0
      }));
      
      samples.forEach(s => {
        let binIndex = Math.floor((s - min) / binSize);
        if (binIndex >= binCount) binIndex = binCount - 1;
        bins[binIndex].count++;
      });
      setDistributionData(bins);
    } catch (e) {
      console.error('Failed to run worker simulation:', e);
    }

    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(currentXml, "text/xml");
    let actors = Array.from(xmlDoc.getElementsByTagName('bpmn:participant')).map(p => p.getAttribute('name')).filter(Boolean) as string[];
    if (actors.length === 0) {
      actors = Array.from(xmlDoc.getElementsByTagName('bpmn:lane')).map(l => l.getAttribute('name')).filter(Boolean) as string[];
    }
    if (actors.length === 0) {
      actors = ['Shipper', 'Forwarder', 'Carrier', 'Customs'];
    }
    
    const newResourceData = actors.map(actor => {
      const isCarrier = actor.toLowerCase().includes('carrier') || actor.toLowerCase().includes('terminal');
      const baseCapacity = isCarrier ? 500 : 100;
      let workloadMult = priority === 'Urgent' ? 1.2 : priority === 'Low' ? 0.8 : 1.0;
      const allocated = Math.min(fclVolume * workloadMult * (Math.random() * 0.5 + 0.5), baseCapacity);
      return {
        actor,
        allocated: Math.round(allocated),
        capacity: baseCapacity
      };
    });
    setResourceData(newResourceData);

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const generatedThroughput = months.map((month, index) => {
      // Create some seasonal trends (higher in summer/fall for freight)
      const baseExpected = 1000 + Math.sin(index / 11 * Math.PI) * 500;
      
      const varianceMult = volatility === 'Low' ? 100 : volatility === 'Medium' ? 300 : 600;
      // Add random variation for actual
      const actualVariance = (Math.random() - 0.3) * varianceMult; 
      const actual = Math.round(baseExpected + actualVariance);
      
      let bottleneckTask: string | undefined = undefined;
      if (actual < baseExpected - 50 && tasks.length > 0) {
        bottleneckTask = tasks[Math.floor(Math.random() * tasks.length)];
      }

      return {
        month,
        expected: Math.round(baseExpected),
        actual,
        bottleneckTask
      };
    });
    setThroughputData(generatedThroughput);

    const generatedEvents: { time: number; task: string; severity: 'Critical' | 'Warning' | 'Moderate'; durationDays: number; }[] = [
      { time: 2, task: tasks[0] || 'Port Departure', severity: 'Warning', durationDays: 3.5 },
      { time: 7, task: tasks[Math.min(2, tasks.length - 1)] || 'Customs Clearance', severity: 'Critical', durationDays: 5.0 },
      { time: 14, task: tasks[Math.min(4, tasks.length - 1)] || 'Vessel Ocean Transit', severity: 'Moderate', durationDays: 4.2 },
      { time: 22, task: tasks[Math.min(6, tasks.length - 1)] || 'Container Stuffing', severity: 'Warning', durationDays: 3.0 }
    ];
    setBottleneckEvents(generatedEvents);

    let accumulatedTime = 0;
    const newLogs: {message: string, time: number, type?: 'info' | 'warning' | 'error' | 'decision' | 'success'}[] = [];
    newLogs.push({ message: `Starting simulation: ${fclVolume}k FCL, ${priority} Priority`, time: 0, type: 'info' });

    // Basic linear simulation based on known task names
    for (let i = 0; i < tasks.length; i++) {
      setCurrentStep(i);
      const taskName = tasks[i];
      
      let modifier = 1.0;
      if (priority === 'Urgent') {
        modifier = 0.7;
        newLogs.push({ message: `Applying urgent routing for ${taskName}`, time: accumulatedTime, type: 'decision' });
      }
      if (priority === 'Low') {
        modifier = 1.3;
      }
      if (taskName === 'Customs Clearance' && destination === 'Rotterdam (NLRTM)') {
        modifier *= 0.8;
        newLogs.push({ message: `Fast-track customs applied (Rotterdam)`, time: accumulatedTime, type: 'decision' });
      }

      let stepTime = DURATIONS[taskName] * modifier;

      // Grouping / Batching logic for FCL shipments
      if (taskName === 'Container Stuffing' || taskName === 'Port Delivery (Gate-in)') {
        const penalty = stepTime * (fclVolume - 1) * 0.15;
        stepTime += penalty; 
        if (penalty > 1) {
          newLogs.push({ message: `Volume bottleneck at ${taskName} (+${penalty.toFixed(1)}d)`, time: accumulatedTime, type: 'warning' });
        }
      }
      
      if (taskName === 'Vessel Departure') {
        // Vessel consolidation & waiting time (batch accumulation)
        const vesselFrequencyDays = 7;
        const consolidationWait = (vesselFrequencyDays / 2) + Math.floor(fclVolume / 10);
        stepTime += consolidationWait;
        
        newLogs.push({ message: `Vessel Batching Wait: +${consolidationWait.toFixed(1)} days`, time: accumulatedTime + consolidationWait, type: 'warning' });
      }

      // Check for bottlenecks to log errors/warnings dynamically
      const bottleneck = generatedEvents.find(b => b.task === taskName);
      if (bottleneck) {
        newLogs.push({ 
          message: `Bottleneck Event (${bottleneck.severity}): ${taskName} delayed by ${bottleneck.durationDays}d`, 
          time: accumulatedTime, 
          type: bottleneck.severity === 'Critical' ? 'error' : 'warning' 
        });
      }

      accumulatedTime += stepTime;
      
      newLogs.push({ message: `Completed: ${taskName}`, time: accumulatedTime, type: 'success' });
      setLogs([...newLogs]);
      setTotalTime(accumulatedTime);

      // Find element in modeler and highlight
      if (elementRegistry && canvas) {
        const elements = elementRegistry.filter((e: any) => e.businessObject.name === taskName);
        if (elements.length > 0) {
          canvas.addMarker(elements[0].id, 'highlight-node');
        }
      }

      await new Promise(r => setTimeout(r, 800 / playbackSpeed)); // Simulate time passing

      if (elementRegistry && canvas) {
        const elements = elementRegistry.filter((e: any) => e.businessObject.name === taskName);
        if (elements.length > 0) {
          canvas.removeMarker(elements[0].id, 'highlight-node');
          canvas.addMarker(elements[0].id, 'highlight-node-success');
        }
      }
    }
    
    setIsSimulating(false);
    setCurrentStep(-1); // Done
    setPlaybackDay(Math.ceil(accumulatedTime));
  };

  const handleApplyRecommendation = useCallback((id: string) => {
    if (id === 'parallel-customs') {
      setVolatility('Low');
    } else if (id === 'express-corridor') {
      setPriority('Normal');
    } else {
      setFclVolume((prev) => Math.max(2, prev - 3));
    }
  }, []);

  const handleRestore = useCallback((snap: any) => {
    setFclVolume(snap.fclVolume);
    setPriority(snap.priority);
    setVolatility(snap.volatility);
    setPlaybackSpeed(snap.playbackSpeed);
    setPlaybackDay(snap.playbackDay);
    setLogs(prev => [...prev, { message: 'Simulation state restored from backup.', time: totalTime, type: 'info' }]);
  }, [totalTime]);

  const resetSimulation = useCallback(() => {
    setIsSimulating(false);
    setCurrentStep(-1);
    setTotalTime(0);
    setPlaybackDay(0);
    setIsPlaying(false);
    setLogs([]);
    setDistributionData([]);
    setResourceData([]);
    setThroughputData([]);
    
    const canvas = viewerRef.current?.get('canvas');
    const elementRegistry = viewerRef.current?.get('elementRegistry');
    if (canvas && elementRegistry) {
      elementRegistry.getAll().forEach((el: any) => {
        canvas.removeMarker(el.id, 'highlight-node');
        canvas.removeMarker(el.id, 'highlight-node-success');
        canvas.removeMarker(el.id, 'highlight-error');
      });
    }
  }, []);

  const handleDataPointClick = useCallback((data: any) => {
    if (data && data.bottleneckTask) {
      const canvas = viewerRef.current?.get('canvas');
      const elementRegistry = viewerRef.current?.get('elementRegistry');
      if (canvas && elementRegistry) {
        // Clear previous
        elementRegistry.getAll().forEach((el: any) => {
          canvas.removeMarker(el.id, 'highlight-error');
        });
        
        const elements = elementRegistry.filter((e: any) => e.businessObject?.name === data.bottleneckTask);
        if (elements.length > 0) {
          canvas.addMarker(elements[0].id, 'highlight-error');
          try {
            // Re-center around the element
            canvas.zoom('fit-viewport', 'auto');
          } catch(e) {}
        }
        
        setLogs(prev => [...prev, { message: `Bottleneck highlighted for ${data.month}: Expected ${data.expected} vs Actual ${data.actual}`, time: totalTime }]);
      }
    }
  }, [totalTime]);

  // Handle DMN decision table outcome synchronization
  const handleApplyDmnOutcomes = useCallback((dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => {
    const updatedParams: string[] = [];

    // Map routing / destination
    const routeVal = String(dmnOutputs.RoutingPath || dmnOutputs['Routing Path'] || '').toLowerCase();
    const destVal = String(dmnInputs.DestinationRegion || dmnInputs['Destination Region'] || '').toLowerCase();
    if (routeVal.includes('pacific') || destVal.includes('america') || destVal.includes('north america')) {
      setDestination('Los Angeles (USLAX)');
      updatedParams.push('Destination -> Los Angeles (USLAX)');
    } else if (routeVal.includes('suez') || destVal.includes('europe')) {
      setDestination('Rotterdam (NLRTM)');
      updatedParams.push('Destination -> Rotterdam (NLRTM)');
    } else if (destVal.includes('asia') || destVal.includes('singapore')) {
      setDestination('Hamburg (DEHAM)');
      updatedParams.push('Destination -> Hamburg (DEHAM)');
    }

    // Map origin
    const originVal = String(dmnInputs.OriginRegion || dmnInputs['Origin Region'] || '').toLowerCase();
    if (originVal.includes('asia') || originVal.includes('china')) {
      setOrigin('Shanghai (CNSHA)');
      updatedParams.push('Origin -> Shanghai (CNSHA)');
    }

    // Map hazardous / priority
    const isHaz = dmnInputs.IsHazardous === true || dmnInputs['Is Hazardous'] === true;
    if (isHaz) {
      setPriority('Urgent');
      setVolatility('High');
      updatedParams.push('Priority -> Urgent (DG Hazmat)');
    } else {
      const containerVal = String(dmnOutputs.ContainerType || dmnOutputs['Container Type'] || '').toLowerCase();
      if (containerVal.includes('reefer') || containerVal.includes('dg') || containerVal.includes('approved')) {
        setPriority('Urgent');
        updatedParams.push('Priority -> Urgent (Specialized Equipment)');
      } else {
        setPriority('Standard');
      }
    }

    // Map volume
    const volVal = Number(dmnInputs.CargoVolumeCBM || dmnInputs['Cargo Volume (CBM)'] || 0);
    if (!isNaN(volVal) && volVal > 0) {
      const computedFcl = Math.max(2, Math.min(50, Math.round(volVal / 10)));
      setFclVolume(computedFcl);
      updatedParams.push(`FCL Volume -> ${computedFcl} containers (${volVal} CBM)`);
    }

    setLogs(prev => [
      ...prev,
      {
        message: `[DMN Live Decision Applied] ${updatedParams.join(' | ') || 'Decision parameters mapped'}`,
        time: totalTime,
        type: 'decision'
      }
    ]);
  }, [totalTime]);

  const handleRunSimulationWithDmn = useCallback(async (dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => {
    handleApplyDmnOutcomes(dmnOutputs, dmnInputs);
    setActiveViewTab('single');
    // Allow state to flush and viewer to become visible before starting simulation
    setTimeout(() => {
      runSimulation();
    }, 150);
  }, [handleApplyDmnOutcomes, runSimulation]);

  const handleDmnEvaluationChange = useCallback(
    (dmnOutputs: Record<string, any>, dmnInputs: Record<string, any>) => {
      setLiveDmnEvaluation({ outputs: dmnOutputs, inputs: dmnInputs });
    },
    []
  );

  const handleApplyFreightRateToSimulation = useCallback(
    (payload: {
      originLabel: string;
      destinationLabel: string;
      containerCount: number;
      containerSize: string;
      totalLandedUsd: number;
      costPerTeuUsd: number;
      transitDays?: number;
    }) => {
      const validOrigins = ['Shanghai (CNSHA)', 'Shenzhen (CNSZX)', 'Singapore (SGSIN)'];
      const validDestinations = ['Rotterdam (NLRTM)', 'Los Angeles (USLAX)', 'Hamburg (DEHAM)'];
      if (validOrigins.includes(payload.originLabel)) setOrigin(payload.originLabel);
      if (validDestinations.includes(payload.destinationLabel)) setDestination(payload.destinationLabel);
      setFclVolume(payload.containerCount);
      setLastLandedCostQuote({
        totalLandedUsd: payload.totalLandedUsd,
        costPerTeuUsd: payload.costPerTeuUsd,
        containerSize: payload.containerSize,
        containerCount: payload.containerCount,
      });
      setLogs((prev) => [
        ...prev,
        {
          message: `[FCL Freight Quote Applied] ${payload.containerCount}×${payload.containerSize} (${payload.originLabel} → ${payload.destinationLabel}) · Landed ${formatUsd(payload.totalLandedUsd)} (${formatUsd(payload.costPerTeuUsd)}/TEU)`,
          time: totalTime,
          type: 'info',
        },
      ]);
    },
    [totalTime]
  );

  return (
    <div className="flex flex-col lg:flex-row w-full h-full bg-gray-50 dark:bg-slate-950 overflow-hidden animate-fade-in">
      <style>{`
        .highlight-node:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #eff6ff !important;
          stroke: #3b82f6 !important;
          stroke-width: 3px !important;
        }
        .highlight-node-success:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #f0fdf4 !important;
          stroke: #22c55e !important;
          stroke-width: 3px !important;
        }
        .highlight-error:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #fef2f2 !important;
          stroke: #ef4444 !important;
          stroke-width: 3px !important;
        }
        .highlight-heatmap-green:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #f0fdf4 !important;
          stroke: #22c55e !important;
          stroke-width: 3px !important;
        }
        .highlight-heatmap-yellow:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #fefce8 !important;
          stroke: #eab308 !important;
          stroke-width: 3px !important;
        }
        .highlight-heatmap-red:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #fef2f2 !important;
          stroke: #ef4444 !important;
          stroke-width: 3px !important;
        }
      `}</style>
      
      <div className="w-full lg:w-80 xl:w-96 max-h-[40vh] lg:max-h-none bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-slate-800 flex flex-col flex-shrink-0 z-10 shadow-sm overflow-y-auto">
        <SimulationNavRail
          activeViewTab={activeViewTab}
          setActiveViewTab={setActiveViewTab}
          opsSubView={opsSubView}
          setOpsSubView={setOpsSubView}
          watchMode={watchMode}
          setWatchMode={setWatchMode}
          onShowMonteCarloConfig={() => setShowMonteCarloConfigPanel(true)}
          onOpenScenarioCompare={() => setIsScenarioCompareOpen(true)}
          onOpenE2eRunner={() => setIsE2eRunnerOpen(true)}
          onOpenEdiExporter={() => {
            setEdiShipment(null);
            setIsEdiExporterOpen(true);
          }}
        />

        <div className="p-5 space-y-4 flex-1">
          {activeViewTab !== 'quotes' && (
            <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/40 rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <DollarSign className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-indigo-950 dark:text-indigo-200 block truncate">
                    Freight Quote Builder & Rate Cards
                  </span>
                  <span className="text-[10px] text-indigo-700 dark:text-indigo-300 block truncate">
                    Multi-carrier FX, Dossier ZIP, Customers &amp; D&amp;D
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveViewTab('quotes')}
                className="px-2.5 py-1 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded transition-colors shrink-0 ml-2 cursor-pointer"
              >
                Quote
              </button>
            </div>
          )}

          {activeViewTab !== 'ops' && (
            <div className="p-3 bg-teal-50/70 dark:bg-teal-950/40 rounded-lg border border-teal-200/80 dark:border-teal-900/70 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-teal-950 dark:text-teal-200 block truncate">
                    Shipments, Playbooks &amp; Load Plan
                  </span>
                  <span className="text-[10px] text-teal-700 dark:text-teal-300 block truncate">
                    SQLite bookings, Suez/Panama &amp; stowage sync
                  </span>
                </div>
              </div>
              <button
                id="sidebar-open-ops-btn"
                type="button"
                onClick={() => setActiveViewTab('ops')}
                className="px-2.5 py-1 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded transition-colors shrink-0 ml-2 cursor-pointer"
              >
                Open
              </button>
            </div>
          )}

          {activeViewTab === 'decision' && (
            <div className="p-3.5 bg-gradient-to-br from-indigo-50 to-blue-50/50 rounded-lg border border-indigo-200 text-xs text-indigo-950 space-y-2.5 shadow-2xs">
              <div className="font-bold flex items-center gap-1.5 text-indigo-950">
                <Cpu className="w-4 h-4 text-indigo-600" />
                <span>Process Synchronization</span>
              </div>
              <p className="text-[11px] text-indigo-800 leading-relaxed">
                Inputs and outcomes evaluated in the central DMN matrix can directly update baseline simulation variables (Routing Path, Equipment, Volume, and DG Priority).
              </p>
              <button
                id="sidebar-back-to-single-btn"
                type="button"
                onClick={() => setActiveViewTab('single')}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold text-xs shadow-2xs transition-colors flex items-center justify-center gap-1.5"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Return to Process Simulation</span>
              </button>
            </div>
          )}

          {activeViewTab === 'comparison' && (
            <div className="p-3 bg-indigo-50/60 rounded-lg border border-indigo-100 text-xs text-indigo-900 font-semibold mb-2">
              📌 Configure Run A (Baseline) and Run B (Scenario) parameters below.
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> {activeViewTab === 'comparison' ? 'Run A Origin' : 'Origin'}
            </label>
            <select 
              value={origin} 
              onChange={e => setOrigin(e.target.value)}
              className="w-full text-sm border border-gray-300 rounded p-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              disabled={isSimulating}
            >
              <option>Shanghai (CNSHA)</option>
              <option>Shenzhen (CNSZX)</option>
              <option>Singapore (SGSIN)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> {activeViewTab === 'comparison' ? 'Run A Destination' : 'Destination'}
            </label>
            <select 
              value={destination} 
              onChange={e => setDestination(e.target.value)}
              className="w-full text-sm border border-gray-300 rounded p-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              disabled={isSimulating}
            >
              <option>Rotterdam (NLRTM)</option>
              <option>Los Angeles (USLAX)</option>
              <option>Hamburg (DEHAM)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5" /> {activeViewTab === 'comparison' ? 'Run A Priority' : 'Priority Level'}
            </label>
            <select 
              value={priority} 
              onChange={e => setPriority(e.target.value)}
              className="w-full text-sm border border-gray-300 rounded p-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              disabled={isSimulating}
            >
              <option>Urgent</option>
              <option>Standard</option>
              <option>Low</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5" /> {activeViewTab === 'comparison' ? 'Run A FCL Volume (TEUs)' : 'FCL Volume (Batch Size)'}
            </label>
            <input 
              type="number"
              min="1"
              max="500"
              value={fclVolume} 
              onChange={e => setFclVolume(parseInt(e.target.value) || 1)}
              className="w-full text-sm border border-gray-300 rounded p-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              disabled={isSimulating}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> {activeViewTab === 'comparison' ? 'Run A Volatility' : 'Stochastic Variance'}
            </label>
            <select 
              value={volatility} 
              onChange={e => setVolatility(e.target.value)}
              className="w-full text-sm border border-gray-300 rounded p-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              disabled={isSimulating}
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </div>

          {/* Run B Inputs when Comparison mode is active */}
          {activeViewTab === 'comparison' && (
            <div className="pt-4 mt-4 border-t-2 border-dashed border-indigo-200 space-y-4">
              <div className="text-xs font-bold text-indigo-800 uppercase tracking-wider flex items-center gap-1.5">
                <GitCompare className="w-4 h-4 text-indigo-600" /> Run B (Scenario) Inputs
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Run B Destination</label>
                <select 
                  value={destinationB} 
                  onChange={e => setDestinationB(e.target.value)}
                  className="w-full text-sm border border-indigo-200 rounded p-2 bg-indigo-50/30 focus:outline-none"
                  disabled={isSimulating}
                >
                  <option>Rotterdam (NLRTM)</option>
                  <option>Los Angeles (USLAX)</option>
                  <option>Hamburg (DEHAM)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Run B Priority</label>
                <select 
                  value={priorityB} 
                  onChange={e => setPriorityB(e.target.value)}
                  className="w-full text-sm border border-indigo-200 rounded p-2 bg-indigo-50/30 focus:outline-none"
                  disabled={isSimulating}
                >
                  <option>Urgent</option>
                  <option>Standard</option>
                  <option>Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Run B FCL Volume</label>
                <input 
                  type="number"
                  min="1"
                  max="500"
                  value={fclVolumeB} 
                  onChange={e => setFclVolumeB(parseInt(e.target.value) || 1)}
                  className="w-full text-sm border border-indigo-200 rounded p-2 bg-indigo-50/30 focus:outline-none"
                  disabled={isSimulating}
                />
              </div>
            </div>
          )}

          {activeViewTab === 'montecarlo' && (
            <div className="pt-4 mt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  <span>FCL Bottleneck Parameters</span>
                </span>
                <button
                  id="sidebar-toggle-mc-panel-btn"
                  type="button"
                  onClick={() => setShowMonteCarloConfigPanel((prev) => !prev)}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  {showMonteCarloConfigPanel ? 'View Process Map' : 'Open Config Panel'}
                </button>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-xs text-slate-600 tabular-nums">
                <div className="flex justify-between">
                  <span>Active Profile</span>
                  <span className="font-semibold text-slate-900">
                    {FCL_SCENARIO_PRESETS.find((p) => p.id === fclMonteCarloConfig.presetId)?.name ||
                      'Custom Profile'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Enabled Bottlenecks</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {fclMonteCarloConfig.bottlenecks.filter((b) => b.enabled).length} /{' '}
                    {fclMonteCarloConfig.bottlenecks.length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Iterations · Curve</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {fclMonteCarloConfig.iterations.toLocaleString()} · {fclMonteCarloConfig.distributionModel}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>SLA Threshold</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {fclMonteCarloConfig.slaTargetDays} days
                  </span>
                </div>
              </div>
            </div>
          )}
          
          {activeViewTab === 'sensitivity' && (
            <div className="pt-4 mt-4 border-t-2 border-dashed border-purple-200 space-y-4">
              <div className="text-xs font-bold text-purple-900 uppercase tracking-wider flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-purple-600" /> Sensitivity Parameters
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Select Parameter to Analyze</label>
                <select 
                  value={sensitivityParam} 
                  onChange={e => setSensitivityParam(e.target.value as any)}
                  className="w-full text-sm border border-purple-200 rounded p-2 bg-purple-50/30 focus:outline-none"
                  disabled={isSimulating}
                >
                  <option value="congestion">Port Congestion Factor</option>
                  <option value="fuel">Fuel Costs & Slow Steaming</option>
                  <option value="volume">FCL Batch Volume</option>
                  <option value="customs">Customs Inspection Rate</option>
                </select>
              </div>
              <div className="text-[11px] text-purple-800 bg-purple-50 p-2.5 rounded border border-purple-100">
                💡 Toggling this parameter models low, medium, and high variations to observe isolated impacts on total transit time.
              </div>
            </div>
          )}
          
          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Playback Speed
            </label>
            <div className="flex items-center gap-3">
              <input 
                type="range"
                min="0.5"
                max="5"
                step="0.5"
                value={playbackSpeed}
                onChange={e => setPlaybackSpeed(parseFloat(e.target.value))}
                className="w-full accent-blue-600"
                disabled={isSimulating}
              />
              <span className="text-sm font-bold text-gray-700 w-8">{playbackSpeed}x</span>
            </div>
          </div>
          <div className="pt-4 border-t border-gray-100">
            <div className="flex gap-2">
              <button
                onClick={activeViewTab === 'comparison' ? async () => {
                  await runSimulation();
                  const resB = await simulateScenario({
                    origin,
                    destination: destinationB,
                    priority: priorityB,
                    volatility,
                    fclVolume: fclVolumeB
                  });
                  setRunBResults(resB);
                } : activeViewTab === 'montecarlo' ? runMonteCarlo : activeViewTab === 'sensitivity' ? runSensitivityAnalysis : runSimulation}
                disabled={isSimulating}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded text-sm font-semibold transition-colors ${
                  isSimulating ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                }`}
              >
                {isSimulating ? <Activity className="w-4 h-4 animate-pulse" /> : activeViewTab === 'comparison' ? <GitCompare className="w-4 h-4" /> : activeViewTab === 'montecarlo' ? <TrendingUp className="w-4 h-4" /> : activeViewTab === 'sensitivity' ? <Gauge className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {isSimulating ? 'Simulating...' : activeViewTab === 'comparison' ? 'Run Comparison' : activeViewTab === 'montecarlo' ? 'Run Monte Carlo' : activeViewTab === 'sensitivity' ? 'Run Sensitivity' : 'Run Simulation'}
              </button>
              <button
                onClick={() => { resetSimulation(); setRunBResults(null); setMonteCarloResults(null); setSensitivityResults(null); }}
                disabled={isSimulating && currentStep !== -1}
                className="px-3 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded transition-colors border border-gray-200"
                title="Reset"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="pt-4 space-y-3">
            <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-semibold text-blue-800 uppercase tracking-wider">
                  {activeViewTab === 'comparison' ? 'Run A Lead Time' : activeViewTab === 'montecarlo' ? 'Deterministic Baseline' : activeViewTab === 'sensitivity' ? 'Baseline Transit Time' : 'Est. Lead Time'}
                </span>
                <Clock className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-3xl font-bold text-blue-900">
                {totalTime > 0 ? totalTime.toFixed(1) : '--'} <span className="text-sm font-medium text-blue-700">Days</span>
              </div>
            </div>

            <RecoveryManager
              fclVolume={fclVolume}
              priority={priority}
              volatility={volatility}
              playbackSpeed={playbackSpeed}
              playbackDay={playbackDay}
              onRestore={handleRestore}
            />

            <SimulationScenarioManager
              fclVolume={fclVolume}
              priority={priority}
              volatility={volatility}
              playbackSpeed={playbackSpeed}
              onLoadScenario={(scenario: SimulationScenario) => {
                setFclVolume(scenario.fclVolume);
                setPriority(scenario.priority);
                setVolatility(scenario.volatility);
                setPlaybackSpeed(scenario.playbackSpeed);
              }}
            />

            <SimulationKPISidebar
              totalTime={totalTime}
              fclVolume={fclVolume}
              priority={priority}
              volatility={volatility}
              metrics={metrics}
            />

            <SimulationPlaybackControl
              totalTime={totalTime}
              playbackDay={playbackDay}
              isPlaying={isPlaying}
              onTogglePlay={() => setIsPlaying(!isPlaying)}
              onDayChange={(day) => {
                setIsPlaying(false);
                setPlaybackDay(day);
              }}
            />

            <AISuggestionEngine
              totalTime={totalTime}
              fclVolume={fclVolume}
              volatility={volatility}
              priority={priority}
              onApplyRecommendation={handleApplyRecommendation}
            />

            {/* Sensitivity Analysis Results Panel */}
            {activeViewTab === 'sensitivity' && sensitivityResults && (
              <SensitivityResultsPanel sensitivityResults={sensitivityResults} />
            )}

            {/* Monte Carlo Results Panel */}
            {activeViewTab === 'montecarlo' && monteCarloResults && (
              <MonteCarloResultsPanel monteCarloResults={monteCarloResults} />
            )}

            {/* Side-by-Side Comparison Results Panel */}
            {activeViewTab === 'comparison' && runBResults && (
              <ComparisonResultsPanel runBResults={runBResults} totalTime={totalTime} />
            )}
            
            <Suspense fallback={<div className="h-48 flex items-center justify-center text-slate-400 text-xs">Loading chart...</div>}>
              {distributionData.length > 0 && !isSimulating && (
                <LeadTimeDistributionChart data={distributionData} />
              )}
              {resourceData.length > 0 && !isSimulating && (
                <ResourceAllocationChart data={resourceData} />
              )}
              {throughputData.length > 0 && !isSimulating && (
                <ThroughputChart data={throughputData} onDataPointClick={handleDataPointClick} />
              )}
              {bottleneckEvents.length > 0 && !isSimulating && (
                <BottleneckTimelineChart events={bottleneckEvents} />
              )}
            </Suspense>
          </div>
        </div>
      </div>

      <div className="flex-1 relative flex flex-col min-w-0 bg-white dark:bg-slate-950">
        {activeViewTab === 'runner' ? (
          <FormDmnBpmnRunner
            onBackToProcess={() => setActiveViewTab('single')}
            onApplyDecisionToSimulation={(payload) => {
              if (payload.polCode) {
                const matchOrigin = ['Shanghai (CNSHA)', 'Shenzhen (CNSZX)', 'Singapore (SGSIN)'].find((o) =>
                  o.includes(payload.polCode!)
                );
                if (matchOrigin) setOrigin(matchOrigin);
              }
              if (payload.podCode) {
                const matchDest = ['Rotterdam (NLRTM)', 'Los Angeles (USLAX)', 'Hamburg (DEHAM)'].find((d) =>
                  d.includes(payload.podCode!)
                );
                if (matchDest) setDestination(matchDest);
              }
              if (payload.totalLandedUsd) {
                setLastLandedCostQuote({
                  totalLandedUsd: payload.totalLandedUsd,
                  costPerTeuUsd: payload.totalLandedUsd / 2,
                  containerSize: payload.containerType || '40HC',
                  containerCount: 1,
                });
              }
            }}
          />
        ) : null}

        {activeViewTab === 'quotes' ? (
          <div className="flex-1 p-6 overflow-y-auto bg-slate-50/70 dark:bg-gray-950 animate-fade-in">
            <div className="max-w-6xl mx-auto">
              <FreightQuoteBuilderPanel
                onNavigateToShipments={() => {
                  setOpsSubView('shipments');
                  setActiveViewTab('ops');
                }}
              />
            </div>
          </div>
        ) : null}

        {activeViewTab === 'ops' ? (
          <div className="flex-1 p-3 sm:p-6 overflow-y-auto bg-slate-50/70 dark:bg-slate-950 animate-fade-in">
            <div className="max-w-6xl mx-auto space-y-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Compass className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>Freight Operations Hub</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Bookings, RFQ tenders, sailing schedules, CFS cutoffs, claims, playbooks, D&amp;D, HS duties, routing, and stowage.
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md text-xs font-semibold overflow-x-auto max-w-full">
                  {OPS_SUB_VIEW_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOpsSubView(item.id)}
                      className={`px-3 py-1.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                        opsSubView === item.id
                          ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {opsSubView === 'shipments' && (
                <ActiveShipmentsPipelinePanel
                  onExportEdi={(shipment) => {
                    setEdiShipment(shipment);
                    setIsEdiExporterOpen(true);
                  }}
                />
              )}
              {opsSubView === 'rfq' && <RfqTenderBidMatrixPanel />}
              {opsSubView === 'schedule' && <VesselScheduleCalendarPanel />}
              {opsSubView === 'cfs' && <CfsConsolidationSchedulerPanel />}
              {opsSubView === 'claims' && <FreightExceptionsClaimsPanel />}
              {opsSubView === 'playbooks' && (
                <DisruptionPlaybooksPanel
                  onAppliedToQuote={() => {
                    // user can jump directly to Quotes to review synced buffer & surcharge
                  }}
                />
              )}
              {opsSubView === 'calculators' && <FreightOpsCalculatorsPanel />}
              {opsSubView === 'hs_customs' && <CustomsHsCodeEstimatorPanel />}
              {opsSubView === 'route' && <MaritimeRouteMap />}
              {opsSubView === 'load' && <ContainerLoadPlanner />}
            </div>
          </div>
        ) : null}

        {activeViewTab === 'decision' ? (
          <div className="flex-1 p-6 overflow-y-auto bg-gray-50/60 dark:bg-slate-950 animate-fade-in">
            <div className="max-w-6xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-gray-200 dark:border-slate-800 shadow-2xs">
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
                    <Cpu className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    <span>DMN Decision Table Evaluator</span>
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    Live FEEL decision execution powered by your modeled DMN tables. Input business variables to observe real-time rule outcomes and forward results to the process simulation.
                  </p>
                </div>
                <button
                  id="return-to-process-simulation-btn"
                  type="button"
                  onClick={() => setActiveViewTab('single')}
                  className="px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Back to Process View</span>
                </button>
              </div>

              <SimulationDmnEvaluator
                onApplyToSimulation={handleApplyDmnOutcomes}
                onRunSimulationWithDmn={handleRunSimulationWithDmn}
                onEvaluationChange={handleDmnEvaluationChange}
                className="w-full"
              />

              <FclFreightRateWidget
                dmnEvaluatedOutputs={liveDmnEvaluation?.outputs}
                dmnEvaluatedInputs={liveDmnEvaluation?.inputs}
                monteCarloResult={monteCarloResults}
                monteCarloConfig={fclMonteCarloConfig}
                onRunMonteCarlo={runMonteCarlo}
                isSimulatingMonteCarlo={isSimulating}
                initialOrigin={origin}
                initialDestination={destination}
                initialContainerCount={fclVolume}
                onApplyToSimulation={handleApplyFreightRateToSimulation}
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {activeViewTab === 'rates' ? (
          <div className="flex-1 p-6 overflow-y-auto bg-slate-50/70 dark:bg-slate-950 animate-fade-in">
            <div className="max-w-6xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Ship className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <span>FCL Ocean Landed Cost Modeling</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Compute all-in ocean freight costs using live DMN carrier base rates, container size multipliers, VLSFO bunker adjustments, and port charges.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveViewTab('decision')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Open DMN Table</span>
                  </button>
                  <button
                    id="rates-return-to-process-btn"
                    type="button"
                    onClick={() => setActiveViewTab('single')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Back to Process View</span>
                  </button>
                </div>
              </div>

              <FclFreightRateWidget
                dmnEvaluatedOutputs={liveDmnEvaluation?.outputs}
                dmnEvaluatedInputs={liveDmnEvaluation?.inputs}
                monteCarloResult={monteCarloResults}
                monteCarloConfig={fclMonteCarloConfig}
                onRunMonteCarlo={runMonteCarlo}
                isSimulatingMonteCarlo={isSimulating}
                initialOrigin={origin}
                initialDestination={destination}
                initialContainerCount={fclVolume}
                onApplyToSimulation={handleApplyFreightRateToSimulation}
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {activeViewTab === 'montecarlo' && showMonteCarloConfigPanel ? (
          <MonteCarloBottleneckPanel
            config={fclMonteCarloConfig}
            onChangeConfig={handleUpdateFclMonteCarloConfig}
            results={monteCarloResults}
            isSimulating={isSimulating}
            onRunSimulation={runMonteCarlo}
            onBackToProcessMap={() => setShowMonteCarloConfigPanel(false)}
            origin={origin}
            destination={destination}
            fclVolume={fclVolume}
            priority={priority}
          />
        ) : null}

        {/* BPMN Container - preserved to retain viewer instance & zoom */}
        <div
          className={`w-full h-full flex flex-col ${
            activeViewTab === 'runner' ||
            activeViewTab === 'quotes' ||
            activeViewTab === 'ops' ||
            activeViewTab === 'decision' ||
            activeViewTab === 'rates' ||
            (activeViewTab === 'montecarlo' && showMonteCarloConfigPanel)
              ? 'hidden'
              : 'flex'
          }`}
        >
          {/* Performance Dashboard Overlay */}
          <div className="absolute top-4 right-4 z-50 bg-white/90 dark:bg-slate-900/90 backdrop-blur border border-gray-200 dark:border-slate-700 shadow-sm rounded-lg p-3 w-56 animate-fade-in pointer-events-none">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-gray-100 dark:border-slate-800">
              <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-bold text-gray-800 dark:text-slate-100 uppercase tracking-wider">Engine Metrics</span>
            </div>
            <div className="space-y-3 text-xs font-medium text-gray-600 dark:text-slate-400">
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-1.5"><Gauge className="w-3.5 h-3.5 text-green-500" /> FPS</span>
                <span className="text-gray-900 dark:text-slate-100 font-bold tabular-nums">{metrics.fps}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-yellow-500" /> Latency</span>
                <span className="text-gray-900 dark:text-slate-100 font-bold tabular-nums">{metrics.latency}ms</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-1.5"><Activity className="w-3.5 h-3.5 text-purple-500" /> Memory</span>
                <span className="text-gray-900 dark:text-slate-100 font-bold tabular-nums">{metrics.memory > 0 ? `${metrics.memory} MB` : 'N/A'}</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-gray-100 dark:border-slate-800 space-y-2 pointer-events-auto">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" /> Heatmap
                </span>
                <button 
                  onClick={() => setShowHeatmap(!showHeatmap)}
                  className={`px-2 py-1 rounded text-[10px] font-bold transition-colors cursor-pointer ${showHeatmap ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'}`}
                >
                  {showHeatmap ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-gray-800 dark:text-slate-200 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Model KPIs
                </span>
                <button 
                  onClick={() => setShowKpiOverlay(!showKpiOverlay)}
                  className={`px-2 py-1 rounded text-[10px] font-bold transition-colors cursor-pointer ${showKpiOverlay ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'}`}
                >
                  {showKpiOverlay ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          {/* Active BPMN Model Process KPI Overlay */}
          {showKpiOverlay && (
            <BpmnModelKpiOverlay
              currentXml={currentXml}
              viewerRef={viewerRef}
              fclVolume={fclVolume}
              priority={priority}
              volatility={volatility}
              totalTime={totalTime}
              isSimulating={isSimulating}
            />
          )}

          <ErrorBoundary>
            <div ref={containerRef} className="w-full h-full" />
          </ErrorBoundary>

          <SimulationLogsPanel logs={logs} isSimulating={isSimulating} />
          <SimulationAlertSystem 
            totalTime={totalTime}
            throughputData={throughputData}
            isSimulating={isSimulating}
          />
        </div>
      </div>

      <QuoteScenarioComparisonModal
        isOpen={isScenarioCompareOpen}
        onClose={() => setIsScenarioCompareOpen(false)}
      />
      <EndToEndScenarioRunnerModal
        isOpen={isE2eRunnerOpen}
        onClose={() => setIsE2eRunnerOpen(false)}
      />
      <EdiXmlExporterModal
        isOpen={isEdiExporterOpen}
        onClose={() => setIsEdiExporterOpen(false)}
        initialShipment={ediShipment}
      />
    </div>
  );
}
