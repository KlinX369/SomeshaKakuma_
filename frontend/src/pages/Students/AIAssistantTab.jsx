import { Fragment, useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Plus, MessageSquare, Trash2, User, Bot,
  Paperclip, Send, Copy, ThumbsUp, ThumbsDown, RotateCw,
  X, Menu, Check, Sparkles, Search, Lock, AlertCircle,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const STORAGE_KEY = 'sk_ai_conversations_v1';

const loadStored = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { conversations: [], activeId: null };
    const parsed = JSON.parse(raw);
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      activeId: parsed.activeId || null,
    };
  } catch {
    return { conversations: [], activeId: null };
  }
};

const persist = (conversations, activeId) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ conversations, activeId }));
  } catch { /* ignore storage failures */ }
};

const makeId = () =>
  (crypto.randomUUID && crypto.randomUUID()) ||
  `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const MAX_LOCAL_FILES = 5;
const MAX_LOCAL_FILE_SIZE = 5 * 1024 * 1024;
const MAX_TEXT_PREVIEW_SIZE = 256 * 1024;
const LOCAL_FILE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'pdf', 'txt', 'md']);
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const autoTitle = (text) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean || 'New chat';
};

const formatFileSize = (size) => (
  size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`
);

const timeAgo = (ts) => {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString();
};

const renderInline = (text, keyPrefix = '') => {
  const tokens = String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={`${keyPrefix}-${i}`}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={`${keyPrefix}-${i}`}>{tok.slice(1, -1)}</em>;
    }
    return <Fragment key={`${keyPrefix}-${i}`}>{tok}</Fragment>;
  });
};

