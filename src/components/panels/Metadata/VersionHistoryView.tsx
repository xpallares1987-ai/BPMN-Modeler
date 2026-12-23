/**
 * @fileoverview Version History Panel Tab - Atlas-Logistics Platform
 * 
 * Provides an embedded, searchable ledger of previous diagram versions and saves
 * persisted in local storage (IndexedDB), enabling operators to inspect audit trails
 * and restore past BPMN, DMN, and Form states with a single click.
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useCallback, useState, useMemo, useEffect } from 'react';
import { VersionSnapshot, ModelType, SemanticTag } from '../../../lib/storage';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';
import { resolveVersionPayload, exportModelToFile } from '../../../config/modelerUtils';
import { getNextVersionIdentifier } from '../../../lib/versionUtils';
import { 
  RotateCcw, 
  Download, 
  Search, 
  X, 
  Check, 
  Clock, 
  User, 
  Bookmark, 
  GitCompare, 
  Plus, 
  CheckCircle2, 
  Loader2, 
  Tag, 
  ShieldCheck,
  AlertCircle
} from 'lucide-react';

interface VersionHistoryViewProps {
  activeTab: string;
  versions: VersionSnapshot[];
  onClose?: () => void;
  onSwitchToComparison?: () => void;
}

const SEMANTIC_TAG_STYLES: Record<string, { label: string; badge: string }> = {
  'Draft': { 
    label: 'Draft', 
    badge: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700' 
  },
  'Release Candidate': { 
    label: 'RC', 
    badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800' 
  },
  'Audit Approval': { 
    label: 'Approved', 
    badge: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800' 
  },
  'Production': { 
    label: 'Prod', 
    badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800' 
  }
};

export default function VersionHistoryView({
  activeTab,
  versions,
  onClose,
  onSwitchToComparison
}: VersionHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoredId, setRestoredId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [newSnapshotDesc, setNewSnapshotDesc] = useState('');
  const [newSnapshotVersion, setNewSnapshotVersion] = useState('');
  const [newSnapshotTag, setNewSnapshotTag] = useState<SemanticTag>('Draft');
  const [isTakingSnapshot, setIsTakingSnapshot] = useState(false);
  const [snapshotToast, setSnapshotToast] = useState<string | null>(null);

  const suggestedVersion = useMemo(() => getNextVersionIdentifier(versions, 'patch'), [versions]);

  useEffect(() => {
    if (!newSnapshotVersion) {
      setNewSnapshotVersion(suggestedVersion);
    }
  }, [suggestedVersion, newSnapshotVersion]);

  const togglePinSnapshot = useWorkspaceStore(state => state.togglePinSnapshot);
  const selectModelMetadata = useCallback(
    (state: WorkspaceState) => state.modelMetadata?.[activeTab],
    [activeTab]
  );
  const modelMetadata = useWorkspaceStore(selectModelMetadata);
  const authorName = modelMetadata?.author || 'Admin';

  const formatTimeAgo = (timestamp: number) => {
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 15) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const filteredVersions = useMemo(() => {
    return versions.filter(v => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || 
        (v.version && v.version.toLowerCase().includes(q)) ||
        (v.description && v.description.toLowerCase().includes(q)) ||
        (v.author && v.author.toLowerCase().includes(q)) ||
        (v.tag && v.tag.toLowerCase().includes(q)) ||
        v.id.toLowerCase().includes(q);

      const matchesTag = tagFilter === 'all' || v.tag === tagFilter;
      return matchesSearch && matchesTag;
    });
  }, [versions, searchQuery, tagFilter]);

  const handleRestoreVersion = async (version: VersionSnapshot) => {
    setRestoringId(version.id);
    try {
      window.dispatchEvent(new CustomEvent('restore-version', {
        detail: { tab: activeTab, version }
      }));
      setRestoredId(version.id);
      setTimeout(() => setRestoredId(null), 3000);
    } catch (err) {
      console.error('Failed to trigger version restoration:', err);
    } finally {
      setRestoringId(null);
    }
  };

  const handleDownloadVersion = async (version: VersionSnapshot) => {
    setDownloadingId(version.id);
    try {
      const payload = await resolveVersionPayload(version);
      if (payload) {
        exportModelToFile(activeTab as ModelType, payload, `${activeTab}-${version.version || ('v' + version.id.slice(0, 6))}`);
      }
    } catch (err) {
      console.error('Failed to export version payload:', err);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCreateSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const finalVersion = newSnapshotVersion.trim() || suggestedVersion;
    const formattedVersion = finalVersion.startsWith('v') ? finalVersion : `v${finalVersion}`;
    const desc = newSnapshotDesc.trim() || `Model version ${formattedVersion} checkpoint`;
    setIsTakingSnapshot(true);
    
    // Dispatch snapshot save event listened to by BPMN, DMN, and Form modelers
    window.dispatchEvent(new CustomEvent('save-snapshot-request', {
      detail: { tab: activeTab, description: desc, tag: newSnapshotTag, version: formattedVersion }
    }));

    setTimeout(() => {
      setIsTakingSnapshot(false);
      setNewSnapshotDesc('');
      setNewSnapshotVersion('');
      setSnapshotToast(`Version ${formattedVersion} saved!`);
      setTimeout(() => setSnapshotToast(null), 2500);
    }, 500);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-gray-900 overflow-hidden">
      {/* Search & Filter Header */}
      <div className="p-3 border-b border-gray-100 dark:border-gray-800 space-y-2 bg-gray-50/70 dark:bg-gray-800/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 dark:text-gray-200">
            <Clock className="w-3.5 h-3.5 text-blue-500" />
            <span>Local Saves ({versions.length})</span>
          </div>

          {onSwitchToComparison && versions.length > 1 && (
            <button
              onClick={onSwitchToComparison}
              className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 flex items-center gap-1 font-semibold"
            >
              <GitCompare className="w-3 h-3" />
              <span>Compare</span>
            </button>
          )}
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search versions by author, note, or ID..."
            className="w-full pl-8 pr-7 py-1 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 text-gray-700 dark:text-gray-200"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Tag filter pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px]">
          <button
            onClick={() => setTagFilter('all')}
            className={`px-2 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap ${
              tagFilter === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-300'
            }`}
          >
            All ({versions.length})
          </button>
          {Object.entries(SEMANTIC_TAG_STYLES).map(([key, style]) => {
            const count = versions.filter(v => v.tag === key).length;
            if (count === 0 && tagFilter !== key) return null;
            return (
              <button
                key={key}
                onClick={() => setTagFilter(tagFilter === key ? 'all' : key)}
                className={`px-2 py-0.5 rounded-full font-medium border transition-colors whitespace-nowrap ${
                  tagFilter === key
                    ? 'bg-blue-600 text-white border-blue-600'
                    : style.badge
                }`}
              >
                {style.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual Snapshot Quick-Capture Form */}
      <form onSubmit={handleCreateSnapshot} className="p-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900/60">
        <div className="flex gap-1.5 items-center">
          <input
            type="text"
            value={newSnapshotVersion}
            onChange={(e) => setNewSnapshotVersion(e.target.value)}
            placeholder="v1.0.0"
            className="w-20 px-2 py-1 text-xs font-mono font-bold border border-indigo-200 dark:border-indigo-800 rounded bg-indigo-50/50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            title="Version Identifier (e.g. v1.0.1)"
          />
          <input
            type="text"
            value={newSnapshotDesc}
            onChange={(e) => setNewSnapshotDesc(e.target.value)}
            placeholder="Changelog note..."
            className="flex-1 px-2.5 py-1 text-xs border border-gray-200 dark:border-gray-700 rounded bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={isTakingSnapshot}
            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold flex items-center gap-1 shadow-2xs transition-colors disabled:opacity-50 shrink-0"
            title="Create a new manual version snapshot"
          >
            {isTakingSnapshot ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>Save</span>
          </button>
        </div>

        {snapshotToast && (
          <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1.5 animate-in fade-in">
            <CheckCircle2 className="w-3 h-3" />
            <span>{snapshotToast}</span>
          </div>
        )}
      </form>

      {/* Versions Scrollable List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {filteredVersions.length === 0 ? (
          <div className="py-8 text-center px-4">
            <Clock className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2 opacity-80" />
            <p className="text-xs font-semibold text-gray-600 dark:text-gray-400">
              {searchQuery || tagFilter !== 'all' ? 'No matching version saves found' : 'No previous saves recorded yet'}
            </p>
            <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1 max-w-[200px] mx-auto leading-relaxed">
              Edits and checkpoints are automatically saved to local storage as you model.
            </p>
          </div>
        ) : (
          filteredVersions.map((version, idx) => {
            const isLatest = idx === 0 && !searchQuery && tagFilter === 'all';
            const isRestoring = restoringId === version.id;
            const isRestored = restoredId === version.id;
            const isDownloading = downloadingId === version.id;
            const tagStyle = version.tag ? SEMANTIC_TAG_STYLES[version.tag] : null;

            return (
              <div
                key={version.id}
                className={`relative p-2.5 rounded-lg border transition-all ${
                  isLatest
                    ? 'border-blue-300 dark:border-blue-700/60 bg-blue-50/30 dark:bg-blue-950/20 shadow-2xs'
                    : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800/60 hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                {/* Header row: Status badges and timestamp */}
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span 
                      className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1 shadow-2xs"
                      title={`Model Version Identifier: ${version.version || 'v1.0.0'}`}
                    >
                      <Tag className="w-2.5 h-2.5 text-indigo-500" />
                      <span>{version.version || 'v1.0.0'}</span>
                    </span>

                    {isLatest && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-600 text-white shadow-2xs">
                        Current
                      </span>
                    )}

                    {tagStyle ? (
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${tagStyle.badge}`}>
                        {tagStyle.label}
                      </span>
                    ) : null}

                    {version.isPinned && (
                      <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 flex items-center gap-0.5">
                        <Bookmark className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                        <span>Pinned</span>
                      </span>
                    )}
                  </div>

                  <span 
                    className="text-[10px] text-gray-500 dark:text-gray-400 font-mono" 
                    title={new Date(version.timestamp).toLocaleString()}
                  >
                    {formatTimeAgo(version.timestamp)}
                  </span>
                </div>

                {/* Description / Save Message */}
                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1 leading-snug line-clamp-2">
                  {version.description || 'Automatic checkpoint'}
                </p>

                {/* Metadata details row: Author & ID */}
                <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400 mb-2">
                  <span className="flex items-center gap-1 truncate max-w-[140px]" title={version.author}>
                    <User className="w-3 h-3 text-gray-400 flex-shrink-0" />
                    <span className="truncate">{version.author || 'Admin'}</span>
                  </span>
                  <span className="font-mono text-[9px] text-gray-400 dark:text-gray-500">
                    #{version.id.slice(0, 6)}
                  </span>
                </div>

                {/* Actions row: Restore, Download, Pin */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-700/60">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => togglePinSnapshot(activeTab as ModelType, version.id)}
                      className={`p-1 rounded text-xs transition-colors ${
                        version.isPinned
                          ? 'text-amber-600 hover:text-amber-700'
                          : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                      }`}
                      title={version.isPinned ? "Unpin snapshot" : "Pin snapshot (prevent automatic pruning)"}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${version.isPinned ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      onClick={() => handleDownloadVersion(version)}
                      disabled={isDownloading}
                      className="p-1 rounded text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                      title="Download this version payload"
                    >
                      {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {/* Restore Button */}
                  <button
                    onClick={() => handleRestoreVersion(version)}
                    disabled={isRestoring || isLatest}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-all shadow-2xs ${
                      isRestored
                        ? 'bg-emerald-600 text-white'
                        : isLatest
                        ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed border border-transparent'
                        : 'bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 active:scale-95'
                    }`}
                    title={isLatest ? "This is the active version" : "Restore diagram to this checkpoint"}
                  >
                    {isRestoring ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Restoring...</span>
                      </>
                    ) : isRestored ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Restored!</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="p-2.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 flex items-center justify-between text-[10px] text-gray-400">
        <span className="flex items-center gap-1">
          <ShieldCheck className="w-3 h-3 text-emerald-500" />
          <span>Local IndexedDB sync active</span>
        </span>
        <span>Max 50 checkpoints</span>
      </div>
    </div>
  );
}
