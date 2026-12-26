/**
 * @fileoverview Model Comparison & Diff Modal - Atlas-Logistics Platform
 * 
 * Provides production-grade comparative analysis:
 * - BPMN: Navigated viewer side-by-side comparison with bpmn-js-differ markers
 * - DMN: Rich Decision Table Diff view with highlighted added/deleted rows, updated
 *   input/output cells, hit policy shifts, and dual unified/split spreadsheet layout,
 *   as well as DRD visual side-by-side compare
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import BpmnViewer from 'bpmn-js/lib/NavigatedViewer';
import DmnViewer from 'dmn-js/lib/NavigatedViewer';
import { diff } from 'bpmn-js-differ';
import { BpmnModdle } from 'bpmn-moddle';
import ErrorBoundary from '../layout/ErrorBoundary';
import { safeApplyCanvasViewport } from '../../lib/viewportUtils';
import DmnTableDiffView from '../dmn/DmnTableDiffView';
import { compareDmnModels } from '../../lib/dmn/dmnTableDiff';
import { Table, Split, Eye, Plus, Minus, Edit2, CheckCircle2, Camera } from 'lucide-react';

interface Props {
  type: 'bpmn' | 'dmn' | 'form';
  versionA: { data?: string; timestamp: number; author: string; viewport?: any };
  versionB: { data?: string; timestamp: number; author: string; viewport?: any };
  onClose: () => void;
}

export default function CompareModal({ type, versionA, versionB, onClose }: Props) {
  const containerARef = useRef<HTMLDivElement>(null);
  const containerBRef = useRef<HTMLDivElement>(null);
  const viewerARef = useRef<any>(null);
  const viewerBRef = useRef<any>(null);
  const [diffStats, setDiffStats] = useState({ added: 0, removed: 0, changed: 0 });
  const [dmnMode, setDmnMode] = useState<'table-diff' | 'drd-visual'>('table-diff');

  const focusViewport = (vp: any) => {
    if (!vp) return;
    try {
      if (viewerARef.current && viewerBRef.current) {
        const canvasA = viewerARef.current.get('canvas');
        const canvasB = viewerBRef.current.get('canvas');
        safeApplyCanvasViewport(canvasA, vp);
        safeApplyCanvasViewport(canvasB, vp);
      }
    } catch (e) {
      console.warn('Could not focus viewport in diff viewer', e);
    }
  };

  // Compute DMN stats if type is DMN
  const dmnDiffSummary = useMemo(() => {
    if (type !== 'dmn') return null;
    try {
      return compareDmnModels(versionA.data || '', versionB.data || '');
    } catch (e) {
      console.warn('Could not compute DMN model diff summary:', e);
      return null;
    }
  }, [type, versionA.data, versionB.data]);

  const [formDiffMode, setFormDiffMode] = useState<'fields' | 'json'>('fields');
  const formDiffSummary = useMemo(() => {
    if (type !== 'form') return null;
    const extract = (raw?: string): Map<string, { key: string; label: string; type: string; required: boolean; rawJson: string }> => {
      const map = new Map<string, { key: string; label: string; type: string; required: boolean; rawJson: string }>();
      if (!raw) return map;
      try {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed?.components) ? parsed.components : [];
        const walk = (items: any[]) => {
          for (const c of items) {
            if (!c || typeof c !== 'object') continue;
            const k = String(c.key || c.id || c.label || `item-${map.size}`);
            map.set(k, {
              key: String(c.key || c.id || '—'),
              label: String(c.label || c.text || c.key || '(unnamed)'),
              type: String(c.type || 'field'),
              required: Boolean(c.validate?.required),
              rawJson: JSON.stringify(c, null, 2),
            });
            if (Array.isArray(c.components)) walk(c.components);
          }
        };
        walk(list);
      } catch {
        // ignore invalid json
      }
      return map;
    };

    const aMap = extract(versionA.data);
    const bMap = extract(versionB.data);
    const allKeys = Array.from(new Set([...aMap.keys(), ...bMap.keys()]));
    const rows = allKeys.map((k) => {
      const a = aMap.get(k);
      const b = bMap.get(k);
      let status: 'added' | 'removed' | 'modified' | 'unchanged' = 'unchanged';
      if (!a && b) status = 'added';
      else if (a && !b) status = 'removed';
      else if (a && b && a.rawJson !== b.rawJson) status = 'modified';
      return { key: k, a, b, status };
    });

    return {
      rows,
      added: rows.filter((r) => r.status === 'added').length,
      removed: rows.filter((r) => r.status === 'removed').length,
      modified: rows.filter((r) => r.status === 'modified').length,
    };
  }, [type, versionA.data, versionB.data]);

  useEffect(() => {
    let viewerA: any;
    let viewerB: any;

    const initBpmn = async () => {
      if (!containerARef.current || !containerBRef.current) return;

      viewerA = new BpmnViewer({ container: containerARef.current });
      viewerB = new BpmnViewer({ container: containerBRef.current });
      viewerARef.current = viewerA;
      viewerBRef.current = viewerB;

      try {
        await viewerA.importXML(versionA.data || '');
        await viewerB.importXML(versionB.data || '');

        // Diffing
        const moddle = new BpmnModdle();
        const { rootElement: defA } = await moddle.fromXML(versionA.data || '');
        const { rootElement: defB } = await moddle.fromXML(versionB.data || '');

        const changes = diff(defA, defB);
        
        let added = 0;
        let removed = 0;
        let changed = 0;

        const canvasA = viewerA.get('canvas');
        const canvasB = viewerB.get('canvas');

        Object.keys(changes._removed || {}).forEach((id) => {
          try { canvasA.addMarker(id, 'diff-removed'); removed++; } catch(e){}
        });

        Object.keys(changes._added || {}).forEach((id) => {
          try { canvasB.addMarker(id, 'diff-added'); added++; } catch(e){}
        });

        Object.keys(changes._changed || {}).forEach((id) => {
          try { canvasA.addMarker(id, 'diff-changed'); } catch(e){}
          try { canvasB.addMarker(id, 'diff-changed'); changed++; } catch(e){}
        });

        Object.keys(changes._layoutChanged || {}).forEach((id) => {
          try { canvasA.addMarker(id, 'diff-layout'); } catch(e){}
          try { canvasB.addMarker(id, 'diff-layout'); } catch(e){}
        });

        setDiffStats({ added, removed, changed });

        // Fit viewports or apply saved snapshot viewport
        if (versionB.viewport) {
          focusViewport(versionB.viewport);
        } else if (versionA.viewport) {
          focusViewport(versionA.viewport);
        } else {
          canvasA.zoom('fit-viewport', 'auto');
          canvasB.zoom('fit-viewport', 'auto');
        }

        // Synchronize panning and zooming
        let isSyncing = false;
        
        viewerA.on('canvas.viewbox.changed', (e: any) => {
          if (isSyncing) return;
          isSyncing = true;
          safeApplyCanvasViewport(canvasB, { viewbox: e?.viewbox });
          isSyncing = false;
        });

        viewerB.on('canvas.viewbox.changed', (e: any) => {
          if (isSyncing) return;
          isSyncing = true;
          safeApplyCanvasViewport(canvasA, { viewbox: e?.viewbox });
          isSyncing = false;
        });

      } catch (err) {
        console.error("Error comparing BPMN", err);
      }
    };

    const initDmnDrd = async () => {
      if (dmnMode !== 'drd-visual') return;
      if (!containerARef.current || !containerBRef.current) return;

      viewerA = new DmnViewer({ container: containerARef.current });
      viewerB = new DmnViewer({ container: containerBRef.current });

      try {
        await viewerA.importXML(versionA.data || '');
        const viewsA = viewerA.getViews();
        if (viewsA?.length > 0) viewerA.open(viewsA[0]);

        await viewerB.importXML(versionB.data || '');
        const viewsB = viewerB.getViews();
        if (viewsB?.length > 0) viewerB.open(viewsB[0]);
      } catch (err) {
        console.error("Error loading DMN DRD", err);
      }
    };

    if (type === 'bpmn') initBpmn();
    if (type === 'dmn' && dmnMode === 'drd-visual') initDmnDrd();

    return () => {
      if (viewerA) viewerA.destroy();
      if (viewerB) viewerB.destroy();
    };
  }, [type, versionA, versionB, dmnMode]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-900/60 dark:bg-slate-950/80 backdrop-blur-sm p-4 sm:p-6 lg:p-8 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 flex-1 rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-gray-200 dark:border-slate-700">
        
        {/* Header */}
        <div className="h-16 px-6 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between bg-gray-50 dark:bg-slate-950/70 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
                <span>Compare Versions ({type.toUpperCase()})</span>
                {type === 'dmn' && (
                  <span className="text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                    Decision Logic Diff
                  </span>
                )}
                {type === 'form' && (
                  <span className="text-[11px] font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-800">
                    Schema Field Diff
                  </span>
                )}
              </h2>

              {/* BPMN Diff Stats */}
              {type === 'bpmn' && (
                <div className="text-xs font-medium text-gray-500 dark:text-slate-400 mt-0.5 space-x-3 tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{diffStats.added} Added</span>
                  <span className="text-rose-500 dark:text-rose-400 font-bold">-{diffStats.removed} Removed</span>
                  <span className="text-amber-600 dark:text-amber-400 font-bold">~{diffStats.changed} Changed</span>
                </div>
              )}

              {/* DMN Diff Stats */}
              {type === 'dmn' && dmnDiffSummary && (
                <div className="text-xs font-medium text-gray-600 dark:text-slate-400 mt-0.5 flex items-center gap-2.5 tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-0.5">
                    <Plus className="w-3 h-3" /> {dmnDiffSummary.overallStats.addedRules} Added
                  </span>
                  <span className="text-rose-700 dark:text-rose-400 font-bold flex items-center gap-0.5">
                    <Minus className="w-3 h-3" /> {dmnDiffSummary.overallStats.deletedRules} Deleted
                  </span>
                  <span className="text-amber-800 dark:text-amber-400 font-bold flex items-center gap-0.5">
                    <Edit2 className="w-3 h-3" /> {dmnDiffSummary.overallStats.modifiedRules} Modified
                  </span>
                  <span className="text-blue-700 dark:text-sky-400 font-medium">
                    {dmnDiffSummary.overallStats.cellUpdates} Value Updates
                  </span>
                </div>
              )}

              {/* Form Diff Stats */}
              {type === 'form' && formDiffSummary && (
                <div className="text-xs font-medium text-gray-600 dark:text-slate-400 mt-0.5 flex items-center gap-2.5 tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">+{formDiffSummary.added} Added</span>
                  <span className="text-rose-700 dark:text-rose-400 font-bold">-{formDiffSummary.removed} Removed</span>
                  <span className="text-amber-700 dark:text-amber-400 font-bold">~{formDiffSummary.modified} Modified</span>
                </div>
              )}
            </div>

            {/* DMN Mode Switcher */}
            {type === 'dmn' && (
              <div className="flex bg-gray-200 dark:bg-slate-800 p-0.5 rounded-lg text-xs font-medium ml-4">
                <button
                  type="button"
                  onClick={() => setDmnMode('table-diff')}
                  className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                    dmnMode === 'table-diff' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 font-bold shadow-2xs' : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Table className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Decision Table Diff
                </button>
                <button
                  type="button"
                  onClick={() => setDmnMode('drd-visual')}
                  className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                    dmnMode === 'drd-visual' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 font-bold shadow-2xs' : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Split className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> DRD Visual Compare
                </button>
              </div>
            )}

            {/* Form Mode Switcher */}
            {type === 'form' && (
              <div className="flex bg-gray-200 dark:bg-slate-800 p-0.5 rounded-lg text-xs font-medium ml-4">
                <button
                  type="button"
                  onClick={() => setFormDiffMode('fields')}
                  className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                    formDiffMode === 'fields' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 font-bold shadow-2xs' : 'text-gray-600 dark:text-slate-400'
                  }`}
                >
                  Field Diff
                </button>
                <button
                  type="button"
                  onClick={() => setFormDiffMode('json')}
                  className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                    formDiffMode === 'json' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 font-bold shadow-2xs' : 'text-gray-600 dark:text-slate-400'
                  }`}
                >
                  Raw JSON
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-200 dark:bg-slate-800 hover:bg-gray-300 dark:hover:bg-slate-700 rounded-lg text-xs font-bold text-gray-800 dark:text-slate-100 transition-colors shadow-2xs cursor-pointer"
            >
              Close Compare
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 flex min-h-0 bg-white dark:bg-slate-900 overflow-hidden">
          {type === 'form' ? (
            formDiffMode === 'fields' && formDiffSummary ? (
              <div className="flex-1 overflow-auto p-4 bg-slate-50 dark:bg-slate-950">
                <table className="w-full text-xs text-left border-collapse bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 font-bold">Field Key</th>
                      <th className="px-3 py-2.5 font-bold">Status</th>
                      <th className="px-3 py-2.5 font-bold">Version A (Older)</th>
                      <th className="px-3 py-2.5 font-bold">Version B (Newer)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {formDiffSummary.rows.map((row) => (
                      <tr
                        key={row.key}
                        className={
                          row.status === 'added'
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/35'
                            : row.status === 'removed'
                              ? 'bg-rose-50/70 dark:bg-rose-950/35'
                              : row.status === 'modified'
                                ? 'bg-amber-50/70 dark:bg-amber-950/35'
                                : ''
                        }
                      >
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">{row.key}</td>
                        <td className="px-3 py-2.5 uppercase font-bold text-[10px]">
                          <span
                            className={
                              row.status === 'added'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : row.status === 'removed'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : row.status === 'modified'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-400'
                            }
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {row.a ? `${row.a.label} (${row.a.type}${row.a.required ? ', required' : ''})` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-900 dark:text-slate-100 font-medium">
                          {row.b ? `${row.b.label} (${row.b.type}${row.b.required ? ', required' : ''})` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 min-h-0">
                <pre className="p-4 overflow-auto text-[11px] font-mono bg-rose-50/30 dark:bg-slate-950 text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {versionA.data || ''}
                </pre>
                <pre className="p-4 overflow-auto text-[11px] font-mono bg-emerald-50/30 dark:bg-slate-950 text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {versionB.data || ''}
                </pre>
              </div>
            )
          ) : type === 'dmn' && dmnMode === 'table-diff' ? (
            /* Rich DMN Table Diff View */
            <div className="flex-1 flex flex-col min-h-0 p-4 bg-gray-50">
              <DmnTableDiffView
                xmlA={versionA.data || ''}
                xmlB={versionB.data || ''}
                versionLabelA={`Older: ${new Date(versionA.timestamp).toLocaleString()} (${versionA.author || 'User'})`}
                versionLabelB={`Newer: ${new Date(versionB.timestamp).toLocaleString()} (${versionB.author || 'User'})`}
                className="h-full"
              />
            </div>
          ) : (
            /* Visual Side-by-Side Diagram Compare */
            <div className="flex-1 flex min-h-0 bg-white">
              {/* Version A */}
              <div className="flex-1 border-r border-gray-200 flex flex-col min-w-0">
                <div className="p-3 bg-rose-50/60 border-b border-rose-100 flex justify-between items-center text-xs text-rose-950 flex-shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">Version A (Older)</span>
                    {versionA.viewport && (
                      <button
                        type="button"
                        onClick={() => focusViewport(versionA.viewport)}
                        className="flex items-center gap-1 text-[10px] bg-rose-100 hover:bg-rose-200 text-rose-800 px-1.5 py-0.5 rounded font-mono font-medium transition-colors"
                        title="Focus camera on Version A viewport"
                      >
                        <Camera className="w-2.5 h-2.5" />
                        <span>{Math.round(versionA.viewport.zoom * 100)}% Focus</span>
                      </button>
                    )}
                  </div>
                  <span>{new Date(versionA.timestamp).toLocaleString()} • {versionA.author}</span>
                </div>
                <div className="flex-1 relative bg-white">
                  <ErrorBoundary>
                    <div ref={containerARef} className="absolute inset-0" />
                  </ErrorBoundary>
                </div>
              </div>

              {/* Version B */}
              <div className="flex-1 flex flex-col min-w-0">
                <div className="p-3 bg-emerald-50/60 border-b border-emerald-100 flex justify-between items-center text-xs text-emerald-950 flex-shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">Version B (Newer)</span>
                    {versionB.viewport && (
                      <button
                        type="button"
                        onClick={() => focusViewport(versionB.viewport)}
                        className="flex items-center gap-1 text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-medium transition-colors"
                        title="Focus camera on Version B viewport"
                      >
                        <Camera className="w-2.5 h-2.5" />
                        <span>{Math.round(versionB.viewport.zoom * 100)}% Focus</span>
                      </button>
                    )}
                  </div>
                  <span>{new Date(versionB.timestamp).toLocaleString()} • {versionB.author}</span>
                </div>
                <div className="flex-1 relative bg-white">
                  <ErrorBoundary>
                    <div ref={containerBRef} className="absolute inset-0" />
                  </ErrorBoundary>
                </div>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
