import React, { useEffect, useState } from 'react';
import {
  Archive,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileCode,
  Table,
  FileJson,
  Users,
  FileText,
  ChevronDown,
  ChevronRight,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import {
  BundleImportResult,
  BundlePreviewResult,
  BundleRestoreSelection,
  importVersionBundleZip,
  inspectVersionBundleZip,
} from '../../lib/bundleImport';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import { useWorkspaceStore } from '../../store/workspaceStore';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900';

type LayerKey = keyof BundleRestoreSelection;

const LAYER_META: {
  key: LayerKey;
  label: string;
  defaultDesc: string;
  accent: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'bpmn',
    label: 'BPMN Process Workflow',
    defaultDesc: 'Process diagram XML and layout coordinates',
    accent: 'text-blue-600 dark:text-blue-400',
    Icon: FileCode,
  },
  {
    key: 'dmn',
    label: 'DMN Decision Tables & DRD',
    defaultDesc: 'Decision requirements diagram and rule tables',
    accent: 'text-emerald-600 dark:text-emerald-400',
    Icon: Table,
  },
  {
    key: 'form',
    label: 'Form JSON Schema',
    defaultDesc: 'Interactive intake fields and validation rules',
    accent: 'text-indigo-600 dark:text-indigo-400',
    Icon: FileJson,
  },
  {
    key: 'resources',
    label: 'Resource Allocations',
    defaultDesc: 'Logistics roles, assets, and task assignments',
    accent: 'text-orange-600 dark:text-orange-400',
    Icon: Users,
  },
];

