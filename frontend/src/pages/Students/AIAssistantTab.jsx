import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Plus, MessageSquare, Trash2, Settings, User, Bot,
  Paperclip, Send, Copy, ThumbsUp, ThumbsDown, RotateCw,
  Moon, Sun, Maximize2, X, Menu, ChevronDown, Check, Sparkles,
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
  } catch (_) { /* quota exceeded — ignore */ }
};

const makeId = () =>
  (crypto.randomUUID && crypto.randomUUID()) ||
  `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const autoTitle = (text) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean || 'New chat';
};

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

export default function AIAssistantTab() {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [model, setModel] = useState('gpt-4o');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [isDark, setIsDark] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Load from localStorage on mount
  useEffect(() => {
    const stored = loadStored();
    setConversations(stored.conversations);
    setActiveId(stored.activeId);
  }, []);

  // Persist whenever conversations or activeId change
  useEffect(() => {
    if (conversations.length > 0 || activeId) {
      persist(conversations, activeId);
    }
  }, [conversations, activeId]);

  // Auto-scroll to bottom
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
          model,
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
        content: `⚠️ ${err.message || 'Something went wrong. Please try again.'}`,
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

  return (
    <div className={`ai-shell ${isDark ? 'dark' : ''}`}>
      <style>{css}</style>

      {sidebarOpen && <div className="ai-scrim" onClick={() => setSidebarOpen(false)} />}

      {/* ===== SIDEBAR ===== */}
      <aside className={`ai-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="ai-sidebar-top">
          <div className="ai-brand">
            <div className="ai-brand-mark"><Sparkles size={16} /></div>
            <div>
              <b>Somesha AI</b>
              <span>Learning assistant</span>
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

        <button className="ai-new" onClick={startNewChat}>
          <Plus size={16} /> New Chat
        </button>

        <div className="ai-conv-scroll">
          {sortedConversations.length === 0 ? (
            <p className="ai-conv-empty">No conversations yet. Start one below.</p>
          ) : (
            <>
              <p className="ai-conv-label">Your conversations</p>
              {sortedConversations.map((c) => (
                <button
                  key={c.id}
                  className={`ai-conv ${activeId === c.id ? 'active' : ''}`}
                  onClick={() => selectConversation(c.id)}
                >
                  <MessageSquare size={14} className="ai-conv-icon" />
                  <span className="ai-conv-title">{c.title}</span>
                  <span className="ai-conv-time">{timeAgo(c.updatedAt)}</span>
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
          <div className="ai-model" onClick={() => setModelMenuOpen((o) => !o)}>
            <div className="ai-model-icon"><Bot size={14} /></div>
            <div className="ai-model-txt">
              <span>Model</span>
              <b>{model}</b>
            </div>
            <ChevronDown size={12} className={modelMenuOpen ? 'flip' : ''} />
            {modelMenuOpen && (
              <div className="ai-model-menu">
                {['gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'].map((m) => (
                  <button
                    key={m}
                    onClick={(e) => { e.stopPropagation(); setModel(m); setModelMenuOpen(false); }}
                    className={m === model ? 'active' : ''}
                  >
                    {m}
                    {m === model && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="ai-nav"><Settings size={14} /> Settings</button>
          <button className="ai-nav"><User size={14} /> My Account</button>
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
              <p>Your intelligent learning assistant</p>
            </div>
          </div>
          <div className="ai-header-actions">
            <button className="ai-icon" onClick={() => setIsDark(!isDark)} title="Toggle theme">
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button className="ai-icon" title="Expand (coming soon)"><Maximize2 size={16} /></button>
          </div>
        </header>

        <div className="ai-chat-scroll">
          {!activeConv || activeConv.messages.length === 0 ? (
            <div className="ai-welcome">
              <div className="ai-welcome-icon"><Bot size={28} /></div>
              <h3>How can I help you today?</h3>
              <p>Ask anything — study help, coding explanations, exam prep, and more.</p>
              <div className="ai-suggestions">
                {[
                  'Explain photosynthesis in simple terms',
                  'Help me solve a quadratic equation',
                  'Summarize the causes of WWI',
                  'Write a Python function to reverse a string',
                ].map((s) => (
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
                  idx={idx}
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
          <form className="ai-composer" onSubmit={handleSend}>
            <button type="button" className="ai-attach" title="Attach (coming soon)">
              <Paperclip size={16} />
            </button>
            <textarea
              ref={inputRef}
              rows={1}
              placeholder="Ask anything…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
            />
            <button type="submit" className="ai-send" disabled={!input.trim() || loading}>
              <Send size={15} />
            </button>
          </form>
          <p className="ai-note">AI can make mistakes. Verify important information.</p>
        </div>
      </main>
    </div>
  );
}

function MessageRow({ msg, idx, copied, onCopy }) {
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
              return <p key={i} style={{ whiteSpace: 'pre-wrap' }}>{part}</p>;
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
  --ai-bg: #f8fafc;
  --ai-surface: #ffffff;
  --ai-border: #e2e8f0;
  --ai-text: #0f172a;
  --ai-muted: #64748b;
  --ai-soft: #f1f5f9;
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
.ai-shell.dark {
  --ai-bg: #0f172a;
  --ai-surface: #1e293b;
  --ai-border: #334155;
  --ai-text: #f8fafc;
  --ai-muted: #94a3b8;
  --ai-soft: #0f172a;
}

/* Sidebar */
.ai-sidebar {
  width: 268px; flex-shrink: 0;
  background: var(--ai-sidebar);
  color: #f8fafc;
  display: flex; flex-direction: column;
  transition: transform 0.25s ease;
}
.ai-sidebar-top { padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; }
.ai-brand { display: flex; gap: 10px; align-items: center; }
.ai-brand-mark {
  width: 30px; height: 30px; border-radius: 9px;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  display: grid; place-items: center; color: #fff;
}
.ai-brand b { font-size: 13px; display: block; }
.ai-brand span { font-size: 10px; color: var(--ai-sidebar-muted); display: block; }
.ai-mobile-x { display: none; background: none; border: 0; color: var(--ai-sidebar-muted); cursor: pointer; }

.ai-new {
  margin: 4px 12px 14px;
  padding: 10px 14px;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  color: #fff; border: 0; border-radius: 9px;
  font-size: 13px; font-weight: 700;
  display: flex; align-items: center; gap: 8px;
  cursor: pointer; transition: transform 0.1s;
}
.ai-new:hover { transform: translateY(-1px); }

.ai-conv-scroll {
  flex: 1; overflow-y: auto; padding: 0 8px 8px;
}
.ai-conv-label {
  font-size: 10px; font-weight: 800;
  text-transform: uppercase; letter-spacing: 0.06em;
  color: var(--ai-sidebar-muted); padding: 0 8px; margin: 6px 0 6px;
}
.ai-conv-empty {
  font-size: 11px; color: var(--ai-sidebar-muted);
  padding: 8px 10px; line-height: 1.5;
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
.ai-conv-title {
  flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ai-conv-time { font-size: 9.5px; color: var(--ai-sidebar-muted); flex-shrink: 0; }
.ai-conv-del {
  display: none; position: absolute; right: 6px;
  background: rgba(15,23,42,0.9); border: 0;
  color: #f87171; width: 22px; height: 22px;
  border-radius: 5px; cursor: pointer;
  align-items: center; justify-content: center;
}
.ai-conv:hover .ai-conv-del { display: flex; }
.ai-conv:hover .ai-conv-time { display: none; }

.ai-sidebar-bottom {
  padding: 10px 8px 12px;
  border-top: 1px solid #1e293b;
  display: flex; flex-direction: column; gap: 2px;
  position: relative;
}
.ai-model {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border-radius: 7px;
  cursor: pointer; position: relative;
  background: rgba(255,255,255,0.04);
  margin-bottom: 4px;
}
.ai-model:hover { background: rgba(255,255,255,0.07); }
.ai-model-icon {
  width: 24px; height: 24px; border-radius: 6px;
  background: var(--ai-sidebar-soft); color: #a5b4fc;
  display: grid; place-items: center; flex-shrink: 0;
}
.ai-model-txt { flex: 1; display: flex; flex-direction: column; }
.ai-model-txt span { font-size: 9.5px; color: var(--ai-sidebar-muted); }
.ai-model-txt b { font-size: 11.5px; color: #f8fafc; }
.flip { transform: rotate(180deg); }
.ai-model-menu {
  position: absolute; bottom: 100%; left: 0; right: 0;
  background: #1e293b; border: 1px solid #334155;
  border-radius: 8px; padding: 4px; margin-bottom: 4px;
  z-index: 20;
}
.ai-model-menu button {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  padding: 7px 10px; background: none; border: 0;
  color: #f8fafc; font-size: 11.5px; text-align: left;
  border-radius: 5px; cursor: pointer;
}
.ai-model-menu button:hover { background: #334155; }
.ai-model-menu button.active { background: rgba(139,92,246,0.25); color: #a5b4fc; }

.ai-nav {
  display: flex; align-items: center; gap: 8px;
  width: 100%; padding: 7px 10px;
  background: none; border: 0; color: #94a3b8;
  font-size: 12px; border-radius: 6px; cursor: pointer;
  text-align: left;
}
.ai-nav:hover { background: rgba(255,255,255,0.05); color: #f8fafc; }

/* Main */
.ai-main {
  flex: 1; display: flex; flex-direction: column; min-width: 0;
  background: var(--ai-surface);
}
.ai-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 20px; border-bottom: 1px solid var(--ai-border);
}
.ai-header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ai-menu-btn { display: none; background: none; border: 0; color: inherit; cursor: pointer; }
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
.ai-header-actions { display: flex; gap: 6px; }
.ai-icon {
  width: 30px; height: 30px; border-radius: 7px;
  background: transparent; border: 1px solid var(--ai-border);
  color: var(--ai-muted); cursor: pointer;
  display: grid; place-items: center;
}
.ai-icon:hover { color: var(--ai-text); background: var(--ai-soft); }

.ai-chat-scroll {
  flex: 1; overflow-y: auto; padding: 20px;
}
.ai-welcome {
  max-width: 620px; margin: 40px auto 0;
  text-align: center; color: var(--ai-text);
}
.ai-welcome-icon {
  width: 56px; height: 56px; border-radius: 16px;
  background: linear-gradient(135deg, #ddd6fe, #c4b5fd);
  color: #6d28d9;
  display: grid; place-items: center; margin: 0 auto 16px;
}
.ai-welcome h3 { margin: 0 0 6px; font-size: 20px; font-weight: 700; }
.ai-welcome p { margin: 0 0 22px; font-size: 13px; color: var(--ai-muted); line-height: 1.5; }
.ai-suggestions {
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
  text-align: left;
}
.ai-suggestion {
  padding: 10px 12px;
  background: var(--ai-soft);
  border: 1px solid var(--ai-border);
  border-radius: 9px; color: var(--ai-text);
  font-size: 12px; text-align: left; cursor: pointer;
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

/* Composer */
.ai-composer-wrap {
  padding: 12px 20px 16px;
  border-top: 1px solid var(--ai-border);
}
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

@media (max-width: 800px) {
  .ai-shell { height: calc(100vh - 90px); border-radius: 0; border: 0; }
  .ai-sidebar {
    position: fixed; top: 0; bottom: 0; left: 0; z-index: 2001;
    transform: translateX(-100%);
  }
  .ai-sidebar.open { transform: translateX(0); }
  .ai-scrim {
    display: block; position: fixed; inset: 0;
    background: rgba(0,0,0,0.55); z-index: 2000;
  }
  .ai-mobile-x { display: block; }
  .ai-menu-btn { display: block; }
  .ai-header-titles h2 { max-width: 50vw; }
  .ai-suggestions { grid-template-columns: 1fr; }
  .ai-bubble { max-width: 90%; }
}
`;

export { STORAGE_KEY as AI_CONVERSATIONS_STORAGE_KEY };