import React, { useState, useRef, useEffect } from 'react';
import { Bookmark, Plus, Trash2, Camera, Compass, Check, X, Search } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { CameraBookmark, ModelType } from '../../lib/storage';

interface CameraBookmarksMenuProps {
  type: ModelType;
  onRestoreBookmark?: (bookmark: CameraBookmark) => void;
}

export default function CameraBookmarksMenu({ type, onRestoreBookmark }: CameraBookmarksMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState('');
  const [search, setSearch] = useState('');
  const [lastRestoredId, setLastRestoredId] = useState<string | null>(null);
  
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const rawBookmarks = useWorkspaceStore(state => state.cameraBookmarks);
  const bookmarks = Array.isArray(rawBookmarks) ? rawBookmarks : [];
  const addCameraBookmark = useWorkspaceStore(state => state.addCameraBookmark);
  const deleteCameraBookmark = useWorkspaceStore(state => state.deleteCameraBookmark);

  const filteredBookmarks = bookmarks.filter(b => 
    b && b.type === type && (search ? b.name.toLowerCase().includes(search.toLowerCase()) : true)
  );

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsAdding(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isAdding && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isAdding]);

  const handleSaveCurrentView = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookmarkName.trim()) return;

    addCameraBookmark(type, newBookmarkName.trim());
    setNewBookmarkName('');
    setIsAdding(false);
  };

  const handleSelectBookmark = (bookmark: CameraBookmark) => {
    setLastRestoredId(bookmark.id);
    if (onRestoreBookmark) {
      onRestoreBookmark(bookmark);
    }
    window.dispatchEvent(new CustomEvent('restore-camera-bookmark', {
      detail: { type, bookmark }
    }));
    setTimeout(() => {
      setIsOpen(false);
    }, 200);
  };

  return (
    <div className="relative inline-block" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors text-xs font-medium ${
          isOpen
            ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-700'
            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
        }`}
        title="Camera Bookmarks (Saved Viewpoints)"
        aria-label="Camera Bookmarks"
        aria-expanded={isOpen}
      >
        <Camera className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        <span className="hidden sm:inline">Views</span>
        {filteredBookmarks.length > 0 && (
          <span className="text-[10px] px-1 py-0.2 bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-bold rounded-full border border-blue-200 dark:border-blue-800">
            {filteredBookmarks.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-72 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl z-50 overflow-hidden flex flex-col animate-fade-in">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 bg-gray-50/80 dark:bg-gray-900/80 border-b border-gray-200 dark:border-gray-700">
            <div className="flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                Camera Bookmarks
              </span>
            </div>
            {!isAdding && (
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="flex items-center gap-1 px-2 py-0.5 text-[11px] bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium transition-colors"
                title="Bookmark current canvas position & zoom"
              >
                <Plus className="w-3 h-3" />
                <span>Save View</span>
              </button>
            )}
          </div>

          {/* Add Bookmark Input Form */}
          {isAdding && (
            <form onSubmit={handleSaveCurrentView} className="p-2.5 bg-blue-50/50 dark:bg-blue-950/30 border-b border-blue-100 dark:border-blue-900 flex flex-col gap-2">
              <label className="text-[10px] font-semibold text-blue-800 dark:text-blue-300">
                Bookmark Name:
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="e.g. Subproceso Inspección Aduanera"
                  value={newBookmarkName}
                  onChange={(e) => setNewBookmarkName(e.target.value)}
                  className="flex-1 px-2 py-1 text-xs bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded text-gray-800 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={!newBookmarkName.trim()}
                  className="px-2 py-1 bg-blue-600 text-white text-xs rounded hover:bg-blue-700 disabled:opacity-50 font-medium"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => { setIsAdding(false); setNewBookmarkName(''); }}
                  className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          {/* Search if more than 3 bookmarks */}
          {bookmarks.filter(b => b.type === type).length > 3 && (
            <div className="p-2 border-b border-gray-100 dark:border-gray-700">
              <div className="relative">
                <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Filter bookmarks..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-6 pr-2 py-0.5 text-xs bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded text-gray-800 dark:text-gray-200 placeholder-gray-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Bookmarks List */}
          <div className="max-h-60 overflow-y-auto p-1.5 divide-y divide-gray-100 dark:divide-gray-750">
            {filteredBookmarks.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">
                <Bookmark className="w-6 h-6 mx-auto mb-1.5 opacity-40 text-gray-400" />
                <p>No viewpoints saved for {type.toUpperCase()}.</p>
                <p className="text-[10px] mt-0.5">Click &ldquo;Save View&rdquo; to capture current zoom & pan.</p>
              </div>
            ) : (
              filteredBookmarks.map((bookmark) => (
                <div
                  key={bookmark.id}
                  className="group flex items-center justify-between p-2 hover:bg-gray-50 dark:hover:bg-gray-700/60 rounded-lg transition-colors cursor-pointer"
                  onClick={() => handleSelectBookmark(bookmark)}
                >
                  <div className="flex items-center gap-2 overflow-hidden flex-1">
                    <div className="p-1 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0">
                      <Camera className="w-3.5 h-3.5" />
                    </div>
                    <div className="truncate flex-1">
                      <p className="text-xs font-medium text-gray-800 dark:text-gray-200 truncate">
                        {bookmark.name}
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-gray-400 dark:text-gray-500 font-mono">
                        <span>Zoom {Math.round((bookmark.zoom || 1) * 100)}%</span>
                        {bookmark.viewbox && (
                          <span>&bull; Box: {Math.round(bookmark.viewbox.width)}x{Math.round(bookmark.viewbox.height)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    {lastRestoredId === bookmark.id && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 font-semibold">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCameraBookmark(bookmark.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 rounded transition-opacity"
                      title="Delete bookmark"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Quick Footer hint */}
          <div className="px-3 py-1.5 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 text-[10px] text-gray-400 flex items-center justify-between">
            <span>Tip: Select to focus viewport immediately</span>
            <span className="font-mono">Shift+1 (Fit Sel)</span>
          </div>
        </div>
      )}
    </div>
  );
}
