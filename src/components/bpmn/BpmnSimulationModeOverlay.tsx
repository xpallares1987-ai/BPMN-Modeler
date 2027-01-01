import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Table2,
  ListChecks,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml } from '../../data/schemas';
import { generatePresetFromRule } from '../../lib/dmn/dmnEvaluator';
import {
  BpmnSimulationPayload,
  DEFAULT_SIMULATION_PAYLOAD,
  DmnTableSourceOption,
  resolveAvailableDmnTables,
  runBpmnStepSimulation,
  SIMULATION_PRESETS,
} from '../../lib/bpmnStepSimulator';

interface BpmnSimulationModeOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

type InspectorTab = 'inputs' | 'dmn' | 'trace';

const SIM_MARKERS = [
  'sim-node-active',
  'sim-node-completed',
  'sim-node-warning',
  'sim-node-error',
  'sim-node-skipped',
  'sim-flow-active',
  'sim-flow-completed',
  'sim-flow-skipped',
] as const;

const COMMON_PORTS_POL = ['CNSHA', 'DEHAM', 'SGSIN', 'CNYTN', 'KRPUS', 'USLAX'];
const COMMON_PORTS_POD = ['ESBCN', 'USNYC', 'NLRTM', 'DEHAM', 'JPYOK', 'GBFXT'];
const CONTAINER_OPTIONS = ['20DC', '40DC', '40HC', '40RF', '45HC'];
const INCOTERM_OPTIONS = ['FOB', 'CIF', 'EXW', 'FCA', 'CFR', 'DDP'];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateSampleGsid(pol: string): string {
  const port = (pol || 'CNSHA').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'CNSHA';
  const seq = String(Math.floor(1000 + Math.random() * 9000));
  return `GSID-2026-${port}-${seq}`;
}

