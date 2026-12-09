import { useState } from 'react';
import { Bot, BookOpen, Send, UserRound } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

export default function IndividualCourseAssistant({ courseId }) {
  const isLearningAssistant = !courseId;
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const suggestedQuestions = [
    'Summarize my progress across courses.',
    'Which assignments still need my attention?',
    'What should I study next?',
    'What do I need to complete to earn my certificates?',
  ];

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
      const endpoint = isLearningAssistant
        ? '/api/individual-learning/assistant'
        : `/api/individual-learning/courses/${encodeURIComponent(courseId)}/assistant`;
      const response = await secureFetch(endpoint, {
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
        <div className="individual-assistant-icon">{isLearningAssistant ? <Bot size={20} /> : <BookOpen size={20} />}</div>
        <div>
          <span>{isLearningAssistant ? 'YOUR LEARNING DATA' : 'YOUR COURSE NOTES'}</span>
          <h2 id="individual-assistant-title">{isLearningAssistant ? 'Ask AI' : 'Ask the course assistant'}</h2>
          <p>{isLearningAssistant
            ? 'Ask about your enrolled courses, progress, assignments, certificates, and unlocked lesson notes.'
            : 'Answers use published lesson notes and PDF text from unlocked chapters only.'}</p>
        </div>
      </header>
      <p className="individual-assistant-notice"><Bot size={15} /> Check important information against your course material. The assistant only uses your own learning records and does not see other learners' work or hidden marking answers.</p>
      <div className="individual-assistant-messages" aria-live="polite">
        {!messages.length && <div className="individual-assistant-empty"><Bot size={28} /><b>{isLearningAssistant ? 'Your learning companion' : 'Need help with a topic?'}</b><span>{isLearningAssistant ? 'Ask about your progress or get help with unlocked course material.' : "Ask a question about this course's published notes."}</span></div>}
        {messages.map((item, index) => (
          <article className={`individual-assistant-message ${item.role}`} key={`${item.role}-${index}`}>
            <span className="individual-assistant-avatar">{item.role === 'user' ? <UserRound size={15} /> : <Bot size={15} />}</span>
            <div><b>{item.role === 'user' ? 'You' : isLearningAssistant ? 'Somesha AI' : 'Course assistant'}</b><p>{item.content}</p>
              {item.citations?.length > 0 && <small>Sources: {item.citations.map((citation) => `${citation.reference} ${citation.title}`).join(' · ')}</small>}
            </div>
          </article>
        ))}
        {sending && <p className="individual-assistant-pending" role="status">{isLearningAssistant ? 'Checking your learning data and course notes…' : 'Reading your course notes…'}</p>}
      </div>
      {isLearningAssistant && !messages.length && (
        <div className="individual-assistant-prompts" aria-label="Suggested questions">
          {suggestedQuestions.map((question) => (
            <button type="button" key={question} onClick={() => setDraft(question)} disabled={sending}>{question}</button>
          ))}
        </div>
      )}
      {error && <p className="individual-assistant-error" role="alert">{error}</p>}
      <form className="individual-assistant-form" onSubmit={send}>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder={isLearningAssistant ? 'Ask about your learning…' : 'Ask a course question…'} aria-label={isLearningAssistant ? 'Ask AI about your learning' : 'Ask the course assistant'} disabled={sending} />
        <button className="individual-button" type="submit" disabled={sending || !draft.trim()}><Send size={15} /> {sending ? 'Searching…' : 'Ask'}</button>
      </form>
    </section>
  );
}
