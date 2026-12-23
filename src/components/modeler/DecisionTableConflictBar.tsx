import React, { useState } from 'react';
import { 
  AlertTriangle, 
  AlertOctagon, 
  CheckCircle2, 
  Layers, 
  Sparkles, 
  HelpCircle, 
  Wand2, 
  FlaskConical, 
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Zap,
  Keyboard,
  GitCompare
} from 'lucide-react';
import { 
  TableAnalysisResult, 
  RuleIssue, 
  RuleResolutionSuggestion 
} from '../../lib/dmn/dmnConflictAnalyzer';
import { RuleSuggestionModal } from './RuleSuggestionModal';

interface DecisionTableConflictBarProps {
  tableAnalysis: TableAnalysisResult | null;
  onApplySuggestion: (suggestion: RuleResolutionSuggestion) => Promise<{ success: boolean; message: string }>;
  onInjectSampleConflict?: () => Promise<{ success: boolean; message: string }>;
  onAutoResolveSafe?: () => Promise<{ resolvedCount: number; messages: string[] }>;
  onOpenRulesPanel?: () => void;
  onOpenAiRuleGenerator?: () => void;
  onOpenDiff?: () => void;
  canEdit?: boolean;
}

export const DecisionTableConflictBar: React.FC<DecisionTableConflictBarProps> = ({
  tableAnalysis,
  onApplySuggestion,
  onInjectSampleConflict,
  onAutoResolveSafe,
  onOpenRulesPanel,
  onOpenAiRuleGenerator,
  onOpenDiff,
  canEdit = true
}) => {
  const [selectedIssue, setSelectedIssue] = useState<RuleIssue | null>(null);
  const [isInjecting, setIsInjecting] = useState(false);
  const [isAutoResolving, setIsAutoResolving] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  if (!tableAnalysis) return null;

  const {
    decisionName,
    hitPolicy,
    totalRules,
    conflictsCount,
    overlapsCount,
    shadowsCount,
    gapsCount,
    issues
  } = tableAnalysis;

  const hasIssues = issues.length > 0;

  const handleInjectSample = async () => {
    if (!onInjectSampleConflict) return;
    setIsInjecting(true);
    setActionFeedback(null);
    try {
      const res = await onInjectSampleConflict();
      setActionFeedback(res.message);
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setIsInjecting(false);
    }
  };

  const handleAutoResolve = async () => {
    if (!onAutoResolveSafe) return;
    setIsAutoResolving(true);
    setActionFeedback(null);
    try {
      const res = await onAutoResolveSafe();
      if (res.resolvedCount > 0) {
        setActionFeedback(`Resolved ${res.resolvedCount} safe issue(s).`);
      } else {
        setActionFeedback('No automated safe fixes found. Click on individual issues to resolve.');
      }
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setIsAutoResolving(false);
    }
  };

  return (
    <div className="w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shadow-2xs transition-all z-20">
      {/* Left side: Status badge & Title */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="flex items-center gap-1.5 font-medium text-gray-700 dark:text-gray-300">
          <span className="text-gray-400 dark:text-gray-500">Decision:</span>
          <span className="font-semibold text-gray-900 dark:text-white max-w-[200px] truncate" title={decisionName}>
            {decisionName}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-bold text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700">
            {hitPolicy}
          </span>
          <span className="text-gray-400">({totalRules} rules)</span>
        </div>

        <div className="h-3.5 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />

        {/* Issue Status Badges */}
        {hasIssues ? (
          <div className="flex items-center gap-1.5 flex-wrap">
            {conflictsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 animate-pulse">
                <AlertOctagon className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                {conflictsCount} {conflictsCount === 1 ? 'Conflict' : 'Conflicts'}
              </span>
            )}
            {overlapsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                {overlapsCount} {overlapsCount === 1 ? 'Overlap' : 'Overlaps'}
              </span>
            )}
            {shadowsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                <Layers className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                {shadowsCount} Shadowed
              </span>
            )}
            {gapsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                <HelpCircle className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                {gapsCount} {gapsCount === 1 ? 'Logic Gap' : 'Logic Gaps'}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Logic Matrix Clean (0 conflicts or gaps)</span>
          </div>
        )}

        {/* Quick Clickable Issue Chips */}
        {hasIssues && (
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[420px] py-0.5">
            {issues.slice(0, 4).map((issue) => {
              const ruleLabel = issue.ruleIndices.length > 0 
                ? `R#${issue.ruleIndices.join(' & #')}` 
                : 'Gap';
              const isConflict = issue.type === 'conflict';
              const isShadow = issue.type === 'shadowed';

              return (
                <button
                  key={issue.id}
                  onClick={() => setSelectedIssue(issue)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border flex items-center gap-1 shrink-0 transition-all hover:scale-102 ${
                    isConflict
                      ? 'bg-rose-100/80 hover:bg-rose-200/80 dark:bg-rose-900/40 dark:hover:bg-rose-900/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                      : isShadow
                      ? 'bg-purple-100/80 hover:bg-purple-200/80 dark:bg-purple-900/40 dark:hover:bg-purple-900/60 border-purple-300 dark:border-purple-700 text-purple-900 dark:text-purple-200'
                      : 'bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-900/40 dark:hover:bg-amber-900/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                  }`}
                  title={`${issue.title} - Click for automated resolution`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>{ruleLabel}</span>
                  <ChevronRight className="w-2.5 h-2.5 opacity-60" />
                </button>
              );
            })}
            {issues.length > 4 && (
              <span className="text-[10px] text-gray-400">+{issues.length - 4} more</span>
            )}
          </div>
        )}

        {actionFeedback && (
          <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium animate-in fade-in">
            {actionFeedback}
          </span>
        )}
      </div>

      {/* Right side actions */}
      <div className="flex items-center gap-2">
        {/* Keyboard Navigation Shortcuts Guide */}
        <div 
          className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded bg-gray-100/90 dark:bg-gray-800/90 text-[10px] text-gray-600 dark:text-gray-400 border border-gray-200/80 dark:border-gray-700/80 select-none" 
          title="Keyboard Navigation: Arrow keys to move between cells, Enter to edit or move to next row, Tab to jump column, Esc to exit editing"
        >
          <Keyboard className="w-3 h-3 text-blue-500 shrink-0" />
          <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[9px] font-bold text-gray-700 dark:text-gray-200">↑↓←→</span>
          <span>Move</span>
          <span className="text-gray-300 dark:text-gray-600">•</span>
          <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[9px] font-bold text-gray-700 dark:text-gray-200">Enter</span>
          <span>Edit</span>
          <span className="text-gray-300 dark:text-gray-600">•</span>
          <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[9px] font-bold text-gray-700 dark:text-gray-200">Tab</span>
          <span>Next Col</span>
          <span className="text-gray-300 dark:text-gray-600">•</span>
          <span className="font-mono px-1 py-0.2 rounded bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-[9px] font-bold text-gray-700 dark:text-gray-200">Esc</span>
          <span>Nav</span>
        </div>

        {canEdit && onOpenAiRuleGenerator && (
          <button
            onClick={onOpenAiRuleGenerator}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
            title="Generate a logical decision rule from natural language freight policy using Gemini AI"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Generate Rule (AI)</span>
          </button>
        )}

        {hasIssues && canEdit && (
          <button
            onClick={handleAutoResolve}
            disabled={isAutoResolving}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold transition-colors shadow-2xs"
            title="Auto-resolve duplicates and safe gaps"
          >
            <Wand2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Auto-Fix Safe</span>
          </button>
        )}

        {/* Inject sample conflict button for testing */}
        {canEdit && onInjectSampleConflict && (
          <button
            onClick={handleInjectSample}
            disabled={isInjecting}
            className="flex items-center gap-1 px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 text-xs transition-colors"
            title="Add a sample overlapping rule to test the conflict warning system"
          >
            <FlaskConical className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>Simulate Conflict</span>
          </button>
        )}

        {onOpenDiff && (
          <button
            onClick={onOpenDiff}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 text-xs transition-colors"
            title="Open DMN Table Version Diff view"
          >
            <GitCompare className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Diff Versions</span>
          </button>
        )}

        {onOpenRulesPanel && (
          <button
            onClick={onOpenRulesPanel}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 text-xs transition-colors"
            title="Open comprehensive DMN Rules Validator Panel"
          >
            <span>All Rules</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Suggestion & Resolution Modal */}
      <RuleSuggestionModal
        isOpen={Boolean(selectedIssue)}
        onClose={() => setSelectedIssue(null)}
        issue={selectedIssue}
        tableAnalysis={tableAnalysis}
        onApplySuggestion={onApplySuggestion}
      />
    </div>
  );
};
