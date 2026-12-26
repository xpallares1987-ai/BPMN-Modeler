import { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { debounce } from '../../lib/utils/debounce';
import { throttle } from '../../lib/utils/throttle';
import { ModelType } from '../../lib/storage';
import { safeApplyCanvasViewport, sanitizeViewbox, sanitizeZoom } from '../../lib/viewportUtils';
import { ensureBpmnDiagramLayout, ensureDmnDiagramLayout } from '../../config/modelerUtils';
import { saveLocalModelDraft } from '../../lib/localDraftStorage';

export function useModeler({ type, container, propertiesContainer, canEdit, userName, initialData }: { type: ModelType, container: HTMLDivElement | null, propertiesContainer?: HTMLDivElement | null, canEdit: boolean, userName: string, initialData?: string }) {
  const [modeler, setModeler] = useState<any>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const modelerRef = useRef<any>(null);
  const saveSnapshot = useWorkspaceStore((state) => state.saveSnapshot);
  const setIsAutoSaving = useWorkspaceStore((state) => state.setIsAutoSaving);
  const setLastModified = useWorkspaceStore((state) => state.setLastModified);
  const getTabViewport = useWorkspaceStore((state) => state.getTabViewport);
  const setTabViewport = useWorkspaceStore((state) => state.setTabViewport);
  const storeActionsRef = useRef({
    saveSnapshot,
    setIsAutoSaving,
    setLastModified,
    getTabViewport,
    setTabViewport,
  });
  storeActionsRef.current = {
    saveSnapshot,
    setIsAutoSaving,
    setLastModified,
    getTabViewport,
    setTabViewport,
  };
  const [remoteCursors, setRemoteCursors] = useState<Record<string, { x: number, y: number, name: string }>>({});

  useEffect(() => {
    if (!container || initialData === undefined) return;
    
    let isMounted = true;
    let hasChanged = false;
    let m: any = null;
    let isRemoteUpdate = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let localDraftTimer: ReturnType<typeof setTimeout> | null = null;
    let periodicTimer: ReturnType<typeof setInterval> | null = null;
    let unsubscribeStore: (() => void) | null = null;
    let handleBeforeUnload: (() => void) | null = null;

    const init = async () => {
      setIsLoading(true);
      setLoadingMessage(
        type === 'bpmn'
          ? 'Initializing BPMN 2.0 Modeler...'
          : type === 'dmn'
          ? 'Initializing DMN 1.3 Modeler...'
          : 'Initializing Form Editor...'
      );
      let ModelerClass;
      if (type === 'bpmn') {
        ModelerClass = canEdit ? (await import('bpmn-js/lib/Modeler')).default : (await import('bpmn-js/lib/NavigatedViewer')).default;
      } else if (type === 'dmn') {
        ModelerClass = canEdit ? (await import('dmn-js/lib/Modeler')).default : (await import('dmn-js/lib/NavigatedViewer')).default;
      } else if (type === 'form') {
        const formJs = await import('@bpmn-io/form-js');
        const formJsViewer = await import('@bpmn-io/form-js-viewer');
        ModelerClass = canEdit ? formJs.FormEditor : formJsViewer.Form;
      }

      if (!isMounted) return;

      const currentSnapToGrid = useWorkspaceStore.getState().snapToGrid;
      const options: any = { container };
      if (type === 'bpmn') {
        options.gridSnapping = {
          active: currentSnapToGrid
        };
      }
      if (propertiesContainer) {
        options.propertiesPanel = { parent: propertiesContainer };
      }
      
      // Add custom form components
      if (type === 'form') {
        const { customFormFieldsModule } = await import('../../components/forms/custom-form-fields/WeightWithUnit');
        options.additionalModules = [customFormFieldsModule];
      }

      // Add minimap for BPMN and DMN
      if (type === 'bpmn' || type === 'dmn') {
        const minimapModule = (await import('diagram-js-minimap')).default;
        if (type === 'bpmn') {
          options.additionalModules = [minimapModule];
        } else if (type === 'dmn') {
          options.drd = {
            additionalModules: [minimapModule]
          };
        }
      }
      
      m = new ModelerClass(options);
      
      const restoreViewbox = (viewer: any) => {
        try {
          const canvas = viewer && typeof viewer.get === 'function' ? viewer.get('canvas', false) : null;
          if (canvas) {
            const getVp = storeActionsRef.current.getTabViewport ?? useWorkspaceStore.getState()?.getTabViewport;
            const saved = typeof getVp === 'function' ? getVp(type) : null;
            if (saved) {
              setTimeout(() => {
                if (!isMounted) return;
                safeApplyCanvasViewport(canvas, saved, { callResized: true });
              }, 60);
            }
            if (typeof viewer.on === 'function') {
              viewer.on('canvas.viewbox.changed', (e: any) => {
                const cleanVb = sanitizeViewbox(e?.viewbox);
                if (cleanVb) {
                  const rawZoom = cleanVb.scale ?? (typeof canvas.zoom === 'function' ? canvas.zoom() : 1);
                  const setVp = storeActionsRef.current.setTabViewport ?? useWorkspaceStore.getState()?.setTabViewport;
                  if (typeof setVp === 'function') {
                    setVp(type, {
                      zoom: sanitizeZoom(rawZoom, 1),
                      scroll: { x: cleanVb.x, y: cleanVb.y },
                      viewbox: cleanVb,
                    });
                  }
                }
              });
            }
          }
        } catch(e) {}
      };

      // Auto-open minimap
      if (type === 'bpmn' || type === 'dmn') {
        setTimeout(() => {
          try {
            const viewer = (type === 'dmn' && m.getActiveViewer) ? m.getActiveViewer() : m;
            const minimap = viewer.get('minimap', false);
            if (minimap) minimap.open();
          } catch(e) {}
        }, 500);
        
        // For DMN, we need to reopen minimap when view changes
        if (type === 'dmn') {
           m.on('views.changed', () => {
             setTimeout(() => {
                try {
                  const viewer = m.getActiveViewer();
                  if (viewer) {
                    const minimap = viewer.get('minimap', false);
                    if (minimap) minimap.open();
                    restoreViewbox(viewer);
                  }
                } catch(e) {}
             }, 300);
           });
        }
      }
      try {
        if (type === 'bpmn') {
          const needsBpmnLayout = !/<\s*(?:[a-zA-Z0-9_-]+:)?BPMNDiagram\b/i.test(initialData);
          if (needsBpmnLayout) {
            setLoadingMessage('Synthesizing missing BPMN diagram layout...');
          } else {
            setLoadingMessage('Rendering BPMN process diagram...');
          }
          const layoutReadyXml = await ensureBpmnDiagramLayout(initialData);
          if (!isMounted) return;
          await m.importXML(layoutReadyXml);
          restoreViewbox(m);
        } else if (type === 'dmn') {
          const { xml: layoutReadyDmn, recovered } = ensureDmnDiagramLayout(initialData);
          setLoadingMessage(
            recovered
              ? 'Synthesizing missing DMN diagram layout...'
              : 'Rendering DMN decision model...'
          );
          await m.importXML(layoutReadyDmn);
          if (!isMounted) return;
          const views = m.getViews();
          if (views && views.length > 0) {
            await m.open(views[0]);
            restoreViewbox(m.getActiveViewer());
          }
        } else if (type === 'form') {
          setLoadingMessage('Rendering Form schema...');
          await m.importSchema(JSON.parse(initialData));
        }
      } catch (err: any) {
        console.error(`Failed to import initial ${type} data`, err);
        if (type === 'bpmn' && err.message?.includes('no diagram to display')) {
          const emptyBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="StartEvent_1">
        <dc:Bounds x="150" y="150" width="36" height="36" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;
          try {
            await m.importXML(emptyBpmn);
          } catch (fallbackErr) {
            console.error('Fallback import also failed', fallbackErr);
          }
        } else if (type === 'dmn') {
          const emptyDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_1" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_1" name="Decision 1">
    <decisionTable id="DecisionTable_1">
      <input id="Input_1">
        <inputExpression id="InputExpression_1" typeRef="string">
          <text></text>
        </inputExpression>
      </input>
      <output id="Output_1" typeRef="string" />
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram>
      <dmndi:DMNShape dmnElementRef="Decision_1">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;
          try {
            await m.importXML(emptyDmn);
            const views = m.getViews();
            if (views && views.length > 0) {
              await m.open(views[0]);
            }
          } catch (fallbackErr) {
            console.error('Fallback import also failed', fallbackErr);
          }
        } else if (type === 'form') {
           try {
             await m.importSchema({ components: [] });
           } catch(e) {}
        }
      }

      if (!isMounted) return;

      // Publish modeler reference only after the initial diagram/schema is loaded
      // so canvas-dependent hooks (breadcrumbs, search, overlays) never query an uninitialized root.
      modelerRef.current = m;
      setModeler(m);
      setIsLoading(false);
      setLoadingMessage(null);
      useWorkspaceStore.getState().setUnsavedChanges(type, false);

      if (canEdit) {
        
        const getEventBus = () => {
           if (type === 'dmn') {
             const activeViewer = m.getActiveViewer();
             return activeViewer ? activeViewer.get('eventBus') : null;
           }
           return m.get('eventBus');
        };

        

        const executeAutoSave = async (source?: string) => {
          if (isRemoteUpdate || !modelerRef.current || !hasChanged) return;
          const { autoSaveEnabled, autoSaveMode, autoSaveInterval } = useWorkspaceStore.getState();
          if (!autoSaveEnabled) return;

          const setSaving = storeActionsRef.current.setIsAutoSaving ?? useWorkspaceStore.getState()?.setIsAutoSaving;
          const setMod = storeActionsRef.current.setLastModified ?? useWorkspaceStore.getState()?.setLastModified;
          if (typeof setSaving === 'function') setSaving(true);
          if (typeof setMod === 'function') setMod(type, new Date().toISOString());

          try {
            let dataToSave = '';
            if (type === 'bpmn' || type === 'dmn') {
              const res = await modelerRef.current.saveXML({ format: true });
              dataToSave = res.xml;
            } else if (type === 'form') {
              const schema = modelerRef.current.saveSchema ? await modelerRef.current.saveSchema() : modelerRef.current.getSchema();
              dataToSave = JSON.stringify(schema, null, 2);
            }
            if (dataToSave) {
              saveLocalModelDraft(type, dataToSave);
            }
            const tag = autoSaveMode === 'realtime' ? 'Real-time Auto' : `Auto (${autoSaveInterval}s)`;
            const desc = source || (autoSaveMode === 'realtime'
              ? 'Real-time background auto-save'
              : `Background periodic auto-save (${autoSaveInterval}s)`);

            const saveSnap = storeActionsRef.current.saveSnapshot ?? useWorkspaceStore.getState()?.saveSnapshot;
            if (typeof saveSnap === 'function') {
              saveSnap(type, dataToSave, userName || 'System', desc, tag);
            }
            hasChanged = false;
          } catch (e) {
            console.error('Auto-save execution error:', e);
          } finally {
            setTimeout(() => {
              const clearSaving = storeActionsRef.current.setIsAutoSaving ?? useWorkspaceStore.getState()?.setIsAutoSaving;
              if (typeof clearSaving === 'function') clearSaving(false);
            }, 800);
          }
        };

        const scheduleAutoSave = () => {
          const store = useWorkspaceStore.getState();
          if (!store.autoSaveEnabled) return;

          if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
          }

          if (store.autoSaveMode === 'realtime') {
            const delay = store.autoSaveRealtimeDelay || 1200;
            debounceTimer = setTimeout(() => {
              executeAutoSave('Real-time background auto-save');
            }, delay);
          } else {
            const intervalMs = Math.max(5000, (store.autoSaveInterval || 30) * 1000);
            debounceTimer = setTimeout(() => {
              executeAutoSave(`Background periodic auto-save (${store.autoSaveInterval}s)`);
            }, intervalMs);
          }
        };

        const setupPeriodicInterval = () => {
          if (periodicTimer) {
            clearInterval(periodicTimer);
            periodicTimer = null;
          }
          const store = useWorkspaceStore.getState();
          if (store.autoSaveEnabled && store.autoSaveMode === 'periodic') {
            const intervalMs = Math.max(5000, (store.autoSaveInterval || 30) * 1000);
            periodicTimer = setInterval(() => {
              if (hasChanged) {
                executeAutoSave(`Background periodic auto-save (${store.autoSaveInterval}s)`);
              }
            }, intervalMs);
          }
        };

        setupPeriodicInterval();

        unsubscribeStore = useWorkspaceStore.subscribe((state, prevState) => {
          if (
            state.autoSaveMode !== prevState.autoSaveMode ||
            state.autoSaveInterval !== prevState.autoSaveInterval ||
            state.autoSaveEnabled !== prevState.autoSaveEnabled ||
            state.autoSaveRealtimeDelay !== prevState.autoSaveRealtimeDelay
          ) {
            setupPeriodicInterval();
            if (hasChanged && state.autoSaveEnabled) {
              scheduleAutoSave();
            }
          }
        });

        const persistLocalDraftNow = async () => {
          if (!modelerRef.current) return;
          try {
            let serialized = '';
            if (type === 'bpmn' || type === 'dmn') {
              const res = await modelerRef.current.saveXML({ format: true });
              serialized = res?.xml || '';
            } else if (type === 'form') {
              const schema = modelerRef.current.saveSchema
                ? await modelerRef.current.saveSchema()
                : modelerRef.current.getSchema();
              serialized = JSON.stringify(schema, null, 2);
            }
            if (serialized) {
              saveLocalModelDraft(type, serialized);
            }
          } catch (err) {
            console.warn(`[useModeler] LocalStorage draft auto-save skipped for ${type}:`, err);
          }
        };

        const scheduleLocalDraftPersist = () => {
          if (localDraftTimer) {
            clearTimeout(localDraftTimer);
          }
          localDraftTimer = setTimeout(() => {
            localDraftTimer = null;
            void persistLocalDraftNow();
          }, 350);
        };

        handleBeforeUnload = () => {
          if (!hasChanged || !modelerRef.current) return;
          try {
            if (type === 'form') {
              const schema = modelerRef.current.saveSchema
                ? modelerRef.current.saveSchema()
                : modelerRef.current.getSchema();
              if (schema && typeof schema === 'object') {
                saveLocalModelDraft(type, JSON.stringify(schema, null, 2));
              }
            } else if (typeof modelerRef.current.saveXML === 'function') {
              void modelerRef.current.saveXML({ format: true }).then((res: any) => {
                if (res?.xml) saveLocalModelDraft(type, res.xml);
              }).catch(() => {});
            }
          } catch {
            // ignore beforeunload errors
          }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);

        const notifyModelChanged = debounce(() => {
          window.dispatchEvent(new CustomEvent('model-content-changed', { detail: { tab: type } }));
        }, 350);

        const handleCommandStackChanged = () => {
          if (isRemoteUpdate) return;
          hasChanged = true;
          useWorkspaceStore.getState().setUnsavedChanges(type, true);
          notifyModelChanged();
          scheduleLocalDraftPersist();
          scheduleAutoSave();
        };

        window.dispatchEvent(new CustomEvent('model-content-changed', { detail: { tab: type } }));

        const attachCommandStack = () => {
          if (type === 'form') {
            if (m && typeof m.on === 'function') {
              m.on('changed', handleCommandStackChanged);
            }
            return;
          }
          const eb = getEventBus();
          if (eb) {
             eb.on('commandStack.changed', handleCommandStackChanged);
          }
        };

        if (type === 'dmn') {
           m.on('views.changed', attachCommandStack);
        } else {
           attachCommandStack();
        }
      }
    };

    init();

    return () => {
      isMounted = false;

      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (localDraftTimer) {
        clearTimeout(localDraftTimer);
        localDraftTimer = null;
      }
      if (periodicTimer) {
        clearInterval(periodicTimer);
        periodicTimer = null;
      }
      if (unsubscribeStore) {
        unsubscribeStore();
        unsubscribeStore = null;
      }
      if (handleBeforeUnload) {
        window.removeEventListener('beforeunload', handleBeforeUnload);
        handleBeforeUnload = null;
      }
      
      const destroyModeler = () => {
        if (m && typeof m.destroy === 'function') {
           try { m.destroy(); } catch(e) {}
        }
      };

      if (hasChanged && canEdit) {
        try {
          const saveSnap =
            storeActionsRef.current.saveSnapshot ??
            useWorkspaceStore.getState()?.saveSnapshot ??
            useWorkspaceStore.getInitialState?.()?.saveSnapshot;
          if (type === 'bpmn' || type === 'dmn') {
            m.saveXML({ format: true }).then((res: any) => {
              if (res?.xml) {
                saveLocalModelDraft(type, res.xml);
              }
              if (typeof saveSnap === 'function') {
                saveSnap(type, res.xml, userName || 'System', 'Auto-saved on tab switch', 'Draft (Auto)');
              }
              destroyModeler();
            }).catch(() => destroyModeler());
          } else if (type === 'form') {
            const schema = m.saveSchema ? m.saveSchema() : m.getSchema();
            const serializedForm = JSON.stringify(schema, null, 2);
            saveLocalModelDraft(type, serializedForm);
            if (typeof saveSnap === 'function') {
              saveSnap(type, serializedForm, userName || 'System', 'Auto-saved on tab switch', 'Draft (Auto)');
            }
            destroyModeler();
          } else {
            destroyModeler();
          }
        } catch(e) {
          destroyModeler();
        }
      } else {
        destroyModeler();
      }
    };
  }, [container, canEdit, type, initialData]);

  const snapToGrid = useWorkspaceStore(state => state.snapToGrid);

  useEffect(() => {
    if (!modelerRef.current) return;
    try {
      if (type === 'bpmn') {
        const gridSnapping = modelerRef.current.get('gridSnapping', false);
        if (gridSnapping && typeof gridSnapping.setActive === 'function') {
          gridSnapping.setActive(snapToGrid);
        }
      } else if (type === 'dmn') {
        const viewer = modelerRef.current.getActiveViewer ? modelerRef.current.getActiveViewer() : modelerRef.current;
        if (viewer) {
          const gridSnapping = viewer.get('gridSnapping', false);
          if (gridSnapping && typeof gridSnapping.setActive === 'function') {
            gridSnapping.setActive(snapToGrid);
          }
        }
      }
    } catch (err) {
      console.warn('Could not update gridSnapping state', err);
    }
  }, [snapToGrid, type]);

  return { modeler, modelerRef, remoteCursors, isLoading, loadingMessage };
}
