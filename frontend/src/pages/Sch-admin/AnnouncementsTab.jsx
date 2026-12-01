import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Megaphone, Plus, RefreshCw, AlertCircle, X, Trash2, Edit,
  Send, Archive, Copy, FileText, Image as ImageIcon, Paperclip,
  Calendar, Eye, ExternalLink, Upload,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

/* =========================================================
   MAIN COMPONENT
   ========================================================= */
export default function AnnouncementsTab() {
  const [subTab, setSubTab] = useState('school'); // 'school' | 'organization'
  const [schoolList, setSchoolList] = useState({ items: [], total: 0 });
  const [orgList, setOrgList] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [school, org] = await Promise.all([
        secureFetch('/api/sch-admin/announcements').then(r => r.ok ? r.json() : { items: [], total: 0 }),
        secureFetch('/api/sch-admin/announcements/organization').then(r => r.ok ? r.json() : { items: [], total: 0 }),
      ]);
      setSchoolList(school);
      setOrgList(org);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const currentList = subTab === 'school' ? schoolList : orgList;

  const openCompose = (ann = null) => {
    setEditing(ann);
    setComposeOpen(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this announcement permanently?')) return;
    const res = await secureFetch(`/api/sch-admin/announcements/${id}`, { method: 'DELETE' });
    if (res.ok) { setViewing(null); await load(); }
    else alert((await res.json()).message || 'Delete failed.');
  };

  const handlePublish = async (id) => {
    const res = await secureFetch(`/api/sch-admin/announcements/${id}/publish`, { method: 'POST' });
    if (res.ok) { await load(); }
    else alert((await res.json()).message || 'Publish failed.');
  };

  const handleArchive = async (id) => {
    if (!window.confirm('Archive this announcement? Recipients will no longer see it.')) return;
    const res = await secureFetch(`/api/sch-admin/announcements/${id}/archive`, { method: 'POST' });
    if (res.ok) { await load(); }
    else alert((await res.json()).message || 'Archive failed.');
  };

  const handleDuplicate = async (id) => {
    const res = await secureFetch(`/api/sch-admin/announcements/${id}/duplicate`, { method: 'POST' });
    if (res.ok) { await load(); }
    else alert((await res.json()).message || 'Duplicate failed.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="sa-card" style={{ paddingBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="sa-card-title" style={{ margin: 0 }}>Announcements</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--sa-muted)' }}>
              Broadcast to students, staff, parents — school-wide or targeted.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="sa-btn secondary" onClick={load} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
            </button>
            {subTab === 'school' && (
              <button className="sa-btn primary" onClick={() => openCompose()}>
                <Plus size={14} /> Compose
              </button>
            )}
          </div>
        </div>
        <div className="acad-sub-tabs" style={{ marginTop: 16, marginBottom: 0 }}>
          <button
            className={`acad-sub-tab ${subTab === 'school' ? 'active' : ''}`}
            onClick={() => setSubTab('school')}
          >
            School ({schoolList.total})
          </button>
          <button
            className={`acad-sub-tab ${subTab === 'organization' ? 'active' : ''}`}
            onClick={() => setSubTab('organization')}
          >
            Organization ({orgList.total})
          </button>
        </div>
      </div>

      {error && <div className="sa-alert"><AlertCircle size={14} /> {error}</div>}

      {loading && currentList.items.length === 0 && (
        <div className="sa-card"><div className="sa-empty">Loading…</div></div>
      )}

      {!loading && currentList.items.length === 0 && (
        <div className="sa-card">
          <div className="sa-empty">
            <Megaphone size={32} style={{ opacity: 0.5 }} />
            <p>
              {subTab === 'school'
                ? 'No school announcements yet. Click "Compose" to create your first.'
                : 'No announcements from your organization.'}
            </p>
          </div>
        </div>
      )}

      {currentList.items.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
          {currentList.items.map(a => (
            <AnnouncementCard
              key={a._id}
              ann={a}
              editable={subTab === 'school'}
              onView={() => setViewing(a)}
              onEdit={() => openCompose(a)}
              onDelete={() => handleDelete(a._id)}
              onPublish={() => handlePublish(a._id)}
              onArchive={() => handleArchive(a._id)}
              onDuplicate={() => handleDuplicate(a._id)}
            />
          ))}
        </div>
      )}

      {composeOpen && (
        <ComposeModal
          editing={editing}
          onClose={() => setComposeOpen(false)}
          onSaved={async () => { setComposeOpen(false); await load(); }}
        />
      )}
      {viewing && (
        <ViewModal
          ann={viewing}
          editable={subTab === 'school'}
          onClose={() => setViewing(null)}
          onEdit={() => { setViewing(null); openCompose(viewing); }}
          onDelete={() => handleDelete(viewing._id)}
        />
      )}
    </div>
  );
}

