import React, { useEffect, useRef, useState, useCallback } from 'react';
import { MapPin, ChevronRight, ChevronLeft, Layers, ArrowUp, ArrowDown } from 'lucide-react';

interface FormMinimapProps {
  containerNode: HTMLDivElement | null;
  formZoom?: number;
  totalFieldsCount?: number;
}

interface FormFieldMarker {
  id: string;
  type: string;
  label: string;
  topPercent: number;
  heightPercent: number;
}

export default function FormMinimap({ containerNode, formZoom = 1, totalFieldsCount }: FormMinimapProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [scrollRatio, setScrollRatio] = useState({ top: 0, height: 1 });
  const [markers, setMarkers] = useState<FormFieldMarker[]>([]);
  const isDraggingRef = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);

  // Scan form DOM to extract relative positions of fields and sections
  const scanFormElements = useCallback(() => {
    if (!containerNode) return;
    const fjsContainer = containerNode.querySelector('.fjs-container');
    if (!fjsContainer) return;

    const totalHeight = containerNode.scrollHeight || 1;
    const fields = fjsContainer.querySelectorAll('.fjs-form-field, .fjs-layout-row, [data-id]');
    const newMarkers: FormFieldMarker[] = [];
    const seenIds = new Set<string>();

    fields.forEach((el, index) => {
      const htmlEl = el as HTMLElement;
      // Skip hidden, zero-height, or palette/properties panel elements
      if (
        htmlEl.offsetHeight === 0 ||
        htmlEl.closest('.fjs-properties-container, .fjs-palette-container')
      ) {
        return;
      }

      const rawId = htmlEl.getAttribute('data-id');
      if (rawId) {
        if (seenIds.has(rawId)) return;
        seenIds.add(rawId);
      }

      const rect = htmlEl.getBoundingClientRect();
      const containerRect = containerNode.getBoundingClientRect();
      const relativeTop = htmlEl.offsetTop || (rect.top - containerRect.top + containerNode.scrollTop);
      const topPercent = Math.max(0, Math.min(100, (relativeTop / totalHeight) * 100));
      const heightPercent = Math.max(1.5, Math.min(25, (htmlEl.offsetHeight / totalHeight) * 100));

      const type = htmlEl.getAttribute('data-field-type') || 
                   htmlEl.className.match(/fjs-form-field-(\w+)/)?.[1] || 
                   'field';
      const label = htmlEl.querySelector('.fjs-form-field-label')?.textContent?.trim() || 
                    rawId || 
                    `Field #${index + 1}`;

      newMarkers.push({
        id: rawId || `marker-${index}`,
        type,
        label,
        topPercent,
        heightPercent
      });
    });

    setMarkers(newMarkers.slice(0, 60)); // limit to 60 markers for clean rendering
  }, [containerNode]);

  // Sync scroll position
  const updateScrollState = useCallback(() => {
    if (!containerNode) return;
    const { scrollTop, scrollHeight, clientHeight } = containerNode;
    if (scrollHeight <= clientHeight) {
      setScrollRatio({ top: 0, height: 1 });
      return;
    }
    const top = scrollTop / scrollHeight;
    const height = Math.min(1, clientHeight / scrollHeight);
    setScrollRatio({ top, height });
  }, [containerNode]);

  // Listen to scroll, resize and DOM changes
  useEffect(() => {
    if (!containerNode) return;

    updateScrollState();
    scanFormElements();

    const handleScroll = () => {
      if (!isDraggingRef.current) {
        updateScrollState();
      }
    };

    containerNode.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', updateScrollState);

    const observer = new MutationObserver(() => {
      scanFormElements();
      updateScrollState();
    });

    observer.observe(containerNode, { childList: true, subtree: true, attributes: true });

    return () => {
      containerNode.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateScrollState);
      observer.disconnect();
    };
  }, [containerNode, scanFormElements, updateScrollState]);

  // Handle clicking or dragging on the minimap track
  const handleTrackInteraction = (clientY: number) => {
    if (!trackRef.current || !containerNode) return;
    const trackRect = trackRef.current.getBoundingClientRect();
    const relativeY = Math.max(0, Math.min(trackRect.height, clientY - trackRect.top));
    const targetRatio = relativeY / trackRect.height;

    const maxScroll = containerNode.scrollHeight - containerNode.clientHeight;
    containerNode.scrollTop = targetRatio * maxScroll;
    updateScrollState();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    handleTrackInteraction(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    handleTrackInteraction(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch (_) {}
  };

  // Scroll to top or bottom
  const scrollTo = (direction: 'top' | 'bottom') => {
    if (!containerNode) return;
    containerNode.scrollTo({
      top: direction === 'top' ? 0 : containerNode.scrollHeight,
      behavior: 'smooth'
    });
  };

  const getMarkerColor = (type: string) => {
    if (type.includes('select') || type.includes('radio') || type.includes('tag')) return 'bg-amber-400 dark:bg-amber-500';
    if (type.includes('group') || type.includes('panel') || type.includes('container')) return 'bg-purple-400 dark:bg-purple-500';
    if (type.includes('button') || type.includes('action')) return 'bg-emerald-400 dark:bg-emerald-500';
    if (type.includes('checkbox')) return 'bg-teal-400 dark:bg-teal-500';
    return 'bg-blue-400 dark:bg-blue-500';
  };

  const fieldCount = totalFieldsCount || markers.length;

  return (
    <div 
      className={`absolute top-4 right-4 z-30 transition-all duration-200 select-none ${
        isOpen ? 'w-44' : 'w-9'
      }`}
    >
      <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg overflow-hidden flex flex-col">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-gray-50/80 dark:bg-gray-900/80 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            {isOpen && (
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-[11px] font-bold text-gray-700 dark:text-gray-200">Minimap</span>
                <span className="text-[9px] px-1 py-0.2 bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-bold rounded-full border border-blue-200 dark:border-blue-800">
                  {fieldCount}
                </span>
              </div>
            )}
          </div>
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400 transition-colors"
            title={isOpen ? "Collapse Minimap" : "Expand Minimap"}
            aria-label={isOpen ? "Collapse Minimap" : "Expand Minimap"}
          >
            {isOpen ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Minimap Body */}
        {isOpen && (
          <div className="p-2 flex flex-col gap-2">
            {/* Quick Navigation Top/Bottom buttons */}
            <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400 px-0.5">
              <button
                onClick={() => scrollTo('top')}
                className="flex items-center gap-0.5 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
                title="Scroll to Top"
              >
                <ArrowUp className="w-3 h-3" />
                <span>Top</span>
              </button>
              <span className="font-mono text-[9px] opacity-75">
                {Math.round(scrollRatio.top * 100)}%
              </span>
              <button
                onClick={() => scrollTo('bottom')}
                className="flex items-center gap-0.5 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
                title="Scroll to Bottom"
              >
                <span>End</span>
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>

            {/* Vertical Canvas Track */}
            <div
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="relative w-full h-56 bg-gray-100 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-750 cursor-pointer overflow-hidden p-1 touch-none"
              title="Click or drag to pan form viewport"
            >
              {/* Field Markers */}
              {markers.map((m, idx) => (
                <div
                  key={`${m.id}-${idx}`}
                  className={`absolute left-1.5 right-1.5 rounded-xs transition-opacity opacity-75 hover:opacity-100 ${getMarkerColor(m.type)}`}
                  style={{
                    top: `${m.topPercent}%`,
                    height: `${Math.max(2, m.heightPercent)}%`
                  }}
                  title={`${m.label} (${m.type})`}
                />
              ))}

              {/* Dynamic Draggable Viewport Rect */}
              <div
                className="absolute left-0 right-0 border-2 border-blue-500 bg-blue-500/20 rounded shadow-xs pointer-events-none transition-[top,height] duration-75"
                style={{
                  top: `${Math.max(0, Math.min(100 - scrollRatio.height * 100, scrollRatio.top * 100))}%`,
                  height: `${Math.max(8, scrollRatio.height * 100)}%`
                }}
              >
                <div className="w-full h-full flex items-center justify-center">
                  <div className="w-4 h-0.5 bg-blue-500/60 rounded-full" />
                </div>
              </div>
            </div>

            {/* Legend Footer */}
            <div className="flex items-center justify-between text-[8px] text-gray-400 dark:text-gray-500 px-0.5 pt-0.5 border-t border-gray-100 dark:border-gray-800">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Input
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                Section
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                Select
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
