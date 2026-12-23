import React, { useState, useMemo, useEffect } from 'react';
import { VersionSnapshot, downloadFile, SemanticTag } from '../../lib/storage';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { getNextVersionIdentifier } from '../../lib/versionUtils';
import PayloadDiffViewer from './PayloadDiffViewer';
import VectorClockGraph from './VectorClockGraph';
import { 
  History, 
  RotateCcw, 
  Download, 
  Trash2, 
  GitCompare, 
  Plus, 
  Search, 
  X, 
  Check, 
  Clock, 
  User, 
  FileCode,
  SlidersHorizontal,
  CheckCircle2,
  Bookmark,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Shield,
  Tag,
  Sparkles,
  AlertTriangle,
  Activity,
  Zap,
  Settings
} from 'lucide-react';

interface HistoryPanelProps {
  versions: VersionSnapshot[];
  onClose: () => void;
  onRevert: (version: VersionSnapshot) => void;
  onSaveSnapshot?: (desc: string, tag?: string, isPinned?: boolean, version?: string) => void;
  canEdit: boolean;
  type: 'bpmn' | 'dmn' | 'form';
  compareMode?: boolean;
  onCompareToggle?: (enabled: boolean) => void;
  selectedForCompare?: VersionSnapshot[];
  onCompareSelect?: (v: VersionSnapshot) => void;
  onCompareToCurrent?: (v: VersionSnapshot) => void;
  userName?: string;
  getCurrentPayload?: () => Promise<string | undefined>;
}

const SEMANTIC_TAGS: { name: SemanticTag; label: string; badgeClass: string; activeClass: string }[] = [
  { 
    name: 'Draft', 
    label: 'Draft', 
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    activeClass: 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white border-slate-400'
  },
  { 
    name: 'Release Candidate', 
    label: 'Release Candidate', 
    badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800',
    activeClass: 'bg-amber-100 dark:bg-amber-900 text-amber-900 dark:text-amber-200 border-amber-500'
  },
  { 
    name: 'Audit Approval', 
    label: 'Audit Approval', 
    badgeClass: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800',
    activeClass: 'bg-purple-100 dark:bg-purple-900 text-purple-900 dark:text-purple-200 border-purple-500'
  },
  { 
    name: 'Production', 
    label: 'Production', 
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
    activeClass: 'bg-emerald-100 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 border-emerald-500'
  }
];

