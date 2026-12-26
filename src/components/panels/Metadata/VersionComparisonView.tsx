import React, { useCallback, useState, useEffect, useMemo, useRef } from 'react';
import * as Diff from 'diff';
import { 
  GitCompare, 
  ArrowLeftRight, 
  RotateCcw, 
  Copy, 
  Check, 
  Search, 
  Download, 
  Maximize2, 
  Minimize2, 
  Layers, 
  Code2, 
  SlidersHorizontal,
  ChevronRight,
  Plus,
  Minus,
  AlertCircle,
  FileText,
  Calendar,
  User,
  HardDrive
} from 'lucide-react';
import { VersionSnapshot, downloadFile } from '../../../lib/storage';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';
import { db } from '../../../lib/db';

const EMPTY_VERSIONS: VersionSnapshot[] = [];

interface VersionComparisonViewProps {
  activeTab: string;
  onClose?: () => void;
  onSwitchToMetadata?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

interface ParsedElement {
  id: string;
  name: string;
  type: string;
  category: string;
  details?: string;
}

interface PairedDiffLine {
  type: 'unchanged' | 'added' | 'removed' | 'modified';
  leftLineNum?: number;
  rightLineNum?: number;
  leftText?: string;
  rightText?: string;
}

export default function VersionComparisonView({
  activeTab,
  onClose,
  onSwitchToMetadata,
  isExpanded,
  onToggleExpand
}: VersionComparisonViewProps) {
  // Retrieve available versions for current tab via a memoized selector
  const selectHistoryList = useCallback(
    (state: WorkspaceState): VersionSnapshot[] => {
      if (activeTab === 'bpmn') return state.bpmnVersions ?? EMPTY_VERSIONS;
      if (activeTab === 'dmn') return state.dmnVersions ?? EMPTY_VERSIONS;
      if (activeTab === 'form') return state.formVersions ?? EMPTY_VERSIONS;
      return EMPTY_VERSIONS;
    },
    [activeTab]
  );
  const historyList = useWorkspaceStore(selectHistoryList);

  // Selected version IDs
  const [versionAId, setVersionAId] = useState<string>('');
  const [versionBId, setVersionBId] = useState<string>('');

  // Loaded payload data
  const [payloadA, setPayloadA] = useState<string>('');
  const [payloadB, setPayloadB] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // View mode within comparison: side-by-side code diff, semantic elements diff, or metadata delta
  const [subView, setSubView] = useState<'code' | 'elements' | 'metadata'>('code');
  const [diffSearch, setDiffSearch] = useState<string>('');
  const [showOnlyChanges, setShowOnlyChanges] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [pendingRestoreVersion, setPendingRestoreVersion] = useState<VersionSnapshot | null>(null);

  // Synchronized scrolling refs
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const isSyncingScroll = useRef<boolean>(false);

  // Initialize version selections when history updates
  useEffect(() => {
    if (historyList.length === 0) {
      setVersionAId('');
      setVersionBId('');
      return;
    }

    // Default: Version A = previous version (historyList[1]), Version B = latest (historyList[0])
    if (historyList.length >= 2) {
      if (!versionAId || !historyList.some(v => v.id === versionAId)) {
        setVersionAId(historyList[1].id);
      }
      if (!versionBId || !historyList.some(v => v.id === versionBId)) {
        setVersionBId(historyList[0].id);
      }
    } else {
      setVersionAId(historyList[0].id);
      setVersionBId(historyList[0].id);
    }
  }, [historyList]);

  // Fetch payload data from memory snapshot or Dexie DB
  const fetchPayload = async (v: VersionSnapshot | undefined): Promise<string> => {
    if (!v) return '';
    if (v.data && typeof v.data === 'string' && v.data.length > 0) {
      return v.data;
    }
    try {
      const record = await db.payloads.get(v.id);
      return record?.data || '';
    } catch (e) {
      console.warn('Failed to fetch payload from Dexie for version:', v.id, e);
      return '';
    }
  };

  // Load payloads whenever version IDs change
  useEffect(() => {
    let isCancelled = false;

    const loadData = async () => {
      if (!versionAId && !versionBId) {
        setPayloadA('');
        setPayloadB('');
        return;
      }

      setIsLoading(true);
      const vA = historyList.find(v => v.id === versionAId);
      const vB = historyList.find(v => v.id === versionBId);

      const [dataA, dataB] = await Promise.all([
        fetchPayload(vA),
        fetchPayload(vB)
      ]);

      if (!isCancelled) {
        setPayloadA(dataA);
        setPayloadB(dataB);
        setIsLoading(false);
      }
    };

    loadData();
    return () => { isCancelled = true; };
  }, [versionAId, versionBId, historyList]);

  const versionA = useMemo(() => historyList.find(v => v.id === versionAId), [historyList, versionAId]);
  const versionB = useMemo(() => historyList.find(v => v.id === versionBId), [historyList, versionBId]);

  // Swap Version A <-> Version B
  const handleSwapVersions = () => {
    const temp = versionAId;
    setVersionAId(versionBId);
    setVersionBId(temp);
  };

  // Synchronized scroll handlers
  const handleLeftScroll = () => {
    if (isSyncingScroll.current) return;
    isSyncingScroll.current = true;
    if (leftScrollRef.current && rightScrollRef.current) {
      rightScrollRef.current.scrollTop = leftScrollRef.current.scrollTop;
      rightScrollRef.current.scrollLeft = leftScrollRef.current.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  };

  const handleRightScroll = () => {
    if (isSyncingScroll.current) return;
    isSyncingScroll.current = true;
    if (leftScrollRef.current && rightScrollRef.current) {
      leftScrollRef.current.scrollTop = rightScrollRef.current.scrollTop;
      leftScrollRef.current.scrollLeft = rightScrollRef.current.scrollLeft;
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  };

  // Calculate side-by-side aligned diff lines
  const { pairedLines, stats } = useMemo(() => {
    if (!payloadA && !payloadB) {
      return { pairedLines: [], stats: { additions: 0, deletions: 0, modifications: 0, unchanged: 0 } };
    }

    const diffParts = Diff.diffLines(payloadA, payloadB);
    const lines: PairedDiffLine[] = [];
    let leftNum = 1;
    let rightNum = 1;
    let additions = 0;
    let deletions = 0;
    let unchanged = 0;

    for (let i = 0; i < diffParts.length; i++) {
      const part = diffParts[i];
      const nextPart = diffParts[i + 1];

      // Detect paired modification: a removed block immediately followed by an added block
      if (part.removed && nextPart && nextPart.added) {
        const removedLines = part.value.replace(/\n$/, '').split('\n');
        const addedLines = nextPart.value.replace(/\n$/, '').split('\n');
        const maxLen = Math.max(removedLines.length, addedLines.length);

        for (let j = 0; j < maxLen; j++) {
          const hasLeft = j < removedLines.length;
          const hasRight = j < addedLines.length;

          if (hasLeft && hasRight) {
            lines.push({
              type: 'modified',
              leftLineNum: leftNum++,
              rightLineNum: rightNum++,
              leftText: removedLines[j],
              rightText: addedLines[j]
            });
            deletions++;
            additions++;
          } else if (hasLeft) {
            lines.push({
              type: 'removed',
              leftLineNum: leftNum++,
              leftText: removedLines[j],
              rightText: ''
            });
            deletions++;
          } else {
            lines.push({
              type: 'added',
              rightLineNum: rightNum++,
              leftText: '',
              rightText: addedLines[j]
            });
            additions++;
          }
        }

        i++; // Skip the next part since it was processed as paired addition
        continue;
      }

      const partLines = part.value.replace(/\n$/, '').split('\n');

      if (part.removed) {
        partLines.forEach(text => {
          lines.push({
            type: 'removed',
            leftLineNum: leftNum++,
            leftText: text,
            rightText: ''
          });
          deletions++;
        });
      } else if (part.added) {
        partLines.forEach(text => {
          lines.push({
            type: 'added',
            rightLineNum: rightNum++,
            leftText: '',
            rightText: text
          });
          additions++;
        });
      } else {
        partLines.forEach(text => {
          lines.push({
            type: 'unchanged',
            leftLineNum: leftNum++,
            rightLineNum: rightNum++,
            leftText: text,
            rightText: text
          });
          unchanged++;
        });
      }
    }

    return {
      pairedLines: lines,
      stats: {
        additions,
        deletions,
        modifications: lines.filter(l => l.type === 'modified').length,
        unchanged
      }
    };
  }, [payloadA, payloadB]);

  // Filtered lines based on search query and showOnlyChanges
  const filteredLines = useMemo(() => {
    let result = pairedLines;

    if (showOnlyChanges) {
      result = result.filter(line => line.type !== 'unchanged');
    }

    if (diffSearch.trim()) {
      const q = diffSearch.toLowerCase();
      result = result.filter(line => 
        (line.leftText && line.leftText.toLowerCase().includes(q)) ||
        (line.rightText && line.rightText.toLowerCase().includes(q))
      );
    }

    return result;
  }, [pairedLines, showOnlyChanges, diffSearch]);

  // Semantic Element Parsing for BPMN / DMN / Form
  const parseModelElements = (xmlOrJson: string): Map<string, ParsedElement> => {
    const map = new Map<string, ParsedElement>();
    if (!xmlOrJson) return map;

    if (activeTab === 'bpmn') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlOrJson, 'text/xml');
        const nodes = doc.querySelectorAll('*');
        nodes.forEach(node => {
          if (node.tagName.startsWith('bpmn:')) {
            const id = node.getAttribute('id');
            if (!id || id.startsWith('Definitions_') || id.startsWith('Collaboration_') || id.startsWith('Process_')) return;
            const name = node.getAttribute('name') || '';
            const rawType = node.tagName.replace('bpmn:', '');
            
            // Skip diagram rendering visual coordinates
            if (rawType.includes('BPMN') || rawType.includes('Bounds') || rawType.includes('waypoint')) return;

            let category = 'Flow Node';
            if (rawType.includes('Task')) category = 'Task';
            else if (rawType.includes('Gateway')) category = 'Gateway';
            else if (rawType.includes('Event')) category = 'Event';
            else if (rawType.includes('SequenceFlow')) category = 'Sequence Flow';

            map.set(id, {
              id,
              name: name || id,
              type: rawType,
              category
            });
          }
        });
      } catch (e) {
        console.warn('BPMN parse error:', e);
      }
    } else if (activeTab === 'dmn') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlOrJson, 'text/xml');
        doc.querySelectorAll('decision, inputData, businessKnowledgeModel, decisionService').forEach(node => {
          const id = node.getAttribute('id');
          if (!id) return;
          map.set(id, {
            id,
            name: node.getAttribute('name') || id,
            type: node.tagName,
            category: node.tagName === 'decision' ? 'Decision Table' : 'Input / Knowledge'
          });
        });
      } catch (e) {
        console.warn('DMN parse error:', e);
      }
    } else if (activeTab === 'form') {
      try {
        const schema = JSON.parse(xmlOrJson);
        const traverse = (components: any[]) => {
          (components || []).forEach(c => {
            if (c.id || c.key) {
              const id = c.id || c.key;
              map.set(id, {
                id,
                name: c.label || c.key || id,
                type: c.type || 'Field',
                category: 'Form Component',
                details: c.description || c.type
              });
            }
            if (c.components) traverse(c.components);
          });
        };
        traverse(schema.components || []);
      } catch (e) {
        console.warn('Form parse error:', e);
      }
    }

    return map;
  };

  const elementsA = useMemo(() => parseModelElements(payloadA), [payloadA, activeTab]);
  const elementsB = useMemo(() => parseModelElements(payloadB), [payloadB, activeTab]);

  // Compute side-by-side elements diff
  const semanticComparison = useMemo(() => {
    const allIds = Array.from(new Set([...Array.from(elementsA.keys()), ...Array.from(elementsB.keys())]));
    
    let addedCount = 0;
    let removedCount = 0;
    let modifiedCount = 0;
    let unchangedCount = 0;

    const items = allIds.map(id => {
      const elA = elementsA.get(id);
      const elB = elementsB.get(id);

      if (!elA && elB) {
        addedCount++;
        return { id, status: 'added' as const, elA: null, elB };
      }
      if (elA && !elB) {
        removedCount++;
        return { id, status: 'removed' as const, elA, elB: null };
      }
      if (elA && elB) {
        const isModified = elA.name !== elB.name || elA.type !== elB.type;
        if (isModified) {
          modifiedCount++;
          return { id, status: 'modified' as const, elA, elB };
        } else {
          unchangedCount++;
          return { id, status: 'unchanged' as const, elA, elB };
        }
      }
      return null;
    }).filter(Boolean) as { id: string; status: 'added' | 'removed' | 'modified' | 'unchanged'; elA: ParsedElement | null; elB: ParsedElement | null }[];

    return {
      items,
      stats: { addedCount, removedCount, modifiedCount, unchangedCount }
    };
  }, [elementsA, elementsB]);

  // Export Unified Patch
  const handleExportPatch = () => {
    if (!payloadA && !payloadB) return;
    try {
      const nameA = versionA ? `v-${versionA.id.slice(0, 8)}` : 'version-A';
      const nameB = versionB ? `v-${versionB.id.slice(0, 8)}` : 'version-B';
      const ext = activeTab === 'form' ? 'json' : activeTab === 'bpmn' ? 'bpmn' : 'dmn';
      
      const patch = Diff.createTwoFilesPatch(
        `a/${nameA}.${ext}`,
        `b/${nameB}.${ext}`,
        payloadA,
        payloadB,
        versionA ? new Date(versionA.timestamp).toISOString() : new Date().toISOString(),
        versionB ? new Date(versionB.timestamp).toISOString() : new Date().toISOString()
      );

      downloadFile(patch, `diff-${nameA}-vs-${nameB}.patch`, 'text/plain');
    } catch (e) {
      console.error('Failed to export patch:', e);
    }
  };

  const handleCopyDiff = () => {
    if (!payloadA && !payloadB) return;
    const patch = Diff.createTwoFilesPatch('version-A', 'version-B', payloadA, payloadB);
    navigator.clipboard.writeText(patch);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRestore = (version: VersionSnapshot | undefined) => {
    if (!version) return;
    setPendingRestoreVersion(version);
  };

  const confirmPendingRestore = () => {
    if (!pendingRestoreVersion) return;
    window.dispatchEvent(new CustomEvent('restore-version', { detail: { tab: activeTab, version: pendingRestoreVersion } }));
    setPendingRestoreVersion(null);
  };

  return (
    <div id="version-comparison-panel" className="flex-1 flex flex-col h-full bg-white dark:bg-gray-900 overflow-hidden text-xs">
      {pendingRestoreVersion && (
        <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
          <span className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
            Restore version <strong className="font-mono">{pendingRestoreVersion.id.slice(0, 8)}</strong> ({new Date(pendingRestoreVersion.timestamp).toLocaleTimeString()})? Unsaved edits will be replaced.
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={confirmPendingRestore}
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] cursor-pointer"
            >
              Confirm Restore
            </button>
            <button
              type="button"
              onClick={() => setPendingRestoreVersion(null)}
              className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-[11px] font-medium cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {/* Top Header Controls */}
      <div className="p-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/60 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onSwitchToMetadata}
            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
            title="Return to Properties"
          >
            <ChevronRight className="w-4 h-4 rotate-180" />
          </button>
          
          <div className="flex items-center gap-1.5 min-w-0">
            <GitCompare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="font-bold text-gray-900 dark:text-gray-100 truncate">Version Comparison</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono font-semibold uppercase">
              {activeTab}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="p-1.5 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
              title={isExpanded ? "Collapse to compact width" : "Expand to wide side-by-side mode"}
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors text-base leading-none"
              title="Close panel"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {/* Dual Version Selector Bar */}
      <div className="p-3 bg-gray-100/70 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
        {historyList.length === 0 ? (
          <div className="p-3 text-center bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 mx-auto mb-1 text-amber-500" />
            <p className="font-medium">No saved versions available for comparison.</p>
            <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
              Make changes or click Save Snapshot in the toolbar to create comparison history.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-1 md:grid-cols-[1fr,auto,1fr] gap-2 items-center">
              {/* Version A Selector (Base) */}
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>
                    Version A (Base)
                  </span>
                  {versionA && (
                    <button
                      type="button"
                      onClick={() => handleRestore(versionA)}
                      className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5"
                      title="Restore this version to the workspace"
                    >
                      <RotateCcw className="w-2.5 h-2.5" /> Restore
                    </button>
                  )}
                </div>

                <select
                  id="select-comparison-version-a"
                  value={versionAId}
                  onChange={(e) => setVersionAId(e.target.value)}
                  className="w-full px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded text-xs font-mono text-gray-800 dark:text-gray-200 outline-none focus:border-indigo-500 truncate"
                >
                  {historyList.map((v, idx) => (
                    <option key={`a-${v.id}`} value={v.id}>
                      {idx === 0 ? '★ Latest: ' : ''}
                      {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      {v.tag ? ` [${v.tag}]` : ''} - {v.author} ({v.id.slice(0, 6)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Swap Button */}
              <div className="flex justify-center md:pt-4">
                <button
                  id="btn-swap-comparison-versions"
                  type="button"
                  onClick={handleSwapVersions}
                  className="p-1.5 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-full shadow-2xs text-gray-600 dark:text-gray-300 transition-transform active:rotate-180"
                  title="Swap Version A and Version B"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Version B Selector (Target) */}
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-gray-600 dark:text-gray-400 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                    Version B (Target)
                  </span>
                  {versionB && (
                    <button
                      type="button"
                      onClick={() => handleRestore(versionB)}
                      className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-0.5"
                      title="Restore this version to the workspace"
                    >
                      <RotateCcw className="w-2.5 h-2.5" /> Restore
                    </button>
                  )}
                </div>

                <select
                  id="select-comparison-version-b"
                  value={versionBId}
                  onChange={(e) => setVersionBId(e.target.value)}
                  className="w-full px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded text-xs font-mono text-gray-800 dark:text-gray-200 outline-none focus:border-indigo-500 truncate"
                >
                  {historyList.map((v, idx) => (
                    <option key={`b-${v.id}`} value={v.id}>
                      {idx === 0 ? '★ Latest: ' : ''}
                      {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      {v.tag ? ` [${v.tag}]` : ''} - {v.author} ({v.id.slice(0, 6)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Presets & Diff Metrics Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200/60 dark:border-gray-800/60">
              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 font-bold">
                  +{stats.additions} added
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-bold">
                  -{stats.deletions} removed
                </span>
                {stats.modifications > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800 font-bold">
                    ~{stats.modifications} modified
                  </span>
                )}
              </div>

              {historyList.length >= 2 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVersionAId(historyList[1].id);
                      setVersionBId(historyList[0].id);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-gray-200/70 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 transition-colors"
                  >
                    Latest vs Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVersionAId(historyList[historyList.length - 1].id);
                      setVersionBId(historyList[0].id);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-gray-200/70 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 transition-colors"
                  >
                    Latest vs Initial
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sub-Tabs: Code Diff / Elements Diff / Metadata Delta */}
      <div className="px-3 py-1.5 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubView('code')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              subView === 'code'
                ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-2xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Side-by-Side Diff</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('elements')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              subView === 'elements'
                ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-2xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Model Elements</span>
            <span className="text-[10px] px-1 rounded bg-gray-200 dark:bg-gray-700 font-mono">
              {semanticComparison.items.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('metadata')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              subView === 'metadata'
                ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-2xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Metadata Delta</span>
          </button>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopyDiff}
            className="p-1 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
            title="Copy diff to clipboard"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleExportPatch}
            className="p-1 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
            title="Download unified .patch file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Diff Content Container */}
      <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
        {isLoading ? (
          <div className="flex-1 flex items-center justify-center p-8 text-gray-400 dark:text-gray-500">
            <div className="flex flex-col items-center gap-2">
              <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
              <span className="text-xs">Calculating version diff...</span>
            </div>
          </div>
        ) : (
          <>
            {/* SUB-VIEW 1: SIDE-BY-SIDE CODE DIFF */}
            {subView === 'code' && (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Search and filter toolbar */}
                <div className="px-3 py-1.5 bg-gray-100/50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2 flex-shrink-0">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3 h-3 text-gray-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter lines..."
                      value={diffSearch}
                      onChange={(e) => setDiffSearch(e.target.value)}
                      className="w-full pl-6 pr-2 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[11px] text-gray-800 dark:text-gray-200 outline-none focus:border-indigo-500"
                    />
                  </div>

                  <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showOnlyChanges}
                      onChange={(e) => setShowOnlyChanges(e.target.checked)}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Changes only ({stats.additions + stats.deletions})</span>
                  </label>
                </div>

                {/* Side-by-Side Column Headers */}
                <div className="grid grid-cols-2 bg-gray-200/80 dark:bg-gray-800 border-b border-gray-300 dark:border-gray-700 text-[10px] font-mono font-bold text-gray-700 dark:text-gray-300 flex-shrink-0">
                  <div className="px-3 py-1 border-r border-gray-300 dark:border-gray-700 flex items-center justify-between bg-rose-50/40 dark:bg-rose-950/20">
                    <span className="truncate">Version A: {versionA ? versionA.id.slice(0, 8) : 'None'}</span>
                    <span className="text-rose-600 font-semibold shrink-0">(- Deletions)</span>
                  </div>
                  <div className="px-3 py-1 flex items-center justify-between bg-emerald-50/40 dark:bg-emerald-950/20">
                    <span className="truncate">Version B: {versionB ? versionB.id.slice(0, 8) : 'None'}</span>
                    <span className="text-emerald-600 font-semibold shrink-0">(+ Additions)</span>
                  </div>
                </div>

                {/* Side-by-Side Scrolling Area */}
                <div className="flex-1 grid grid-cols-2 min-h-0 overflow-hidden font-mono text-[11px]">
                  {/* Left Column: Version A */}
                  <div
                    ref={leftScrollRef}
                    onScroll={handleLeftScroll}
                    className="overflow-auto border-r border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950 select-text"
                  >
                    {filteredLines.length === 0 ? (
                      <div className="p-4 text-center text-gray-400 italic">No differences found.</div>
                    ) : (
                      filteredLines.map((line, idx) => {
                        const isRemoved = line.type === 'removed';
                        const isModified = line.type === 'modified';
                        const isAdded = line.type === 'added';

                        let rowBg = 'hover:bg-gray-100/70 dark:hover:bg-gray-900';
                        let lineSign = ' ';
                        let textClass = 'text-gray-800 dark:text-gray-200';

                        if (isRemoved) {
                          rowBg = 'bg-rose-50 dark:bg-rose-950/40 border-l-2 border-rose-500';
                          lineSign = '-';
                          textClass = 'text-rose-800 dark:text-rose-300 font-semibold';
                        } else if (isModified) {
                          rowBg = 'bg-amber-50 dark:bg-amber-950/40 border-l-2 border-amber-500';
                          lineSign = '~';
                          textClass = 'text-amber-800 dark:text-amber-300';
                        } else if (isAdded) {
                          rowBg = 'bg-gray-100/40 dark:bg-gray-900/40 opacity-40';
                          textClass = 'text-transparent select-none';
                        }

                        return (
                          <div key={`left-${idx}`} className={`flex items-start px-2 py-0.5 border-b border-gray-100 dark:border-gray-900/40 ${rowBg}`}>
                            <span className="w-8 shrink-0 text-right pr-2 text-gray-400 select-none text-[10px]">
                              {line.leftLineNum ?? ''}
                            </span>
                            <span className="w-3 shrink-0 text-center font-bold text-gray-400 select-none">
                              {lineSign}
                            </span>
                            <pre className={`flex-1 overflow-x-visible whitespace-pre pl-1 ${textClass}`}>
                              {line.leftText || (isAdded ? '\u00A0' : '')}
                            </pre>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Right Column: Version B */}
                  <div
                    ref={rightScrollRef}
                    onScroll={handleRightScroll}
                    className="overflow-auto bg-gray-50/50 dark:bg-gray-950 select-text"
                  >
                    {filteredLines.length === 0 ? (
                      <div className="p-4 text-center text-gray-400 italic">No differences found.</div>
                    ) : (
                      filteredLines.map((line, idx) => {
                        const isAdded = line.type === 'added';
                        const isModified = line.type === 'modified';
                        const isRemoved = line.type === 'removed';

                        let rowBg = 'hover:bg-gray-100/70 dark:hover:bg-gray-900';
                        let lineSign = ' ';
                        let textClass = 'text-gray-800 dark:text-gray-200';

                        if (isAdded) {
                          rowBg = 'bg-emerald-50 dark:bg-emerald-950/40 border-l-2 border-emerald-500';
                          lineSign = '+';
                          textClass = 'text-emerald-800 dark:text-emerald-300 font-semibold';
                        } else if (isModified) {
                          rowBg = 'bg-amber-50 dark:bg-amber-950/40 border-l-2 border-amber-500';
                          lineSign = '~';
                          textClass = 'text-amber-800 dark:text-amber-300';
                        } else if (isRemoved) {
                          rowBg = 'bg-gray-100/40 dark:bg-gray-900/40 opacity-40';
                          textClass = 'text-transparent select-none';
                        }

                        return (
                          <div key={`right-${idx}`} className={`flex items-start px-2 py-0.5 border-b border-gray-100 dark:border-gray-900/40 ${rowBg}`}>
                            <span className="w-8 shrink-0 text-right pr-2 text-gray-400 select-none text-[10px]">
                              {line.rightLineNum ?? ''}
                            </span>
                            <span className="w-3 shrink-0 text-center font-bold text-gray-400 select-none">
                              {lineSign}
                            </span>
                            <pre className={`flex-1 overflow-x-visible whitespace-pre pl-1 ${textClass}`}>
                              {line.rightText || (isRemoved ? '\u00A0' : '')}
                            </pre>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-VIEW 2: MODEL ELEMENTS CONTRAST (SIDE-BY-SIDE SEMANTIC DIFF) */}
            {subView === 'elements' && (
              <div className="flex-1 flex flex-col min-h-0 p-3 overflow-y-auto space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
                    High-Level Element Contrast ({semanticComparison.items.length} elements detected)
                  </span>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="text-emerald-600 font-bold">+{semanticComparison.stats.addedCount} Added</span>
                    <span className="text-rose-600 font-bold">-{semanticComparison.stats.removedCount} Removed</span>
                    <span className="text-amber-600 font-bold">~{semanticComparison.stats.modifiedCount} Changed</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 font-bold text-[10px] text-gray-500 uppercase tracking-wider pb-1 border-b border-gray-200 dark:border-gray-800">
                  <div>Version A Elements</div>
                  <div>Version B Elements</div>
                </div>

                {semanticComparison.items.length === 0 ? (
                  <div className="p-6 text-center text-gray-400 italic">No distinct model elements parsed.</div>
                ) : (
                  semanticComparison.items.map(item => {
                    const isAdded = item.status === 'added';
                    const isRemoved = item.status === 'removed';
                    const isModified = item.status === 'modified';

                    let cardBg = 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700';
                    let badgeBg = 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300';
                    let badgeLabel = 'Identical';

                    if (isAdded) {
                      cardBg = 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800';
                      badgeBg = 'bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-bold';
                      badgeLabel = '+ Added in B';
                    } else if (isRemoved) {
                      cardBg = 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800';
                      badgeBg = 'bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-300 font-bold';
                      badgeLabel = '- Removed in B';
                    } else if (isModified) {
                      cardBg = 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800';
                      badgeBg = 'bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 font-bold';
                      badgeLabel = '~ Modified';
                    }

                    return (
                      <div key={item.id} className={`p-2 rounded-lg border grid grid-cols-2 gap-2 text-xs ${cardBg}`}>
                        {/* Left Side (Version A) */}
                        <div className="min-w-0 pr-2 border-r border-gray-200 dark:border-gray-700/60">
                          {item.elA ? (
                            <div>
                              <div className="flex items-center gap-1.5 font-semibold text-gray-900 dark:text-gray-100 truncate">
                                <span className="text-[10px] px-1 rounded bg-gray-100 dark:bg-gray-700 font-mono text-gray-600 dark:text-gray-300">
                                  {item.elA.type}
                                </span>
                                <span className={`truncate ${isRemoved ? 'line-through text-rose-700 dark:text-rose-400' : ''}`}>
                                  {item.elA.name}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-gray-400 truncate mt-0.5">
                                ID: {item.elA.id}
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-gray-400 italic flex items-center h-full">
                              (Not present in Version A)
                            </div>
                          )}
                        </div>

                        {/* Right Side (Version B) */}
                        <div className="min-w-0 pl-1">
                          {item.elB ? (
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5 font-semibold text-gray-900 dark:text-gray-100 truncate">
                                  <span className="text-[10px] px-1 rounded bg-gray-100 dark:bg-gray-700 font-mono text-gray-600 dark:text-gray-300">
                                    {item.elB.type}
                                  </span>
                                  <span className={`truncate ${isAdded ? 'text-emerald-700 dark:text-emerald-400 font-bold' : ''}`}>
                                    {item.elB.name}
                                  </span>
                                </div>
                                <span className={`text-[9px] px-1.5 py-0.2 rounded shrink-0 ${badgeBg}`}>
                                  {badgeLabel}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-gray-400 truncate mt-0.5">
                                ID: {item.elB.id}
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-gray-400 italic flex items-center justify-between h-full">
                              <span>(Removed from Version B)</span>
                              <span className={`text-[9px] px-1.5 py-0.2 rounded shrink-0 ${badgeBg}`}>
                                {badgeLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* SUB-VIEW 3: METADATA & PROPERTY DELTA */}
            {subView === 'metadata' && (
              <div className="flex-1 p-4 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {/* Column A: Version A Metadata */}
                  <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 space-y-2">
                    <div className="font-bold text-xs text-rose-600 dark:text-rose-400 border-b border-gray-200 dark:border-gray-700 pb-1.5 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                      Version A Details
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><FileText className="w-3 h-3" /> Version ID:</span>
                        <span className="font-mono text-gray-800 dark:text-gray-200 font-semibold">{versionA ? versionA.id.slice(0, 8) : 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><User className="w-3 h-3" /> Author:</span>
                        <span className="font-medium text-gray-800 dark:text-gray-200">{versionA?.author || 'Unknown'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><Calendar className="w-3 h-3" /> Saved At:</span>
                        <span className="text-gray-800 dark:text-gray-200">{versionA ? new Date(versionA.timestamp).toLocaleString() : 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><HardDrive className="w-3 h-3" /> Payload Size:</span>
                        <span className="font-mono font-medium text-gray-800 dark:text-gray-200">
                          {payloadA ? `${(new Blob([payloadA]).size / 1024).toFixed(2)} KB` : '0 KB'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Semantic Tag:</span>
                        <span className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 text-[10px]">
                          {versionA?.tag || 'Standard Snapshot'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Column B: Version B Metadata */}
                  <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 space-y-2">
                    <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400 border-b border-gray-200 dark:border-gray-700 pb-1.5 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      Version B Details
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><FileText className="w-3 h-3" /> Version ID:</span>
                        <span className="font-mono text-gray-800 dark:text-gray-200 font-semibold">{versionB ? versionB.id.slice(0, 8) : 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><User className="w-3 h-3" /> Author:</span>
                        <span className="font-medium text-gray-800 dark:text-gray-200">{versionB?.author || 'Unknown'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><Calendar className="w-3 h-3" /> Saved At:</span>
                        <span className="text-gray-800 dark:text-gray-200">{versionB ? new Date(versionB.timestamp).toLocaleString() : 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 flex items-center gap-1"><HardDrive className="w-3 h-3" /> Payload Size:</span>
                        <span className="font-mono font-medium text-gray-800 dark:text-gray-200">
                          {payloadB ? `${(new Blob([payloadB]).size / 1024).toFixed(2)} KB` : '0 KB'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Semantic Tag:</span>
                        <span className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 text-[10px]">
                          {versionB?.tag || 'Standard Snapshot'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Net Differences Summary Box */}
                <div className="p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
                  <h4 className="font-bold text-xs text-indigo-900 dark:text-indigo-200 mb-2">Net Changes Summary</h4>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 bg-white dark:bg-gray-800 rounded border border-indigo-100 dark:border-indigo-900">
                      <div className="text-base font-bold text-emerald-600">+{stats.additions}</div>
                      <div className="text-[10px] text-gray-500 uppercase">Lines Added</div>
                    </div>
                    <div className="p-2 bg-white dark:bg-gray-800 rounded border border-indigo-100 dark:border-indigo-900">
                      <div className="text-base font-bold text-rose-600">-{stats.deletions}</div>
                      <div className="text-[10px] text-gray-500 uppercase">Lines Removed</div>
                    </div>
                    <div className="p-2 bg-white dark:bg-gray-800 rounded border border-indigo-100 dark:border-indigo-900">
                      <div className="text-base font-bold text-indigo-600">
                        {payloadA && payloadB ? (
                          `${((new Blob([payloadB]).size - new Blob([payloadA]).size) / 1024).toFixed(2)} KB`
                        ) : '0 KB'}
                      </div>
                      <div className="text-[10px] text-gray-500 uppercase">Net Size Delta</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