export default function BpmnSimulationModeOverlay({
  isOpen,
  onClose,
  modeler,
}: BpmnSimulationModeOverlayProps) {
  const dmnVersions = useWorkspaceStore((state) => state.dmnVersions);

  const [activeTab, setActiveTab] = useState<InspectorTab>('inputs');
  const [payload, setPayload] = useState<BpmnSimulationPayload>(DEFAULT_SIMULATION_PAYLOAD);
  const [activePresetId, setActivePresetId] = useState<string>('cnsha-esbcn-40hc');

  const [currentBpmnXml, setCurrentBpmnXml] = useState<string>('');
  const [dmnOptions, setDmnOptions] = useState<DmnTableSourceOption[]>([]);
  const [selectedDmnOptionId, setSelectedDmnOptionId] = useState<string>('');
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);

  // Playback state
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.5 | 1 | 2>(1);
  const [autoSwitchToDmnOnRuleTask, setAutoSwitchToDmnOnRuleTask] = useState<boolean>(true);
  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load live BPMN XML from active modeler + live DMN tables from workspace
  const syncModels = useCallback(async () => {
    setIsRefreshingModels(true);
    try {
      let xml = defaultBpmnXml;
      if (modeler && typeof modeler.saveXML === 'function') {
        try {
          const res = await modeler.saveXML({ format: false });
          if (res?.xml && res.xml.trim().length > 0) {
            xml = res.xml;
          }
        } catch {
          // fallback to defaultBpmnXml
        }
      }
      setCurrentBpmnXml(xml);

      const resolvedDmn = await resolveActiveModelContent('dmn', dmnVersions, defaultDmnXml);
      const options = resolveAvailableDmnTables(resolvedDmn.content);
      setDmnOptions(options);
      setSelectedDmnOptionId((prev) => {
        if (prev && options.some((o) => o.id === prev)) return prev;
        return options[0]?.id || '';
      });
    } finally {
      setIsRefreshingModels(false);
    }
  }, [modeler, dmnVersions]);

  useEffect(() => {
    if (!isOpen) return;
    syncModels();
  }, [isOpen, syncModels]);

  // Keep in sync if user edits BPMN while Simulation Mode is open
  useEffect(() => {
    if (!isOpen || !modeler) return;
    const eventBus = modeler.get?.('eventBus');
    if (!eventBus) return;
    const onChanged = () => {
      syncModels();
    };
    eventBus.on('commandStack.changed', onChanged);
    eventBus.on('import.done', onChanged);
    return () => {
      eventBus.off('commandStack.changed', onChanged);
      eventBus.off('import.done', onChanged);
    };
  }, [isOpen, modeler, syncModels]);

  const activeDmnOption = useMemo(
    () => dmnOptions.find((o) => o.id === selectedDmnOptionId) || dmnOptions[0] || null,
    [dmnOptions, selectedDmnOptionId]
  );

  // Deterministic simulation trace computed live whenever BPMN, DMN table, or payload changes
  const trace = useMemo(() => {
    if (!currentBpmnXml) return null;
    return runBpmnStepSimulation(currentBpmnXml, activeDmnOption?.table ?? null, payload);
  }, [currentBpmnXml, activeDmnOption, payload]);

  const totalSteps = trace?.steps.length ?? 0;

  // Clamp step index when diagram changes
  useEffect(() => {
    if (totalSteps === 0) {
      setCurrentStepIndex(0);
    } else if (currentStepIndex >= totalSteps) {
      setCurrentStepIndex(totalSteps - 1);
    }
  }, [totalSteps, currentStepIndex]);

  const activeStep = trace && totalSteps > 0 ? trace.steps[currentStepIndex] ?? trace.steps[0] : null;

  // Auto-open the DMN Table tab when stepping onto the Carrier Selection business rule task
  useEffect(() => {
    if (!isOpen || !activeStep || !autoSwitchToDmnOnRuleTask) return;
    if (activeStep.triggersDmn && activeTab !== 'dmn') {
      setActiveTab('dmn');
    }
  }, [isOpen, activeStep?.stepIndex, activeStep?.triggersDmn, autoSwitchToDmnOnRuleTask]);

  // Auto-playback timer
  useEffect(() => {
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (!isOpen || !isPlaying || totalSteps === 0) return;

    if (currentStepIndex >= totalSteps - 1) {
      setIsPlaying(false);
      return;
    }

    const delayMs = Math.round(1450 / playbackSpeed);
    playbackTimerRef.current = setTimeout(() => {
      setCurrentStepIndex((prev) => Math.min(prev + 1, totalSteps - 1));
    }, delayMs);

    return () => {
      if (playbackTimerRef.current) {
        clearTimeout(playbackTimerRef.current);
        playbackTimerRef.current = null;
      }
    };
  }, [isOpen, isPlaying, currentStepIndex, totalSteps, playbackSpeed]);

  // Helper to clear all simulation markers & overlays from bpmn-js canvas
  const clearCanvasVisuals = useCallback(() => {
    if (!modeler) return;
    try {
      const canvas = modeler.get?.('canvas');
      const elementRegistry = modeler.get?.('elementRegistry');
      const overlays = modeler.get?.('overlays');

      if (overlays) {
        overlays.remove({ type: 'bpmn-step-sim' });
      }
      if (canvas && elementRegistry) {
        elementRegistry.getAll().forEach((el: any) => {
          SIM_MARKERS.forEach((marker) => {
            try {
              canvas.removeMarker(el.id, marker);
            } catch {
              // ignore
            }
          });
        });
      }
    } catch {
      // ignore if modeler was destroyed
    }
  }, [modeler]);

  // Apply live step-by-step markers, badges, and viewport focus to the BPMN canvas
  useEffect(() => {
    if (!isOpen || !modeler || !trace) {
      clearCanvasVisuals();
      return;
    }

    clearCanvasVisuals();

    try {
      const canvas = modeler.get?.('canvas');
      const elementRegistry = modeler.get?.('elementRegistry');
      const overlays = modeler.get?.('overlays');
      if (!canvas || !elementRegistry) return;

      const addSafeMarker = (id: string | undefined, marker: string) => {
        if (!id || !elementRegistry.get(id)) return;
        try {
          canvas.addMarker(id, marker);
        } catch {
          // ignore
        }
      };

      // Dim skipped nodes and flows
      trace.skippedNodeIds.forEach((id) => addSafeMarker(id, 'sim-node-skipped'));
      trace.skippedFlowIds.forEach((id) => addSafeMarker(id, 'sim-flow-skipped'));

      // Highlight completed steps up to currentStepIndex - 1
      for (let i = 0; i < currentStepIndex && i < trace.steps.length; i++) {
        const st = trace.steps[i];
        if (st.incomingFlowId) {
          addSafeMarker(st.incomingFlowId, 'sim-flow-completed');
        }
        if (st.status === 'error') {
          addSafeMarker(st.node.id, 'sim-node-error');
        } else if (st.status === 'warning') {
          addSafeMarker(st.node.id, 'sim-node-warning');
        } else {
          addSafeMarker(st.node.id, 'sim-node-completed');
        }

        // Attach compact outcome badge on key completed tasks (GSID & DMN Carrier)
        if (overlays && elementRegistry.get(st.node.id) && (st.triggersDmn || st.triggersGsidValidation)) {
          const badgeTone =
            st.status === 'error'
              ? 'background:#dc2626;color:#fff;'
              : st.status === 'warning'
              ? 'background:#d97706;color:#fff;'
              : 'background:#059669;color:#fff;';
          try {
            overlays.add(st.node.id, 'bpmn-step-sim', {
              position: { top: -12, right: 0 },
              html: `<div style="${badgeTone}font-size:10px;font-weight:600;padding:2px 6px;border-radius:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.18);transform:translateX(15%);pointer-events:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(st.canvasBadge)}</div>`,
            });
          } catch {
            // ignore
          }
        }
      }

      // Highlight active step
      const active = trace.steps[currentStepIndex];
      if (active) {
        if (active.incomingFlowId) {
          addSafeMarker(active.incomingFlowId, 'sim-flow-active');
        }
        addSafeMarker(active.node.id, 'sim-node-active');
        if (active.status === 'error') {
          addSafeMarker(active.node.id, 'sim-node-error');
        } else if (active.status === 'warning') {
          addSafeMarker(active.node.id, 'sim-node-warning');
        }

        const activeEl = elementRegistry.get(active.node.id);
        if (activeEl) {
          if (overlays) {
            const activeBg =
              active.status === 'error'
                ? '#dc2626'
                : active.status === 'warning'
                ? '#d97706'
                : '#0284c7';
            try {
              overlays.add(active.node.id, 'bpmn-step-sim', {
                position: { top: -24, left: 0 },
                html: `<div style="background:${activeBg};color:#fff;font-size:10px;font-weight:700;padding:2px 8px;border-radius:4px;white-space:nowrap;box-shadow:0 4px 12px rgba(2,132,199,0.35);pointer-events:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">STEP ${active.stepIndex + 1} · ${escapeHtml(active.canvasBadge)}</div>`,
              });
            } catch {
              // ignore
            }
          }

          // Smoothly ensure active node is visible inside the left viewport
          try {
            if (typeof canvas.scrollToElement === 'function') {
              canvas.scrollToElement(activeEl, { top: 90, right: 470, bottom: 90, left: 90 });
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      console.warn('[BpmnSimulationModeOverlay] Failed applying canvas highlights:', err);
    }

    return () => {
      clearCanvasVisuals();
    };
  }, [isOpen, modeler, trace, currentStepIndex, clearCanvasVisuals]);

  // Clicking a BPMN shape while Simulation Mode is active jumps directly to that step
  useEffect(() => {
    if (!isOpen || !modeler || !trace) return;
    const eventBus = modeler.get?.('eventBus');
    if (!eventBus) return;

    const handleElementClick = (ev: any) => {
      const clickedId = ev?.element?.id;
      if (!clickedId) return;
      const idx = trace.steps.findIndex((s) => s.node.id === clickedId);
      if (idx >= 0) {
        setIsPlaying(false);
        setCurrentStepIndex(idx);
      }
    };

    eventBus.on('element.click', handleElementClick);
    return () => {
      eventBus.off('element.click', handleElementClick);
    };
  }, [isOpen, modeler, trace]);

  const handleClose = useCallback(() => {
    setIsPlaying(false);
    clearCanvasVisuals();
    onClose();
  }, [clearCanvasVisuals, onClose]);

  const handlePlayToggle = () => {
    if (totalSteps === 0) return;
    if (!isPlaying && currentStepIndex >= totalSteps - 1) {
      setCurrentStepIndex(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  };

  const handleStepBack = () => {
    setIsPlaying(false);
    setCurrentStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleStepForward = () => {
    setIsPlaying(false);
    setCurrentStepIndex((prev) => Math.min(Math.max(0, totalSteps - 1), prev + 1));
  };

  const handleReset = () => {
    setIsPlaying(false);
    setCurrentStepIndex(0);
  };

  const applyPreset = (presetId: string) => {
    const preset = SIMULATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setPayload({ ...preset.payload, customInputs: { ...preset.payload.customInputs } });
    setIsPlaying(false);
  };

  const applyDmnRuleAsInput = (ruleIdx: number) => {
    if (!activeDmnOption) return;
    const presetMap = generatePresetFromRule(activeDmnOption.table, ruleIdx);
    const next: BpmnSimulationPayload = {
      ...payload,
      customInputs: { ...payload.customInputs },
    };

    activeDmnOption.table.inputs.forEach((inp) => {
      const val = presetMap[inp.id];
      if (val === undefined) return;
      const keyLower = `${inp.expression} ${inp.label}`.toLowerCase();
      if (keyLower === 'pol' || keyLower.includes('port of loading') || /\bpol\b/.test(keyLower)) {
        next.pol = String(val).toUpperCase();
        next.gsid = `GSID-2026-${next.pol}-${String(1000 + (ruleIdx + 1) * 1111).slice(0, 4)}`;
      } else if (keyLower === 'pod' || keyLower.includes('port of discharge') || /\bpod\b/.test(keyLower)) {
        next.pod = String(val).toUpperCase();
      } else if (keyLower.includes('container') || keyLower.includes('equipment') || keyLower.includes('size')) {
        next.containerType = String(val);
      } else if (keyLower.includes('volume') || keyLower.includes('cbm')) {
        const parsed = parseFloat(String(val));
        if (!Number.isNaN(parsed)) next.cargoVolumeCbm = parsed;
      } else if (keyLower.includes('haz') || keyLower.includes('dg')) {
        next.isHazardous = String(val) === 'true';
      } else if (keyLower.includes('origin')) {
        if (String(val).toLowerCase().includes('asia')) next.pol = 'CNSHA';
        else if (String(val).toLowerCase().includes('europe')) next.pol = 'DEHAM';
        else if (String(val).toLowerCase().includes('north america')) next.pol = 'USNYC';
      } else if (keyLower.includes('dest')) {
        if (String(val).toLowerCase().includes('europe')) next.pod = 'ESBCN';
        else if (String(val).toLowerCase().includes('north america')) next.pod = 'USNYC';
        else if (String(val).toLowerCase().includes('asia')) next.pod = 'SGSIN';
      } else {
        next.customInputs[inp.id] = String(val);
      }
    });

    next.simulateDuplicateEsRef = false;
    setActivePresetId('custom');
    setPayload(next);
  };

  // Extra DMN inputs that are not mapped to standard shipment fields
  const extraDmnInputs = useMemo(() => {
    if (!activeDmnOption) return [];
    const standardPattern = /\b(pol|pod|gsid)\b|port of|origin|dest|container|equipment|size|volume|cbm|weight|kg|haz|dg|danger|incoterm/i;
    return activeDmnOption.table.inputs.filter(
      (inp) => !standardPattern.test(`${inp.expression} ${inp.label}`)
    );
  }, [activeDmnOption]);

  if (!isOpen) return null;

  const dmnEval = trace?.dmnEvaluation ?? null;
  const gsidTrace = trace?.gsidTrace ?? null;

  return (
    <>
      {/* Top Floating Step-by-Step Playback Bar */}
      <div
        role="region"
        aria-label="BPMN step simulation controls"
        className="absolute top-16 left-1/2 -translate-x-1/2 md:-translate-x-[calc(50%+210px)] z-30 flex items-center gap-2 px-3 py-2 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg backdrop-blur-xs max-w-[calc(100vw-2rem)]"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleStepBack}
            disabled={currentStepIndex <= 0}
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Previous step"
            aria-label="Previous step"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handlePlayToggle}
            disabled={totalSteps === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            title={isPlaying ? 'Pause step playback' : 'Play step-by-step simulation'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pause' : currentStepIndex >= totalSteps - 1 && totalSteps > 0 ? 'Replay' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleStepForward}
            disabled={totalSteps === 0 || currentStepIndex >= totalSteps - 1}
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Next step"
            aria-label="Next step"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Reset to start event"
            aria-label="Reset simulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700" />

        {/* Step progress & active task label */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {totalSteps > 0 ? `${currentStepIndex + 1} / ${totalSteps}` : '0 / 0'}
          </span>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
          <span
            className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate max-w-[180px]"
            title={activeStep?.node.name || 'No steps'}
          >
            {activeStep?.node.name || 'No flow nodes'}
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md ml-1">
          {([0.5, 1, 2] as const).map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => setPlaybackSpeed(speed)}
              className={`px-2 py-1 text-[11px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                playbackSpeed === speed
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title={`Playback speed ${speed}x`}
            >
              {speed}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="ml-1 p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          title="Exit Simulation Mode"
          aria-label="Exit Simulation Mode"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Right Docked Simulation Inspector Panel */}
      <aside
        aria-label="BPMN Simulation Inspector"
        className="absolute inset-y-0 right-0 w-full sm:w-[430px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl z-30 flex flex-col overflow-hidden"
      >
        {/* Panel Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tracking-tight truncate">
              BPMN Simulation Mode
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 truncate">
                {payload.gsid || '(no GSID)'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums shrink-0">
                {payload.pol} → {payload.pod}
              </span>
              {trace?.selectedCarrier && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                    {trace.selectedCarrier}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={syncModels}
              disabled={isRefreshingModels}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Refresh live BPMN & DMN models"
              aria-label="Refresh models"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingModels ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close Simulation Mode"
              aria-label="Close Simulation Mode"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Step Context Bar (always visible across tabs) */}
        {activeStep && (
          <div
            className={`px-4 py-3 border-b border-slate-200 dark:border-slate-800 ${
              activeStep.status === 'error'
                ? 'bg-rose-50/70 dark:bg-rose-950/30'
                : activeStep.status === 'warning'
                ? 'bg-amber-50/70 dark:bg-amber-950/25'
                : 'bg-sky-50/60 dark:bg-sky-950/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                  Step {activeStep.stepIndex + 1}/{totalSteps}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {activeStep.node.name}
                </span>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  activeStep.status === 'error'
                    ? 'text-rose-700 dark:text-rose-400'
                    : activeStep.status === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                {activeStep.status === 'error'
                  ? 'Failed'
                  : activeStep.status === 'warning'
                  ? 'Warning'
                  : 'Active'}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {activeStep.headline}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              {activeStep.detail}
            </p>
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any task on the canvas to jump directly to that step
              </span>
              {activeStep.triggersDmn && activeTab !== 'dmn' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('dmn')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Inspect DMN</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              {activeStep.triggersGsidValidation && activeTab !== 'inputs' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('inputs')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Inspect GSID</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Segmented Tab Switcher */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('inputs')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'inputs'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Test Data</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dmn')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'dmn'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span>DMN Table</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trace')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'trace'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" />
              <span>Step Trace</span>
            </button>
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {/* TAB 1: TEST DATA & GSID VALIDATION */}
          {activeTab === 'inputs' && (
            <div className="p-4 space-y-5">
              {/* Scenario Presets */}
              <div>
                <label
                  htmlFor="bpmn-sim-preset-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Quick Test Scenario
                </label>
                <select
                  id="bpmn-sim-preset-select"
                  value={activePresetId}
                  onChange={(e) => applyPreset(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {SIMULATION_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} — {preset.description}
                    </option>
                  ))}
                  {activePresetId === 'custom' && (
                    <option value="custom">Custom test inputs</option>
                  )}
                </select>
              </div>

              {/* GSID Input & Validation */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="bpmn-sim-gsid-input"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Global Shipment ID (GSID)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePresetId('custom');
                      setPayload((prev) => ({ ...prev, gsid: generateSampleGsid(prev.pol) }));
                    }}
                    className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Generate GSID
                  </button>
                </div>

                <input
                  id="bpmn-sim-gsid-input"
                  type="text"
                  value={payload.gsid}
                  onChange={(e) => {
                    setActivePresetId('custom');
                    setPayload((prev) => ({ ...prev, gsid: e.target.value }));
                  }}
                  placeholder="GSID-2026-CNSHA-8841"
                  className={`w-full px-3 py-2 text-xs font-mono rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                    gsidTrace?.valid
                      ? 'border-slate-300 dark:border-slate-700 focus:ring-sky-500'
                      : 'border-rose-400 dark:border-rose-600 focus:ring-rose-500'
                  }`}
                />

                {/* Live GSID Compliance Checks */}
                {gsidTrace && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {gsidTrace.valid ? (
                        <>
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="text-emerald-700 dark:text-emerald-400">
                            GSID Validated
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span className="text-rose-700 dark:text-rose-400">
                            GSID Validation Error
                          </span>
                        </>
                      )}
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {gsidTrace.checks.map((chk, idx) => (
                        <li key={idx} className="flex items-start gap-2 leading-snug">
                          <span
                            className={`mt-0.5 font-mono text-[11px] font-bold shrink-0 ${
                              chk.passed
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {chk.passed ? 'PASS' : 'FAIL'}
                          </span>
                          <span>
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {chk.label}:
                            </strong>{' '}
                            {chk.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={payload.simulateDuplicateEsRef}
                    onChange={(e) => {
                      setActivePresetId('custom');
                      setPayload((prev) => ({ ...prev, simulateDuplicateEsRef: e.target.checked }));
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Simulate duplicate Spain (ES) forwarding reference</span>
                </label>
              </div>

              {/* Corridor & Equipment Inputs (Feed directly into DMN Carrier Selection) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    DMN Carrier Selection Inputs
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dmn')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <span>View rule matrix</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="bpmn-sim-pol"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Port of Loading (POL)
                    </label>
                    <input
                      id="bpmn-sim-pol"
                      list="bpmn-sim-pol-list"
                      type="text"
                      value={payload.pol}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({ ...prev, pol: e.target.value.toUpperCase() }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <datalist id="bpmn-sim-pol-list">
                      {COMMON_PORTS_POL.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="bpmn-sim-pod"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Port of Discharge (POD)
                    </label>
                    <input
                      id="bpmn-sim-pod"
                      list="bpmn-sim-pod-list"
                      type="text"
                      value={payload.pod}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({ ...prev, pod: e.target.value.toUpperCase() }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <datalist id="bpmn-sim-pod-list">
                      {COMMON_PORTS_POD.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="bpmn-sim-container"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Container Type
                    </label>
                    <select
                      id="bpmn-sim-container"
                      value={payload.containerType}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({ ...prev, containerType: e.target.value }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      {CONTAINER_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="bpmn-sim-incoterm"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Incoterm 2020
                    </label>
                    <select
                      id="bpmn-sim-incoterm"
                      value={payload.incoterm}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({ ...prev, incoterm: e.target.value }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      {INCOTERM_OPTIONS.map((inc) => (
                        <option key={inc} value={inc}>
                          {inc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="bpmn-sim-volume"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Cargo Volume (CBM)
                    </label>
                    <input
                      id="bpmn-sim-volume"
                      type="number"
                      min={1}
                      max={500}
                      value={payload.cargoVolumeCbm}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({
                          ...prev,
                          cargoVolumeCbm: Math.max(0, Number(e.target.value) || 0),
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="bpmn-sim-weight"
                      className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Cargo Weight (kg)
                    </label>
                    <input
                      id="bpmn-sim-weight"
                      type="number"
                      min={100}
                      step={100}
                      value={payload.cargoWeightKg}
                      onChange={(e) => {
                        setActivePresetId('custom');
                        setPayload((prev) => ({
                          ...prev,
                          cargoWeightKg: Math.max(0, Number(e.target.value) || 0),
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={payload.isHazardous}
                    onChange={(e) => {
                      setActivePresetId('custom');
                      setPayload((prev) => ({ ...prev, isHazardous: e.target.checked }));
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Hazardous / Dangerous Goods cargo (IMO IMDG)</span>
                </label>

                {extraDmnInputs.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Additional DMN Table Inputs
                    </p>
                    {extraDmnInputs.map((inp) => (
                      <div key={inp.id}>
                        <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                          {inp.label}
                        </label>
                        <input
                          type="text"
                          value={
                            payload.customInputs[inp.id] ??
                            String(trace?.dmnInputValues[inp.id] ?? '')
                          }
                          onChange={(e) => {
                            setActivePresetId('custom');
                            setPayload((prev) => ({
                              ...prev,
                              customInputs: { ...prev.customInputs, [inp.id]: e.target.value },
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Compact Live DMN Outcome Summary */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    DMN Carrier Selection Outcome
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {activeDmnOption?.table.hitPolicy || 'UNIQUE'}
                  </span>
                </div>

                {dmnEval && dmnEval.matchedRules.length > 0 ? (
                  <div className="grid grid-cols-3 gap-3 py-2.5 px-3 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Carrier</div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                        {trace?.selectedCarrier || 'Matched'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Transit</div>
                      <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {trace?.transitDays !== null && trace?.transitDays !== undefined
                          ? `${trace.transitDays} days`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Base Rate</div>
                      <div className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {trace?.baseRateUsd !== null && trace?.baseRateUsd !== undefined
                          ? `$${trace.baseRateUsd.toLocaleString()}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-2.5 px-3 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      No rule matched {payload.pol} → {payload.pod} ({payload.containerType}). Open{' '}
                      <button
                        type="button"
                        onClick={() => setActiveTab('dmn')}
                        className="font-semibold underline cursor-pointer"
                      >
                        DMN Table
                      </button>{' '}
                      to inspect rules or click any row to test it.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LIVE INTERACTIVE DMN CARRIER SELECTION TABLE */}
          {activeTab === 'dmn' && (
            <div className="p-4 space-y-4">
              {/* DMN Table Source Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="bpmn-sim-dmn-source"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Active Decision Table
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'dmn' } }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <span>Edit in DMN Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                <select
                  id="bpmn-sim-dmn-source"
                  value={activeDmnOption?.id || ''}
                  onChange={(e) => setSelectedDmnOptionId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {dmnOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Hit Policy: <strong className="font-mono text-slate-700 dark:text-slate-300">{activeDmnOption?.table.hitPolicy || '—'}</strong> · {activeDmnOption?.table.rules.length || 0} rules
                  </span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSwitchToDmnOnRuleTask}
                      onChange={(e) => setAutoSwitchToDmnOnRuleTask(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                    />
                    <span>Auto-focus on rule task</span>
                  </label>
                </div>
              </div>

              {/* Active Inputs Fed Into DMN */}
              {activeDmnOption && trace && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Evaluated Inputs (from Test Data)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {activeDmnOption.table.inputs.map((inp) => (
                      <div
                        key={inp.id}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60"
                      >
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {inp.label}
                        </div>
                        <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {String(trace.dmnInputValues[inp.id] ?? '—')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Rule Matrix */}
              {activeDmnOption && dmnEval ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                          <th className="py-2 px-2 font-mono font-semibold w-8">#</th>
                          {activeDmnOption.table.inputs.map((inp) => (
                            <th key={inp.id} className="py-2 px-2 font-semibold whitespace-nowrap">
                              {inp.label}
                            </th>
                          ))}
                          {activeDmnOption.table.outputs.map((out) => (
                            <th
                              key={out.id}
                              className="py-2 px-2 font-semibold whitespace-nowrap text-sky-800 dark:text-sky-300 border-l border-slate-200 dark:border-slate-700"
                            >
                              {out.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {activeDmnOption.table.rules.map((rule, rIdx) => {
                          const evalRow = dmnEval.evaluatedRules.find((er) => er.rule.id === rule.id);
                          const isMatched = dmnEval.matchedRules.some((mr) => mr.rule.id === rule.id);
                          return (
                            <tr
                              key={rule.id}
                              onClick={() => applyDmnRuleAsInput(rIdx)}
                              title="Click row to load this rule's inputs into the simulator"
                              className={`cursor-pointer transition-colors ${
                                isMatched
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              <td className="py-2 px-2 font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                                {isMatched ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    ✓{rule.ruleNumber}
                                  </span>
                                ) : (
                                  rule.ruleNumber
                                )}
                              </td>
                              {rule.inputs.map((cellText, cIdx) => {
                                const cond = evalRow?.conditions[cIdx];
                                const passed = cond?.passed;
                                return (
                                  <td
                                    key={cIdx}
                                    title={cond?.reason || ''}
                                    className={`py-2 px-2 font-mono whitespace-nowrap ${
                                      passed === true
                                        ? 'text-emerald-800 dark:text-emerald-300 font-semibold'
                                        : passed === false
                                        ? 'text-rose-600 dark:text-rose-400 line-through decoration-rose-400/60'
                                        : 'text-slate-600 dark:text-slate-400'
                                    }`}
                                  >
                                    {cellText || '-'}
                                  </td>
                                );
                              })}
                              {rule.outputs.map((outText, oIdx) => (
                                <td
                                  key={oIdx}
                                  className={`py-2 px-2 font-mono tabular-nums whitespace-nowrap border-l border-slate-200 dark:border-slate-800 ${
                                    isMatched
                                      ? 'text-slate-900 dark:text-white font-semibold'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  {outText.replace(/^"|"$/g, '')}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>Click any rule row to load its lane into test data</span>
                    <span className="font-mono tabular-nums">
                      {dmnEval.matchedRules.length} matched · {dmnEval.executionTimeMs}ms
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                  No DMN decision table found.
                </div>
              )}

              {/* Resulting Output Variables written back to BPMN */}
              {dmnEval && Object.keys(dmnEval.calculatedOutputs).length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                    Output Variables Injected into BPMN Process
                  </div>
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {Object.entries(dmnEval.calculatedOutputs).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <dt className="font-mono text-slate-600 dark:text-slate-400">{k}</dt>
                        <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {Array.isArray(v) ? v.join(', ') : String(v)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: STEP-BY-STEP TRACE & TOKEN VARIABLES */}
          {activeTab === 'trace' && trace && (
            <div className="p-4 space-y-5">
              {/* Step Timeline */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Execution Path ({trace.steps.length} steps)
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Click any step to highlight
                  </span>
                </div>

                <ol className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {trace.steps.map((step) => {
                    const isCurrent = step.stepIndex === currentStepIndex;
                    const isDone = step.stepIndex < currentStepIndex;
                    return (
                      <li key={`${step.node.id}-${step.stepIndex}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setCurrentStepIndex(step.stepIndex);
                          }}
                          className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-sky-50 dark:bg-sky-950/40'
                              : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                  isCurrent
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : isDone
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {String(step.stepIndex + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`text-xs truncate ${
                                  isCurrent
                                    ? 'font-semibold text-slate-900 dark:text-white'
                                    : 'font-medium text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {step.node.name}
                              </span>
                            </div>

                            <span className="flex items-center gap-1 text-[11px] font-mono shrink-0">
                              {step.status === 'error' ? (
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  Error
                                </span>
                              ) : step.status === 'warning' ? (
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                  Warning
                                </span>
                              ) : isCurrent ? (
                                <span className="text-sky-700 dark:text-sky-400 font-semibold">
                                  Active
                                </span>
                              ) : isDone ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">Pending</span>
                              )}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-6 leading-snug">
                            {step.headline}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Live Process Token Variables at Current Step */}
              {activeStep && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Process Token Variables (at Step {activeStep.stepIndex + 1})
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {Object.keys(activeStep.variablesSnapshot).length} keys
                    </span>
                  </div>

                  <dl className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {Object.entries(activeStep.variablesSnapshot).map(([key, val]) => {
                      const updatedHere = key in activeStep.variablesDelta;
                      return (
                        <div
                          key={key}
                          className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs ${
                            updatedHere ? 'bg-sky-50/60 dark:bg-sky-950/30' : ''
                          }`}
                        >
                          <dt className="font-mono text-slate-600 dark:text-slate-400 truncate">
                            {key}
                            {updatedHere && (
                              <span className="ml-1.5 text-[10px] font-sans font-semibold text-sky-700 dark:text-sky-400">
                                updated
                              </span>
                            )}
                          </dt>
                          <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 truncate">
                            {String(val)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Step Controls inside panel for ergonomic stepping */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleStepBack}
            disabled={currentStepIndex <= 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={handlePlayToggle}
            disabled={totalSteps === 0}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pause' : 'Auto-Step'}</span>
          </button>

          <button
            type="button"
            onClick={handleStepForward}
            disabled={totalSteps === 0 || currentStepIndex >= totalSteps - 1}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Next Step</span>
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </>
  );
}
