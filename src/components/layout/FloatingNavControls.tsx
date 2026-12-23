import React from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Maximize, ZoomIn, ZoomOut } from 'lucide-react';

interface FloatingNavControlsProps {
  onPan: (direction: 'up' | 'down' | 'left' | 'right') => void;
  onResetZoom: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  currentZoom?: number;
}

const NAV_BTN_FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900';

export default function FloatingNavControls({ onPan, onResetZoom, onZoomIn, onZoomOut, currentZoom }: FloatingNavControlsProps) {
  return (
    <div
      role="region"
      aria-label="Canvas navigation and zoom controls"
      className="absolute bottom-6 left-6 z-40 flex flex-col items-center gap-2 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border border-gray-200 dark:border-gray-700 p-2 rounded-xl shadow-xl animate-fade-in pointer-events-auto"
    >
      <div className="grid grid-cols-3 gap-1">
        <div />
        <button
          type="button"
          onClick={() => onPan('up')}
          className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
          title="Pan Up (Alt+↑ or ↑)"
          aria-label="Pan Canvas Up"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <div />
        
        <button
          type="button"
          onClick={() => onPan('left')}
          className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
          title="Pan Left (Alt+← or ←)"
          aria-label="Pan Canvas Left"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onResetZoom}
          className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-600 ${NAV_BTN_FOCUS}`}
          title="Reset Zoom / Fit to Screen (Ctrl+0)"
          aria-label="Reset Zoom and Fit to Screen"
        >
          <Maximize className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onPan('right')}
          className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
          title="Pan Right (Alt+→ or →)"
          aria-label="Pan Canvas Right"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        
        <div />
        <button
          type="button"
          onClick={() => onPan('down')}
          className={`p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
          title="Pan Down (Alt+↓ or ↓)"
          aria-label="Pan Canvas Down"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <div />
      </div>

      {(onZoomIn || onZoomOut || typeof currentZoom === 'number') && (
        <div className="flex items-center gap-1 pt-1.5 border-t border-gray-200 dark:border-gray-700 w-full justify-between px-0.5">
          {onZoomOut && (
            <button
              type="button"
              onClick={onZoomOut}
              className={`p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
              title="Zoom Out (Ctrl+-)"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          )}
          {typeof currentZoom === 'number' && (
            <span className="text-[10px] font-mono font-medium text-gray-500 dark:text-gray-400 px-1 select-none" aria-live="polite">
              {Math.round(currentZoom * 100)}%
            </span>
          )}
          {onZoomIn && (
            <button
              type="button"
              onClick={onZoomIn}
              className={`p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors ${NAV_BTN_FOCUS}`}
              title="Zoom In (Ctrl++)"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
