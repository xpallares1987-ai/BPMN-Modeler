import React, { useCallback } from 'react';
import { Trash2, AlertTriangle, Sparkles } from 'lucide-react';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';

interface Props {
  activeTab: string;
}

export const CleanupHelper: React.FC<Props> = ({ activeTab }) => {
  const selectOrphanedCount = useCallback(
    (state: WorkspaceState) => state.orphanedElementsCount?.[activeTab] ?? 0,
    [activeTab]
  );
  const orphanedCount = useWorkspaceStore(selectOrphanedCount);
  const triggerCleanupOrphans = useWorkspaceStore(state => state.triggerCleanupOrphans);

  if (activeTab === 'form') return null;

  return (
    <div className="pt-4 mt-4 border-t border-gray-100 dark:border-gray-800">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center">
          <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
          Cleanup Helper
        </h3>
        <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
          orphanedCount > 0 
            ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' 
            : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700'
        }`}>
          {orphanedCount} Orphaned
        </span>
      </div>
      
      <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-tight">
        Identify and remove unused or disconnected elements from the current flow to keep your diagram clean.
      </p>

      {orphanedCount > 0 ? (
        <button
          onClick={() => triggerCleanupOrphans(activeTab)}
          className="w-full flex items-center justify-center gap-2 bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-400 px-3 py-2 rounded shadow-sm transition-colors text-xs font-medium"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove {orphanedCount} Unused Element{orphanedCount !== 1 ? 's' : ''}
        </button>
      ) : (
        <div className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/50 rounded text-[10px] text-gray-500 dark:text-gray-400">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>No orphaned elements found. Your diagram is perfectly clean!</span>
        </div>
      )}
    </div>
  );
};
