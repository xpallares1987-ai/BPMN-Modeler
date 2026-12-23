import React, { useEffect, useState, useMemo } from 'react';
import { 
  AlertTriangle, 
  AlertOctagon, 
  X, 
  CheckCircle, 
  Info, 
  Layers, 
  HelpCircle, 
  Sparkles, 
  ArrowRight, 
  RefreshCw, 
  Zap, 
  Filter,
  CheckCircle2
} from 'lucide-react';
import { parseDmnDecisionTables, DmnDecisionTableDef } from '../../lib/dmn/dmnEvaluator';
import { 
  analyzeDecisionTable, 
  TableAnalysisResult, 
  RuleIssue, 
  RuleResolutionSuggestion,
  applyResolutionToXml 
} from '../../lib/dmn/dmnConflictAnalyzer';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

export default function DmnRulesPanel({ isOpen, onClose, modeler }: Props) {
  const [analysisResults, setAnalysisResults] = useState<TableAnalysisResult[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'conflict' | 'overlap' | 'shadowed' | 'gap'>('all');
  const [selectedTableId, setSelectedTableId] = useState<string>('all');
  const [applyingSuggestionId, setApplyingSuggestionId] = useState<string | null>(null);
  const [resolutionToast, setResolutionToast] = useState<string | null>(null);

  const fetchAndAnalyze = async () => {
    if (!modeler) return;
    setIsAnalyzing(true);
    try {
      const { xml } = await modeler.saveXML({ format: true });
      if (!xml) return;

      const tables = parseDmnDecisionTables(xml);
      const results = tables.map(t => analyzeDecisionTable(t));
      setAnalysisResults(results);
    } catch (err) {
      console.error('Error analyzing rules in panel:', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchAndAnalyze();
    }
  }, [isOpen, modeler]);

  // Aggregate all issues
  const allIssues = useMemo(() => {
    const list: (RuleIssue & { tableDecisionName: string })[] = [];
    analysisResults.forEach(res => {
      if (selectedTableId === 'all' || res.decisionId === selectedTableId) {
        res.issues.forEach(issue => {
          list.push({ ...issue, tableDecisionName: res.decisionName });
        });
      }
    });
    return list;
  }, [analysisResults, selectedTableId]);

  const filteredIssues = useMemo(() => {
    if (activeFilter === 'all') return allIssues;
    if (activeFilter === 'conflict') return allIssues.filter(i => i.type === 'conflict');
    if (activeFilter === 'overlap') return allIssues.filter(i => i.type === 'overlap');
    if (activeFilter === 'shadowed') return allIssues.filter(i => i.type === 'shadowed');
    if (activeFilter === 'gap') return allIssues.filter(i => i.type === 'missing_fallback' || i.type === 'empty_cell' || i.type === 'range_gap');
    return allIssues;
  }, [allIssues, activeFilter]);

  const totalConflicts = useMemo(() => allIssues.filter(i => i.type === 'conflict').length, [allIssues]);
  const totalOverlaps = useMemo(() => allIssues.filter(i => i.type === 'overlap').length, [allIssues]);
  const totalShadows = useMemo(() => allIssues.filter(i => i.type === 'shadowed').length, [allIssues]);
  const totalGaps = useMemo(() => allIssues.filter(i => i.type !== 'conflict' && i.type !== 'overlap' && i.type !== 'shadowed').length, [allIssues]);

  const handleApplySuggestion = async (issue: RuleIssue, suggestion: RuleResolutionSuggestion) => {
    if (!modeler) return;
    setApplyingSuggestionId(suggestion.id);
    try {
      const { xml } = await modeler.saveXML({ format: true });
      const { updatedXml, success, message } = applyResolutionToXml(xml, issue.decisionId, suggestion);

      if (success) {
        await modeler.importXML(updatedXml);
        setResolutionToast(message);
        setTimeout(() => setResolutionToast(null), 3500);
        await fetchAndAnalyze();
      } else {
        setResolutionToast(message || 'Failed to apply resolution suggestion.');
        setTimeout(() => setResolutionToast(null), 4000);
      }
    } catch (err: any) {
      console.error('Error applying resolution:', err);
      setResolutionToast('Error applying suggestion: ' + (err?.message || 'Unknown error'));
      setTimeout(() => setResolutionToast(null), 4000);
    } finally {
      setApplyingSuggestionId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-[480px] bg-white dark:bg-gray-900 shadow-2xl border-l border-gray-200 dark:border-gray-800 z-50 flex flex-col animate-in slide-in-from-right duration-200 text-gray-900 dark:text-gray-100">
      
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/80 dark:bg-gray-900/80">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-base text-gray-900 dark:text-white">DMN Rule Quality & Logic Inspector</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">Detect overlaps, contradictions & gaps</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button 
            onClick={fetchAndAnalyze} 
            disabled={isAnalyzing}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title="Re-analyze rules"
          >
            <RefreshCw className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
          </button>
          <button 
            onClick={onClose} 
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/50 flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => setActiveFilter('all')}
          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
            activeFilter === 'all'
              ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-200/50 dark:hover:bg-gray-800'
          }`}
        >
          All ({allIssues.length})
        </button>
        <button
          onClick={() => setActiveFilter('conflict')}
          className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
            activeFilter === 'conflict'
              ? 'bg-rose-600 text-white'
              : 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
          }`}
        >
          <AlertOctagon className="w-3 h-3" />
          Conflicts ({totalConflicts})
        </button>
        <button
          onClick={() => setActiveFilter('overlap')}
          className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
            activeFilter === 'overlap'
              ? 'bg-amber-600 text-white'
              : 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50'
          }`}
        >
          <AlertTriangle className="w-3 h-3" />
          Overlaps ({totalOverlaps})
        </button>
        <button
          onClick={() => setActiveFilter('shadowed')}
          className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
            activeFilter === 'shadowed'
              ? 'bg-purple-600 text-white'
              : 'text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50'
          }`}
        >
          <Layers className="w-3 h-3" />
          Shadowed ({totalShadows})
        </button>
        <button
          onClick={() => setActiveFilter('gap')}
          className={`px-2.5 py-1 rounded-md font-medium transition-colors flex items-center gap-1 ${
            activeFilter === 'gap'
              ? 'bg-blue-600 text-white'
              : 'text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
          }`}
        >
          <HelpCircle className="w-3 h-3" />
          Gaps ({totalGaps})
        </button>
      </div>

      {/* Toast Feedback */}
      {resolutionToast && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/70 border-b border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{resolutionToast}</span>
        </div>
      )}

      {/* Issue Cards List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {filteredIssues.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center text-gray-500 space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-800">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div>
              <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">No Logic Issues Found</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {activeFilter === 'all' 
                  ? 'All decision table rules are free from contradictions, overlaps, and gaps.' 
                  : `No issues found matching filter "${activeFilter}".`}
              </p>
            </div>
          </div>
        ) : (
          filteredIssues.map((issue) => {
            const isConflict = issue.type === 'conflict';
            const isShadow = issue.type === 'shadowed';
            const isOverlap = issue.type === 'overlap';

            return (
              <div 
                key={issue.id}
                className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-850 shadow-2xs space-y-2.5 transition-all hover:border-indigo-300 dark:hover:border-indigo-700"
              >
                {/* Issue Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                        isConflict
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : isShadow
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                          : isOverlap
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                      }`}>
                        {issue.type}
                      </span>
                      {issue.ruleIndices.length > 0 && (
                        <span className="text-xs font-mono font-semibold text-gray-700 dark:text-gray-300">
                          Rules #{issue.ruleIndices.join(' & #')}
                        </span>
                      )}
                    </div>
                    <h3 className="font-semibold text-xs text-gray-900 dark:text-gray-100 leading-snug">
                      {issue.title}
                    </h3>
                  </div>
                  <span className="text-[10px] text-gray-400 shrink-0 max-w-[120px] truncate" title={issue.tableDecisionName}>
                    {issue.tableDecisionName}
                  </span>
                </div>

                {/* Message */}
                <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                  {issue.message}
                </p>

                {/* Overlap detail summary */}
                {issue.overlapDetails?.divergingOutputs && issue.overlapDetails.divergingOutputs.length > 0 && (
                  <div className="p-2 bg-gray-50 dark:bg-gray-800/60 rounded-md border border-gray-200 dark:border-gray-700/60 text-[11px] font-mono space-y-1">
                    {issue.overlapDetails.divergingOutputs.map((div, dIdx) => (
                      <div key={dIdx} className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-gray-500">{div.columnName}:</span>
                        <span className="text-rose-600 dark:text-rose-400 font-bold">{div.outputA || '(none)'}</span>
                        <span className="text-gray-400">vs</span>
                        <span className="text-purple-600 dark:text-purple-400 font-bold">{div.outputB || '(none)'}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Automated Suggestions */}
                {issue.suggestions && issue.suggestions.length > 0 && (
                  <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-indigo-500" />
                      Automated Resolutions
                    </span>
                    <div className="space-y-1.5">
                      {issue.suggestions.map((suggestion) => (
                        <div
                          key={suggestion.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="font-semibold text-gray-900 dark:text-gray-200 flex items-center gap-1 text-[11px]">
                              <Zap className="w-3 h-3 text-amber-500" />
                              {suggestion.title}
                            </div>
                            <p className="text-[10px] text-gray-500 dark:text-gray-400">
                              {suggestion.description}
                            </p>
                          </div>
                          <button
                            disabled={applyingSuggestionId === suggestion.id}
                            onClick={() => handleApplySuggestion(issue, suggestion)}
                            className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium transition-colors disabled:opacity-50 shadow-2xs"
                          >
                            {applyingSuggestionId === suggestion.id ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <ArrowRight className="w-3 h-3" />
                            )}
                            <span>{suggestion.badgeLabel || 'Apply'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="p-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/50 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
        <span>Based on DMN 1.3 FEEL specification</span>
        <button
          onClick={onClose}
          className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 font-medium transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}
