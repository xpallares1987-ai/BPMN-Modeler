import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  X,
  Send,
  Sparkles,
  Globe,
  Zap,
  Trash2,
  Loader2,
  ExternalLink,
  AlertCircle,
  Search,
  Paperclip,
  History,
  Plus,
  Download,
  FileCode2,
  CheckCircle2,
  Pin,
  Tag,
  Timer,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { resolveActiveModelContent } from '../../lib/activeModelResolver';
import { bpmnXml as defaultBpmnXml, dmnXml as defaultDmnXml, formJson as defaultFormJson } from '../../data/schemas';
import { formatUploadBytes } from '../../lib/uploadSanitizer';
import {
  AdvisorChatMessage,
  AdvisorThread,
  SUGGESTED_COMPLIANCE_TAGS,
  createThreadId,
  deleteAdvisorThread,
  deriveThreadTitle,
  exportAdvisorThreadMarkdown,
  listAdvisorThreads,
  normalizeThreadTags,
  saveAdvisorThread,
  toggleAdvisorThreadPin,
  updateAdvisorThreadTags,
} from '../../lib/advisorThreadStore';
import {
  AdvisorThreadFilterMode,
  filterAdvisorThreads,
  summarizeAdvisorThread,
} from '../../lib/advisorThreadFilter';
import {
  parseRateLimitResponse,
  useRateLimitCountdown,
} from '../../hooks/shared/useRateLimitCountdown';

interface LogisticsAiChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-900';

const MAX_CLIENT_ATTACH_CHARS = 45000;

const STARTER_PROMPTS = [
  'Check current IMO IMDG requirements for shipping Class 3 flammable liquids by ocean FCL.',
  'Audit my attached BPMN workflow for missing customs, VGM, or exception-handling gates and bottlenecks.',
  'Compare Incoterms 2020 CIF vs FOB seller responsibilities and suggest DMN decision rules.',
  'What are the latest EU ICS2 filing requirements for maritime containerized cargo?',
];

type InspectableTab = 'bpmn' | 'dmn' | 'form';

function resolveTargetModelTab(activeTab: string): InspectableTab {
  if (activeTab === 'dmn') return 'dmn';
  if (activeTab === 'form') return 'form';
  return 'bpmn';
}

function formatModelLabel(tab: InspectableTab): string {
  if (tab === 'dmn') return 'DMN Decision Table';
  if (tab === 'form') return 'Form JSON Schema';
  return 'BPMN Process XML';
}

