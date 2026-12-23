import React, { useEffect, useRef, useState } from 'react';
import { X, Play, RefreshCw, CheckCircle2, AlertCircle, Copy, Check } from 'lucide-react';
import { customFormFieldsModule } from '../forms/custom-form-fields/WeightWithUnit';

interface FormPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  schema: any;
}

export default function FormPreviewModal({ isOpen, onClose, schema }: FormPreviewModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const formInstanceRef = useRef<any>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [submittedData, setSubmittedData] = useState<Record<string, any> | null>(null);
  const [isValid, setIsValid] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !containerRef.current || !schema) return;

    let isMounted = true;

    const initViewer = async () => {
      try {
        const formJsViewer = await import('@bpmn-io/form-js-viewer');
        if (!isMounted || !containerRef.current) return;

        // Clean container
        containerRef.current.innerHTML = '';

        const form = new formJsViewer.Form({
          container: containerRef.current,
          additionalModules: [customFormFieldsModule]
        });

        formInstanceRef.current = form;

        await form.importSchema(schema);

        // Listen for form changes
        form.on('changed', (event: any) => {
          if (!isMounted) return;
          const currentData = form._getState ? form._getState().data : (event.data || {});
          setFormData({ ...currentData });
          
          if (form._getState) {
            const state = form._getState();
            const hasErrors = state.errors && Object.keys(state.errors).length > 0;
            setIsValid(!hasErrors);
          }
        });

        // Listen for submit
        form.on('submit', (event: any) => {
          if (!isMounted) return;
          setSubmittedData(event.data);
        });

      } catch (err) {
        console.error('Failed to initialize form preview', err);
      }
    };

    initViewer();

    return () => {
      isMounted = false;
      if (formInstanceRef.current) {
        try {
          formInstanceRef.current.destroy();
        } catch (e) {}
        formInstanceRef.current = null;
      }
    };
  }, [isOpen, schema]);

  if (!isOpen) return null;

  const handleReset = () => {
    if (formInstanceRef.current && schema) {
      formInstanceRef.current.reset();
      setSubmittedData(null);
      setFormData({});
    }
  };

  const handleCopyPayload = () => {
    const dataToCopy = submittedData || formData;
    navigator.clipboard.writeText(JSON.stringify(dataToCopy, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[120] p-4 animate-fade-in">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-5xl border border-gray-200 dark:border-gray-800 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/70 dark:bg-gray-800/70">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-orange-100 dark:bg-orange-900/40 rounded-lg text-orange-600 dark:text-orange-400">
              <Play className="w-5 h-5 fill-current" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-gray-900 dark:text-white">Interactive Form Simulator & Tester</h3>
                <span className="text-[11px] font-semibold bg-orange-100 dark:bg-orange-900/60 text-orange-700 dark:text-orange-300 px-2 py-0.5 rounded-full">
                  Custom Components Enabled
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Live preview with custom 'Weight with Unit' component and real-time payload inspection.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReset}
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              title="Reset Form"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body: Split View (Form on Left, Live Data on Right) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-gray-50/40 dark:bg-gray-950">
          {/* Form Render Area */}
          <div className="flex-1 p-6 overflow-y-auto bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800">
            <div className="max-w-xl mx-auto">
              <div ref={containerRef} className="form-container" />
            </div>
          </div>

          {/* Live Data Inspector */}
          <div className="w-full md:w-96 p-4 flex flex-col bg-gray-50 dark:bg-gray-900 overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                  {submittedData ? 'Submitted Payload' : 'Live Form State'}
                </span>
                {isValid ? (
                  <span className="flex items-center gap-1 text-[10px] text-green-600 dark:text-green-400 font-medium">
                    <CheckCircle2 className="w-3 h-3" /> Valid
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                    <AlertCircle className="w-3 h-3" /> Incomplete
                  </span>
                )}
              </div>
              <button
                onClick={handleCopyPayload}
                className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-medium transition-colors"
                title="Copy JSON Payload"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            {/* JSON Code Viewer */}
            <div className="flex-1 bg-gray-900 text-gray-100 p-3 rounded-lg font-mono text-xs overflow-auto border border-gray-800 shadow-inner">
              <pre className="whitespace-pre-wrap break-all">
                {JSON.stringify(submittedData || formData, null, 2)}
              </pre>
            </div>

            {/* Custom component info box */}
            <div className="mt-3 p-2.5 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/60 rounded-md text-[11px] text-orange-800 dark:text-orange-300 space-y-1">
              <p className="font-semibold">💡 Custom Component Features:</p>
              <ul className="list-disc pl-4 space-y-0.5 text-orange-700 dark:text-orange-400">
                <li>Combined numeric weight input + unit select (KG, LBS, MT)</li>
                <li>Serialized payload: <code className="font-mono text-[10px]">{`{ value: number, unit: string }`}</code></li>
                <li>Fully reactive to form validation, min/max rules & required flags</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
