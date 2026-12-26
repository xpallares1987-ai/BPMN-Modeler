/**
 * @fileoverview IndexedDB persistence and Markdown compliance export utilities
 * for SCM & Process Advisor chat threads.
 */

import { saveAs } from 'file-saver';
import { db } from './db';
import { createSecureId } from './idUtils';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AttachedModelBadge {
  type: 'bpmn' | 'dmn' | 'form';
  title?: string;
  sizeBytes: number;
  truncated?: boolean;
}

export interface AdvisorChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
  modelUsed?: string;
  grounded?: boolean;
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
  attachedModel?: AttachedModelBadge;
}

export interface AdvisorThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: AdvisorChatMessage[];
  pinned?: boolean;
  tags?: string[];
}

const MAX_UNPINNED_THREADS = 20;
const MAX_TAGS_PER_THREAD = 6;
const MAX_TAG_LENGTH = 24;

export const SUGGESTED_COMPLIANCE_TAGS = [
  'IMDG',
  'ICS2',
  'Incoterms',
  'Customs',
  'Hazmat',
  'SLA',
] as const;

export function normalizeThreadTags(tags: string[] | undefined | null): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH);
    if (!trimmed) continue;
    const dedupeKey = trimmed.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    clean.push(trimmed);
    if (clean.length >= MAX_TAGS_PER_THREAD) break;
  }
  return clean;
}

export function createThreadId(): string {
  return createSecureId('adv', 8);
}

export function deriveThreadTitle(messages: AdvisorChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  if (!firstUser) return 'New Advisor Thread';
  const cleaned = firstUser.text.replace(/\s+/g, ' ').trim();
  return cleaned.length > 56 ? `${cleaned.slice(0, 56)}…` : cleaned;
}

/**
 * Loads saved Advisor chat threads sorted with pinned threads first, then newest-first.
 */
export async function listAdvisorThreads(): Promise<AdvisorThread[]> {
  try {
    const records = await db.advisorThreads.orderBy('updatedAt').reverse().toArray();
    const mapped: AdvisorThread[] = records.map((rec) => ({
      id: rec.id,
      title: rec.title,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      messages: Array.isArray(rec.messages) ? rec.messages : [],
      pinned: Boolean(rec.pinned),
      tags: normalizeThreadTags(rec.tags),
    }));

    return mapped.sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return b.updatedAt - a.updatedAt;
    });
  } catch (err) {
    console.warn('[advisorThreadStore] Failed to list threads from IndexedDB:', err);
    return [];
  }
}

/**
 * Persists an Advisor thread in IndexedDB and prunes only oldest *unpinned* threads
 * beyond MAX_UNPINNED_THREADS so pinned compliance audits never age out.
 */
export async function saveAdvisorThread(thread: AdvisorThread): Promise<void> {
  try {
    const existing = await db.advisorThreads.get(thread.id);
    const resolvedPinned =
      thread.pinned !== undefined ? Boolean(thread.pinned) : Boolean(existing?.pinned);
    const resolvedTags =
      thread.tags !== undefined
        ? normalizeThreadTags(thread.tags)
        : normalizeThreadTags(existing?.tags);

    await db.advisorThreads.put({
      id: thread.id,
      title: thread.title,
      createdAt: thread.createdAt,
      updatedAt: thread.updatedAt,
      messages: thread.messages,
      pinned: resolvedPinned,
      tags: resolvedTags,
    });

    const allThreads = await db.advisorThreads.orderBy('updatedAt').toArray();
    const unpinnedThreads = allThreads.filter((t) => !t.pinned);
    if (unpinnedThreads.length > MAX_UNPINNED_THREADS) {
      const toDelete = unpinnedThreads.slice(0, unpinnedThreads.length - MAX_UNPINNED_THREADS);
      if (toDelete.length > 0) {
        await db.advisorThreads.bulkDelete(toDelete.map((t) => t.id));
      }
    }
  } catch (err) {
    console.warn('[advisorThreadStore] Failed to save thread to IndexedDB:', err);
  }
}

