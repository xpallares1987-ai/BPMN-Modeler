import React, { useState, useMemo } from 'react';
import { 
  History, 
  GitCompare, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  ArrowRight, 
  RotateCcw, 
  Trash2, 
  Pin, 
  Search, 
  Download, 
  Edit3, 
  Check, 
  Sparkles,
  ArrowLeftRight,
  Filter,
  Layers,
  ChevronRight,
  Copy
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { DmnDecisionTableDef } from '../../lib/dmn/dmnEvaluator';
import { 
  DmnHistoryEntry, 
  computeEvaluationDiff, 
  deleteHistoryEntry, 
  togglePinEntry, 
  updateEntryLabel, 
  clearHistory 
} from '../../lib/dmn/dmnHistory';

interface Props {
  activeTable: DmnDecisionTableDef;
  history: DmnHistoryEntry[];
  onUpdateHistory: (updated: DmnHistoryEntry[]) => void;
  onRestoreInputs: (inputs: Record<string, string>) => void;
  selectedCompareIdA: string | null;
  selectedCompareIdB: string | null;
  onSelectCompareA: (id: string | null) => void;
  onSelectCompareB: (id: string | null) => void;
}

export default function DmnHistoryView({
  activeTable,
  history,
  onUpdateHistory,
  onRestoreInputs,
  selectedCompareIdA,
  selectedCompareIdB,
  onSelectCompareA,
  onSelectCompareB
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'PINNED' | 'CURRENT_TABLE'>('CURRENT_TABLE');
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [editLabelText, setEditLabelText] = useState('');
  const [activeTab, setActiveTab] = useState<'LIST' | 'COMPARE'>('LIST');
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Filter history entries
  const filteredHistory = useMemo(() => {
    return history.filter(item => {
      if (filterType === 'CURRENT_TABLE' && item.decisionId !== activeTable.decisionId) {
        return false;
      }
      if (filterType === 'PINNED' && !item.isPinned) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesLabel = item.label?.toLowerCase().includes(q);
        const matchesInput = Object.values(item.inputs).some(v => v.toLowerCase().includes(q));
        const matchesOutput = Object.values(item.result.calculatedOutputs).some(v => 
          String(v).toLowerCase().includes(q)
        );
        const matchesRule = item.result.matchedRuleNumbers.some(r => `rule ${r}`.includes(q) || String(r) === q);
        if (!matchesLabel && !matchesInput && !matchesOutput && !matchesRule) {
          return false;
        }
      }
      return true;
    });
  }, [history, filterType, activeTable.decisionId, searchQuery]);

  // Compute diff when both Compare A and Compare B are selected
  const diffComparison = useMemo(() => {
    if (!selectedCompareIdA || !selectedCompareIdB) return null;
    const entryA = history.find(h => h.id === selectedCompareIdA);
    const entryB = history.find(h => h.id === selectedCompareIdB);
    if (!entryA || !entryB) return null;

    return computeEvaluationDiff(entryA, entryB, activeTable.inputs);
  }, [history, selectedCompareIdA, selectedCompareIdB, activeTable.inputs]);

  // Handle label edit
  const handleStartEditLabel = (item: DmnHistoryEntry) => {
    setEditingLabelId(item.id);
    setEditLabelText(item.label || '');
  };

  const handleSaveEditLabel = (id: string) => {
    const updated = updateEntryLabel(id, editLabelText.trim());
    onUpdateHistory(updated);
    setEditingLabelId(null);
  };

  const handleTogglePin = (id: string) => {
    const updated = togglePinEntry(id);
    onUpdateHistory(updated);
  };

  const handleDelete = (id: string) => {
    const updated = deleteHistoryEntry(id);
    onUpdateHistory(updated);
    if (selectedCompareIdA === id) onSelectCompareA(null);
    if (selectedCompareIdB === id) onSelectCompareB(null);
  };

  const handleClearHistory = () => {
    const updated = clearHistory(activeTable.decisionId);
    onUpdateHistory(updated);
    onSelectCompareA(null);
    onSelectCompareB(null);
    setConfirmingClear(false);
  };

  const handleExportHistory = () => {
    const payload = {
      decisionTable: {
        id: activeTable.id,
        decisionName: activeTable.decisionName
      },
      exportedAt: new Date().toISOString(),
      history: filteredHistory
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const cleanName = (activeTable.decisionName || 'decision').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    saveAs(blob, `dmn-history-${cleanName}-${Date.now()}.json`);
  };

  // Quick select for comparison
  const handleToggleCompareSelection = (id: string) => {
    if (selectedCompareIdA === id) {
      onSelectCompareA(null);
    } else if (selectedCompareIdB === id) {
      onSelectCompareB(null);
    } else if (!selectedCompareIdA) {
      onSelectCompareA(id);
    } else if (!selectedCompareIdB) {
      onSelectCompareB(id);
      setActiveTab('COMPARE');
    } else {
      // Rotate: replace B with new selection
      onSelectCompareB(id);
      setActiveTab('COMPARE');
    }
  };

  const formatTime = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full space-y-3 select-none">
      {/* Top Controls Bar */}
      <div className="bg-gray-50/90 dark:bg-gray-850/80 p-3 rounded-lg border border-gray-200/90 dark:border-gray-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-1.5">
            <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-gray-800 dark:text-gray-200 uppercase tracking-wider">
              Evaluation History &amp; Diff
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200">
              {filteredHistory.length}
            </span>
          </div>

          <div className="flex items-center space-x-1">
            {filteredHistory.length > 0 && (
              <>
                <button
                  id="history-export-json-btn"
                  onClick={handleExportHistory}
                  className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 rounded text-[11px] flex items-center gap-1 transition-colors"
                  title="Export history as JSON"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
                {confirmingClear ? (
                  <div className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                    <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300">Clear unpinned?</span>
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingClear(false)}
                      className="px-1 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    id="history-clear-btn"
                    type="button"
                    onClick={() => setConfirmingClear(true)}
                    className="p-1 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 rounded text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                    title="Clear unpinned history"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* View Switcher: List vs Diff Comparison */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-200/80 dark:border-gray-800">
          <div className="flex items-center p-0.5 bg-gray-200/80 dark:bg-gray-800 rounded-md">
            <button
              onClick={() => setActiveTab('LIST')}
              className={`px-2.5 py-1 text-xs font-semibold rounded transition-all ${
                activeTab === 'LIST'
                  ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-2xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'
              }`}
            >
              List View
            </button>
            <button
              onClick={() => setActiveTab('COMPARE')}
              className={`px-2.5 py-1 text-xs font-semibold rounded flex items-center gap-1.5 transition-all ${
                activeTab === 'COMPARE'
                  ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Side-by-Side Diff</span>
              {(selectedCompareIdA || selectedCompareIdB) && (
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              )}
            </button>
          </div>

          {/* Quick Clear Comparison Selection */}
          {(selectedCompareIdA || selectedCompareIdB) && (
            <div className="flex items-center space-x-1.5 text-[11px]">
              <span className="text-gray-500 dark:text-gray-400">Comparing:</span>
              {selectedCompareIdA && (
                <span className="font-bold px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px]">A</span>
              )}
              {selectedCompareIdB && (
                <span className="font-bold px-1.5 py-0.2 rounded bg-purple-600 text-white text-[10px]">B</span>
              )}
              <button
                onClick={() => {
                  onSelectCompareA(null);
                  onSelectCompareB(null);
                }}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 underline text-[10px]"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {/* Filter & Search */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center space-x-1 text-xs">
            <button
              onClick={() => setFilterType('CURRENT_TABLE')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                filterType === 'CURRENT_TABLE'
                  ? 'bg-gray-800 dark:bg-gray-100 text-white dark:text-gray-900'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200'
              }`}
            >
              Current Table
            </button>
            <button
              onClick={() => setFilterType('ALL')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                filterType === 'ALL'
                  ? 'bg-gray-800 dark:bg-gray-100 text-white dark:text-gray-900'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200'
              }`}
            >
              All Runs
            </button>
            <button
              onClick={() => setFilterType('PINNED')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                filterType === 'PINNED'
                  ? 'bg-amber-500 text-white'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
              }`}
            >
              <Pin className="w-2.5 h-2.5" />
              Pinned
            </button>
          </div>

          <div className="relative flex-1 max-w-[130px]">
            <Search className="w-3 h-3 absolute left-2 top-2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search history..."
              className="w-full pl-6 pr-2 py-1 text-xs bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {activeTab === 'COMPARE' ? (
        <div className="flex-1 space-y-3">
          {/* Comparison Status Box */}
          {!selectedCompareIdA || !selectedCompareIdB ? (
            <div className="text-center py-8 px-4 bg-gray-50 dark:bg-gray-850 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 text-gray-400 space-y-2">
              <ArrowLeftRight className="w-7 h-7 mx-auto text-blue-500 stroke-1" />
              <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Select Two Runs to Compare
              </div>
              <p className="text-[11px] max-w-xs mx-auto text-gray-500 dark:text-gray-400">
                Pick an Evaluation <span className="font-bold text-blue-600">A</span> and Evaluation <span className="font-bold text-purple-600">B</span> from the list below to inspect input deltas and output changes.
              </p>
            </div>
          ) : diffComparison ? (
            <div className="space-y-3 animate-fadeIn">
              {/* Diff Header */}
              <div className="bg-white dark:bg-gray-850 p-3 rounded-lg border border-gray-200 dark:border-gray-800 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    Comparison Summary
                  </span>
                  <div className="flex items-center space-x-2 text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 font-semibold font-mono">
                      A: {formatTime(diffComparison.entryA.timestamp)}
                    </span>
                    <span className="text-gray-400">vs</span>
                    <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200 font-semibold font-mono">
                      B: {formatTime(diffComparison.entryB.timestamp)}
                    </span>
                  </div>
                </div>

                {/* Rule Matched Comparison */}
                <div className="grid grid-cols-2 gap-2 p-2 bg-gray-50 dark:bg-gray-800/60 rounded border border-gray-200/80 dark:border-gray-750">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400 flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded-full bg-blue-600 text-white text-[9px] inline-flex items-center justify-center font-bold">A</span>
                      Matched Rule(s)
                    </div>
                    <div className="text-xs font-mono font-bold mt-0.5 text-gray-800 dark:text-gray-200">
                      {diffComparison.ruleDiff.rulesA.length > 0 
                        ? `Rule #${diffComparison.ruleDiff.rulesA.join(', ')}` 
                        : 'No Rule Matched'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-bold uppercase text-purple-600 dark:text-purple-400 flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded-full bg-purple-600 text-white text-[9px] inline-flex items-center justify-center font-bold">B</span>
                      Matched Rule(s)
                    </div>
                    <div className="text-xs font-mono font-bold mt-0.5 text-gray-800 dark:text-gray-200">
                      {diffComparison.ruleDiff.rulesB.length > 0 
                        ? `Rule #${diffComparison.ruleDiff.rulesB.join(', ')}` 
                        : 'No Rule Matched'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Outputs Diff Section */}
              <div className="bg-white dark:bg-gray-850 p-3 rounded-lg border border-gray-200 dark:border-gray-800 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Calculated Outputs Diff
                  </span>
                  <span className="text-[10px] text-gray-400 font-medium">
                    {diffComparison.outputDiffs.filter(o => o.changed).length} changed
                  </span>
                </div>

                <div className="space-y-1.5">
                  {diffComparison.outputDiffs.map(out => (
                    <div
                      key={out.key}
                      className={`p-2 rounded border text-xs font-mono flex items-center justify-between transition-colors ${
                        out.changed
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                          : 'bg-gray-50/70 dark:bg-gray-800/40 border-gray-200/80 dark:border-gray-750'
                      }`}
                    >
                      <div className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                        {out.changed && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                        <span>{out.key}</span>
                      </div>

                      <div className="flex items-center space-x-2 text-right">
                        <span className="text-blue-700 dark:text-blue-300 font-bold">
                          {out.valueA}
                        </span>
                        {out.changed ? (
                          <>
                            <ArrowRight className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                            <span className="text-purple-700 dark:text-purple-300 font-bold">
                              {out.valueB}
                            </span>
                          </>
                        ) : (
                          <span className="text-gray-400 text-[11px]">(Identical)</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Inputs Diff Section */}
              <div className="bg-white dark:bg-gray-850 p-3 rounded-lg border border-gray-200 dark:border-gray-800 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-500" />
                    Input Parameters Diff
                  </span>
                  <span className="text-[10px] text-gray-400 font-medium">
                    {diffComparison.inputDiffs.filter(i => i.changed).length} changed
                  </span>
                </div>

                <div className="space-y-1.5">
                  {diffComparison.inputDiffs.map(inp => (
                    <div
                      key={inp.id}
                      className={`p-2 rounded border text-xs font-mono flex items-center justify-between transition-colors ${
                        inp.changed
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                          : 'bg-gray-50/70 dark:bg-gray-800/40 border-gray-200/80 dark:border-gray-750'
                      }`}
                    >
                      <div className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                        {inp.changed && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                        <span>{inp.label}</span>
                      </div>

                      <div className="flex items-center space-x-2 text-right">
                        <span className="text-blue-700 dark:text-blue-300 font-semibold">
                          {inp.valueA || '""'}
                        </span>
                        {inp.changed ? (
                          <>
                            <ArrowRight className="w-3 h-3 text-blue-500" />
                            <span className="text-purple-700 dark:text-purple-300 font-semibold">
                              {inp.valueB || '""'}
                            </span>
                          </>
                        ) : (
                          <span className="text-gray-400 text-[11px]">(Identical)</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* History Items List (always visible or in list tab) */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {filteredHistory.length === 0 ? (
          <div className="text-center py-8 px-4 bg-gray-50 dark:bg-gray-850 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 text-gray-400 space-y-1">
            <History className="w-6 h-6 mx-auto stroke-1" />
            <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              No Evaluation History Found
            </div>
            <p className="text-[11px] text-gray-500">
              Run test evaluations in Single Test mode to automatically record historical snapshots.
            </p>
          </div>
        ) : (
          filteredHistory.map(item => {
            const isCompareA = selectedCompareIdA === item.id;
            const isCompareB = selectedCompareIdB === item.id;
            const isEditing = editingLabelId === item.id;

            return (
              <div
                key={item.id}
                className={`p-3 rounded-lg border transition-all text-xs space-y-2 shadow-2xs ${
                  isCompareA
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                    : isCompareB
                    ? 'border-purple-500 bg-purple-50/50 dark:bg-purple-950/30'
                    : 'border-gray-200/90 dark:border-gray-800 bg-white dark:bg-gray-850 hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                {/* Item Top Bar */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 flex-1 min-w-0 pr-2">
                    {/* Status Badge */}
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        item.result.status === 'SUCCESS'
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                          : item.result.status === 'NO_MATCH'
                          ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                          : 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {item.result.status === 'SUCCESS' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertCircle className="w-3 h-3" />
                      )}
                      {item.result.matchedRuleNumbers.length > 0
                        ? `Rule #${item.result.matchedRuleNumbers.join(', ')}`
                        : 'No Match'}
                    </span>

                    {/* Timestamp */}
                    <span className="text-[10px] text-gray-400 font-mono flex items-center gap-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {formatTime(item.timestamp)}
                    </span>

                    {/* Compare Selector Badges */}
                    {isCompareA && (
                      <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[9px] font-bold inline-flex items-center justify-center">
                        A
                      </span>
                    )}
                    {isCompareB && (
                      <span className="w-4 h-4 rounded-full bg-purple-600 text-white text-[9px] font-bold inline-flex items-center justify-center">
                        B
                      </span>
                    )}
                  </div>

                  {/* Actions Header */}
                  <div className="flex items-center space-x-1 flex-shrink-0">
                    <button
                      onClick={() => handleTogglePin(item.id)}
                      className={`p-1 rounded transition-colors ${
                        item.isPinned
                          ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                          : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
                      }`}
                      title={item.isPinned ? 'Unpin this record' : 'Pin to prevent auto-cleanup'}
                    >
                      <Pin className={`w-3.5 h-3.5 ${item.isPinned ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      onClick={() => handleToggleCompareSelection(item.id)}
                      className={`p-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                        isCompareA || isCompareB
                          ? 'bg-blue-600 text-white'
                          : 'hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-600 dark:text-gray-300'
                      }`}
                      title="Toggle as Compare A or Compare B"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => handleDelete(item.id)}
                      className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-gray-400 hover:text-rose-600 rounded transition-colors"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* User Label / Tag */}
                {isEditing ? (
                  <div className="flex items-center gap-1 pt-1">
                    <input
                      type="text"
                      value={editLabelText}
                      onChange={e => setEditLabelText(e.target.value)}
                      placeholder="Add a label / test name..."
                      className="flex-1 px-2 py-0.5 text-xs bg-white dark:bg-gray-900 border border-blue-400 rounded outline-none"
                      autoFocus
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSaveEditLabel(item.id);
                        if (e.key === 'Escape') setEditingLabelId(null);
                      }}
                    />
                    <button
                      onClick={() => handleSaveEditLabel(item.id)}
                      className="p-1 bg-blue-600 text-white rounded hover:bg-blue-700"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-300">
                    <span
                      onClick={() => handleStartEditLabel(item)}
                      className="cursor-pointer hover:underline text-gray-700 dark:text-gray-200 font-medium truncate flex items-center gap-1"
                      title="Click to edit label"
                    >
                      {item.label ? (
                        <span className="font-semibold text-blue-600 dark:text-blue-400">{item.label}</span>
                      ) : (
                        <span className="text-gray-400 italic text-[10px]">+ Add label...</span>
                      )}
                    </span>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {item.decisionName}
                    </span>
                  </div>
                )}

                {/* Inputs & Outputs Preview */}
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-gray-50/70 dark:bg-gray-800/50 p-2 rounded border border-gray-200/60 dark:border-gray-750 font-mono">
                  <div>
                    <div className="text-[9px] uppercase font-bold text-gray-400 mb-0.5">Inputs:</div>
                    <div className="space-y-0.5 text-gray-700 dark:text-gray-300 truncate">
                      {Object.entries(item.inputs).map(([k, v]) => (
                        <div key={k} className="truncate" title={`${k}: ${v}`}>
                          <span className="text-gray-400">{k}:</span> {v || '""'}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[9px] uppercase font-bold text-gray-400 mb-0.5">Calculated Outputs:</div>
                    <div className="space-y-0.5 text-emerald-700 dark:text-emerald-300 font-semibold truncate">
                      {Object.keys(item.result.calculatedOutputs).length === 0 ? (
                        <span className="text-gray-400 italic font-normal text-[10px]">None</span>
                      ) : (
                        Object.entries(item.result.calculatedOutputs).map(([k, v]) => (
                          <div key={k} className="truncate" title={`${k}: ${Array.isArray(v) ? v.join(',') : v}`}>
                            <span className="text-gray-400">{k}:</span> {Array.isArray(v) ? `[${v.join(',')}]` : String(v)}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Restore Inputs Button */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => onRestoreInputs(item.inputs)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 transition-colors"
                    title="Load these exact inputs into the test form"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore These Inputs</span>
                  </button>

                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectCompareA(item.id)}
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border transition-colors ${
                        isCompareA 
                          ? 'bg-blue-600 text-white border-blue-600' 
                          : 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-700 hover:bg-blue-50'
                      }`}
                    >
                      Set A
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCompareB(item.id);
                        setActiveTab('COMPARE');
                      }}
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border transition-colors ${
                        isCompareB 
                          ? 'bg-purple-600 text-white border-purple-600' 
                          : 'bg-white dark:bg-gray-800 text-purple-600 dark:text-purple-400 border-purple-300 dark:border-purple-700 hover:bg-purple-50'
                      }`}
                    >
                      Set B
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
