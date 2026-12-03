import { useState, useEffect, useCallback } from 'react';
import {
  Plus, X, FileText, Video, Image as ImageIcon, Link as LinkIcon,
  ChevronDown, ChevronRight, Trash2, Edit3, ArrowUp, ArrowDown,
  Eye, EyeOff, ClipboardList, AlertCircle, Upload as UploadIcon,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import { SubmissionsModal } from './SubmissionsModal';

const KIND_ICONS = { video: Video, image: ImageIcon, document: FileText, link: LinkIcon };

const formatBytes = (bytes) => {
  if (!bytes) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(1)} ${u[i]}`;
};

const formatDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

async function uploadFile(file, context = 'materials') {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File is ${formatBytes(file.size)}. Maximum is 300 MB.`);
  }
  const fd = new FormData();
  fd.append('file', file);
  fd.append('context', context);
  const res = await secureFetch('/api/instructor-materials/upload', { method: 'POST', body: fd });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.message || 'Upload failed.');
  }
  return res.json();
}

const detectKindFromMime = (mime = '') => {
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  return 'document';
};

export default function MaterialsTab({ teachings = [] }) {
  const [selectedSubject, setSelectedSubject] = useState('');
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState({});

  // Modals
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [newTopicForm, setNewTopicForm] = useState({ title: '', description: '' });
  const [editTopic, setEditTopic] = useState(null);
  const [addMaterialFor, setAddMaterialFor] = useState(null);
  const [addAssignmentFor, setAddAssignmentFor] = useState(null);
  const [submissionsFor, setSubmissionsFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reindexingId, setReindexingId] = useState('');

  const activeSubject = selectedSubject || (teachings.length > 0 ? String(teachings[0].classSubjectId) : '');

  const loadTopics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await secureFetch(`/api/instructor/topics?classSubjectId=${activeSubject}`);
      if (!res.ok) throw new Error('Failed to load topics.');
      const data = await res.json();
      setTopics(data.topics || []);
    } catch (err) { alert(err.message); }
    finally { setLoading(false); }
  }, [activeSubject]);

  useEffect(() => {
    if (activeSubject) void Promise.resolve().then(loadTopics);
  }, [activeSubject, loadTopics]);

  const toggle = (id) => setExpanded((e) => ({ ...e, [id]: !e[id] }));

  const handleCreateTopic = async (e) => {
    e.preventDefault();
    if (!newTopicForm.title.trim()) return;
    setBusy(true);
    try {
      const res = await secureFetch('/api/instructor/topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newTopicForm, classSubjectId: activeSubject }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Failed.');
      setNewTopicOpen(false);
      setNewTopicForm({ title: '', description: '' });
      await loadTopics();
    } catch (err) { alert(err.message); }
    finally { setBusy(false); }
  };

  const handleUpdateTopic = async (e) => {
    e.preventDefault();
    if (!editTopic) return;
    setBusy(true);
    try {
      const res = await secureFetch(`/api/instructor/topics/${editTopic._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTopic.title,
          description: editTopic.description,
          isPublished: editTopic.isPublished,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Failed.');
      setEditTopic(null);
      await loadTopics();
    } catch (err) { alert(err.message); }
    finally { setBusy(false); }
  };

  const togglePublish = async (topic) => {
    try {
      const res = await secureFetch(`/api/instructor/topics/${topic._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: !topic.isPublished }),
      });
      if (!res.ok) throw new Error('Failed.');
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const deleteTopic = async (topic) => {
    if (!window.confirm(`Delete "${topic.title}" and all its content?`)) return;
    try {
      const res = await secureFetch(`/api/instructor/topics/${topic._id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed.');
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const reorderTopic = async (topic, direction) => {
    try {
      await secureFetch(`/api/instructor/topics/${topic._id}/reorder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const reorderItem = async (kind, item, direction) => {
    const endpoint = kind === 'material'
      ? `/api/instructor/materials/${item._id}/reorder`
      : `/api/instructor/assignments/${item._id}/reorder`;
    try {
      await secureFetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const deleteMaterial = async (m) => {
    if (!window.confirm(`Delete material "${m.title}"?`)) return;
    try {
      const res = await secureFetch(`/api/instructor/materials/${m._id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed.');
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const reindexMaterial = async (material) => {
    setReindexingId(String(material._id));
    try {
      const response = await secureFetch(`/api/instructor-materials/materials/${encodeURIComponent(material._id)}/index`, {
        method: 'POST',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.material?.ragError || 'Indexing failed.');
      await loadTopics();
    } catch (error) {
      alert(error.message || 'Course indexing failed.');
      await loadTopics();
    } finally {
      setReindexingId('');
    }
  };

  const deleteAssignment = async (a) => {
    if (!window.confirm(`Delete assignment "${a.title}" and all submissions?`)) return;
    try {
      const res = await secureFetch(`/api/instructor/assignments/${a._id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed.');
      await loadTopics();
    } catch (err) { alert(err.message); }
  };

  const openMaterial = (m) => {
    const url = m.kind === 'link' ? m.externalUrl : m.fileUrl;
    if (!url) return;
    if (m.kind === 'link') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    secureFetch(url).then(async (response) => {
      if (!response.ok) throw new Error('You are not authorized to access this course file.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = String(m.fileName || 'course-material').replace(/[\\/:*?"<>|]/g, '_');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    }).catch((error) => {
      window.alert(error.message || 'Unable to download course file.');
    });
  };

  return (
    <div className="mt-wrap">
      <style>{mtCSS}</style>

      <div className="mt-toolbar">
        <div style={{ flex: 1, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <select
            className="mt-select"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
          >
            {teachings.length === 0 && <option value="">— No subjects assigned —</option>}
            {teachings.map((t) => (
              <option key={t.classSubjectId} value={String(t.classSubjectId)}>{t.label}</option>
            ))}
          </select>
        </div>
        <button
          className="mt-btn primary"
          onClick={() => setNewTopicOpen(true)}
          disabled={!selectedSubject}
        >
          <Plus size={16} /> New Topic
        </button>
      </div>

      {loading ? (
        <p className="mt-empty">Loading topics…</p>
      ) : !selectedSubject ? (
        <p className="mt-empty">Select a subject to view topics.</p>
      ) : topics.length === 0 ? (
        <div className="mt-empty-card">
          <ClipboardList size={40} />
          <h4>No topics yet</h4>
          <p>Create your first topic (e.g. “Chapter 1: Cell Structure”) to start adding materials and assignments.</p>
          <button className="mt-btn primary" onClick={() => setNewTopicOpen(true)}>
            <Plus size={16} /> New Topic
          </button>
        </div>
      ) : (
        <div className="mt-topic-list">
          {topics.map((topic, tIdx) => (
            <div key={topic._id} className="mt-topic">
              <div className="mt-topic-head">
                <button className="mt-expand" onClick={() => toggle(topic._id)}>
                  {expanded[topic._id] ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                </button>
                <div className="mt-topic-title">
                  <h3>{topic.title}</h3>
                  <span className="mt-topic-meta">
                    {topic.materials.length} material{topic.materials.length === 1 ? '' : 's'} ·{' '}
                    {topic.assignments.length} assignment{topic.assignments.length === 1 ? '' : 's'}
                  </span>
                </div>

                {topic.isPublished ? (
                  <span className="mt-pill published">Published</span>
                ) : (
                  <span className="mt-pill draft">Draft — students can’t see this</span>
                )}

                {!topic.isPublished ? (
                  <button
                    className="mt-btn primary small"
                    onClick={() => togglePublish(topic)}
                    title="Make this topic and its content visible to enrolled students"
                  >
                    <Eye size={14} /> Publish to Students
                  </button>
                ) : (
                  <button
                    className="mt-btn ghost small"
                    onClick={() => togglePublish(topic)}
                    title="Hide from students"
                  >
                    <EyeOff size={14} /> Unpublish
                  </button>
                )}

                <div className="mt-topic-actions">
                  <button className="mt-icon-btn" onClick={() => reorderTopic(topic, 'up')} disabled={tIdx === 0} title="Move up"><ArrowUp size={14} /></button>
                  <button className="mt-icon-btn" onClick={() => reorderTopic(topic, 'down')} disabled={tIdx === topics.length - 1} title="Move down"><ArrowDown size={14} /></button>
                  <button className="mt-icon-btn" onClick={() => setEditTopic({ ...topic })} title="Edit"><Edit3 size={14} /></button>
                  <button className="mt-icon-btn danger" onClick={() => deleteTopic(topic)} title="Delete"><Trash2 size={14} /></button>
                </div>
              </div>

              {expanded[topic._id] && (
                <div className="mt-topic-body">
                  {topic.isPublished === false && (
                    <div className="mt-draft-banner">
                      <AlertCircle size={14} />
                      This topic is a draft. Click <b>Publish to Students</b> above once you’ve added your materials and assignments.
                    </div>
                  )}

                  {topic.description && <p className="mt-topic-desc">{topic.description}</p>}

                  {topic.materials.length > 0 && (
                    <div className="mt-section">
                      <div className="mt-section-title">Materials</div>
                      {topic.materials.map((m, i) => {
                        const Icon = KIND_ICONS[m.kind] || FileText;
                        return (
                          <div className="mt-row" key={m._id}>
                            <div className={`mt-row-icon kind-${m.kind}`}><Icon size={18} /></div>
                            <div className="mt-row-main" onClick={() => openMaterial(m)}>
                              <b>{m.title}</b>
                              <span className="mt-row-sub">
                                {m.kind}
                                {m.fileSize ? ` · ${formatBytes(m.fileSize)}` : ''}
                                {m.discussionEnabled ? ' · Discussion enabled' : ''}
                                {m.fileAccessError ? ` · ${m.fileAccessError}` : ''}
                                {m.kind !== 'link' ? ` · AI study guide: ${m.ragStatus || 'pending'}` : ''}
                                {m.ragStatus === 'failed' && m.ragError ? ` · ${m.ragError}` : ''}
                              </span>
                            </div>
                            <div className="mt-row-actions">
                              {m.kind !== 'link' && m.ragStatus !== 'ready' && (
                                <button className="mt-btn ghost small" onClick={() => void reindexMaterial(m)} disabled={reindexingId === String(m._id)}>
                                  {reindexingId === String(m._id) ? 'Preparing…' : 'Prepare AI guide'}
                                </button>
                              )}
                              <button className="mt-icon-btn" onClick={() => reorderItem('material', m, 'up')} disabled={i === 0}><ArrowUp size={13} /></button>
                              <button className="mt-icon-btn" onClick={() => reorderItem('material', m, 'down')} disabled={i === topic.materials.length - 1}><ArrowDown size={13} /></button>
                              <button className="mt-icon-btn danger" onClick={() => deleteMaterial(m)}><Trash2 size={13} /></button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {topic.assignments.length > 0 && (
                    <div className="mt-section">
                      <div className="mt-section-title">Assignments</div>
                      {topic.assignments.map((a, i) => (
                        <div className="mt-row" key={a._id}>
                          <div className="mt-row-icon kind-assignment"><ClipboardList size={18} /></div>
                          <div className="mt-row-main">
                            <b>{a.title}</b>
                            <span className="mt-row-sub">
                              Due {formatDate(a.dueDate)} · Max {a.maxScore}
                              {a.questions?.length > 0 ? ` · ${a.questions.length} question${a.questions.length === 1 ? '' : 's'}` : ''}
                              {a.pendingSubmissions > 0 ? ` · ${a.pendingSubmissions} pending` : ''}
                              {!a.isPublished ? ' · Draft' : ''}
                            </span>
                          </div>
                          <div className="mt-row-actions">
                            <button className="mt-btn ghost small" onClick={() => setSubmissionsFor(a)}>Submissions</button>
                            <button className="mt-icon-btn" onClick={() => reorderItem('assignment', a, 'up')} disabled={i === 0}><ArrowUp size={13} /></button>
                            <button className="mt-icon-btn" onClick={() => reorderItem('assignment', a, 'down')} disabled={i === topic.assignments.length - 1}><ArrowDown size={13} /></button>
                            <button className="mt-icon-btn danger" onClick={() => deleteAssignment(a)}><Trash2 size={13} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-add-row">
                    <button className="mt-btn ghost" onClick={() => setAddMaterialFor(topic._id)}>
                      <UploadIcon size={14} /> Add Material
                    </button>
                    <button className="mt-btn ghost" onClick={() => setAddAssignmentFor(topic._id)}>
                      <ClipboardList size={14} /> Add Assignment
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ====== New Topic Modal ====== */}
      {newTopicOpen && (
        <Modal onClose={() => setNewTopicOpen(false)} title="New Topic">
          <form onSubmit={handleCreateTopic} className="mt-form">
            <label>Title</label>
            <input required value={newTopicForm.title} onChange={(e) => setNewTopicForm({ ...newTopicForm, title: e.target.value })} placeholder="e.g. Chapter 1: Cell Structure" />
            <label>Description (optional)</label>
            <textarea rows={3} value={newTopicForm.description} onChange={(e) => setNewTopicForm({ ...newTopicForm, description: e.target.value })} />
            <div className="mt-form-actions">
              <button type="button" className="mt-btn ghost" onClick={() => setNewTopicOpen(false)}>Cancel</button>
              <button type="submit" className="mt-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ====== Edit Topic Modal ====== */}
      {editTopic && (
        <Modal onClose={() => setEditTopic(null)} title="Edit Topic">
          <form onSubmit={handleUpdateTopic} className="mt-form">
            <label>Title</label>
            <input required value={editTopic.title} onChange={(e) => setEditTopic({ ...editTopic, title: e.target.value })} />
            <label>Description</label>
            <textarea rows={3} value={editTopic.description} onChange={(e) => setEditTopic({ ...editTopic, description: e.target.value })} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <input type="checkbox" checked={!!editTopic.isPublished} onChange={(e) => setEditTopic({ ...editTopic, isPublished: e.target.checked })} />
              Published (visible to students)
            </label>
            <div className="mt-form-actions">
              <button type="button" className="mt-btn ghost" onClick={() => setEditTopic(null)}>Cancel</button>
              <button type="submit" className="mt-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ====== Add Material Modal ====== */}
      {addMaterialFor && (
        <AddMaterialModal
          topicId={addMaterialFor}
          onClose={() => setAddMaterialFor(null)}
          onSaved={async () => { setAddMaterialFor(null); await loadTopics(); }}
        />
      )}

      {/* ====== Add Assignment Modal ====== */}
      {addAssignmentFor && (
        <AddAssignmentModal
          topicId={addAssignmentFor}
          onClose={() => setAddAssignmentFor(null)}
          onSaved={async () => { setAddAssignmentFor(null); await loadTopics(); }}
        />
      )}

      {/* ====== Submissions Modal ====== */}
      {submissionsFor && (
        <SubmissionsModal
          assignment={submissionsFor}
          onClose={() => setSubmissionsFor(null)}
        />
      )}
    </div>
  );
}

// ---------- Modal shell ----------
function Modal({ title, children, onClose }) {
  return (
    <div className="mt-modal-bd" onClick={onClose}>
      <div className="mt-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mt-modal-head">
          <h3>{title}</h3>
          <button className="mt-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- Add Material ----------
function AddMaterialModal({ topicId, onClose, onSaved }) {
  const [kind, setKind] = useState('document');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [discussionEnabled, setDiscussionEnabled] = useState(false);

  const onFilePick = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''));
    setKind(detectKindFromMime(f.type));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setUploading(true);
    try {
      let payload = { topicId, kind, title, description, discussionEnabled };
      if (kind === 'link') {
        payload.externalUrl = externalUrl;
      } else {
        if (!file) throw new Error('Pick a file.');
        const uploaded = await uploadFile(file, 'materials');
        payload.fileUrl = uploaded.url;
        payload.fileName = uploaded.originalName;
        payload.fileSize = uploaded.fileSize;
        payload.mimeType = uploaded.mimeType;
      }
      const res = await secureFetch('/api/instructor/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Failed to save.');
      await onSaved();
    } catch (err) { alert(err.message); }
    finally { setUploading(false); }
  };

  return (
    <Modal title="Add Material" onClose={onClose}>
      <form onSubmit={handleSubmit} className="mt-form">
        <label>Type</label>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="document">Document (PDF, DOC, …)</option>
          <option value="image">Image</option>
          <option value="video">Video</option>
          <option value="link">External Link</option>
        </select>

        <label>Title</label>
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cell Theory Notes" />

        <label>Description (optional)</label>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />

        {kind === 'link' ? (
          <>
            <label>External URL</label>
            <input required value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://…" />
          </>
        ) : (
          <>
            <label>File (max 300 MB)</label>
            <input
              type="file"
              accept={kind === 'image' ? 'image/png,image/jpeg,image/webp' : kind === 'video' ? 'video/mp4,video/webm' : '.pdf,.txt,.md'}
              onChange={onFilePick}
            />
            {file && <p className="mt-hint">{file.name} · {formatBytes(file.size)}</p>}
          </>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <input type="checkbox" checked={discussionEnabled} onChange={(event) => setDiscussionEnabled(event.target.checked)} />
          Enable a student discussion for this material
        </label>

        <div className="mt-form-actions">
          <button type="button" className="mt-btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="mt-btn primary" disabled={uploading}>
            {uploading ? 'Saving…' : 'Add Material'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Add Assignment ----------
function AddAssignmentModal({ topicId, onClose, onSaved }) {
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [maxScore, setMaxScore] = useState('');        // was 100 → now blank, auto-suggested from question points
  const [submissionType, setSubmissionType] = useState('either');
  const [discussionEnabled, setDiscussionEnabled] = useState(false);
  const [questions, setQuestions] = useState([]);       // NEW
  const [saving, setSaving] = useState(false);

  const totalPoints = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  const questionPlaceholder = totalPoints > 0
    ? `Suggested: ${totalPoints} pt${totalPoints === 1 ? '' : 's'}`
    : 'Default: 100 pts';

  // ---- Question builder helpers ----
  const addQuestion = (type = 'short_answer') => {
    setQuestions((qs) => [
      ...qs,
      {
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        text: '',
        points: 1,
        options: type === 'multiple_choice' ? [{ text: '', isCorrect: false }] : [],
        blankAnswers: type === 'fill_in_blank' ? [''] : [],
      },
    ]);
  };

  const updateQuestion = (localId, patch) => {
    setQuestions((qs) => qs.map((q) => (q.localId === localId ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (localId) => {
    setQuestions((qs) => qs.filter((q) => q.localId !== localId));
  };

  const moveQuestion = (localId, direction) => {
    setQuestions((qs) => {
      const idx = qs.findIndex((q) => q.localId === localId);
      if (idx < 0) return qs;
      const swap = direction === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= qs.length) return qs;
      const next = [...qs];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // Build sanitized question payload (server re-sanitizes).
      const payloadQuestions = questions
        .map((q) => {
          const text = q.text.trim();
          if (!text) return null;
          const points = q.points === '' || q.points === undefined ? 1 : Math.max(0, Number(q.points) || 0);
          const options = q.type === 'multiple_choice'
            ? q.options
                .map((o) => ({ text: o.text.trim(), isCorrect: !!o.isCorrect }))
                .filter((o) => o.text)
            : [];
          const blankAnswers = q.type === 'fill_in_blank'
            ? q.blankAnswers.map((a) => a.trim()).filter(Boolean)
            : [];
          return { type: q.type, text, points, options, blankAnswers };
        })
        .filter(Boolean);

      if (questions.length > 0 && payloadQuestions.length === 0) {
        throw new Error('Add text to your questions or remove them.');
      }

      // Body assembled conditionally so an untouched maxScore is treated as "auto" server-side.
      const body = {
        topicId,
        title,
        instructions,
        dueDate: dueDate || null,
        submissionType,
        isPublished: true,
        discussionEnabled,
        questions: payloadQuestions,
      };
      if (maxScore !== '') body.maxScore = Number(maxScore);

      const res = await secureFetch('/api/instructor/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).message || 'Failed to save.');
      await onSaved();
    } catch (err) { alert(err.message); }
    finally { setSaving(false); }
  };

  return (
    <Modal title="Add Assignment" onClose={onClose}>
      <form onSubmit={handleSubmit} className="mt-form">
        <label>Title</label>
        <input required value={title} onChange={(e) => setTitle(e.target.value)} />

        <label>Instructions</label>
        <textarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label>Due Date</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div>
            <label>Max Score</label>
            <input
              type="number"
              min="0"
              placeholder={questionPlaceholder}
              value={maxScore}
              onChange={(e) => setMaxScore(e.target.value)}
            />
            {totalPoints > 0 && (
              <p className="mt-hint" style={{ marginTop: 4 }}>
                Questions total: {totalPoints} pt{totalPoints === 1 ? '' : 's'}
              </p>
            )}
          </div>
        </div>

        <label>Submission Type</label>
        <select value={submissionType} onChange={(e) => setSubmissionType(e.target.value)}>
          <option value="either">Text or File</option>
          <option value="text">Text only</option>
          <option value="file">File only</option>
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <input type="checkbox" checked={discussionEnabled} onChange={(event) => setDiscussionEnabled(event.target.checked)} />
          Enable a student discussion for this assignment
        </label>

        {/* ====== NEW: Question builder ====== */}
        <div className="mt-q-section">
          <div className="mt-q-section-head">
            <label style={{ margin: 0 }}>Questions (optional)</label>
            <small className="mt-hint">
              Add numbered questions, MCQs with choices, or fill-in-the-blank prompts.
              Students will see these and answer in the text area or by uploading a file.
            </small>
          </div>

          {questions.length === 0 ? (
            <p className="mt-q-empty">No questions yet. Add one below.</p>
          ) : (
            questions.map((q, idx) => (
              <div key={q.localId} className="mt-q-card">
                <div className="mt-q-card-head">
                  <span className="mt-q-num">Q{idx + 1}</span>
                  <select
                    className="mt-q-type"
                    value={q.type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      updateQuestion(q.localId, {
                        type: nextType,
                        options:
                          nextType === 'multiple_choice' && q.options.length === 0
                            ? [{ text: '', isCorrect: false }]
                            : q.options,
                        blankAnswers:
                          nextType === 'fill_in_blank' && q.blankAnswers.length === 0
                            ? ['']
                            : q.blankAnswers,
                      });
                    }}
                  >
                    <option value="short_answer">Short answer</option>
                    <option value="long_answer">Long answer</option>
                    <option value="multiple_choice">Multiple choice</option>
                    <option value="fill_in_blank">Fill in the blank</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    className="mt-q-points"
                    value={q.points}
                    onChange={(e) => updateQuestion(q.localId, { points: e.target.value })}
                    title="Points"
                  />
                  <button type="button" className="mt-icon-btn" onClick={() => moveQuestion(q.localId, 'up')} disabled={idx === 0} title="Move up"><ArrowUp size={12} /></button>
                  <button type="button" className="mt-icon-btn" onClick={() => moveQuestion(q.localId, 'down')} disabled={idx === questions.length - 1} title="Move down"><ArrowDown size={12} /></button>
                  <button type="button" className="mt-icon-btn danger" onClick={() => removeQuestion(q.localId)} title="Remove"><Trash2 size={12} /></button>
                </div>

                <textarea
                  rows={2}
                  placeholder="Question text…"
                  value={q.text}
                  onChange={(e) => updateQuestion(q.localId, { text: e.target.value })}
                />

                {q.type === 'multiple_choice' && (
                  <div className="mt-q-options">
                    {q.options.map((opt, oIdx) => (
                      <div key={oIdx} className="mt-q-option">
                        <input
                          type="checkbox"
                          checked={!!opt.isCorrect}
                          onChange={(e) => {
                            const next = q.options.map((o, i) =>
                              i === oIdx ? { ...o, isCorrect: e.target.checked } : o
                            );
                            updateQuestion(q.localId, { options: next });
                          }}
                          title="Mark as correct"
                        />
                        <input
                          type="text"
                          placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                          value={opt.text}
                          onChange={(e) => {
                            const next = q.options.map((o, i) =>
                              i === oIdx ? { ...o, text: e.target.value } : o
                            );
                            updateQuestion(q.localId, { options: next });
                          }}
                        />
                        <button
                          type="button"
                          className="mt-icon-btn danger"
                          onClick={() => {
                            const next = q.options.filter((_, i) => i !== oIdx);
                            updateQuestion(q.localId, {
                              options: next.length ? next : [{ text: '', isCorrect: false }],
                            });
                          }}
                          disabled={q.options.length <= 1}
                          title="Remove option"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="mt-btn ghost small"
                      onClick={() =>
                        updateQuestion(q.localId, {
                          options: [...q.options, { text: '', isCorrect: false }],
                        })
                      }
                      disabled={q.options.length >= 10}
                    >
                      <Plus size={12} /> Add option
                    </button>
                  </div>
                )}

                {q.type === 'fill_in_blank' && (
                  <div className="mt-q-options">
                    {q.blankAnswers.map((ans, bIdx) => (
                      <div key={bIdx} className="mt-q-option">
                        <span className="mt-q-blank-label">Blank {bIdx + 1}</span>
                        <input
                          type="text"
                          placeholder="Expected answer (optional)"
                          value={ans}
                          onChange={(e) => {
                            const next = q.blankAnswers.map((a, i) => (i === bIdx ? e.target.value : a));
                            updateQuestion(q.localId, { blankAnswers: next });
                          }}
                        />
                        <button
                          type="button"
                          className="mt-icon-btn danger"
                          onClick={() => {
                            const next = q.blankAnswers.filter((_, i) => i !== bIdx);
                            updateQuestion(q.localId, { blankAnswers: next.length ? next : [''] });
                          }}
                          disabled={q.blankAnswers.length <= 1}
                          title="Remove blank"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="mt-btn ghost small"
                      onClick={() =>
                        updateQuestion(q.localId, { blankAnswers: [...q.blankAnswers, ''] })
                      }
                      disabled={q.blankAnswers.length >= 10}
                    >
                      <Plus size={12} /> Add blank
                    </button>
                  </div>
                )}
              </div>
            ))
          )}

          <div className="mt-q-actions">
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('short_answer')}>
              <Plus size={12} /> Short answer
            </button>
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('long_answer')}>
              <Plus size={12} /> Long answer
            </button>
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('multiple_choice')}>
              <Plus size={12} /> Multiple choice
            </button>
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('fill_in_blank')}>
              <Plus size={12} /> Fill in the blank
            </button>
          </div>
        </div>

        <div className="mt-form-actions">
          <button type="button" className="mt-btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="mt-btn primary" disabled={saving}>{saving ? 'Saving…' : 'Create'}</button>
        </div>
      </form>
    </Modal>
  );
}

const mtCSS = `
  .mt-wrap { display: flex; flex-direction: column; gap: 16px; }
  .mt-toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .mt-select { padding: 10px 14px; border-radius: 10px; border: 1px solid var(--ins-border); background: var(--ins-surface); color: var(--ins-text); font-size: 14px; min-width: 240px; }
  .mt-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 14px; border-radius: 9px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; transition: .15s; }
  .mt-btn.primary { background: var(--ins-primary); color: #fff; }
  .mt-btn.primary:hover { background: var(--ins-primary-hover); }
  .mt-btn.ghost { background: var(--ins-surface); color: var(--ins-text); border-color: var(--ins-border); }
  .mt-btn.ghost:hover { background: var(--ins-bg); }
  .mt-btn.small { padding: 6px 10px; font-size: 12px; }
  .mt-btn:disabled { opacity: .5; cursor: not-allowed; }

  .mt-empty, .mt-empty-card { text-align: center; color: var(--ins-muted); }
  .mt-empty { padding: 32px 12px; font-size: 14px; }
  .mt-empty-card { padding: 40px 20px; background: var(--ins-surface); border: 1px dashed var(--ins-border); border-radius: 16px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .mt-empty-card h4 { margin: 0; color: var(--ins-text); }
  .mt-empty-card p { margin: 0 0 12px; font-size: 13px; max-width: 380px; }

  .mt-topic-list { display: flex; flex-direction: column; gap: 12px; }
  .mt-topic { background: var(--ins-surface); border: 1px solid var(--ins-border); border-radius: 14px; overflow: hidden; }
  .mt-topic-head { display: flex; align-items: center; gap: 10px; padding: 14px 16px; background: var(--ins-surface); }
  .mt-expand { background: transparent; border: 0; color: var(--ins-muted); cursor: pointer; padding: 0; display: grid; place-items: center; }
  .mt-topic-title { flex: 1; min-width: 0; }
  .mt-topic-title h3 { margin: 0; font-size: 15px; font-weight: 700; color: var(--ins-text); }
  .mt-topic-meta { font-size: 11px; color: var(--ins-muted); }
  .mt-topic-actions { display: flex; gap: 4px; }
  .mt-icon-btn { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--ins-border); background: var(--ins-surface); color: var(--ins-muted); cursor: pointer; display: grid; place-items: center; transition: .15s; }
  .mt-icon-btn:hover:not(:disabled) { color: var(--ins-text); background: var(--ins-bg); }
  .mt-icon-btn.danger:hover { color: #ef4444; border-color: #ef4444; }
  .mt-icon-btn:disabled { opacity: .35; cursor: not-allowed; }

  .mt-topic-body { padding: 8px 16px 16px; border-top: 1px solid var(--ins-border); background: var(--ins-bg); }
  .mt-topic-desc { margin: 12px 0; font-size: 13px; color: var(--ins-muted); line-height: 1.6; }
  .mt-draft-banner { display:flex; align-items:center; gap:8px; padding:10px 12px; margin:12px 0; background:#fffbeb; color:#92400e; border:1px solid #fde68a; border-radius:10px; font-size:12px; }
  .dark .mt-draft-banner { background:#422006; color:#fbbf24; border-color:#78350f; }
  .mt-section { margin-top: 12px; }
  .mt-section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: var(--ins-muted); margin-bottom: 8px; }
  .mt-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: var(--ins-surface); border: 1px solid var(--ins-border); border-radius: 10px; margin-bottom: 6px; }
  .mt-row-icon { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; flex-shrink: 0; }
  .mt-row-icon.kind-video { background: #fee2e2; color: #b91c1c; }
  .mt-row-icon.kind-image { background: #e0e7ff; color: #4338ca; }
  .mt-row-icon.kind-document { background: #dcfce7; color: #15803d; }
  .mt-row-icon.kind-link { background: #dbeafe; color: #1d4ed8; }
  .mt-row-icon.kind-assignment { background: #fef3c7; color: #92400e; }
  .dark .mt-row-icon.kind-video { background: #7f1d1d; color: #fca5a5; }
  .dark .mt-row-icon.kind-image { background: #312e81; color: #a5b4fc; }
  .dark .mt-row-icon.kind-document { background: #064e3b; color: #34d399; }
  .dark .mt-row-icon.kind-link { background: #1e3a8a; color: #93c5fd; }
  .dark .mt-row-icon.kind-assignment { background: #78350f; color: #fbbf24; }
  .mt-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; cursor: pointer; }
  .mt-row-main b { font-size: 13px; color: var(--ins-text); }
  .mt-row-sub { font-size: 11px; color: var(--ins-muted); }
  .mt-row-actions { display: flex; gap: 4px; flex-shrink: 0; }

  .mt-add-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }

  .mt-pill { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
  .mt-pill.published { background: #d1fae5; color: #065f46; }
  .mt-pill.draft { background: var(--ins-bg); color: var(--ins-muted); border: 1px solid var(--ins-border); }
  .mt-pill.warning { background: #fef3c7; color: #92400e; }
  .dark .mt-pill.published { background: #064e3b; color: #34d399; }
  .dark .mt-pill.draft { background: #0f172a; color: #94a3b8; border-color: #334155; }
  .dark .mt-pill.warning { background: #78350f; color: #fbbf24; }

  .mt-modal-bd { position: fixed; inset: 0; background: rgba(15,23,42,0.55); backdrop-filter: blur(4px); z-index: 1000; display: grid; place-items: center; padding: 20px; }
  .mt-modal { background: var(--ins-surface); border: 1px solid var(--ins-border); border-radius: 16px; padding: 22px; width: min(100%, 480px); max-height: calc(100vh - 40px); overflow-y: auto; color: var(--ins-text); }
  .mt-modal.wide { width: min(100%, 720px); }
  .mt-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--ins-border); }
  .mt-modal-head h3, .mt-modal-head h4 { margin: 0; font-size: 16px; font-weight: 800; }

  .mt-form { display: flex; flex-direction: column; gap: 10px; }
  .mt-form label { font-size: 12px; font-weight: 700; color: var(--ins-muted); }
  .mt-form input, .mt-form textarea, .mt-form select { width: 100%; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--ins-border); background: var(--ins-bg); color: var(--ins-text); font-family: inherit; font-size: 13px; outline: none; }
  .mt-form input:focus, .mt-form textarea:focus, .mt-form select:focus { border-color: var(--ins-primary); }
  .mt-form-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
  .mt-hint { font-size: 11px; color: var(--ins-muted); margin: 0; }

  /* NEW: Question builder */
  .mt-q-section { margin-top: 8px; padding: 12px; border: 1px solid var(--ins-border); border-radius: 12px; background: var(--ins-bg); }
  .mt-q-section-head { display: flex; flex-direction: column; gap: 2px; margin-bottom: 10px; }
  .mt-q-empty { font-size: 12px; color: var(--ins-muted); padding: 6px 0; margin: 0; }
  .mt-q-card { background: var(--ins-surface); border: 1px solid var(--ins-border); border-radius: 10px; padding: 12px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 8px; }
  .mt-q-card-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .mt-q-num { font-size: 12px; font-weight: 800; color: var(--ins-text); padding: 3px 8px; background: var(--ins-bg); border-radius: 6px; }
  .mt-q-type { flex: 1; min-width: 140px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--ins-border); background: var(--ins-bg); color: var(--ins-text); font-size: 12px; }
  .mt-q-points { width: 70px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--ins-border); background: var(--ins-bg); color: var(--ins-text); font-size: 12px; }
  .mt-q-options { display: flex; flex-direction: column; gap: 6px; }
  .mt-q-option { display: flex; align-items: center; gap: 6px; }
  .mt-q-option input[type="text"] { flex: 1; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--ins-border); background: var(--ins-bg); color: var(--ins-text); font-size: 12px; }
  .mt-q-option input[type="checkbox"] { width: 16px; height: 16px; cursor: pointer; }
  .mt-q-blank-label { font-size: 11px; font-weight: 700; color: var(--ins-muted); min-width: 60px; }
  .mt-q-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
`;