/**
 * Toggles the pinned state on a saved Advisor thread. Returns the new pinned state.
 */
export async function toggleAdvisorThreadPin(threadId: string): Promise<boolean> {
  try {
    const existing = await db.advisorThreads.get(threadId);
    if (!existing) return false;
    const nextPinned = !Boolean(existing.pinned);
    await db.advisorThreads.update(threadId, { pinned: nextPinned });
    return nextPinned;
  } catch (err) {
    console.warn('[advisorThreadStore] Failed to toggle pin state:', err);
    return false;
  }
}

/**
 * Updates the custom compliance tags attached to a saved Advisor thread.
 */
export async function updateAdvisorThreadTags(
  threadId: string,
  tags: string[]
): Promise<string[]> {
  const cleanTags = normalizeThreadTags(tags);
  try {
    const existing = await db.advisorThreads.get(threadId);
    if (existing) {
      await db.advisorThreads.update(threadId, { tags: cleanTags });
    }
  } catch (err) {
    console.warn('[advisorThreadStore] Failed to update thread tags:', err);
  }
  return cleanTags;
}

/**
 * Removes a saved Advisor thread from IndexedDB.
 */
export async function deleteAdvisorThread(threadId: string): Promise<void> {
  try {
    await db.advisorThreads.delete(threadId);
  } catch (err) {
    console.warn('[advisorThreadStore] Failed to delete thread from IndexedDB:', err);
  }
}

/**
 * Exports an Advisor conversation thread with all cited web sources as a clean
 * Markdown compliance record.
 */
export function exportAdvisorThreadMarkdown(thread: AdvisorThread): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');

  const slug =
    thread.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'conversation';

  const fileName = `atlas-advisor-${slug}-${stamp}.md`;

  const allUniqueSources = new Map<string, string>();
  const cleanTags = normalizeThreadTags(thread.tags);
  const lines: string[] = [
    `# Atlas-Logistics SCM Advisor — ${thread.title}`,
    '',
    `- **Exported At:** ${now.toISOString()}`,
    `- **Thread Created:** ${new Date(thread.createdAt).toISOString()}`,
    `- **Total Turns:** ${thread.messages.length}`,
    ...(thread.pinned ? ['- **Status:** Pinned Compliance Record'] : []),
    ...(cleanTags.length > 0 ? [`- **Labels:** ${cleanTags.join(', ')}`] : []),
    '',
    '---',
    '',
  ];

  for (const msg of thread.messages) {
    const roleLabel = msg.role === 'user' ? 'User' : 'SCM & Process Advisor';
    const timeStr = new Date(msg.timestamp).toLocaleString();
    const badges: string[] = [];
    if (msg.attachedModel) {
      badges.push(
        `Attached ${msg.attachedModel.type.toUpperCase()}${msg.attachedModel.title ? ` (${msg.attachedModel.title})` : ''}`
      );
    }
    if (msg.grounded) {
      badges.push('Web Grounded');
    }

    lines.push(`## ${roleLabel} — ${timeStr}${badges.length > 0 ? ` [${badges.join(' · ')}]` : ''}`);
    lines.push('');
    lines.push(msg.text);
    lines.push('');

    if (msg.groundingSources && msg.groundingSources.length > 0) {
      lines.push('### Cited Web Sources');
      lines.push('');
      for (const src of msg.groundingSources) {
        allUniqueSources.set(src.uri, src.title);
        lines.push(`- [${src.title}](${src.uri})`);
      }
      lines.push('');
    }

    if (msg.searchQueries && msg.searchQueries.length > 0) {
      lines.push(`> *Search queries:* ${msg.searchQueries.join(' · ')}`);
      lines.push('');
    }
  }

  if (allUniqueSources.size > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## Consolidated Citation Index');
    lines.push('');
    let idx = 1;
    for (const [uri, title] of allUniqueSources.entries()) {
      lines.push(`${idx}. [${title}](${uri})`);
      idx++;
    }
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  saveAs(blob, fileName);
  return fileName;
}
