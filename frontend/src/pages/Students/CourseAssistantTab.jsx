import { useState } from 'react';
import { BookOpen, Bot, Send, UserRound } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import './CourseAssistantTab.css';

export default function CourseAssistantTab() {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    const history = messages.slice(-6).map((item) => ({
      role: item.role,
      content: item.content,
    }));
    setMessages((current) => [...current, { role: 'user', content: message }]);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const response = await secureFetch('/api/ai/course-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Course assistant is unavailable.');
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
    <section className="course-ai">
      <header className="course-ai-heading">
        <div className="course-ai-icon"><BookOpen size={22} /></div>
        <div>
          <span>YOUR PUBLISHED COURSE NOTES</span>
          <h2>Course Q&amp;A</h2>
          <p>Answers are grounded in material published for your enrolled subjects, with source references.</p>
        </div>
      </header>
      <div className="course-ai-notice" role="note">
        <Bot size={16} /> The assistant can only use authorized course materials. Verify important answers with your instructor.
      </div>
      <div className="course-ai-messages" aria-live="polite">
        {!messages.length && (
          <div className="course-ai-empty">
            <BookOpen size={26} />
            <strong>Ask a question about your course notes</strong>
            <span>For example: “What are the main stages of photosynthesis?”</span>
          </div>
        )}
        {messages.map((item, index) => (
          <article className={`course-ai-message ${item.role}`} key={`${item.role}-${index}`}>
            <div className="course-ai-message-icon">{item.role === 'user' ? <UserRound size={15} /> : <Bot size={15} />}</div>
            <div className="course-ai-message-content">
              <span>{item.role === 'user' ? 'You' : 'Course assistant'}</span>
              <p>{item.content}</p>
              {item.citations?.length > 0 && (
                <div className="course-ai-citations">
                  <strong>Sources</strong>
                  {item.citations.map((citation, citationIndex) => (
                    <span key={`${citation.materialId}-${citation.page || citationIndex}`}>
                      [{citationIndex + 1}] {citation.title}{citation.page ? ` · page ${citation.page}` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
        {sending && <div className="course-ai-pending"><span />Searching your course notes…</div>}
      </div>
      {error && <div className="course-ai-error" role="alert">{error}</div>}
      <form className="course-ai-form" onSubmit={send}>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder="Ask a course question…" aria-label="Course question" disabled={sending} />
        <button type="submit" disabled={sending || !draft.trim()}><Send size={16} />{sending ? 'Searching…' : 'Ask'}</button>
      </form>
    </section>
  );
}