export default function ZipBundlePreviewModal() {
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [preview, setPreview] = useState<BundlePreviewResult | null>(null);
  const [selection, setSelection] = useState<BundleRestoreSelection>({
    bpmn: false,
    dmn: false,
    form: false,
    resources: false,
  });
  const [isRestoring, setIsRestoring] = useState(false);
  const [importResult, setImportResult] = useState<BundleImportResult | null>(null);
  const [showOtherFiles, setShowOtherFiles] = useState(false);
  const [createBackupSnapshots, setCreateBackupSnapshots] = useState(true);

  const unsavedChanges = useWorkspaceStore((state) => state.unsavedChanges);

  const closeModal = () => {
    if (isRestoring) return;
    setPendingFile(null);
    setPreview(null);
    setImportResult(null);
    setShowOtherFiles(false);
  };

  useEffect(() => {
    const handleOpen = async (e: Event) => {
      const file = (e as CustomEvent)?.detail?.file as File | undefined;
      if (!file) return;

      setPendingFile(file);
      setPreview(null);
      setImportResult(null);
      setShowOtherFiles(false);
      setIsInspecting(true);

      const inspected = await inspectVersionBundleZip(file);
      setPreview(inspected);
      setSelection({
        bpmn: inspected.layers.bpmn.available,
        dmn: inspected.layers.dmn.available,
        form: inspected.layers.form.available,
        resources: inspected.layers.resources.available,
      });
      setIsInspecting(false);
    };

    window.addEventListener('open-zip-bundle-preview', handleOpen);
    return () => window.removeEventListener('open-zip-bundle-preview', handleOpen);
  }, []);

  useEffect(() => {
    if (!pendingFile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRestoring) {
        closeModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingFile, isRestoring]);

  if (!pendingFile) return null;

  const availableKeys = preview
    ? LAYER_META.filter((m) => preview.layers[m.key].available).map((m) => m.key)
    : [];
  const selectedCount = availableKeys.filter((k) => selection[k]).length;

  const unsavedSelectedTabs = (['bpmn', 'dmn', 'form'] as const).filter(
    (tab) => selection[tab] && preview?.layers[tab].available && unsavedChanges?.[tab]
  );

  const toggleLayer = (key: LayerKey) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllAvailable = (checked: boolean) => {
    if (!preview) return;
    setSelection({
      bpmn: checked && preview.layers.bpmn.available,
      dmn: checked && preview.layers.dmn.available,
      form: checked && preview.layers.form.available,
      resources: checked && preview.layers.resources.available,
    });
  };

  const hasSelectedModelLayer =
    (selection.bpmn && Boolean(preview?.layers.bpmn.available)) ||
    (selection.dmn && Boolean(preview?.layers.dmn.available)) ||
    (selection.form && Boolean(preview?.layers.form.available));

  const handleConfirmRestore = async () => {
    if (!pendingFile || !preview?.ok || selectedCount === 0 || isRestoring) return;
    setIsRestoring(true);
    setImportResult(null);
    try {
      const result = await importVersionBundleZip(pendingFile, selection, {
        createBackupSnapshots: createBackupSnapshots && hasSelectedModelLayer,
      });
      setImportResult(result);
    } catch (err: any) {
      setImportResult({
        ok: false,
        restoredModels: [],
        backedUpModels: [],
        resourcesRestored: 0,
        assignmentsRestored: 0,
        warnings: [],
        error: err?.message || 'Unexpected error during ZIP bundle restore.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-gray-950/60 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="zip-bundle-preview-title"
    >
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden text-gray-900 dark:text-gray-100">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50/70 dark:bg-gray-900/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-orange-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Archive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="zip-bundle-preview-title"
                className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate"
              >
                Import &amp; Selective Bundle Restore
              </h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                {pendingFile.name} · {formatUploadBytes(pendingFile.size)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            disabled={isRestoring}
            className={`p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING}`}
            aria-label="Close bundle preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isInspecting ? (
            <div className="py-10 flex flex-col items-center justify-center text-gray-500 dark:text-gray-400 gap-2.5">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <p className="text-xs font-medium">Inspecting ZIP archive contents &amp; verifying safety limits...</p>
            </div>
          ) : preview && !preview.ok ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold">Cannot import this ZIP archive</p>
                <p>{preview.error}</p>
              </div>
            </div>
          ) : preview ? (
            <>
              {/* Manifest Metadata Summary */}
              {preview.manifest && (preview.manifest.projectName || preview.manifest.exportedAt) && (
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-gray-500 dark:text-gray-400">
                      Bundle Manifest
                    </div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">
                      {preview.manifest.projectName || 'Atlas-Logistics Workspace Bundle'}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-gray-500 dark:text-gray-400">
                    {preview.manifest.exportedAt && (
                      <div>Exported {new Date(preview.manifest.exportedAt).toLocaleString()}</div>
                    )}
                    <div>{preview.entryCount} archive file{preview.entryCount === 1 ? '' : 's'}</div>
                  </div>
                </div>
              )}

              {/* Selective Layer Checklist */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 dark:text-gray-200">
                    <Layers className="w-3.5 h-3.5 text-blue-500" />
                    <span>Select Layers to Restore ({selectedCount}/{availableKeys.length})</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setAllAvailable(true)}
                      disabled={isRestoring}
                      className={`text-blue-600 dark:text-blue-400 hover:underline font-medium ${FOCUS_RING} rounded px-1`}
                    >
                      Select All
                    </button>
                    <span className="text-gray-300 dark:text-gray-600">|</span>
                    <button
                      type="button"
                      onClick={() => setAllAvailable(false)}
                      disabled={isRestoring}
                      className={`text-gray-500 dark:text-gray-400 hover:underline font-medium ${FOCUS_RING} rounded px-1`}
                    >
                      None
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {LAYER_META.map(({ key, label, defaultDesc, accent, Icon }) => {
                    const info = preview.layers[key];
                    const isChecked = info.available && selection[key];
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                          !info.available
                            ? 'opacity-55 bg-gray-50/50 dark:bg-gray-900/40 border-gray-200/70 dark:border-gray-800 cursor-not-allowed'
                            : isChecked
                              ? 'bg-blue-50/50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800 cursor-pointer'
                              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!info.available || isRestoring}
                          onChange={() => toggleLayer(key)}
                          className={`mt-0.5 rounded border-gray-300 dark:border-gray-600 text-blue-600 ${FOCUS_RING}`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${info.available ? accent : 'text-gray-400'}`} />
                              <span className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                                {label}
                              </span>
                              {info.version && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                                  {info.version}
                                </span>
                              )}
                            </div>
                            {info.available && typeof info.sizeBytes === 'number' ? (
                              <span className="text-[10px] font-mono text-gray-500 dark:text-gray-400 shrink-0">
                                {formatUploadBytes(info.sizeBytes)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-gray-400 shrink-0">Not in bundle</span>
                            )}
                          </div>

                          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                            {info.available
                              ? info.title || info.fileName || defaultDesc
                              : defaultDesc}
                          </div>

                          {info.available && (info.fileName || info.detail) && (
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                              {info.fileName && <code className="font-mono">{info.fileName}</code>}
                              {info.detail && (
                                <>
                                  <span>·</span>
                                  <span>{info.detail}</span>
                                </>
                              )}
                            </div>
                          )}

                          {/* Structural Diff Preview vs Active Workspace */}
                          {info.available && info.diffSummary && (
                            <div className="mt-2 pt-2 border-t border-gray-200/70 dark:border-gray-700/60 flex flex-wrap items-center gap-1.5 text-[10px]">
                              {info.diffSummary.isIdentical ? (
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                  Matches active workspace (no changes)
                                </span>
                              ) : (
                                info.diffSummary.deltas.map((d) => {
                                  const sign = d.delta > 0 ? `+${d.delta}` : `${d.delta}`;
                                  const tone =
                                    d.delta > 0
                                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                                      : d.delta < 0
                                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                                        : 'bg-gray-100/80 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700';
                                  return (
                                    <span
                                      key={d.label}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono ${tone}`}
                                      title={`Current ${d.label}: ${d.current} -> Bundle ${d.label}: ${d.incoming}`}
                                    >
                                      <span>{d.label}:</span>
                                      <span>
                                        {d.current}→{d.incoming}
                                      </span>
                                      {d.delta !== 0 && <strong className="font-bold">({sign})</strong>}
                                    </span>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Pre-Restore Safety Snapshot Option */}
              {hasSelectedModelLayer && !importResult?.ok && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 cursor-pointer">
                  <input
                    id="zip-bundle-backup-checkbox"
                    type="checkbox"
                    checked={createBackupSnapshots}
                    disabled={isRestoring}
                    onChange={(e) => setCreateBackupSnapshots(e.target.checked)}
                    className={`mt-0.5 rounded border-emerald-400 dark:border-emerald-700 text-emerald-600 ${FOCUS_RING}`}
                  />
                  <div className="flex-1 text-[11px] leading-relaxed">
                    <div className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Save tagged safety snapshot before restoring</span>
                    </div>
                    <p className="text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                      Automatically pins a <span className="font-mono font-semibold">Pre-Restore Backup</span> snapshot of your current active canvas layers so you can roll back anytime.
                    </p>
                  </div>
                </label>
              )}

              {/* Unsaved changes advisory */}
              {unsavedSelectedTabs.length > 0 && !importResult?.ok && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 flex items-start gap-2 text-[11px]">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Active unsaved edits exist in{' '}
                    <strong>{unsavedSelectedTabs.map((t) => t.toUpperCase()).join(', ')}</strong>.{' '}
                    {createBackupSnapshots
                      ? 'A pinned Pre-Restore Backup will preserve them before applying the bundle.'
                      : 'Uncheck any layer above or enable safety backup if you want to preserve your current canvas.'}
                  </span>
                </div>
              )}

              {/* Preview warnings */}
              {preview.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                  {preview.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {/* Other non-model files in archive */}
              {preview.otherFiles.length > 0 && (
                <div className="border-t border-gray-100 dark:border-gray-800 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowOtherFiles((prev) => !prev)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 rounded px-1 py-0.5 ${FOCUS_RING}`}
                  >
                    {showOtherFiles ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    <FileText className="w-3 h-3" />
                    <span>Other archive files ({preview.otherFiles.length})</span>
                  </button>
                  {showOtherFiles && (
                    <ul className="mt-1.5 pl-5 space-y-0.5 text-[10px] font-mono text-gray-500 dark:text-gray-400">
                      {preview.otherFiles.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Import Outcome Banner */}
              {importResult && (
                <div
                  role="status"
                  className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                    importResult.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-2 font-semibold">
                    {importResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {importResult.ok
                        ? `Restored ${
                            importResult.restoredModels.length > 0
                              ? importResult.restoredModels.map((m) => m.toUpperCase()).join(', ')
                              : 'selected layers'
                          }${
                            importResult.resourcesRestored > 0 || importResult.assignmentsRestored > 0
                              ? ` + ${importResult.resourcesRestored} resource(s), ${importResult.assignmentsRestored} assignment(s)`
                              : ''
                          }.${
                            importResult.backedUpModels.length > 0
                              ? ` Saved pinned Pre-Restore Backup for ${importResult.backedUpModels.map((m) => m.toUpperCase()).join(', ')}.`
                              : ''
                          }`
                        : importResult.error || 'Bundle restore failed.'}
                    </span>
                  </div>
                  {importResult.warnings.length > 0 && (
                    <ul className="pl-6 list-disc text-[11px] space-y-0.5 opacity-90">
                      {importResult.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/80 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeModal}
            disabled={isRestoring}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200/70 dark:hover:bg-gray-800 transition-colors disabled:opacity-50 ${FOCUS_RING}`}
          >
            {importResult?.ok ? 'Done' : 'Cancel'}
          </button>

          {preview?.ok && !importResult?.ok && (
            <button
              type="button"
              id="zip-bundle-confirm-restore-btn"
              onClick={handleConfirmRestore}
              disabled={isRestoring || selectedCount === 0}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-500 text-white text-xs font-semibold shadow-xs transition-colors ${FOCUS_RING}`}
            >
              {isRestoring ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Restoring Selected...</span>
                </>
              ) : (
                <span>
                  Restore {selectedCount} Selected Layer{selectedCount === 1 ? '' : 's'}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
