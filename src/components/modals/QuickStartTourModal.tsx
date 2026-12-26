import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Columns2,
  DollarSign,
  Play,
  ShieldAlert,
  Ship,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';
import {
  seedDemoCustomersToSqlite,
  seedDemoShipmentsToSqlite,
} from '../../lib/sqlitePersistence';

const TOUR_STEPS = [
  {
    title: 'Welcome to Freight Modeler',
    description:
      'Design ocean export/import BPMN workflows, DMN carrier rules, and booking forms — then execute quotes, documents, and risk simulations in one local workspace.',
    icon: <Ship className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />,
  },
  {
    title: 'Form → DMN → BPMN Simulation Runner',
    description:
      'Fill live Camunda Form inputs, evaluate your DMN carrier selection rules with a match matrix, and step through highlighted BPMN process tasks.',
    icon: <Play className="w-7 h-7 text-sky-600 dark:text-sky-400" />,
  },
  {
    title: 'Quotes, FX, Customers & Dossier ZIP',
    description:
      'Compare carrier rates in multiple currencies, apply contract tier discounts saved in SQLite, inspect Incoterms 2020 cost splits, and bundle Quote + Invoice + Packing List + B/L into one ZIP.',
    icon: <DollarSign className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />,
  },
  {
    title: 'Disruption Playbooks & SLA Scorecard',
    description:
      'Apply Suez, Panama, port strike, or blank sailing buffers with one click and benchmark carrier on-time grades in Insights from live SQLite runs.',
    icon: <ShieldAlert className="w-7 h-7 text-amber-600 dark:text-amber-400" />,
  },
  {
    title: 'Split Preview & Command Palette',
    description:
      'Press Cmd/Ctrl+K anytime to jump between tools, quotes, and shipments — or open Split Preview from the header to inspect live Form ↔ DMN ↔ BPMN links.',
    icon: <Columns2 className="w-7 h-7 text-purple-600 dark:text-purple-400" />,
  },
];

interface SampleScenario {
  id: string;
  label: string;
  detail: string;
  lane: string;
  equipment: '20DC' | '40DC' | '40HC' | 'LCL';
  count: number;
  carrier: string;
  incoterm: string;
  cargoValueUsd: number;
  hsCode: string;
  bufferDays: number;
  surchargeUsd: number;
  rerouteMode: string;
}

const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'asia-eu-solar',
    label: 'Asia → EU Solar 40HC',
    detail: '2× 40HC · CIF · Cape diversion buffer (+12d / +$850)',
    lane: 'CNSHA → ESBCN',
    equipment: '40HC',
    count: 2,
    carrier: 'Maersk',
    incoterm: 'CIF',
    cargoValueUsd: 145000,
    hsCode: '8541.43',
    bufferDays: 12,
    surchargeUsd: 850,
    rerouteMode: 'Cape Diversion',
  },
  {
    id: 'tp-urgent-dg',
    label: 'Transpacific Urgent Express',
    detail: '3× 40HC · FOB · Direct mainliner loop',
    lane: 'CNSZX → USNYC',
    equipment: '40HC',
    count: 3,
    carrier: 'Hapag-Lloyd',
    incoterm: 'FOB',
    cargoValueUsd: 260000,
    hsCode: '8507.60',
    bufferDays: 9,
    surchargeUsd: 620,
    rerouteMode: 'Intermodal Landbridge',
  },
  {
    id: 'sg-ham-lcl',
    label: 'Singapore → Hamburg LCL',
    detail: '12 CBM LCL · DDP · Auto parts replenishment',
    lane: 'SGSIN → DEHAM',
    equipment: 'LCL',
    count: 1,
    carrier: 'MSC',
    incoterm: 'DDP',
    cargoValueUsd: 64000,
    hsCode: '8708.99',
    bufferDays: 0,
    surchargeUsd: 0,
    rerouteMode: 'Baseline',
  },
];

export default function QuickStartTourModal() {
  const hasSeenTour = useWorkspaceStore((state) => state.hasSeenTour);
  const setHasSeenTour = useWorkspaceStore((state) => state.setHasSeenTour);
  const [currentStep, setCurrentStep] = useState(0);
  const [loadedScenario, setLoadedScenario] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  if (hasSeenTour) return null;

  const handleLoadScenario = async (sc: SampleScenario) => {
    setIsSeeding(true);
    try {
      await Promise.all([seedDemoShipmentsToSqlite(), seedDemoCustomersToSqlite()]);
      const [pol, pod] = sc.lane.split('→').map((s) => s.trim());
      useFreightOpsSyncStore.getState().syncRoutePlan({
        polCode: pol,
        podCode: pod,
        tradeLane: sc.lane,
        corridorName: sc.rerouteMode,
        transitDays: 28 + sc.bufferDays,
        delayBufferDays: sc.bufferDays,
        disruptionSurchargeUsd: sc.surchargeUsd,
        chokepoints: sc.bufferDays > 0 ? ['Active Disruption Buffer'] : [],
        rerouteMode: sc.rerouteMode,
      });
      useFreightOpsSyncStore.getState().syncRunnerSnapshot({
        carrier: sc.carrier,
        tradeLane: sc.lane,
        equipmentType: sc.equipment,
        priority: sc.bufferDays > 0 ? 'Urgent' : 'Standard',
        incoterm: sc.incoterm,
        cargoValueUsd: sc.cargoValueUsd,
        hsCode: sc.hsCode,
        containerCount: sc.count,
      });
      setLoadedScenario(sc.id);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleNext = () => {
    if (currentStep < TOUR_STEPS.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setHasSeenTour(true);
      setCurrentStep(0);
    }
  };

  const handleClose = () => {
    setHasSeenTour(true);
    setCurrentStep(0);
  };

  const step = TOUR_STEPS[currentStep];

  return (
    <div className="fixed inset-0 z-[98] flex items-center justify-center bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            <Activity className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>
              Guided Tour · Step {currentStep + 1} of {TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close tour"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
              {step.icon}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{step.title}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-1.5">
                {step.description}
              </p>
            </div>
          </div>

          {/* Sample Workspace Scenario Loader */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Load a Sample Workspace Scenario (Optional)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SAMPLE_SCENARIOS.map((sc) => {
                const active = loadedScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={isSeeding}
                    onClick={() => void handleLoadScenario(sc)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-1">
                      <span className="truncate">{sc.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {sc.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Progress Dots & Actions */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === currentStep
                      ? 'w-6 bg-indigo-600 dark:bg-indigo-400'
                      : 'w-1.5 bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>{currentStep === TOUR_STEPS.length - 1 ? 'Start Working' : 'Next'}</span>
                {currentStep === TOUR_STEPS.length - 1 ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
