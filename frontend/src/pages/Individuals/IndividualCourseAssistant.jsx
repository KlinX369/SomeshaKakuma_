import { useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, MessageSquare, Plus, Send, Trash2, UserRound } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import './IndividualCourseAssistant.css';

const MESSAGE_LIMIT = 2000;

function assistantBaseUrl(courseId) {
  const base = '/api/individual-learning/assistant/conversations';
  return courseId ? `${base}?courseId=${encodeURIComponent(courseId)}` : base;
}

function assistantConversationUrl(courseId, conversationId, action = '') {
  const base = `/api/individual-learning/assistant/conversations/${encodeURIComponent(conversationId)}${action}`;
  return courseId ? `${base}?courseId=${encodeURIComponent(courseId)}` : base;
}

async function readResponse(response, fallback) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || fallback);
  return data;
}

function makeTitle(text) {
  const title = String(text || '').replace(/\s+/g, ' ').trim();
  return title.length > 64 ? `${title.slice(0, 61)}...` : title || 'New chat';
}

function messageTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function IndividualCourseAssistant({ courseId }) {
  const isLearningAssistant = !courseId;
  const conversationsUrl = assistantBaseUrl(courseId);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [error, setError] = useState('');
  const selectionRef = useRef(0);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const suggestedQuestions = [
    'Summarize my progress across courses.',
    'Which assignments still need my attention?',
    'What should I study next?',
    'What do I need to complete to earn my certificates?',
  ];

  useEffect(() => {
    let cancelled = false;
    const selection = ++selectionRef.current;

    (async () => {
      try {
        const data = await readResponse(
          await secureFetch(conversationsUrl),
          'Unable to load your chat history.'
        );
        if (cancelled) return;
        const items = Array.isArray(data.conversations) ? data.conversations : [];
        setConversations(items);
        const recent = items[0];
        if (!recent) return;

        const conversationData = await readResponse(
          await secureFetch(assistantConversationUrl(courseId, recent._id || recent.id)),
          'Unable to load your latest conversation.'
        );
        if (cancelled || selection !== selectionRef.current) return;
        setActiveId(conversationData.conversation.id);
        setMessages(conversationData.messages || []);
      } catch (requestError) {
        if (!cancelled) setError(requestError.message || 'Unable to load your chat history.');
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationsUrl, courseId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const startNewChat = () => {
    selectionRef.current += 1;
    setActiveId(null);
    setMessages([]);
    setDraft('');
    setError('');
    setHistoryOpen(false);
    inputRef.current?.focus();
  };

  const selectConversation = async (conversation) => {
    const selection = ++selectionRef.current;
    setActiveId(conversation.id || conversation._id);
    setMessages([]);
    setError('');
    setHistoryLoading(true);
    setHistoryOpen(false);
    try {
      const data = await readResponse(
        await secureFetch(assistantConversationUrl(courseId, conversation.id || conversation._id)),
        'Unable to load this conversation.'
      );
      if (selection !== selectionRef.current) return;
      setActiveId(data.conversation.id);
      setMessages(data.messages || []);
    } catch (requestError) {
      if (selection === selectionRef.current) {
        setError(requestError.message || 'Unable to load this conversation.');
      }
    } finally {
      if (selection === selectionRef.current) setHistoryLoading(false);
    }
  };

  const deleteConversation = async (conversation, event) => {
    event.stopPropagation();
    const id = conversation.id || conversation._id;
    if (!window.confirm(`Delete "${conversation.title}"? This cannot be undone.`)) return;
    const deletingActive = activeId === id;
    setError('');
    try {
      await readResponse(
        await secureFetch(assistantConversationUrl(courseId, id), { method: 'DELETE' }),
        'Unable to delete this conversation.'
      );
      if (deletingActive) selectionRef.current += 1;
      const remaining = conversations.filter((item) => (item.id || item._id) !== id);
      setConversations(remaining);
      if (deletingActive) {
        setActiveId(null);
        setMessages([]);
        if (remaining[0]) await selectConversation(remaining[0]);
        else setHistoryLoading(false);
      }
    } catch (requestError) {
      setError(requestError.message || 'Unable to delete this conversation.');
    }
  };

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setError('');
    setSending(true);
    setDraft('');
    const optimisticTimestamp = new Date().toISOString();
    setMessages((current) => [...current, {
      role: 'user',
      content: message,
      createdAt: optimisticTimestamp,
    }]);

    try {
      let conversationId = activeId;
      if (!conversationId) {
        const createData = await readResponse(
          await secureFetch(conversationsUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: makeTitle(message), ...(courseId ? { courseId } : {}) }),
          }),
          'Unable to start a new conversation.'
        );
        conversationId = createData.conversation.id;
        setActiveId(conversationId);
        setConversations((current) => [createData.conversation, ...current]);
      }

      const data = await readResponse(
        await secureFetch(assistantConversationUrl(courseId, conversationId, '/messages'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message }),
        }),
        'The AI assistant could not complete your request.'
      );
      setMessages((current) => [...current, {
        role: 'assistant',
        content: data.answer,
        citations: data.citations || [],
        createdAt: data.lastMessageAt || new Date().toISOString(),
      }]);
      setConversations((current) => current.map((item) => (
        (item.id || item._id) === conversationId
          ? { ...item, lastMessageAt: data.lastMessageAt || new Date().toISOString() }
          : item
      )).sort((a, b) => new Date(b.lastMessageAt || b.updatedAt) - new Date(a.lastMessageAt || a.updatedAt)));
    } catch (requestError) {
      setMessages((current) => current.filter((item) => (
        item.role !== 'user' || item.createdAt !== optimisticTimestamp
      )));
      setError(requestError.message || 'Unable to send your question.');
      setDraft(message);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const activeConversation = conversations.find(
    (conversation) => (conversation.id || conversation._id) === activeId
  );

  return (
    <section className="individual-course-assistant" aria-labelledby="individual-assistant-title">
      <header>
        <div className="individual-assistant-icon">{isLearningAssistant ? <Bot size={20} /> : <BookOpen size={20} />}</div>
        <div>
          <span>{isLearningAssistant ? 'YOUR LEARNING DATA' : 'YOUR COURSE NOTES'}</span>
          <h2 id="individual-assistant-title">{isLearningAssistant ? 'Ask AI' : 'Ask the course assistant'}</h2>
          <p>{isLearningAssistant
            ? 'Ask about your enrolled courses, progress, assignments, certificates, and unlocked lesson notes.'
            : 'Answers use published lesson notes and PDF text from unlocked chapters only.'}</p>
        </div>
      </header>
      <p className="individual-assistant-notice"><Bot size={15} /> Check important information against your course material. The assistant only uses your own learning records and does not see other learners&apos; work or hidden marking answers.</p>

      <div className="individual-assistant-workspace">
        <aside className={`individual-assistant-history ${historyOpen ? 'open' : ''}`} aria-label="Chat history">
          <div className="individual-assistant-history-heading">
            <b>Your chats</b>
            <button type="button" onClick={startNewChat} aria-label="Start a new chat" title="New chat" disabled={sending}>
              <Plus size={16} />
            </button>
          </div>
          <button type="button" className="individual-assistant-new-chat" onClick={startNewChat} disabled={sending}>
            <Plus size={15} /> New chat
          </button>
          <div className="individual-assistant-history-list">
            {historyLoading && !conversations.length && <span className="individual-assistant-history-empty">Loading chats…</span>}
            {!historyLoading && !conversations.length && <span className="individual-assistant-history-empty">Your saved chats will appear here.</span>}
            {conversations.map((conversation) => {
              const id = conversation.id || conversation._id;
              return (
                <div className={`individual-assistant-history-item ${activeId === id ? 'active' : ''}`} key={id}>
                  <button type="button" className="individual-assistant-history-select" onClick={() => selectConversation(conversation)} disabled={sending}>
                    <MessageSquare size={14} />
                    <span><b>{conversation.title}</b><small>{messageTime(conversation.lastMessageAt || conversation.updatedAt)}</small></span>
                  </button>
                  <button type="button" className="individual-assistant-delete" onClick={(event) => deleteConversation(conversation, event)} aria-label={`Delete ${conversation.title}`} title="Delete chat" disabled={sending}>
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        <div className="individual-assistant-chat">
          <div className="individual-assistant-chat-toolbar">
            <button type="button" className="individual-assistant-history-toggle" onClick={() => setHistoryOpen((open) => !open)}>
              <MessageSquare size={15} /> {historyOpen ? 'Hide history' : 'History'}
            </button>
            <b>{activeConversation?.title || 'New conversation'}</b>
            {activeConversation && (
              <button type="button" className="individual-assistant-toolbar-delete" onClick={(event) => deleteConversation(activeConversation, event)} aria-label="Delete current conversation" title="Delete chat" disabled={sending}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
          <div className="individual-assistant-messages" aria-live="polite">
            {!messages.length && !historyLoading && <div className="individual-assistant-empty"><Bot size={28} /><b>{isLearningAssistant ? 'Your learning companion' : 'Need help with a topic?'}</b><span>{isLearningAssistant ? 'Ask about your progress or get help with unlocked course material.' : "Ask a question about this course's published notes."}</span></div>}
            {historyLoading && <p className="individual-assistant-pending" role="status">Loading conversation…</p>}
            {messages.map((item, index) => (
              <article className={`individual-assistant-message ${item.role}`} key={item.id || `${item.role}-${item.createdAt || index}-${index}`}>
                <span className="individual-assistant-avatar">{item.role === 'user' ? <UserRound size={15} /> : <Bot size={15} />}</span>
                <div><b>{item.role === 'user' ? 'You' : isLearningAssistant ? 'Somesha AI' : 'Course assistant'}</b><p>{item.content}</p>
                  {item.citations?.length > 0 && <small>Sources: {item.citations.map((citation) => `${citation.reference} ${citation.title}`).join(' · ')}</small>}
                </div>
              </article>
            ))}
            {sending && <p className="individual-assistant-pending" role="status">{isLearningAssistant ? 'Checking your learning data and course notes…' : 'Reading your course notes…'}</p>}
            <div ref={messagesEndRef} />
          </div>
          {isLearningAssistant && !messages.length && !historyLoading && (
            <div className="individual-assistant-prompts" aria-label="Suggested questions">
              {suggestedQuestions.map((question) => (
                <button type="button" key={question} onClick={() => setDraft(question)} disabled={sending}>{question}</button>
              ))}
            </div>
          )}
          {error && <p className="individual-assistant-error" role="alert">{error}</p>}
          <form className="individual-assistant-form" onSubmit={send}>
            <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKeyDown} maxLength={MESSAGE_LIMIT} placeholder={isLearningAssistant ? 'Ask about your learning…' : 'Ask a course question…'} aria-label={isLearningAssistant ? 'Ask AI about your learning' : 'Ask the course assistant'} disabled={sending || historyLoading} />
            <button className="individual-button" type="submit" disabled={sending || historyLoading || !draft.trim()}><Send size={15} /> {sending ? 'Searching…' : 'Ask'}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
