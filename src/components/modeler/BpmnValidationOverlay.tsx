import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  AlertCircle, 
  AlertTriangle, 
  Eye, 
  EyeOff, 
  ChevronRight, 
  ChevronLeft, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  Target, 
  RotateCw
} from 'lucide-react';
import { useValidation, BpmnValidationError } from '../../context/ValidationContext';

interface BpmnValidationOverlayProps {
  modelerRef: React.MutableRefObject<any>;
  className?: string;
  onSelectElement?: (elementId: string) => void;
  isLintingEnabled?: boolean;
  onEnableLinting?: () => void;
}

/**
 * Visual overlay component that highlights BPMN elements with active validation
 * errors identified by the ValidationProvider, utilizing red pulsing borders.
 */
export default function BpmnValidationOverlay({
  modelerRef,
  className = '',
  onSelectElement,
  isLintingEnabled,
  onEnableLinting
}: BpmnValidationOverlayProps) {
  const { 
    validationDetails, 
    validationErrors, 
    activeErrors,
    isOverlayVisible, 
    toggleOverlayVisibility 
  } = useValidation();

  const [isPanelExpanded, setIsPanelExpanded] = useState(false);
  const [currentErrorIndex, setCurrentErrorIndex] = useState(0);
  const registeredOverlaysRef = useRef<Set<string>>(new Set());
  const markedElementsRef = useRef<Set<string>>(new Set());

  // Aggregate active errors related to BPMN elements
  const bpmnErrors = useMemo(() => {
    if (validationDetails && validationDetails.length > 0) {
      return validationDetails.filter(d => d.severity === 'error' || d.severity === 'warning');
    }

    // Fallback parsing from raw validationErrors strings
    return validationErrors.map((err, idx) => {
      const match = err.match(/^(ERROR|WARNING|INFO):\s*(.*?)(?:\s*\((?:Element|Node):\s*(.*?)\))?$/i);
      const severity = (match && match[1] ? match[1].toLowerCase() : 'error') as 'error' | 'warning';
      const message = match && match[2] ? match[2].trim() : err;
      const elementRef = match && match[3] ? match[3].trim() : '';

      return {
        id: `err-fb-${idx}-${elementRef || 'unknown'}`,
        elementId: elementRef,
        elementName: elementRef,
        message,
        severity,
        category: 'general',
        timestamp: Date.now()
      } as BpmnValidationError;
    });
  }, [validationDetails, validationErrors]);

  // Group errors by elementId or elementName
  const errorsByElement = useMemo(() => {
    const map = new Map<string, BpmnValidationError[]>();
    bpmnErrors.forEach(err => {
      const key = err.elementId || err.elementName;
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(err);
    });
    return map;
  }, [bpmnErrors]);

  const uniqueElementKeys = useMemo(() => Array.from(errorsByElement.keys()), [errorsByElement]);

  // Helper to resolve an element from bpmn-js elementRegistry by either its ID or businessObject name
  const findBpmnElement = useCallback((elementKey: string) => {
    if (!modelerRef.current) return null;
    try {
      const elementRegistry = modelerRef.current.get('elementRegistry');
      if (!elementRegistry) return null;

      // 1. Direct match by ID
      const direct = elementRegistry.get(elementKey);
      if (direct) return direct;

      // 2. Lookup by businessObject.name
      const all = elementRegistry.getAll();
      const byName = all.find((el: any) => 
        el.businessObject && 
        el.businessObject.name && 
        el.businessObject.name.trim() === elementKey.trim()
      );
      return byName || null;
    } catch {
      return null;
    }
  }, [modelerRef]);

  // Navigate & zoom camera to an element with an active error
  const focusElement = useCallback((elementKey: string) => {
    if (!modelerRef.current) return;
    try {
      const el = findBpmnElement(elementKey);
      if (!el) return;

      const canvas = modelerRef.current.get('canvas');
      const selection = modelerRef.current.get('selection');

      if (selection) {
        selection.select(el);
      }

      if (canvas && el.x !== undefined && el.y !== undefined) {
        const viewbox = canvas.viewbox();
        canvas.viewbox({
          x: el.x - viewbox.width / 2 + (el.width || 80) / 2,
          y: el.y - viewbox.height / 2 + (el.height || 60) / 2,
          width: viewbox.width,
          height: viewbox.height
        });
      }

      if (onSelectElement) {
        onSelectElement(el.id);
      }
    } catch (e) {
      console.warn('[BpmnValidationOverlay] Focus element error:', e);
    }
  }, [findBpmnElement, modelerRef, onSelectElement]);

  const handleNextError = useCallback(() => {
    if (uniqueElementKeys.length === 0) return;
    const nextIdx = (currentErrorIndex + 1) % uniqueElementKeys.length;
    setCurrentErrorIndex(nextIdx);
    focusElement(uniqueElementKeys[nextIdx]);
  }, [currentErrorIndex, uniqueElementKeys, focusElement]);

  const handlePrevError = useCallback(() => {
    if (uniqueElementKeys.length === 0) return;
    const prevIdx = (currentErrorIndex - 1 + uniqueElementKeys.length) % uniqueElementKeys.length;
    setCurrentErrorIndex(prevIdx);
    focusElement(uniqueElementKeys[prevIdx]);
  }, [currentErrorIndex, uniqueElementKeys, focusElement]);

  // Synchronize red pulsing borders and overlays in bpmn-js canvas
  useEffect(() => {
    if (!modelerRef.current) return;
    const modeler = modelerRef.current;

    let canvas: any;
    let overlays: any;
    let elementRegistry: any;

    try {
      canvas = modeler.get('canvas');
      overlays = modeler.get('overlays');
      elementRegistry = modeler.get('elementRegistry');
    } catch {
      return;
    }

    if (!canvas || !overlays || !elementRegistry) return;

    // 1. Clear previous canvas markers and overlays
    markedElementsRef.current.forEach(elId => {
      try {
        canvas.removeMarker(elId, 'highlight-validation-error');
      } catch {}
    });
    markedElementsRef.current.clear();

    registeredOverlaysRef.current.forEach(overlayId => {
      try {
        overlays.remove(overlayId);
      } catch {}
    });
    registeredOverlaysRef.current.clear();

    // If overlay is hidden or no active errors, stop here
    if (!isOverlayVisible || bpmnErrors.length === 0) {
      return;
    }

    // 2. Apply red pulsing borders and overlay badge for each element with active errors
    errorsByElement.forEach((errors, elementKey) => {
      const el = findBpmnElement(elementKey);
      if (!el || !el.id) return;

      const elementId = el.id;

      // Add native SVG pulsating marker to the element shape
      try {
        canvas.addMarker(elementId, 'highlight-validation-error');
        markedElementsRef.current.add(elementId);
      } catch (e) {
        console.warn('[BpmnValidationOverlay] Could not add marker:', e);
      }

      // Determine appropriate shape dimensions and corner radius
      const isConnection = !!(el.waypoints && el.waypoints.length > 0);
      const width = el.width || 100;
      const height = el.height || 80;
      const isCircle = el.type && (el.type.includes('Event'));
      const isGateway = el.type && el.type.includes('Gateway');

      const primaryError = errors[0];
      const errorCount = errors.length;
      const hasStrictError = errors.some(e => e.severity === 'error');

      const borderColor = hasStrictError ? '#ef4444' : '#f59e0b';
      const badgeBg = hasStrictError ? 'bg-red-600' : 'bg-amber-600';
      const badgeRing = hasStrictError ? 'ring-red-400' : 'ring-amber-400';

      // Shape-specific styling for the pulsing frame
      const borderRadius = isCircle ? '9999px' : isGateway ? '8px' : '12px';
      const transformStyle = isGateway ? 'transform: rotate(45deg);' : '';

      // Create an overlay containing the red pulsing border box (for shapes) and interactive badge using safe DOM APIs
      try {
        const overlayNode = document.createElement('div');
        overlayNode.className = 'bpmn-validation-overlay-item relative pointer-events-none';

        let overlayPosition: any = { top: 0, left: 0 };

        const createAlertSvg = (hasMultiple: boolean) => {
          const svgNS = 'http://www.w3.org/2000/svg';
          const svg = document.createElementNS(svgNS, 'svg');
          svg.setAttribute('class', `w-3 h-3 ${hasMultiple ? 'mr-0.5' : ''}`);
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('stroke-width', '2.5');
          svg.setAttribute('stroke-linecap', 'round');
          svg.setAttribute('stroke-linejoin', 'round');

          const circle = document.createElementNS(svgNS, 'circle');
          circle.setAttribute('cx', '12');
          circle.setAttribute('cy', '12');
          circle.setAttribute('r', '10');
          svg.appendChild(circle);

          const line1 = document.createElementNS(svgNS, 'line');
          line1.setAttribute('x1', '12');
          line1.setAttribute('y1', '8');
          line1.setAttribute('x2', '12');
          line1.setAttribute('y2', '12');
          svg.appendChild(line1);

          const line2 = document.createElementNS(svgNS, 'line');
          line2.setAttribute('x1', '12');
          line2.setAttribute('y1', '16');
          line2.setAttribute('x2', '12.01');
          line2.setAttribute('y2', '16');
          svg.appendChild(line2);
          return svg;
        };

        const buildBadgeWrapper = (wrapperClass: string, tooltipClass: string) => {
          const wrapper = document.createElement('div');
          wrapper.className = wrapperClass;
          wrapper.setAttribute('data-validation-target', elementId);
          wrapper.title = `${primaryError.message}${errorCount > 1 ? ` (+${errorCount - 1} more issues)` : ''}`;

          const pill = document.createElement('div');
          pill.className = `${badgeBg} text-white text-[10px] font-bold h-6 min-w-6 px-1.5 rounded-full flex items-center justify-center shadow-lg ring-2 ${badgeRing} ring-offset-1 hover:scale-115 transition-transform`;
          pill.appendChild(createAlertSvg(errorCount > 1));
          if (errorCount > 1) {
            const countSpan = document.createElement('span');
            countSpan.textContent = String(errorCount);
            pill.appendChild(countSpan);
          }
          wrapper.appendChild(pill);

          const tooltip = document.createElement('div');
          tooltip.className = tooltipClass;

          const headerRow = document.createElement('div');
          headerRow.className = 'flex items-center gap-1.5 font-bold text-red-400 mb-1 border-b border-gray-800 pb-1';
          const sevBadge = document.createElement('span');
          sevBadge.className = 'uppercase tracking-wider text-[9px] px-1 py-0.5 bg-red-950/80 border border-red-800 rounded';
          sevBadge.textContent = primaryError.severity;
          const elLabel = document.createElement('span');
          elLabel.className = 'truncate';
          elLabel.textContent = el.businessObject?.name || el.id;
          headerRow.appendChild(sevBadge);
          headerRow.appendChild(elLabel);
          tooltip.appendChild(headerRow);

          const msgP = document.createElement('p');
          msgP.className = 'text-gray-200 leading-snug';
          msgP.textContent = primaryError.message;
          tooltip.appendChild(msgP);

          if (errorCount > 1) {
            const moreDiv = document.createElement('div');
            moreDiv.className = 'mt-1.5 pt-1 border-t border-gray-800 text-[10px] text-gray-400';
            moreDiv.textContent = `+ ${errorCount - 1} additional issue(s)`;
            tooltip.appendChild(moreDiv);
          }

          const hintDiv = document.createElement('div');
          hintDiv.className = 'mt-1 text-[9px] text-blue-400';
          hintDiv.textContent = 'Click badge to focus element';
          tooltip.appendChild(hintDiv);

          wrapper.appendChild(tooltip);
          wrapper.addEventListener('click', (e) => {
            e.stopPropagation();
            focusElement(elementId);
          });
          return wrapper;
        };

        if (isConnection) {
          overlayNode.style.width = '32px';
          overlayNode.style.height = '32px';
          overlayNode.style.margin = '-16px 0 0 -16px';

          if (el.waypoints && el.waypoints.length >= 2) {
            const pStart = el.waypoints[0];
            const pEnd = el.waypoints[el.waypoints.length - 1];
            const midX = Math.round((pStart.x + pEnd.x) / 2);
            const midY = Math.round((pStart.y + pEnd.y) / 2);
            overlayPosition = { left: midX, top: midY };
          }

          overlayNode.appendChild(
            buildBadgeWrapper(
              'absolute inset-0 pointer-events-auto flex items-center justify-center cursor-pointer group',
              'absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2.5 bg-gray-900/95 text-white text-[11px] rounded-lg shadow-xl border border-red-500/30 backdrop-blur-sm opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-150 z-50'
            )
          );
        } else {
          overlayNode.style.width = `${width + 12}px`;
          overlayNode.style.height = `${height + 12}px`;
          overlayNode.style.margin = '-6px 0 0 -6px';

          const pulseBox = document.createElement('div');
          pulseBox.className = 'bpmn-validation-pulsing-border absolute inset-0 rounded-lg pointer-events-none';
          pulseBox.style.border = `2.5px solid ${borderColor}`;
          pulseBox.style.borderRadius = borderRadius;
          if (isGateway) {
            pulseBox.style.transform = 'rotate(45deg)';
          }
          overlayNode.appendChild(pulseBox);

          overlayNode.appendChild(
            buildBadgeWrapper(
              'absolute -top-3 -right-3 pointer-events-auto flex items-center justify-center cursor-pointer group',
              'absolute bottom-full right-0 mb-2 w-64 p-2.5 bg-gray-900/95 text-white text-[11px] rounded-lg shadow-xl border border-red-500/30 backdrop-blur-sm opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-150 z-50'
            )
          );
        }

        const overlayId = overlays.add(elementId, 'validation-error-pulse', {
          position: overlayPosition,
          html: overlayNode
        });

        registeredOverlaysRef.current.add(overlayId);
      } catch (e) {
        console.warn('[BpmnValidationOverlay] Could not add overlay for element:', elementId, e);
      }
    });

    return () => {
      // Cleanup on unmount or before re-run
      markedElementsRef.current.forEach(elId => {
        try {
          canvas.removeMarker(elId, 'highlight-validation-error');
        } catch {}
      });
      markedElementsRef.current.clear();

      registeredOverlaysRef.current.forEach(overlayId => {
        try {
          overlays.remove(overlayId);
        } catch {}
      });
      registeredOverlaysRef.current.clear();
    };
  }, [bpmnErrors, isOverlayVisible, errorsByElement, findBpmnElement, focusElement, modelerRef]);

  const hasErrors = bpmnErrors.length > 0;
  const criticalCount = bpmnErrors.filter(e => e.severity === 'error').length;
  const warningCount = bpmnErrors.filter(e => e.severity === 'warning').length;

  return (
    <div 
      id="bpmn-validation-overlay-container" 
      className={`absolute top-14 left-6 z-30 select-none ${className}`}
    >
      <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border border-gray-200 dark:border-gray-800 shadow-xl rounded-xl overflow-hidden transition-all duration-200 w-72">
        {/* Main Status Header */}
        <div className="p-2.5 flex items-center justify-between gap-2 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2 min-w-0">
            {hasErrors ? (
              <div className="relative flex items-center justify-center">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600"></span>
                </span>
              </div>
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            )}

            <div className="min-w-0">
              <span className="text-xs font-bold text-gray-900 dark:text-gray-100 block truncate leading-tight">
                {hasErrors 
                  ? `Validation Issues (${bpmnErrors.length})` 
                  : 'Diagram Validation'}
              </span>
              <span className="text-[10px] text-gray-500 dark:text-gray-400 block truncate">
                {hasErrors 
                  ? `${criticalCount} error${criticalCount !== 1 ? 's' : ''}, ${warningCount} warning${warningCount !== 1 ? 's' : ''}`
                  : 'All BPMN nodes verified'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Toggle Overlay Pulse Highlights */}
            <button
              id="btn-toggle-bpmn-validation-overlay"
              type="button"
              onClick={toggleOverlayVisibility}
              title={isOverlayVisible ? "Hide red pulsing borders on canvas" : "Show red pulsing borders on canvas"}
              className={`p-1.5 rounded-md transition-colors ${
                isOverlayVisible 
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 hover:bg-red-100' 
                  : 'text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              {isOverlayVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>

            {/* Expand / Collapse Details Drawer */}
            {hasErrors && (
              <button
                id="btn-expand-bpmn-validation-details"
                type="button"
                onClick={() => setIsPanelExpanded(prev => !prev)}
                title={isPanelExpanded ? "Collapse error list" : "Expand error list"}
                className="p-1.5 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md transition-colors"
              >
                {isPanelExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>

        {/* Step-by-step Quick Focus Stepper */}
        {hasErrors && isOverlayVisible && (
          <div className="px-2.5 py-1.5 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
              <Target className="w-3 h-3 text-red-500" />
              <span>
                Node {uniqueElementKeys.length > 0 ? currentErrorIndex + 1 : 0} of {uniqueElementKeys.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                id="btn-bpmn-prev-validation-error"
                type="button"
                onClick={handlePrevError}
                disabled={uniqueElementKeys.length <= 1}
                className="p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 rounded disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Previous error node"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                id="btn-bpmn-focus-current-error"
                type="button"
                onClick={() => uniqueElementKeys.length > 0 && focusElement(uniqueElementKeys[currentErrorIndex])}
                className="px-1.5 py-0.5 text-[10px] font-semibold bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 hover:bg-red-200 rounded transition-colors"
                title="Center camera on element"
              >
                Focus
              </button>
              <button
                id="btn-bpmn-next-validation-error"
                type="button"
                onClick={handleNextError}
                disabled={uniqueElementKeys.length <= 1}
                className="p-1 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 rounded disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Next error node"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Expanded Error List */}
        {isPanelExpanded && hasErrors && (
          <div className="max-h-56 overflow-y-auto p-2 space-y-1.5 text-xs">
            {uniqueElementKeys.map((elementKey, idx) => {
              const errors = errorsByElement.get(elementKey) || [];
              const isSelected = idx === currentErrorIndex;
              const hasStrict = errors.some(e => e.severity === 'error');

              return (
                <div
                  key={elementKey}
                  onClick={() => {
                    setCurrentErrorIndex(idx);
                    focusElement(elementKey);
                  }}
                  className={`p-2 rounded-lg border cursor-pointer transition-all ${
                    isSelected 
                      ? 'bg-red-50/90 dark:bg-red-950/40 border-red-300 dark:border-red-800 shadow-2xs' 
                      : 'bg-white dark:bg-gray-800/80 border-gray-100 dark:border-gray-700 hover:border-red-200 dark:hover:border-red-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1 mb-1">
                    <div className="flex items-center gap-1.5 font-semibold text-[11px] text-gray-900 dark:text-gray-100 truncate">
                      {hasStrict ? (
                        <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                      <span className="truncate">{elementKey}</span>
                    </div>
                    <span className="text-[9px] px-1 py-0.2 rounded font-mono uppercase bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 shrink-0">
                      {errors[0]?.elementType?.replace('bpmn:', '') || 'Element'}
                    </span>
                  </div>

                  <div className="space-y-1 pl-5">
                    {errors.map((err, errIdx) => (
                      <p key={errIdx} className="text-[10px] text-gray-600 dark:text-gray-400 leading-tight">
                        • {err.message}
                      </p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Linter disabled banner if user turned it off */}
        {isLintingEnabled === false && (
          <div className="p-2 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-900 flex items-center justify-between text-[11px] text-amber-800 dark:text-amber-200">
            <span>Validation engine paused</span>
            {onEnableLinting && (
              <button
                type="button"
                onClick={onEnableLinting}
                className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-semibold transition-colors"
              >
                Enable
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
