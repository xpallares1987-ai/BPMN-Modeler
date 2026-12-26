import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { InsightsEmptySvg } from '../illustrations/EmptyStates';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { VersionSnapshot } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { dmnXml, bpmnXml } from '../../data/schemas';

import ErrorBoundary from '../layout/ErrorBoundary';
import { XMLValidator } from 'fast-xml-parser';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import { AlertCircle, CheckCircle, FileCode2, Activity, Layers, Hash, BarChart2, X, FileJson, TrendingUp, FileDown, Check, Database, RefreshCw } from 'lucide-react';
import LeadTimeDistributionChart from '../charts/LeadTimeDistributionChart';
import ResourceAllocationChart from '../charts/ResourceAllocationChart';
import ThroughputChart from '../charts/ThroughputChart';
import { ExecutiveSummaryPreview } from '../insights/ExecutiveSummaryPreview';
import { SqliteHistoricalComparisonPanel } from '../insights/SqliteHistoricalComparisonPanel';
import { CrossLayerValidatorPanel } from '../insights/CrossLayerValidatorPanel';
import { CarrierSlaScorecard } from '../insights/CarrierSlaScorecard';
import {
  InsightsDrilldownBar,
  type InsightsDrilldownFilters,
} from '../insights/InsightsDrilldownBar';
import {
  listSimulationRunsFromSqlite,
  type SqliteSimulationRunDetail,
} from '../../lib/sqlitePersistence';
import {
  compileExecutiveSummaryData,
  exportExecutiveSummaryPdf,
} from '../../lib/executiveSummaryPdf';

function XmlViewerModal({ xml, errorLine, onClose }: { xml: string, errorLine: number, onClose: () => void }) {
  const lines = xml.split('\n');
  const lineRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const viewerInstanceRef = useRef<any>(null);
  
  useEffect(() => {
    if (lineRef.current) {
      lineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [errorLine]);

  useEffect(() => {
    if (!containerRef.current) return;
    import('bpmn-js/lib/NavigatedViewer').then(({ default: BpmnViewer }) => {
      if (!containerRef.current) return;
      viewerRef.current = new BpmnViewer({ container: containerRef.current });
      viewerRef.current.importXML(xml).then(() => {
      const canvas = viewerRef.current.get('canvas');
      canvas.zoom('fit-viewport');
      }).catch(console.error);
    });

    return () => {
      if (viewerRef.current) viewerRef.current.destroy();
    };
  }, [xml]);

  const handleLineClick = (idx: number, lineText: string) => {
    let id: string | null = null;
    
    // Scan upwards from the clicked line (including it) up to 10 lines to find the nearest id="..."
    for (let i = idx; i >= Math.max(0, idx - 10); i--) {
      const match = lines[i].match(/id="([^"]+)"/);
      if (match) {
        id = match[1];
        break;
      }
    }

    if (id && viewerRef.current) {
      try {
        const canvas = viewerRef.current.get('canvas');
        const elementRegistry = viewerRef.current.get('elementRegistry');
        
        // clear previous
        elementRegistry.forEach((el: any) => {
           try { canvas.removeMarker(el.id, 'highlight-error'); } catch(e){}
        });

        canvas.addMarker(id, 'highlight-error');
        const element = elementRegistry.get(id);
        if (element) {
           canvas.zoom(1.5, element);
        }
      } catch(e) {}
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-gray-900/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white dark:bg-slate-900 w-full max-w-5xl h-[90vh] rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden">
        <div className="h-16 px-6 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 flex-shrink-0">
          <div className="flex items-center gap-3">
             <FileJson className="w-5 h-5 text-gray-500 dark:text-slate-400" />
             <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">XML Source Viewer</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors text-gray-500 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="h-1/2 relative bg-gray-50 dark:bg-slate-950 border-b border-gray-200 dark:border-slate-800">
           <div ref={containerRef} className="absolute inset-0" />
        </div>

        <div className="h-1/2 overflow-auto bg-gray-900 p-6 text-sm font-mono text-gray-300">
           {lines.map((line, idx) => {
              const isError = idx + 1 === errorLine;
              return (
                <div 
                  key={idx} 
                  ref={isError ? lineRef : null}
                  onClick={() => handleLineClick(idx, line)}
                  className={`flex cursor-pointer ${isError ? 'bg-red-500/20 text-red-300' : 'hover:bg-gray-800/50'}`}
                >
                  <div className="w-12 flex-shrink-0 text-right pr-4 text-gray-600 select-none">{idx + 1}</div>
                  <div className="whitespace-pre flex-1">{line}</div>
                </div>
              );
           })}
        </div>
      </div>
    </div>
  );


}
const sanitizeXml = (xml: string) => {
  if (!xml) return xml;
  return xml.replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F]/g, "").trim();
};


function HeatmapViewer({ xml }: { xml: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const load = async () => {
      const { default: BpmnViewer } = await import('bpmn-js/lib/NavigatedViewer');
      if (!containerRef.current) return;
      viewerRef.current = new BpmnViewer({ container: containerRef.current });
      if (!xml) return;
      try {
        await viewerRef.current.importXML(xml);
        const canvas = viewerRef.current.get('canvas');
        canvas.zoom('fit-viewport');
        
        const registry = viewerRef.current.get('elementRegistry');
        const tasks = registry.filter((e: any) => e.type.includes('Task'));
        
        // Let's use simple string-based cost estimation like useCostTracker
        tasks.forEach((t: any) => {
          const name = (t.businessObject?.name || '').toLowerCase();
          let cost = 50;
          if (name.includes('customs')) cost = 150;
          else if (name.includes('loading') || name.includes('unloading')) cost = 200;
          else if (name.includes('freight') || name.includes('carriage')) cost = 1200;
          else if (name.includes('packaging')) cost = 100;
          else if (name.includes('insurance')) cost = 450;
          
          let colorClass = 'heatmap-low'; // green
          if (cost >= 400) colorClass = 'heatmap-high'; // red
          else if (cost >= 150) colorClass = 'heatmap-medium'; // yellow
          
          try {
            canvas.addMarker(t.id, colorClass);
          } catch(e) {}
        });
      } catch (e) {
        console.error("Heatmap load error", e);
      }
    };
    load();

    return () => {
      if (viewerRef.current) viewerRef.current.destroy();
    };
  }, [xml]);

  return <div ref={containerRef} className="w-full h-full" />;
}

