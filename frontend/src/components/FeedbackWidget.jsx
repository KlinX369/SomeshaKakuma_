import { useState } from 'react';
import { Bug, CheckCircle2, MessageSquarePlus, Send, X } from 'lucide-react';
import { secureFetch } from '../auth/authApi';
import './FeedbackWidget.css';

const categories = [
  ['bug', 'Something is not working'],
  ['crash', 'Crash or failure'],
  ['access', 'Sign-in or access problem'],
  ['content', 'Incorrect or missing content'],
  ['billing', 'Payment or billing'],
  ['suggestion', 'Suggest an update'],
  ['other', 'Other feedback'],
];

export default function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ category: 'bug', title: '', description: '', impact: 'normal' });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await secureFetch('/api/platform-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          pageUrl: `${window.location.pathname}${window.location.search}`,
          userAgent: window.navigator.userAgent,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Your report could not be sent.');
      setSent(true);
      setForm({ category: 'bug', title: '', description: '', impact: 'normal' });
    } catch (submitError) {
      setError(submitError.message || 'Your report could not be sent. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    setSent(false);
    setError('');
  };

  return (
    <div className="feedback-widget">
      <button
        className="feedback-launch"
        type="button"
        onClick={() => { setOpen(true); setSent(false); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Report a problem"
      >
        <MessageSquarePlus size={18} />
        <span>Report a problem</span>
      </button>
      {open && (
        <div className="feedback-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <section className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
            <header>
              <div className="feedback-icon"><Bug size={20} /></div>
              <div><h2 id="feedback-title">{sent ? 'Thank you for your feedback' : 'Tell us what happened'}</h2><p>Your report goes directly to the platform team.</p></div>
              <button className="feedback-close" type="button" onClick={close} aria-label="Close feedback form"><X size={19} /></button>
            </header>
            {sent ? (
              <div className="feedback-success" role="status">
                <CheckCircle2 size={34} />
                <p>Your report has been sent. We appreciate you helping us improve SomeshaKakuma.</p>
                <button type="button" className="feedback-submit" onClick={close}>Done</button>
              </div>
            ) : (
              <form onSubmit={submit}>
                <label>What kind of feedback is this?
                  <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                    {categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </label>
                <label>Short title
                  <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} minLength={5} maxLength={120} required placeholder="e.g. Course video stops playing" />
                </label>
                <label>What happened? Include steps to reproduce if you can.
                  <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} minLength={20} maxLength={5000} required rows={5} placeholder="Describe the issue, suggestion, or complaint..." />
                </label>
                <label>Impact
                  <select value={form.impact} onChange={(event) => setForm({ ...form, impact: event.target.value })}>
                    <option value="low">Minor inconvenience</option>
                    <option value="normal">Affects my work</option>
                    <option value="high">I cannot continue</option>
                  </select>
                </label>
                <p className="feedback-context">We’ll include the page you’re on and basic browser details to help diagnose issues.</p>
                {error && <p className="feedback-error" role="alert">{error}</p>}
                <button className="feedback-submit" type="submit" disabled={busy}>
                  <Send size={16} /> {busy ? 'Sending report…' : 'Send report'}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
