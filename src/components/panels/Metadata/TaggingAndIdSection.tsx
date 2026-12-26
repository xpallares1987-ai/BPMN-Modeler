import React, { useCallback, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Tag, Tags, Plus, Puzzle, Hash, Copy, Check } from 'lucide-react';
import { useWorkspaceStore, type WorkspaceState } from '../../../store/workspaceStore';
import { createSecureToken } from '../../../lib/idUtils';

const EMPTY_TAGS: string[] = [];

interface TaggingAndIdSectionProps {
  activeTab: string;
}

export default function TaggingAndIdSection({ activeTab }: TaggingAndIdSectionProps) {
  const selectActiveTags = useCallback(
    (state: WorkspaceState) => state.diagramTags?.[activeTab] ?? EMPTY_TAGS,
    [activeTab]
  );
  const activeTags = useWorkspaceStore(selectActiveTags);
  const { addDiagramTag, removeDiagramTag, applyBatchTag, plugins } = useWorkspaceStore(
    useShallow((state) => ({
      addDiagramTag: state.addDiagramTag,
      removeDiagramTag: state.removeDiagramTag,
      applyBatchTag: state.applyBatchTag,
      plugins: state.plugins,
    }))
  );

  const [newTag, setNewTag] = useState('');
  const [batchTag, setBatchTag] = useState('');
  const [generatedId, setGeneratedId] = useState('');
  const [copied, setCopied] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, any>>({
    imoNumber: 'IMO 9811000',
    portOfLoading: 'USLAX',
    portOfDischarge: 'NLRTM',
    reeferTemp: '-18',
  });

  const customFields = useMemo(() => {
    const activePropertyPlugins = plugins.filter((p) => p.enabled && p.type === 'properties-panel');
    const fields: { key: string; label: string; type?: string; placeholder?: string; pluginName: string }[] = [];
    activePropertyPlugins.forEach((plugin) => {
      try {
        const parsed = JSON.parse(plugin.code);
        if (Array.isArray(parsed.customFields)) {
          parsed.customFields.forEach((f: any) => {
            fields.push({ ...f, pluginName: plugin.name });
          });
        }
      } catch {
        // ignore invalid plugin definitions
      }
    });
    return fields;
  }, [plugins]);

  const generateId = () => {
    const prefix = activeTab === 'bpmn' ? 'Activity_' : activeTab === 'dmn' ? 'Decision_' : 'Field_';
    const randomChars = createSecureToken(7);
    setGeneratedId(`${prefix}${randomChars}`);
    setCopied(false);
  };

  const copyToClipboard = () => {
    if (!generatedId) return;
    navigator.clipboard.writeText(generatedId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {/* Resource Tagging */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center mb-3">
          <Tag className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
          <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200">Resource Tags</h3>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          {activeTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
            >
              {tag}
              <button
                onClick={() => removeDiagramTag(activeTab, tag)}
                className="ml-1 text-blue-400 hover:text-blue-600 dark:hover:text-blue-200 focus:outline-none"
              >
                &times;
              </button>
            </span>
          ))}
          {activeTags.length === 0 && (
            <span className="text-xs text-gray-400 italic">No tags added.</span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newTag.trim()) {
              addDiagramTag(activeTab, newTag.trim());
              setNewTag('');
            }
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            placeholder="e.g. Global, Urgent..."
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            className="flex-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded px-2.5 py-1.5 text-xs text-gray-800 dark:text-gray-200 outline-none focus:border-blue-400 dark:focus:border-blue-500 focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 transition-shadow"
          />
          <button
            type="submit"
            disabled={!newTag.trim()}
            className="p-1.5 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-2 flex gap-1.5">
          {['Global', 'Regional', 'Urgent'].map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => addDiagramTag(activeTab, suggestion)}
              className="text-[10px] px-1.5 py-0.5 rounded border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:border-gray-400 dark:hover:border-gray-500 transition-colors"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      </div>

      {/* Batch Resource Tagging */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-2 flex items-center">
          <Tags className="w-3.5 h-3.5 mr-1.5 text-purple-500" />
          Batch Element Tagging
        </h3>
        <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-relaxed">
          Apply resource tags (e.g. HR, System) to multiple selected elements at once.
        </p>
        <div className="flex space-x-2">
          <input
            type="text"
            placeholder="Tag name..."
            value={batchTag}
            onChange={(e) => setBatchTag(e.target.value)}
            className="flex-1 px-2.5 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs text-gray-700 dark:text-gray-200 focus:outline-none focus:border-purple-400 dark:focus:border-purple-500 transition-shadow"
          />
          <button
            onClick={() => {
              if (batchTag.trim()) {
                applyBatchTag(activeTab, batchTag.trim());
                setBatchTag('');
              }
            }}
            disabled={!batchTag.trim()}
            className="flex-shrink-0 bg-purple-50 dark:bg-purple-900/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-3 py-1.5 rounded text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Apply
          </button>
        </div>
      </div>

      {/* Injected Plugin Custom Properties */}
      {customFields.length > 0 && (
        <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
              <Puzzle className="w-3.5 h-3.5 text-indigo-500" />
              <span>Extension Properties</span>
            </h3>
            <span className="text-[9px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded font-bold border border-indigo-200 dark:border-indigo-800">
              {customFields.length} fields
            </span>
          </div>

          <div className="space-y-2.5">
            {customFields.map((field) => (
              <div key={field.key}>
                <label className="block text-[10px] font-medium text-gray-600 dark:text-gray-400 mb-0.5">
                  {field.label}
                </label>
                <input
                  type={field.type === 'number' ? 'number' : 'text'}
                  placeholder={field.placeholder || ''}
                  value={customValues[field.key] || ''}
                  onChange={(e) => setCustomValues({ ...customValues, [field.key]: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-gray-200 dark:border-gray-700 rounded text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generate ID Helper */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-2 flex items-center">
          <Hash className="w-3.5 h-3.5 mr-1 text-gray-500" />
          Generate ID Helper
        </h3>
        <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-2 leading-relaxed">
          Create unique, standards-compliant IDs for selected model elements to avoid naming conflicts.
        </p>
        <div className="flex space-x-2">
          <button
            onClick={generateId}
            className="flex-shrink-0 bg-blue-50 dark:bg-blue-900/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded text-xs font-medium transition-colors"
          >
            Generate
          </button>
          <div className="flex-1 relative flex items-center">
            <input
              type="text"
              readOnly
              value={generatedId}
              placeholder="Click Generate..."
              className="w-full pl-2 pr-8 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs font-mono text-gray-700 dark:text-gray-200 focus:outline-none"
            />
            {generatedId && (
              <button
                onClick={copyToClipboard}
                className="absolute right-1.5 p-1 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                title="Copy ID to clipboard"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
