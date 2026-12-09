import { useState } from 'react';
import { Bot, BookOpen, Send, UserRound } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

export default function IndividualCourseAssistant({ courseId }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    const history = messages.slice(-6).map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: 'user', content: message }]);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const response = await secureFetch(`/api/individual-learning/courses/${encodeURIComponent(courseId)}/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'The course assistant is unavailable.');
      setMessages((current) => [...current, {
        role: 'assistant',
        content: data.answer,
        citations: data.citations || [],
      }]);
    } catch (requestError) {
      setError(requestError.message || 'Unable to send your question.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="individual-course-assistant" aria-labelledby="individual-assistant-title">
      <header>
        <div className="individual-assistant-icon"><BookOpen size={20} /></div>
        <div><span>YOUR COURSE NOTES</span><h2 id="individual-assistant-title">Ask the course assistant</h2><p>Answers use published lesson notes and PDF text from unlocked chapters only.</p></div>
      </header>
      <p className="individual-assistant-notice"><Bot size={15} /> Check important information against the course material. The assistant does not see other learners' work or hidden marking answers.</p>
      <div className="individual-assistant-messages" aria-live="polite">
        {!messages.length && <div className="individual-assistant-empty"><Bot size={28} /><b>Need help with a topic?</b><span>Ask a question about this course's published notes.</span></div>}
        {messages.map((item, index) => (
          <article className={`individual-assistant-message ${item.role}`} key={`${item.role}-${index}`}>
            <span className="individual-assistant-avatar">{item.role === 'user' ? <UserRound size={15} /> : <Bot size={15} />}</span>
            <div><b>{item.role === 'user' ? 'You' : 'Course assistant'}</b><p>{item.content}</p>
              {item.citations?.length > 0 && <small>Sources: {item.citations.map((citation) => `${citation.reference} ${citation.title}`).join(' · ')}</small>}
            </div>
          </article>
        ))}
        {sending && <p className="individual-assistant-pending" role="status">Reading your course notes…</p>}
      </div>
      {error && <p className="individual-assistant-error" role="alert">{error}</p>}
      <form className="individual-assistant-form" onSubmit={send}>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder="Ask a course question…" aria-label="Ask the course assistant" disabled={sending} />
        <button className="individual-button" type="submit" disabled={sending || !draft.trim()}><Send size={15} /> {sending ? 'Searching…' : 'Ask'}</button>
      </form>
    </section>
  );
}
