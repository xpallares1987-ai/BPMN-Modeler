import React from 'react';
import { X, FileText, Download } from 'lucide-react';
import Markdown from 'react-markdown';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  markdown: string;
  isLoading: boolean;
}

export default function DocumentationModal({ isOpen, onClose, markdown, isLoading }: Props) {
  if (!isOpen) return null;

  const handleDownload = () => {
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Process_Documentation.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white dark:bg-gray-900 w-full max-w-4xl max-h-[90vh] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="h-16 px-6 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-white dark:bg-gray-900 flex-shrink-0">
          <div className="flex items-center gap-3">
             <div className="p-2 bg-emerald-100 dark:bg-emerald-900/40 rounded-lg text-emerald-600 dark:text-emerald-400">
                <FileText className="w-5 h-5" />
             </div>
             <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Process Documentation</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isLoading && markdown && (
              <button 
                onClick={handleDownload}
                className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded transition-colors text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                Download MD
              </button>
            )}
            <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors text-gray-500 hover:text-gray-900 dark:hover:text-gray-100">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-6 lg:p-8 bg-gray-50 dark:bg-gray-950">
          {isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center space-y-4">
               <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin"></div>
               <p className="text-gray-500 dark:text-gray-400 font-medium animate-pulse">AI is analyzing the workflow structure...</p>
            </div>
          ) : (
            <div className="prose prose-emerald max-w-none dark:prose-invert">
              <div className="markdown-body">
                <Markdown>{markdown}</Markdown>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
