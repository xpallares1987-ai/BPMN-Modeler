import React, { useState, useEffect } from 'react';
import { Library, X, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { Template } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { EXAMPLES } from '../../data/schemas';
import DataMappingModal from '../modals/DataMappingModal';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import {
  isSafeRasterDataUrl,
  sanitizeSvgMarkup,
  sanitizeUploadedFormJson,
  sanitizeUploadedXml,
  validateUploadFileSize,
} from '../../lib/uploadSanitizer';

interface Props {
  type: 'bpmn' | 'dmn' | 'form';
  isOpen: boolean;
  canEdit: boolean;
  onClose: () => void;
  onLoadTemplate: (data: string, mode: 'replace' | 'merge') => void;
  onSaveCurrent: () => Promise<{ data: string, svg?: string } | undefined>;
}

export default function TemplatesDrawer({ type, isOpen, canEdit, onClose, onLoadTemplate, onSaveCurrent }: Props) {
  const user = { name: "Admin", role: "Admin" };
  const [templates, setTemplates] = useState<Template[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [newName, setNewName] = useState('');
  
  const templateIdsStr = templates.map(t => t.id).join(',');
  const payloads = useLiveQuery(
    () => {
      if (!templateIdsStr) return [];
      const ids = templateIdsStr.split(',');
      return db.payloads.where('id').anyOf(ids).toArray();
    },
    [templateIdsStr]
  ) || [];

  const payloadMap = new Map(payloads.map(p => [p.id, p]));
  const richTemplates = templates.map(t => {
    const payload = payloadMap.get(t.id);
    return { ...t, data: t.data || payload?.data, svg: t.svg || payload?.svg };
  });
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [templateToMap, setTemplateToMap] = useState<any>(null);

  const handleMergeClick = (template: any) => {
    if (type === "dmn" || type === "form") {
      onLoadTemplate(template.data, "merge");
    } else {
      setTemplateToMap(template);
      setMappingModalOpen(true);
    }
  };

  const handleApplyMapping = (mapping: any) => {
    setMappingModalOpen(false);
    onLoadTemplate(templateToMap.data, "merge");
  };

  const [newDesc, setNewDesc] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; message: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setNotice(null);
      setConfirmDeleteId(null);
      loadTemplates();
    }
  }, [isOpen, type]);

  const loadTemplates = () => {
    setTemplates(useWorkspaceStore.getState().templates.filter(t => t.type === type));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);

    const sizeCheck = validateUploadFileSize(file);
    if (!sizeCheck.ok) {
      setNotice({ kind: 'error', message: sizeCheck.error || 'File exceeds size limit.' });
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const raw = ev.target?.result as string;
        let sanitizedPayload: string | undefined;

        if (type === 'form') {
          const res = sanitizeUploadedFormJson(raw);
          if (!res.ok || !res.sanitizedJson) {
            setNotice({ kind: 'error', message: res.error || 'Invalid form stencil JSON.' });
            return;
          }
          sanitizedPayload = res.sanitizedJson;
        } else {
          const res = sanitizeUploadedXml(raw, type);
          if (!res.ok || !res.sanitized) {
            setNotice({ kind: 'error', message: res.error || `Invalid ${type.toUpperCase()} stencil XML.` });
            return;
          }
          sanitizedPayload = res.sanitized;
        }

        useWorkspaceStore
          .getState()
          .saveTemplate(
            type,
            file.name.replace(/\.[^/.]+$/, ''),
            'Uploaded custom stencil',
            sanitizedPayload,
            user?.name || 'Local User'
          );
        setNotice({ kind: 'info', message: `Imported "${file.name}" safely.` });
        loadTemplates();
      } catch (err) {
        console.error(err);
        setNotice({ kind: 'error', message: 'Failed to import stencil file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCurrent = async () => {
    setNotice(null);
    if (!newName.trim()) {
      setNotice({ kind: 'error', message: 'Please enter a template name.' });
      return;
    }
    try {
      const result = await onSaveCurrent();
      if (!result) return;
      const safeSvg = result.svg
        ? isSafeRasterDataUrl(result.svg)
          ? result.svg
          : sanitizeSvgMarkup(result.svg) || undefined
        : undefined;
      useWorkspaceStore.getState().saveTemplate(type, newName.trim(), newDesc.trim(), result.data, user?.name || 'Current User', isPublishing, '1.0.0', safeSvg);
      setNewName('');
      setNewDesc('');
      setIsPublishing(false);
      setIsSaving(false);
      loadTemplates();
    } catch (e) {
      console.error(e);
      setNotice({ kind: 'error', message: 'Failed to save template.' });
    }
  };

  const handleConfirmDelete = (id: string) => {
    useWorkspaceStore.getState().deleteTemplate(id);
    setConfirmDeleteId(null);
    loadTemplates();
  };

  if (!isOpen) return null;

  const defaultExamples = EXAMPLES[type] || [];

  return (
    <div className="absolute left-0 top-0 bottom-0 w-80 bg-white shadow-xl border-r border-gray-200 flex flex-col z-30 transform transition-transform">
      <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-gray-50 flex-shrink-0">
        <div className="flex items-center space-x-2">
          <Library className="w-4 h-4 text-blue-600" />
          <h3 className="text-sm font-bold text-gray-800">Templates Library</h3>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {notice && (
          <div
            role="status"
            className={`px-3 py-2 rounded-lg text-xs border flex items-start justify-between gap-2 ${
              notice.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-current opacity-60 hover:opacity-100"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {canEdit && (
          <div className="bg-blue-50/50 p-3 rounded-lg border border-blue-100">
            {!isSaving ? (
              <button 
                onClick={() => setIsSaving(true)}
                className="w-full flex items-center justify-center space-x-2 py-2 bg-white border border-blue-200 text-blue-700 rounded text-sm font-medium hover:bg-blue-50 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Save Current as Template</span>
              </button>
            ) : (
              <div className="space-y-3">
                <input 
                  type="text" 
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Template Name..." 
                  className="w-full text-sm border border-gray-300 rounded px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                
                <textarea 
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Description (optional)" 
                  className="w-full text-xs border border-gray-300 rounded px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none h-16"
                />
                <label className="flex items-center space-x-2 text-xs text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={isPublishing} onChange={e => setIsPublishing(e.target.checked)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                  <span>Publish to Global Marketplace</span>
                </label>

                <div className="flex space-x-2">
                  <button 
                    onClick={handleSaveCurrent}
                    className="flex-1 py-1.5 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 transition-colors"
                  >
                    Save
                  </button>
                  <button 
                    onClick={() => setIsSaving(false)}
                    className="flex-1 py-1.5 bg-white border border-gray-300 text-gray-700 rounded text-xs font-semibold hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <div className="flex justify-between items-center mb-3">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Custom Templates</h4>
            {canEdit && (
              <>
                <input type="file" accept=".xml,.bpmn,.dmn,.json" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                <button onClick={() => fileInputRef.current?.click()} className="text-blue-600 hover:text-blue-800 text-[10px] font-bold uppercase tracking-wider transition-colors">
                  + Upload Stencil
                </button>
              </>
            )}
          </div>
          {richTemplates.length === 0 ? (
            <p className="text-xs text-gray-500 italic">No custom templates saved yet.</p>
          ) : (
            <div className="space-y-2">
              {richTemplates.map(t => {
                const isRasterPreview = isSafeRasterDataUrl(t.svg);
                const sanitizedInlineSvg = !isRasterPreview && t.svg ? sanitizeSvgMarkup(t.svg) : '';
                return (
                <div key={t.id} className="group p-3 bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:shadow-sm transition-all">
                  <div className="flex justify-between items-start mb-1 gap-2">
                    <h5 className="font-semibold text-gray-800 text-sm truncate pr-2">{t.name}</h5>
                    {canEdit && (
                      confirmDeleteId === t.id ? (
                        <div className="flex items-center space-x-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(t.id)}
                            className="px-1.5 py-0.5 text-[10px] font-semibold bg-red-600 text-white rounded hover:bg-red-700"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 text-[10px] font-medium bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(t.id)}
                          className="text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          aria-label={`Delete ${t.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </div>
                  {(isRasterPreview || sanitizedInlineSvg) && (
                    <div className="w-full h-24 mb-2 bg-gray-50 border border-gray-100 rounded overflow-hidden flex items-center justify-center p-1">
                      {isRasterPreview ? (
                        <img src={t.svg} alt={t.name} className="w-full h-full object-contain" />
                      ) : (
                        <div dangerouslySetInnerHTML={{ __html: sanitizedInlineSvg }} className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain" />
                      )}
                    </div>
                  )}
                  {t.description && <p className="text-xs text-gray-500 line-clamp-2 mb-2">{t.description}</p>}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => t.data && onLoadTemplate(t.data, 'replace')}
                      disabled={!t.data}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-gray-50 border border-gray-200 text-gray-700 rounded text-[10px] font-medium hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                      title="Replace current model"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Replace</span>
                    </button>
                    <button 
                      onClick={() => t.data && handleMergeClick(t)}
                    disabled={!t.data}
                    className="flex items-center justify-center space-x-1 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded text-[10px] font-medium hover:bg-blue-100 transition-colors"
                    title="Merge into current model"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Merge</span>
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">System Patterns</h4>
          <div className="space-y-2">
            {defaultExamples.map((ex: any) => (
              <div key={ex.id} className="p-3 bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:shadow-sm transition-all">
                <h5 className="font-semibold text-gray-800 text-sm mb-2">{ex.name}</h5>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button 
                    onClick={() => onLoadTemplate(ex.data, 'replace')}
                    className="flex items-center justify-center space-x-1 py-1.5 bg-gray-50 border border-gray-200 text-gray-700 rounded text-[10px] font-medium hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                    title="Replace current model"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Replace</span>
                  </button>
                  <button 
                    onClick={() => onLoadTemplate(ex.data, 'merge')}
                    className="flex items-center justify-center space-x-1 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded text-[10px] font-medium hover:bg-blue-100 transition-colors"
                    title="Merge into current model"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Merge</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      
        {mappingModalOpen && templateToMap && (
          <DataMappingModal
            isOpen={mappingModalOpen}
            onClose={() => setMappingModalOpen(false)}
            templateData={templateToMap.data}
            templateName={templateToMap.name}
            onApply={handleApplyMapping}
          />
        )}
      </div>
    </div>
  );
}
