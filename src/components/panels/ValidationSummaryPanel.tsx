import React, { useState, useMemo, useCallback } from 'react';
import { 
  AlertCircle, 
  AlertTriangle, 
  CheckCircle2, 
  ChevronDown, 
  ChevronUp, 
  Crosshair, 
  Search, 
  ShieldAlert, 
  Sparkles,
  ExternalLink,
  Check,
  Eye,
  EyeOff
} from 'lucide-react';
import { useValidation, BpmnValidationError } from '../../context/ValidationContext';

interface ValidationSummaryPanelProps {
  modelerRef: React.RefObject<any>;
  tabType: 'bpmn' | 'dmn';
  isLintingEnabled?: boolean;
  onToggleLinting?: () => void;
}

export default function ValidationSummaryPanel({
  modelerRef,
  tabType,
  isLintingEnabled = true,
  onToggleLinting
}: ValidationSummaryPanelProps) {
  const { 
    validationDetails, 
    activeErrors, 
    isOverlayVisible, 
    toggleOverlayVisibility 
  } = useValidation();

  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [filterSeverity, setFilterSeverity] = useState<'all' | 'error' | 'warning'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // Group errors and warnings
  const errors = useMemo(() => {
    return validationDetails.filter(d => d.severity === 'error');
  }, [validationDetails]);

  const warnings = useMemo(() => {
    return validationDetails.filter(d => d.severity === 'warning');
  }, [validationDetails]);

  const totalCount = validationDetails.length;
  const errorCount = errors.length;
  const warningCount = warnings.length;

  // Filtered issue list based on severity filter and search text
  const filteredIssues = useMemo(() => {
    let list = validationDetails;

    if (filterSeverity === 'error') {
      list = errors;
    } else if (filterSeverity === 'warning') {
      list = warnings;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(item => 
        (item.elementName && item.elementName.toLowerCase().includes(q)) ||
        (item.elementId && item.elementId.toLowerCase().includes(q)) ||
        (item.message && item.message.toLowerCase().includes(q)) ||
        (item.elementType && item.elementType.toLowerCase().includes(q))
      );
    }

    return list;
  }, [validationDetails, errors, warnings, filterSeverity, searchQuery]);

  // Jump and Focus on Invalid Node Handler
  const jumpToNode = useCallback(async (elementId: string) => {
    if (!elementId || !modelerRef.current) return;
    const modeler = modelerRef.current;

    setFocusedId(elementId);
    setTimeout(() => {
      setFocusedId(prev => (prev === elementId ? null : prev));
    }, 2500);

    try {
      if (tabType === 'bpmn') {
        const elementRegistry = modeler.get('elementRegistry');
        const canvas = modeler.get('canvas');
        const selection = modeler.get('selection');
        if (!elementRegistry || !canvas) return;

        const element = elementRegistry.get(elementId);
        if (element) {
          // Pan camera smoothly to center element
          canvas.scrollToElement(element);
          
          // Select element in canvas
          if (selection) {
            selection.select(element);
          }

          // Add temporary pulsing focus ring marker
          canvas.addMarker(element.id, 'jump-focus-marker');
          setTimeout(() => {
            try {
              canvas.removeMarker(element.id, 'jump-focus-marker');
            } catch (e) {}
          }, 2500);
        }
      } else if (tabType === 'dmn') {
        // DMN Modeler can have multiple views (DRD, Decision Table, Literal Expression)
        let activeViewer = modeler.getActiveViewer ? modeler.getActiveViewer() : null;
        let elementRegistry = activeViewer ? activeViewer.get('elementRegistry', false) : null;
        let element = elementRegistry ? elementRegistry.get(elementId) : null;

        // If element is not in active view, try searching and opening view
        if (!element && modeler.getViews) {
          const views = modeler.getViews();
          // Find view that belongs to this element or switch to DRD
          const targetView = views.find((v: any) => v.element && (v.element.id === elementId || v.id === elementId));
          if (targetView) {
            await modeler.open(targetView);
          } else if (views.length > 0) {
            await modeler.open(views[0]);
          }
          activeViewer = modeler.getActiveViewer();
          elementRegistry = activeViewer ? activeViewer.get('elementRegistry', false) : null;
          element = elementRegistry ? elementRegistry.get(elementId) : null;
        }

        if (element && activeViewer) {
          const canvas = activeViewer.get('canvas', false);
          const selection = activeViewer.get('selection', false);
          if (canvas) {
            canvas.scrollToElement(element);
            canvas.addMarker(element.id, 'jump-focus-marker');
            setTimeout(() => {
              try {
                canvas.removeMarker(element.id, 'jump-focus-marker');
              } catch (e) {}
            }, 2500);
          }
          if (selection) {
            selection.select(element);
          }
        }
      }
    } catch (err) {
      console.warn('Failed to jump to node:', elementId, err);
    }
  }, [modelerRef, tabType]);

  // Jump to first active error
  const handleFocusFirst = () => {
    if (errors.length > 0 && errors[0].elementId) {
      jumpToNode(errors[0].elementId);
    } else if (validationDetails.length > 0 && validationDetails[0].elementId) {
      jumpToNode(validationDetails[0].elementId);
    }
  };

  // If linting is disabled, show small reactivation banner
  if (!isLintingEnabled) {
    return (
      <div 
        id="validation-summary-pill-disabled"
        className="absolute bottom-6 right-6 z-30"
      >
        <button
          type="button"
          onClick={onToggleLinting}
          className="flex items-center gap-2 px-3 py-2 bg-gray-900/90 hover:bg-gray-900 text-gray-200 text-xs rounded-full shadow-lg border border-gray-700 backdrop-blur transition-all active:scale-95"
          title="Enable live diagram validation"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-gray-400" />
          <span>Validation Paused</span>
          <span className="text-[10px] text-indigo-400 underline font-semibold">Enable</span>
        </button>
      </div>
    );
  }

  // COLLAPSED PILL VIEW
  if (isCollapsed) {
    const hasErrors = errorCount > 0;
    const hasWarnings = warningCount > 0;

    let pillBg = 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20';
    let pillIcon = <CheckCircle2 className="w-4 h-4 text-emerald-200" />;
    let pillText = 'Diagram Valid';

    if (hasErrors) {
      pillBg = 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/30 animate-pulse';
      pillIcon = <AlertCircle className="w-4 h-4 text-rose-200" />;
      pillText = `${errorCount} ${errorCount === 1 ? 'Error' : 'Errors'}${hasWarnings ? `, ${warningCount} Warn` : ''}`;
    } else if (hasWarnings) {
      pillBg = 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-500/20';
      pillIcon = <AlertTriangle className="w-4 h-4 text-amber-200" />;
      pillText = `${warningCount} ${warningCount === 1 ? 'Warning' : 'Warnings'}`;
    }

    return (
      <div 
        id="validation-summary-pill"
        className="absolute bottom-6 right-6 z-30 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full font-medium text-xs shadow-xl transition-all active:scale-95 border border-white/20 backdrop-blur ${pillBg}`}
          title="Click to expand active validation errors summary"
        >
          {pillIcon}
          <span className="font-semibold">{pillText}</span>
          <ChevronUp className="w-3.5 h-3.5 ml-0.5 opacity-80" />
        </button>
      </div>
    );
  }

  // EXPANDED PANEL VIEW
  return (
    <div 
      id="validation-summary-panel"
      className="absolute bottom-6 right-6 z-30 w-80 sm:w-96 max-w-[calc(100vw-3rem)] flex flex-col bg-white/95 dark:bg-gray-900/95 backdrop-blur-md rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-2xl overflow-hidden transition-all duration-200"
    >
      {/* Top Header */}
      <div className="px-3.5 py-2.5 bg-gray-50/90 dark:bg-gray-800/80 border-b border-gray-200/80 dark:border-gray-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`p-1.5 rounded-lg ${
            errorCount > 0 
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400' 
              : warningCount > 0 
                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400' 
                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
          }`}>
            {errorCount > 0 ? (
              <AlertCircle className="w-4 h-4 animate-bounce" />
            ) : warningCount > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
          </div>
          
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5 truncate">
              <span>Validation Summary</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-mono font-normal uppercase">
                {tabType}
              </span>
            </h4>
            <div className="flex items-center gap-1.5 text-[10px] font-mono mt-0.5">
              {errorCount > 0 && (
                <span className="text-rose-600 dark:text-rose-400 font-bold">
                  {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                </span>
              )}
              {warningCount > 0 && (
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  {errorCount > 0 && '• '}
                  {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
                </span>
              )}
              {totalCount === 0 && (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  All checks passed
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleOverlayVisibility}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              isOverlayVisible
                ? 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
            title={isOverlayVisible ? "Hide canvas error overlays" : "Show canvas error overlays"}
          >
            {isOverlayVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
            title="Minimize validation panel"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      {totalCount > 0 && (
        <div className="p-2.5 bg-gray-50/50 dark:bg-gray-900/40 border-b border-gray-200/60 dark:border-gray-800/60 space-y-2">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3 h-3 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by node name, ID, or issue..."
              className="w-full pl-7 pr-2.5 py-1 text-[11px] bg-white dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 placeholder-gray-400 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20"
            />
          </div>

          {/* Severity Segmented Filter */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFilterSeverity('all')}
              className={`flex-1 py-0.5 px-2 rounded text-[10px] font-semibold transition-colors text-center ${
                filterSeverity === 'all'
                  ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-2xs border border-gray-200 dark:border-gray-700'
                  : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
              }`}
            >
              All ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterSeverity('error')}
              className={`flex-1 py-0.5 px-2 rounded text-[10px] font-semibold transition-colors text-center ${
                filterSeverity === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 shadow-2xs border border-rose-200 dark:border-rose-800'
                  : 'text-gray-500 hover:text-rose-600 dark:hover:text-rose-400'
              }`}
            >
              Errors ({errorCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterSeverity('warning')}
              className={`flex-1 py-0.5 px-2 rounded text-[10px] font-semibold transition-colors text-center ${
                filterSeverity === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 shadow-2xs border border-amber-200 dark:border-amber-800'
                  : 'text-gray-500 hover:text-amber-600 dark:hover:text-amber-400'
              }`}
            >
              Warnings ({warningCount})
            </button>
          </div>
        </div>
      )}

      {/* Issues List Container */}
      <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800/60 p-1">
        {totalCount === 0 ? (
          <div className="py-6 px-4 text-center">
            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-2">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold text-gray-800 dark:text-gray-200">No active errors</p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              The {tabType.toUpperCase()} diagram is structurally sound and compliant.
            </p>
          </div>
        ) : filteredIssues.length === 0 ? (
          <div className="py-6 px-4 text-center text-gray-400 dark:text-gray-500 text-xs italic">
            No issues match your current filter.
          </div>
        ) : (
          filteredIssues.map((issue: BpmnValidationError) => {
            const isError = issue.severity === 'error';
            const isFocused = focusedId === issue.elementId;
            const displayName = issue.elementName || issue.elementId || 'Unnamed Element';
            const rawType = issue.elementType ? issue.elementType.replace(/^(bpmn:|dmn:)/, '') : 'Node';

            return (
              <div 
                key={issue.id}
                className={`p-2.5 rounded-xl transition-all ${
                  isFocused 
                    ? 'bg-indigo-50/80 dark:bg-indigo-950/40 ring-1 ring-indigo-500/50' 
                    : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {/* Left: Severity badge and node info */}
                  <div className="flex items-start gap-2 min-w-0">
                    <span className={`mt-0.5 shrink-0 ${isError ? 'text-rose-500' : 'text-amber-500'}`}>
                      {isError ? <AlertCircle className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-gray-900 dark:text-gray-100 truncate">
                          {displayName}
                        </span>
                        <span className="text-[9px] px-1 py-0.2 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-mono">
                          {rawType}
                        </span>
                        {issue.category && (
                          <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono uppercase font-semibold ${
                            issue.category === 'flow'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                          }`}>
                            {issue.category}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-gray-600 dark:text-gray-300 mt-0.5 leading-snug">
                        {issue.message}
                      </p>

                      {issue.suggestion && (
                        <p className="text-[10px] text-indigo-600 dark:text-indigo-400 mt-0.5 italic">
                          Tip: {issue.suggestion}
                        </p>
                      )}

                      <div className="text-[9px] font-mono text-gray-400 mt-1 truncate">
                        ID: {issue.elementId}
                      </div>
                    </div>
                  </div>

                  {/* Right: Direct Interactive Jump to Node Link */}
                  {issue.elementId && (
                    <button
                      type="button"
                      id={`jump-to-node-${issue.elementId}`}
                      onClick={() => jumpToNode(issue.elementId)}
                      className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold transition-all active:scale-95 shadow-2xs border ${
                        isFocused
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-indigo-500/20'
                          : 'bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                      }`}
                      title={`Jump and center view on ${displayName}`}
                    >
                      {isFocused ? (
                        <>
                          <Check className="w-3 h-3 text-white" />
                          <span>Focused</span>
                        </>
                      ) : (
                        <>
                          <Crosshair className="w-3 h-3" />
                          <span>Jump to node</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Quick Action */}
      {totalCount > 0 && (
        <div className="px-3 py-2 bg-gray-50/80 dark:bg-gray-800/60 border-t border-gray-200/60 dark:border-gray-800 flex items-center justify-between text-[11px]">
          <span className="text-gray-500 dark:text-gray-400">
            Click link to pan and focus element
          </span>

          <button
            type="button"
            onClick={handleFocusFirst}
            className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 text-[10px]"
          >
            <Sparkles className="w-3 h-3" />
            <span>Focus first issue</span>
          </button>
        </div>
      )}
    </div>
  );
}
