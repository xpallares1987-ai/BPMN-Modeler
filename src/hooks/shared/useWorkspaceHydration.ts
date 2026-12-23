import { useEffect, useState } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

const HYDRATION_FALLBACK_TIMEOUT_MS = 2500;

/**
 * Tracks Zustand IndexedDB persistence hydration readiness so workspace views can wait
 * for persisted snapshots, bookmarks, and metadata before rendering starter defaults.
 * Includes a fallback timeout so restricted environments (e.g. blocked IndexedDB) never hang.
 */
export function useWorkspaceHydration(): boolean {
  const [hasHydrated, setHasHydrated] = useState<boolean>(() => {
    try {
      return Boolean(useWorkspaceStore.persist?.hasHydrated?.());
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (hasHydrated) return;

    const persistApi = useWorkspaceStore.persist;
    if (!persistApi) {
      setHasHydrated(true);
      return;
    }

    if (persistApi.hasHydrated()) {
      setHasHydrated(true);
      return;
    }

    const unsubscribe = persistApi.onFinishHydration(() => {
      setHasHydrated(true);
    });

    const fallbackTimer = setTimeout(() => {
      setHasHydrated(true);
    }, HYDRATION_FALLBACK_TIMEOUT_MS);

    return () => {
      unsubscribe?.();
      clearTimeout(fallbackTimer);
    };
  }, [hasHydrated]);

  return hasHydrated;
}
