/**
 * @fileoverview ZIP Bundle Inspection, Selective Import & Full Workspace Restore utility.
 *
 * Parses a previously exported `.zip` project bundle with strict archive size,
 * entry count, uncompressed budget, and path-traversal limits. Supports pre-import
 * inspection (manifest + layer summary) and selective layer restoration through the
 * upload sanitizer, domain validators, and automatic diagram layout recovery pipeline.
 */

import JSZip from 'jszip';
import {
  formatUploadBytes,
  sanitizeUploadedFormJson,
  sanitizeUploadedXml,
} from './uploadSanitizer';
import { validateBpmn, validateDmn, validateForm } from './validation';
import { ensureBpmnDiagramLayout, ensureDmnDiagramLayout } from '../config/modelerUtils';
import { LogisticsResource, ModelType, TaskResourceAssignment } from './storage';
import { useWorkspaceStore } from '../store/workspaceStore';
import { resolveActiveModelContent } from './activeModelResolver';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml, formJson as defaultFormJson } from '../data/schemas';
import {
  computeBpmnDiffSummary,
  computeDmnDiffSummary,
  computeFormDiffSummary,
  computeResourcesDiffSummary,
  LayerDiffSummary,
} from './bundleDiffMetrics';

export const MAX_ZIP_BUNDLE_BYTES = 15 * 1024 * 1024; // 15 MB compressed
const MAX_ZIP_ENTRIES = 50;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB uncompressed budget
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface BundleRestoreSelection {
  bpmn: boolean;
  dmn: boolean;
  form: boolean;
  resources: boolean;
}

export interface BundleLayerInfo {
  available: boolean;
  fileName?: string;
  sizeBytes?: number;
  title?: string;
  version?: string;
  detail?: string;
  diffSummary?: LayerDiffSummary;
}

export interface BundlePreviewResult {
  ok: boolean;
  fileName: string;
  archiveBytes: number;
  entryCount: number;
  manifest?: {
    projectName?: string;
    exportedAt?: string;
    bundleVersion?: string;
  };
  layers: {
    bpmn: BundleLayerInfo;
    dmn: BundleLayerInfo;
    form: BundleLayerInfo;
    resources: BundleLayerInfo;
  };
  otherFiles: string[];
  warnings: string[];
  error?: string;
}

export interface BundleImportOptions {
  createBackupSnapshots?: boolean;
}

export interface BundleImportResult {
  ok: boolean;
  restoredModels: ModelType[];
  backedUpModels: ModelType[];
  resourcesRestored: number;
  assignmentsRestored: number;
  warnings: string[];
  error?: string;
}

function isSafeZipEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(entryName)) return false;
  const segments = entryName.split(/[\\/]/);
  return !segments.some((seg) => seg === '..');
}

function stripForbiddenKeys(value: any, depth = 0): any {
  if (depth > 25) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenKeys(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(value)) {
      if (FORBIDDEN_JSON_KEYS.has(key)) continue;
      out[key] = stripForbiddenKeys(val, depth + 1);
    }
    return out;
  }
  return value;
}

function sanitizeResourceList(raw: unknown): LogisticsResource[] {
  if (!Array.isArray(raw)) return [];
  const sanitized: LogisticsResource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = stripForbiddenKeys(item);
    if (typeof obj.id !== 'string' || typeof obj.name !== 'string') continue;
    const category = obj.category === 'asset' ? 'asset' : 'role';
    sanitized.push({
      ...obj,
      id: obj.id.slice(0, 120),
      name: obj.name.slice(0, 160),
      category,
    });
  }
  return sanitized;
}

function sanitizeAssignmentsMap(raw: unknown): Record<string, TaskResourceAssignment> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, TaskResourceAssignment> = {};
  for (const [key, val] of Object.entries(raw as Record<string, any>)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) continue;
    if (!val || typeof val !== 'object') continue;
    const clean = stripForbiddenKeys(val);
    if (typeof clean.taskId !== 'string' || !Array.isArray(clean.resourceIds)) continue;
    out[key.slice(0, 180)] = {
      taskId: clean.taskId.slice(0, 160),
      taskName: typeof clean.taskName === 'string' ? clean.taskName.slice(0, 200) : clean.taskId,
      taskType: typeof clean.taskType === 'string' ? clean.taskType.slice(0, 80) : undefined,
      resourceIds: clean.resourceIds.filter((r: unknown): r is string => typeof r === 'string').slice(0, 50),
      assignedAt: typeof clean.assignedAt === 'number' && Number.isFinite(clean.assignedAt) ? clean.assignedAt : Date.now(),
    };
  }
  return out;
}