export default function HistoryPanel({
  versions,
  onClose,
  onRevert,
  onSaveSnapshot,
  canEdit,
  type,
  compareMode = false,
  onCompareToggle,
  selectedForCompare = [],
  onCompareSelect,
  onCompareToCurrent,
  userName = 'Admin',
  getCurrentPayload,
}: HistoryPanelProps) {
  const [desc, setDesc] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('Draft');
  const [pinOnSave, setPinOnSave] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [confirmRevertId, setConfirmRevertId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [pruneStatusMsg, setPruneStatusMsg] = useState<string | null>(null);
  const [tagDropdownId, setTagDropdownId] = useState<string | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(versions.length > 50 ? 25 : 50);
  const [viewMode, setViewMode] = useState<'list' | 'graph'>('list');

  const deleteSnapshot = useWorkspaceStore(state => state.deleteSnapshot);
  const updateSnapshotTag = useWorkspaceStore(state => state.updateSnapshotTag);
  const togglePinSnapshot = useWorkspaceStore(state => state.togglePinSnapshot);
  const historyPruneLimit = useWorkspaceStore(state => state.historyPruneLimit);
  const setHistoryPruneLimit = useWorkspaceStore(state => state.setHistoryPruneLimit);
  const pruneProtectedTags = useWorkspaceStore(state => state.pruneProtectedTags);
  const setPruneProtectedTags = useWorkspaceStore(state => state.setPruneProtectedTags);
  const pruneSnapshots = useWorkspaceStore(state => state.pruneSnapshots);
  const autoSaveEnabled = useWorkspaceStore(state => state.autoSaveEnabled);
  const setAutoSaveEnabled = useWorkspaceStore(state => state.setAutoSaveEnabled);
  const autoSaveMode = useWorkspaceStore(state => state.autoSaveMode);
  const setAutoSaveMode = useWorkspaceStore(state => state.setAutoSaveMode);
  const autoSaveInterval = useWorkspaceStore(state => state.autoSaveInterval);
  const setAutoSaveInterval = useWorkspaceStore(state => state.setAutoSaveInterval);
  const setIsSettingsOpen = useWorkspaceStore(state => state.setIsSettingsOpen);

  const isForm = type === 'form';
  const fileExtension = isForm ? 'json' : type === 'bpmn' ? 'bpmn' : 'dmn';
  const mimeType = isForm ? 'application/json' : 'application/xml';

  const versionIdsStr = versions.map(v => v.id).join(',');
  const payloads = useLiveQuery(
    () => {
      if (!versionIdsStr) return [];
      const ids = versionIdsStr.split(',');
      return db.payloads.where('id').anyOf(ids).toArray();
    },
    [versionIdsStr]
  ) || [];

  const totalPayloadsCount = useLiveQuery(() => db.payloads.count(), []) ?? 0;

  const payloadMap = useMemo(() => new Map(payloads.map(p => [p.id, p])), [payloads]);
  
  const richVersions = useMemo(() => {
    return versions.map(v => {
      const payload = payloadMap.get(v.id);
      return { ...v, data: v.data || payload?.data };
    });
  }, [versions, payloadMap]);

  const [versionInput, setVersionInput] = useState('');
  const [bumpType, setBumpType] = useState<'patch' | 'minor' | 'major'>('patch');

  // Filtered versions based on search and tag
  const filteredVersions = useMemo(() => {
    let result = richVersions;

    if (tagFilter !== 'all') {
      if (tagFilter === 'pinned') {
        result = result.filter(v => v.isPinned);
      } else {
        result = result.filter(v => v.tag === tagFilter);
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(v => 
        (v.version && v.version.toLowerCase().includes(q)) ||
        (v.description && v.description.toLowerCase().includes(q)) ||
        (v.author && v.author.toLowerCase().includes(q)) ||
        (v.tag && v.tag.toLowerCase().includes(q)) ||
        new Date(v.timestamp).toLocaleDateString().includes(q)
      );
    }

    return result;
  }, [richVersions, searchQuery, tagFilter]);

  // Reset current page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, tagFilter, pageSize]);

  // Suggested next version
  const suggestedNextVersion = useMemo(() => {
    return getNextVersionIdentifier(richVersions, bumpType);
  }, [richVersions, bumpType]);

  const patchNextVersion = useMemo(() => getNextVersionIdentifier(richVersions, 'patch'), [richVersions]);
  const minorNextVersion = useMemo(() => getNextVersionIdentifier(richVersions, 'minor'), [richVersions]);
  const majorNextVersion = useMemo(() => getNextVersionIdentifier(richVersions, 'major'), [richVersions]);

  // Auto-fill versionInput when suggested next changes and user hasn't typed custom
  useEffect(() => {
    if (!versionInput) {
      setVersionInput(suggestedNextVersion);
    }
  }, [suggestedNextVersion]);

  // Pagination calculation
  const totalItems = filteredVersions.length;
  const effectivePageSize = pageSize === 0 ? totalItems || 1 : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * effectivePageSize;
  const paginatedVersions = filteredVersions.slice(startIndex, startIndex + effectivePageSize);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSnapshot) return;
    const finalVersion = (versionInput.trim() || suggestedNextVersion);
    const formattedVersion = finalVersion.startsWith('v') ? finalVersion : `v${finalVersion}`;
    const note = desc.trim() || `Model version ${formattedVersion} checkpoint`;
    onSaveSnapshot(note, selectedTag, pinOnSave, formattedVersion);
    setDesc('');
    setVersionInput('');
    setPinOnSave(false);
  };

  const executeRevert = async (v: VersionSnapshot) => {
    let resolvedData = v.data;
    if (!resolvedData) {
      try {
        const p = await db.payloads.get(v.id);
        resolvedData = p?.data;
      } catch (err) {
        console.error('Failed to resolve payload for revert:', err);
      }
    }
    onRevert({ ...v, data: resolvedData });
    setConfirmRevertId(null);
  };

  const executeDelete = (id: string) => {
    deleteSnapshot(type, id);
    setConfirmDeleteId(null);
  };

  const handleManualPrune = async () => {
    try {
      const pruned = await pruneSnapshots(type);
      setPruneStatusMsg(pruned > 0 ? `Pruned ${pruned} older untagged snapshots.` : 'No snapshots exceeded the prune threshold.');
      setTimeout(() => setPruneStatusMsg(null), 3500);
    } catch (e) {
      console.error(e);
      setPruneStatusMsg('Failed to prune snapshots.');
      setTimeout(() => setPruneStatusMsg(null), 3500);
    }
  };

  const formatRelativeTime = (timestamp: number) => {
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 10) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const getTagBadgeClass = (tagName?: string) => {
    const match = SEMANTIC_TAGS.find(t => t.name === tagName);
    return match ? match.badgeClass : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700';
  };

  return (
    <aside 
      id="version-history-sidebar"
      aria-label="Version History"
      className="absolute top-0 right-0 w-96 sm:w-104 h-full bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col z-40 transition-all duration-200 ease-in-out"
    >
      {/* Header */}
      <div className="p-3.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/70 dark:bg-gray-850/50 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <span>Version History</span>
              <span className="text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-mono px-1.5 py-0.2 rounded border border-gray-200 dark:border-gray-700">
                {type.toUpperCase()}
              </span>
            </h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {richVersions.length} {richVersions.length === 1 ? 'saved iteration' : 'saved iterations'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            id="toggle-prune-settings-button"
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            className={`p-1.5 rounded text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors ${
              showSettings ? 'bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
            title="Auto-prune & storage retention settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button 
            id="close-history-sidebar-button"
            onClick={() => { 
              onClose(); 
              if (onCompareToggle) onCompareToggle(false); 
            }}
            className="p-1.5 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title="Close Sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Auto-prune & Storage Policy Dropdown/Drawer */}
      {showSettings && (
        <div className="p-3.5 bg-indigo-50/50 dark:bg-gray-850 border-b border-indigo-100 dark:border-gray-800 text-xs flex-shrink-0 space-y-3">
          {/* Auto-Save Configuration Section */}
          <div className="space-y-2 pb-2.5 border-b border-indigo-100 dark:border-gray-800">
            <div className="flex items-center justify-between">
              <span className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Auto-Save Behavior</span>
              </span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  id="panel-autosave-toggle"
                  type="checkbox" 
                  checked={autoSaveEnabled} 
                  onChange={e => setAutoSaveEnabled(e.target.checked)}
                  className="sr-only peer" 
                />
                <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all dark:border-gray-600 peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            {autoSaveEnabled && (
              <div className="space-y-2 pt-0.5">
                {/* Mode segmented toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-0.5 bg-gray-200/60 dark:bg-gray-800 rounded-lg">
                  <button
                    id="panel-autosave-realtime-btn"
                    type="button"
                    onClick={() => setAutoSaveMode('realtime')}
                    className={`py-1 px-2 rounded-md text-[11px] font-medium transition-all flex items-center justify-center gap-1 ${
                      autoSaveMode === 'realtime'
                        ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300 shadow-2xs font-semibold'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Real-Time</span>
                  </button>
                  <button
                    id="panel-autosave-periodic-btn"
                    type="button"
                    onClick={() => setAutoSaveMode('periodic')}
                    className={`py-1 px-2 rounded-md text-[11px] font-medium transition-all flex items-center justify-center gap-1 ${
                      autoSaveMode === 'periodic'
                        ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300 shadow-2xs font-semibold'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>Periodic</span>
                  </button>
                </div>

                {/* Periodic interval options */}
                {autoSaveMode === 'periodic' && (
                  <div className="flex items-center justify-between pt-0.5">
                    <label htmlFor="panel-periodic-interval-select" className="text-gray-600 dark:text-gray-300 text-[11px]">
                      Interval cadence:
                    </label>
                    <select
                      id="panel-periodic-interval-select"
                      value={autoSaveInterval}
                      onChange={e => setAutoSaveInterval(Number(e.target.value))}
                      className="text-xs py-0.5 px-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-200 focus:outline-none"
                    >
                      <option value={15}>Every 15 sec (Active)</option>
                      <option value={30}>Every 30 sec (Standard)</option>
                      <option value={60}>Every 1 min</option>
                      <option value={120}>Every 2 min</option>
                      <option value={300}>Every 5 min</option>
                    </select>
                  </div>
                )}

                {autoSaveMode === 'realtime' && (
                  <p className="text-[10px] text-gray-500 dark:text-gray-400">
                    Snapshots persist immediately after every diagram modification with debounced sync.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Storage & Auto-Pruning Policy Header */}
          <div className="flex items-center justify-between">
            <span className="font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Storage & Auto-Pruning Policy</span>
            </span>
            <span className="text-[10px] font-mono text-gray-500">
              {totalPayloadsCount} payload items in IndexedDB
            </span>
          </div>

          <div className="space-y-2 pt-0.5">
            <div className="flex items-center justify-between">
              <label htmlFor="prune-limit-select" className="text-gray-600 dark:text-gray-300 text-[11px]">
                Retain latest snapshots:
              </label>
              <select
                id="prune-limit-select"
                value={historyPruneLimit}
                onChange={e => setHistoryPruneLimit(Number(e.target.value))}
                className="text-xs py-0.5 px-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-200 focus:outline-none"
              >
                <option value={15}>15 iterations</option>
                <option value={25}>25 iterations</option>
                <option value={50}>50 iterations (Standard)</option>
                <option value={100}>100 iterations</option>
                <option value={0}>Disabled (Keep All)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-gray-700 dark:text-gray-300 text-[11px]">
              <input
                id="protect-tags-checkbox"
                type="checkbox"
                checked={pruneProtectedTags}
                onChange={e => setPruneProtectedTags(e.target.checked)}
                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Never prune tagged or pinned iterations</span>
            </label>

            <div className="pt-1.5 flex items-center justify-between border-t border-indigo-100/60 dark:border-gray-800">
              <button
                id="manual-prune-btn"
                type="button"
                onClick={handleManualPrune}
                className="px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors"
              >
                Prune Older Untagged Now
              </button>

              <button
                id="open-full-settings-from-panel-btn"
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
              >
                <Settings className="w-3 h-3" />
                <span>All Settings</span>
              </button>
            </div>
            {pruneStatusMsg && (
              <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                {pruneStatusMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Save Snapshot Box */}
      {canEdit && onSaveSnapshot && (
        <div className="p-3.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex-shrink-0">
          <form onSubmit={handleSave} className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="snapshot-desc-input" className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                <span>Save New Model Version</span>
              </label>
              <button
                type="button"
                onClick={() => setPinOnSave(!pinOnSave)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                  pinOnSave 
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700' 
                    : 'text-gray-400 border-transparent hover:text-gray-600 dark:hover:text-gray-300'
                }`}
                title="Pin this version to protect from auto-pruning"
              >
                <Bookmark className={`w-3 h-3 ${pinOnSave ? 'fill-amber-500 text-amber-500' : ''}`} />
                <span>{pinOnSave ? 'Pinned' : 'Pin'}</span>
              </button>
            </div>

            {/* Version Identifier Input & Quick Bump Buttons */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-gray-500 dark:text-gray-400 font-medium flex items-center gap-1">
                  <Tag className="w-3 h-3 text-indigo-500" />
                  <span>Version ID:</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setBumpType('patch'); setVersionInput(patchNextVersion); }}
                    className={`px-1.5 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                      bumpType === 'patch'
                        ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200 border-indigo-400 font-bold'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-100'
                    }`}
                    title={`Bump Patch: ${patchNextVersion}`}
                  >
                    Patch ({patchNextVersion})
                  </button>
                  <button
                    type="button"
                    onClick={() => { setBumpType('minor'); setVersionInput(minorNextVersion); }}
                    className={`px-1.5 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                      bumpType === 'minor'
                        ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200 border-indigo-400 font-bold'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-100'
                    }`}
                    title={`Bump Minor: ${minorNextVersion}`}
                  >
                    Minor ({minorNextVersion})
                  </button>
                  <button
                    type="button"
                    onClick={() => { setBumpType('major'); setVersionInput(majorNextVersion); }}
                    className={`px-1.5 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                      bumpType === 'major'
                        ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200 border-indigo-400 font-bold'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-100'
                    }`}
                    title={`Bump Major: ${majorNextVersion}`}
                  >
                    Major ({majorNextVersion})
                  </button>
                </div>
              </div>
              <input 
                id="snapshot-version-input"
                type="text" 
                placeholder="e.g. v1.2.0"
                value={versionInput}
                onChange={e => setVersionInput(e.target.value)}
                className="w-full font-mono font-semibold text-xs px-2.5 py-1.5 rounded border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 placeholder-gray-400 focus:bg-white dark:focus:bg-gray-800 focus:outline-none focus:border-indigo-500 transition-colors"
              />
            </div>

            <input 
              id="snapshot-desc-input"
              type="text" 
              placeholder="Changelog note, e.g. Updated customs inspection route"
              value={desc}
              onChange={e => setDesc(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 rounded border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 focus:bg-white dark:focus:bg-gray-800 focus:outline-none focus:border-indigo-500 transition-colors"
            />

            {/* Semantic Tag Selector Chips */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[10px] text-gray-400 font-medium mr-1">Tag:</span>
              {SEMANTIC_TAGS.map(tag => (
                <button
                  key={tag.name}
                  type="button"
                  onClick={() => setSelectedTag(tag.name)}
                  className={`text-[10px] px-2 py-0.5 rounded-full font-medium border transition-colors ${
                    selectedTag === tag.name
                      ? tag.activeClass
                      : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-750'
                  }`}
                >
                  {tag.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-gray-400 truncate max-w-[160px]">
                Author: <span className="font-semibold text-gray-600 dark:text-gray-300">{userName}</span>
              </span>
              <button 
                id="save-snapshot-button"
                type="submit"
                className="flex items-center gap-1 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold shadow-2xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Version</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter and Compare Mode Toolbar */}
      <div className="px-3.5 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-850/40 space-y-2 flex-shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="relative flex-1">
            <Search className="w-3 h-3 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input 
              id="search-history-input"
              type="text"
              placeholder="Search iterations by note, author, tag..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-7 pr-2.5 py-1 text-xs bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {!isForm && onCompareToggle && (
            <button
              id="toggle-compare-mode-button"
              onClick={() => onCompareToggle(!compareMode)}
              className={`flex items-center gap-1 px-2 py-1 text-xs rounded font-medium border transition-colors shrink-0 ${
                compareMode 
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800' 
                  : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-750'
              }`}
              title="Toggle Visual Diagram Diff Compare Mode"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare</span>
              {compareMode && (
                <span className="ml-1 text-[10px] bg-blue-200 dark:bg-blue-800 text-blue-800 dark:text-blue-200 px-1 rounded-full font-bold">
                  {selectedForCompare.length}/2
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'list' ? 'graph' : 'list')}
            className={`flex items-center gap-1 px-2 py-1 text-xs rounded font-medium border transition-colors shrink-0 ${
              viewMode === 'graph'
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold'
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-750'
            }`}
            title="Toggle Vector Clock Dependency Graph view"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{viewMode === 'graph' ? 'List View' : 'Vector Graph'}</span>
          </button>
        </div>

        {/* Tag & Pinned Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px] scrollbar-none">
          <button
            type="button"
            onClick={() => setTagFilter('all')}
            className={`px-2 py-0.5 rounded-full font-medium border transition-colors shrink-0 ${
              tagFilter === 'all'
                ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50'
            }`}
          >
            All ({richVersions.length})
          </button>
          {SEMANTIC_TAGS.map(t => {
            const count = richVersions.filter(v => v.tag === t.name).length;
            if (count === 0 && tagFilter !== t.name) return null;
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => setTagFilter(tagFilter === t.name ? 'all' : t.name)}
                className={`px-2 py-0.5 rounded-full font-medium border transition-colors shrink-0 ${
                  tagFilter === t.name
                    ? t.activeClass + ' font-bold'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50'
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setTagFilter(tagFilter === 'pinned' ? 'all' : 'pinned')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border transition-colors shrink-0 ${
              tagFilter === 'pinned'
                ? 'bg-amber-500 text-white border-amber-500 font-bold'
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:bg-gray-50'
            }`}
          >
            <Bookmark className="w-2.5 h-2.5 fill-current" />
            <span>Pinned ({richVersions.filter(v => v.isPinned).length})</span>
          </button>
        </div>
      </div>

      {/* Comparison Instruction Banner */}
      {compareMode && (
        <div className="px-3.5 py-1.5 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between flex-shrink-0">
          <span>Click any 2 iterations below to compare visual diagrams.</span>
          {selectedForCompare.length === 2 && (
            <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Ready
            </span>
          )}
        </div>
      )}

      {/* Version Iterations List or Vector Clock Graph */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {viewMode === 'graph' ? (
          <VectorClockGraph 
            versions={richVersions} 
            onSelectVersion={(id) => setPreviewVersionId(id)} 
          />
        ) : filteredVersions.length === 0 ? (
          <div className="text-center py-10 px-4">
            <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-2.5 text-gray-400">
              <History className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              {searchQuery || tagFilter !== 'all' ? 'No matching iterations found' : 'No saved versions yet'}
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
              {searchQuery || tagFilter !== 'all' 
                ? 'Try clearing the search query or tag filter.' 
                : 'Save iterations above or make edits to generate automated recovery snapshots.'}
            </p>
          </div>
        ) : (
          paginatedVersions.map((v, i) => {
            const isLatest = startIndex + i === 0;
            const isSelected = selectedForCompare.some(x => x.id === v.id);
            const isReverting = confirmRevertId === v.id;
            const isDeleting = confirmDeleteId === v.id;
            const isPreviewing = previewVersionId === v.id;
            const isTagDropdownOpen = tagDropdownId === v.id;
            const sizeBytes = v.data ? new Blob([v.data]).size : 0;
            const sizeFormatted = sizeBytes > 1024 ? `${(sizeBytes / 1024).toFixed(1)} KB` : `${sizeBytes} B`;

            // Identify previous version in full list for diff comparison
            const fullIndex = richVersions.findIndex(item => item.id === v.id);
            const previousVersion = fullIndex < richVersions.length - 1 ? richVersions[fullIndex + 1] : undefined;

            return (
              <div 
                key={v.id} 
                id={`version-card-${v.id}`}
                className={`rounded-lg border text-xs transition-all duration-150 relative ${
                  isSelected 
                    ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-400 dark:border-blue-600 ring-1 ring-blue-400 dark:ring-blue-500' 
                    : isLatest
                    ? 'bg-white dark:bg-gray-850 border-indigo-200 dark:border-indigo-900/60 shadow-2xs'
                    : 'bg-white dark:bg-gray-850 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                } ${compareMode ? 'cursor-pointer' : ''}`}
                onClick={() => {
                  if (compareMode && onCompareSelect) {
                    onCompareSelect(v);
                  }
                }}
              >
                <div className="p-3">
                  {/* Top Bar: Timestamp and Status Badges */}
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* Version Identifier Badge */}
                      <span 
                        className="px-1.5 py-0.5 rounded font-mono font-bold text-[10px] bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-2xs flex items-center gap-1"
                        title={`Model Version Identifier: ${v.version || 'v1.0.0'}`}
                      >
                        <Tag className="w-2.5 h-2.5 text-indigo-500" />
                        <span>{v.version || 'v1.0.0'}</span>
                      </span>

                      <span className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-gray-400" />
                        <span>{formatRelativeTime(v.timestamp)}</span>
                      </span>

                      {/* Tag Badge with inline switcher */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTagDropdownId(isTagDropdownOpen ? null : v.id);
                          }}
                          className={`text-[10px] px-1.5 py-0.2 rounded font-bold border flex items-center gap-1 transition-colors hover:opacity-85 ${getTagBadgeClass(v.tag)}`}
                          title="Click to change semantic tag"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          <span>{v.tag || 'Draft'}</span>
                        </button>

                        {/* Semantic Tag Selector Dropdown */}
                        {isTagDropdownOpen && (
                          <div 
                            className="absolute top-6 left-0 z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl p-1.5 space-y-1 w-36"
                            onClick={e => e.stopPropagation()}
                          >
                            <p className="text-[9px] font-semibold text-gray-400 px-1 uppercase">Set Tag</p>
                            {SEMANTIC_TAGS.map(st => (
                              <button
                                key={st.name}
                                type="button"
                                onClick={() => {
                                  updateSnapshotTag(type, v.id, st.name);
                                  setTagDropdownId(null);
                                }}
                                className={`w-full text-left px-2 py-1 rounded text-[10px] flex items-center justify-between transition-colors ${
                                  v.tag === st.name ? 'bg-indigo-50 dark:bg-indigo-950/60 font-bold text-indigo-700 dark:text-indigo-300' : 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200'
                                }`}
                              >
                                <span>{st.label}</span>
                                {v.tag === st.name && <Check className="w-3 h-3 text-indigo-600" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Pin button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePinSnapshot(type, v.id);
                        }}
                        className={`p-0.5 rounded transition-colors ${
                          v.isPinned 
                            ? 'text-amber-500 hover:text-amber-600' 
                            : 'text-gray-300 dark:text-gray-600 hover:text-gray-500'
                        }`}
                        title={v.isPinned ? 'Pinned (protected from auto-prune)' : 'Pin snapshot'}
                      >
                        <Bookmark className={`w-3 h-3 ${v.isPinned ? 'fill-amber-500' : ''}`} />
                      </button>

                      {isLatest && (
                        <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold px-1.5 py-0.2 rounded border border-emerald-200 dark:border-emerald-800">
                          Latest
                        </span>
                      )}

                      {v.viewport && (
                        <span
                          className="flex items-center gap-1 text-[9px] font-mono bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 px-1.5 py-0.2 rounded border border-blue-200 dark:border-blue-800"
                          title={`Saved Viewport: ${Math.round(v.viewport.zoom * 100)}% zoom, scroll (${Math.round(v.viewport.scroll.x)}, ${Math.round(v.viewport.scroll.y)})`}
                        >
                          <Camera className="w-2.5 h-2.5" />
                          <span>{Math.round(v.viewport.zoom * 100)}%</span>
                        </span>
                      )}

                      {compareMode && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold border ${
                          isSelected 
                            ? 'bg-blue-600 text-white border-blue-600' 
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                        }`}>
                          {isSelected ? 'Selected' : 'Select'}
                        </span>
                      )}
                    </div>

                    <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500 shrink-0">
                      {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* Description / Note */}
                  <p className="text-gray-700 dark:text-gray-300 font-medium text-xs mb-2 leading-snug">
                    {v.description || 'Auto-saved iteration'}
                  </p>

                  {/* Metadata line: Author, Size, Date */}
                  <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400 pt-1.5 border-t border-gray-100 dark:border-gray-800">
                    <div className="flex items-center gap-1 truncate max-w-[150px]">
                      <User className="w-3 h-3 text-gray-400 shrink-0" />
                      <span className="truncate">{v.author || 'Admin'}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span>{sizeFormatted}</span>
                      <span>&bull;</span>
                      <span>{new Date(v.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                    </div>
                  </div>

                  {/* Inline Revert Confirmation Prompt */}
                  {isReverting && (
                    <div className="mt-2.5 p-2 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded text-xs space-y-1.5">
                      <p className="text-amber-800 dark:text-amber-300 font-semibold text-[11px] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                        <span>Restore this iteration?</span>
                      </p>
                      <p className="text-[10px] text-amber-700 dark:text-amber-400">
                        Active unsaved changes on the canvas will be replaced with this version.
                      </p>
                      <div className="flex gap-2 pt-1">
                        <button
                          id={`confirm-revert-${v.id}`}
                          onClick={(e) => { e.stopPropagation(); executeRevert(v); }}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold transition-colors"
                        >
                          Confirm Restore
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setConfirmRevertId(null); }}
                          className="px-2.5 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded text-[10px] font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Delete Confirmation Prompt */}
                  {isDeleting && (
                    <div className="mt-2.5 p-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded text-xs space-y-1.5">
                      <p className="text-rose-800 dark:text-rose-300 font-semibold text-[11px]">
                        Delete this iteration permanently?
                      </p>
                      <div className="flex gap-2 pt-1">
                        <button
                          id={`confirm-delete-${v.id}`}
                          onClick={(e) => { e.stopPropagation(); executeDelete(v.id); }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold transition-colors"
                        >
                          Delete
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(null); }}
                          className="px-2.5 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded text-[10px] font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Action Buttons Bar */}
                  {!compareMode && !isReverting && !isDeleting && (
                    <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-1.5">
                        {canEdit && (
                          <button 
                            id={`restore-version-btn-${v.id}`}
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              setConfirmRevertId(v.id); 
                            }} 
                            className="flex items-center gap-1 px-2 py-1 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 rounded text-[11px] font-semibold transition-colors"
                            title="Restore this iteration to current diagram workspace"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                        )}
                        {!isForm && onCompareToCurrent && (
                          <button 
                            id={`compare-current-btn-${v.id}`}
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              onCompareToCurrent(v); 
                            }} 
                            className="flex items-center gap-1 px-2 py-1 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 rounded text-[11px] font-medium transition-colors"
                            title="Compare visual diagram side-by-side with current workspace"
                          >
                            <GitCompare className="w-3 h-3" />
                            <span>Visual Diff</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button 
                          id={`preview-version-btn-${v.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewVersionId(isPreviewing ? null : v.id);
                          }}
                          className={`flex items-center gap-1 px-1.5 py-1 rounded text-xs transition-colors ${
                            isPreviewing 
                              ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 font-semibold' 
                              : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
                          }`}
                          title="Preview syntax highlighting and textual diff"
                        >
                          <FileCode className="w-3.5 h-3.5" />
                          <span className="text-[10px]">Diff & Code</span>
                        </button>
                        <button 
                          id={`download-version-btn-${v.id}`}
                          onClick={async (e) => { 
                            e.stopPropagation(); 
                            let payload = v.data;
                            if (!payload) {
                              const rec = await db.payloads.get(v.id);
                              payload = rec?.data;
                            }
                            if (payload) {
                              const verSuffix = v.version || `v-${v.id.slice(0, 6)}`;
                              downloadFile(payload, `${type}-${verSuffix}.${fileExtension}`, mimeType); 
                            }
                          }} 
                          className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                          title={`Download .${fileExtension}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && (
                          <button 
                            id={`delete-version-btn-${v.id}`}
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              setConfirmDeleteId(v.id); 
                            }} 
                            className="p-1 rounded text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                            title="Delete snapshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Textual Diff & Syntax Highlighting Component */}
                  {isPreviewing && v.data && (
                    <PayloadDiffViewer
                      snapshotData={v.data}
                      snapshotId={v.id}
                      type={type}
                      getCurrentPayload={getCurrentPayload}
                      previousVersionData={previousVersion?.data}
                      availableVersions={versions}
                      onFetchVersionData={async (id) => {
                        const p = await db.payloads.get(id);
                        return p?.data;
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination & Virtualization Footer Controls */}
      {filteredVersions.length > 15 && (
        <div className="px-3.5 py-2 border-t border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-850/60 text-xs flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400">
            <span>Page {safeCurrentPage} of {totalPages}</span>
            <span className="text-gray-300 dark:text-gray-700">|</span>
            <span>{totalItems} total</span>
          </div>

          <div className="flex items-center gap-1">
            <select
              value={pageSize}
              onChange={e => setPageSize(Number(e.target.value))}
              className="text-[10px] py-0.5 px-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-700 dark:text-gray-300 focus:outline-none mr-1.5"
              title="Items per page"
            >
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={0}>All</option>
            </select>

            {pageSize > 0 && totalPages > 1 && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(1)}
                  className="p-1 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-750 disabled:opacity-30 disabled:pointer-events-none"
                  title="First page"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className="p-1 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-750 disabled:opacity-30 disabled:pointer-events-none"
                  title="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className="p-1 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-750 disabled:opacity-30 disabled:pointer-events-none"
                  title="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  className="p-1 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-750 disabled:opacity-30 disabled:pointer-events-none"
                  title="Last page"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer Info */}
      <div className="p-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-850/60 text-[11px] text-gray-500 dark:text-gray-400 flex items-center justify-between flex-shrink-0">
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          <span>Offline IndexedDB Storage</span>
        </span>
        <span className="font-mono text-[10px] text-gray-400">
          Auto-prune: {historyPruneLimit > 0 ? `${historyPruneLimit} max` : 'off'}
        </span>
      </div>
    </aside>
  );
}
