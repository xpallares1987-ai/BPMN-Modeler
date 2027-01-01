import React from 'react';
import { Box, FileSpreadsheet, 
  Download, 
  Upload, 
  Save, 
  History, 
  Info, 
  MessageSquare, 
  Keyboard, 
  FileText, 
  Play, 
  RefreshCw, 
  Wand2, 
  AlignVerticalDistributeCenter, 
  AlignHorizontalDistributeCenter,
  Undo2,
  Redo2,
  Library,
  Camera,
  CheckCircle,
  Puzzle,
  Compass,
  Sparkles,
  StickyNote,
  AlertCircle,
  Grid,
  FileImage,
  Image as ImageIcon,
  GitCompare,
  LocateFixed
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { UNBOUND_SHORTCUT } from '../../lib/shortcutConflictUtils';
import CameraBookmarksMenu from './CameraBookmarksMenu';

interface ModelerToolbarProps {
  type: 'bpmn' | 'dmn' | 'form';
  canEdit: boolean;
  onSave?: () => void;
  onDiffToggle?: () => void;
  onExportSVG?: () => void;
  onExportPNG?: () => void;
  onExportXML?: () => void;
  onExportJSON?: () => void;
  onExportPDF?: () => void;
  onExportMD?: () => void;
  onHistoryToggle: () => void;
  onInfoToggle?: () => void;
  onCommentsToggle?: () => void;
  onIncotermsToggle?: () => void;
  onShortcutsToggle?: () => void;
  onExtensionsToggle?: () => void;
  onRadialMenuToggle?: () => void;
  onSimulatorToggle?: () => void;
  onStepSimulationToggle?: () => void;
  isStepSimulationActive?: boolean;
  onInteractiveDmnToggle?: () => void;
  onSyncDmn?: () => void;
  onSyncBpmn?: () => void;
  onLayoutToggle?: () => void;
  isLayouting?: boolean;
  onAlignElements?: (type: 'center' | 'middle') => void;
  onToggleSnapGrid?: () => void;
  snapToGrid?: boolean;
  onSnapSelectedToGrid?: () => void;
  onLoadTemplate?: (data: string | any) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onTemplatesToggle?: () => void;
  onLayoutSnapshotsToggle?: () => void;
    onGenerateDocs?: () => void;
  onValidateRules?: () => void;
  ruleIssuesCount?: number;
  onToggleLinting?: () => void;
  isLintingEnabled?: boolean;
  onToggleAnnotations?: () => void;
  showAnnotations?: boolean;
  onImport?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  importAccept?: string;
  onResetViewport?: () => void;
}

export default function ModelerToolbar({
    onGenerateDocs,
  type,
  canEdit,
  onSave,
  onDiffToggle,
  onExportSVG,
  onExportPNG,
  onExportXML,
  onExportJSON,
  onExportPDF,
  onExportMD,
  onHistoryToggle,
  onInfoToggle,
  onCommentsToggle,
  onIncotermsToggle,
  onShortcutsToggle,
  onExtensionsToggle,
  onRadialMenuToggle,
  onSimulatorToggle,
  onStepSimulationToggle,
  isStepSimulationActive = false,
  onInteractiveDmnToggle,
  onSyncDmn,
  onSyncBpmn,
  onLayoutToggle,
  isLayouting = false,
  onAlignElements,
  onToggleSnapGrid,
  snapToGrid = true,
  onSnapSelectedToGrid,
  onLoadTemplate,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onTemplatesToggle,
  onLayoutSnapshotsToggle,
  onValidateRules,
  ruleIssuesCount = 0,
  onToggleLinting,
  isLintingEnabled = false,
  onToggleAnnotations,
  showAnnotations = true,
  onImport,
  importAccept,
  onResetViewport
}: ModelerToolbarProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const plugins = useWorkspaceStore(state => state.plugins);
  const customResetShortcut = useWorkspaceStore(state => state.customShortcuts?.['alt+shift+0']);
  const resetShortcutLabel =
    customResetShortcut === UNBOUND_SHORTCUT
      ? null
      : (customResetShortcut || 'alt+shift+0')
          .split('+')
          .map((k) => k.charAt(0).toUpperCase() + k.slice(1))
          .join('+');
  const activePluginsCount = plugins.filter(p => p.enabled).length;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (onImport) onImport(e);
  };

  const defaultAccept = type === 'form' 
    ? '.json,application/json' 
    : type === 'bpmn' 
      ? '.bpmn,.xml,application/xml,text/xml' 
      : '.dmn,.xml,application/xml,text/xml';

  const fileFormatLabel = type === 'form' ? '.json' : type === 'bpmn' ? '.bpmn' : '.dmn';
  const fileFormatDesc = type === 'form' ? 'Form JSON' : type === 'bpmn' ? 'BPMN 2.0 (.bpmn)' : 'DMN 1.3 (.dmn)';

  return (
    <div
      role="toolbar"
      aria-label={`${type.toUpperCase()} modeler toolbar`}
      className="absolute top-4 right-4 z-10 flex items-center space-x-1.5 bg-white/95 dark:bg-gray-900/95 backdrop-blur-xs p-1.5 rounded-lg shadow-md border border-gray-200 dark:border-gray-800 [&_button]:focus-visible:outline-none [&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-blue-500 [&_button]:focus-visible:ring-offset-1 dark:[&_button]:focus-visible:ring-offset-gray-900"
    >
      {onTemplatesToggle && (
        <button type="button" onClick={onTemplatesToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Templates Library" aria-label="Templates Library">
          <Library className="w-4 h-4" />
        </button>
      )}

      {onExtensionsToggle && (
        <button 
          onClick={onExtensionsToggle} 
          className="relative p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded transition-colors" 
          title={`Runtime Extensions & Plugins (${activePluginsCount} Active)`}
        >
          <Puzzle className="w-4 h-4" />
          {activePluginsCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-blue-600 text-white text-[9px] w-3.5 h-3.5 rounded-full font-bold flex items-center justify-center">
              {activePluginsCount}
            </span>
          )}
        </button>
      )}

      {onRadialMenuToggle && (
        <button 
          onClick={onRadialMenuToggle} 
          className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded transition-colors" 
          title="Touch Radial Quick Actions Menu"
        >
          <Compass className="w-4 h-4" />
        </button>
      )}

      {onIncotermsToggle && type === 'dmn' && (
        <button onClick={onIncotermsToggle} className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded text-indigo-600 dark:text-indigo-400 transition-colors" title="Incoterms Validator">
          <Box className="w-4 h-4" />
        </button>
      )}
      
      {onValidateRules && (
        <button 
          onClick={onValidateRules} 
          className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/40 text-amber-600 dark:text-amber-400 rounded transition-colors relative" 
          title={type === 'bpmn' ? 'Check Compliance Rules' : 'Check Decision Rules (Conflicts & Overlaps)'}
        >
          <CheckCircle className="w-4 h-4" />
          {ruleIssuesCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1 min-w-[14px] h-[14px] rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-gray-900 animate-pulse">
              {ruleIssuesCount > 9 ? '9+' : ruleIssuesCount}
            </span>
          )}
        </button>
      )}

      {onUndo && canEdit && (
        <button 
          onClick={onUndo} 
          disabled={canUndo === false}
          className={`p-1.5 rounded transition-colors ${
            canUndo === false 
              ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed opacity-50' 
              : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
          }`} 
          title={canUndo === false ? 'Nothing to undo (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
        >
          <Undo2 className="w-4 h-4" />
        </button>
      )}

      {onRedo && canEdit && (
        <button 
          onClick={onRedo} 
          disabled={canRedo === false}
          className={`p-1.5 rounded transition-colors ${
            canRedo === false 
              ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed opacity-50' 
              : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
          }`} 
          title={canRedo === false ? 'Nothing to redo (Ctrl+Y)' : 'Redo (Ctrl+Y or Ctrl+Shift+Z)'}
          aria-label="Redo"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      )}

      {/* Primary Upload / Load File Button */}
      {onImport && canEdit && (
        <>
          <input 
            id={`toolbar-${type}-upload-input`}
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            accept={importAccept || defaultAccept} 
            className="hidden" 
          />
          <button 
            id={`toolbar-${type}-upload-btn`}
            onClick={() => fileInputRef.current?.click()} 
            className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-md text-gray-700 dark:text-gray-200 hover:text-gray-900 dark:hover:text-white transition-colors text-xs font-semibold shadow-2xs" 
            title={`Upload an existing ${fileFormatDesc} file to resume modeling`}
            aria-label={`Upload ${fileFormatLabel} file`}
          >
            <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Upload {fileFormatLabel}</span>
          </button>
        </>
      )}

      {/* Primary Download / Export File Button */}
      {(onExportXML || onExportJSON || onSave) && (
        <button 
          id={`toolbar-${type}-download-btn`}
          onClick={type === 'form' ? (onExportJSON || onSave) : (onExportXML || onSave)} 
          className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-900/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-md text-blue-700 dark:text-blue-300 hover:text-blue-800 transition-colors text-xs font-semibold shadow-2xs" 
          title={`Download current model as a ${fileFormatDesc} file`}
          aria-label={`Download ${fileFormatLabel} file`}
        >
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Download {fileFormatLabel}</span>
        </button>
      )}

      {onExportMD && (
        <button 
          onClick={onExportMD} 
          className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-md text-gray-700 dark:text-gray-300 hover:text-gray-800 transition-colors text-xs font-semibold shadow-2xs"
          title="Export Markdown Docs"
        >
          <span className="font-bold">MD</span>
        </button>
      )}
      {onExportPDF && (
        <button 
          onClick={onExportPDF} 
          className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-purple-50 dark:bg-purple-900/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800 rounded-md text-purple-700 dark:text-purple-300 hover:text-purple-800 transition-colors text-xs font-semibold shadow-2xs" 
          title="Export Documentation Report to PDF"
        >
          <FileText className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          <span>Report (PDF)</span>
        </button>
      )}

      {/* Local snapshot save */}
      {canEdit && onSave && (onExportXML || onExportJSON) && (
        <button onClick={onSave} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors" title="Save In-Memory Snapshot">
          <Save className="w-3.5 h-3.5" />
        </button>
      )}

      {(onExportSVG || onExportPNG) && (
        <div className="flex items-center border border-gray-200 dark:border-gray-700/80 rounded-md overflow-hidden bg-gray-50 dark:bg-gray-800/80 shadow-2xs">
          {onExportSVG && (
            <button
              id={`toolbar-${type}-export-svg-btn`}
              onClick={onExportSVG}
              className="flex items-center space-x-1 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-xs font-semibold"
              title="Export as Vector Graphic (SVG) - Scalable for external documentation"
              aria-label="Export as SVG"
            >
              <FileImage className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>SVG</span>
            </button>
          )}
          {onExportSVG && onExportPNG && (
            <span className="w-px h-3.5 bg-gray-200 dark:bg-gray-700" />
          )}
          {onExportPNG && (
            <button
              id={`toolbar-${type}-export-png-btn`}
              onClick={onExportPNG}
              className="flex items-center space-x-1 px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors text-xs font-semibold"
              title="Export as High-Resolution PNG (2x Retina) - Ready for slides & documents"
              aria-label="Export as PNG"
            >
              <ImageIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>PNG</span>
            </button>
          )}
        </div>
      )}

      {onSyncDmn && canEdit && (
        <button onClick={onSyncDmn} className="flex items-center gap-1.5 px-2 py-1 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded transition-colors text-xs font-medium" title="Sync from DMN Variables">
          <RefreshCw className="w-3.5 h-3.5" /> DMN
        </button>
      )}

      {onInteractiveDmnToggle && type === 'bpmn' && (
        <button onClick={onInteractiveDmnToggle} className="flex items-center gap-1.5 px-2 py-1 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded transition-colors text-xs font-medium" title="Interactive DMN Engine">
          <Wand2 className="w-3.5 h-3.5" /> DMN Engine
        </button>
      )}
      {onSyncBpmn && canEdit && (
        <button onClick={onSyncBpmn} className="flex items-center gap-1.5 px-2 py-1 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded transition-colors text-xs font-medium" title="Auto-Generate from BPMN">
          <RefreshCw className="w-3.5 h-3.5" /> BPMN
        </button>
      )}

            {onGenerateDocs && (
        <button onClick={onGenerateDocs} className="flex items-center space-x-1.5 px-2 py-1 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 hover:from-emerald-500/20 hover:to-teal-500/20 border border-emerald-500/20 rounded text-emerald-700 dark:text-emerald-400 transition-colors text-xs font-medium mr-2" title="Generate Documentation (AI)">
          <FileText className="w-3.5 h-3.5" />
          <span>Generate Docs</span>
        </button>
      )}


      
      {onToggleLinting && (type === 'bpmn' || type === 'dmn') && (
        <button 
          onClick={onToggleLinting} 
          className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors text-xs font-medium ${
            isLintingEnabled 
              ? 'bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-700/60' 
              : 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 border border-transparent'
          }`} 
          title={isLintingEnabled ? "Disable Linter" : "Enable Linter"}
        >
          <AlertCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Lint</span>
        </button>
      )}

      {onToggleAnnotations && type === 'bpmn' && (
        <button 
          onClick={onToggleAnnotations} 
          className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors text-xs font-medium ${
            showAnnotations 
              ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-700/60' 
              : 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 border border-transparent'
          }`} 
          title={showAnnotations ? "Hide Descriptive Text Annotations (Shift+A)" : "Show Descriptive Text Annotations (Shift+A)"}
        >
          <StickyNote className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{showAnnotations ? 'Notes' : 'Notes (Off)'}</span>
        </button>
      )}

      {onLayoutToggle && canEdit && (
        <button 
          onClick={onLayoutToggle} 
          disabled={isLayouting}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded transition-colors text-xs font-semibold ${
            isLayouting 
              ? 'bg-purple-100 dark:bg-purple-900/60 text-purple-400 cursor-wait'
              : 'bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/70 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300'
          }`}
          title="Instant Auto-Layout (bpmn-js-auto-layout) - Single Click (Alt+L)"
          aria-label="Auto-Layout Process Diagram"
        >
          {isLayouting ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-purple-600 dark:text-purple-400" />
          ) : (
            <Wand2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          )}
          <span>{isLayouting ? 'Organizing...' : 'Auto-Layout'}</span>
        </button>
      )}

      {onAlignElements && canEdit && (
        <>
          <button onClick={() => onAlignElements("center")} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Align Vertical Center">
            <AlignVerticalDistributeCenter className="w-4 h-4" />
          </button>
          <button onClick={() => onAlignElements("middle")} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Align Horizontal Center">
            <AlignHorizontalDistributeCenter className="w-4 h-4" />
          </button>
        </>
      )}

      {onToggleSnapGrid && type === 'bpmn' && (
        <button 
          id="toolbar-snap-grid-button"
          onClick={onToggleSnapGrid} 
          className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors text-xs font-medium ${
            snapToGrid 
              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800 shadow-2xs' 
              : 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 border border-transparent'
          }`} 
          title={snapToGrid ? "Snap to Grid: Active (10px) (Alt+G)" : "Snap to Grid: Disabled (Alt+G)"}
          aria-pressed={snapToGrid}
          aria-label="Toggle Snap to Grid"
        >
          <Grid className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Grid {snapToGrid ? 'On' : 'Off'}</span>
        </button>
      )}

      {onSnapSelectedToGrid && canEdit && type === 'bpmn' && snapToGrid && (
        <button
          id="toolbar-snap-selected-button"
          onClick={onSnapSelectedToGrid}
          className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded transition-colors"
          title="Snap Selected Elements to 10px Grid"
          aria-label="Snap Selected Elements to Grid"
        >
          <Grid className="w-3.5 h-3.5 text-indigo-500" />
        </button>
      )}

      {onStepSimulationToggle && type === 'bpmn' && (
        <button
          id="toolbar-bpmn-step-sim-btn"
          type="button"
          onClick={onStepSimulationToggle}
          aria-pressed={isStepSimulationActive}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded transition-colors text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            isStepSimulationActive
              ? 'bg-sky-600 text-white hover:bg-sky-700 border border-sky-600 shadow-2xs'
              : 'bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-700/80 shadow-2xs'
          }`}
          title="Step-by-step BPMN Simulation Mode with GSID & DMN Carrier Selection (Alt+S)"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline">{isStepSimulationActive ? 'Simulating' : 'Simulate'}</span>
        </button>
      )}

      {onSimulatorToggle && (
        <button 
          id="toolbar-evaluator-btn"
          onClick={onSimulatorToggle} 
          className={`flex items-center space-x-1 px-2 py-1 rounded transition-colors text-xs font-semibold ${
            type === 'dmn'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80 shadow-2xs'
              : 'hover:bg-blue-50 dark:hover:bg-blue-900/40 text-blue-600 dark:text-blue-400'
          }`}
          title={type === 'dmn' ? "Open DMN Decision Evaluator & Test Bench (Alt+E)" : "Open FCL Monte Carlo Process Simulator"}
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline">{type === 'dmn' ? 'Evaluator' : 'Monte Carlo'}</span>
        </button>
      )}

      <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 self-center mx-0.5"></div>

      {onResetViewport && (
        <button
          id={`toolbar-${type}-reset-viewport-btn`}
          type="button"
          onClick={onResetViewport}
          className="flex items-center space-x-1 px-2 py-1 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-transparent hover:border-sky-200 dark:hover:border-sky-800 rounded transition-colors text-xs font-medium"
          title={
            resetShortcutLabel
              ? `Reset Viewport & Recenter Diagram (${resetShortcutLabel}) — clears saved session viewport`
              : 'Reset Viewport & Recenter Diagram — clears saved session viewport'
          }
          aria-label="Reset Viewport"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Reset View</span>
        </button>
      )}

      <CameraBookmarksMenu type={type} />

      {onLayoutSnapshotsToggle && (
        <button onClick={onLayoutSnapshotsToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Layout Snapshots">
          <Camera className="w-4 h-4" />
        </button>
      )}

      <button onClick={onHistoryToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Version History">
        <History className="w-4 h-4" />
      </button>

      {onDiffToggle && (
        <button
          onClick={onDiffToggle}
          className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded text-indigo-600 dark:text-indigo-400 transition-colors"
          title={type === 'dmn' ? "Decision Table Diff / Compare Versions (Alt+D)" : "Compare Versions"}
          aria-label="Table Diff"
        >
          <GitCompare className="w-4 h-4" />
        </button>
      )}

      {onCommentsToggle && (
        <button onClick={onCommentsToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Toggle Comments">
          <MessageSquare className="w-4 h-4" />
        </button>
      )}

      {onShortcutsToggle && (
        <button onClick={onShortcutsToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Keyboard Shortcuts">
          <Keyboard className="w-4 h-4" />
        </button>
      )}

      {onInfoToggle && (
        <button onClick={onInfoToggle} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-700 dark:text-gray-300 transition-colors" title="Element Properties">
          <Info className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
