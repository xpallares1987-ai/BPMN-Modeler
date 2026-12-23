import React, { useState, useEffect, useMemo } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-json';
import * as Diff from 'diff';
import { 
  Code, 
  GitCompare, 
  Copy, 
  Check, 
  Search, 
  Maximize2, 
  Minimize2, 
  RefreshCw,
  Download
} from 'lucide-react';
import { downloadFile } from '../../lib/storage';
import { escapeHtml } from '../../lib/uploadSanitizer';

interface VersionInfo {
  id: string;
  author: string;
  timestamp: number;
  data?: string;
  tag?: string;
}

interface PayloadDiffViewerProps {
  snapshotData: string;
  snapshotId: string;
  type: 'bpmn' | 'dmn' | 'form';
  getCurrentPayload?: () => Promise<string | undefined>;
  previousVersionData?: string;
  availableVersions?: VersionInfo[];
  onFetchVersionData?: (id: string) => Promise<string | undefined>;
}

export default function PayloadDiffViewer({
  snapshotData,
  snapshotId,
  type,
  getCurrentPayload,
  previousVersionData,
  availableVersions = [],
  onFetchVersionData
}: PayloadDiffViewerProps) {
  const [activeTab, setActiveTab] = useState<'code' | 'diff'>('code');
  const [diffTargetType, setDiffTargetType] = useState<'current' | 'previous' | 'version'>(
    getCurrentPayload ? 'current' : previousVersionData ? 'previous' : 'current'
  );
  const [selectedTargetVersionId, setSelectedTargetVersionId] = useState<string>(
    availableVersions.find(v => v.id !== snapshotId)?.id || ''
  );
  
  const [liveWorkspacePayload, setLiveWorkspacePayload] = useState<string | null>(null);
  const [arbitraryTargetPayload, setArbitraryTargetPayload] = useState<string | null>(null);
  const [isLoadingDiff, setIsLoadingDiff] = useState(false);
  const [copied, setCopied] = useState(false);
  const [diffSearch, setDiffSearch] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [showOnlyChanges, setShowOnlyChanges] = useState(false);

  const fileExt = type === 'form' ? 'json' : type === 'bpmn' ? 'bpmn' : 'dmn';
  const language = type === 'form' ? 'json' : 'markup';

  // Fetch live workspace payload when targeting current
  useEffect(() => {
    let isMounted = true;
    if (activeTab === 'diff' && diffTargetType === 'current' && getCurrentPayload) {
      setIsLoadingDiff(true);
      getCurrentPayload()
        .then(payload => {
          if (isMounted) {
            setLiveWorkspacePayload(payload || '');
            setIsLoadingDiff(false);
          }
        })
        .catch(() => {
          if (isMounted) setIsLoadingDiff(false);
        });
    }
    return () => { isMounted = false; };
  }, [activeTab, diffTargetType, getCurrentPayload]);

  // Fetch arbitrary version payload when targeting specific version ID
  useEffect(() => {
    let isMounted = true;
    if (activeTab === 'diff' && diffTargetType === 'version' && selectedTargetVersionId && onFetchVersionData) {
      setIsLoadingDiff(true);
      onFetchVersionData(selectedTargetVersionId)
        .then(payload => {
          if (isMounted) {
            setArbitraryTargetPayload(payload || '');
            setIsLoadingDiff(false);
          }
        })
        .catch(() => {
          if (isMounted) setIsLoadingDiff(false);
        });
    }
    return () => { isMounted = false; };
  }, [activeTab, diffTargetType, selectedTargetVersionId, onFetchVersionData]);

  const highlightedCode = useMemo(() => {
    if (!snapshotData) return '';
    try {
      const grammar = type === 'form' ? Prism.languages.json : Prism.languages.markup;
      if (!grammar) return escapeHtml(snapshotData);
      return Prism.highlight(snapshotData, grammar, language);
    } catch {
      return escapeHtml(snapshotData);
    }
  }, [snapshotData, type, language]);

  // Base comparison text selection
  const baseComparisonText = useMemo(() => {
    if (diffTargetType === 'current') return liveWorkspacePayload ?? '';
    if (diffTargetType === 'previous') return previousVersionData ?? '';
    if (diffTargetType === 'version') return arbitraryTargetPayload ?? '';
    return '';
  }, [diffTargetType, liveWorkspacePayload, previousVersionData, arbitraryTargetPayload]);

  const diffResult = useMemo(() => {
    if (!snapshotData || activeTab !== 'diff') return null;
    try {
      const parts = Diff.diffLines(baseComparisonText, snapshotData);
      let additions = 0;
      let deletions = 0;
      let unchanged = 0;

      parts.forEach(part => {
        const lines = part.value.replace(/\n$/, '').split('\n').length;
        if (part.added) additions += lines;
        else if (part.removed) deletions += lines;
        else unchanged += lines;
      });

      return { parts, additions, deletions, unchanged };
    } catch (e) {
      console.error('Diff calculation error:', e);
      return null;
    }
  }, [baseComparisonText, snapshotData, activeTab]);

  const handleCopy = () => {
    navigator.clipboard.writeText(snapshotData);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPatch = () => {
    try {
      const targetName = diffTargetType === 'current' ? 'live-workspace' : diffTargetType === 'previous' ? 'previous-version' : `version-${selectedTargetVersionId.slice(0, 8)}`;
      const patch = Diff.createTwoFilesPatch(
        `a/${snapshotId}.${fileExt} (${targetName})`,
        `b/${snapshotId}.${fileExt} (snapshot)`,
        baseComparisonText,
        snapshotData,
        new Date().toISOString(),
        new Date().toISOString()
      );
      downloadFile(patch, `changes-${snapshotId.slice(0, 8)}.patch`, 'text/plain');
    } catch (e) {
      console.error('Failed to generate git patch:', e);
    }
  };

  const handleRefreshWorkspace = () => {
    if (!getCurrentPayload) return;
    setIsLoadingDiff(true);
    getCurrentPayload()
      .then(payload => {
        setLiveWorkspacePayload(payload || '');
        setIsLoadingDiff(false);
      })
      .catch(() => setIsLoadingDiff(false));
  };

  return (
    <div 
      id={`payload-diff-viewer-${snapshotId}`}
      className={`mt-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-950 overflow-hidden flex flex-col text-xs transition-all ${
        isExpanded ? 'max-h-[550px]' : 'max-h-80'
      }`}
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-gray-100 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('code')}
            className={`flex items-center gap-1 px-2 py-1 rounded font-medium text-[11px] transition-colors ${
              activeTab === 'code'
                ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-2xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <Code className="w-3 h-3" />
            <span>Syntax Highlighting</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('diff')}
            className={`flex items-center gap-1 px-2 py-1 rounded font-medium text-[11px] transition-colors ${
              activeTab === 'diff'
                ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-2xs font-semibold'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <GitCompare className="w-3 h-3" />
            <span>Textual Diff</span>
            {diffResult && (
              <span className="flex items-center gap-0.5 ml-1 font-mono text-[9px]">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{diffResult.additions}</span>
                <span className="text-rose-600 dark:text-rose-400 font-bold">-{diffResult.deletions}</span>
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {activeTab === 'diff' && (
            <button
              type="button"
              onClick={handleDownloadPatch}
              className="flex items-center gap-1 px-1.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 transition-colors text-[10px] font-medium"
              title="Download Unified Git Patch (.patch)"
            >
              <Download className="w-3 h-3" />
              <span>Export .patch</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-1.5 py-1 rounded text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors text-[10px]"
            title="Copy snapshot payload"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors"
            title={isExpanded ? 'Collapse viewer' : 'Expand viewer'}
          >
            {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Diff Sub-toolbar */}
      {activeTab === 'diff' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-gray-50 dark:bg-gray-900/60 border-b border-gray-200 dark:border-gray-800 text-[10px] flex-shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-gray-500 dark:text-gray-400 font-medium">Compare vs:</span>
            {getCurrentPayload && (
              <button
                type="button"
                onClick={() => setDiffTargetType('current')}
                className={`px-1.5 py-0.5 rounded font-medium border transition-colors ${
                  diffTargetType === 'current'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'
                }`}
              >
                Live Canvas
              </button>
            )}
            {previousVersionData && (
              <button
                type="button"
                onClick={() => setDiffTargetType('previous')}
                className={`px-1.5 py-0.5 rounded font-medium border transition-colors ${
                  diffTargetType === 'previous'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'
                }`}
              >
                Previous Version
              </button>
            )}

            {/* Arbitrary Version Selector */}
            {availableVersions.length > 1 && (
              <div className="flex items-center gap-1">
                <select
                  value={diffTargetType === 'version' ? selectedTargetVersionId : ''}
                  onChange={e => {
                    const val = e.target.value;
                    if (val) {
                      setDiffTargetType('version');
                      setSelectedTargetVersionId(val);
                    }
                  }}
                  className={`text-[10px] py-0.5 px-1 rounded border transition-colors ${
                    diffTargetType === 'version'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold'
                      : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'
                  }`}
                  title="Compare against any arbitrary historical version"
                >
                  <option value="" disabled>Select arbitrary version...</option>
                  {availableVersions
                    .filter(v => v.id !== snapshotId)
                    .map(v => (
                      <option key={v.id} value={v.id}>
                        {new Date(v.timestamp).toLocaleString()} {v.tag ? `[${v.tag}]` : ''} ({v.author})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {diffTargetType === 'current' && getCurrentPayload && (
              <button
                type="button"
                onClick={handleRefreshWorkspace}
                disabled={isLoadingDiff}
                className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                title="Refresh current workspace state"
              >
                <RefreshCw className={`w-2.5 h-2.5 ${isLoadingDiff ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowOnlyChanges(!showOnlyChanges)}
              className={`px-1.5 py-0.5 rounded border transition-colors ${
                showOnlyChanges
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold'
                  : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'
              }`}
              title="Show only modified lines"
            >
              Changes Only
            </button>
            <div className="relative">
              <Search className="w-2.5 h-2.5 text-gray-400 absolute left-1.5 top-1/2 -translate-y-1/2" />
              <input 
                type="text"
                placeholder="Filter diff..."
                value={diffSearch}
                onChange={e => setDiffSearch(e.target.value)}
                className="pl-5 pr-1 py-0.5 text-[10px] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-gray-700 dark:text-gray-300 w-24 focus:outline-none focus:w-32 transition-all"
              />
            </div>
          </div>
        </div>
      )}

      {/* Code Tab Content */}
      {activeTab === 'code' && (
        <div className="flex-1 overflow-auto p-2 font-mono text-[10px] leading-relaxed select-all">
          <pre 
            className="text-gray-800 dark:text-gray-200 whitespace-pre"
            dangerouslySetInnerHTML={{ __html: highlightedCode }}
          />
        </div>
      )}

      {/* Diff Tab Content */}
      {activeTab === 'diff' && (
        <div className="flex-1 overflow-auto font-mono text-[10px] leading-relaxed">
          {isLoadingDiff ? (
            <div className="p-6 text-center text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-500" />
              <span>Loading comparison target...</span>
            </div>
          ) : !diffResult || diffResult.parts.length === 0 ? (
            <div className="p-6 text-center text-gray-500 dark:text-gray-400">
              <span>No differences detected. Payload is identical to comparison target.</span>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-900">
              {diffResult.parts.map((part, pIdx) => {
                if (showOnlyChanges && !part.added && !part.removed) return null;

                const rawLines = part.value.replace(/\n$/, '').split('\n');
                const filteredLines = diffSearch 
                  ? rawLines.filter(l => l.toLowerCase().includes(diffSearch.toLowerCase()))
                  : rawLines;

                if (filteredLines.length === 0 && diffSearch) return null;

                const bgClass = part.added 
                  ? 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-l-2 border-emerald-500' 
                  : part.removed 
                  ? 'bg-rose-500/10 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-l-2 border-rose-500' 
                  : 'text-gray-600 dark:text-gray-400 pl-2';

                const prefix = part.added ? '+' : part.removed ? '-' : ' ';

                return (
                  <div key={pIdx} className={`${bgClass} py-0.5 px-2`}>
                    {filteredLines.map((line, lIdx) => (
                      <div key={lIdx} className="flex gap-2 items-baseline whitespace-pre overflow-x-auto">
                        <span className="select-none font-bold text-[9px] opacity-60 w-3 text-center shrink-0">
                          {prefix}
                        </span>
                        <span className="flex-1 font-mono">{line || ' '}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
