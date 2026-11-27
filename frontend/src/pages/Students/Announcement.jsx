import { useEffect, useState, useCallback } from 'react';
import {
  Megaphone, RefreshCw, AlertCircle, X, Calendar, FileText,
  Image as ImageIcon, Paperclip, ExternalLink, Eye, Clock,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

export default function Announcement() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await secureFetch('/api/student/announcements');
      if (!res.ok) throw new Error('Failed to load announcements.');
      const data = await res.json();
      setItems(data.items || []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openAnnouncement = async (ann) => {
    setViewing(ann);
    if (!ann.isReadByMe) {
      try {
        await secureFetch(`/api/student/announcements/${ann._id}/read`, { method: 'PATCH' });
        setItems((prev) => prev.map((a) => a._id === ann._id ? { ...a, isReadByMe: true } : a));
      } catch (_) { /* silent */ }
    }
  };

  return (
    <div className="ann-wrap">
      <style>{annCss}</style>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <button className="secondary" onClick={load} disabled={loading} style={{ padding: '6px 12px', fontSize: 11 }}>
          <RefreshCw size={12} className={loading ? 'spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '10px 12px', background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {loading && items.length === 0 && (
        <div className="ann-empty">
          <div className="ann-spinner" />
          <p>Loading announcements…</p>
        </div>
      )}

      {!loading && items.length === 0 && !error && (
        <div className="ann-empty">
          <Megaphone size={36} style={{ opacity: 0.4 }} />
          <b style={{ marginTop: 6 }}>No announcements yet</b>
          <p>Updates and notices from your school will appear here.</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="ann-grid">
          {items.map((a) => (
            <AnnouncementCard key={a._id} ann={a} onClick={() => openAnnouncement(a)} />
          ))}
        </div>
      )}

      {viewing && (
        <AnnouncementModal ann={viewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

/* =========================================================
   CARD
   ========================================================= */
function AnnouncementCard({ ann, onClick }) {
  const priority = ann.priority || 'normal';
  const images = (ann.attachments || []).filter((a) => (a.mimeType || '').startsWith('image/'));
  const docs = (ann.attachments || []).filter((a) => !(a.mimeType || '').startsWith('image/'));
  const unread = !ann.isReadByMe;

  return (
    <article
      className={`ann-card priority-${priority} ${unread ? 'unread' : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}
    >
      <div className="ann-accent" />
      <div className="ann-body">
        <div className="ann-badges">
          {unread && <span className="ann-badge-unread">● New</span>}
          {priority !== 'normal' && (
            <span className={`ann-badge ${priority}`}>{priority.toUpperCase()}</span>
          )}
          {(ann.attachments || []).length > 0 && (
            <span className="ann-badge subtle" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Paperclip size={9} /> {ann.attachments.length}
            </span>
          )}
        </div>

        <h4 className="ann-title">{ann.title}</h4>
        <p className="ann-snippet">
          {(ann.content || '').slice(0, 200)}{(ann.content || '').length > 200 ? '…' : ''}
        </p>

        {images.length > 0 && (
          <div className="ann-thumbs">
            {images.slice(0, 3).map((img, i) => (
              <div key={i} className="ann-thumb">
                <img src={img.url} alt="" loading="lazy" />
              </div>
            ))}
            {images.length > 3 && <div className="ann-thumb-more">+{images.length - 3}</div>}
          </div>
        )}

        <div className="ann-meta">
          <span><Calendar size={10} style={{ verticalAlign: 'middle' }} /> {new Date(ann.publishedAt || ann.createdAt).toLocaleDateString()}</span>
          {ann.createdBy?.name && <span>· {ann.createdBy.name}</span>}
          {docs.length > 0 && <span>· {docs.length} file{docs.length !== 1 ? 's' : ''}</span>}
        </div>
      </div>
    </article>
  );
}

/* =========================================================
   MODAL
   ========================================================= */
function AnnouncementModal({ ann, onClose }) {
  const images = (ann.attachments || []).filter((a) => (a.mimeType || '').startsWith('image/'));
  const docs = (ann.attachments || []).filter((a) => !(a.mimeType || '').startsWith('image/'));

  return (
    <div className="ann-modal-back" onClick={onClose}>
      <div className="ann-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ann-modal-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ann-badges" style={{ marginBottom: 6 }}>
              {ann.priority !== 'normal' && (
                <span className={`ann-badge ${ann.priority}`}>{ann.priority.toUpperCase()}</span>
              )}
              <span className="ann-badge subtle" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Clock size={9} /> {new Date(ann.publishedAt || ann.createdAt).toLocaleString()}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, lineHeight: 1.3 }}>{ann.title}</h3>
            {ann.createdBy?.name && (
              <p style={{ margin: '4px 0 0', fontSize: 11, color: '#64748b' }}>By {ann.createdBy.name}</p>
            )}
          </div>
          <button className="ann-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="ann-modal-body">
          <p style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 13, lineHeight: 1.7, color: '#0f172a' }}>
            {ann.content}
          </p>

          {images.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8, marginTop: 16 }}>
              {images.map((img, i) => (
                <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" style={{ borderRadius: 8, overflow: 'hidden', background: '#f8fafc', aspectRatio: '1' }}>
                  <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </a>
              ))}
            </div>
          )}

          {docs.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: '#64748b', marginBottom: 6 }}>
                Attachments
              </div>
              {docs.map((d, i) => (
                <a
                  key={i}
                  href={d.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: 8, marginBottom: 6, fontSize: 12, color: '#0f172a', textDecoration: 'none' }}
                >
                  <FileText size={14} />
                  <span style={{ flex: 1 }}>{d.fileName}</span>
                  <ExternalLink size={12} color="#64748b" />
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="ann-modal-foot">
          <button className="secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   STYLES
   ========================================================= */
const annCss = `
.ann-wrap { padding: 16px 18px; }
.ann-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }

.ann-card {
  position: relative; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px;
  overflow: hidden; cursor: pointer; transition: box-shadow 0.15s, border-color 0.15s, transform 0.1s;
  display: flex; flex-direction: column;
}
.ann-card:hover { box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08); border-color: #cbd5e1; }
.ann-card:active { transform: scale(0.998); }
.ann-card.unread { border-color: #bfdbfe; background: #fafdff; }
.ann-accent { height: 3px; background: #4f46e5; }
.ann-card.priority-high .ann-accent { background: #f59e0b; }
.ann-card.priority-urgent .ann-accent { background: #ef4444; }
.ann-body { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }

.ann-badges { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.ann-badge {
  font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em;
  padding: 2px 7px; border-radius: 999px; background: #f1f5f9; color: #334155;
}
.ann-badge.high { background: #fef3c7; color: #92400e; }
.ann-badge.urgent { background: #fee2e2; color: #991b1b; }
.ann-badge.subtle { background: #f8fafc; border: 1px solid #e2e8f0; color: #64748b; }
.ann-badge-unread { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #dbeafe; color: #1e40af; }

.ann-title { margin: 0; font-size: 14px; font-weight: 800; color: #0f172a; line-height: 1.35; }
.ann-snippet { margin: 0; font-size: 12px; color: #475569; line-height: 1.5; }

.ann-thumbs { display: flex; gap: 4px; }
.ann-thumb { width: 46px; height: 46px; border-radius: 6px; overflow: hidden; background: #f8fafc; }
.ann-thumb img { width: 100%; height: 100%; object-fit: cover; }
.ann-thumb-more { width: 46px; height: 46px; border-radius: 6px; background: #f1f5f9; display: grid; place-items: center; font-size: 10px; font-weight: 800; color: #64748b; }

.ann-meta { font-size: 10px; color: #64748b; display: flex; gap: 5px; flex-wrap: wrap; margin-top: auto; }

.ann-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 40px 20px; gap: 8px; color: #94a3b8; text-align: center;
}
.ann-empty b { font-size: 14px; color: #334155; }
.ann-empty p { margin: 0; font-size: 12px; color: #64748b; }
.ann-spinner {
  width: 28px; height: 28px; border: 3px solid #e2e8f0; border-top-color: #4f46e5;
  border-radius: 50%; animation: annSpin 0.8s linear infinite;
}
@keyframes annSpin { to { transform: rotate(360deg); } }
.spin { animation: annSpin 0.8s linear infinite; }

.ann-modal-back {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(4px);
  display: grid; place-items: center; padding: 18px; z-index: 150;
}
.ann-modal {
  width: 100%; max-width: 640px; max-height: calc(100vh - 36px); background: #fff;
  border-radius: 16px; display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
}
.ann-modal-head {
  display: flex; gap: 12px; padding: 18px 20px; border-bottom: 1px solid #e2e8f0; align-items: flex-start;
}
.ann-modal-body { padding: 18px 20px; overflow-y: auto; }
.ann-modal-foot { padding: 12px 20px; border-top: 1px solid #e2e8f0; display: flex; justify-content: flex-end; }
.ann-icon-btn {
  background: transparent; border: 1px solid #cbd5e1; color: #475569; width: 32px; height: 32px;
  border-radius: 8px; cursor: pointer; display: grid; place-items: center; flex-shrink: 0;
}
.ann-icon-btn:hover { background: #f8fafc; }

html.dark-theme .ann-card { background: #1e293b; border-color: #334155; }
html.dark-theme .ann-card:hover { border-color: #475569; }
html.dark-theme .ann-card.unread { background: #0f1e35; border-color: #1d4ed8; }
html.dark-theme .ann-title { color: #f8fafc; }
html.dark-theme .ann-snippet { color: #cbd5e1; }
html.dark-theme .ann-meta { color: #94a3b8; }
html.dark-theme .ann-badge { background: #334155; color: #cbd5e1; }
html.dark-theme .ann-badge.high { background: #78350f; color: #fbbf24; }
html.dark-theme .ann-badge.urgent { background: #7f1d1d; color: #fca5a5; }
html.dark-theme .ann-badge.subtle { background: #0f172a; border-color: #334155; color: #94a3b8; }
html.dark-theme .ann-badge-unread { background: #1e3a8a; color: #93c5fd; }
html.dark-theme .ann-thumb, html.dark-theme .ann-thumb-more { background: #0f172a; }
html.dark-theme .ann-thumb-more { color: #94a3b8; }
html.dark-theme .ann-empty { color: #94a3b8; }
html.dark-theme .ann-empty b { color: #cbd5e1; }
html.dark-theme .ann-empty p { color: #94a3b8; }
html.dark-theme .ann-spinner { border-color: #334155; border-top-color: #6366f1; }
html.dark-theme .ann-modal { background: #1e293b; }
html.dark-theme .ann-modal-head { border-bottom-color: #334155; }
html.dark-theme .ann-modal-body p { color: #f8fafc; }
html.dark-theme .ann-modal-foot { border-top-color: #334155; }
html.dark-theme .ann-icon-btn { background: #0f172a; border-color: #334155; color: #cbd5e1; }
`;