export default function InsightsTab() {
  const [data, setData] = useState<{name: string, transitTime: number}[]>([]);
  const [activeView, setActiveView] = useState<'executive' | 'metrics' | 'contract' | 'compare' | 'changes' | 'validation' | 'summary' | 'heatmap'>('executive');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [lastExportedPdfName, setLastExportedPdfName] = useState<string | null>(null);
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [reportRefreshTick, setReportRefreshTick] = useState(0);
  const exportResetTimerRef = useRef<number | null>(null);
  
  const [currentBpmn, setCurrentBpmn] = useState<VersionSnapshot | null>(null);
  const [deployedBpmn, setDeployedBpmn] = useState<VersionSnapshot | null>(null);
  const [diffStats, setDiffStats] = useState<{ added: number, removed: number, changed: number, addedDetails?: any[], removedDetails?: any[], changedDetails?: any[] }>({ added: 0, removed: 0, changed: 0, addedDetails: [], removedDetails: [], changedDetails: [] });
  const [validationErrors, setValidationErrors] = useState<any[]>([]);
  const [summaryData, setSummaryData] = useState<{ totalTasks: number; subProcessAvgComplexity: number; elementTypes: { name: string; count: number }[], error?: string } | null>(null);
  const [xmlViewerData, setXmlViewerData] = useState<{xml: string, errorLine: number} | null>(null);

  // Live local SQLite WASM telemetry states & interactive drilldown filters
  const [sqliteRuns, setSqliteRuns] = useState<SqliteSimulationRunDetail[]>([]);
  const [isLoadingSqliteRuns, setIsLoadingSqliteRuns] = useState(false);
  const [drilldownFilters, setDrilldownFilters] = useState<InsightsDrilldownFilters>({
    carrier: 'ALL',
    tradeLane: 'ALL',
    equipment: 'ALL',
  });

  const hasActiveDrilldown =
    drilldownFilters.carrier !== 'ALL' ||
    drilldownFilters.tradeLane !== 'ALL' ||
    drilldownFilters.equipment !== 'ALL';

  const logisticsResources = useWorkspaceStore(state => state.logisticsResources);
  const taskResourceAssignments = useWorkspaceStore(state => state.taskResourceAssignments);
  const sqliteLastSyncedAt = useWorkspaceStore(state => state.sqliteStats?.lastSyncedAt ?? null);

  const loadLocalSqliteMetrics = useCallback(async () => {
    setIsLoadingSqliteRuns(true);
    try {
      const runs = await listSimulationRunsFromSqlite(60);
      setSqliteRuns(runs);
    } catch (err) {
      console.warn('[InsightsTab] Failed to read SQLite simulation runs:', err);
    } finally {
      setIsLoadingSqliteRuns(false);
    }
  }, []);

  useEffect(() => {
    void loadLocalSqliteMetrics();
  }, [loadLocalSqliteMetrics, sqliteLastSyncedAt]);

  // Apply Carrier, Trade Lane, and Equipment Type (20DC / 40DC / 40HC / LCL) drilldown filters
  const filteredSqliteRuns = useMemo(() => {
    return sqliteRuns.filter((run) => {
      if (drilldownFilters.carrier !== 'ALL' && run.carrier !== drilldownFilters.carrier) {
        return false;
      }
      if (drilldownFilters.tradeLane !== 'ALL' && run.trade_lane !== drilldownFilters.tradeLane) {
        return false;
      }
      if (drilldownFilters.equipment !== 'ALL' && run.equipment_type !== drilldownFilters.equipment) {
        return false;
      }
      return true;
    });
  }, [sqliteRuns, drilldownFilters]);

  // Derive LeadTimeDistributionChart data aggregated across all filtered SQLite runs
  const distributionData = useMemo(() => {
    const runsWithBins = filteredSqliteRuns.filter((r) => Array.isArray(r.bins) && r.bins.length > 0);
    if (runsWithBins.length === 1) {
      return runsWithBins[0].bins.map((b) => ({ range: b.range, count: b.count }));
    }
    if (runsWithBins.length > 1) {
      const aggregated = new Map<string, { minDay: number; count: number }>();
      runsWithBins.forEach((run) => {
        run.bins.forEach((b) => {
          const match = b.range.match(/^(\d+)/);
          const minDay = match ? Number(match[1]) : 0;
          const prev = aggregated.get(b.range);
          if (prev) {
            prev.count += b.count;
          } else {
            aggregated.set(b.range, { minDay, count: b.count });
          }
        });
      });
      return Array.from(aggregated.entries())
        .sort((a, b) => a[1].minDay - b[1].minDay)
        .slice(0, 14)
        .map(([range, info]) => ({ range, count: info.count }));
    }
    if (filteredSqliteRuns.length > 0) {
      const buckets = new Map<string, number>();
      filteredSqliteRuns.forEach((r) => {
        const floor = Math.floor(r.p90_days / 5) * 5;
        const label = `${floor}-${floor + 5}d`;
        buckets.set(label, (buckets.get(label) || 0) + 1);
      });
      return Array.from(buckets.entries()).map(([range, count]) => ({ range, count }));
    }
    return [];
  }, [filteredSqliteRuns]);

  // Derive ResourceAllocationChart data directly from workspace logisticsResources & BPMN task assignments
  const resourceData = useMemo(() => {
    const countsByResource = new Map<string, number>();
    Object.values(taskResourceAssignments || {}).forEach((assignment) => {
      if (assignment && Array.isArray(assignment.resourceIds)) {
        assignment.resourceIds.forEach((resId) => {
          if (resId) countsByResource.set(resId, (countsByResource.get(resId) || 0) + 1);
        });
      }
    });
    return (logisticsResources || []).slice(0, 8).map((res) => {
      const assigned = countsByResource.get(res.id) || 1;
      const cap = Math.max(assigned + 2, typeof res.capacityTeu === 'number' && res.capacityTeu > 0 ? Math.min(20, Math.round(res.capacityTeu)) : 6);
      return {
        actor: res.name.length > 18 ? `${res.name.slice(0, 17)}…` : res.name,
        allocated: assigned,
        capacity: cap,
      };
    });
  }, [logisticsResources, taskResourceAssignments]);

  // Derive ThroughputChart (Expected SLA vs Actual P90) directly from chronological filtered SQLite runs
  const throughputData = useMemo(() => {
    return [...filteredSqliteRuns]
      .slice(0, 12)
      .reverse()
      .map((run, idx) => ({
        month: `#${idx + 1} ${run.carrier.split(' ')[0]} (${run.equipment_type})`,
        expected: Number(run.sla_target_days.toFixed(1)),
        actual: Number(run.p90_days.toFixed(1)),
        bottleneckTask: `${run.trade_lane} · ${run.top_bottleneck}`,
      }));
  }, [filteredSqliteRuns]);

  // Filter DMN transit chart when a specific carrier drilldown is selected
  const filteredDmnTransitData = useMemo(() => {
    if (drilldownFilters.carrier === 'ALL') return data;
    const carrierLower = drilldownFilters.carrier.toLowerCase();
    const matches = data.filter((d) => d.name.toLowerCase().includes(carrierLower));
    return matches.length > 0 ? matches : data;
  }, [data, drilldownFilters.carrier]);

  const containerCurrentRef = useRef<HTMLDivElement>(null);
  const containerDeployedRef = useRef<HTMLDivElement>(null);
  const viewerA = useRef<any>(null);
  const viewerB = useRef<any>(null);

  const bpmnVersions = useWorkspaceStore(state => state.bpmnVersions);
  const latestBpmnId = bpmnVersions.length > 0 ? bpmnVersions[0].id : null;
  const defaultCompareId = bpmnVersions.length > 1 ? bpmnVersions[bpmnVersions.length - 1].id : null;
  const [selectedCompareId, setSelectedCompareId] = useState<string | null>(null);
  const deployedBpmnId = selectedCompareId || defaultCompareId;
  
  const dmnVersions = useWorkspaceStore(state => state.dmnVersions);
  const latestDmnId = dmnVersions.length > 0 ? dmnVersions[0].id : null;

  const latestBpmnPayload = useLiveQuery(
    async () => (latestBpmnId ? (await db.payloads.get(latestBpmnId)) ?? null : null),
    [latestBpmnId]
  );
  const deployedBpmnPayload = useLiveQuery(
    async () => (deployedBpmnId ? (await db.payloads.get(deployedBpmnId)) ?? null : null),
    [deployedBpmnId]
  );
  const latestDmnPayload = useLiveQuery(
    async () => (latestDmnId ? (await db.payloads.get(latestDmnId)) ?? null : null),
    [latestDmnId]
  );

  const bpmnData = latestBpmnId && latestBpmnPayload === undefined ? undefined : (latestBpmnPayload?.data || bpmnXml);
  const deployedBpmnData = deployedBpmnId && deployedBpmnPayload === undefined ? undefined : (deployedBpmnPayload?.data || bpmnXml);
  const dmnData = latestDmnId && latestDmnPayload === undefined ? undefined : (latestDmnPayload?.data || dmnXml);

  const workerRef = useRef<Worker | null>(null);
  useEffect(() => {
    workerRef.current = new Worker(new URL('../../workers/insights.worker.ts', import.meta.url), { type: 'module' });
    return () => {
      workerRef.current?.terminate();
      if (exportResetTimerRef.current !== null) {
        window.clearTimeout(exportResetTimerRef.current);
      }
    };
  }, []);

  const executiveReport = useMemo(
    () =>
      compileExecutiveSummaryData({
        dmnXml: dmnData || dmnXml,
        dmnVersions,
        bpmnVersions,
      }),
    [dmnData, dmnVersions, bpmnVersions, reportRefreshTick]
  );

  const handleRefreshExecutiveReport = useCallback(() => {
    setPdfExportError(null);
    setReportRefreshTick((t) => t + 1);
  }, []);

  const handleExportExecutivePdf = useCallback(() => {
    setIsExportingPdf(true);
    setPdfExportError(null);
    try {
      const freshReport = compileExecutiveSummaryData({
        dmnXml: dmnData || dmnXml,
        dmnVersions,
        bpmnVersions,
      });
      const filename = exportExecutiveSummaryPdf(freshReport);
      setLastExportedPdfName(filename);
      setReportRefreshTick((t) => t + 1);
      if (exportResetTimerRef.current !== null) {
        window.clearTimeout(exportResetTimerRef.current);
      }
      exportResetTimerRef.current = window.setTimeout(() => {
        setLastExportedPdfName(null);
      }, 3200);
    } catch (err) {
      setPdfExportError(
        err instanceof Error ? err.message : 'Unable to generate Executive Summary PDF.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  }, [dmnData, dmnVersions, bpmnVersions]);

  useEffect(() => {
    if (dmnData === undefined) return;
    const xmlToLoad = sanitizeXml(dmnData);
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlToLoad, "text/xml");
    
    if (xmlDoc.querySelector('parsererror')) {
      console.warn("Invalid DMN XML structure detected.");
      setData([]);
      return;
    }
    
    const getElementsByLocalName = (node: Document | Element | null, localName: string) => {
      const results: Element[] = [];
      if (!node || typeof node.getElementsByTagName !== 'function') return results;
      const all = node.getElementsByTagName('*');
      if (!all) return results;
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (el && el.localName === localName) {
          results.push(el);
        }
      }
      return results;
    };

    const outputs = getElementsByLocalName(xmlDoc, "output");
    let transitTimeIndex = -1;
    let carrierIndex = -1;

    for (let i = 0; i < outputs.length; i++) {
      if (outputs[i].getAttribute("name") === "TransitTime") transitTimeIndex = i;
      if (outputs[i].getAttribute("name") === "CarrierName") carrierIndex = i;
    }

    const rules = getElementsByLocalName(xmlDoc, "rule");
    const parsedData: {name: string, transitTime: number}[] = [];

    for (let i = 0; i < rules.length; i++) {
       const outputEntries = getElementsByLocalName(rules[i], "outputEntry");
       if (transitTimeIndex >= 0 && outputEntries.length > transitTimeIndex) {
          const textsTransit = getElementsByLocalName(outputEntries[transitTimeIndex], "text");
          const transitText = textsTransit.length > 0 ? textsTransit[0].textContent : null;
          
          let carrierText = `Rule ${i+1}`;
          if (carrierIndex >= 0 && outputEntries.length > carrierIndex) {
            const textsCarrier = getElementsByLocalName(outputEntries[carrierIndex], "text");
            if (textsCarrier.length > 0 && textsCarrier[0].textContent) {
               carrierText = textsCarrier[0].textContent.replace(/"/g, '');
            }
          }
          
          if (transitText) {
             const time = parseInt(transitText, 10);
             if (!isNaN(time)) {
               parsedData.push({ name: carrierText, transitTime: time });
             }
          }
       }
    }
    setData(parsedData);
  }, [dmnData]);

  useEffect(() => {
    if (activeView !== 'compare' || bpmnData === undefined || deployedBpmnData === undefined) return;

    const bpmnHistory = useWorkspaceStore.getState().bpmnVersions;
    const currentMeta = bpmnHistory.length > 0 ? { ...bpmnHistory[0], data: bpmnData } : { id: 'default', timestamp: Date.now(), data: bpmnData, author: 'System', type: 'bpmn' as const };
    const deployedVersion = bpmnHistory.find(v => v.id === deployedBpmnId);
    const deployedMeta = deployedVersion ? { ...deployedVersion, data: deployedBpmnData } : { id: 'default', timestamp: Date.now(), data: deployedBpmnData, author: 'System', type: 'bpmn' as const };

    setCurrentBpmn(currentMeta as any);
    setDeployedBpmn(deployedMeta as any);

    
    const initCompare = async () => {
      if (!workerRef.current) return;
      
      try {
        let canvasA: { addMarker: (id: string, cls: string) => void; zoom: (mode: string, center?: string) => void } | undefined;
        let canvasB: { addMarker: (id: string, cls: string) => void; zoom: (mode: string, center?: string) => void } | undefined;
        if (activeView === 'compare') {
          if (!containerDeployedRef.current || !containerCurrentRef.current) return;
          containerDeployedRef.current.innerHTML = '';
          containerCurrentRef.current.innerHTML = '';
          const { default: BpmnViewer } = await import('bpmn-js/lib/NavigatedViewer');
          viewerA.current = new BpmnViewer({ container: containerDeployedRef.current });
          viewerB.current = new BpmnViewer({ container: containerCurrentRef.current });
          await viewerA.current.importXML(sanitizeXml(deployedMeta.data));
          await viewerB.current.importXML(sanitizeXml(currentMeta.data));
          canvasA = viewerA.current.get('canvas');
          canvasB = viewerB.current.get('canvas');
        }
        
        const reqId = Date.now().toString();
        const handler = (e: MessageEvent) => {
          if (e.data.id === reqId) {
             workerRef.current?.removeEventListener('message', handler);
             if (e.data.error) {
                console.error("Diff Error", e.data.error);
                return;
             }
             const { added, removed, changed, layoutChanged, addedDetails, removedDetails, changedDetails } = e.data.result;
             
             if (activeView === 'compare' && canvasA && canvasB) {
               let cAdded=0, cRemoved=0, cChanged=0;
               removed.forEach((id: string) => { try { canvasA!.addMarker(id, 'diff-removed'); cRemoved++; } catch {} });
               added.forEach((id: string) => { try { canvasB!.addMarker(id, 'diff-added'); cAdded++; } catch {} });
               changed.forEach((id: string) => { try { canvasA!.addMarker(id, 'diff-changed'); } catch {}; try { canvasB!.addMarker(id, 'diff-changed'); cChanged++; } catch {} });
               layoutChanged.forEach((id: string) => { try { canvasA!.addMarker(id, 'diff-layout'); } catch {}; try { canvasB!.addMarker(id, 'diff-layout'); } catch {} });
               canvasA.zoom('fit-viewport', 'auto');
               canvasB.zoom('fit-viewport', 'auto');
               setDiffStats({ added: cAdded, removed: cRemoved, changed: cChanged, addedDetails, removedDetails, changedDetails });
             } else {
               setDiffStats({ added: added.length, removed: removed.length, changed: changed.length, addedDetails, removedDetails, changedDetails });
             }
          }
        };
        workerRef.current.addEventListener('message', handler);
        workerRef.current.postMessage({ type: 'COMPARE', id: reqId, payload: { currentXml: sanitizeXml(currentMeta.data), deployedXml: sanitizeXml(deployedMeta.data) } });
      } catch (err) {
        console.error("Error init diff", err);
      }
    };

    
    const timer = setTimeout(() => { initCompare(); }, 100);
    return () => {
      clearTimeout(timer);
      if (viewerA.current) viewerA.current.destroy();
      if (viewerB.current) viewerB.current.destroy();
    };
  }, [activeView, bpmnData, deployedBpmnData, deployedBpmnId]);

  useEffect(() => {
    if (activeView !== 'validation' || bpmnData === undefined) return;
    
    const timer = setTimeout(() => {
      const currentXml = sanitizeXml(bpmnData);
      try {
        const result = XMLValidator.validate(currentXml, { allowBooleanAttributes: true });
        if (result === true) {
          setValidationErrors([]);
        } else {
          setValidationErrors([result.err]);
        }
      } catch (error: any) {
        setValidationErrors([{ code: 'Exception', msg: error.message }]);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [activeView, bpmnData]);

  useEffect(() => {
    if (activeView !== 'summary' || bpmnData === undefined || !workerRef.current) return;
    const currentXml = sanitizeXml(bpmnData);
    
    // Quick DOMParser check for invalidity warning
    const testParser = new DOMParser();
    const doc = testParser.parseFromString(currentXml, 'text/xml');
    if (doc.querySelector('parsererror')) {
      setSummaryData({ totalTasks: 0, subProcessAvgComplexity: 0, elementTypes: [], error: 'invalid_xml' });
      return;
    }
    
    const reqId = Date.now().toString();
    const handler = (e: MessageEvent) => {
      if (e.data.id === reqId) {
         workerRef.current?.removeEventListener('message', handler);
         if (e.data.error) {
           console.error("Summary error", e.data.error);
           setSummaryData(null);
           return;
         }
         setSummaryData(e.data.result);
      }
    };
    workerRef.current.addEventListener('message', handler);
    workerRef.current.postMessage({ type: 'SUMMARY', id: reqId, payload: { currentXml } });
    
    return () => {
       workerRef.current?.removeEventListener('message', handler);
    };
  }, [activeView, bpmnData]);

  return (
    <>
      {xmlViewerData && (
        <XmlViewerModal 
          xml={xmlViewerData.xml} 
          errorLine={xmlViewerData.errorLine} 
          onClose={() => setXmlViewerData(null)} 
        />
      )}
    <div className="flex-1 flex flex-col min-w-0 bg-gray-50 dark:bg-slate-950 h-full overflow-hidden">
      <div className="h-16 px-6 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-white dark:bg-slate-900 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-purple-100 dark:bg-purple-950/60 rounded-lg text-purple-600 dark:text-purple-400 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100 truncate">Process Insights</h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {pdfExportError && (
            <span className="text-xs font-medium text-rose-600 dark:text-rose-400 max-w-xs truncate" title={pdfExportError}>
              {pdfExportError}
            </span>
          )}
          <button
            id="insights-header-export-pdf-btn"
            type="button"
            disabled={isExportingPdf}
            onClick={handleExportExecutivePdf}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            title="Compile FCL landed cost breakdown, IMO carbon ratings, and DMN decision audit trails into an executive PDF"
          >
            {lastExportedPdfName ? (
              <>
                <Check className="w-4 h-4" />
                <span>PDF Exported</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>{isExportingPdf ? 'Generating PDF...' : 'Export Executive PDF'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="h-14 border-b border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center flex-shrink-0 overflow-x-auto">
        <div className="flex space-x-6 h-full">
          <button
            id="insights-tab-executive"
            type="button"
            onClick={() => setActiveView('executive')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'executive' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Executive Summary
          </button>
          <button 
            type="button"
            onClick={() => setActiveView('metrics')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'metrics' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            SQLite Analytics &amp; Runs
          </button>
          <button 
            id="insights-tab-contract"
            type="button"
            onClick={() => setActiveView('contract')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'contract' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Contract Audit
          </button>
          <button 
            type="button"
            onClick={() => setActiveView('compare')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'compare' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Visual Diff
          </button>
          <button 
            type="button"
            onClick={() => setActiveView('changes')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'changes' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Changes Summary
          </button>

          <button 
            type="button"
            onClick={() => setActiveView('validation')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'validation' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Schema Validation
          </button>
          <button 
            type="button"
            onClick={() => setActiveView('summary')}
            className={`text-sm font-semibold h-12 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeView === 'summary' ? 'border-blue-600 text-blue-700 dark:text-blue-400 dark:border-blue-400' : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200'}`}
          >
            Workflow Summary
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-8 flex flex-col items-center">
        {activeView === 'executive' && (
          <ExecutiveSummaryPreview
            report={executiveReport}
            isExporting={isExportingPdf}
            lastExportedFilename={lastExportedPdfName}
            onExportPdf={handleExportExecutivePdf}
            onRefreshData={handleRefreshExecutiveReport}
          />
        )}

        {activeView === 'contract' && <CrossLayerValidatorPanel />}

        {activeView === 'metrics' && (
          <div className="max-w-5xl w-full space-y-6">
            <InsightsDrilldownBar
              allRuns={sqliteRuns}
              filteredRuns={filteredSqliteRuns}
              filters={drilldownFilters}
              onChangeFilters={setDrilldownFilters}
              onRefreshRuns={() => void loadLocalSqliteMetrics()}
              isLoading={isLoadingSqliteRuns}
            />

            <CarrierSlaScorecard
              runs={filteredSqliteRuns}
              onRefresh={() => void loadLocalSqliteMetrics()}
            />

            <SqliteHistoricalComparisonPanel
              runs={filteredSqliteRuns}
              totalRunCount={sqliteRuns.length}
              hasActiveFilters={hasActiveDrilldown}
              onClearFilters={() =>
                setDrilldownFilters({ carrier: 'ALL', tradeLane: 'ALL', equipment: 'ALL' })
              }
              isLoading={isLoadingSqliteRuns}
              onRefresh={() => void loadLocalSqliteMetrics()}
            />

            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-gray-200 dark:border-slate-800">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                <div>
                  <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2">
                    <Database className="w-5 h-5 text-emerald-600" />
                    <span>Live Local Execution Analytics</span>
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    SQLite WASM Telemetry · {filteredSqliteRuns.length} of {sqliteRuns.length} runs active
                    {hasActiveDrilldown ? ' · Filtered slice' : ' · All lanes & equipment'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadLocalSqliteMetrics()}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-xs font-semibold text-gray-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    title="Reload SQLite analytics"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSqliteRuns ? 'animate-spin text-emerald-600' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {(!distributionData.length && !resourceData.length && !throughputData.length && filteredDmnTransitData.length === 0) ? (
                <div className="h-64 flex items-center justify-center text-gray-400 flex-col gap-3">
                  <InsightsEmptySvg />
                  <h3 className="text-base font-bold text-gray-800 dark:text-slate-100">No Local Simulation Telemetry Yet</h3>
                  <p className="text-xs text-gray-500 max-w-sm text-center">
                    Click <strong>Log Multi-Lane Suite (6 Runs)</strong> above or run any simulation in the Simulation tab to populate live SQLite charts.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {throughputData.length > 0 && <ThroughputChart data={throughputData} />}
                  {distributionData.length > 0 && <LeadTimeDistributionChart data={distributionData} />}
                  {resourceData.length > 0 && <ResourceAllocationChart data={resourceData} />}
                  
                  {filteredDmnTransitData.length > 0 && (
                    <div className="mt-8 border-t border-gray-100 dark:border-slate-800 pt-6">
                      <div className="flex items-baseline justify-between gap-2 mb-2">
                        <h3 className="text-md font-bold text-gray-800 dark:text-slate-100">
                          Estimated Transit Time Insights (DMN)
                        </h3>
                        {drilldownFilters.carrier !== 'ALL' && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Filtered to carrier: {drilldownFilters.carrier}
                          </span>
                        )}
                      </div>
                      <div className="h-80 w-full mt-4">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={filteredDmnTransitData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                            <Tooltip 
                              cursor={{ fill: '#F3F4F6' }}
                              contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}
                            />
                            <Bar dataKey="transitTime" fill="#2563EB" radius={[4, 4, 0, 0]} name="Transit Time (Days)" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        
        {activeView === 'heatmap' && (
          <div className="max-w-7xl w-full h-full min-h-[600px] flex flex-col bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 overflow-hidden">
            <div className="h-16 px-6 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 flex-shrink-0">
              <div>
                <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">Operational Cost Heatmap</h2>
                <div className="text-xs font-medium text-gray-500 dark:text-slate-400 mt-0.5 space-x-3">
                  <span className="text-green-600 dark:text-emerald-400 font-bold">Automated / Low Cost</span>
                  <span className="text-yellow-600 dark:text-amber-400 font-bold">Medium Cost</span>
                  <span className="text-red-600 dark:text-rose-400 font-bold">Manual / High Cost</span>
                </div>
              </div>
            </div>
            <div className="flex-1 relative bg-white dark:bg-slate-900 p-4">
               <HeatmapViewer xml={bpmnData ?? ''} />
            </div>
          </div>
        )}

        {activeView === 'compare' && (
          <div className="max-w-7xl w-full h-full min-h-[600px] flex flex-col bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 overflow-hidden">
            <div className="h-16 px-6 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 flex-shrink-0">
              <div>
                <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">BPMN Visual Diff</h2>
                <div className="text-xs font-medium text-gray-500 dark:text-slate-400 mt-0.5 space-x-3">
                  <span className="text-green-600 dark:text-emerald-400 font-bold">+{diffStats.added} Added</span>
                  <span className="text-red-500 dark:text-rose-400 font-bold">-{diffStats.removed} Removed</span>
                  <span className="text-yellow-600 dark:text-amber-400 font-bold">~{diffStats.changed} Changed</span>
                </div>
              </div>
            </div>

            <div className="flex-1 flex flex-col md:flex-row min-h-0 bg-white dark:bg-slate-900">
              <div className="flex-1 border-b md:border-b-0 md:border-r border-gray-200 dark:border-slate-800 flex flex-col min-w-0">
                <div className="p-3 bg-red-50/30 dark:bg-rose-950/30 border-b border-red-100 dark:border-rose-900/50 flex flex-wrap gap-2 justify-between items-center text-xs text-gray-600 dark:text-slate-300 flex-shrink-0">
                  
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-red-800 dark:text-rose-300">Compare With:</span>
                    <select
                      value={deployedBpmnId || ''}
                      onChange={(e) => setSelectedCompareId(e.target.value)}
                      className="bg-red-100 dark:bg-rose-950 border border-red-200 dark:border-rose-800 text-red-800 dark:text-rose-200 text-xs rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-red-400 font-medium"
                    >
                      {bpmnVersions.length > 1 ? bpmnVersions.slice(1).map((v, i) => (
                        <option key={v.id} value={v.id}>
                          {v.description ? v.description.substring(0, 20) + (v.description.length > 20 ? '...' : '') : `Snapshot ${bpmnVersions.length - i - 1}`}
                        </option>
                      )) : <option value="">No snapshots</option>}
                    </select>
                  </div>

                  <span>{deployedBpmn ? `${new Date(deployedBpmn.timestamp).toLocaleString()} • ${deployedBpmn.author}` : ''}</span>
                </div>
                <div className="flex-1 relative bg-white dark:bg-slate-900 min-h-[260px]">
                  <ErrorBoundary>
                    <div ref={containerDeployedRef} className="absolute inset-0" />
                  </ErrorBoundary>
                </div>
              </div>
              
              <div className="flex-1 flex flex-col min-w-0">
                <div className="p-3 bg-green-50/30 dark:bg-emerald-950/30 border-b border-green-100 dark:border-emerald-900/50 flex flex-wrap gap-2 justify-between items-center text-xs text-gray-600 dark:text-slate-300 flex-shrink-0">
                  <span className="font-bold text-green-800 dark:text-emerald-300">Current Model</span>
                  <span>{currentBpmn ? `${new Date(currentBpmn.timestamp).toLocaleString()} • ${currentBpmn.author}` : ''}</span>
                </div>
                <div className="flex-1 relative bg-white dark:bg-slate-900 min-h-[260px]">
                  <ErrorBoundary>
                    <div ref={containerCurrentRef} className="absolute inset-0" />
                  </ErrorBoundary>
                </div>
              </div>
            </div>
          </div>
        )}

        
        {activeView === 'changes' && (
          <div className="max-w-4xl w-full flex flex-col bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 overflow-hidden min-h-[500px]">
            <div className="h-auto sm:h-16 px-6 py-3 sm:py-0 border-b border-gray-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 flex-shrink-0">
              <div>
                <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">Changes Summary</h2>
                <p className="text-sm text-gray-500 dark:text-slate-400">Text-based report of additions, removals, and modifications.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-gray-600 dark:text-slate-300 text-sm mr-2">Compare With:</span>
                <select
                  value={deployedBpmnId || ''}
                  onChange={(e) => setSelectedCompareId(e.target.value)}
                  className="bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-800 dark:text-slate-100 text-sm rounded px-2 py-1 outline-none focus:ring-1 focus:ring-blue-400 font-medium"
                >
                  {bpmnVersions.length > 1 ? bpmnVersions.slice(1).map((v, i) => (
                    <option key={v.id} value={v.id}>
                      {v.description ? v.description.substring(0, 30) + (v.description.length > 30 ? '...' : '') : `Snapshot ${bpmnVersions.length - i - 1}`}
                    </option>
                  )) : <option value="">No snapshots</option>}
                </select>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 bg-gray-50 dark:bg-slate-950/60">
              <div className="space-y-6">
                {/* Additions */}
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/50 px-4 py-2.5 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500" />
                    <h3 className="font-bold text-emerald-800 dark:text-emerald-300">Additions ({diffStats.addedDetails?.length || 0})</h3>
                  </div>
                  <div className="p-4">
                    {diffStats.addedDetails && diffStats.addedDetails.length > 0 ? (
                      <ul className="space-y-2">
                        {diffStats.addedDetails.map((item, idx) => (
                          <li key={idx} className="flex flex-col text-sm border-l-2 border-emerald-300 dark:border-emerald-700 pl-3 py-1">
                            <span className="font-semibold text-gray-800 dark:text-slate-100">{item.name}</span>
                            <span className="text-xs text-gray-500 dark:text-slate-400 font-mono">{item.type} &middot; {item.id}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500 dark:text-slate-400 italic">No additions detected.</p>
                    )}
                  </div>
                </div>

                {/* Removals */}
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="bg-red-50 dark:bg-rose-950/40 border-b border-red-100 dark:border-rose-900/50 px-4 py-2.5 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    <h3 className="font-bold text-red-800 dark:text-rose-300">Removals ({diffStats.removedDetails?.length || 0})</h3>
                  </div>
                  <div className="p-4">
                    {diffStats.removedDetails && diffStats.removedDetails.length > 0 ? (
                      <ul className="space-y-2">
                        {diffStats.removedDetails.map((item, idx) => (
                          <li key={idx} className="flex flex-col text-sm border-l-2 border-red-300 dark:border-rose-700 pl-3 py-1">
                            <span className="font-semibold text-gray-800 dark:text-slate-100">{item.name}</span>
                            <span className="text-xs text-gray-500 dark:text-slate-400 font-mono">{item.type} &middot; {item.id}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500 dark:text-slate-400 italic">No removals detected.</p>
                    )}
                  </div>
                </div>

                {/* Modifications */}
                <div className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 shadow-sm overflow-hidden">
                  <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-100 dark:border-amber-900/50 px-4 py-2.5 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-amber-500" />
                    <h3 className="font-bold text-amber-800 dark:text-amber-300">Modifications ({diffStats.changedDetails?.length || 0})</h3>
                  </div>
                  <div className="p-4">
                    {diffStats.changedDetails && diffStats.changedDetails.length > 0 ? (
                      <ul className="space-y-2">
                        {diffStats.changedDetails.map((item, idx) => (
                          <li key={idx} className="flex flex-col text-sm border-l-2 border-amber-300 dark:border-amber-700 pl-3 py-1">
                            <span className="font-semibold text-gray-800 dark:text-slate-100">{item.name}</span>
                            <span className="text-xs text-gray-500 dark:text-slate-400 font-mono">{item.type} &middot; {item.id}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500 dark:text-slate-400 italic">No modifications detected.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeView === 'validation' && (
          <div className="max-w-4xl w-full bg-white dark:bg-slate-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800">
            <h2 className="text-xl font-bold text-gray-800 dark:text-slate-100 mb-2">BPMN 2.0 Schema Validation</h2>
            <p className="text-sm text-gray-500 dark:text-slate-400 mb-6">Real-time strict schema validation of the active BPMN XML using fast-xml-parser.</p>
            
            {validationErrors.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 bg-green-50 dark:bg-emerald-950/30 border border-green-200 dark:border-emerald-900/60 rounded-lg">
                <CheckCircle className="w-12 h-12 text-green-500 dark:text-emerald-400 mb-4" />
                <h3 className="text-lg font-bold text-green-800 dark:text-emerald-300">Schema is Valid</h3>
                <p className="text-sm text-green-600 dark:text-emerald-400 mt-1 text-center">The current BPMN model complies with XML structure rules.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-rose-950/30 border border-red-200 dark:border-rose-900/60 rounded-lg text-red-800 dark:text-rose-200">
                  <AlertCircle className="w-6 h-6 flex-shrink-0 text-red-600 dark:text-rose-400" />
                  <div>
                    <h3 className="font-bold">Invalid XML Structure Detected</h3>
                    <p className="text-sm text-red-700 dark:text-rose-300">The model contains well-formedness errors and cannot be parsed. Click on an error below to view the source XML.</p>
                  </div>
                </div>
                <div className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-red-400 font-mono text-sm">
                  {validationErrors.map((err, i) => (
                    <div 
                      key={i} 
                      className="mb-2 last:mb-0 p-3 rounded bg-gray-800 border border-gray-700 cursor-pointer hover:bg-gray-700 transition-colors"
                      onClick={() => {
                         if (err.line && bpmnData) {
                            setXmlViewerData({ xml: sanitizeXml(bpmnData), errorLine: err.line });
                         }
                      }}
                    >
                      <span className="text-red-500 font-bold">Error {err.code}:</span> {err.msg}
                      {err.line && <span className="text-gray-400 ml-2 text-blue-400 underline decoration-blue-500/50">(Line {err.line}, Col {err.col})</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'summary' && summaryData && summaryData.error === 'invalid_xml' && (
          <div className="max-w-4xl w-full bg-white dark:bg-slate-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800">
            <h2 className="text-xl font-bold text-gray-800 dark:text-slate-100 mb-2">BPMN Workflow Summary</h2>
            <div className="flex items-center gap-3 p-4 mt-6 bg-red-50 dark:bg-rose-950/30 border border-red-200 dark:border-rose-900/60 rounded-lg text-red-800 dark:text-rose-200">
               <AlertCircle className="w-6 h-6 flex-shrink-0 text-red-600 dark:text-rose-400" />
               <div>
                 <h3 className="font-bold">Schema is Malformed or Unsupported</h3>
                 <p className="text-sm text-red-700 dark:text-rose-300">The model contains well-formedness errors and cannot be parsed. Please check the Schema Validation tab.</p>
               </div>
            </div>
          </div>
        )}

        {activeView === 'summary' && summaryData && !summaryData.error && (
          <div className="max-w-4xl w-full bg-white dark:bg-slate-900 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800">
            <h2 className="text-xl font-bold text-gray-800 dark:text-slate-100 mb-2">BPMN Workflow Summary</h2>
            <p className="text-sm text-gray-500 dark:text-slate-400 mb-8">High-level structural analysis of the current process model.</p>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
              <div className="bg-blue-50 dark:bg-blue-950/35 border border-blue-100 dark:border-blue-900/60 rounded-lg p-6 flex flex-col items-center justify-center text-center">
                <Hash className="w-8 h-8 text-blue-500 dark:text-blue-400 mb-2" />
                <div className="text-4xl font-black text-blue-900 dark:text-blue-200">{summaryData.totalTasks}</div>
                <div className="text-sm font-semibold text-blue-700 dark:text-blue-300 mt-1 uppercase tracking-wider">Total Tasks</div>
              </div>
              <div className="bg-purple-50 dark:bg-purple-950/35 border border-purple-100 dark:border-purple-900/60 rounded-lg p-6 flex flex-col items-center justify-center text-center">
                <Layers className="w-8 h-8 text-purple-500 dark:text-purple-400 mb-2" />
                <div className="text-4xl font-black text-purple-900 dark:text-purple-200">{summaryData.subProcessAvgComplexity}</div>
                <div className="text-sm font-semibold text-purple-700 dark:text-purple-300 mt-1 uppercase tracking-wider">Avg Sub-Process Elements</div>
              </div>
            </div>

            <h3 className="text-md font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2"><BarChart2 className="w-5 h-5 text-gray-500 dark:text-slate-400" /> Most Used Element Types</h3>
            <div className="space-y-3">
              {summaryData.elementTypes.map((t, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded bg-gray-200 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-gray-600 dark:text-slate-200">{idx + 1}</div>
                    <span className="font-medium text-gray-700 dark:text-slate-200">{t.name}</span>
                  </div>
                  <span className="font-bold text-gray-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-3 py-1 rounded shadow-sm border border-gray-200 dark:border-slate-700">{t.count}</span>
                </div>
              ))}
              {summaryData.elementTypes.length === 0 && (
                <div className="text-gray-500 dark:text-slate-400 italic text-sm py-4 text-center">No structural elements found.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}
