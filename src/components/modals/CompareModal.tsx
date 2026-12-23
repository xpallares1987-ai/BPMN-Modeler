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
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-900/60 backdrop-blur-sm p-4 sm:p-6 lg:p-8 animate-fade-in">
      <div className="bg-white flex-1 rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-gray-200">
        
        {/* Header */}
        <div className="h-16 px-6 border-b border-gray-200 flex items-center justify-between bg-gray-50 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div>
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <span>Compare Versions ({type.toUpperCase()})</span>
                {type === 'dmn' && (
                  <span className="text-[11px] font-semibold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200">
                    Decision Logic Diff
                  </span>
                )}
              </h2>

              {/* BPMN Diff Stats */}
              {type === 'bpmn' && (
                <div className="text-xs font-medium text-gray-500 mt-0.5 space-x-3">
                  <span className="text-emerald-600 font-bold">+{diffStats.added} Added</span>
                  <span className="text-rose-500 font-bold">-{diffStats.removed} Removed</span>
                  <span className="text-amber-600 font-bold">~{diffStats.changed} Changed</span>
                </div>
              )}

              {/* DMN Diff Stats */}
              {type === 'dmn' && dmnDiffSummary && (
                <div className="text-xs font-medium text-gray-600 mt-0.5 flex items-center gap-2.5">
                  <span className="text-emerald-700 font-bold flex items-center gap-0.5">
                    <Plus className="w-3 h-3" /> {dmnDiffSummary.overallStats.addedRules} Added
                  </span>
                  <span className="text-rose-700 font-bold flex items-center gap-0.5">
                    <Minus className="w-3 h-3" /> {dmnDiffSummary.overallStats.deletedRules} Deleted
                  </span>
                  <span className="text-amber-800 font-bold flex items-center gap-0.5">
                    <Edit2 className="w-3 h-3" /> {dmnDiffSummary.overallStats.modifiedRules} Modified
                  </span>
                  <span className="text-blue-700 font-medium">
                    {dmnDiffSummary.overallStats.cellUpdates} Value Updates
                  </span>
                </div>
              )}
            </div>

            {/* DMN Mode Switcher */}
            {type === 'dmn' && (
              <div className="flex bg-gray-200 p-0.5 rounded-lg text-xs font-medium ml-4">
                <button
                  type="button"
                  onClick={() => setDmnMode('table-diff')}
                  className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                    dmnMode === 'table-diff' ? 'bg-white text-gray-900 font-bold shadow-2xs' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Table className="w-3.5 h-3.5 text-blue-600" /> Decision Table Diff
                </button>
                <button
                  type="button"
                  onClick={() => setDmnMode('drd-visual')}
                  className={`px-3 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                    dmnMode === 'drd-visual' ? 'bg-white text-gray-900 font-bold shadow-2xs' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Split className="w-3.5 h-3.5 text-purple-600" /> DRD Visual Compare
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded-lg text-xs font-bold text-gray-800 transition-colors shadow-2xs"
            >
              Close Compare
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 flex min-h-0 bg-white overflow-hidden">
          {type === 'dmn' && dmnMode === 'table-diff' ? (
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
