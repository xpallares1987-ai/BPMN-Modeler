/**
 * @fileoverview Search and filter helpers for saved SCM & Process Advisor threads.
 */

import { AdvisorThread } from './advisorThreadStore';

export type AdvisorThreadFilterMode = 'all' | 'pinned' | 'audits' | 'citations';

export interface AdvisorThreadSummary {
  attachedModelTypes: Array<'bpmn' | 'dmn' | 'form'>;
  citationCount: number;
  hasAudit: boolean;
  hasCitations: boolean;
  isPinned: boolean;
  tags: string[];
}

/**
 * Computes lightweight pin, tag, audit, and citation metadata for a saved Advisor thread.
 */
export function summarizeAdvisorThread(thread: AdvisorThread): AdvisorThreadSummary {
  const modelTypes = new Set<'bpmn' | 'dmn' | 'form'>();
  const uniqueSourceUris = new Set<string>();

  for (const msg of thread.messages) {
    if (msg.attachedModel?.type) {
      modelTypes.add(msg.attachedModel.type);
    }
    if (Array.isArray(msg.groundingSources)) {
      for (const src of msg.groundingSources) {
        if (src?.uri) uniqueSourceUris.add(src.uri);
      }
    }
  }

  return {
    attachedModelTypes: Array.from(modelTypes),
    citationCount: uniqueSourceUris.size,
    hasAudit: modelTypes.size > 0,
    hasCitations: uniqueSourceUris.size > 0,
    isPinned: Boolean(thread.pinned),
    tags: Array.isArray(thread.tags) ? thread.tags : [],
  };
}

/**
 * Filters saved Advisor threads by filter mode (`all`, `pinned`, `audits`, `citations`) and
 * case-insensitive free-text query across title, tags, messages, attached models, and web sources.
 */
export function filterAdvisorThreads(
  threads: AdvisorThread[],
  query: string,
  filterMode: AdvisorThreadFilterMode
): AdvisorThread[] {
  const normalizedQuery = query.trim().toLowerCase();

  return threads.filter((thread) => {
    const summary = summarizeAdvisorThread(thread);

    if (filterMode === 'pinned' && !summary.isPinned) {
      return false;
    }
    if (filterMode === 'audits' && !summary.hasAudit) {
      return false;
    }
    if (filterMode === 'citations' && !summary.hasCitations) {
      return false;
    }

    if (!normalizedQuery) return true;

    if (thread.title.toLowerCase().includes(normalizedQuery)) {
      return true;
    }

    if (summary.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))) {
      return true;
    }

    return thread.messages.some((msg) => {
      if (msg.text.toLowerCase().includes(normalizedQuery)) return true;
      if (msg.attachedModel) {
        if (msg.attachedModel.type.toLowerCase().includes(normalizedQuery)) return true;
        if (msg.attachedModel.title?.toLowerCase().includes(normalizedQuery)) return true;
      }
      if (
        Array.isArray(msg.groundingSources) &&
        msg.groundingSources.some(
          (src) =>
            src.title.toLowerCase().includes(normalizedQuery) ||
            src.uri.toLowerCase().includes(normalizedQuery)
        )
      ) {
        return true;
      }
      if (
        Array.isArray(msg.searchQueries) &&
        msg.searchQueries.some((q) => q.toLowerCase().includes(normalizedQuery))
      ) {
        return true;
      }
      return false;
    });
  });
}
