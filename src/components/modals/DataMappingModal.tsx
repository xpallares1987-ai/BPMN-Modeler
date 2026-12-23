import React, { useState, useEffect } from 'react';
import { X, ArrowRight, Save, Link as LinkIcon } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';

interface DataMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  templateData: string;
  templateName: string;
  onApply: (mappedData: string) => void;
}

function extractBpmnVariables(xml: string): string[] {
  const vars = new Set<string>();
  const regex = /[\$#]\{([a-zA-Z0-9_]+)\}/g;
  let match;
  while ((match = regex.exec(xml)) !== null) {
    vars.add(match[1]);
  }
  
  const formFieldRegex = /formField\s+id="([a-zA-Z0-9_]+)"/g;
  while ((match = formFieldRegex.exec(xml)) !== null) {
    vars.add(match[1]);
  }
  
  const paramRegex = /<camunda:(?:input|output)Parameter\s+name="([a-zA-Z0-9_]+)"/g;
  while ((match = paramRegex.exec(xml)) !== null) {
     vars.add(match[1]);
  }

  const resultVarRegex = /resultVariable="([a-zA-Z0-9_]+)"/g;
  while ((match = resultVarRegex.exec(xml)) !== null) {
     vars.add(match[1]);
  }

  return Array.from(vars);
}

function applyMapping(xml: string, mapping: Record<string, string>): string {
  let mappedXml = xml;
  for (const [oldVar, newVar] of Object.entries(mapping)) {
     if (!newVar || oldVar === newVar) continue;
     
     // Expressions
     mappedXml = mappedXml.replace(new RegExp(`\\$\\{${oldVar}\\}`, 'g'), `\$\{${newVar}\}`);
     mappedXml = mappedXml.replace(new RegExp(`\\#\\{${oldVar}\\}`, 'g'), `#\{${newVar}\}`);
     
     // XML attributes
     mappedXml = mappedXml.replace(new RegExp(`formField(\\s+)id="${oldVar}"`, 'g'), `formField$1id="${newVar}"`);
     mappedXml = mappedXml.replace(new RegExp(`<camunda:(input|output)Parameter(\\s+)name="${oldVar}"`, 'g'), `<camunda:$1Parameter$2name="${newVar}"`);
     mappedXml = mappedXml.replace(new RegExp(`resultVariable="${oldVar}"`, 'g'), `resultVariable="${newVar}"`);
     mappedXml = mappedXml.replace(new RegExp(`camunda:assignee="${oldVar}"`, 'g'), `camunda:assignee="${newVar}"`);
  }
  return mappedXml;
}

export default function DataMappingModal({ isOpen, onClose, templateData, templateName, onApply }: DataMappingModalProps) {
  const [templateVars, setTemplateVars] = useState<string[]>([]);
  const [formFields, setFormFields] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen && templateData) {
      const vars = extractBpmnVariables(templateData);
      setTemplateVars(vars);
      
      const initialMapping: Record<string, string> = {};
      vars.forEach(v => { initialMapping[v] = ''; }); // default empty (no mapping)
      setMapping(initialMapping);
      
      // Extract form fields
      const formStr = useWorkspaceStore.getState().formVersions[0]?.data;
      if (formStr) {
        try {
          const parsed = JSON.parse(formStr);
          const keys = new Set<string>();
          const scan = (obj: any) => {
            if (obj && typeof obj === 'object') {
              if (obj.key && typeof obj.key === 'string') {
                keys.add(obj.key);
              }
              for (const k in obj) {
                scan(obj[k]);
              }
            }
          };
          scan(parsed);
          const fields = Array.from(keys);
          setFormFields(fields);

          // Auto-map where possible (exact match)
          const autoMap: Record<string, string> = {};
          vars.forEach(v => {
            if (fields.includes(v)) autoMap[v] = v;
            else autoMap[v] = '';
          });
          setMapping(autoMap);

        } catch(e) {}
      }
    }
  }, [isOpen, templateData]);

  if (!isOpen) return null;

  const handleApply = () => {
    const result = applyMapping(templateData, mapping);
    onApply(result);
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[100] animate-fade-in px-4">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-2xl border border-gray-200 dark:border-gray-800 flex flex-col max-h-[85vh]">
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800/50 rounded-t-xl">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 rounded-lg">
              <LinkIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Data Mapping</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">Map variables from <span className="font-semibold text-gray-700 dark:text-gray-300">"{templateName}"</span> to existing Form Data.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-gray-900">
          {templateVars.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-12 h-12 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mb-4">
                <LinkIcon className="w-6 h-6 text-gray-400" />
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 font-medium mb-1">No Variables Found</p>
              <p className="text-xs text-gray-500 dark:text-gray-500 max-w-sm">This template does not contain any variables or data references that need mapping.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-12 gap-4 pb-2 border-b border-gray-100 dark:border-gray-800 px-2">
                <div className="col-span-5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Template Variable</div>
                <div className="col-span-2 flex justify-center"><ArrowRight className="w-4 h-4 text-gray-300 dark:text-gray-600" /></div>
                <div className="col-span-5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Target Form Field</div>
              </div>

              {templateVars.map(v => (
                <div key={v} className="grid grid-cols-12 gap-4 items-center bg-gray-50 dark:bg-gray-800/40 p-3 rounded-lg border border-gray-100 dark:border-gray-800 transition-colors hover:border-indigo-200 dark:hover:border-indigo-800">
                  <div className="col-span-5">
                    <code className="text-sm font-mono text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-1 rounded">{v}</code>
                  </div>
                  <div className="col-span-2 flex justify-center text-gray-400">
                    <ArrowRight className="w-4 h-4" />
                  </div>
                  <div className="col-span-5">
                    <select 
                      value={mapping[v] || ''}
                      onChange={(e) => setMapping({ ...mapping, [v]: e.target.value })}
                      className="w-full text-sm border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-md shadow-sm focus:border-indigo-500 focus:ring-indigo-500 py-2 pl-3 pr-8"
                    >
                      <option value="" className="italic text-gray-500">-- Keep original ("{v}") --</option>
                      {formFields.map(f => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex justify-end space-x-3 rounded-b-xl">
          <button 
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={handleApply}
            className="flex items-center px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-transparent rounded-lg shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors"
          >
            <Save className="w-4 h-4 mr-2" />
            Apply & Merge
          </button>
        </div>
      </div>
    </div>
  );
}