interface ParsedZipArchive {
  fileEntries: JSZip.JSZipObject[];
  bpmnEntry?: JSZip.JSZipObject;
  dmnEntry?: JSZip.JSZipObject;
  formEntry?: JSZip.JSZipObject;
  resourcesEntry?: JSZip.JSZipObject;
  manifestEntry?: JSZip.JSZipObject;
  readEntrySafely: (entry: JSZip.JSZipObject) => Promise<{ text: string; byteLength: number }>;
}

async function openAndValidateZipArchive(
  file: File
): Promise<{ ok: true; archive: ParsedZipArchive } | { ok: false; error: string }> {
  if (!file) {
    return { ok: false, error: 'No ZIP bundle file provided.' };
  }
  if (!file.name.toLowerCase().endsWith('.zip')) {
    return { ok: false, error: 'Unsupported file format. Please upload a .zip project bundle.' };
  }
  if (file.size === 0) {
    return { ok: false, error: 'The selected ZIP bundle is empty.' };
  }
  if (file.size > MAX_ZIP_BUNDLE_BYTES) {
    return {
      ok: false,
      error: `ZIP bundle (${formatUploadBytes(file.size)}) exceeds the ${formatUploadBytes(MAX_ZIP_BUNDLE_BYTES)} limit.`,
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch (err: any) {
    return {
      ok: false,
      error: `Could not read ZIP archive: ${err?.message || 'Corrupted or invalid ZIP file.'}`,
    };
  }

  const fileEntries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (fileEntries.length === 0) {
    return { ok: false, error: 'ZIP archive does not contain any files.' };
  }
  if (fileEntries.length > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      error: `ZIP archive has ${fileEntries.length} entries, exceeding the ${MAX_ZIP_ENTRIES}-file safety limit.`,
    };
  }

  for (const entry of fileEntries) {
    if (!isSafeZipEntryPath(entry.name)) {
      return { ok: false, error: `Blocked unsafe archive path: "${entry.name}".` };
    }
  }

  let totalUncompressedBytes = 0;
  const readEntrySafely = async (entry: JSZip.JSZipObject) => {
    const bytes = await entry.async('uint8array');
    totalUncompressedBytes += bytes.byteLength;
    if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error(
        `Archive uncompressed size exceeds the ${formatUploadBytes(MAX_TOTAL_UNCOMPRESSED_BYTES)} safety limit.`
      );
    }
    return {
      text: new TextDecoder('utf-8').decode(bytes),
      byteLength: bytes.byteLength,
    };
  };

  const findEntry = (exactPaths: string[], suffixPredicate: (lowerPath: string) => boolean) => {
    for (const exact of exactPaths) {
      const match = fileEntries.find((e) => e.name.toLowerCase() === exact.toLowerCase());
      if (match) return match;
    }
    return fileEntries.find((e) => suffixPredicate(e.name.toLowerCase()));
  };

  const bpmnEntry = findEntry(['models/process.bpmn'], (p) => p.endsWith('.bpmn'));
  const dmnEntry = findEntry(['models/decisions.dmn'], (p) => p.endsWith('.dmn'));
  const formEntry = findEntry(
    ['models/form.json'],
    (p) => p.endsWith('.json') && p.includes('form') && !p.includes('manifest') && !p.includes('resource')
  );
  const resourcesEntry = findEntry(
    ['resources/resource-allocations.json'],
    (p) => p.endsWith('.json') && p.includes('resource')
  );
  const manifestEntry = findEntry(['manifest.json'], (p) => p.endsWith('manifest.json'));

  return {
    ok: true,
    archive: {
      fileEntries,
      bpmnEntry,
      dmnEntry,
      formEntry,
      resourcesEntry,
      manifestEntry,
      readEntrySafely,
    },
  };
}

/**
 * Inspects a `.zip` project bundle without mutating workspace state, returning
 * an overview of included layers, manifest metadata, file sizes, and safety checks
 * for pre-import preview and selective restoration.
 */
