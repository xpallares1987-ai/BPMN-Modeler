/**
 * @fileoverview Live Diagram Thumbnail & Image Quick Export - Atlas-Logistics Platform
 * 
 * Renders an active visual snapshot of the BPMN or DMN canvas and provides
 * rapid 1-click sharing actions (exporting as SVG, PNG, or copying image to clipboard).
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useState } from 'react';
import { Camera, FileCode, Image as ImageIcon, Copy, Check, Share2 } from 'lucide-react';
import { useWorkspaceStore } from '../../../store/workspaceStore';

interface Props {
  activeTab: string;
}

export const LivePreview: React.FC<Props> = ({ activeTab }) => {
  const thumbnailUrl = useWorkspaceStore(state => state.thumbnailUrl);
  const [copied, setCopied] = useState(false);

  if (activeTab !== 'bpmn' && activeTab !== 'dmn') return null;

  const triggerExport = (format: 'svg' | 'png') => {
    window.dispatchEvent(new CustomEvent('trigger-export-image', {
      detail: { tab: activeTab, format }
    }));
  };

  const copyToClipboard = async () => {
    if (!thumbnailUrl) return;
    try {
      const res = await fetch(thumbnailUrl);
      const blob = await res.blob();
      if (navigator.clipboard && (window as any).ClipboardItem) {
        await navigator.clipboard.write([
          new (window as any).ClipboardItem({ 'image/png': blob })
        ]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) {
      console.warn('Could not copy image to clipboard:', err);
    }
  };

  return (
    <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
          <Camera className="w-3.5 h-3.5 mr-1.5 text-teal-500" />
          Live Preview
        </h3>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/40">
          {activeTab.toUpperCase()}
        </span>
      </div>

      <div className="group relative border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 rounded flex items-center justify-center min-h-[120px] overflow-hidden p-2 transition-shadow hover:shadow-sm">
        {thumbnailUrl ? (
          <>
            <img 
              src={thumbnailUrl} 
              alt="Diagram Thumbnail" 
              className="max-w-full max-h-[160px] object-contain opacity-95 group-hover:opacity-100 transition-opacity drop-shadow-sm" 
            />
            {/* Hover overlay with quick export buttons */}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 backdrop-blur-[1px]">
              <button
                onClick={() => triggerExport('svg')}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-800 rounded text-[10px] font-bold shadow flex items-center gap-1 transition-transform active:scale-95"
                title="Download as vector SVG"
              >
                <FileCode className="w-3 h-3 text-blue-600" />
                SVG
              </button>
              <button
                onClick={() => triggerExport('png')}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-800 rounded text-[10px] font-bold shadow flex items-center gap-1 transition-transform active:scale-95"
                title="Download as 2x retina PNG"
              >
                <ImageIcon className="w-3 h-3 text-indigo-600" />
                PNG
              </button>
            </div>
          </>
        ) : (
          <span className="text-[10px] text-gray-400 italic">No preview available</span>
        )}
      </div>

      {/* Quick Action Bar under Thumbnail */}
      {thumbnailUrl && (
        <div className="mt-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              onClick={() => triggerExport('svg')}
              className="text-[10px] px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-300 font-medium flex items-center gap-1 transition-colors border border-transparent hover:border-blue-200 dark:hover:border-blue-800"
              title="Download vector SVG"
            >
              <FileCode className="w-3 h-3 text-blue-500" />
              SVG
            </button>
            <button
              onClick={() => triggerExport('png')}
              className="text-[10px] px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-300 font-medium flex items-center gap-1 transition-colors border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800"
              title="Download 2x retina PNG"
            >
              <ImageIcon className="w-3 h-3 text-indigo-500" />
              PNG
            </button>
          </div>

          <button
            onClick={copyToClipboard}
            className="text-[10px] px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 font-medium flex items-center gap-1 transition-colors"
            title="Copy PNG image to clipboard for instant pasting into Slack/Teams/Docs"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3 text-gray-500" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
