import React, { useState, useEffect } from 'react';
import { Search, FileText, Activity, MessageSquare, FormInput, X, Keyboard, Grid, FileImage, Image as ImageIcon } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { db } from '../../lib/db';
import { motion, AnimatePresence } from 'motion/react';

interface GlobalOmniSearchProps {
  isOpen: boolean;
  onClose: () => void;
  switchTab: (tab: string) => void;
}

interface SearchResult {
  id: string;
  type: string;
  title: string;
  snippet: string;
  timestamp: number;
  icon: React.ReactNode;
}

export default function GlobalOmniSearch({ isOpen, onClose, switchTab }: GlobalOmniSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  
  const bpmnVersions = useWorkspaceStore(state => state.bpmnVersions);
  const dmnVersions = useWorkspaceStore(state => state.dmnVersions);
  const formVersions = useWorkspaceStore(state => state.formVersions);
  const comments = useWorkspaceStore(state => state.comments);
  const diagramTags = useWorkspaceStore(state => state.diagramTags);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setResults([]);
      return;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    
    const searchTimeout = setTimeout(async () => {
      setIsSearching(true);
      const lowerQuery = query.toLowerCase();
      const newResults: SearchResult[] = [];
      
      try {
        // Quick command match for Keyboard Shortcuts
        if (
          lowerQuery.includes('short') || 
          lowerQuery.includes('key') || 
          lowerQuery.includes('hotkey') || 
          lowerQuery.includes('alt') || 
          lowerQuery.includes('ctrl') ||
          lowerQuery.includes('help')
        ) {
          newResults.push({
            id: 'action-shortcuts',
            type: 'shortcuts',
            title: 'Keyboard Shortcuts Reference & Key-Binding Manager',
            snippet: 'View and customize all hotkeys (Alt+1, Alt+2, Ctrl+K, Shift+?, etc.)',
            timestamp: Date.now(),
            icon: <Keyboard className="w-4 h-4 text-blue-500" />
          });
        }

        // Quick command match for Snap to Grid
        if (
          lowerQuery.includes('grid') || 
          lowerQuery.includes('snap') || 
          lowerQuery.includes('align')
        ) {
          const isCurrentlyActive = useWorkspaceStore.getState().snapToGrid;
          newResults.push({
            id: 'action-snap-grid',
            type: 'snap-grid',
            title: `Snap-to-Grid: ${isCurrentlyActive ? 'Active (10px)' : 'Disabled'}`,
            snippet: 'Toggle node and sequence flow alignment on BPMN canvas (Alt+G)',
            timestamp: Date.now(),
            icon: <Grid className="w-4 h-4 text-indigo-500" />
          });
        }

        // Quick command match for Export SVG / PNG
        if (
          lowerQuery.includes('export') || 
          lowerQuery.includes('svg') || 
          lowerQuery.includes('png') || 
          lowerQuery.includes('image') ||
          lowerQuery.includes('download')
        ) {
          if (lowerQuery.includes('svg') || lowerQuery.includes('export') || lowerQuery.includes('image') || lowerQuery.includes('download')) {
            newResults.push({
              id: 'action-export-bpmn-svg',
              type: 'export-bpmn-svg',
              title: 'Export BPMN as SVG Vector Graphic',
              snippet: 'Download active BPMN workflow as scalable SVG (Alt+Shift+S)',
              timestamp: Date.now(),
              icon: <FileImage className="w-4 h-4 text-blue-500" />
            });
            newResults.push({
              id: 'action-export-dmn-svg',
              type: 'export-dmn-svg',
              title: 'Export DMN as SVG Vector Graphic',
              snippet: 'Download active DMN decision model as SVG (Alt+Shift+S)',
              timestamp: Date.now(),
              icon: <FileImage className="w-4 h-4 text-green-500" />
            });
          }
          if (lowerQuery.includes('png') || lowerQuery.includes('export') || lowerQuery.includes('image') || lowerQuery.includes('download')) {
            newResults.push({
              id: 'action-export-bpmn-png',
              type: 'export-bpmn-png',
              title: 'Export BPMN as High-Resolution PNG',
              snippet: 'Download active BPMN workflow as 2x retina PNG image (Alt+Shift+P)',
              timestamp: Date.now(),
              icon: <ImageIcon className="w-4 h-4 text-emerald-500" />
            });
            newResults.push({
              id: 'action-export-dmn-png',
              type: 'export-dmn-png',
              title: 'Export DMN as High-Resolution PNG',
              snippet: 'Download active DMN decision table/DRD as 2x retina PNG (Alt+Shift+P)',
              timestamp: Date.now(),
              icon: <ImageIcon className="w-4 h-4 text-teal-500" />
            });
          }
        }

        // Search across all comments
        Object.entries(comments).forEach(([modelType, elements]) => {
          Object.entries(elements).forEach(([elementId, elementComments]) => {
            elementComments.forEach(c => {
              if (c.text.toLowerCase().includes(lowerQuery) || c.author.toLowerCase().includes(lowerQuery)) {
                newResults.push({
                  id: c.id,
                  type: 'comment',
                  title: `Comment by ${c.author} on ${elementId}`,
                  snippet: c.text.length > 80 ? c.text.substring(0, 80) + '...' : c.text,
                  timestamp: c.timestamp,
                  icon: <MessageSquare className="w-4 h-4 text-yellow-500" />
                });
              }
            });
          });
        });


        // Search tags
        Object.entries(diagramTags).forEach(([type, tags]) => {
          const matchingTags = tags.filter(t => t.toLowerCase().includes(lowerQuery));
          if (matchingTags.length > 0) {
            newResults.push({
              id: `tag-${type}`,
              type,
              title: `Resource Tag match in ${type.toUpperCase()}`,
              snippet: `Tags: ${matchingTags.join(', ')}`,
              timestamp: Date.now(),
              icon: <Activity className="w-4 h-4 text-blue-500" />
            });
          }
        });

        // Search payloads in indexedDB
        const allVersions = [...bpmnVersions, ...dmnVersions, ...formVersions];
        const matchingVersions = allVersions.filter(v => v.description?.toLowerCase().includes(lowerQuery));
        
        for (const v of matchingVersions) {
          let icon = <FileText className="w-4 h-4 text-gray-500" />;
          if (v.type === 'bpmn') icon = <Activity className="w-4 h-4 text-blue-500" />;
          if (v.type === 'dmn') icon = <FileText className="w-4 h-4 text-green-500" />;
          if (v.type === 'form') icon = <FormInput className="w-4 h-4 text-purple-500" />;
          
          newResults.push({
            id: v.id,
            type: v.type,
            title: `Snapshot: ${v.description || 'Auto-saved'}`,
            snippet: `Saved by ${v.author} in ${v.type.toUpperCase()}`,
            timestamp: v.timestamp,
            icon
          });
        }
        
        // Actually load payloads to search XML/JSON content
        // We only load a subset if they don't match the description to keep it fast
        const versionIds = allVersions.map(v => v.id);
        const payloads = await db.payloads.where('id').anyOf(versionIds).toArray();
        
        for (const p of payloads) {
           if (p.data.toLowerCase().includes(lowerQuery)) {
              // find the version
              const v = allVersions.find(x => x.id === p.id);
              if (v && !newResults.some(r => r.id === v.id)) {
                let icon = <FileText className="w-4 h-4 text-gray-500" />;
                if (v.type === 'bpmn') icon = <Activity className="w-4 h-4 text-blue-500" />;
                if (v.type === 'dmn') icon = <FileText className="w-4 h-4 text-green-500" />;
                if (v.type === 'form') icon = <FormInput className="w-4 h-4 text-purple-500" />;
                
                // extract snippet
                const idx = p.data.toLowerCase().indexOf(lowerQuery);
                const start = Math.max(0, idx - 40);
                const end = Math.min(p.data.length, idx + 40);
                const snippet = '...' + p.data.substring(start, end) + '...';
                
                newResults.push({
                  id: v.id,
                  type: v.type,
                  title: `Match in ${v.type.toUpperCase()} content: ${v.description}`,
                  snippet,
                  timestamp: v.timestamp,
                  icon
                });
              }
           }
        }

        // Sort by timestamp descending
        newResults.sort((a, b) => b.timestamp - a.timestamp);
        setResults(newResults);
      } catch (e) {
        console.error("Omni Search Error", e);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(searchTimeout);
  }, [query, bpmnVersions, dmnVersions, formVersions, comments]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] bg-gray-900/50 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: -20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -20 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl bg-white dark:bg-gray-800 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        >
          <div className="relative flex items-center p-4 border-b border-gray-100 dark:border-gray-700">
            <Search className="w-5 h-5 text-gray-400 absolute left-6" />
            <input 
              type="text"
              autoFocus
              placeholder="Search across all diagrams, rules, forms, and comments..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full bg-transparent border-none focus:ring-0 text-lg pl-10 pr-10 text-gray-800 dark:text-gray-100 placeholder-gray-400 outline-none"
            />
            <button onClick={onClose} className="absolute right-4 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700">
              <X className="w-5 h-5" />
            </button>
          </div>
          
          <div className="max-h-[60vh] overflow-y-auto">
            {!query.trim() ? (
              <div className="p-8 text-center text-gray-400 dark:text-gray-500 text-sm">
                Type to start searching your entire local workspace.
              </div>
            ) : isSearching ? (
              <div className="p-8 text-center text-gray-400 dark:text-gray-500 text-sm animate-pulse">
                Searching IndexedDB offline...
              </div>
            ) : results.length === 0 ? (
              <div className="p-8 text-center text-gray-400 dark:text-gray-500 text-sm">
                No results found for "{query}".
              </div>
            ) : (
              <div className="p-2">
                {results.map((r, i) => (
                  <div 
                    key={i} 
                    className="p-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg cursor-pointer transition-colors flex items-start space-x-3"
                    onClick={() => {
                      if (r.type === 'shortcuts') {
                        onClose();
                        useWorkspaceStore.getState().setIsShortcutsOpen(true);
                      } else if (r.type === 'snap-grid') {
                        useWorkspaceStore.getState().toggleSnapToGrid();
                        switchTab('bpmn');
                        onClose();
                      } else if (r.type === 'export-bpmn-svg') {
                        switchTab('bpmn');
                        onClose();
                        setTimeout(() => {
                          const btn = document.getElementById('toolbar-bpmn-export-svg-btn');
                          if (btn) btn.click();
                        }, 150);
                      } else if (r.type === 'export-bpmn-png') {
                        switchTab('bpmn');
                        onClose();
                        setTimeout(() => {
                          const btn = document.getElementById('toolbar-bpmn-export-png-btn');
                          if (btn) btn.click();
                        }, 150);
                      } else if (r.type === 'export-dmn-svg') {
                        switchTab('dmn');
                        onClose();
                        setTimeout(() => {
                          const btn = document.getElementById('toolbar-dmn-export-svg-btn');
                          if (btn) btn.click();
                        }, 150);
                      } else if (r.type === 'export-dmn-png') {
                        switchTab('dmn');
                        onClose();
                        setTimeout(() => {
                          const btn = document.getElementById('toolbar-dmn-export-png-btn');
                          if (btn) btn.click();
                        }, 150);
                      } else if (r.type === 'bpmn' || r.type === 'dmn' || r.type === 'form') {
                         switchTab(r.type);
                         onClose();
                      } else if (r.type === 'comment') {
                         switchTab('bpmn'); // Fallback or could route accurately if we track type
                         onClose();
                      }
                    }}
                  >
                    <div className="mt-1 flex-shrink-0 bg-gray-100 dark:bg-gray-700 p-2 rounded-md">
                      {r.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-baseline mb-1">
                        <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{r.title}</h4>
                        <span className="text-[10px] text-gray-400 flex-shrink-0 ml-2">{new Date(r.timestamp).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 font-mono truncate">{r.snippet}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="px-4 py-2 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-100 dark:border-gray-700 text-[10px] text-gray-400 flex justify-between">
            <span>IndexedDB Full-Text Search Enabled</span>
            <span>Use <kbd className="px-1.5 py-0.5 bg-gray-200 dark:bg-gray-700 rounded text-gray-600 dark:text-gray-300">Ctrl/⌘ K</kbd> to open anytime</span>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
