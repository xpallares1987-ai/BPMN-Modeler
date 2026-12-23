import React, { useState } from 'react';
import { 
  AlertTriangle, 
  AlertOctagon, 
  Sparkles, 
  CheckCircle2, 
  X, 
  ArrowRight, 
  Trash2, 
  RefreshCw, 
  ShieldAlert, 
  Layers, 
  HelpCircle,
  Zap
} from 'lucide-react';
import { 
  RuleIssue, 
  RuleResolutionSuggestion, 
  TableAnalysisResult 
} from '../../lib/dmn/dmnConflictAnalyzer';

interface RuleSuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  issue: RuleIssue | null;
  tableAnalysis: TableAnalysisResult | null;
  onApplySuggestion: (suggestion: RuleResolutionSuggestion) => Promise<{ success: boolean; message: string }>;
}

export const RuleSuggestionModal: React.FC<RuleSuggestionModalProps> = ({
  isOpen,
  onClose,
  issue,
  tableAnalysis,
  onApplySuggestion
}) => {
  const [isApplying, setIsApplying] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !issue) return null;

  const handleApply = async (suggestion: RuleResolutionSuggestion) => {
    setIsApplying(true);
    setSuccessMessage(null);
    setErrorMessage(null);
    try {
      const res = await onApplySuggestion(suggestion);
      if (res.success) {
        setSuccessMessage(res.message);
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setErrorMessage(res.message || 'Failed to apply resolution.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error occurred while applying resolution.');
    } finally {
      setIsApplying(false);
    }
  };

  const getSeverityBadge = () => {
    switch (issue.type) {
      case 'conflict':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Contradiction Conflict
          </span>
        );
      case 'shadowed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
            <Layers className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            Unreachable / Shadowed
          </span>
        );
      case 'overlap':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Rule Overlap / Redundancy
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <HelpCircle className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Logic Gap
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div 
        className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-gray-800 dark:text-gray-100"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/80 dark:bg-gray-900/80">
          <div className="flex items-center gap-3">
            {getSeverityBadge()}
            <div>
              <h3 className="font-semibold text-base text-gray-900 dark:text-gray-50 leading-tight">
                {issue.title}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Decision: <span className="font-medium text-gray-700 dark:text-gray-300">{tableAnalysis?.decisionName || issue.decisionName}</span> • Hit Policy: <span className="font-semibold text-indigo-600 dark:text-indigo-400">{tableAnalysis?.hitPolicy || 'FIRST'}</span>
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Explanation Alert */}
          <div className="p-3.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/80 text-sm leading-relaxed">
            <p className="text-gray-700 dark:text-gray-300">{issue.message}</p>
          </div>

          {/* Overlap & Conflict Breakdown */}
          {issue.overlapDetails && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                Collision Analysis
              </h4>
              <div className="bg-gray-50 dark:bg-gray-800/40 rounded-lg p-3 border border-gray-200 dark:border-gray-700/60 text-xs space-y-2">
                <div>
                  <span className="font-semibold text-gray-600 dark:text-gray-300">Colliding Conditions:</span>{' '}
                  <span className="text-gray-800 dark:text-gray-200 font-mono">
                    {issue.overlapDetails.overlappingConditionSummary}
                  </span>
                </div>
                {issue.overlapDetails.divergingOutputs && issue.overlapDetails.divergingOutputs.length > 0 && (
                  <div>
                    <span className="font-semibold text-rose-600 dark:text-rose-400">Contradicting Outputs:</span>
                    <div className="mt-1 space-y-1">
                      {issue.overlapDetails.divergingOutputs.map((div, idx) => (
                        <div key={idx} className="flex items-center gap-2 font-mono bg-white dark:bg-gray-900 px-2.5 py-1.5 rounded border border-rose-200 dark:border-rose-900/60">
                          <span className="text-gray-500">{div.columnName}:</span>
                          <span className="text-blue-600 dark:text-blue-400 font-bold">{div.outputA || '(empty)'}</span>
                          <span className="text-gray-400">vs</span>
                          <span className="text-purple-600 dark:text-purple-400 font-bold">{div.outputB || '(empty)'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Success / Error Banners */}
          {successMessage && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 rounded-lg text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center gap-2 animate-in fade-in">
              <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Automated Suggestions */}
          <div className="space-y-2.5 pt-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              Automated Suggestions ({issue.suggestions.length})
            </h4>

            <div className="space-y-2">
              {issue.suggestions.map((suggestion) => (
                <div 
                  key={suggestion.id}
                  className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700 bg-white dark:bg-gray-800/80 transition-all flex items-start justify-between gap-3 shadow-2xs"
                >
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      {suggestion.title}
                    </div>
                    <p className="text-gray-500 dark:text-gray-400 leading-relaxed">
                      {suggestion.description}
                    </p>
                  </div>
                  <button
                    disabled={isApplying}
                    onClick={() => handleApply(suggestion)}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 disabled:opacity-50 transition-colors shadow-2xs"
                  >
                    {isApplying ? (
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
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