export async function inspectVersionBundleZip(file: File): Promise<BundlePreviewResult> {
  const emptyLayers = {
    bpmn: { available: false },
    dmn: { available: false },
    form: { available: false },
    resources: { available: false },
  };

  const opened = await openAndValidateZipArchive(file);
  if (opened.ok === false) {
    return {
      ok: false,
      fileName: file?.name || 'bundle.zip',
      archiveBytes: file?.size || 0,
      entryCount: 0,
      layers: emptyLayers,
      otherFiles: [],
      warnings: [],
      error: (opened as { ok: false; error: string }).error,
    };
  }

  const {
    fileEntries,
    bpmnEntry,
    dmnEntry,
    formEntry,
    resourcesEntry,
    manifestEntry,
    readEntrySafely,
  } = opened.archive;

  const warnings: string[] = [];
  let manifestData: any = null;

  try {
    if (manifestEntry) {
      try {
        const { text } = await readEntrySafely(manifestEntry);
        const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          manifestData = stripForbiddenKeys(parsed);
        }
      } catch {
        warnings.push('Manifest file could not be parsed; continuing with raw model files.');
      }
    }

    const layers: BundlePreviewResult['layers'] = {
      bpmn: { available: false },
      dmn: { available: false },
      form: { available: false },
      resources: { available: false },
    };

    const storeState = useWorkspaceStore.getState();

    if (bpmnEntry) {
      const { text, byteLength } = await readEntrySafely(bpmnEntry);
      const hasDi = /<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(text);
      const currentBpmn = await resolveActiveModelContent('bpmn', storeState.bpmnVersions, defaultBpmnXml);
      layers.bpmn = {
        available: true,
        fileName: bpmnEntry.name,
        sizeBytes: byteLength,
        title: typeof manifestData?.models?.bpmn?.title === 'string' ? manifestData.models.bpmn.title : undefined,
        version: typeof manifestData?.models?.bpmn?.version === 'string' ? manifestData.models.bpmn.version : undefined,
        detail: hasDi ? 'Includes BPMN DI layout' : 'Missing DI layout (will auto-recover)',
        diffSummary: computeBpmnDiffSummary(currentBpmn.content, text),
      };
    }

    if (dmnEntry) {
      const { text, byteLength } = await readEntrySafely(dmnEntry);
      const hasDi = /<\s*(?:[a-zA-Z0-9_-]+:)?DMNDI\b/i.test(text);
      const currentDmn = await resolveActiveModelContent('dmn', storeState.dmnVersions, defaultDmnXml);
      layers.dmn = {
        available: true,
        fileName: dmnEntry.name,
        sizeBytes: byteLength,
        title: typeof manifestData?.models?.dmn?.title === 'string' ? manifestData.models.dmn.title : undefined,
        version: typeof manifestData?.models?.dmn?.version === 'string' ? manifestData.models.dmn.version : undefined,
        detail: hasDi ? 'Includes DRD visual layout' : 'Missing DMNDI layout (will auto-recover)',
        diffSummary: computeDmnDiffSummary(currentDmn.content, text),
      };
    }

    if (formEntry) {
      const { text, byteLength } = await readEntrySafely(formEntry);
      let fieldCountLabel: string | undefined;
      let diffSummary: LayerDiffSummary | undefined;
      try {
        const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
        if (Array.isArray(parsed?.components)) {
          fieldCountLabel = `${parsed.components.length} component${parsed.components.length === 1 ? '' : 's'}`;
        }
        const currentForm = await resolveActiveModelContent(
          'form',
          storeState.formVersions,
          JSON.stringify(defaultFormJson, null, 2)
        );
        diffSummary = computeFormDiffSummary(currentForm.content, text);
      } catch {
        warnings.push(`Form file "${formEntry.name}" appears malformed JSON.`);
      }
      layers.form = {
        available: true,
        fileName: formEntry.name,
        sizeBytes: byteLength,
        title: typeof manifestData?.models?.form?.title === 'string' ? manifestData.models.form.title : undefined,
        version: typeof manifestData?.models?.form?.version === 'string' ? manifestData.models.form.version : undefined,
        detail: fieldCountLabel,
        diffSummary,
      };
    }

    if (resourcesEntry) {
      const { text, byteLength } = await readEntrySafely(resourcesEntry);
      let resourceDetail: string | undefined;
      let diffSummary: LayerDiffSummary | undefined;
      try {
        const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
        const incomingRes = sanitizeResourceList(parsed?.logisticsResources);
        const incomingAssign = sanitizeAssignmentsMap(parsed?.taskResourceAssignments);
        const resCount = incomingRes.length;
        const assignCount = Object.keys(incomingAssign).length;
        resourceDetail = `${resCount} resource${resCount === 1 ? '' : 's'}, ${assignCount} assignment${assignCount === 1 ? '' : 's'}`;
        diffSummary = computeResourcesDiffSummary(
          storeState.logisticsResources || [],
          storeState.taskResourceAssignments || {},
          incomingRes,
          incomingAssign
        );
      } catch {
        warnings.push(`Resource file "${resourcesEntry.name}" appears malformed JSON.`);
      }
      layers.resources = {
        available: true,
        fileName: resourcesEntry.name,
        sizeBytes: byteLength,
        detail: resourceDetail,
        diffSummary,
      };
    }

    const recognizedNames = new Set(
      [bpmnEntry?.name, dmnEntry?.name, formEntry?.name, resourcesEntry?.name].filter(Boolean)
    );
    const otherFiles = fileEntries
      .map((e) => e.name)
      .filter((name) => !recognizedNames.has(name));

    const hasAnyLayer =
      layers.bpmn.available ||
      layers.dmn.available ||
      layers.form.available ||
      layers.resources.available;

    if (!hasAnyLayer) {
      return {
        ok: false,
        fileName: file.name,
        archiveBytes: file.size,
        entryCount: fileEntries.length,
        layers,
        otherFiles,
        warnings,
        error: 'No restorable BPMN, DMN, Form, or Resource files were detected in this ZIP archive.',
      };
    }

    return {
      ok: true,
      fileName: file.name,
      archiveBytes: file.size,
      entryCount: fileEntries.length,
      manifest: manifestData
        ? {
            projectName: typeof manifestData.projectName === 'string' ? manifestData.projectName : undefined,
            exportedAt: typeof manifestData.exportedAt === 'string' ? manifestData.exportedAt : undefined,
            bundleVersion: typeof manifestData.bundleVersion === 'string' ? manifestData.bundleVersion : undefined,
          }
        : undefined,
      layers,
      otherFiles,
      warnings,
    };
  } catch (err: any) {
    return {
      ok: false,
      fileName: file.name,
      archiveBytes: file.size,
      entryCount: fileEntries.length,
      layers: emptyLayers,
      otherFiles: [],
      warnings,
      error: err?.message || 'Failed while inspecting ZIP bundle.',
    };
  }
}

