import React, { useCallback, useState, useMemo } from 'react';
import { Users, Truck } from 'lucide-react';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';

const EMPTY_TAGS: string[] = [];

interface Props {
  activeTab: string;
}

export const ResourceAssigner: React.FC<Props> = ({ activeTab }) => {
  const selectActiveTags = useCallback(
    (state: WorkspaceState) => state.diagramTags?.[activeTab] ?? EMPTY_TAGS,
    [activeTab]
  );
  const activeTags = useWorkspaceStore(selectActiveTags);
  const applyBatchTag = useWorkspaceStore(state => state.applyBatchTag);
  const [query, setQuery] = useState('');
  
  const suggestedResources = useMemo(() => {
    const rules: Record<string, string[]> = {
      'global': ['Global Strategy Team', 'Executive Board'],
      'regional': ['Regional Managers', 'Local Ops'],
      'urgent': ['Escalation Team', 'On-Call Engineers'],
      'hr': ['HR Department', 'Recruiting'],
      'finance': ['Finance Department', 'Accounting'],
      'it': ['IT Support', 'Platform Eng'],
      'sales': ['Sales Team', 'Account Execs']
    };
    
    const suggestions = new Set<string>();
    
    // Add rule-based suggestions based on tags
    activeTags.forEach(tag => {
      const lowerTag = tag.toLowerCase();
      let matched = false;
      Object.keys(rules).forEach(key => {
        if (lowerTag.includes(key)) {
          rules[key].forEach(s => suggestions.add(s));
          matched = true;
        }
      });
      if (!matched && activeTags.length > 0) { 
         suggestions.add(tag + ' Team');
      }
    });
    
    if (suggestions.size === 0) {
      suggestions.add('General Operations');
      suggestions.add('IT Support');
      suggestions.add('Finance Department');
    }

    let results = Array.from(suggestions);

    if (query.trim()) {
       const lowerQuery = query.toLowerCase();
       // Add the query itself as a direct option
       results = [query.trim(), ...results.filter(r => r.toLowerCase().includes(lowerQuery))];
    }
    
    // Deduplicate
    return Array.from(new Set(results));
  }, [activeTags, query]);

  return (
    <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
      <div className="flex items-center mb-3 justify-between">
        <div className="flex items-center">
          <Users className="w-3.5 h-3.5 mr-1.5 text-emerald-500" />
          <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200">Assignment Engine</h3>
        </div>
        <span className="text-[9px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded font-bold border border-emerald-200 dark:border-emerald-800">
          {suggestedResources.length} Found
        </span>
      </div>
      <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-tight">
        Select elements on the canvas, then type or click a team below to assign them.
      </p>
      
      <div className="mb-3">
        <input 
           type="text"
           value={query}
           onChange={(e) => setQuery(e.target.value)}
           placeholder="Search or add custom team..."
           className="w-full text-xs px-3 py-1.5 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-shadow text-gray-700 dark:text-gray-300 placeholder-gray-400"
        />
      </div>

      <div className="bg-emerald-50/30 dark:bg-emerald-900/5 border border-emerald-100 dark:border-emerald-800/30 rounded p-2">
        {suggestedResources.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {suggestedResources.map(res => (
              <button 
                 key={res}
                 onClick={() => { applyBatchTag(activeTab, res); setQuery(''); }}
                className="flex items-center bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700/50 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:border-emerald-300 dark:hover:border-emerald-600 px-2 py-1.5 rounded shadow-sm transition-colors text-left"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5 flex-shrink-0"></div>
                <span className="text-[10px] font-medium text-gray-700 dark:text-gray-300">{res}</span>
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[10px] text-gray-500 italic block mt-1">No suggestions available.</span>
        )}
      </div>

      <button
        type="button"
        id="open-full-resources-view-btn"
        onClick={() => window.dispatchEvent(new CustomEvent('open-resources-tab'))}
        className="w-full mt-2.5 py-1.5 px-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
      >
        <Truck className="w-3.5 h-3.5 text-emerald-500" />
        <span>Open Full Resources Console &rarr;</span>
      </button>
    </div>
  );
};