export default function LogisticsAiChatDrawer({
  isOpen,
  onClose,
  activeTab,
}: LogisticsAiChatDrawerProps) {
  const [threadId, setThreadId] = useState<string>(() => createThreadId());
  const [threadCreatedAt, setThreadCreatedAt] = useState<number>(() => Date.now());
  const [threadPinned, setThreadPinned] = useState<boolean>(false);
  const [threadTags, setThreadTags] = useState<string[]>([]);
  const [showTagEditor, setShowTagEditor] = useState<boolean>(false);
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [messages, setMessages] = useState<AdvisorChatMessage[]>([]);
  const [savedThreads, setSavedThreads] = useState<AdvisorThread[]>([]);
  const [showHistoryList, setShowHistoryList] = useState<boolean>(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState<string>('');
  const [threadFilterMode, setThreadFilterMode] = useState<AdvisorThreadFilterMode>('all');
  const [isLoadingThreads, setIsLoadingThreads] = useState<boolean>(false);
  const [hasLoadedInitialThread, setHasLoadedInitialThread] = useState<boolean>(false);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'standard' | 'fast'>('standard');
  const [useSearchGrounding, setUseSearchGrounding] = useState<boolean>(true);
  const [attachActiveModel, setAttachActiveModel] = useState<boolean>(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const {
    retryAfterSeconds,
    isRateLimited,
    rateLimitMessage,
    formattedCountdown,
    startCountdown,
    clearCountdown,
  } = useRateLimitCountdown();

  const threadEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const targetModelTab = resolveTargetModelTab(activeTab);

  const refreshSavedThreads = useCallback(async (autoSelectLatest = false) => {
    setIsLoadingThreads(true);
    try {
      const threads = await listAdvisorThreads();
      setSavedThreads(threads);
      if (autoSelectLatest && threads.length > 0) {
        const latest = threads[0];
        setThreadId(latest.id);
        setThreadCreatedAt(latest.createdAt);
        setThreadPinned(Boolean(latest.pinned));
        setThreadTags(normalizeThreadTags(latest.tags));
        setMessages(latest.messages);
      }
    } finally {
      setIsLoadingThreads(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (!hasLoadedInitialThread) {
      setHasLoadedInitialThread(true);
      refreshSavedThreads(true);
    } else {
      refreshSavedThreads(false);
    }
  }, [isOpen, hasLoadedInitialThread, refreshSavedThreads]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => textareaRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showHistoryList) {
          setShowHistoryList(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, showHistoryList]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!exportNotice) return;
    const timer = setTimeout(() => setExportNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [exportNotice]);

  const threadFilterStats = useMemo(() => {
    let pinned = 0;
    let audits = 0;
    let citations = 0;
    for (const thread of savedThreads) {
      const summary = summarizeAdvisorThread(thread);
      if (summary.isPinned) pinned += 1;
      if (summary.hasAudit) audits += 1;
      if (summary.hasCitations) citations += 1;
    }
    return { total: savedThreads.length, pinned, audits, citations };
  }, [savedThreads]);

  const filteredSavedThreads = useMemo(() => {
    return filterAdvisorThreads(savedThreads, threadSearchQuery, threadFilterMode);
  }, [savedThreads, threadSearchQuery, threadFilterMode]);

  if (!isOpen) return null;

  const buildWorkspaceContext = () => {
    const state = useWorkspaceStore.getState();
    return {
      activeTab,
      projectName: state.modelMetadata?.bpmn?.title || 'Ocean Freight FCL',
      models: {
        bpmnTitle: state.modelMetadata?.bpmn?.title,
        dmnTitle: state.modelMetadata?.dmn?.title,
        formTitle: state.modelMetadata?.form?.title,
      },
      snapshotCounts: {
        bpmn: state.bpmnVersions?.length || 0,
        dmn: state.dmnVersions?.length || 0,
        form: state.formVersions?.length || 0,
      },
      resourceCount: state.logisticsResources?.length || 0,
      assignedTaskCount: Object.keys(state.taskResourceAssignments || {}).length,
    };
  };

  const resolveAttachmentPayload = async () => {
    const state = useWorkspaceStore.getState();
    const versions =
      targetModelTab === 'bpmn'
        ? state.bpmnVersions
        : targetModelTab === 'dmn'
          ? state.dmnVersions
          : state.formVersions;
    const fallback =
      targetModelTab === 'bpmn'
        ? defaultBpmnXml
        : targetModelTab === 'dmn'
          ? defaultDmnXml
          : JSON.stringify(defaultFormJson, null, 2);

    const resolved = await resolveActiveModelContent(targetModelTab, versions, fallback);
    const rawContent = resolved.content || '';
    const sizeBytes = new Blob([rawContent]).size;
    const truncated = rawContent.length > MAX_CLIENT_ATTACH_CHARS;
    const title = state.modelMetadata?.[targetModelTab]?.title;

    return {
      requestPayload: {
        type: targetModelTab,
        title,
        content: rawContent.slice(0, MAX_CLIENT_ATTACH_CHARS),
        truncated,
      },
      badge: {
        type: targetModelTab,
        title,
        sizeBytes,
        truncated,
      },
    };
  };

  const persistThreadState = async (
    id: string,
    createdAt: number,
    nextMessages: AdvisorChatMessage[],
    pinned = threadPinned,
    tags = threadTags
  ) => {
    if (nextMessages.length === 0) return;
    const threadRecord: AdvisorThread = {
      id,
      title: deriveThreadTitle(nextMessages),
      createdAt,
      updatedAt: Date.now(),
      messages: nextMessages,
      pinned,
      tags: normalizeThreadTags(tags),
    };
    await saveAdvisorThread(threadRecord);
    const refreshed = await listAdvisorThreads();
    setSavedThreads(refreshed);
  };

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || isSending || isRateLimited) return;

    setError(null);
    setIsSending(true);

    let attachment: Awaited<ReturnType<typeof resolveAttachmentPayload>> | null = null;
    if (attachActiveModel) {
      try {
        attachment = await resolveAttachmentPayload();
      } catch (err) {
        console.warn('[LogisticsAiChatDrawer] Could not capture active model:', err);
      }
    }

    const userMsg: AdvisorChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: Date.now(),
      attachedModel: attachment?.badge,
    };

    const nextHistory = [...messages, userMsg];
    const currentId = threadId;
    const currentCreatedAt = messages.length === 0 ? Date.now() : threadCreatedAt;
    if (messages.length === 0) {
      setThreadCreatedAt(currentCreatedAt);
    }

    setMessages(nextHistory);
    setInput('');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          mode,
          useSearchGrounding,
          workspaceContext: buildWorkspaceContext(),
          attachedModel: attachment?.requestPayload,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const rateLimitInfo = parseRateLimitResponse(response, data);
      if (rateLimitInfo.isRateLimited) {
        startCountdown(rateLimitInfo.retryAfterSeconds, rateLimitInfo.message);
        await persistThreadState(currentId, currentCreatedAt, nextHistory);
        return;
      }

      if (!response.ok) {
        throw new Error(data?.error || `Request failed with status ${response.status}`);
      }

      clearCountdown();
      const assistantMsg: AdvisorChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: data.reply,
        timestamp: Date.now(),
        modelUsed: data.modelUsed,
        grounded: Boolean(data.grounded),
        groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
        searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
      };
      const updatedMessages = [...nextHistory, assistantMsg];
      setMessages(updatedMessages);
      await persistThreadState(currentId, currentCreatedAt, updatedMessages);
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the SCM & Process Advisor.');
      await persistThreadState(currentId, currentCreatedAt, nextHistory);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleStartNewThread = () => {
    if (isSending) return;
    setThreadId(createThreadId());
    setThreadCreatedAt(Date.now());
    setThreadPinned(false);
    setThreadTags([]);
    setShowTagEditor(false);
    setMessages([]);
    setError(null);
    setShowHistoryList(false);
  };

  const handleSelectThread = (thread: AdvisorThread) => {
    if (isSending) return;
    setThreadId(thread.id);
    setThreadCreatedAt(thread.createdAt);
    setThreadPinned(Boolean(thread.pinned));
    setThreadTags(normalizeThreadTags(thread.tags));
    setShowTagEditor(false);
    setMessages(thread.messages);
    setError(null);
    setShowHistoryList(false);
  };

  const handleTogglePinThread = async (targetId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isSending) return;

    const existsInDb = savedThreads.some((t) => t.id === targetId);
    if (existsInDb) {
      const nextPinned = await toggleAdvisorThreadPin(targetId);
      if (targetId === threadId) {
        setThreadPinned(nextPinned);
      }
      const refreshed = await listAdvisorThreads();
      setSavedThreads(refreshed);
      setExportNotice(
        nextPinned
          ? 'Thread pinned — protected from local storage pruning'
          : 'Thread unpinned'
      );
    } else if (targetId === threadId) {
      const nextPinned = !threadPinned;
      setThreadPinned(nextPinned);
      if (messages.length > 0) {
        await persistThreadState(threadId, threadCreatedAt, messages, nextPinned, threadTags);
      }
    }
  };

  const handleUpdateCurrentTags = async (nextTags: string[]) => {
    const clean = normalizeThreadTags(nextTags);
    setThreadTags(clean);
    if (messages.length > 0) {
      await updateAdvisorThreadTags(threadId, clean);
      const refreshed = await listAdvisorThreads();
      setSavedThreads(refreshed);
    }
  };

  const handleAddTag = async (rawTag: string) => {
    const trimmed = rawTag.trim();
    if (!trimmed) return;
    await handleUpdateCurrentTags([...threadTags, trimmed]);
    setCustomTagInput('');
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    await handleUpdateCurrentTags(
      threadTags.filter((t) => t.toLowerCase() !== tagToRemove.toLowerCase())
    );
  };

  const handleDeleteThread = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isSending) return;
    await deleteAdvisorThread(id);
    const remaining = await listAdvisorThreads();
    setSavedThreads(remaining);
    if (id === threadId) {
      if (remaining.length > 0) {
        setThreadId(remaining[0].id);
        setThreadCreatedAt(remaining[0].createdAt);
        setThreadPinned(Boolean(remaining[0].pinned));
        setThreadTags(normalizeThreadTags(remaining[0].tags));
        setMessages(remaining[0].messages);
      } else {
        setThreadId(createThreadId());
        setThreadCreatedAt(Date.now());
        setThreadPinned(false);
        setThreadTags([]);
        setMessages([]);
      }
      setError(null);
    }
  };

  const handleExportMarkdown = () => {
    if (messages.length === 0) return;
    const fileName = exportAdvisorThreadMarkdown({
      id: threadId,
      title: deriveThreadTitle(messages),
      createdAt: threadCreatedAt,
      updatedAt: Date.now(),
      messages,
      pinned: threadPinned,
      tags: threadTags,
    });
    setExportNotice(`Exported ${fileName}`);
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex justify-end bg-gray-950/35 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-advisor-drawer-title"
    >
      <aside className="w-full max-w-md h-full bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col text-gray-900 dark:text-gray-100">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="ai-advisor-drawer-title"
                className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate"
              >
                SCM &amp; Process Advisor
              </h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                Multi-turn modeling &amp; compliance assistant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              id="ai-chat-new-thread-btn"
              onClick={handleStartNewThread}
              disabled={isSending}
              className={`p-1.5 text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING}`}
              title="Start new conversation thread"
              aria-label="Start new conversation thread"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              id="ai-chat-history-btn"
              onClick={() => setShowHistoryList((prev) => !prev)}
              disabled={isSending}
              className={`relative p-1.5 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                showHistoryList
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
              title={`Saved threads (${savedThreads.length})`}
              aria-label="Toggle saved conversation threads"
              aria-expanded={showHistoryList}
            >
              <History className="w-4 h-4" />
              {savedThreads.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {savedThreads.length > 9 ? '9+' : savedThreads.length}
                </span>
              )}
            </button>
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  id="ai-chat-pin-thread-btn"
                  onClick={() => handleTogglePinThread(threadId)}
                  disabled={isSending}
                  className={`p-1.5 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                    threadPinned
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                      : 'text-gray-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                  title={
                    threadPinned
                      ? 'Pinned (protected from pruning) — click to unpin'
                      : 'Pin thread so it never ages out of local storage'
                  }
                  aria-label={threadPinned ? 'Unpin current thread' : 'Pin current thread'}
                  aria-pressed={threadPinned}
                >
                  <Pin className={`w-4 h-4 ${threadPinned ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  id="ai-chat-tags-btn"
                  onClick={() => setShowTagEditor((prev) => !prev)}
                  disabled={isSending}
                  className={`relative p-1.5 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                    showTagEditor || threadTags.length > 0
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                      : 'text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                  title="Attach compliance labels (e.g., IMDG, ICS2, Incoterms)"
                  aria-label="Manage thread labels"
                  aria-expanded={showTagEditor}
                >
                  <Tag className="w-4 h-4" />
                  {threadTags.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center">
                      {threadTags.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  id="ai-chat-export-md-btn"
                  onClick={handleExportMarkdown}
                  className={`p-1.5 text-gray-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors ${FOCUS_RING}`}
                  title="Export conversation & web sources as Markdown"
                  aria-label="Export conversation as Markdown"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteThread(threadId)}
                  disabled={isSending}
                  className={`p-1.5 text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING}`}
                  title="Delete current thread"
                  aria-label="Delete current thread"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors ${FOCUS_RING}`}
              aria-label="Close advisor drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode & Google Search Grounding Controls */}
        <div className="px-4 py-2.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => setMode('standard')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                mode === 'standard' || useSearchGrounding
                  ? 'bg-white dark:bg-gray-900 text-blue-700 dark:text-blue-400 shadow-2xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
              title="Balanced reasoning model (required when Web Grounding is on)"
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('fast');
                setUseSearchGrounding(false);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                mode === 'fast' && !useSearchGrounding
                  ? 'bg-white dark:bg-gray-900 text-amber-700 dark:text-amber-400 shadow-2xs'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
              }`}
              title="Fast low-latency replies without live web search"
            >
              <Zap className="w-3 h-3" />
              <span>Fast</span>
            </button>
          </div>

          <button
            type="button"
            id="ai-chat-search-grounding-toggle"
            role="switch"
            aria-checked={useSearchGrounding}
            onClick={() => {
              const next = !useSearchGrounding;
              setUseSearchGrounding(next);
              if (next) setMode('standard');
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
              useSearchGrounding
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
            title="Ground answers with live Google Search results and source links"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Search Grounding: {useSearchGrounding ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Active Thread Pin & Compliance Tag Editor */}
        {messages.length > 0 && (showTagEditor || threadTags.length > 0 || threadPinned) && (
          <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/80 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {threadPinned && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[10px] font-semibold">
                  <Pin className="w-2.5 h-2.5 fill-current" />
                  Pinned
                </span>
              )}
              {threadTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-200 text-[10px] font-semibold"
                >
                  <Tag className="w-2.5 h-2.5" />
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-rose-600 dark:hover:text-rose-300 ml-0.5"
                    aria-label={`Remove label ${tag}`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
              {!showTagEditor && (
                <button
                  type="button"
                  onClick={() => setShowTagEditor(true)}
                  className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline px-1"
                >
                  + Label
                </button>
              )}
            </div>

            {showTagEditor && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <input
                    id="advisor-custom-tag-input"
                    type="text"
                    value={customTagInput}
                    maxLength={24}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag(customTagInput);
                      }
                    }}
                    placeholder="Add custom label (e.g., IMDG, ICS2)..."
                    className="flex-1 text-[11px] px-2.5 py-1 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTag(customTagInput)}
                    disabled={!customTagInput.trim()}
                    className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[10px] font-semibold transition-colors"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {SUGGESTED_COMPLIANCE_TAGS.filter(
                    (preset) => !threadTags.some((t) => t.toLowerCase() === preset.toLowerCase())
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleAddTag(preset)}
                      className="px-1.5 py-0.5 rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:border-indigo-400 text-[10px] text-gray-600 dark:text-gray-300 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Export / Pin feedback bar */}
        {exportNotice && (
          <div
            role="status"
            className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-medium flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{exportNotice}</span>
          </div>
        )}

        {/* Collapsible IndexedDB Recent Threads Panel */}
        {showHistoryList && (
          <div className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-900/95 max-h-72 flex flex-col">
            <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-gray-200/70 dark:border-gray-800/80">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Recent Threads ({filteredSavedThreads.length}/{savedThreads.length})
                </span>
                <button
                  type="button"
                  onClick={handleStartNewThread}
                  className={`text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline rounded px-1 ${FOCUS_RING}`}
                >
                  + New Thread
                </button>
              </div>

              {savedThreads.length > 0 && (
                <>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="advisor-thread-search-input"
                      type="text"
                      value={threadSearchQuery}
                      onChange={(e) => setThreadSearchQuery(e.target.value)}
                      placeholder="Search past audits, keywords, or citations..."
                      className="w-full text-[11px] pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {threadSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setThreadSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                        aria-label="Clear thread search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: `All (${threadFilterStats.total})` },
                        { id: 'pinned', label: `Pinned (${threadFilterStats.pinned})` },
                        { id: 'audits', label: `Audits (${threadFilterStats.audits})` },
                        { id: 'citations', label: `Sources (${threadFilterStats.citations})` },
                      ] as { id: AdvisorThreadFilterMode; label: string }[]
                    ).map((chip) => {
                      const active = threadFilterMode === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setThreadFilterMode(chip.id)}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${FOCUS_RING} ${
                            active
                              ? 'bg-blue-600 text-white shadow-2xs'
                              : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="overflow-y-auto px-3 py-2 space-y-1.5">
              {isLoadingThreads ? (
                <div className="py-3 flex items-center justify-center gap-2 text-xs text-gray-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading saved threads...</span>
                </div>
              ) : savedThreads.length === 0 ? (
                <p className="text-[11px] text-gray-500 dark:text-gray-400 px-1 py-2">
                  No saved conversations yet. Your chats are stored automatically in IndexedDB.
                </p>
              ) : filteredSavedThreads.length === 0 ? (
                <div className="py-3 px-2 text-center space-y-1.5">
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    No saved threads match your search or filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setThreadSearchQuery('');
                      setThreadFilterMode('all');
                    }}
                    className={`text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline rounded px-1.5 py-0.5 ${FOCUS_RING}`}
                  >
                    Clear search &amp; filter
                  </button>
                </div>
              ) : (
                filteredSavedThreads.map((t) => {
                  const isCurrent = t.id === threadId;
                  const summary = summarizeAdvisorThread(t);
                  return (
                    <div
                      key={t.id}
                      onClick={() => handleSelectThread(t)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectThread(t);
                        }
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${FOCUS_RING} ${
                        isCurrent
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800'
                          : 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700/80 hover:border-gray-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {summary.isPinned && (
                            <Pin className="w-3 h-3 text-amber-500 fill-current shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {t.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                          <span>
                            {t.messages.length} msg{t.messages.length === 1 ? '' : 's'} ·{' '}
                            {new Date(t.updatedAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {summary.attachedModelTypes.map((modelType) => (
                            <span
                              key={modelType}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-semibold uppercase text-[9px]"
                            >
                              <FileCode2 className="w-2.5 h-2.5" />
                              {modelType}
                            </span>
                          ))}
                          {summary.citationCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-[9px]">
                              <Globe className="w-2.5 h-2.5" />
                              {summary.citationCount}
                            </span>
                          )}
                          {summary.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setThreadSearchQuery(tag);
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400 text-[9px] font-semibold"
                              title={`Filter threads by label "${tag}"`}
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleTogglePinThread(t.id, e)}
                          className={`p-1 rounded transition-colors ${FOCUS_RING} ${
                            summary.isPinned
                              ? 'text-amber-500 hover:text-amber-600'
                              : 'text-gray-400 hover:text-amber-500'
                          }`}
                          title={summary.isPinned ? 'Unpin thread' : 'Pin thread (protect from pruning)'}
                          aria-label={summary.isPinned ? `Unpin ${t.title}` : `Pin ${t.title}`}
                        >
                          <Pin className={`w-3.5 h-3.5 ${summary.isPinned ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteThread(t.id, e)}
                          className={`p-1 text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 rounded ${FOCUS_RING}`}
                          title="Delete thread"
                          aria-label={`Delete thread ${t.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 py-4">
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 space-y-1.5">
                <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Ask about workflows, DMN FEEL rules, or live freight regulations
                </div>
                <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80 leading-relaxed">
                  Conversations save locally in IndexedDB and export to Markdown with citations.
                  Enable <strong>Attach active model</strong> below to run targeted compliance and
                  bottleneck audits on your current BPMN, DMN, or Form canvas.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  Quick Prompts
                </div>
                <div className="space-y-1.5">
                  {STARTER_PROMPTS.map((prompt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className={`w-full text-left p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 hover:border-blue-300 dark:hover:border-blue-800 text-xs text-gray-700 dark:text-gray-300 transition-colors ${FOCUS_RING}`}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-blue-600 text-white rounded-br-sm'
                        : 'bg-gray-100 dark:bg-gray-800/90 text-gray-900 dark:text-gray-100 border border-gray-200/80 dark:border-gray-700/80 rounded-bl-sm'
                    }`}
                  >
                    {isUser && msg.attachedModel && (
                      <div className="mb-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-700/70 text-blue-100 text-[10px] font-medium">
                        <FileCode2 className="w-3 h-3 shrink-0" />
                        <span>
                          Attached {msg.attachedModel.type.toUpperCase()} ·{' '}
                          {formatUploadBytes(msg.attachedModel.sizeBytes)}
                          {msg.attachedModel.truncated ? ' (trimmed)' : ''}
                        </span>
                      </div>
                    )}

                    {isUser ? (
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    ) : (
                      <div className="prose prose-xs dark:prose-invert max-w-none [&_p]:my-1.5 [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0.5 [&_pre]:p-2 [&_pre]:rounded-lg [&_pre]:bg-gray-900 [&_pre]:text-gray-100 [&_pre]:overflow-x-auto [&_code]:text-[11px] [&_h1]:text-sm [&_h2]:text-xs [&_h3]:text-xs [&_table]:text-[11px]">
                        <Markdown>{msg.text}</Markdown>
                      </div>
                    )}

                    {/* Grounded Search Citations */}
                    {!isUser && msg.groundingSources && msg.groundingSources.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-gray-200/80 dark:border-gray-700/80 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          <Globe className="w-3 h-3" />
                          <span>Verified Web Sources ({msg.groundingSources.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.groundingSources.map((src, i) => (
                            <a
                              key={src.uri + i}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500 text-[10px] font-medium text-blue-700 dark:text-blue-400 max-w-full transition-colors ${FOCUS_RING}`}
                              title={src.uri}
                            >
                              <span className="truncate max-w-[200px]">{src.title}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ))}
                        </div>
                        {msg.searchQueries && msg.searchQueries.length > 0 && (
                          <div className="flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-400 pt-0.5">
                            <Search className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">
                              Searched: {msg.searchQueries.join(' · ')}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-1 px-1 flex items-center gap-2 text-[10px] text-gray-400 dark:text-gray-500">
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {!isUser && msg.grounded && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        · Web Grounded
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2.5 w-fit">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
              <span>
                {attachActiveModel
                  ? `Inspecting active ${targetModelTab.toUpperCase()} model...`
                  : useSearchGrounding
                    ? 'Searching web & drafting grounded response...'
                    : 'Thinking...'}
              </span>
            </div>
          )}

          {isRateLimited && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5"
            >
              <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Rate Limit Cooldown Active</span>
                  <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-100 text-[11px]">
                    Retry in {formattedCountdown}
                  </span>
                </div>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  {rateLimitMessage || 'Too many requests in a short window. You can send again as soon as the timer reaches 0.'}
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Composer with Opt-in Active Model Attachment */}
        <div className="p-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/90 space-y-2">
          <label
            htmlFor="ai-chat-attach-model-checkbox"
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
              attachActiveModel
                ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200'
                : 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600'
            }`}
          >
            <input
              id="ai-chat-attach-model-checkbox"
              type="checkbox"
              checked={attachActiveModel}
              disabled={isSending}
              onChange={(e) => setAttachActiveModel(e.target.checked)}
              className={`rounded border-gray-300 dark:border-gray-600 text-indigo-600 ${FOCUS_RING}`}
            />
            <Paperclip className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
            <span className="truncate font-medium">
              Attach active <strong>{formatModelLabel(targetModelTab)}</strong> for audit
            </span>
          </label>

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              id="ai-chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSending}
              placeholder={
                attachActiveModel
                  ? `Ask to audit or optimize your active ${targetModelTab.toUpperCase()} model...`
                  : 'Ask about BPMN flows, DMN rules, Incoterms, customs...'
              }
              className="flex-1 resize-none rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
            />
            <button
              type="button"
              id="ai-chat-send-btn"
              onClick={() => sendMessage()}
              disabled={isSending || isRateLimited || !input.trim()}
              className={`p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-500 text-white transition-colors shrink-0 ${FOCUS_RING}`}
              aria-label={isRateLimited ? `Rate limited — retry in ${retryAfterSeconds}s` : 'Send message'}
              title={isRateLimited ? `Retry available in ${formattedCountdown}` : 'Send message (Enter)'}
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isRateLimited ? (
                <span className="text-[11px] font-mono tabular-nums font-bold px-0.5">
                  {retryAfterSeconds}s
                </span>
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] text-gray-400 dark:text-gray-500 px-0.5">
            <span>Enter to send · Shift+Enter for new line</span>
            <span>Saved in IndexedDB</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
