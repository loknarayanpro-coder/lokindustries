import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  History,
  Mic,
  MicOff,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, streamChatRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../hooks/useVoice';
import { MarkdownRenderer } from '../components/chat/MarkdownRenderer';
import { VoiceOrb } from '../components/ui/VoiceOrb';

const MODES = [
  { id: 'normal', label: 'Normal' },
  { id: 'developer', label: 'Developer' },
  { id: 'study', label: 'Study' },
  { id: 'research', label: 'Research' },
  { id: 'productivity', label: 'Productivity' },
];

export function ChatPage() {
  const { id: routeConversationId } = useParams();
  const navigate = useNavigate();
  const { user, provider } = useAuth();
  const voice = useVoice({ lang: user?.language || 'en-US' });

  const [conversations, setConversations] = useState([]);
  const [search, setSearch] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState(user?.activePersonality || 'normal');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingError, setStreamingError] = useState('');

  const [copiedId, setCopiedId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');

  const abortRef = useRef(null);
  const endRef = useRef(null);
  const textareaRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  const loadConversations = useCallback(async (query = '') => {
    try {
      const data = await apiFetch(
        `/conversations${query ? `?search=${encodeURIComponent(query)}` : ''}`,
      );
      setConversations(data.conversations || []);
    } catch {
      // silent refresh failure
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => loadConversations(search), 180);
    return () => clearTimeout(timer);
  }, [search, loadConversations]);

  useEffect(() => {
    if (!routeConversationId) {
      setActiveConversation(null);
      setMessages([]);
      setStreamingError('');
      setMode(user?.activePersonality || 'normal');
      return;
    }

    let cancelled = false;
    setLoadingChat(true);
    setStreamingError('');
    apiFetch(`/conversations/${routeConversationId}`)
      .then((data) => {
        if (cancelled) return;
        setActiveConversation(data.conversation);
        setMessages(data.conversation.messages || []);
        setMode(data.conversation.personalityMode || user?.activePersonality || 'normal');
      })
      .catch((err) => {
        if (cancelled) return;
        setStreamingError(err.message || 'Could not load conversation');
        setActiveConversation(null);
        setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChat(false);
      });

    return () => {
      cancelled = true;
    };
  }, [routeConversationId, user?.activePersonality]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, isStreaming, scrollToBottom]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
  }, [input]);

  const stopGeneration = () => {
    abortRef.current?.abort();
  };

  const runStream = async ({ conversationId, messageText, regenerate = false }) => {
    if (isStreaming) return;
    setStreamingError('');
    setIsStreaming(true);

    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const controller = new AbortController();
    abortRef.current = controller;

    if (!regenerate) {
      const tempUser = {
        id: `temp-user-${Date.now()}`,
        role: 'user',
        content: messageText,
        status: 'complete',
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [
        ...prev,
        tempUser,
        { id: tempAssistantId, role: 'assistant', content: '', status: 'streaming' },
      ]);
    } else {
      setMessages((prev) => {
        const trimmed = [...prev];
        if (trimmed.length > 0 && trimmed[trimmed.length - 1].role === 'assistant') {
          trimmed.pop();
        }
        return [
          ...trimmed,
          { id: tempAssistantId, role: 'assistant', content: '', status: 'streaming' },
        ];
      });
    }

    let resolvedConversationId = conversationId;

    try {
      await streamChatRequest(
        {
          conversationId,
          message: regenerate ? undefined : messageText,
          personalityMode: mode,
          regenerate,
        },
        {
          signal: controller.signal,
          onEvent(event, payload) {
            if (event === 'meta') {
              resolvedConversationId = payload.conversation.id;
              setActiveConversation(payload.conversation);
              if (!conversationId) {
                navigate(`/chat/${payload.conversation.id}`, { replace: true });
              }
              setMessages((prev) =>
                prev.map((m) => (m.id.startsWith('temp-user-') ? payload.userMessage : m)),
              );
              loadConversations(search);
            } else if (event === 'delta') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId ? { ...m, content: (m.content || '') + payload.content } : m,
                ),
              );
            } else if (event === 'done') {
              setMessages((prev) =>
                prev.map((m) => (m.id === tempAssistantId ? payload.assistantMessage : m)),
              );
              loadConversations(search);
            } else if (event === 'error') {
              setStreamingError(payload.message || 'AI provider returned an error');
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? payload.assistantMessage || { ...m, status: 'error', error: payload.message }
                    : m,
                ),
              );
            }
          },
        },
      );
    } catch (err) {
      if (err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempAssistantId ? { ...m, status: 'stopped' } : m)),
        );
      } else {
        setStreamingError(err.message || 'Failed to stream response');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId ? { ...m, status: 'error', error: err.message } : m,
          ),
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      if (resolvedConversationId) loadConversations(search);
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    await runStream({ conversationId: activeConversation?.id, messageText: trimmed });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSaveEdit = async (msg) => {
    const trimmed = editingDraft.trim();
    if (!trimmed || isStreaming) return;
    try {
      const { message: updated } = await apiFetch(`/messages/${msg.id}`, {
        method: 'PATCH',
        body: { content: trimmed, truncateAfter: true },
      });
      setEditingId(null);
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === msg.id);
        return idx >= 0 ? [...prev.slice(0, idx), updated] : prev;
      });
      await runStream({ conversationId: activeConversation.id, regenerate: true });
    } catch (err) {
      setStreamingError(err.message || 'Could not edit message');
    }
  };

  const handleDeleteConversation = async (convId, e) => {
    e.stopPropagation();
    try {
      await apiFetch(`/conversations/${convId}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversation?.id === convId) navigate('/chat');
    } catch {
      // ignore
    }
  };

  const handleTogglePin = async (conv, e) => {
    e.stopPropagation();
    try {
      await apiFetch(`/conversations/${conv.id}`, {
        method: 'PATCH',
        body: { pinned: !conv.pinned },
      });
      loadConversations(search);
    } catch {
      // ignore
    }
  };

  const handleRenameSubmit = async (convId) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed) return;
    try {
      await apiFetch(`/conversations/${convId}`, {
        method: 'PATCH',
        body: { title: trimmed },
      });
      if (activeConversation?.id === convId) {
        setActiveConversation((prev) => ({ ...prev, title: trimmed }));
      }
      loadConversations(search);
    } catch {
      // ignore
    }
  };

  const handleModeChange = async (newMode) => {
    setMode(newMode);
    if (activeConversation?.id) {
      await apiFetch(`/conversations/${activeConversation.id}`, {
        method: 'PATCH',
        body: { personalityMode: newMode },
      }).catch(() => {});
    }
  };

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  const historyPanel = (
    <div className="flex h-full flex-col bg-[#050504]">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#f5c518]/20 px-3">
        <button
          type="button"
          onClick={() => {
            navigate('/chat');
            setHistoryOpen(false);
          }}
          className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-[#f5c518]/28 bg-[#0c0b08] px-3 text-xs font-medium text-[#f5f3ed] transition-colors duration-150 hover:bg-[#17150f]"
        >
          <Plus className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
          New chat
        </button>
        <button
          type="button"
          onClick={() => setHistoryOpen(false)}
          className="rounded-lg p-2 text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5f3ed] xl:hidden"
          aria-label="Close history"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7c786c]"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="h-8 w-full rounded-lg border border-[#f5c518]/20 bg-[#030302] pl-9 pr-3 text-xs text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
          />
        </div>
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {conversations.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-[#7c786c]">No conversations</p>
        ) : (
          conversations.map((conv) => {
            const isActive = activeConversation?.id === conv.id;
            return (
              <div
                key={conv.id}
                onClick={() => {
                  navigate(`/chat/${conv.id}`);
                  setHistoryOpen(false);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    navigate(`/chat/${conv.id}`);
                    setHistoryOpen(false);
                  }
                }}
                className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#17150f] text-[#f5f3ed]'
                    : 'text-[#a6a295] hover:bg-[#0c0b08] hover:text-[#f5f3ed]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {renamingId === conv.id ? (
                    <input
                      autoFocus
                      value={renameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => handleRenameSubmit(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit(conv.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="w-full rounded bg-[#030302] px-2 py-0.5 text-xs text-[#f5f3ed] ring-1 ring-[#f5c518]"
                    />
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 truncate text-xs font-medium">
                        {conv.pinned && (
                          <Pin className="h-3 w-3 shrink-0 text-[#f5c518]" strokeWidth={1.5} />
                        )}
                        <span className="truncate">{conv.title}</span>
                      </div>
                      <div className="tabular mt-0.5 font-mono text-xs text-[#7c786c]">
                        {formatRelativeTime(conv.updatedAt)}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={(e) => handleTogglePin(conv, e)}
                    title={conv.pinned ? 'Unpin' : 'Pin'}
                    className="rounded p-1 text-[#7c786c] hover:bg-[#1f1c12] hover:text-[#f5f3ed]"
                  >
                    <Pin className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(conv.id);
                      setRenameDraft(conv.title);
                    }}
                    title="Rename"
                    className="rounded p-1 text-[#7c786c] hover:bg-[#1f1c12] hover:text-[#f5f3ed]"
                  >
                    <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteConversation(conv.id, e)}
                    title="Delete"
                    className="rounded p-1 text-[#7c786c] hover:bg-[#e5484d]/15 hover:text-[#e5484d]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[#030302]">
      <div className="hidden w-[256px] shrink-0 border-r border-[#f5c518]/20 xl:block">
        {historyPanel}
      </div>

      {historyOpen && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/60 xl:hidden"
            onClick={() => setHistoryOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 z-40 w-[272px] border-l border-[#f5c518]/20 xl:hidden">
            {historyPanel}
          </div>
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#f5c518]/20 bg-[#030302] px-4">
          <h1 className="truncate text-sm font-medium text-[#f5f3ed]">
            {activeConversation?.title || 'AI Chat'}
          </h1>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-0.5 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] p-0.5 md:flex">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`rounded-md px-2.5 py-1 text-xs transition-colors duration-150 ${
                    mode === m.id
                      ? 'bg-[#17150f] font-medium text-[#f5f3ed]'
                      : 'text-[#7c786c] hover:text-[#f5f3ed]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/22 bg-[#0c0b08] px-2.5 text-xs text-[#a6a295] transition-colors duration-150 hover:text-[#f5f3ed] xl:hidden"
            >
              <History className="h-4 w-4" strokeWidth={1.5} />
              <span>History</span>
            </button>
          </div>
        </header>

        {!provider?.configured && (
          <div className="flex items-center justify-between gap-3 border-b border-[#f5c518]/20 bg-[#0c0b08] px-4 py-2 text-xs text-[#a6a295]">
            <span className="flex items-center gap-2 truncate">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d99b38]" />
              Connect an AI provider before sending messages
            </span>
            <Link
              to="/settings"
              className="shrink-0 font-medium text-[#f5f3ed] underline underline-offset-4"
            >
              Settings
            </Link>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {loadingChat ? (
              <div className="space-y-4">
                <div className="ml-auto h-12 w-2/3 rounded-xl bg-[#0c0b08]" />
                <div className="h-24 w-4/5 rounded-xl bg-[#0c0b08]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-start py-12">
                <VoiceOrb state="idle" size="md" />
                <h2 className="mt-5 text-xl font-medium tracking-[-0.01em] text-[#f5f3ed]">
                  New conversation
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-[#a6a295]">
                  Ask technical questions, draft custom outreach scripts, or review client requirements
                </p>

                <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    'Draft a short cold email for a dentist with no website',
                    'Compare Resend vs SMTP for cold outreach deliverability',
                    'Write a follow-up WhatsApp message after 4 days',
                    'Outline a 5-page website quote for a local clinic',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-4 py-3 text-left text-xs leading-relaxed text-[#a6a295] transition-colors duration-150 hover:border-[#f5f3ed]/16 hover:bg-[#17150f] hover:text-[#f5f3ed]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isError = msg.status === 'error';
                const isMsgStreaming = msg.status === 'streaming';

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#f5c518]/28 bg-[#0c0b08]">
                        <div
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: isError
                              ? '#e5484d'
                              : isMsgStreaming
                                ? '#f5c518'
                                : '#7c786c',
                          }}
                        />
                      </div>
                    )}

                    <div className={`group min-w-0 ${isUser ? 'max-w-[82%]' : 'max-w-[88%] flex-1'}`}>
                      {isUser && editingId === msg.id ? (
                        <div className="space-y-2 rounded-xl border border-[#f5c518]/50 bg-[#0c0b08] p-3">
                          <textarea
                            rows={3}
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            className="w-full resize-none bg-transparent text-sm text-[#f5f3ed] outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-8 rounded-lg px-3 text-xs text-[#a6a295] hover:bg-[#17150f]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(msg)}
                              className="h-8 rounded-lg gold-btn hud-chamfer-sm px-3 text-xs hover:bg-[#ffcf29]"
                            >
                              Save and regenerate
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`rounded-xl px-4 py-3 ${
                            isUser
                              ? 'bg-[#17150f] text-[#f5f3ed]'
                              : isError
                                ? 'border border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]'
                                : 'border border-[#f5c518]/20 bg-[#0c0b08] text-[#f5f3ed]'
                          }`}
                        >
                          {isUser ? (
                            <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                          ) : isError ? (
                            <div className="flex items-start gap-2.5 text-sm">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                              <div>
                                <div className="font-medium">Response failed</div>
                                <div className="mt-0.5 text-xs opacity-90">
                                  {msg.error || streamingError || 'AI provider returned an error'}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <MarkdownRenderer content={msg.content} isStreaming={isMsgStreaming} />
                          )}
                        </div>
                      )}

                      {!isMsgStreaming && editingId !== msg.id && (
                        <div
                          className={`mt-1.5 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 ${
                            isUser ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {!isError && msg.content && (
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5f3ed]"
                            >
                              {copiedId === msg.id ? (
                                <Check className="h-3.5 w-3.5 text-[#52c48a]" strokeWidth={1.5} />
                              ) : (
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                              )}
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>
                          )}

                          {!isUser && !isError && msg.content && voice.ttsSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                voice.isSpeaking ? voice.stopSpeaking() : voice.speak(msg.content)
                              }
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5c518]"
                            >
                              {voice.isSpeaking ? (
                                <VolumeX className="h-3.5 w-3.5 text-[#f5c518]" strokeWidth={1.5} />
                              ) : (
                                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              )}
                              {voice.isSpeaking ? 'Stop' : 'Speak'}
                            </button>
                          )}

                          {isUser && !msg.id.startsWith('temp-') && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditingDraft(msg.content);
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5f3ed]"
                            >
                              <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Edit
                            </button>
                          )}

                          {!isUser && idx === lastAssistantIdx && activeConversation?.id && (
                            <button
                              type="button"
                              onClick={() =>
                                runStream({ conversationId: activeConversation.id, regenerate: true })
                              }
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5f3ed]"
                            >
                              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Regenerate
                            </button>
                          )}

                          {!isUser && msg.model && (
                            <span className="ml-1 font-mono text-xs text-[#7c786c]">
                              {msg.model}
                              {msg.status === 'stopped' ? ' · stopped' : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>
        </div>

        <div className="shrink-0 border-t border-[#f5c518]/20 bg-[#030302] px-4 py-3">
          <form onSubmit={handleSend} className="mx-auto max-w-3xl space-y-2">
            <div className="flex items-end gap-2 rounded-xl border border-[#f5c518]/22 bg-[#0c0b08] px-3 py-2 focus-within:border-[#f5c518]/60">
              <button
                type="button"
                disabled
                title="Document attachments scheduled for Phase 4"
                className="flex h-8 w-8 shrink-0 cursor-not-allowed items-center justify-center rounded-lg text-[#525258]"
              >
                <Paperclip className="h-4 w-4" strokeWidth={1.5} />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={voice.isListening ? voice.interimText || input : input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={voice.isListening ? 'Listening… speak now' : 'Write a message'}
                className="max-h-[180px] flex-1 resize-none bg-transparent py-1.5 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] outline-none"
              />

              <button
                type="button"
                onClick={() =>
                  voice.isListening
                    ? voice.stopListening()
                    : voice.startListening((transcript) =>
                        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript)),
                      )
                }
                title={voice.isListening ? 'Stop dictation' : 'Voice dictation'}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  voice.isListening
                    ? 'border border-[#f5c518] bg-[#f5c518]/20 text-[#f5c518]'
                    : 'text-[#a6a295] hover:bg-[#17150f] hover:text-[#f5c518]'
                }`}
              >
                {voice.isListening ? (
                  <MicOff className="h-4 w-4" strokeWidth={1.8} />
                ) : (
                  <Mic className="h-4 w-4" strokeWidth={1.5} />
                )}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopGeneration}
                  title="Stop generating"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e5484d]/35 bg-[#e5484d]/15 text-[#f3a3a6] transition-colors duration-150 hover:bg-[#e5484d]/25"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  title="Send"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f5c518] text-[#030302] transition-colors duration-150 hover:bg-[#ffcf29] disabled:cursor-not-allowed disabled:bg-[#17150f] disabled:text-[#7c786c]"
                >
                  <Send className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
            </div>
            <div className="hidden items-center justify-end gap-3 text-xs text-[#7c786c] sm:flex">
              <span className="inline-flex items-center gap-1.5">
                <kbd className="keycap">Enter</kbd> Send
              </span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="keycap">Shift</kbd>
                <kbd className="keycap">Enter</kbd> New line
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
