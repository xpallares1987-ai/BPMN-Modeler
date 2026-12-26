import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import BpmnViewer from 'bpmn-js/lib/NavigatedViewer';
import { useWorkspaceStore } from '../store/workspaceStore';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml, formJson as defaultFormJson } from '../data/schemas';
import { VersionSnapshot } from './storage';
import { resolveActiveModelContent } from './activeModelResolver';
import { validateCrossLayerContract } from './crossLayerValidator';

export interface BundleExportResult {
  fileName: string;
  includedFiles: string[];
  versions: {
    bpmn: string;
    dmn: string;
    form: string;
  };
  resourceCount: number;
  assignedTaskCount: number;
}

function summarizeVersionList(versions: VersionSnapshot[]) {
  return versions.map((v) => ({
    id: v.id,
    version: v.version || 'v1.0.0',
    timestamp: v.timestamp,
    isoDate: new Date(v.timestamp).toISOString(),
    author: v.author,
    description: v.description || '',
    tag: v.tag || null,
    isPinned: Boolean(v.isPinned),
  }));
}

async function renderBpmnSvg(xml: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '-9999px';
  container.style.width = '1280px';
  container.style.height = '820px';
  document.body.appendChild(container);

  let viewer: BpmnViewer | null = null;
  try {
    viewer = new BpmnViewer({ container });
    await viewer.importXML(xml);
    const canvas = viewer.get('canvas') as any;
    canvas?.zoom?.('fit-viewport');
    const { svg } = await viewer.saveSVG();
    return svg || null;
  } catch (err) {
    console.warn('[bulkExport] Could not render BPMN SVG preview for bundle:', err);
    return null;
  } finally {
    try {
      viewer?.destroy?.();
    } catch {
      // ignore cleanup errors
    }
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

function buildHandoffReadme(manifest: any): string {
  const lines = [
    `# ${manifest.projectName} — Version Export Bundle`,
    '',
    `- **Exported At:** ${manifest.exportedAt}`,
    `- **Bundle Schema:** v${manifest.bundleVersion}`,
    '',
    '## Included Models',
    '',
    `| Domain | Active Version | Source | Unsaved Edits | File Path |`,
    `| :--- | :--- | :--- | :--- | :--- |`,
    `| BPMN Workflow | \`${manifest.models.bpmn.version}\` | ${manifest.models.bpmn.source} | ${manifest.models.bpmn.hasUnsavedEdits ? 'Yes' : 'No'} | \`${manifest.models.bpmn.filePath}\` |`,
    `| DMN Decisions | \`${manifest.models.dmn.version}\` | ${manifest.models.dmn.source} | ${manifest.models.dmn.hasUnsavedEdits ? 'Yes' : 'No'} | \`${manifest.models.dmn.filePath}\` |`,
    `| Form Schema | \`${manifest.models.form.version}\` | ${manifest.models.form.source} | ${manifest.models.form.hasUnsavedEdits ? 'Yes' : 'No'} | \`${manifest.models.form.filePath}\` |`,
    '',
    '## Resource Allocations',
    '',
    `- **Total Logistics Resources:** ${manifest.resources.totalResources}`,
    `- **Assigned BPMN Tasks:** ${manifest.resources.assignedTaskCount}`,
    `- **Total Allocated Asset Units:** ${manifest.resources.totalAllocatedUnits}`,
    `- **Data File:** \`${manifest.resources.filePath}\``,
    '',
    '## Archival & Resume Instructions',
    '',
    '1. Drag and drop `models/process.bpmn`, `models/decisions.dmn`, or `models/form.json` onto their respective canvases to resume modeling.',
    '2. Inspect `manifest.json` for semantic version history, tags, authors, and metadata.',
    '3. Inspect `resources/resource-allocations.json` for full vessel/container/fleet assignments.',
    '4. Inspect `validation/contract-validation.json` for cross-layer Form -> DMN -> BPMN binding checks and readiness score.',
    '',
  ];
  return lines.join('\n');
}

/**
 * Exports a complete project package ZIP containing the active BPMN, DMN, Form,
 * Resource Allocations, SVG diagram preview, version manifest, and handoff README.
 */
export async function exportVersionBundleZip(options?: {
  projectName?: string;
}): Promise<BundleExportResult> {
  const zip = new JSZip();
  const state = useWorkspaceStore.getState();

  const projectName =
    options?.projectName ||
    state.modelMetadata?.bpmn?.title ||
    'Atlas-Logistics-Workspace';

  const [bpmnResolved, dmnResolved, formResolved] = await Promise.all([
    resolveActiveModelContent('bpmn', state.bpmnVersions, defaultBpmnXml),
    resolveActiveModelContent('dmn', state.dmnVersions, defaultDmnXml),
    resolveActiveModelContent('form', state.formVersions, JSON.stringify(defaultFormJson, null, 2)),
  ]);

  const bpmnVersion = state.bpmnVersions[0]?.version || 'v1.0.0';
  const dmnVersion = state.dmnVersions[0]?.version || 'v1.0.0';
  const formVersion = state.formVersions[0]?.version || 'v1.0.0';

  const includedFiles: { path: string; bytes: number }[] = [];
  const addTextFile = (path: string, content: string) => {
    zip.file(path, content);
    includedFiles.push({ path, bytes: new Blob([content]).size });
  };

  addTextFile('models/process.bpmn', bpmnResolved.content);
  addTextFile('models/decisions.dmn', dmnResolved.content);
  addTextFile('models/form.json', formResolved.content);

  try {
    const contractReport = validateCrossLayerContract(
      formResolved.content,
      dmnResolved.content,
      bpmnResolved.content
    );
    addTextFile('validation/contract-validation.json', JSON.stringify(contractReport, null, 2));
  } catch (err) {
    console.warn('[bulkExport] Could not compute cross-layer validation:', err);
  }

  const svgPreview = await renderBpmnSvg(bpmnResolved.content);
  if (svgPreview) {
    addTextFile('diagrams/process-diagram.svg', svgPreview);
  }

  const resources = state.logisticsResources || [];
  const assignments = state.taskResourceAssignments || {};
  const assignmentList = Object.values(assignments);
  const totalAllocatedUnits = assignmentList.reduce(
    (sum, item) => sum + (item.resourceIds?.length || 0),
    0
  );
  const categoryBreakdown = resources.reduce<Record<string, number>>((acc, r) => {
    acc[r.category] = (acc[r.category] || 0) + 1;
    return acc;
  }, {});

  const resourceBundle = {
    exportedAt: new Date().toISOString(),
    summary: {
      totalResources: resources.length,
      assignedTaskCount: assignmentList.length,
      totalAllocatedUnits,
      categoryBreakdown,
    },
    logisticsResources: resources,
    taskResourceAssignments: assignments,
  };
  addTextFile('resources/resource-allocations.json', JSON.stringify(resourceBundle, null, 2));

  const manifest = {
    bundleVersion: '1.0.0',
    projectName,
    exportedAt: new Date().toISOString(),
    models: {
      bpmn: {
        version: bpmnVersion,
        snapshotId: state.bpmnVersions[0]?.id || null,
        source: bpmnResolved.source,
        hasUnsavedEdits: Boolean(state.unsavedChanges?.bpmn),
        filePath: 'models/process.bpmn',
        svgPreviewPath: svgPreview ? 'diagrams/process-diagram.svg' : null,
        lastModified: state.lastModified?.bpmn || null,
        metadata: state.modelMetadata?.bpmn || null,
        tags: state.diagramTags?.bpmn || [],
        totalSnapshots: state.bpmnVersions.length,
        history: summarizeVersionList(state.bpmnVersions),
      },
      dmn: {
        version: dmnVersion,
        snapshotId: state.dmnVersions[0]?.id || null,
        source: dmnResolved.source,
        hasUnsavedEdits: Boolean(state.unsavedChanges?.dmn),
        filePath: 'models/decisions.dmn',
        lastModified: state.lastModified?.dmn || null,
        metadata: state.modelMetadata?.dmn || null,
        tags: state.diagramTags?.dmn || [],
        totalSnapshots: state.dmnVersions.length,
        history: summarizeVersionList(state.dmnVersions),
      },
      form: {
        version: formVersion,
        snapshotId: state.formVersions[0]?.id || null,
        source: formResolved.source,
        hasUnsavedEdits: Boolean(state.unsavedChanges?.form),
        filePath: 'models/form.json',
        lastModified: state.lastModified?.form || null,
        metadata: state.modelMetadata?.form || null,
        tags: state.diagramTags?.form || [],
        totalSnapshots: state.formVersions.length,
        history: summarizeVersionList(state.formVersions),
      },
    },
    resources: {
      totalResources: resources.length,
      assignedTaskCount: assignmentList.length,
      totalAllocatedUnits,
      filePath: 'resources/resource-allocations.json',
    },
    files: includedFiles,
  };

  addTextFile('manifest.json', JSON.stringify(manifest, null, 2));
  addTextFile('README.md', buildHandoffReadme(manifest));

  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project-bundle';

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');

  const fileName = `${slug}-bundle-${bpmnVersion}-${stamp}.zip`;
  const content = await zip.generateAsync({ type: 'blob' });
  saveAs(content, fileName);

  return {
    fileName,
    includedFiles: includedFiles.map((f) => f.path),
    versions: {
      bpmn: bpmnVersion,
      dmn: dmnVersion,
      form: formVersion,
    },
    resourceCount: resources.length,
    assignedTaskCount: assignmentList.length,
  };
}