/* =========================================================
   ANNOUNCEMENT CARD
   ========================================================= */
function AnnouncementCard({ ann, editable, onView, onEdit, onDelete, onPublish, onArchive, onDuplicate }) {
  const priority = ann.priority || 'normal';
  const images = (ann.attachments || []).filter(a => (a.mimeType || '').startsWith('image/'));
  const docs = (ann.attachments || []).filter(a => !(a.mimeType || '').startsWith('image/'));
  const status = ann.status || 'live';

  const statusBadge = {
    draft:     { cls: 'neutral', label: 'Draft' },
    scheduled: { cls: 'neutral', label: 'Scheduled' },
    live:      { cls: 'success', label: 'Live' },
    expired:   { cls: 'danger',  label: 'Expired' },
    archived:  { cls: 'neutral', label: 'Archived' },
  }[status] || { cls: 'neutral', label: status };

  return (
    <article className="sa-card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        height: 4,
        background: priority === 'urgent' ? '#ef4444' : priority === 'high' ? '#f59e0b' : '#4f46e5',
      }} />
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', flex: 1, gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className={`sa-badge ${statusBadge.cls}`}>{statusBadge.label}</span>
          {priority !== 'normal' && <span className={`sa-badge ${priority === 'urgent' ? 'danger' : 'neutral'}`}>{priority.toUpperCase()}</span>}
          {(ann.attachments || []).length > 0 && (
            <span className="sa-badge neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Paperclip size={9} /> {ann.attachments.length}
            </span>
          )}
        </div>

        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>{ann.title}</h3>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--sa-muted)', lineHeight: 1.5 }}>
          {(ann.content || '').slice(0, 160)}{(ann.content || '').length > 160 ? '…' : ''}
        </p>

        {images.length > 0 && (
          <div style={{ display: 'flex', gap: 4 }}>
            {images.slice(0, 3).map((img, i) => (
              <div key={i} style={{ width: 50, height: 50, borderRadius: 6, overflow: 'hidden', background: 'var(--sa-bg)' }}>
                <img src={img.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
            ))}
            {images.length > 3 && (
              <div style={{ width: 50, height: 50, borderRadius: 6, background: 'var(--sa-bg)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 800, color: 'var(--sa-muted)' }}>
                +{images.length - 3}
              </div>
            )}
          </div>
        )}

        <div style={{ fontSize: 10, color: 'var(--sa-muted)', display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
          <span><Calendar size={10} style={{ verticalAlign: 'middle' }} /> {new Date(ann.createdAt).toLocaleDateString()}</span>
          {ann.createdBy?.name && <span>· {ann.createdBy.name}</span>}
          {docs.length > 0 && <span>· {docs.length} file{docs.length !== 1 ? 's' : ''}</span>}
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          <button className="sa-btn secondary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={onView}>
            <Eye size={11} /> View
          </button>
          {editable && (
            <>
              {status === 'draft' && (
                <button className="sa-btn primary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={onPublish}>
                  <Send size={11} /> Publish
                </button>
              )}
              <button className="sa-btn secondary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={onEdit}>
                <Edit size={11} />
              </button>
              {status !== 'archived' && (
                <button className="sa-btn secondary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={onArchive} title="Archive">
                  <Archive size={11} />
                </button>
              )}
              <button className="sa-btn secondary" style={{ padding: '6px 10px', fontSize: 11 }} onClick={onDuplicate} title="Duplicate">
                <Copy size={11} />
              </button>
              <button className="sa-btn secondary" style={{ padding: '6px 10px', fontSize: 11, color: '#ef4444' }} onClick={onDelete} title="Delete">
                <Trash2 size={11} />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

/* =========================================================
   COMPOSE MODAL
   ========================================================= */
function ComposeModal({ editing, onClose, onSaved }) {
  const isEdit = Boolean(editing);
  const [form, setForm] = useState({
    title: editing?.title || '',
    content: editing?.content || '',
    priority: editing?.priority || 'normal',
    attachments: editing?.attachments || [],
    audience: editing?.audience || { type: 'all', roles: [], classIds: [], streamIds: [], userIds: [] },
    channels: editing?.channels || { inApp: true, email: false, sms: false },
    publishAt: editing?.publishAt ? new Date(editing.publishAt).toISOString().slice(0, 16) : '',
    expiresAt: editing?.expiresAt ? new Date(editing.expiresAt).toISOString().slice(0, 16) : '',
    status: editing?.status || 'live',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true); setError('');
    try {
      const newAttachments = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append('context', 'ANNOUNCEMENT');
        fd.append('file', file);
        const res = await secureFetch('/api/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Upload failed.');
        newAttachments.push({
          url: data.url,
          fileName: data.originalName || file.name,
          mimeType: data.mimeType || file.type,
          size: data.fileSize || file.size,
        });
      }
      setForm(f => ({ ...f, attachments: [...f.attachments, ...newAttachments] }));
    } catch (err) { setError(err.message); }
    finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (idx) => {
    setForm(f => ({ ...f, attachments: f.attachments.filter((_, i) => i !== idx) }));
  };

  const save = async () => {
    setSaving(true); setError('');
    try {
      if (!form.title.trim() || !form.content.trim()) {
        throw new Error('Title and content are required.');
      }
      const payload = {
        title: form.title.trim(),
        content: form.content.trim(),
        priority: form.priority,
        attachments: form.attachments,
        audience: form.audience,
        channels: form.channels,
        publishAt: form.publishAt || null,
        expiresAt: form.expiresAt || null,
        status: form.status,
      };
      const url = isEdit ? `/api/sch-admin/announcements/${editing._id}` : '/api/sch-admin/announcements';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Save failed.');
      onSaved();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
        <div className="sa-modal-header">
          <h2>{isEdit ? 'Edit Announcement' : 'New Announcement'}</h2>
          <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
        </div>
        {error && <div className="sa-alert">{error}</div>}

        <div className="sa-form-group">
          <label>Title *</label>
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Sports Day — Friday, Feb 6" maxLength={200} />
        </div>

        <div className="sa-form-group">
          <label>Content *</label>
          <textarea
            rows={6}
            value={form.content}
            onChange={e => setForm({ ...form, content: e.target.value })}
            placeholder="Write your announcement…"
            maxLength={5000}
            style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)', fontFamily: 'inherit', fontSize: 13 }}
          />
          <div style={{ fontSize: 10, color: 'var(--sa-muted)', marginTop: 2 }}>{form.content.length}/5000</div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sa-form-group">
            <label>Priority</label>
            <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div className="sa-form-group">
            <label>Status</label>
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
              <option value="draft">Save as Draft</option>
              <option value="live">Publish Now</option>
              <option value="scheduled">Schedule</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sa-form-group">
            <label>Publish at</label>
            <input type="datetime-local" value={form.publishAt} onChange={e => setForm({ ...form, publishAt: e.target.value })} />
          </div>
          <div className="sa-form-group">
            <label>Expires at</label>
            <input type="datetime-local" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} />
          </div>
        </div>

        <div style={{ padding: 12, background: 'var(--sa-bg)', borderRadius: 10, marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--sa-muted)', marginBottom: 8 }}>Audience</div>
          <select value={form.audience.type} onChange={e => setForm({ ...form, audience: { ...form.audience, type: e.target.value } })}>
            <option value="all">Everyone in school</option>
            <option value="roles">By role</option>
          </select>
          {form.audience.type === 'roles' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {['student', 'instructor', 'librarian', 'finance', 'academic'].map(r => (
                <label key={r} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={form.audience.roles.includes(r)}
                    onChange={(e) => {
                      const roles = e.target.checked
                        ? [...form.audience.roles, r]
                        : form.audience.roles.filter(x => x !== r);
                      setForm({ ...form, audience: { ...form.audience, roles } });
                    }}
                  />
                  {r}
                </label>
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: 12, background: 'var(--sa-bg)', borderRadius: 10, marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--sa-muted)', marginBottom: 8 }}>Delivery channels</div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <input type="checkbox" checked={form.channels.inApp}
                onChange={e => setForm({ ...form, channels: { ...form.channels, inApp: e.target.checked } })} />
              In-app notification
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <input type="checkbox" checked={form.channels.email}
                onChange={e => setForm({ ...form, channels: { ...form.channels, email: e.target.checked } })} />
              Email
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <input type="checkbox" checked={form.channels.sms}
                onChange={e => setForm({ ...form, channels: { ...form.channels, sms: e.target.checked } })} />
              SMS
            </label>
          </div>
        </div>

        <div className="sa-form-group">
          <label>Attachments</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {form.attachments.map((a, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: 'var(--sa-bg)', border: '1px solid var(--sa-border)', borderRadius: 8, fontSize: 11 }}>
                {(a.mimeType || '').startsWith('image/') ? <ImageIcon size={12} /> : <FileText size={12} />}
                <span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.fileName}</span>
                <button type="button" onClick={() => removeAttachment(i)} style={{ background: 'none', border: 0, color: '#ef4444', cursor: 'pointer' }}>
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
          <label className="sa-btn secondary" style={{ cursor: 'pointer', display: 'inline-flex', padding: '6px 12px', fontSize: 11 }}>
            <Upload size={12} /> {uploading ? 'Uploading…' : 'Add file'}
            <input ref={fileInputRef} type="file" multiple onChange={handleUpload} hidden disabled={uploading} />
          </label>
        </div>

        <div className="sa-modal-footer">
          <button className="sa-btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="sa-btn primary" onClick={save} disabled={saving || !form.title.trim() || !form.content.trim()}>
            {saving ? 'Saving…' : isEdit ? 'Save' : form.status === 'draft' ? 'Save Draft' : form.status === 'scheduled' ? 'Schedule' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   VIEW MODAL
   ========================================================= */
function ViewModal({ ann, editable, onClose, onEdit, onDelete }) {
  const [readers, setReaders] = useState(null);
  const images = (ann.attachments || []).filter(a => (a.mimeType || '').startsWith('image/'));
  const docs = (ann.attachments || []).filter(a => !(a.mimeType || '').startsWith('image/'));

  const loadReaders = useCallback(async () => {
    if (!editable) return;
    const res = await secureFetch(`/api/sch-admin/announcements/${ann._id}/readers`);
    if (res.ok) setReaders(await res.json());
  }, [ann._id, editable]);

  useEffect(() => { void Promise.resolve().then(loadReaders); }, [loadReaders]);

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
        <div className="sa-modal-header">
          <h2 style={{ fontSize: 18 }}>{ann.title}</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            {editable && (
              <>
                <button className="sa-btn secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={onEdit}>
                  <Edit size={12} /> Edit
                </button>
                <button className="sa-btn secondary" style={{ padding: '6px 12px', fontSize: 12, color: '#ef4444' }} onClick={onDelete}>
                  <Trash2 size={12} /> Delete
                </button>
              </>
            )}
            <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {ann.priority !== 'normal' && (
            <span className={`sa-badge ${ann.priority === 'urgent' ? 'danger' : 'neutral'}`}>{ann.priority.toUpperCase()}</span>
          )}
          {ann.status && <span className={`sa-badge ${ann.status === 'live' ? 'success' : 'neutral'}`}>{ann.status}</span>}
        </div>

        <p style={{ fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', color: 'var(--sa-text)' }}>
          {ann.content}
        </p>

        {images.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8, marginTop: 16 }}>
            {images.map((img, i) => (
              <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" style={{ borderRadius: 8, overflow: 'hidden', background: 'var(--sa-bg)', aspectRatio: '1' }}>
                <img src={img.url} alt={img.fileName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </a>
            ))}
          </div>
        )}

        {docs.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--sa-muted)', marginBottom: 6 }}>Attachments</div>
            {docs.map((d, i) => (
              <a key={i} href={d.url} target="_blank" rel="noopener noreferrer"
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: '1px solid var(--sa-border)', borderRadius: 8, marginBottom: 6, fontSize: 12, color: 'var(--sa-text)', textDecoration: 'none' }}>
                <FileText size={14} />
                <span style={{ flex: 1 }}>{d.fileName}</span>
                <ExternalLink size={12} color="var(--sa-muted)" />
              </a>
            ))}
          </div>
        )}

        <div style={{ marginTop: 16, padding: '10px 12px', background: 'var(--sa-bg)', borderRadius: 8, fontSize: 11, color: 'var(--sa-muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span><Calendar size={11} style={{ verticalAlign: 'middle' }} /> {new Date(ann.createdAt).toLocaleString()}</span>
          {ann.publishedAt && <span>· Published {new Date(ann.publishedAt).toLocaleString()}</span>}
          {ann.expiresAt && <span>· Expires {new Date(ann.expiresAt).toLocaleString()}</span>}
          {ann.createdBy?.name && <span>· By {ann.createdBy.name}</span>}
        </div>

        {editable && readers && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: 'var(--sa-muted)', marginBottom: 6 }}>
              Read receipts ({readers.readCount || 0})
            </div>
            {readers.readers?.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--sa-muted)', fontStyle: 'italic' }}>No one has read this yet.</div>
            ) : (
              <div style={{ maxHeight: 180, overflowY: 'auto', fontSize: 11 }}>
                {readers.readers.map(r => (
                  <div key={String(r.userId)} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px dashed var(--sa-border)' }}>
                    <span>{r.name} <span style={{ color: 'var(--sa-muted)' }}>({r.role})</span></span>
                    <span style={{ color: 'var(--sa-muted)' }}>{new Date(r.readAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}