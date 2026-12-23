import { Comment } from '../../lib/storage';
import React, { useState, useEffect } from 'react';
import { X, MessageSquare, Send } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';

interface Props {
  modelType: string;
  element: { id: string; type: string; name: string } | null;
  isOpen: boolean;
  onClose: () => void;
  onCommentAdded: () => void;
}

export default function CommentsDrawer({ modelType, element, isOpen, onClose, onCommentAdded }: Props) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newText, setNewText] = useState('');
  const user = { name: "Admin", role: "Admin" }; const permissions = { canComment: true, canApprove: true };

  useEffect(() => {
    if (isOpen) {
      const id = element ? element.id : 'global';
      setComments(useWorkspaceStore.getState().comments[modelType]?.[id] || []);
    } else {
      setComments([]);
    }
  }, [element, isOpen, modelType]);

  const handleAdd = () => {
    if (!newText.trim() || !permissions?.canComment) return;
    const targetId = element ? element.id : 'global';
    const newComment = useWorkspaceStore.getState().addComment(modelType as any, targetId, user.name, newText.trim());
        setNewText('');
    setComments(useWorkspaceStore.getState().comments[modelType]?.[targetId] || []);
    onCommentAdded();
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAdd();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="absolute right-0 top-0 bottom-0 w-80 bg-white shadow-2xl border-l border-gray-200 flex flex-col z-40 transform transition-transform">
      <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-yellow-50 flex-shrink-0">
         <div className="flex items-center space-x-2">
           <MessageSquare className="w-4 h-4 text-yellow-600" />
           <h3 className="text-sm font-bold text-gray-800">Comment Thread</h3>
         </div>
         <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
           <X className="w-4 h-4" />
         </button>
      </div>
      
      <div className="flex-1 p-4 overflow-y-auto flex flex-col bg-gray-50/50">
        <div className="mb-4 pb-3 border-b border-gray-100">
          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">
            {element ? 'Selected Element' : 'General Discussion'}
          </div>
          {element ? (
            <>
              <div className="text-sm font-mono bg-gray-100 text-gray-700 p-1.5 rounded truncate" title={element.id}>{element.id}</div>
              {element.name && <div className="text-sm font-medium text-gray-800 mt-1">{element.name}</div>}
            </>
          ) : (
            <div className="text-sm text-gray-600 mt-1">Discuss the overall model logic and proposed changes.</div>
          )}
        </div>
        
        <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-1">
           {comments.length === 0 ? (
             <div className="text-center text-gray-400 italic text-sm py-8">
               No comments here yet.
             </div>
           ) : (
             comments.map(c => (
               <div key={c.id} className="bg-white p-3 rounded-lg shadow-sm border border-yellow-100 relative">
                  <div className="absolute top-0 left-0 w-1 h-full bg-yellow-400 rounded-l-lg"></div>
                  <div className="flex justify-between items-baseline mb-1">
                    <span className="font-semibold text-xs text-gray-800">{c.author}</span>
                    <span className="text-[10px] text-gray-400">{new Date(c.timestamp).toLocaleDateString()} {new Date(c.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                  </div>
                  <div className="text-sm text-gray-700 whitespace-pre-wrap">{c.text}</div>
               </div>
             ))
           )}
        </div>
        
        {permissions?.canComment ? (
          <div className="mt-auto">
            <div className="relative">
              <textarea
                value={newText}
                onChange={e => setNewText(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder="Leave a comment..."
                className="w-full border border-yellow-300 bg-yellow-50/30 rounded-lg p-3 pr-10 text-sm focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 outline-none resize-none h-24"
              />
              <button 
                onClick={handleAdd}
                disabled={!newText.trim()}
                className="absolute bottom-3 right-3 text-yellow-600 hover:text-yellow-700 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[10px] text-gray-400 mt-1 text-center">Press Enter to post, Shift+Enter for new line</div>
          </div>
        ) : (
          <div className="mt-auto text-center text-xs text-gray-500 italic bg-gray-100 p-2 rounded">
            Your current role does not permit adding comments.
          </div>
        )}
      </div>
    </div>
  );
}
