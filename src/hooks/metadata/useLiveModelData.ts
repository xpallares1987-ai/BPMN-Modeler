import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VersionSnapshot } from '../../lib/storage';
import { useWorkspaceStore, type WorkspaceState } from '../../store/workspaceStore';
import { resolveVersionPayload } from '../../config/modelerUtils';
import { bpmnXml, dmnXml, formJson } from '../../data/schemas';

const EMPTY_VERSIONS: VersionSnapshot[] = [];

/**
 * Event-driven subscription hook for the Metadata Panel.
 * Replaces 1s/2s setInterval polling loops with reactive Zustand version selectors
 * and debounced `model-content-changed` / `provide-model-xml` events.
 */
export function useLiveModelData(activeTab: string, isOpen: boolean) {
  const selectHistoryList = useCallback(
    (state: WorkspaceState): VersionSnapshot[] => {
      if (activeTab === 'bpmn') return state.bpmnVersions ?? EMPTY_VERSIONS;
      if (activeTab === 'dmn') return state.dmnVersions ?? EMPTY_VERSIONS;
      if (activeTab === 'form') return state.formVersions ?? EMPTY_VERSIONS;
      return EMPTY_VERSIONS;
    },
    [activeTab]
  );

  const historyList = useWorkspaceStore(selectHistoryList);

  const latest = historyList.length > 0 ? historyList[0] : null;
  const latestId = latest?.id || null;

  const [liveXml, setLiveXml] = useState<string | null>(null);
  const [resolvedLatestPayload, setResolvedLatestPayload] = useState<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset live buffer when switching tabs
  useEffect(() => {
    setLiveXml(null);
    setResolvedLatestPayload(null);
  }, [activeTab]);

  // Event-driven live XML/JSON sync: requests once on open/tab change or snapshot change,
  // and re-requests only when the modeler emits a debounced `model-content-changed` event.
  useEffect(() => {
    if (!isOpen) return;
    if (activeTab !== 'bpmn' && activeTab !== 'dmn' && activeTab !== 'form') return;

    const requestXml = () => {
      window.dispatchEvent(new CustomEvent('request-model-xml', { detail: { tab: activeTab } }));
    };

    const handleXmlResponse = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab === activeTab && typeof detail?.xml === 'string') {
        setLiveXml(detail.xml);
      }
    };

    const handleModelChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab !== activeTab) return;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(requestXml, 300);
    };

    window.addEventListener('provide-model-xml', handleXmlResponse);
    window.addEventListener('model-content-changed', handleModelChanged);

    // Initial fetch when panel opens, tab switches, or a new snapshot is saved
    requestXml();

    return () => {
      window.removeEventListener('provide-model-xml', handleXmlResponse);
      window.removeEventListener('model-content-changed', handleModelChanged);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [activeTab, isOpen, latestId]);

  // Lazily hydrate latest snapshot payload from IndexedDB if liveXml has not arrived yet
  useEffect(() => {
    if (!isOpen || !latest) {
      setResolvedLatestPayload(null);
      return;
    }
    if (latest.data) {
      setResolvedLatestPayload(latest.data);
      return;
    }
    let cancelled = false;
    resolveVersionPayload(latest).then((payload) => {
      if (!cancelled && payload) {
        setResolvedLatestPayload(payload);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, latest]);

  const rawModelData = useMemo(() => {
    if (liveXml) return liveXml;
    if (resolvedLatestPayload) return resolvedLatestPayload;
    if (activeTab === 'bpmn') return bpmnXml;
    if (activeTab === 'dmn') return dmnXml;
    if (activeTab === 'form') return JSON.stringify(formJson);
    return '';
  }, [liveXml, resolvedLatestPayload, activeTab]);

  return useMemo(
    () => ({
      historyList,
      latest,
      rawModelData,
    }),
    [historyList, latest, rawModelData]
  );
}