/**
 * Imports a previously exported `.zip` version bundle and restores selected
 * BPMN, DMN, Form, metadata, and Resource Allocations layers in one step.
 */
export async function importVersionBundleZip(
  file: File,
  selection?: Partial<BundleRestoreSelection>,
  options?: BundleImportOptions
): Promise<BundleImportResult> {
  const warnings: string[] = [];
  const selected: BundleRestoreSelection = {
    bpmn: selection?.bpmn ?? true,
    dmn: selection?.dmn ?? true,
    form: selection?.form ?? true,
    resources: selection?.resources ?? true,
  };
  const createBackupSnapshots = Boolean(options?.createBackupSnapshots);

  if (!selected.bpmn && !selected.dmn && !selected.form && !selected.resources) {
    return {
      ok: false,
      restoredModels: [],
      backedUpModels: [],
      resourcesRestored: 0,
      assignmentsRestored: 0,
      warnings,
      error: 'Select at least one workspace layer to restore.',
    };
  }

  const opened = await openAndValidateZipArchive(file);
  if (opened.ok === false) {
    return {
      ok: false,
      restoredModels: [],
      backedUpModels: [],
      resourcesRestored: 0,
      assignmentsRestored: 0,
      warnings,
      error: (opened as { ok: false; error: string }).error,
    };
  }

  const {
    bpmnEntry,
    dmnEntry,
    formEntry,
    resourcesEntry,
    manifestEntry,
    readEntrySafely,
  } = opened.archive;

  const store = useWorkspaceStore.getState();
  const restoredModels: ModelType[] = [];
  const backedUpModels: ModelType[] = [];
  let resourcesRestored = 0;
  let assignmentsRestored = 0;
  let manifestData: any = null;

  const backupLayerBeforeOverwrite = async (tab: ModelType) => {
    if (!createBackupSnapshots) return;
    try {
      const latestStore = useWorkspaceStore.getState();
      const versions =
        tab === 'bpmn'
          ? latestStore.bpmnVersions
          : tab === 'dmn'
            ? latestStore.dmnVersions
            : latestStore.formVersions;
      const fallback =
        tab === 'bpmn'
          ? defaultBpmnXml
          : tab === 'dmn'
            ? defaultDmnXml
            : JSON.stringify(defaultFormJson, null, 2);
      const current = await resolveActiveModelContent(tab, versions, fallback);
      if (current.content && current.content.trim().length > 0) {
        latestStore.saveSnapshot(
          tab,
          current.content,
          'Admin',
          `Pre-restore safety backup before ${file.name}`,
          'Pre-Restore Backup',
          true
        );
        backedUpModels.push(tab);
      }
    } catch (err: any) {
      warnings.push(`Could not save pre-restore backup for ${tab.toUpperCase()}: ${err?.message || 'unknown error'}`);
    }
  };

  try {
    // 0. Parse optional manifest metadata
    if (manifestEntry) {
      try {
        const { text: rawManifest } = await readEntrySafely(manifestEntry);
        const parsedManifest = JSON.parse(rawManifest.replace(/^\uFEFF/, ''));
        if (parsedManifest && typeof parsedManifest === 'object' && !Array.isArray(parsedManifest)) {
          manifestData = stripForbiddenKeys(parsedManifest);
        }
      } catch {
        warnings.push('Skipped unreadable manifest.json.');
      }
    }

    // 1. BPMN restore
    if (selected.bpmn && bpmnEntry) {
      const { text: rawXml } = await readEntrySafely(bpmnEntry);
      const sanitized = sanitizeUploadedXml(rawXml, 'bpmn');
      if (!sanitized.ok || !sanitized.sanitized) {
        warnings.push(`Skipped BPMN (${bpmnEntry.name}): ${sanitized.error}`);
      } else {
        sanitized.warnings.forEach((w) => warnings.push(`BPMN: ${w}`));
        const validationErrors = validateBpmn(sanitized.sanitized);
        if (validationErrors.length > 0) {
          warnings.push(`Skipped invalid BPMN (${bpmnEntry.name}): ${validationErrors[0]}`);
        } else {
          const hadDi = /<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(sanitized.sanitized);
          const readyXml = await ensureBpmnDiagramLayout(sanitized.sanitized);
          if (!hadDi) {
            warnings.push('BPMN: Auto-synthesized missing diagram coordinates.');
          }
          await backupLayerBeforeOverwrite('bpmn');
          const title = manifestData?.models?.bpmn?.title;
          if (typeof title === 'string' && title.trim()) {
            store.setModelMetadata('bpmn', {
              title: title.trim().slice(0, 180),
              ...(typeof manifestData?.models?.bpmn?.description === 'string'
                ? { description: manifestData.models.bpmn.description.slice(0, 600) }
                : {}),
            });
          }
          const saved = store.saveSnapshot(
            'bpmn',
            readyXml,
            'Admin',
            `Restored from ZIP bundle (${file.name})`
          );
          store.queueTemplateLoad('bpmn', readyXml, title || file.name);
          window.dispatchEvent(
            new CustomEvent('restore-version', {
              detail: { tab: 'bpmn', version: saved, skipGuard: true, fromBundle: true },
            })
          );
          restoredModels.push('bpmn');
        }
      }
    }

    // 2. DMN restore
    if (selected.dmn && dmnEntry) {
      const { text: rawXml } = await readEntrySafely(dmnEntry);
      const sanitized = sanitizeUploadedXml(rawXml, 'dmn');
      if (!sanitized.ok || !sanitized.sanitized) {
        warnings.push(`Skipped DMN (${dmnEntry.name}): ${sanitized.error}`);
      } else {
        sanitized.warnings.forEach((w) => warnings.push(`DMN: ${w}`));
        const validationErrors = validateDmn(sanitized.sanitized);
        if (validationErrors.length > 0) {
          warnings.push(`Skipped invalid DMN (${dmnEntry.name}): ${validationErrors[0]}`);
        } else {
          const { xml: readyXml, recovered } = ensureDmnDiagramLayout(sanitized.sanitized);
          if (recovered) {
            warnings.push('DMN: Auto-synthesized missing DRD visual coordinates.');
          }
          await backupLayerBeforeOverwrite('dmn');
          const title = manifestData?.models?.dmn?.title;
          if (typeof title === 'string' && title.trim()) {
            store.setModelMetadata('dmn', {
              title: title.trim().slice(0, 180),
              ...(typeof manifestData?.models?.dmn?.description === 'string'
                ? { description: manifestData.models.dmn.description.slice(0, 600) }
                : {}),
            });
          }
          const saved = store.saveSnapshot(
            'dmn',
            readyXml,
            'Admin',
            `Restored from ZIP bundle (${file.name})`
          );
          store.queueTemplateLoad('dmn', readyXml, title || file.name);
          window.dispatchEvent(
            new CustomEvent('restore-version', {
              detail: { tab: 'dmn', version: saved, skipGuard: true, fromBundle: true },
            })
          );
          restoredModels.push('dmn');
        }
      }
    }

    // 3. Form JSON restore
    if (selected.form && formEntry) {
      const { text: rawJson } = await readEntrySafely(formEntry);
      const sanitized = sanitizeUploadedFormJson(rawJson);
      if (!sanitized.ok || !sanitized.sanitizedJson) {
        warnings.push(`Skipped Form (${formEntry.name}): ${sanitized.error}`);
      } else {
        sanitized.warnings.forEach((w) => warnings.push(`Form: ${w}`));
        const validationErrors = validateForm(sanitized.sanitizedJson);
        if (validationErrors.length > 0) {
          warnings.push(`Skipped invalid Form (${formEntry.name}): ${validationErrors[0]}`);
        } else {
          await backupLayerBeforeOverwrite('form');
          const title = manifestData?.models?.form?.title;
          if (typeof title === 'string' && title.trim()) {
            store.setModelMetadata('form', {
              title: title.trim().slice(0, 180),
              ...(typeof manifestData?.models?.form?.description === 'string'
                ? { description: manifestData.models.form.description.slice(0, 600) }
                : {}),
            });
          }
          const saved = store.saveSnapshot(
            'form',
            sanitized.sanitizedJson,
            'Admin',
            `Restored from ZIP bundle (${file.name})`
          );
          store.queueTemplateLoad('form', sanitized.sanitizedJson, title || file.name);
          window.dispatchEvent(
            new CustomEvent('restore-version', {
              detail: { tab: 'form', version: saved, skipGuard: true, fromBundle: true },
            })
          );
          restoredModels.push('form');
        }
      }
    }

    // 4. Resource Allocations restore
    if (selected.resources && resourcesEntry) {
      try {
        const { text: rawRes } = await readEntrySafely(resourcesEntry);
        const parsedRes = JSON.parse(rawRes.replace(/^\uFEFF/, ''));
        if (parsedRes && typeof parsedRes === 'object' && !Array.isArray(parsedRes)) {
          const cleanResources = sanitizeResourceList(parsedRes.logisticsResources);
          const cleanAssignments = sanitizeAssignmentsMap(parsedRes.taskResourceAssignments);
          if (cleanResources.length > 0 || Object.keys(cleanAssignments).length > 0) {
            store.restoreWorkspaceResources(
              cleanResources.length > 0 ? cleanResources : store.logisticsResources,
              cleanAssignments
            );
            resourcesRestored = cleanResources.length;
            assignmentsRestored = Object.keys(cleanAssignments).length;
          }
        }
      } catch (err: any) {
        warnings.push(`Skipped resource allocations: ${err?.message || 'Invalid JSON'}`);
      }
    }
  } catch (err: any) {
    return {
      ok: false,
      restoredModels,
      backedUpModels,
      resourcesRestored,
      assignmentsRestored,
      warnings,
      error: err?.message || 'Failed to extract ZIP bundle.',
    };
  }

  if (restoredModels.length === 0 && resourcesRestored === 0 && assignmentsRestored === 0) {
    return {
      ok: false,
      restoredModels,
      backedUpModels,
      resourcesRestored,
      assignmentsRestored,
      warnings,
      error:
        warnings[0] ||
        'No valid files were restored from the selected layers in this ZIP bundle.',
    };
  }

  return {
    ok: true,
    restoredModels,
    backedUpModels,
    resourcesRestored,
    assignmentsRestored,
    warnings,
  };
}
