/**
 * @fileoverview Interactive Form -> DMN -> BPMN End-to-End Simulation Runner.
 *
 * Reads the live active Camunda Form JSON, DMN 1.3 decision table XML, and BPMN 2.0 XML
 * (automatically honoring localStorage auto-saved drafts and live canvas edits),
 * lets operators fill the Camunda Form inputs, evaluates the DMN carrier selection rules
 * + landed FCL/LCL/Air & HS Customs Duty/VAT costs in real time, and interactively steps
 * through the BPMN 2.0 diagram highlighting active & completed tasks and gateway paths.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BpmnViewer from 'bpmn-js/lib/NavigatedViewer';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  RotateCcw,
  RefreshCw,
  FileText,
  Cpu,
  GitBranch,
  Ship,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  DollarSign,
  ArrowRight,
  Layers,
  ShieldCheck,
  Database,
  FileDown,
  Upload,
  Table2,
  Bookmark,
  Plus,
  Trash2,
  Link2,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml, formJson as defaultFormJson } from '../../data/schemas';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import { ensureBpmnDiagramLayout } from '../../config/modelerUtils';
import {
  parseDmnDecisionTables,
  evaluateDmnDecisionTable,
  type DmnDecisionTableDef,
  type DmnEvaluationSummary,
} from '../../lib/dmn/dmnEvaluator';
import {
  calculateFclLandedCost,
  createDefaultFclRateInputs,
  formatUsd,
  lookupDmnOceanRate,
  type FclContainerSize,
} from '../../lib/fclFreightCalculator';
import {
  HS_TARIFF_PRESETS,
  DESTINATION_TAX_PRESETS,
  inferDestinationTaxPresetId,
  calculateCustomsAndVat,
} from '../../lib/multiModeCustomsCalculator';
import {
  exportCommercialInvoicePdf,
  exportPackingListPdf,
  exportBillOfLadingPdf,
  type ShippingDocumentPayload,
} from '../../lib/shippingDocumentPdf';
import {
  BUILT_IN_RUNNER_PRESETS,
  SAMPLE_BATCH_CSV,
  loadCustomRunnerPresets,
  saveCustomRunnerPreset,
  deleteCustomRunnerPreset,
  parseShipmentBatchCsv,
  evaluateShipmentBatch,
  downloadBatchResultsCsv,
  type RunnerScenarioPreset,
  type BatchShipmentRow,
} from '../../lib/runnerBatchAndPresets';
import type { FclMonteCarloResult } from '../../lib/fclMonteCarloConfig';

import {
  buildDefaultFormValues,
  buildExecutionPath,
  extractWeightKg,
  flattenFormComponents,
  normalizeContainerSize,
  parseBpmnGraph,
  portCodeToRegion,
  type BpmnFlowNode,
  type ExecutionPathResult,
  type ExecutionStepRecord,
  type FormFieldDescriptor,
} from './runner/runnerGraphEngine';

interface FormDmnBpmnRunnerProps {
  onBackToProcess?: () => void;
  onApplyDecisionToSimulation?: (payload: {
    carrier?: string;
    containerType?: string;
    polCode?: string;
    podCode?: string;
    totalLandedUsd?: number;
  }) => void;
}

export const FormDmnBpmnRunner: React.FC<FormDmnBpmnRunnerProps> = ({
  onBackToProcess,
  onApplyDecisionToSimulation,
}) => {
  const bpmnVersions = useWorkspaceStore((s) => s.bpmnVersions);
  const dmnVersions = useWorkspaceStore((s) => s.dmnVersions);
  const formVersions = useWorkspaceStore((s) => s.formVersions);

  const [formSchemaText, setFormSchemaText] = useState<string>('');
  const [dmnXmlText, setDmnXmlText] = useState<string>('');
  const [bpmnXmlText, setBpmnXmlText] = useState<string>('');
  const [sources, setSources] = useState<{ form: string; dmn: string; bpmn: string }>({
    form: 'loading',
    dmn: 'loading',
    bpmn: 'loading',
  });
  const [isLoadingModels, setIsLoadingModels] = useState<boolean>(true);

  // Parsed Form fields & dynamic Form values
  const [formFields, setFormFields] = useState<FormFieldDescriptor[]>([]);
  const [formValues, setFormValues] = useState<Record<string, any>>({});

  // Supplementary logistics fields (Cargo Volume CBM, Hazmat, Commercial Invoice USD, HS Code)
  const [cargoVolumeCbm, setCargoVolumeCbm] = useState<number>(42);
  const [isHazardous, setIsHazardous] = useState<boolean>(false);
  const [commercialInvoiceUsd, setCommercialInvoiceUsd] = useState<number>(65000);
  const [hsCode, setHsCode] = useState<string>('8708.99');

  // Selected DMN table & optional direct overrides
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [dmnManualOverrides, setDmnManualOverrides] = useState<Record<string, string>>({});

  // BPMN Viewer & Execution Stepper state
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<any>(null);
  const [viewerReady, setViewerReady] = useState<boolean>(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [stepSpeed, setStepSpeed] = useState<0.5 | 1 | 2>(1);
  const [bottomPanelView, setBottomPanelView] = useState<'trace' | 'dmn-rules'>('trace');
  const [lastExecutedLabel, setLastExecutedLabel] = useState<string | null>(null);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  // Runner Mode (Single Shipment vs CSV Batch), Scenario Presets, SQLite Save, PDF Export
  const [runnerMode, setRunnerMode] = useState<'single' | 'batch'>('single');
  const [customPresets, setCustomPresets] = useState<RunnerScenarioPreset[]>(() =>
    loadCustomRunnerPresets()
  );
  const [activePresetId, setActivePresetId] = useState<string>('');
  const [isSavingPreset, setIsSavingPreset] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>('');
  const [isSavingSqlite, setIsSavingSqlite] = useState<boolean>(false);
  const [exportingDocType, setExportingDocType] = useState<'ci' | 'pl' | 'bl' | null>(null);

  // CSV Batch Mode state
  const [batchRows, setBatchRows] = useState<BatchShipmentRow[]>(() =>
    parseShipmentBatchCsv(SAMPLE_BATCH_CSV)
  );
  const [batchSourceLabel, setBatchSourceLabel] = useState<string>('Sample 10-Shipment Manifest');
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);

  // Load live Form, DMN, and BPMN models (honoring live canvas + localStorage drafts)
  const reloadWorkspaceModels = useCallback(async () => {
    setIsLoadingModels(true);
    try {
      const [formRes, dmnRes, bpmnRes] = await Promise.all([
        resolveActiveModelContent('form', formVersions, JSON.stringify(defaultFormJson)),
        resolveActiveModelContent('dmn', dmnVersions, defaultDmnXml),
        resolveActiveModelContent('bpmn', bpmnVersions, defaultBpmnXml),
      ]);

      setFormSchemaText(formRes.content);
      setDmnXmlText(dmnRes.content);
      setBpmnXmlText(bpmnRes.content);
      setSources({
        form: formRes.source,
        dmn: dmnRes.source,
        bpmn: bpmnRes.source,
      });

      try {
        const parsedForm = JSON.parse(formRes.content);
        const fields = flattenFormComponents(parsedForm?.components || []);
        setFormFields(fields);
        setFormValues((prev) => {
          const defaults = buildDefaultFormValues(fields);
          const merged: Record<string, any> = {};
          for (const f of fields) {
            merged[f.key] = prev[f.key] !== undefined ? prev[f.key] : defaults[f.key];
          }
          return merged;
        });
      } catch {
        const fallbackFields = flattenFormComponents(defaultFormJson.components);
        setFormFields(fallbackFields);
        setFormValues(buildDefaultFormValues(fallbackFields));
      }
    } finally {
      setIsLoadingModels(false);
    }
  }, [bpmnVersions, dmnVersions, formVersions]);

  useEffect(() => {
    void reloadWorkspaceModels();
  }, [reloadWorkspaceModels]);

  // Listen for live draft saves from BPMN/DMN/Form tabs so runner stays up-to-date automatically
  useEffect(() => {
    const onDraftSaved = () => {
      void reloadWorkspaceModels();
    };
    window.addEventListener('local-model-draft-saved', onDraftSaved);
    return () => window.removeEventListener('local-model-draft-saved', onDraftSaved);
  }, [reloadWorkspaceModels]);

  // Parse DMN decision tables
  const decisionTables = useMemo<DmnDecisionTableDef[]>(() => {
    return parseDmnDecisionTables(dmnXmlText);
  }, [dmnXmlText]);

  useEffect(() => {
    if (decisionTables.length > 0 && !decisionTables.some((t) => t.id === selectedTableId)) {
      setSelectedTableId(decisionTables[0].id);
    }
  }, [decisionTables, selectedTableId]);

  const activeTable = useMemo(() => {
    return decisionTables.find((t) => t.id === selectedTableId) || decisionTables[0] || null;
  }, [decisionTables, selectedTableId]);

  // Derive normalized POL, POD, Container Type, Weight from Form inputs
  const derivedFormFacts = useMemo(() => {
    const findByPattern = (pattern: RegExp, fallback: string): string => {
      for (const [key, val] of Object.entries(formValues)) {
        if (pattern.test(key.toLowerCase()) && val !== undefined && val !== null && val !== '') {
          return String(val);
        }
      }
      return fallback;
    };

    const polCode = findByPattern(/(pol|origin|load)/, 'CNSHA');
    const podCode = findByPattern(/(pod|dest|discharg)/, 'NLRTM');
    const incoterm = findByPattern(/incoterm/, 'CIF');
    const containerRaw = findByPattern(/(container|equip)/, '40HC');
    const weightKg = extractWeightKg(formValues);
    const derivedCbm =
      typeof formValues.CargoVolumeCBM === 'number'
        ? formValues.CargoVolumeCBM
        : typeof formValues.volume === 'number'
          ? formValues.volume
          : cargoVolumeCbm;

    return {
      polCode,
      podCode,
      originRegion: portCodeToRegion(polCode),
      destinationRegion: portCodeToRegion(podCode),
      incoterm,
      containerSize: normalizeContainerSize(containerRaw),
      weightKg,
      cargoVolumeCbm: derivedCbm,
      isHazardous,
    };
  }, [formValues, cargoVolumeCbm, isHazardous]);

  // Map Form values + smart maritime derivations into active DMN input bindings
  const mappedDmnInputs = useMemo<Record<string, any>>(() => {
    if (!activeTable) return {};
    const mapped: Record<string, any> = {};

    for (const inp of activeTable.inputs) {
      // 1. User manual override takes top priority
      if (dmnManualOverrides[inp.id] !== undefined && dmnManualOverrides[inp.id] !== '') {
        mapped[inp.id] = dmnManualOverrides[inp.id];
        continue;
      }

      const exprLower = `${inp.expression} ${inp.label}`.toLowerCase();

      // 2. Direct key match against Camunda Form fields
      let directVal: any = undefined;
      for (const [fKey, fVal] of Object.entries(formValues)) {
        const normF = fKey.replace(/[^a-z0-9]/gi, '').toLowerCase();
        const normE = inp.expression.replace(/[^a-z0-9]/gi, '').toLowerCase();
        if (normF === normE) {
          directVal = fVal && typeof fVal === 'object' && 'value' in fVal ? fVal.value : fVal;
          break;
        }
      }

      if (directVal !== undefined && directVal !== '') {
        mapped[inp.id] = directVal;
        continue;
      }

      // 3. Semantic maritime derivation from Form inputs
      if (exprLower.includes('origin') && exprLower.includes('region')) {
        mapped[inp.id] = derivedFormFacts.originRegion;
      } else if (exprLower.includes('dest') && exprLower.includes('region')) {
        mapped[inp.id] = derivedFormFacts.destinationRegion;
      } else if (exprLower.includes('pol') || exprLower.includes('origin')) {
        mapped[inp.id] = inp.allowedValues.includes(derivedFormFacts.originRegion)
          ? derivedFormFacts.originRegion
          : derivedFormFacts.polCode;
      } else if (exprLower.includes('pod') || exprLower.includes('dest')) {
        mapped[inp.id] = inp.allowedValues.includes(derivedFormFacts.destinationRegion)
          ? derivedFormFacts.destinationRegion
          : derivedFormFacts.podCode;
      } else if (exprLower.includes('volume') || exprLower.includes('cbm')) {
        mapped[inp.id] = derivedFormFacts.cargoVolumeCbm;
      } else if (exprLower.includes('weight') || exprLower.includes('kg')) {
        mapped[inp.id] = derivedFormFacts.weightKg;
      } else if (exprLower.includes('hazard') || exprLower.includes('dg') || exprLower.includes('danger')) {
        mapped[inp.id] = derivedFormFacts.isHazardous ? 'true' : 'false';
      } else if (exprLower.includes('container') || exprLower.includes('equip')) {
        mapped[inp.id] = derivedFormFacts.containerSize;
      } else if (exprLower.includes('incoterm')) {
        mapped[inp.id] = derivedFormFacts.incoterm;
      } else if (exprLower.includes('value') || exprLower.includes('invoice')) {
        mapped[inp.id] = commercialInvoiceUsd;
      } else if (inp.typeRef === 'boolean') {
        mapped[inp.id] = derivedFormFacts.isHazardous ? 'true' : 'false';
      } else if (inp.typeRef === 'number' || inp.typeRef === 'integer' || inp.typeRef === 'double') {
        mapped[inp.id] = derivedFormFacts.cargoVolumeCbm;
      } else {
        mapped[inp.id] = inp.allowedValues[0] || 'Standard';
      }
    }

    return mapped;
  }, [activeTable, dmnManualOverrides, formValues, derivedFormFacts, commercialInvoiceUsd]);

  // Evaluate DMN decision table in real time
  const dmnEvaluation = useMemo<DmnEvaluationSummary | null>(() => {
    if (!activeTable) return null;
    return evaluateDmnDecisionTable(activeTable, mappedDmnInputs);
  }, [activeTable, mappedDmnInputs]);

  // Extract Carrier, Routing Path, Container Type from DMN outputs + calculate FCL + Customs landed cost
  const evaluatedOutcome = useMemo(() => {
    const outputs = dmnEvaluation?.calculatedOutputs || {};
    const findOutput = (regex: RegExp, fallback: string): string => {
      for (const [k, v] of Object.entries(outputs)) {
        if (regex.test(k.toLowerCase()) && v !== undefined && v !== null && String(v).trim() !== '') {
          return Array.isArray(v) ? String(v[0]) : String(v);
        }
      }
      return fallback;
    };

    const selectedCarrier = findOutput(/(carrier|line|provider|vendor)/, 'Maersk (Fallback)');
    const routingPath = findOutput(/(route|routing|corridor|lane)/, `${derivedFormFacts.polCode} → ${derivedFormFacts.podCode}`);
    const dmnContainer = findOutput(/(container|equipment|size)/, derivedFormFacts.containerSize);
    const resolvedContainerSize = normalizeContainerSize(dmnContainer);

    const baseInputs = createDefaultFclRateInputs(
      derivedFormFacts.polCode,
      derivedFormFacts.podCode,
      resolvedContainerSize,
      1,
      dmnXmlText
    );
    const dmnRateMatch = lookupDmnOceanRate(
      dmnXmlText,
      derivedFormFacts.polCode,
      derivedFormFacts.podCode,
      resolvedContainerSize
    );
    const fclBreakdown = calculateFclLandedCost({
      ...baseInputs,
      containerSize: resolvedContainerSize,
      baseOceanRateUsd: dmnRateMatch.matched && dmnRateMatch.baseRateUsd ? dmnRateMatch.baseRateUsd : baseInputs.baseOceanRateUsd,
      declaredCargoValueUsd: commercialInvoiceUsd,
    });

    const hsPreset = HS_TARIFF_PRESETS.find((h) => h.code === hsCode) || HS_TARIFF_PRESETS[2];
    const taxPresetId = inferDestinationTaxPresetId(derivedFormFacts.podCode);
    const taxPreset = DESTINATION_TAX_PRESETS.find((t) => t.id === taxPresetId) || DESTINATION_TAX_PRESETS[0];

    const customsBreakdown = calculateCustomsAndVat({
      enabled: true,
      hsCode: hsPreset.code,
      hsDescription: hsPreset.description,
      commercialInvoiceUsd,
      dutyRatePercent: hsPreset.defaultDutyRatePercent,
      vatRatePercent: taxPreset.vatRatePercent,
      destinationTaxPresetId: taxPreset.id,
      customsBrokerageUsd: taxPreset.defaultBrokerageUsd,
      freightCostUsd: fclBreakdown.totalLandedUsd,
      insuranceCostUsd: fclBreakdown.insuranceTotal,
      transportMode: 'fcl',
    });

    return {
      selectedCarrier,
      routingPath,
      containerLabel: dmnContainer,
      resolvedContainerSize,
      fclBreakdown,
      customsBreakdown,
      allInDeliveredUsd: fclBreakdown.totalLandedUsd + customsBreakdown.totalCustomsAndTaxUsd,
      matchedRuleNumber: dmnEvaluation?.matchedRules?.[0]?.rule.ruleNumber,
    };
  }, [dmnEvaluation, dmnXmlText, derivedFormFacts, commercialInvoiceUsd, hsCode]);

  // Parse BPMN graph and compute deterministic execution path + skipped gateway branches linked to Form + DMN outputs
  const executionPlan = useMemo<ExecutionPathResult>(() => {
    const graph = parseBpmnGraph(bpmnXmlText);
    return buildExecutionPath(graph, {
      carrier: evaluatedOutcome.selectedCarrier,
      routingPath: evaluatedOutcome.routingPath,
      containerType: evaluatedOutcome.containerLabel,
      isHazardous,
      totalLandedUsd: evaluatedOutcome.fclBreakdown.totalLandedUsd,
      customsDutyVatUsd: evaluatedOutcome.customsBreakdown.totalCustomsAndTaxUsd,
      dmnMatchedRuleNumber: evaluatedOutcome.matchedRuleNumber,
      dmnTableName: activeTable?.decisionName,
    });
  }, [bpmnXmlText, evaluatedOutcome, isHazardous, activeTable]);
  const executionSteps = executionPlan.steps;

  const safeFitViewport = useCallback((canvas: any, container: HTMLElement | null) => {
    if (!canvas || !container) return false;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return false;
    }
    try {
      canvas.resized?.();
      const vb = canvas.viewbox?.();
      const inner = vb?.inner;
      if (
        !inner ||
        !Number.isFinite(inner.width) ||
        !Number.isFinite(inner.height) ||
        inner.width <= 0 ||
        inner.height <= 0
      ) {
        return false;
      }
      canvas.zoom('fit-viewport', 'auto');
      return true;
    } catch {
      return false;
    }
  }, []);

  // Mount & import BPMN diagram into NavigatedViewer
  useEffect(() => {
    if (runnerMode !== 'single' || !canvasRef.current || !bpmnXmlText) return;
    let cancelled = false;
    let rafId = 0;
    let hasFitted = false;
    const container = canvasRef.current;
    setViewerReady(false);

    const viewer = new BpmnViewer({ container });
    viewerRef.current = viewer;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (cancelled || hasFitted) return;
            try {
              const canvas = viewer.get('canvas') as any;
              if (safeFitViewport(canvas, container)) {
                hasFitted = true;
              }
            } catch {
              // ignore until diagram finishes importing
            }
          })
        : null;

    const loadDiagram = async () => {
      try {
        const layoutXml = await ensureBpmnDiagramLayout(bpmnXmlText);
        if (cancelled) return;
        await viewer.importXML(layoutXml);
        if (cancelled) return;
        setViewerReady(true);

        const canvas = viewer.get('canvas') as any;
        hasFitted = safeFitViewport(canvas, container);
        if (!hasFitted) {
          rafId = requestAnimationFrame(() => {
            if (!cancelled && !hasFitted) {
              hasFitted = safeFitViewport(canvas, container);
            }
          });
          resizeObserver?.observe(container);
        }
      } catch (err) {
        console.warn('[FormDmnBpmnRunner] Failed to render BPMN diagram:', err);
      }
    };

    void loadDiagram();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      try {
        viewer.destroy();
      } catch {
        // ignore
      }
      viewerRef.current = null;
    };
  }, [bpmnXmlText, runnerMode, safeFitViewport]);

  // Apply BPMN canvas highlights & floating task badges whenever activeStepIndex changes
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !viewerReady) return;

    try {
      const canvas = viewer.get('canvas') as any;
      const elementRegistry = viewer.get('elementRegistry') as any;
      const overlays = viewer.get('overlays') as any;

      overlays.clear();
      elementRegistry.getAll().forEach((el: any) => {
        canvas.removeMarker(el.id, 'runner-node-active');
        canvas.removeMarker(el.id, 'runner-node-done');
        canvas.removeMarker(el.id, 'runner-node-skipped');
        canvas.removeMarker(el.id, 'runner-flow-done');
        canvas.removeMarker(el.id, 'runner-flow-active');
        canvas.removeMarker(el.id, 'runner-flow-skipped');
      });

      if (activeStepIndex < 0) return;

      // Dim untaken gateway branches so the DMN-selected path stands out visually
      executionPlan.skippedNodeIds.forEach((nodeId) => {
        if (elementRegistry.get(nodeId)) {
          canvas.addMarker(nodeId, 'runner-node-skipped');
        }
      });
      executionPlan.skippedFlowIds.forEach((flowId) => {
        if (elementRegistry.get(flowId)) {
          canvas.addMarker(flowId, 'runner-flow-skipped');
        }
      });

      executionSteps.forEach((step, idx) => {
        const exists = elementRegistry.get(step.node.id);
        if (!exists) return;

        if (idx < activeStepIndex) {
          canvas.addMarker(step.node.id, 'runner-node-done');
          if (step.incomingFlowId && elementRegistry.get(step.incomingFlowId)) {
            canvas.addMarker(step.incomingFlowId, 'runner-flow-done');
          }
        } else if (idx === activeStepIndex) {
          canvas.addMarker(step.node.id, 'runner-node-active');
          if (step.incomingFlowId && elementRegistry.get(step.incomingFlowId)) {
            canvas.addMarker(step.incomingFlowId, 'runner-flow-active');
          }

          // Smoothly focus active element in viewport
          try {
            const bbox = exists;
            const vb = canvas.viewbox();
            if (bbox && vb && Number.isFinite(bbox.x) && Number.isFinite(bbox.y)) {
              const targetX = bbox.x + (bbox.width || 100) / 2 - vb.width / 2;
              const targetY = bbox.y + (bbox.height || 80) / 2 - vb.height / 2;
              canvas.viewbox({ x: targetX, y: targetY, width: vb.width, height: vb.height });
            }
          } catch {
            // ignore viewport pan issues
          }

          // Attach live badge on active task (using safe DOM nodes, zero raw HTML injection)
          const badge = document.createElement('div');
          badge.className =
            'px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-semibold shadow-md border border-sky-400 whitespace-nowrap flex items-center gap-1';
          const badgeLabel = step.dmnCarrierBadge
            ? `DMN: ${step.dmnCarrierBadge} · ${formatUsd(step.costBadgeUsd || 0)}`
            : step.costBadgeUsd !== undefined
              ? `Customs: ${formatUsd(step.costBadgeUsd)}`
              : `Step ${idx + 1}/${executionSteps.length}`;
          badge.textContent = badgeLabel;

          overlays.add(step.node.id, 'runner-active-badge', {
            position: { top: -24, left: 0 },
            html: badge,
          });
        }
      });
    } catch (err) {
      console.warn('[FormDmnBpmnRunner] Highlight update failed:', err);
    }
  }, [activeStepIndex, executionSteps, executionPlan, viewerReady]);

  // Auto-play stepping timer honoring selected speed
  useEffect(() => {
    if (!isAutoPlaying) return;
    if (executionSteps.length === 0) {
      setIsAutoPlaying(false);
      return;
    }

    const intervalMs = Math.round(1150 / stepSpeed);
    const timer = setInterval(() => {
      setActiveStepIndex((prev) => {
        if (prev < 0) return 0;
        if (prev >= executionSteps.length - 1) {
          setIsAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isAutoPlaying, executionSteps.length, stepSpeed]);

  // Keyboard shortcuts for BPMN stepping when focus is outside form inputs
  useEffect(() => {
    if (runnerMode !== 'single') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setActiveStepIndex((prev) => (executionSteps.length === 0 ? -1 : Math.min(executionSteps.length - 1, prev + 1)));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setActiveStepIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        if (executionSteps.length === 0) return;
        setIsAutoPlaying((playing) => {
          if (!playing && (activeStepIndex < 0 || activeStepIndex >= executionSteps.length - 1)) {
            setActiveStepIndex(0);
          }
          return !playing;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runnerMode, executionSteps.length, activeStepIndex]);

  const handleExecuteDmnRules = () => {
    if (!activeTable) return;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastExecutedLabel(nowLabel);
    setBottomPanelView('dmn-rules');
    setIsAutoPlaying(false);
    // Focus directly on the business rule task if present, otherwise start step
    const ruleStepIdx = executionSteps.findIndex(
      (s) => s.node.kind === 'businessRuleTask' || /carrier|route|rate|quote/i.test(s.node.name)
    );
    setActiveStepIndex(ruleStepIdx >= 0 ? ruleStepIdx : executionSteps.length > 0 ? 0 : -1);
    const matchText =
      dmnEvaluation?.status === 'SUCCESS'
        ? `Matched Rule #${evaluatedOutcome.matchedRuleNumber} → ${evaluatedOutcome.selectedCarrier} (${formatUsd(evaluatedOutcome.allInDeliveredUsd)})`
        : 'No DMN rule matched current inputs — applied fallback routing';
    setAppliedBanner(`Executed DMN "${activeTable.decisionName}" at ${nowLabel}: ${matchText}`);
    setTimeout(() => setAppliedBanner(null), 4500);
  };

  const handleStartOrTogglePlay = () => {
    if (executionSteps.length === 0) return;
    if (isAutoPlaying) {
      setIsAutoPlaying(false);
      return;
    }
    if (activeStepIndex < 0 || activeStepIndex >= executionSteps.length - 1) {
      setActiveStepIndex(0);
    }
    setIsAutoPlaying(true);
  };

  const handleStepForward = () => {
    setIsAutoPlaying(false);
    setActiveStepIndex((prev) => {
      if (executionSteps.length === 0) return -1;
      return Math.min(executionSteps.length - 1, prev + 1);
    });
  };

  const handleStepBack = () => {
    setIsAutoPlaying(false);
    setActiveStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleResetRunner = () => {
    setIsAutoPlaying(false);
    setActiveStepIndex(-1);
    try {
      const canvas = viewerRef.current?.get('canvas');
      safeFitViewport(canvas, canvasRef.current);
    } catch {
      // ignore
    }
  };

  const syncedLoadPlan = useFreightOpsSyncStore((s) => s.loadPlan);
  const syncedRoutePlan = useFreightOpsSyncStore((s) => s.routePlan);
  const syncRunnerSnapshot = useFreightOpsSyncStore((s) => s.syncRunnerSnapshot);

  const handlePullSyncedOps = () => {
    if (!syncedLoadPlan && !syncedRoutePlan) return;
    const targetPol = syncedRoutePlan?.polCode ?? derivedFormFacts.polCode;
    const targetPod = syncedRoutePlan?.podCode ?? derivedFormFacts.podCode;
    const targetEq: '20DC' | '40DC' | '40HC' =
      syncedLoadPlan?.equipmentType === '20DC' || syncedLoadPlan?.equipmentType === '40DC'
        ? syncedLoadPlan.equipmentType
        : '40HC';
    const targetCbm = syncedLoadPlan?.totalVolumeCbm ?? cargoVolumeCbm;
    const targetWeight = syncedLoadPlan?.totalWeightKg ?? derivedFormFacts.weightKg;

    setCargoVolumeCbm(targetCbm);
    setDmnManualOverrides({});
    setFormValues((prev) => {
      const next = { ...prev };
      for (const field of formFields) {
        const k = field.key.toLowerCase();
        if (/(pol|origin|load)/.test(k)) {
          next[field.key] = targetPol;
        } else if (/(pod|dest|discharg)/.test(k)) {
          next[field.key] = targetPod;
        } else if (/(container|equip)/.test(k)) {
          next[field.key] = targetEq;
        } else if (k.includes('weight')) {
          next[field.key] =
            field.type === 'weightWithUnit'
              ? { value: targetWeight, unit: 'KG' }
              : targetWeight;
        } else if (k.includes('volume') || k.includes('cbm')) {
          next[field.key] = targetCbm;
        }
      }
      return next;
    });
    setAppliedBanner(
      `Applied synced Ops context: ${targetPol} → ${targetPod} · ${syncedLoadPlan?.equipmentType ?? targetEq} (${targetCbm.toFixed(1)} CBM)`
    );
    setTimeout(() => setAppliedBanner(null), 4000);
  };

  const handlePushToQuoteBuilder = () => {
    const eqType: '20DC' | '40DC' | '40HC' | 'LCL' =
      cargoVolumeCbm < 15
        ? 'LCL'
        : evaluatedOutcome.resolvedContainerSize === '20DC' ||
            evaluatedOutcome.resolvedContainerSize === '40DC'
          ? evaluatedOutcome.resolvedContainerSize
          : '40HC';
    syncRunnerSnapshot({
      carrier: evaluatedOutcome.selectedCarrier,
      tradeLane: `${derivedFormFacts.polCode} → ${derivedFormFacts.podCode}`,
      equipmentType: eqType,
      priority: isHazardous ? 'Hazardous' : 'Standard',
      incoterm: derivedFormFacts.incoterm,
      cargoValueUsd: commercialInvoiceUsd,
      hsCode,
      containerCount: syncedLoadPlan?.containerCount ?? 1,
    });
    setAppliedBanner(
      `Pushed ${evaluatedOutcome.selectedCarrier} · ${derivedFormFacts.polCode} → ${derivedFormFacts.podCode} (${eqType}) to Quote Builder.`
    );
    setTimeout(() => setAppliedBanner(null), 4000);
  };

  const handleApplyToSim = () => {
    onApplyDecisionToSimulation?.({
      carrier: evaluatedOutcome.selectedCarrier,
      containerType: evaluatedOutcome.resolvedContainerSize,
      polCode: derivedFormFacts.polCode,
      podCode: derivedFormFacts.podCode,
      totalLandedUsd: evaluatedOutcome.allInDeliveredUsd,
    });
    setAppliedBanner(
      `Synced ${evaluatedOutcome.selectedCarrier} (${evaluatedOutcome.resolvedContainerSize}) · ${formatUsd(evaluatedOutcome.allInDeliveredUsd)} to simulation.`
    );
    setTimeout(() => setAppliedBanner(null), 4000);
  };

  // Apply a Scenario Preset (or batch row) onto Form + Customs state
  const applyScenarioPreset = useCallback(
    (preset: RunnerScenarioPreset) => {
      setActivePresetId(preset.id);
      setCargoVolumeCbm(preset.cargoVolumeCbm);
      setIsHazardous(preset.isHazardous);
      setCommercialInvoiceUsd(preset.commercialInvoiceUsd);
      setHsCode(preset.hsCode);
      setDmnManualOverrides({});
      setFormValues((prev) => {
        const next = { ...prev };
        for (const field of formFields) {
          const k = field.key.toLowerCase();
          if (/(pol|origin|load)/.test(k)) {
            next[field.key] = preset.polCode;
          } else if (/(pod|dest|discharg)/.test(k)) {
            next[field.key] = preset.podCode;
          } else if (/(container|equip)/.test(k)) {
            next[field.key] = preset.containerType;
          } else if (/incoterm/.test(k)) {
            next[field.key] = preset.incoterm;
          } else if (k.includes('weight')) {
            next[field.key] =
              field.type === 'weightWithUnit'
                ? { value: preset.weightKg, unit: 'KG' }
                : preset.weightKg;
          } else if (k.includes('volume') || k.includes('cbm')) {
            next[field.key] = preset.cargoVolumeCbm;
          } else if (k.includes('shipper') && preset.shipperName) {
            next[field.key] = preset.shipperName;
          } else if (k.includes('consignee') && preset.consigneeName) {
            next[field.key] = preset.consigneeName;
          }
        }
        return next;
      });
      setAppliedBanner(`Loaded scenario preset: ${preset.name}`);
      setTimeout(() => setAppliedBanner(null), 3500);
    },
    [formFields]
  );

  const handleSaveCurrentPreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const containerType: '20DC' | '40DC' | '40HC' =
      derivedFormFacts.containerSize === '20DC' || derivedFormFacts.containerSize === '40DC'
        ? derivedFormFacts.containerSize
        : '40HC';
    const preset: RunnerScenarioPreset = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      polCode: derivedFormFacts.polCode,
      podCode: derivedFormFacts.podCode,
      containerType,
      incoterm: derivedFormFacts.incoterm,
      weightKg: derivedFormFacts.weightKg,
      cargoVolumeCbm,
      isHazardous,
      commercialInvoiceUsd,
      hsCode,
    };
    const updated = saveCustomRunnerPreset(preset);
    setCustomPresets(updated);
    setActivePresetId(preset.id);
    setNewPresetName('');
    setIsSavingPreset(false);
    setAppliedBanner(`Saved custom preset "${trimmed}" to local storage.`);
    setTimeout(() => setAppliedBanner(null), 3500);
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets(deleteCustomRunnerPreset(id));
    if (activePresetId === id) setActivePresetId('');
  };

  // Persist evaluated Form → DMN → BPMN run into local SQLite WASM simulation_runs
  const handleSaveRunToSqlite = async () => {
    setIsSavingSqlite(true);
    try {
      const estTransitDays =
        derivedFormFacts.podCode === 'USLAX'
          ? 18
          : derivedFormFacts.podCode === 'ESBCN'
            ? 28
            : derivedFormFacts.podCode === 'USNYC'
              ? 34
              : 32;
      const hazmatBuffer = isHazardous ? 3 : 0;
      const meanDays = estTransitDays + hazmatBuffer;
      const p90Days = meanDays + 5;
      const slaTarget = meanDays + 4;

      const syntheticResult: FclMonteCarloResult = {
        mean: meanDays,
        stdDev: 2.4,
        min: Math.max(10, meanDays - 4),
        max: meanDays + 9,
        p50: meanDays,
        p75: meanDays + 2.5,
        p90: p90Days,
        p95: meanDays + 6.5,
        p99: meanDays + 8.5,
        riskPercentage: isHazardous ? 34 : 18,
        onTimePercentage: isHazardous ? 66 : 82,
        expectedBottleneckDelayDays: isHazardous ? 4.2 : 2.1,
        deterministicBaselineDays: estTransitDays,
        slaTargetDays: slaTarget,
        samplesCount: executionSteps.length || 1,
        distributionModel: 'triangular',
        randomSeed: null,
        bins: [
          { range: `${meanDays - 3}-${meanDays}d`, minDay: meanDays - 3, maxDay: meanDays, count: 4, exceedsSla: false },
          { range: `${meanDays}-${p90Days}d`, minDay: meanDays, maxDay: p90Days, count: 5, exceedsSla: p90Days > slaTarget },
        ],
        bottleneckBreakdown: [
          {
            id: 'dmn-carrier-runner',
            name: `DMN Carrier: ${evaluatedOutcome.selectedCarrier} (${evaluatedOutcome.resolvedContainerSize})`,
            category: 'carrier',
            triggerCount: 1,
            triggerRatePct: 100,
            avgDelayWhenTriggered: isHazardous ? 3 : 1.5,
            avgContributionDays: isHazardous ? 3 : 1.5,
            maxDelayObserved: isHazardous ? 5 : 3,
            shareOfAddedDelayPct: 100,
          },
        ],
        tornadoSensitivity: [],
        computedAt: Date.now(),
      };

      const runnerEquipment: '20DC' | '40DC' | '40HC' | 'LCL' =
        cargoVolumeCbm < 15
          ? 'LCL'
          : evaluatedOutcome.resolvedContainerSize === '20DC' ||
              evaluatedOutcome.resolvedContainerSize === '40DC'
            ? evaluatedOutcome.resolvedContainerSize
            : '40HC';

      await useWorkspaceStore.getState().recordSimulationRun({
        runType: 'form_dmn_bpmn_runner',
        priority: isHazardous ? 'Hazmat DG' : 'Standard',
        destination: `${derivedFormFacts.polCode} → ${derivedFormFacts.podCode} (${evaluatedOutcome.selectedCarrier})`,
        fclVolume: Math.max(1, Math.round(cargoVolumeCbm / 30)),
        result: syntheticResult,
        carrier: evaluatedOutcome.selectedCarrier.replace(/\s*\(Fallback\)\s*/i, '').trim(),
        tradeLane: `${derivedFormFacts.polCode} → ${derivedFormFacts.podCode}`,
        equipmentType: runnerEquipment,
      });

      setAppliedBanner(
        `Saved Form→DMN→BPMN run (${evaluatedOutcome.selectedCarrier} · ${formatUsd(evaluatedOutcome.allInDeliveredUsd)}) to SQLite WASM.`
      );
      setTimeout(() => setAppliedBanner(null), 4500);
    } catch (err) {
      setAppliedBanner(
        `SQLite save failed: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setIsSavingSqlite(false);
    }
  };

  // Build Shipping Document Payload for Commercial Invoice / Packing List / Bill of Lading PDFs
  const buildShippingDocPayload = (): ShippingDocumentPayload => {
    const portLabels: Record<string, string> = {
      CNSHA: 'Shanghai, China',
      CNSZX: 'Shenzhen, China',
      SGSIN: 'Singapore',
      NLRTM: 'Rotterdam, Netherlands',
      DEHAM: 'Hamburg, Germany',
      ESBCN: 'Barcelona, Spain',
      USLAX: 'Los Angeles, USA',
      USNYC: 'New York, USA',
    };
    const findVal = (regex: RegExp, fallback: string) => {
      for (const [k, v] of Object.entries(formValues)) {
        if (regex.test(k.toLowerCase()) && typeof v === 'string' && v.trim()) return v.trim();
      }
      return fallback;
    };
    const hsPreset = HS_TARIFF_PRESETS.find((h) => h.code === hsCode);
    const pdfContainerSize: '20DC' | '40DC' | '40HC' =
      evaluatedOutcome.resolvedContainerSize === '20DC' ||
      evaluatedOutcome.resolvedContainerSize === '40DC'
        ? evaluatedOutcome.resolvedContainerSize
        : '40HC';

    return {
      documentNumber: findVal(/(gsid|ref|booking)/, 'SHP-2026-8841'),
      shipperName: findVal(/shipper/, 'Pacific Precision Mfg. Ltd.'),
      shipperAddress: `${portLabels[derivedFormFacts.polCode] || derivedFormFacts.polCode} Industrial Export Zone`,
      consigneeName: findVal(/consignee/, 'EuroPort Industrial GmbH'),
      consigneeAddress: `${portLabels[derivedFormFacts.podCode] || derivedFormFacts.podCode} Logistics Park`,
      polCode: derivedFormFacts.polCode,
      polName: portLabels[derivedFormFacts.polCode] || derivedFormFacts.polCode,
      podCode: derivedFormFacts.podCode,
      podName: portLabels[derivedFormFacts.podCode] || derivedFormFacts.podCode,
      carrierName: evaluatedOutcome.selectedCarrier,
      serviceLoop: evaluatedOutcome.routingPath,
      incoterm: derivedFormFacts.incoterm,
      containerSize: pdfContainerSize,
      containerCount: 1,
      cargoDescription: hsPreset ? hsPreset.description : 'Industrial Manufactured Components',
      hsCode,
      grossWeightKg: derivedFormFacts.weightKg,
      volumeCbm: derivedFormFacts.cargoVolumeCbm,
      isHazardous,
      declaredCargoValueUsd: commercialInvoiceUsd,
      oceanFreightUsd: evaluatedOutcome.fclBreakdown.totalLandedUsd,
      customsDutyUsd: evaluatedOutcome.customsBreakdown.customsDutyUsd,
      importVatUsd: evaluatedOutcome.customsBreakdown.importVatUsd,
      totalLandedCostUsd: evaluatedOutcome.allInDeliveredUsd,
      transitDays: derivedFormFacts.podCode === 'USLAX' ? 18 : 31,
      matchedDmnRuleSummary: evaluatedOutcome.matchedRuleNumber
        ? `DMN Rule #${evaluatedOutcome.matchedRuleNumber} (${activeTable?.decisionName || 'Carrier Matrix'})`
        : 'Default Fallback Carrier Routing',
    };
  };

  const handleExportShippingPdf = async (docType: 'ci' | 'pl' | 'bl') => {
    setExportingDocType(docType);
    try {
      const payload = buildShippingDocPayload();
      const fileName =
        docType === 'ci'
          ? await exportCommercialInvoicePdf(payload)
          : docType === 'pl'
            ? await exportPackingListPdf(payload)
            : await exportBillOfLadingPdf(payload);
      setAppliedBanner(`Downloaded ${fileName}`);
      setTimeout(() => setAppliedBanner(null), 4000);
    } catch (err) {
      setAppliedBanner(
        `PDF export failed: ${err instanceof Error ? err.message : 'Unable to generate PDF'}`
      );
    } finally {
      setExportingDocType(null);
    }
  };

  // CSV Batch Evaluation Memo & Upload Handler
  const batchSummary = useMemo(
    () => evaluateShipmentBatch(batchRows, activeTable, dmnXmlText),
    [batchRows, activeTable, dmnXmlText]
  );

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseShipmentBatchCsv(text);
      if (parsed.length > 0) {
        setBatchRows(parsed);
        setBatchSourceLabel(`${file.name} (${parsed.length} rows)`);
        setAppliedBanner(`Loaded ${parsed.length} shipments from ${file.name}`);
        setTimeout(() => setAppliedBanner(null), 4000);
      } else {
        setAppliedBanner('CSV contained no valid shipment rows. Check header columns.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const currentStepRecord = activeStepIndex >= 0 ? executionSteps[activeStepIndex] : null;

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-y-auto">
      <style>{`
        @keyframes runnerDashFlow {
          to { stroke-dashoffset: -24; }
        }
        .runner-node-active:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #e0f2fe !important;
          stroke: #0284c7 !important;
          stroke-width: 3.5px !important;
          filter: drop-shadow(0 0 8px rgba(2, 132, 199, 0.45));
        }
        .runner-node-done:not(.djs-connection) .djs-visual > :nth-child(1) {
          fill: #ecfdf5 !important;
          stroke: #10b981 !important;
          stroke-width: 2.5px !important;
        }
        .runner-node-skipped:not(.djs-connection) {
          opacity: 0.32 !important;
        }
        .runner-flow-done .djs-visual > path {
          stroke: #10b981 !important;
          stroke-width: 3px !important;
        }
        .runner-flow-active .djs-visual > path {
          stroke: #0284c7 !important;
          stroke-width: 3.5px !important;
          stroke-dasharray: 7 5 !important;
          animation: runnerDashFlow 0.7s linear infinite !important;
        }
        .runner-flow-skipped {
          opacity: 0.25 !important;
        }
      `}</style>

      {/* Top Header Strip */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>Interactive Form → DMN → BPMN Simulation Runner</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Capture live Camunda Form inputs, evaluate your DMN carrier &amp; routing rules, compute FCL + HS Customs landed cost, and step through the BPMN workflow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Single vs CSV Batch Mode Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setRunnerMode('single')}
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                runnerMode === 'single'
                  ? 'bg-sky-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Play className="w-3 h-3" /> Single Shipment
            </button>
            <button
              id="runner-csv-batch-mode-btn"
              type="button"
              onClick={() => setRunnerMode('batch')}
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                runnerMode === 'batch'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Table2 className="w-3 h-3" /> CSV Batch ({batchRows.length})
            </button>
          </div>

          <span className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hidden md:inline">
            Form: {sources.form} · DMN: {sources.dmn} · BPMN: {sources.bpmn}
          </span>
          {(syncedLoadPlan || syncedRoutePlan) && (
            <button
              type="button"
              onClick={handlePullSyncedOps}
              className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/70 flex items-center gap-1.5 cursor-pointer"
              title="Apply synced Container Load Plan & Maritime Route Map inputs"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Pull Load/Route Sync</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePushToQuoteBuilder}
            className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/70 flex items-center gap-1.5 cursor-pointer"
            title="Push evaluated Runner shipment into Freight Quote Builder"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Push to Quote</span>
          </button>
          <button
            type="button"
            onClick={() => void reloadWorkspaceModels()}
            className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingModels ? 'animate-spin text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>Sync Active Models</span>
          </button>
          {onBackToProcess && (
            <button
              type="button"
              onClick={onBackToProcess}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              Back to Process View
            </button>
          )}
        </div>
      </div>

      {/* Scenario Presets & Shipping Document PDF Strip */}
      {runnerMode === 'single' && (
        <div className="bg-slate-100/80 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
              <Bookmark className="w-3 h-3 text-indigo-600 dark:text-indigo-400" /> Presets:
            </span>
            {BUILT_IN_RUNNER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyScenarioPreset(preset)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  activePresetId === preset.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-500'
                }`}
              >
                {preset.name}
              </button>
            ))}
            {customPresets.map((preset) => (
              <div
                key={preset.id}
                className={`inline-flex items-center rounded-md border text-[11px] font-semibold ${
                  activePresetId === preset.id
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyScenarioPreset(preset)}
                  className="px-2 py-1 cursor-pointer"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCustomPreset(preset.id)}
                  title="Delete custom preset"
                  className="pr-1.5 pl-0.5 py-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}

            {isSavingPreset ? (
              <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-600 rounded-md px-1.5 py-0.5">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentPreset();
                    if (e.key === 'Escape') setIsSavingPreset(false);
                  }}
                  placeholder="Preset name..."
                  autoFocus
                  className="text-[11px] w-32 focus:outline-none bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentPreset}
                  className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsSavingPreset(true)}
                className="px-2 py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-indigo-400 dark:hover:border-indigo-500 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 cursor-pointer bg-white/60 dark:bg-slate-800/60"
              >
                <Plus className="w-3 h-3" /> Save Preset
              </button>
            )}
          </div>

          {/* Operational Freight Document PDF Exports */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-0.5">
              Docs PDF:
            </span>
            <button
              type="button"
              disabled={exportingDocType !== null}
              onClick={() => void handleExportShippingPdf('ci')}
              className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-slate-500 dark:hover:border-slate-500 text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3 h-3 text-slate-600 dark:text-slate-400" />
              {exportingDocType === 'ci' ? 'Exporting...' : 'Invoice'}
            </button>
            <button
              type="button"
              disabled={exportingDocType !== null}
              onClick={() => void handleExportShippingPdf('pl')}
              className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 hover:border-emerald-500 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              {exportingDocType === 'pl' ? 'Exporting...' : 'Packing List'}
            </button>
            <button
              type="button"
              disabled={exportingDocType !== null}
              onClick={() => void handleExportShippingPdf('bl')}
              className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 hover:border-indigo-500 text-[11px] font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
              {exportingDocType === 'bl' ? 'Exporting...' : 'Ocean B/L'}
            </button>
          </div>
        </div>
      )}

      {appliedBanner && (
        <div className="mx-5 mt-3 px-3.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{appliedBanner}</span>
        </div>
      )}

      {/* CSV BATCH MODE VIEW */}
      {runnerMode === 'batch' ? (
        <div className="p-5 space-y-4 flex-1">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Table2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                CSV Batch DMN Carrier &amp; Landed Cost Evaluator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Active dataset: <strong className="text-slate-700 dark:text-slate-200">{batchSourceLabel}</strong> · Evaluated against DMN table{' '}
                <strong className="text-indigo-700 dark:text-indigo-300">{activeTable?.decisionName || 'None'}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvFileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Upload CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setBatchRows(parseShipmentBatchCsv(SAMPLE_BATCH_CSV));
                  setBatchSourceLabel('Sample 10-Shipment Manifest');
                }}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Load Sample 10 Rows
              </button>
              <button
                type="button"
                disabled={batchSummary.rows.length === 0}
                onClick={() => downloadBatchResultsCsv(batchSummary.rows)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5" /> Export Results CSV
              </button>
            </div>
          </div>

          {/* Batch KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Shipments Evaluated</div>
              <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">{batchSummary.totalShipments}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{batchSummary.matchedCount} matched</span> ·{' '}
                <span className="text-amber-600 dark:text-amber-400 font-semibold">{batchSummary.fallbackCount} fallback</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Batch All-In Spend</div>
              <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatUsd(batchSummary.totalAllInUsd)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ocean FCL + HS Duty &amp; VAT</div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Avg Landed Cost / Shipment</div>
              <div className="text-xl font-black font-mono tabular-nums text-indigo-700 dark:text-indigo-400 mt-1">
                {formatUsd(batchSummary.avgAllInUsd)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Across active corridors</div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Carrier Allocation Mix</div>
              <div className="mt-1 space-y-0.5">
                {batchSummary.carrierCounts.slice(0, 3).map((c) => (
                  <div key={c.carrier} className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{c.carrier}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {c.count} ({c.sharePct.toFixed(0)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Batch Results Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">GSID</th>
                    <th className="px-3 py-2.5 font-bold">Corridor</th>
                    <th className="px-3 py-2.5 font-bold">Equip / Hazmat</th>
                    <th className="px-3 py-2.5 font-bold">DMN Carrier &amp; Rule</th>
                    <th className="px-3 py-2.5 font-bold text-right">Ocean FCL</th>
                    <th className="px-3 py-2.5 font-bold text-right">Duty + VAT</th>
                    <th className="px-3 py-2.5 font-bold text-right">All-In USD</th>
                    <th className="px-3 py-2.5 font-bold text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {batchSummary.rows.map((row) => (
                    <tr
                      key={row.gsid}
                      className={row.status === 'FALLBACK' ? 'bg-amber-50/40 dark:bg-amber-950/25' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'}
                    >
                      <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-slate-100">{row.gsid}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                        {row.pol} → {row.pod}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{row.containerType}</span>
                        {row.isHazardous && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            DG
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{row.carrier}</div>
                        <div className="text-[10px] font-mono">
                          {row.status === 'MATCHED' ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Rule #{row.matchedRuleNumber}</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">No DMN Match (Fallback)</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatUsd(row.oceanFreightUsd)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{formatUsd(row.customsDutyVatUsd)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                        {formatUsd(row.allInUsd)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            applyScenarioPreset({
                              id: `batch-${row.gsid}`,
                              name: `${row.gsid} (${row.pol} → ${row.pod})`,
                              polCode: row.pol,
                              podCode: row.pod,
                              containerType: row.containerType,
                              incoterm: 'CIF',
                              weightKg: row.weightKg,
                              cargoVolumeCbm: row.volumeCbm,
                              isHazardous: row.isHazardous,
                              commercialInvoiceUsd: row.invoiceUsd,
                              hsCode: row.hsCode,
                            });
                            setRunnerMode('single');
                          }}
                          className="px-2 py-1 rounded bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/70 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-bold cursor-pointer"
                        >
                          Step BPMN
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
      /* Main 12-Col Grid: Left Form + DMN Input (4 cols) | Right Live DMN Output + BPMN Stepper (8 cols) */
      <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 flex-1">
        {/* LEFT COLUMN: Camunda Form Input + Customs/Hazmat Context */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  1. Camunda Form Inputs
                </h3>
              </div>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 tabular-nums">
                {formFields.length} fields
              </span>
            </div>

            <div className="p-4 space-y-3 max-h-[380px] overflow-y-auto">
              {formFields.map((field) => {
                const val = formValues[field.key];
                return (
                  <div key={field.key}>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {field.label}
                      {field.required && <span className="text-rose-500 ml-0.5">*</span>}
                    </label>

                    {field.type === 'select' || field.type === 'radio' ? (
                      <select
                        value={String(val ?? '')}
                        onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                      >
                        {(field.values || []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'checkbox' ? (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.checked }))}
                          className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
                        />
                        <span>Enabled</span>
                      </label>
                    ) : field.type === 'weightWithUnit' ? (
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={1}
                          value={val?.value ?? 18500}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.key]: { value: Number(e.target.value) || 0, unit: val?.unit || 'KG' },
                            }))
                          }
                          className="flex-1 text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                        />
                        <select
                          value={val?.unit || field.defaultUnit || 'KG'}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.key]: { value: val?.value ?? 18500, unit: e.target.value },
                            }))
                          }
                          className="w-24 text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {(field.unitOptions || [
                            { label: 'KG', value: 'KG' },
                            { label: 'LBS', value: 'LBS' },
                            { label: 'MT', value: 'MT' },
                          ]).map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.value}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={String(val ?? '')}
                        onChange={(e) =>
                          setFormValues((prev) => ({
                            ...prev,
                            [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                          }))
                        }
                        className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}

              {/* Shipment & Customs Enrichment Inputs driving DMN & Landed Cost */}
              <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  DMN &amp; Customs Parameters
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Volume (CBM)</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={cargoVolumeCbm}
                      onChange={(e) => setCargoVolumeCbm(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Invoice (USD)</label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={commercialInvoiceUsd}
                      onChange={(e) => setCommercialInvoiceUsd(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">HS Tariff Code</label>
                  <select
                    value={hsCode}
                    onChange={(e) => setHsCode(e.target.value)}
                    className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {HS_TARIFF_PRESETS.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.code} — {h.description} ({h.defaultDutyRatePercent}% duty)
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Hazardous Cargo (IMDG DG)</span>
                  <input
                    type="checkbox"
                    checked={isHazardous}
                    onChange={(e) => setIsHazardous(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-amber-600 focus:ring-amber-500"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* DMN Input Binding Bridge */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-indigo-50/60 dark:bg-indigo-950/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Cpu className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h3 className="text-xs font-bold text-indigo-950 dark:text-indigo-200 uppercase tracking-wider truncate">
                  2. DMN Carrier Rules Bridge
                </h3>
              </div>
              {decisionTables.length > 1 && (
                <select
                  value={selectedTableId}
                  onChange={(e) => {
                    setSelectedTableId(e.target.value);
                    setDmnManualOverrides({});
                  }}
                  className="text-[11px] border border-indigo-200 dark:border-indigo-700 rounded px-1.5 py-0.5 bg-white dark:bg-slate-900 text-indigo-900 dark:text-indigo-200 max-w-[145px]"
                >
                  {decisionTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.decisionName}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeTable ? (
              <div className="p-4 space-y-2.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{activeTable.decisionName}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Hit Policy: {activeTable.hitPolicy}
                  </span>
                </div>

                <div className="space-y-2">
                  {activeTable.inputs.map((inp) => {
                    const boundVal = mappedDmnInputs[inp.id];
                    return (
                      <div key={inp.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-400 truncate" title={inp.expression}>
                          {inp.label}
                        </span>
                        {inp.allowedValues.length > 0 ? (
                          <select
                            value={String(boundVal ?? '')}
                            onChange={(e) =>
                              setDmnManualOverrides((prev) => ({ ...prev, [inp.id]: e.target.value }))
                            }
                            className="w-36 text-xs border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-slate-50 dark:bg-slate-950 font-medium text-slate-800 dark:text-slate-100"
                          >
                            {!inp.allowedValues.includes(String(boundVal ?? '')) && boundVal !== undefined && (
                              <option value={String(boundVal)}>{String(boundVal)}</option>
                            )}
                            {inp.allowedValues.map((av) => (
                              <option key={av} value={av}>
                                {av}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={inp.typeRef === 'number' || inp.typeRef === 'integer' ? 'number' : 'text'}
                            value={String(boundVal ?? '')}
                            onChange={(e) =>
                              setDmnManualOverrides((prev) => ({ ...prev, [inp.id]: e.target.value }))
                            }
                            className="w-36 text-xs border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-slate-50 dark:bg-slate-950 font-mono text-slate-800 dark:text-slate-100"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    id="runner-execute-dmn-btn"
                    type="button"
                    onClick={handleExecuteDmnRules}
                    className="flex-1 py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Execute DMN Rules</span>
                  </button>
                  {Object.keys(dmnManualOverrides).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDmnManualOverrides({})}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 cursor-pointer px-2"
                    >
                      Reset Overrides
                    </button>
                  )}
                </div>
                {lastExecutedLabel && (
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono text-right">
                    Last executed at {lastExecutedLabel} · {dmnEvaluation?.matchedRules?.length ?? 0} rule(s) matched
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">No DMN decision table detected in active DMN XML.</div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Live DMN Decision Banner + Interactive BPMN Canvas + Step Audit Log */}
        <div className="xl:col-span-8 flex flex-col gap-4 min-w-0">
          {/* Live Evaluated Carrier & Landed Cost KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>DMN Selected Carrier</span>
                {dmnEvaluation?.status === 'SUCCESS' ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono">Rule #{evaluatedOutcome.matchedRuleNumber}</span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-mono">No Match</span>
                )}
              </div>
              <div className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                <Ship className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">{evaluatedOutcome.selectedCarrier}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{evaluatedOutcome.routingPath}</div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Equipment &amp; Ocean Freight
              </div>
              <div className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatUsd(evaluatedOutcome.fclBreakdown.totalLandedUsd)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                1× {evaluatedOutcome.containerLabel} · {derivedFormFacts.polCode} → {derivedFormFacts.podCode}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>HS {evaluatedOutcome.customsBreakdown.hsCode} Duty + VAT</span>
              </div>
              <div className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatUsd(evaluatedOutcome.customsBreakdown.totalCustomsAndTaxUsd)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Duty {formatUsd(evaluatedOutcome.customsBreakdown.customsDutyUsd)} · VAT{' '}
                {formatUsd(evaluatedOutcome.customsBreakdown.importVatUsd)}
              </div>
            </div>

            <div className="bg-slate-900 dark:bg-slate-800 text-white rounded-xl border border-slate-800 dark:border-slate-700 p-3.5 shadow-2xs flex flex-col justify-between">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300 flex items-center justify-between">
                <span>All-In Delivered</span>
                <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-white">
                {formatUsd(evaluatedOutcome.allInDeliveredUsd)}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyToSim}
                  className="flex-1 py-1 px-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Push to Sim
                </button>
                <button
                  id="runner-save-sqlite-btn"
                  type="button"
                  disabled={isSavingSqlite}
                  onClick={() => void handleSaveRunToSqlite()}
                  title="Persist this Form → DMN → BPMN run into local SQLite WASM"
                  className="py-1 px-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-60"
                >
                  <Database className="w-3 h-3" />
                  <span>{isSavingSqlite ? 'Saving...' : 'SQLite'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Interactive BPMN Stepper Canvas */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  3. BPMN Process Execution Canvas
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {activeStepIndex >= 0
                    ? `Step ${activeStepIndex + 1} / ${executionSteps.length}`
                    : `${executionSteps.length} executable nodes`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="hidden sm:inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 mr-1">
                  {([0.5, 1, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setStepSpeed(spd)}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        stepSpeed === spd ? 'bg-slate-800 dark:bg-sky-600 text-white' : 'hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {spd}×
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleStartOrTogglePlay}
                  disabled={executionSteps.length === 0}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isAutoPlaying
                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-sky-600 hover:bg-sky-700 text-white'
                  } disabled:opacity-50`}
                >
                  {isAutoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isAutoPlaying ? 'Pause' : activeStepIndex < 0 ? 'Run Process' : 'Auto-Step'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStepBack}
                  disabled={activeStepIndex <= 0}
                  title="Step Back (Left Arrow)"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleStepForward}
                  disabled={executionSteps.length === 0 || activeStepIndex >= executionSteps.length - 1}
                  title="Step Forward (Right Arrow)"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetRunner}
                  title="Reset"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Active Task Inspector Bar */}
            {currentStepRecord ? (
              <div className="px-4 py-2.5 bg-sky-50/90 dark:bg-sky-950/50 border-b border-sky-100 dark:border-sky-900 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{currentStepRecord.node.name}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-300 truncate">{currentStepRecord.note}</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300 shrink-0">
                  {currentStepRecord.node.rawType}
                </span>
              </div>
            ) : (
              <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Click <strong className="text-slate-700 dark:text-slate-200">Run Process</strong>, <strong className="text-slate-700 dark:text-slate-200">Step Forward</strong>, or press <strong className="text-slate-700 dark:text-slate-200">← / → / Space</strong> to highlight active BPMN tasks.
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <strong className="text-sky-700 dark:text-sky-400">Blue</strong> Active · <strong className="text-emerald-700 dark:text-emerald-400">Green</strong> Done · <strong className="text-slate-400">Faded</strong> Skipped Branch
                </span>
                {dmnEvaluation?.status === 'NO_MATCH' && (
                  <span className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> No DMN rule matched current inputs
                  </span>
                )}
              </div>
            )}

            {/* BPMN Interactive Viewer Surface (styled natively for both light & dark modes) */}
            <div className="relative h-[340px] w-full bg-white dark:bg-slate-900">
              <div ref={canvasRef} className="w-full h-full" />
              {!viewerReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/80 dark:bg-slate-900/85 text-xs text-slate-500 dark:text-slate-400">
                  Loading live BPMN process canvas...
                </div>
              )}
            </div>
          </div>

          {/* Clickable Execution Trace OR Live DMN Carrier Rule Match Matrix */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setBottomPanelView('trace')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    bottomPanelView === 'trace'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Execution Trace ({executionSteps.length})
                </button>
                <button
                  id="runner-dmn-matrix-tab-btn"
                  type="button"
                  onClick={() => setBottomPanelView('dmn-rules')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    bottomPanelView === 'dmn-rules'
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  DMN Rule Match Matrix ({dmnEvaluation?.matchedRules?.length ?? 0}/{activeTable?.rules.length ?? 0} matched)
                </button>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {bottomPanelView === 'trace'
                  ? 'Click any step to jump directly on the BPMN canvas'
                  : `Hit Policy: ${activeTable?.hitPolicy ?? 'FIRST'} · Highlighted rows match current Form inputs`}
              </span>
            </div>

            {bottomPanelView === 'trace' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {executionSteps.map((step, idx) => {
                  const isActive = idx === activeStepIndex;
                  const isDone = activeStepIndex > idx;
                  return (
                    <button
                      key={`${step.node.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setActiveStepIndex(idx);
                      }}
                      className={`text-left p-2.5 rounded-lg border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-400 dark:border-sky-600 ring-1 ring-sky-300 dark:ring-sky-700'
                          : isDone
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {idx + 1}. {step.node.name}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                            isActive
                              ? 'bg-sky-600 text-white'
                              : isDone
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isActive ? 'ACTIVE' : isDone ? 'DONE' : step.node.kind}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{step.note}</p>
                    </button>
                  );
                })}
              </div>
            ) : activeTable && dmnEvaluation ? (
              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-2.5 font-bold">Rule</th>
                      {activeTable.inputs.map((inp) => (
                        <th key={inp.id} className="py-2 px-2.5 font-bold">
                          {inp.label}
                        </th>
                      ))}
                      {activeTable.outputs.map((out) => (
                        <th key={out.id} className="py-2 px-2.5 font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/40">
                          {out.label}
                        </th>
                      ))}
                      <th className="py-2 px-2.5 font-bold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dmnEvaluation.evaluatedRules.map((ruleEval) => {
                      const isPrimaryMatch =
                        dmnEvaluation.matchedRules.length > 0 &&
                        dmnEvaluation.matchedRules[0].rule.id === ruleEval.rule.id;
                      const isMatched = dmnEvaluation.matchedRules.some(
                        (m) => m.rule.id === ruleEval.rule.id
                      );
                      return (
                        <tr
                          key={ruleEval.rule.id}
                          className={
                            isPrimaryMatch
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 font-semibold'
                              : isMatched
                                ? 'bg-sky-50/70 dark:bg-sky-950/35'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                          }
                        >
                          <td className="py-2 px-2.5 font-mono text-[11px] whitespace-nowrap text-slate-900 dark:text-slate-200">
                            #{ruleEval.rule.ruleNumber}
                          </td>
                          {ruleEval.conditions.map((cond, cIdx) => (
                            <td
                              key={`${ruleEval.rule.id}-in-${cIdx}`}
                              title={cond.reason || `Actual: ${String(cond.inputValue ?? '')}`}
                              className={`py-2 px-2.5 font-mono text-[11px] whitespace-nowrap ${
                                cond.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600/80 dark:text-rose-400/80'
                              }`}
                            >
                              {cond.conditionText || '-'}
                            </td>
                          ))}
                          {activeTable.outputs.map((out, oIdx) => (
                            <td
                              key={`${ruleEval.rule.id}-out-${oIdx}`}
                              className="py-2 px-2.5 font-mono text-[11px] text-indigo-900 dark:text-indigo-200 bg-indigo-50/30 dark:bg-indigo-950/25 whitespace-nowrap"
                            >
                              {ruleEval.rule.outputs[oIdx] || '-'}
                            </td>
                          ))}
                          <td className="py-2 px-2.5 text-right whitespace-nowrap text-[10px] font-bold">
                            {isPrimaryMatch ? (
                              <span className="text-emerald-700 dark:text-emerald-400">SELECTED</span>
                            ) : isMatched ? (
                              <span className="text-sky-700 dark:text-sky-400">MATCH</span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500">NO MATCH</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No active DMN decision table rules loaded.
              </div>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
