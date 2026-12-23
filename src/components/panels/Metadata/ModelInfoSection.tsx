import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Check, User, Edit3, Save, Lock, Unlock } from 'lucide-react';
import { VersionSnapshot } from '../../../lib/storage';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';

const DEFAULT_MODEL_META = {
  title: '',
  description: '',
  author: 'Admin',
};

interface ModelInfoSectionProps {
  activeTab: string;
  latest: VersionSnapshot | null;
  formattedSize: string;
  lastModifiedTime?: string;
  isLocked: boolean;
  onToggleLock: () => void;
}

function formatTimeAgo(isoString?: string): string {
  if (!isoString) return 'N/A';
  const date = new Date(isoString);
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (seconds < 30) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return date.toLocaleTimeString();
}

/**
 * Isolated relative timestamp component so aging labels refresh only themselves
 * without triggering re-renders of the entire MetadataPanel.
 */
const RelativeTimestamp = React.memo(function RelativeTimestamp({
  isoString,
}: {
  isoString?: string;
}) {
  const [, setMinuteTick] = useState(0);

  useEffect(() => {
    if (!isoString) return;
    const timer = setInterval(() => setMinuteTick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [isoString]);

  return <>{formatTimeAgo(isoString)}</>;
});

export default function ModelInfoSection({
  activeTab,
  latest,
  formattedSize,
  lastModifiedTime,
  isLocked,
  onToggleLock,
}: ModelInfoSectionProps) {
  const selectTabMetadata = useCallback(
    (state: WorkspaceState) => state.modelMetadata?.[activeTab],
    [activeTab]
  );
  const tabMeta = useWorkspaceStore(selectTabMetadata);
  const setModelMetadata = useWorkspaceStore((state) => state.setModelMetadata);

  const currentMeta = tabMeta ?? DEFAULT_MODEL_META;

  const [authorInput, setAuthorInput] = useState<string>(currentMeta.author || 'Admin');
  const [descriptionInput, setDescriptionInput] = useState<string>(currentMeta.description || '');
  const [metadataSavedToast, setMetadataSavedToast] = useState<boolean>(false);

  useEffect(() => {
    setAuthorInput(tabMeta?.author || 'Admin');
    setDescriptionInput(tabMeta?.description || '');
  }, [activeTab, tabMeta]);

  const handleSaveMetadata = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setModelMetadata(activeTab, {
      author: authorInput.trim() || 'Admin',
      description: descriptionInput.trim(),
    });
    setMetadataSavedToast(true);
    setTimeout(() => setMetadataSavedToast(false), 2500);
  };

  return (
    <>
      <div>
        <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1 tracking-wider">
          Active Module
        </label>
        <input
          type="text"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded text-sm bg-gray-50 dark:bg-gray-800 font-mono text-gray-600 dark:text-gray-300"
          readOnly
          value={activeTab.toUpperCase()}
        />
      </div>

      {/* Model Identification: Author & Diagram Description */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
            <FileText className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
            Model Information
          </h3>
          {metadataSavedToast && (
            <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 animate-in fade-in duration-150">
              <Check className="w-3 h-3" />
              Saved
            </span>
          )}
        </div>

        <form onSubmit={handleSaveMetadata} className="space-y-3">
          <div>
            <label
              htmlFor="model-author-input"
              className="flex items-center justify-between text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1 tracking-wider"
            >
              <span className="flex items-center gap-1">
                <User className="w-3 h-3 text-gray-400" />
                Author Name
              </span>
              <span className="font-normal text-gray-400 normal-case text-[9px]">Model owner</span>
            </label>
            <input
              id="model-author-input"
              type="text"
              value={authorInput}
              onChange={(e) => {
                setAuthorInput(e.target.value);
                setModelMetadata(activeTab, { author: e.target.value });
              }}
              onBlur={() => handleSaveMetadata()}
              placeholder="e.g. Lead Logistics Architect / John Doe"
              className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded text-xs bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors shadow-2xs"
            />
          </div>

          <div>
            <label
              htmlFor="model-description-input"
              className="flex items-center justify-between text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase mb-1 tracking-wider"
            >
              <span className="flex items-center gap-1">
                <Edit3 className="w-3 h-3 text-gray-400" />
                Diagram Description
              </span>
              <span className="font-normal text-gray-400 normal-case text-[9px]">
                {descriptionInput.length}/300
              </span>
            </label>
            <textarea
              id="model-description-input"
              rows={3}
              maxLength={300}
              value={descriptionInput}
              onChange={(e) => {
                setDescriptionInput(e.target.value);
                setModelMetadata(activeTab, { description: e.target.value });
              }}
              onBlur={() => handleSaveMetadata()}
              placeholder="Enter a description of this model's operational scope, handovers, compliance rules, or routing criteria..."
              className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-700 rounded text-xs bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors shadow-2xs resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full py-1.5 px-3 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-gray-200 dark:border-gray-700"
          >
            <Save className="w-3.5 h-3.5 text-blue-500" />
            <span>Save Model Information</span>
          </button>
        </form>
      </div>

      {/* File Metadata */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-3">File Metadata</h3>
        <div className="space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-gray-600 dark:text-gray-400">Author:</span>
            <span className="font-bold text-gray-800 dark:text-gray-200 truncate max-w-[130px]" title={authorInput}>
              {authorInput || (latest ? latest.author : 'Admin')}
            </span>
          </div>
          {descriptionInput && (
            <div className="flex flex-col pt-1 border-t border-gray-100/80 dark:border-gray-800/80">
              <span className="text-gray-500 dark:text-gray-400 text-[10px] font-medium">
                Diagram Description:
              </span>
              <p className="text-[11px] text-gray-700 dark:text-gray-300 italic line-clamp-2 mt-0.5" title={descriptionInput}>
                "{descriptionInput}"
              </p>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-gray-600 dark:text-gray-400">Version ID:</span>
            <span className="font-mono text-gray-800 dark:text-gray-200 text-[10px]">
              {latest ? (latest.version || latest.id.slice(0, 8)) : 'INIT'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600 dark:text-gray-400">Version Saved:</span>
            <span className="text-gray-800 dark:text-gray-200">
              {latest ? new Date(latest.timestamp).toLocaleTimeString() : 'N/A'}
            </span>
          </div>
          <div className="flex justify-between items-center bg-blue-50/50 dark:bg-blue-900/20 px-2 py-1 rounded -mx-2">
            <span className="text-blue-600 dark:text-blue-400 font-medium">Last Modified:</span>
            <span className="text-blue-800 dark:text-blue-300 font-bold">
              <RelativeTimestamp isoString={lastModifiedTime} />
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600 dark:text-gray-400">File Size:</span>
            <span className="font-medium text-gray-800 dark:text-gray-200">
              {formattedSize}
            </span>
          </div>

          <div className="flex justify-between items-center pt-2 mt-2 border-t border-gray-100 dark:border-gray-800">
            <span className="text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
              {isLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-gray-400" />
              )}
              Diagram Lock:
            </span>
            <button
              onClick={onToggleLock}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                isLocked
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                  : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {isLocked ? 'LOCKED' : 'UNLOCKED'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
