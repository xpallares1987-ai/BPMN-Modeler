/**
 * @fileoverview Shared helper for reading active in-memory diagram/form payloads
 * from mounted modeler tabs via the `request-model-xml` / `provide-model-xml`
 * event bridge, with automatic fallback to the latest IndexedDB snapshot or template.
 */

import { resolveVersionPayload } from '../config/modelerUtils';
import { ModelType, VersionSnapshot } from './storage';

/**
 * Attempts to read the live in-memory diagram/schema from a mounted tab via
 * the `request-model-xml` / `provide-model-xml` window event bridge.
 */
export function requestLiveModelContent(tab: ModelType, timeoutMs = 220): Promise<string | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('provide-model-xml', onProvide);
      clearTimeout(timer);
      resolve(value);
    };
    const onProvide = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab === tab && typeof detail?.xml === 'string' && detail.xml.trim().length > 0) {
        finish(detail.xml);
      }
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    window.addEventListener('provide-model-xml', onProvide);
    window.dispatchEvent(new CustomEvent('request-model-xml', { detail: { tab } }));
  });
}

/**
 * Resolves the active content for a workspace model tab, prioritizing the live
 * mounted canvas, then the latest valid persisted snapshot, then the provided fallback.
 */
export async function resolveActiveModelContent(
  tab: ModelType,
  versions: VersionSnapshot[],
  fallback: string
): Promise<{ content: string; source: 'live-canvas' | 'latest-snapshot' | 'default-template' }> {
  const live = await requestLiveModelContent(tab);
  if (live) {
    return { content: live, source: 'live-canvas' };
  }
  if (versions.length > 0) {
    const latestPayload = await resolveVersionPayload(versions[0]);
    if (latestPayload && latestPayload.trim().length > 0) {
      return { content: latestPayload, source: 'latest-snapshot' };
    }
  }
  return { content: fallback, source: 'default-template' };
}