export default function AIAssistantTab() {
  const [stored] = useState(loadStored);
  const [conversations, setConversations] = useState(stored.conversations);
  const [activeId, setActiveId] = useState(stored.activeId);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile overlay only
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [welcome, setWelcome] = useState(null);
  const [search, setSearch] = useState('');
  const [localFiles, setLocalFiles] = useState([]);
  const [attachmentError, setAttachmentError] = useState('');

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const objectUrlsRef = useRef(new Set());

  useEffect(() => () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    if (conversations.length > 0 || activeId) {
      persist(conversations, activeId);
    }
  }, [conversations, activeId]);

  useEffect(() => {
    (async () => {
      try {
        const res = await secureFetch('/api/ai/welcome');
        if (res.ok) setWelcome(await res.json());
      } catch { /* welcome content is optional */ }
    })();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeId, conversations, loading]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );

  const sortedConversations = useMemo(
    () => [...conversations].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedConversations;
    return sortedConversations.filter((c) => (c.title || '').toLowerCase().includes(q));
  }, [sortedConversations, search]);

  const startNewChat = () => {
    setActiveId(null);
    setInput('');
    setSidebarOpen(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const selectConversation = (id) => {
    setActiveId(id);
    setSidebarOpen(false);
  };

  const deleteConversation = (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this conversation?')) return;
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const clearAll = () => {
    if (!window.confirm('Delete all conversations? This cannot be undone.')) return;
    setConversations([]);
    setActiveId(null);
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore storage failures */ }
  };

  const handleLocalFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    const added = [];
    const problems = [];

    for (const file of files) {
      if (localFiles.length + added.length >= MAX_LOCAL_FILES) {
        problems.push(`You can preview up to ${MAX_LOCAL_FILES} files at a time.`);
        break;
      }
      if (file.size > MAX_LOCAL_FILE_SIZE) {
        problems.push(`${file.name} is larger than 5 MB.`);
        continue;
      }

      const extension = file.name.split('.').pop()?.toLowerCase() || '';
      if (!LOCAL_FILE_EXTENSIONS.has(extension)) {
        problems.push(`${file.name} is not a supported local preview format.`);
        continue;
      }

      const isImage = ['png', 'jpg', 'jpeg', 'webp'].includes(extension);
      if (isImage && file.type && !IMAGE_MIME_TYPES.has(file.type)) {
        problems.push(`${file.name} does not have a supported image type.`);
        continue;
      }

      let previewText = '';
      if (['txt', 'md'].includes(extension) && file.size <= MAX_TEXT_PREVIEW_SIZE) {
        try {
          previewText = (await file.text()).slice(0, 4000);
        } catch {
          problems.push(`${file.name} could not be read for preview.`);
          continue;
        }
      }

      const previewUrl = isImage ? URL.createObjectURL(file) : '';
      if (previewUrl) objectUrlsRef.current.add(previewUrl);
      added.push({
        id: makeId(),
        name: file.name,
        size: file.size,
        previewUrl,
        previewText,
        textTooLarge: ['txt', 'md'].includes(extension) && file.size > MAX_TEXT_PREVIEW_SIZE,
        extension,
      });
    }

    if (added.length) setLocalFiles((current) => [...current, ...added]);
    setAttachmentError(problems.join(' '));
    event.target.value = '';
  };

  const removeLocalFile = (fileId) => {
    const file = localFiles.find((item) => item.id === fileId);
    if (file?.previewUrl) {
      URL.revokeObjectURL(file.previewUrl);
      objectUrlsRef.current.delete(file.previewUrl);
    }
    setLocalFiles((current) => current.filter((item) => item.id !== fileId));
  };

  const clearLocalFiles = () => {
    localFiles.forEach((file) => {
      if (file.previewUrl) {
        URL.revokeObjectURL(file.previewUrl);
        objectUrlsRef.current.delete(file.previewUrl);
      }
    });
    setLocalFiles([]);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    let conv = activeConv;
    let baseConversations = conversations;

    if (!conv) {
      conv = {
        id: makeId(),
        title: autoTitle(text),
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      baseConversations = [conv, ...conversations];
      setActiveId(conv.id);
    }

    const userMsg = { role: 'user', content: text, ts: Date.now() };
    const convWithUser = {
      ...conv,
      title: conv.messages.length === 0 ? autoTitle(text) : conv.title,
      messages: [...conv.messages, userMsg],
      updatedAt: Date.now(),
    };

    const nextConversations = baseConversations.some((c) => c.id === conv.id)
      ? baseConversations.map((c) => (c.id === conv.id ? convWithUser : c))
      : [convWithUser, ...baseConversations];

    setConversations(nextConversations);
    setInput('');
    setLoading(true);

    try {
      const res = await secureFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: convWithUser.messages.slice(0, -1),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to get a response.');
      }

      const data = await res.json();
      const aiMsg = { role: 'assistant', content: data.reply || '', ts: Date.now() };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convWithUser.id
            ? { ...c, messages: [...c.messages, aiMsg], updatedAt: Date.now() }
            : c
        )
      );
    } catch (err) {
      const errMsg = {
        role: 'assistant',
        content: err.message || 'Something went wrong. Please try again.',
        isError: true,
        ts: Date.now(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convWithUser.id
            ? { ...c, messages: [...c.messages, errMsg], updatedAt: Date.now() }
            : c
        )
      );
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const copyMessage = useCallback((text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  }, []);

  const greeting = welcome?.greeting || 'Hi there';
  const subtitle = welcome?.subtitle || 'What can I help you with today?';
  const suggestions = welcome?.suggestions || [
    'Explain photosynthesis in simple terms',
    'Help me solve a quadratic equation',
    'Summarize the causes of WWI',
    'Write a Python function to reverse a string',
  ];

  return (
    <div className="ai-shell">
      <style>{css}</style>

      {sidebarOpen && <div className="ai-scrim" onClick={() => setSidebarOpen(false)} />}

      {/* ===== SIDEBAR ===== */}
      <aside className={`ai-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="ai-sidebar-top">
          <div className="ai-brand" title="Somesha AI">
            <div className="ai-brand-mark"><Sparkles size={16} /></div>
            <div className="ai-brand-txt">
              <b>Somesha AI</b>
              <span>Your learning assistant</span>
            </div>
          </div>
          <button
            className="ai-mobile-x"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <button className="ai-new" onClick={startNewChat} title="New Chat">
          <Plus size={16} />
          <span className="ai-new-txt">New Chat</span>
        </button>

        <div className="ai-search-wrap">
          <Search size={13} className="ai-search-icon" />
          <input
            type="text"
            className="ai-search"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="ai-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={12} />
            </button>
          )}
        </div>

        <div className="ai-conv-scroll">
          {sortedConversations.length === 0 ? (
            <p className="ai-conv-empty">No conversations yet.</p>
          ) : filteredConversations.length === 0 ? (
            <p className="ai-conv-empty">No matches.</p>
          ) : (
            <>
              <div className="ai-conv-head">
                <p className="ai-conv-label">
                  {search ? 'Results' : 'Your conversations'} ({filteredConversations.length})
                </p>
                {!search && sortedConversations.length > 0 && (
                  <button className="ai-clear-all" onClick={clearAll} title="Delete all">
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
              {filteredConversations.map((c) => (
                <button
                  key={c.id}
                  className={`ai-conv ${activeId === c.id ? 'active' : ''}`}
                  onClick={() => selectConversation(c.id)}
                  title={c.title}
                >
                  <MessageSquare size={14} className="ai-conv-icon" />
                  <span className="ai-conv-txt">
                    <span className="ai-conv-title">{c.title}</span>
                    <span className="ai-conv-time">{timeAgo(c.updatedAt)}</span>
                  </span>
                  <button
                    className="ai-conv-del"
                    onClick={(e) => deleteConversation(c.id, e)}
                    aria-label="Delete conversation"
                  >
                    <Trash2 size={12} />
                  </button>
                </button>
              ))}
            </>
          )}
        </div>

        <div className="ai-sidebar-bottom">
          <div className="ai-privacy-note" title="Private to your account">
            <Lock size={11} />
            <span>Private to your account</span>
          </div>
        </div>
      </aside>

      {/* ===== MAIN ===== */}
      <main className="ai-main">
        <header className="ai-header">
          <div className="ai-header-left">
            <button
              className="ai-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <div className="ai-avatar-ai"><Bot size={16} /></div>
            <div className="ai-header-titles">
              <h2>{activeConv ? activeConv.title : 'AI Assistant'}</h2>
              <p>Ask about your studies, fees, grades, and more</p>
            </div>
          </div>
        </header>

        <div className="ai-chat-scroll">
          {!activeConv || activeConv.messages.length === 0 ? (
            <div className="ai-welcome">
              <div className="ai-welcome-icon"><Sparkles size={26} /></div>
              <h3>{greeting}</h3>
              <p>{subtitle}</p>
              <div className="ai-suggestions">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    className="ai-suggestion"
                    onClick={() => { setInput(s); inputRef.current?.focus(); }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ai-msg-list">
              {activeConv.messages.map((m, idx) => (
                <MessageRow
                  key={idx}
                  msg={m}
                  copied={copiedIdx === idx}
                  onCopy={() => copyMessage(m.content, idx)}
                />
              ))}
              {loading && (
                <div className="ai-msg assistant">
                  <div className="ai-avatar-sm assistant"><Bot size={14} /></div>
                  <div className="ai-bubble assistant">
                    <div className="ai-typing"><span /><span /><span /></div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        <div className="ai-composer-wrap">
          {attachmentError && <p className="ai-attachment-error" role="alert">{attachmentError}</p>}
          {localFiles.length > 0 && (
            <section className="ai-local-attachments" aria-label="Local file previews">
              <div className="ai-attachments-heading">
                <b>Local previews only</b>
                <button type="button" onClick={clearLocalFiles}>Clear all</button>
              </div>
              <div className="ai-attachments-list">
                {localFiles.map((file) => (
                  <article className="ai-local-file" key={file.id}>
                    {file.previewUrl && <img src={file.previewUrl} alt={`Local preview of ${file.name}`} />}
                    <div className="ai-local-file-info">
                      <b title={file.name}>{file.name}</b>
                      <small>{formatFileSize(file.size)}</small>
                      {file.previewText && (
                        <details>
                          <summary>Preview text</summary>
                          <pre>{file.previewText}</pre>
                        </details>
                      )}
                      {file.textTooLarge && <small>Text preview omitted for files over 256 KB.</small>}
                      {file.extension === 'pdf' && <small>PDF content is not opened or parsed.</small>}
                    </div>
                    <button type="button" onClick={() => removeLocalFile(file.id)} aria-label={`Remove ${file.name}`}>
                      Remove
                    </button>
                  </article>
                ))}
              </div>
              <p>These files stay in this browser and are not included in AI prompts or uploaded to the server.</p>
            </section>
          )}
          <form className="ai-composer" onSubmit={handleSend}>
            <input
              ref={fileInputRef}
              className="ai-file-input"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md"
              multiple
              onChange={handleLocalFiles}
              aria-label="Choose local preview files"
            />
            <button
              type="button"
              className="ai-attach"
              title="Preview files locally"
              aria-label="Choose files for local preview"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={16} />
            </button>
            <textarea
              ref={inputRef}
              rows={1}
              placeholder="Ask about your fees, grades, notifications… or any study question"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
            />
            <button type="submit" className="ai-send" disabled={!input.trim() || loading}>
              <Send size={15} />
            </button>
          </form>
          <p className="ai-note">Local previews are never sent to the AI. AI can make mistakes; verify important information.</p>
        </div>
      </main>
    </div>
  );
}

function MessageRow({ msg, copied, onCopy }) {
  const isUser = msg.role === 'user';
  const parts = !isUser ? String(msg.content || '').split(/(```[\s\S]*?```)/g) : null;

  return (
    <div className={`ai-msg ${isUser ? 'user' : 'assistant'}`}>
      <div className={`ai-avatar-sm ${isUser ? 'user' : 'assistant'}`}>
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>
      <div className={`ai-bubble ${isUser ? 'user' : 'assistant'}`}>
        {isUser ? (
          <p>{msg.content}</p>
        ) : msg.isError ? (
          <p className="ai-error-message"><AlertCircle size={14} aria-hidden="true" />{msg.content}</p>
        ) : (
          <>
            {parts.map((part, i) => {
              if (part.startsWith('```') && part.endsWith('```')) {
                const inner = part.slice(3, -3).trim();
                const firstLine = inner.split('\n')[0].trim();
                const lang = /^[a-zA-Z0-9+#]+$/.test(firstLine) ? firstLine : '';
                const code = lang ? inner.slice(lang.length + 1) : inner;
                return (
                  <div className="ai-code" key={i}>
                    <div className="ai-code-head">
                      <span>{lang.toUpperCase() || 'CODE'}</span>
                      <button onClick={() => navigator.clipboard.writeText(code)}>
                        <Copy size={11} /> Copy
                      </button>
                    </div>
                    <pre><code>{code}</code></pre>
                  </div>
                );
              }
              const blocks = part.split(/\n{2,}/g).filter((b) => b.trim());
              return (
                <Fragment key={i}>
                  {blocks.map((b, j) => (
                    <p key={j} style={{ whiteSpace: 'pre-wrap' }}>{renderInline(b, `p${i}-${j}`)}</p>
                  ))}
                </Fragment>
              );
            })}
            <div className="ai-msg-actions">
              <button title="Like"><ThumbsUp size={13} /></button>
              <button title="Dislike"><ThumbsDown size={13} /></button>
              <button title="Copy" onClick={onCopy}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
              <button title="Regenerate"><RotateCw size={13} /></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const css = `
.ai-shell {
  --ai-surface: #ffffff;
  --ai-border: #e2e8f0;
  --ai-text: #0f172a;
  --ai-muted: #64748b;
  --ai-soft: #f8fafc;
  --ai-accent: #7c3aed;
  --ai-accent-hover: #6d28d9;
  --ai-sidebar: #0f172a;
  --ai-sidebar-muted: #94a3b8;
  --ai-sidebar-soft: #1e293b;
  display: flex;
  height: calc(100vh - 130px);
  min-height: 500px;
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  border-radius: 14px;
  overflow: hidden;
  font-family: Inter, system-ui, sans-serif;
  color: var(--ai-text);
}

/* ===== SIDEBAR ===== */
.ai-sidebar {
  width: 272px;
  flex-shrink: 0;
  background: var(--ai-sidebar);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  transition: width 0.2s ease, transform 0.25s ease;
}
.ai-sidebar-top {
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ai-brand { display: flex; gap: 10px; align-items: center; min-width: 0; }
.ai-brand-mark {
  width: 30px; height: 30px; border-radius: 9px;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  display: grid; place-items: center; color: #fff; flex-shrink: 0;
}
.ai-brand-txt { min-width: 0; }
.ai-brand-txt b { font-size: 13px; display: block; white-space: nowrap; }
.ai-brand-txt span { font-size: 10px; color: var(--ai-sidebar-muted); display: block; white-space: nowrap; }
.ai-mobile-x {
  display: none;
  background: none; border: 0; color: var(--ai-sidebar-muted);
  cursor: pointer; padding: 4px; flex-shrink: 0;
}

.ai-new {
  margin: 4px 12px 10px;
  padding: 10px 14px;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  color: #fff; border: 0; border-radius: 9px;
  font-size: 13px; font-weight: 700;
  display: flex; align-items: center; justify-content: center; gap: 8px;
  cursor: pointer;
  transition: transform 0.1s;
}
.ai-new:hover { transform: translateY(-1px); }

.ai-search-wrap {
  margin: 0 12px 10px;
  position: relative;
  display: flex; align-items: center;
  background: rgba(255,255,255,0.05);
  border-radius: 8px;
  padding: 0 8px;
}
.ai-search-icon { color: var(--ai-sidebar-muted); flex-shrink: 0; }
.ai-search {
  flex: 1; background: transparent; border: 0;
  outline: none; color: #f8fafc;
  font-size: 12px; padding: 8px 6px;
  font-family: inherit; min-width: 0;
}
.ai-search::placeholder { color: #64748b; }
.ai-search-clear {
  background: none; border: 0; color: #64748b;
  cursor: pointer; padding: 2px;
  display: flex; align-items: center; flex-shrink: 0;
}

.ai-conv-scroll { flex: 1; overflow-y: auto; padding: 0 8px 8px; }
.ai-conv-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 8px; margin: 6px 0 4px;
}
.ai-conv-label {
  font-size: 10px; font-weight: 800;
  text-transform: uppercase; letter-spacing: 0.06em;
  color: var(--ai-sidebar-muted); margin: 0;
}
.ai-clear-all {
  background: none; border: 0; color: var(--ai-sidebar-muted);
  cursor: pointer; padding: 2px; border-radius: 4px;
  display: grid; place-items: center;
}
.ai-clear-all:hover { color: #f87171; }
.ai-conv-empty {
  font-size: 11px; color: var(--ai-sidebar-muted);
  padding: 10px 8px; line-height: 1.5;
}
.ai-conv {
  width: 100%; display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; margin-bottom: 2px;
  background: transparent; border: 0; border-radius: 7px;
  color: #cbd5e1; font-size: 12.5px; text-align: left;
  cursor: pointer; position: relative;
}
.ai-conv:hover { background: rgba(255,255,255,0.05); color: #f8fafc; }
.ai-conv.active { background: rgba(139,92,246,0.18); color: #f8fafc; }
.ai-conv-icon { flex-shrink: 0; }
.ai-conv-txt {
  flex: 1; min-width: 0;
  display: flex; flex-direction: column; gap: 1px;
}
.ai-conv-title {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 12.5px;
}
.ai-conv-time { font-size: 9.5px; color: var(--ai-sidebar-muted); }
.ai-conv-del {
  display: none; position: absolute; right: 6px;
  background: rgba(15,23,42,0.9); border: 0;
  color: #f87171; width: 22px; height: 22px;
  border-radius: 5px; cursor: pointer;
  align-items: center; justify-content: center;
}
.ai-conv:hover .ai-conv-del { display: flex; }

.ai-sidebar-bottom {
  padding: 10px 8px 12px;
  border-top: 1px solid #1e293b;
}
.ai-privacy-note {
  display: flex; align-items: center; gap: 6px;
  padding: 6px 8px;
  color: var(--ai-sidebar-muted);
  font-size: 10.5px;
}

/* ===== MAIN ===== */
.ai-main {
  flex: 1; display: flex; flex-direction: column; min-width: 0;
  background: var(--ai-surface);
}
.ai-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 20px; border-bottom: 1px solid var(--ai-border);
}
.ai-header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ai-menu-btn { display: none; background: none; border: 0; color: inherit; cursor: pointer; padding: 4px; }
.ai-avatar-ai {
  width: 32px; height: 32px; border-radius: 50%;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  color: #fff; display: grid; place-items: center; flex-shrink: 0;
}
.ai-header-titles { min-width: 0; }
.ai-header-titles h2 {
  margin: 0; font-size: 14px; font-weight: 700;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 40vw;
}
.ai-header-titles p { margin: 1px 0 0; font-size: 10.5px; color: var(--ai-muted); }

.ai-chat-scroll { flex: 1; overflow-y: auto; padding: 20px; }
.ai-welcome {
  max-width: 640px; margin: 30px auto 0;
  text-align: center; color: var(--ai-text);
}
.ai-welcome-icon {
  width: 56px; height: 56px; border-radius: 16px;
  background: linear-gradient(135deg, #ddd6fe, #c4b5fd);
  color: #6d28d9;
  display: grid; place-items: center; margin: 0 auto 16px;
}
.ai-welcome h3 { margin: 0 0 6px; font-size: 22px; font-weight: 700; }
.ai-welcome p { margin: 0 0 22px; font-size: 13.5px; color: var(--ai-muted); line-height: 1.5; }
.ai-suggestions {
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
  text-align: left;
}
.ai-suggestion {
  padding: 11px 13px;
  background: var(--ai-soft);
  border: 1px solid var(--ai-border);
  border-radius: 9px; color: var(--ai-text);
  font-size: 12.5px; text-align: left; cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
  font-family: inherit;
}
.ai-suggestion:hover { border-color: var(--ai-accent); background: var(--ai-surface); }

.ai-msg-list { display: flex; flex-direction: column; gap: 18px; max-width: 780px; margin: 0 auto; }
.ai-msg { display: flex; gap: 10px; align-items: flex-start; }
.ai-msg.user { flex-direction: row-reverse; }
.ai-avatar-sm {
  width: 28px; height: 28px; border-radius: 8px;
  display: grid; place-items: center; flex-shrink: 0;
}
.ai-avatar-sm.assistant { background: #ede9fe; color: #6d28d9; }
.ai-avatar-sm.user { background: var(--ai-accent); color: #fff; }
.ai-bubble {
  padding: 10px 14px; border-radius: 12px;
  font-size: 13.5px; line-height: 1.6;
  max-width: 85%;
  word-break: break-word;
}
.ai-bubble.assistant {
  background: var(--ai-soft); color: var(--ai-text);
  border: 1px solid var(--ai-border);
  border-top-left-radius: 4px;
}
.ai-bubble.user {
  background: var(--ai-accent); color: #fff;
  border-top-right-radius: 4px;
}
.ai-bubble p { margin: 0 0 6px; }
.ai-bubble p:last-of-type { margin-bottom: 0; }
.ai-error-message { display: flex; align-items: flex-start; gap: 7px; color: #a33a32; }
.ai-error-message svg { flex: 0 0 auto; margin-top: 3px; }
html.dark-theme .ai-error-message { color: #f0a29b; }

.ai-msg-actions {
  display: flex; gap: 4px; margin-top: 8px;
  padding-top: 8px; border-top: 1px solid var(--ai-border);
}
.ai-msg-actions button {
  background: none; border: 0; color: var(--ai-muted);
  cursor: pointer; padding: 3px; border-radius: 4px;
  display: grid; place-items: center;
}
.ai-msg-actions button:hover { color: var(--ai-text); background: var(--ai-surface); }

.ai-typing { display: flex; gap: 4px; padding: 4px 0; }
.ai-typing span {
  width: 6px; height: 6px; background: var(--ai-muted);
  border-radius: 50%; animation: aiBounce 1.2s infinite;
}
.ai-typing span:nth-child(2) { animation-delay: 0.15s; }
.ai-typing span:nth-child(3) { animation-delay: 0.3s; }
@keyframes aiBounce {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.5; }
  30% { transform: translateY(-3px); opacity: 1; }
}

.ai-code {
  margin: 10px 0; border: 1px solid #334155;
  border-radius: 8px; overflow: hidden; background: #0f172a;
}
.ai-code-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 6px 10px; background: #1e293b;
  font-size: 10.5px; color: #94a3b8;
  text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;
}
.ai-code-head button {
  background: none; border: 0; color: #94a3b8;
  display: flex; align-items: center; gap: 4px;
  font-size: 10px; cursor: pointer; text-transform: none;
  letter-spacing: 0;
}
.ai-code-head button:hover { color: #f8fafc; }
.ai-code pre {
  margin: 0; padding: 12px;
  font-family: 'Fira Code', 'Courier New', monospace;
  font-size: 12px; line-height: 1.5;
  color: #e2e8f0; overflow-x: auto;
}

.ai-composer-wrap {
  padding: 12px 20px 16px;
  border-top: 1px solid var(--ai-border);
}
.ai-file-input { display: none; }
.ai-local-attachments {
  max-width: 780px; margin: 0 auto 10px;
  padding: 10px 12px; border: 1px solid var(--ai-border);
  border-radius: 10px; background: var(--ai-soft);
}
.ai-attachments-heading { display: flex; justify-content: space-between; gap: 12px; font-size: 11px; color: var(--ai-text); }
.ai-attachments-heading button, .ai-local-file > button {
  border: 0; background: transparent; color: var(--ai-accent);
  cursor: pointer; font-size: 11px; font-weight: 600;
}
.ai-attachments-list { display: grid; gap: 8px; margin-top: 8px; }
.ai-local-file {
  display: flex; align-items: flex-start; gap: 10px;
  min-width: 0; padding: 8px; border-radius: 8px;
  background: var(--ai-surface); color: var(--ai-text);
}
.ai-local-file > img { width: 44px; height: 44px; flex: 0 0 44px; border-radius: 6px; object-fit: cover; }
.ai-local-file-info { display: grid; min-width: 0; flex: 1; gap: 3px; }
.ai-local-file-info b { overflow-wrap: anywhere; font-size: 11px; }
.ai-local-file-info small, .ai-local-attachments > p { color: var(--ai-muted); font-size: 10px; }
.ai-local-file-info details { font-size: 10px; }
.ai-local-file-info summary { width: fit-content; color: var(--ai-accent); cursor: pointer; }
.ai-local-file-info pre {
  max-height: 100px; overflow: auto; margin: 5px 0 0; padding: 6px;
  white-space: pre-wrap; overflow-wrap: anywhere;
  border-radius: 5px; background: var(--ai-soft); font-size: 10px;
}
.ai-local-attachments > p { margin: 8px 0 0; }
.ai-attachment-error { max-width: 780px; margin: 0 auto 8px; color: #b91c1c; font-size: 11px; }
.ai-composer {
  display: flex; align-items: flex-end; gap: 8px;
  background: var(--ai-soft);
  border: 1.5px solid var(--ai-border);
  border-radius: 12px;
  padding: 6px 10px;
  max-width: 780px; margin: 0 auto;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.ai-composer:focus-within {
  border-color: var(--ai-accent);
  box-shadow: 0 0 0 3px rgba(124,58,237,0.12);
  background: var(--ai-surface);
}
.ai-attach {
  background: none; border: 0; color: var(--ai-muted);
  cursor: pointer; padding: 6px; border-radius: 6px;
}
.ai-attach:hover { color: var(--ai-text); background: rgba(0,0,0,0.04); }
.ai-composer textarea {
  flex: 1; border: 0; background: transparent;
  resize: none; outline: none; padding: 8px 0;
  font-family: inherit; font-size: 13.5px; color: var(--ai-text);
  max-height: 120px; line-height: 1.5;
}
.ai-composer textarea::placeholder { color: var(--ai-muted); }
.ai-send {
  width: 32px; height: 32px; border-radius: 8px;
  background: var(--ai-accent); color: #fff;
  border: 0; cursor: pointer;
  display: grid; place-items: center;
  transition: background 0.15s, opacity 0.15s;
  flex-shrink: 0;
}
.ai-send:disabled { opacity: 0.45; cursor: not-allowed; }
.ai-send:not(:disabled):hover { background: var(--ai-accent-hover); }
.ai-note {
  text-align: center; font-size: 10px;
  color: var(--ai-muted); margin: 8px 0 0;
}

.ai-scrim { display: none; }

/* =========================================================
   RESPONSIVE — three breakpoints
   ========================================================= */

/* TABLET (768–1023px): icon rail */
@media (min-width: 768px) and (max-width: 1023px) {
  .ai-sidebar { width: 64px; }
  .ai-sidebar-top { padding: 14px 8px; justify-content: center; }
  .ai-brand { justify-content: center; }
  .ai-brand-txt { display: none; }
  .ai-new {
    margin: 4px 8px 10px;
    padding: 10px;
    border-radius: 9px;
  }
  .ai-new-txt { display: none; }
  .ai-search-wrap { display: none; }
  .ai-conv-scroll { padding: 0 6px 8px; }
  .ai-conv-head { display: none; }
  .ai-conv-empty { display: none; }
  .ai-conv {
    padding: 10px;
    justify-content: center;
    position: relative;
  }
  .ai-conv-txt { display: none; }
  .ai-conv-del {
    display: flex !important;
    top: 2px; right: 2px;
    width: 16px; height: 16px;
    background: rgba(15,23,42,0.95);
  }
  .ai-conv-del svg { width: 10px; height: 10px; }
  /* Tooltip on hover */
  .ai-conv:hover::after {
    content: attr(title);
    position: absolute;
    left: calc(100% + 8px);
    top: 50%;
    transform: translateY(-50%);
    background: #1e293b;
    color: #f8fafc;
    padding: 5px 9px;
    border-radius: 5px;
    font-size: 11px;
    white-space: nowrap;
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    z-index: 100;
    pointer-events: none;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  }
  .ai-sidebar-bottom { padding: 10px 6px; }
  .ai-privacy-note { justify-content: center; padding: 6px; }
  .ai-privacy-note span { display: none; }
}

/* MOBILE (<768px): overlay drawer */
@media (max-width: 767px) {
  .ai-shell {
    height: calc(100vh - 90px);
    border-radius: 0;
    border: 0;
  }
  .ai-sidebar {
    position: fixed;
    top: 0; bottom: 0; left: 0;
    z-index: 2001;
    width: 272px;
    transform: translateX(-100%);
  }
  .ai-sidebar.open { transform: translateX(0); }
  .ai-scrim {
    display: block;
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.55);
    z-index: 2000;
  }
  .ai-mobile-x { display: flex; }
  .ai-menu-btn { display: block; }
  .ai-header-titles h2 { max-width: 55vw; }
  .ai-suggestions { grid-template-columns: 1fr; }
  .ai-bubble { max-width: 90%; }
  .ai-chat-scroll { padding: 14px; }
  .ai-composer-wrap { padding: 10px 14px 14px; }
  .ai-header { padding: 12px 14px; }
  .ai-header-titles p { display: none; }
}
`;