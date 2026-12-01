import { useEffect, useState } from 'react';
import { secureFetch } from '../auth/authApi';
import './CommunicationsWorkspace.css';

const readJson = async (url, options) => {
  const response = await secureFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
};

const fetchSafeguardingData = async () => Promise.all([
  readJson('/api/communications/safeguarding/officers'),
  readJson('/api/communications/safeguarding/audit'),
]);

export default function SafeguardingPanel({ isAdmin = false }) {
  const [reason, setReason] = useState('');
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [messages, setMessages] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOfficers = async () => {
    try {
      const [officerData, auditData] = await fetchSafeguardingData();
      setOfficers(officerData.officers || []);
      setAudit(auditData.entries || []);
    } catch (loadError) {
      if (!String(loadError.message).includes('403')) setError(loadError.message);
    }
  };

  useEffect(() => {
    let active = true;
    if (!isAdmin) return () => { active = false; };
    fetchSafeguardingData()
      .then(([officerData, auditData]) => {
        if (!active) return;
        setOfficers(officerData.officers || []);
        setAudit(auditData.entries || []);
      })
      .catch((loadError) => {
        if (active && !String(loadError.message).includes('403')) setError(loadError.message);
      });
    return () => { active = false; };
  }, [isAdmin]);

  const loadConversations = async (event) => {
    event.preventDefault();
    if (reason.trim().length < 10) {
      setError('Enter a monitoring reason of at least 10 characters.');
      return;
    }
    setBusy(true);
    setError('');
    setMessages([]);
    try {
      const data = await readJson(`/api/communications/safeguarding/conversations?reason=${encodeURIComponent(reason.trim())}`);
      setConversations(data.conversations || []);
      setSelectedId('');
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setBusy(false);
    }
  };

  const openConversation = async (id) => {
    setSelectedId(id);
    setBusy(true);
    setError('');
    try {
      const data = await readJson(`/api/communications/safeguarding/conversations/${encodeURIComponent(id)}/messages?reason=${encodeURIComponent(reason.trim())}`);
      setMessages(data.messages || []);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleOfficer = async (officer) => {
    setError('');
    try {
      await readJson(`/api/communications/safeguarding/officers/${encodeURIComponent(officer._id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !officer.safeguardingOfficer }),
      });
      setOfficers((current) => current.map((item) => (
        String(item._id) === String(officer._id) ? { ...item, safeguardingOfficer: !item.safeguardingOfficer } : item
      )));
    } catch (updateError) {
      setError(updateError.message);
    }
  };

  const deleteConversation = async () => {
    if (!selectedId || reason.trim().length < 10) return;
    if (!window.confirm('Permanently delete this conversation and all attached messages?')) return;
    setBusy(true);
    setError('');
    try {
      await readJson(`/api/communications/safeguarding/conversations/${encodeURIComponent(selectedId)}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setConversations((current) => current.filter((item) => String(item._id) !== selectedId));
      setSelectedId('');
      setMessages([]);
      await loadOfficers();
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="communications-workspace">
      <header className="communications-heading">
        <div>
          <span className="communications-kicker">RESTRICTED SCHOOL ACCESS</span>
          <h2>Safeguarding review</h2>
          <p>Conversation access is school-scoped, reason-recorded, and included in the monitoring audit log.</p>
        </div>
      </header>
      {error && <div className="communications-error" role="alert">{error}<button type="button" onClick={() => setError('')}>Dismiss</button></div>}
      <form className="safeguarding-reason" onSubmit={loadConversations}>
        <label htmlFor="monitor-reason">Reason for reviewing conversations</label>
        <div><input id="monitor-reason" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} required placeholder="Describe the policy or safety concern…" />
        <button type="submit" disabled={busy || reason.trim().length < 10}>{busy ? 'Loading…' : 'Load conversations'}</button></div>
      </form>
      <div className="communication-chat safeguarding-grid">
        <aside className="communication-chat-list">
          <strong>Monitored conversations</strong>
          {conversations.map((conversation) => (
            <button type="button" key={conversation._id} className={selectedId === String(conversation._id) ? 'selected' : ''} onClick={() => void openConversation(String(conversation._id))}>
              <span>{conversation.studentId?.name || 'Student'} ↔ {conversation.instructorId?.name || 'Instructor'}</span>
              <small>{conversation.classSubjectId?.subjectId?.name || 'Subject'} · {new Date(conversation.lastMessageAt).toLocaleString()}</small>
            </button>
          ))}
          {!conversations.length && <p>No monitored conversations loaded.</p>}
        </aside>
        <div className="communication-chat-main">
          {selectedId && <button className="safeguarding-delete" type="button" disabled={busy} onClick={() => void deleteConversation()}>Delete retained conversation</button>}
          {messages.map((message) => (
            <article className="communication-message safeguarding-message" key={message._id}>
              <strong>{message.senderId?.name || 'User'} · {message.senderId?.role || ''}</strong>
              <p>{message.body}</p>
              <time>{new Date(message.createdAt).toLocaleString()}</time>
              {(message.attachments || []).map((attachment) => (
                <a key={attachment.fileKey} href={`${attachment.url}?reason=${encodeURIComponent(reason)}`} target="_blank" rel="noreferrer">{attachment.fileName}</a>
              ))}
            </article>
          ))}
          {selectedId && !messages.length && <div className="communications-empty">This conversation has no retained messages.</div>}
        </div>
      </div>
      {isAdmin && <section className="safeguarding-officers">
        <h3>Designated safeguarding staff</h3>
        <p>School administrators can grant monitoring access to active instructors or academic staff.</p>
        {officers.map((officer) => (
          <label key={officer._id} className="safeguarding-officer">
            <span>{officer.name} <small>{officer.role}{officer.isActive ? '' : ' · inactive'}</small></span>
            <input type="checkbox" checked={Boolean(officer.safeguardingOfficer)} disabled={!officer.isActive} onChange={() => void toggleOfficer(officer)} />
          </label>
        ))}
        <h3>Recent monitoring audit</h3>
        {!audit.length && <p>No monitored access has been recorded.</p>}
        {audit.slice(0, 20).map((entry) => (
          <div className="safeguarding-audit-row" key={entry._id}>
            <span>{entry.actorId?.name || 'Staff'} · {entry.action.replace('monitor_', '')}</span>
            <small>{entry.reason} · {new Date(entry.createdAt).toLocaleString()}</small>
          </div>
        ))}
      </section>}
    </section>
  );
}
