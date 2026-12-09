import { useState, useEffect, useCallback } from 'react';
import {
  Plus, X, FileText, Video, Image as ImageIcon, Link as LinkIcon,
  ChevronDown, ChevronRight, Trash2, Edit3, ArrowUp, ArrowDown,
  Eye, EyeOff, ClipboardList, AlertCircle, Upload as UploadIcon,
  Sparkles,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import InlineMaterialPreview from '../../components/InlineMaterialPreview';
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
  const [newTopicForm, setNewTopicForm] = useState({
    title: '',
    description: '',
    kind: 'chapter',
    parentTopicId: '',
  });
  const [editTopic, setEditTopic] = useState(null);
  const [addMaterialFor, setAddMaterialFor] = useState(null);
  const [addAssignmentFor, setAddAssignmentFor] = useState(null);
  const [submissionsFor, setSubmissionsFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reindexingId, setReindexingId] = useState('');
  const [autoLessonsOpen, setAutoLessonsOpen] = useState(false);
  const [previewMaterial, setPreviewMaterial] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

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

  useEffect(() => {
    let active = true;
    secureFetch('/api/ai/status')
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'AI readiness could not be checked.');
        if (active) setAiStatus(data);
      })
      .catch((error) => {
        if (active) setAiStatus({ error: error.message || 'AI readiness could not be checked.' });
      });
    return () => { active = false; };
  }, []);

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
      setNewTopicForm({ title: '', description: '', kind: 'chapter', parentTopicId: '' });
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
    if (m.kind === 'link') {
      window.open(m.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setPreviewMaterial(m);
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
        <button
          className="mt-btn ghost"
          onClick={() => setAutoLessonsOpen(true)}
          disabled={!activeSubject}
        >
          <Sparkles size={16} /> AutoLessons
        </button>
        {aiStatus && (
          <div className={`mt-ai-status ${aiStatus.chat?.configured ? 'ready' : 'needs-setup'}`} role="status">
            <Sparkles size={14} />
            {aiStatus.error || (aiStatus.chat?.configured
              ? aiStatus.studyTools?.configured ? 'AI study tools configured' : 'AI chat configured · add embeddings for study tools'
              : 'AI setup needed · configure backend key and chat model')}
          </div>
        )}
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
                            <button type="button" className="mt-row-main" onClick={() => openMaterial(m)}>
                              <b>{m.title}</b>
                              <span className="mt-row-sub">
                                {m.kind}
                                {m.fileSize ? ` · ${formatBytes(m.fileSize)}` : ''}
                                {m.discussionEnabled ? ' · Discussion enabled' : ''}
                                {m.fileAccessError ? ` · ${m.fileAccessError}` : ''}
                                {m.kind !== 'link' ? ` · AI study guide: ${m.ragStatus || 'pending'}` : ''}
                                {m.ragStatus === 'failed' && m.ragError ? ` · ${m.ragError}` : ''}
                              </span>
                            </button>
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
            <label>Structure level</label>
            <select
              value={newTopicForm.kind}
              onChange={(event) => setNewTopicForm({
                ...newTopicForm,
                kind: event.target.value,
                parentTopicId: event.target.value === 'chapter' ? '' : newTopicForm.parentTopicId,
              })}
            >
              <option value="chapter">Chapter or unit</option>
              <option value="subtopic">Subtopic inside a chapter</option>
            </select>
            {newTopicForm.kind === 'subtopic' && (
              <>
                <label>Parent chapter</label>
                <select
                  required
                  value={newTopicForm.parentTopicId}
                  onChange={(event) => setNewTopicForm({ ...newTopicForm, parentTopicId: event.target.value })}
                >
                  <option value="">Select a chapter</option>
                  {topics.filter((topic) => topic.kind === 'chapter').map((chapter) => (
                    <option key={chapter._id} value={chapter._id}>{chapter.title}</option>
                  ))}
                </select>
              </>
            )}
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
      {autoLessonsOpen && (
        <AutoLessonsModal
          classSubjectId={activeSubject}
          onClose={() => setAutoLessonsOpen(false)}
          onSaved={async () => {
            setAutoLessonsOpen(false);
            await loadTopics();
          }}
        />
      )}
      {previewMaterial && (
        <Modal title={previewMaterial.title} onClose={() => setPreviewMaterial(null)}>
          <InlineMaterialPreview material={previewMaterial} />
        </Modal>
      )}
    </div>
  );
}

function AutoLessonsModal({ classSubjectId, onClose, onSaved }) {
  const [file, setFile] = useState(null);
  const [outline, setOutline] = useState(null);
  const [source, setSource] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const generateOutline = async (event) => {
    event.preventDefault();
    if (!file) {
      setError('Select a PDF syllabus to begin.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const uploaded = await uploadFile(file, 'autolessons');
      const response = await secureFetch('/api/instructor-materials/autolessons/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classSubjectId,
          fileUrl: uploaded.url,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not generate the lesson outline.');
      setOutline(result.outline?.chapters || []);
      setSource(result.outline?.source || null);
    } catch (generationError) {
      setError(generationError.message || 'Could not generate the lesson outline.');
    } finally {
      setBusy(false);
    }
  };

  const updateChapter = (chapterIndex, patch) => {
    setOutline((current) => current.map((chapter, index) => (
      index === chapterIndex ? { ...chapter, ...patch } : chapter
    )));
  };

  const updateSubtopic = (chapterIndex, subtopicIndex, patch) => {
    setOutline((current) => current.map((chapter, index) => {
      if (index !== chapterIndex) return chapter;
      return {
        ...chapter,
        subtopics: chapter.subtopics.map((subtopic, subIndex) => (
          subIndex === subtopicIndex ? { ...subtopic, ...patch } : subtopic
        )),
      };
    }));
  };

  const removeSubtopic = (chapterIndex, subtopicIndex) => {
    setOutline((current) => current.map((chapter, index) => (
      index === chapterIndex
        ? { ...chapter, subtopics: chapter.subtopics.filter((_, subIndex) => subIndex !== subtopicIndex) }
        : chapter
    )));
  };

  const saveOutline = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await secureFetch('/api/instructor-materials/autolessons/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classSubjectId,
          chapters: outline,
          publish: false,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save the lesson outline.');
      await onSaved();
    } catch (saveError) {
      setError(saveError.message || 'Could not save the lesson outline.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="AutoLessons" onClose={onClose}>
      <form onSubmit={generateOutline} className="mt-form">
        <label>Syllabus PDF</label>
        <input
          type="file"
          accept=".pdf,application/pdf"
          onChange={(event) => {
            setFile(event.target.files?.[0] || null);
            setOutline(null);
            setError('');
          }}
        />
        {file && <p className="mt-hint">{file.name} · {formatBytes(file.size)}</p>}
        {source && (
          <p className="mt-hint">
            {source.pageCount} page{source.pageCount === 1 ? '' : 's'} analyzed · {source.extractedCharacters.toLocaleString()} characters extracted
          </p>
        )}
        {!outline && (
          <button type="submit" className="mt-btn primary" disabled={busy || !file}>
            <Sparkles size={14} /> {busy ? 'Analyzing syllabus…' : 'Generate chapter outline'}
          </button>
        )}
        {error && <p role="alert" style={{ color: '#b42318', margin: 0 }}>{error}</p>}
      </form>

      {outline && (
        <div className="mt-form" style={{ maxHeight: '55vh', overflowY: 'auto', borderTop: '1px solid #e2e8f0', marginTop: 14, paddingTop: 14 }}>
          <p className="mt-hint">Review and edit the AI draft. Nothing is published or saved until you confirm.</p>
          {outline.map((chapter, chapterIndex) => (
            <section key={`chapter-${chapterIndex}`} style={{ display: 'grid', gap: 8, paddingBottom: 14 }}>
              <label>Chapter {chapterIndex + 1}</label>
              <input
                value={chapter.title}
                onChange={(event) => updateChapter(chapterIndex, { title: event.target.value })}
              />
              <textarea
                rows={2}
                value={chapter.description || ''}
                onChange={(event) => updateChapter(chapterIndex, { description: event.target.value })}
                placeholder="Chapter description"
              />
              {(chapter.subtopics || []).map((subtopic, subtopicIndex) => (
                <div key={`subtopic-${subtopicIndex}`} style={{ display: 'grid', gridTemplateColumns: '1fr 36px', gap: 8, paddingLeft: 14 }}>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <input
                      value={subtopic.title}
                      onChange={(event) => updateSubtopic(chapterIndex, subtopicIndex, { title: event.target.value })}
                      placeholder={`Subtopic ${subtopicIndex + 1}`}
                    />
                    <input
                      value={subtopic.description || ''}
                      onChange={(event) => updateSubtopic(chapterIndex, subtopicIndex, { description: event.target.value })}
                      placeholder="Brief subtopic description"
                    />
                  </div>
                  <button
                    type="button"
                    className="mt-icon-btn danger"
                    onClick={() => removeSubtopic(chapterIndex, subtopicIndex)}
                    aria-label="Remove subtopic"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </section>
          ))}
          <div className="mt-form-actions">
            <button type="button" className="mt-btn ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="mt-btn primary" disabled={busy} onClick={saveOutline}>
              {busy ? 'Saving…' : 'Save as drafts'}
            </button>
          </div>
        </div>
      )}
    </Modal>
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
  const [documentSource, setDocumentSource] = useState('file');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [textContent, setTextContent] = useState('');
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
    setDocumentSource('file');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setUploading(true);
    try {
      let payload = { topicId, kind, title, description, discussionEnabled };
      if (kind === 'link') {
        payload.externalUrl = externalUrl;
      } else if (kind === 'document' && documentSource === 'text') {
        payload.textContent = textContent;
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
        <select value={kind} onChange={(e) => { setKind(e.target.value); setFile(null); }}>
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
            {kind === 'document' && (
              <>
                <label>Document source</label>
                <select value={documentSource} onChange={(event) => { setDocumentSource(event.target.value); setFile(null); }}>
                  <option value="file">Upload a PDF or text file</option>
                  <option value="text">Type or paste a document online</option>
                </select>
              </>
            )}
            {kind === 'document' && documentSource === 'text' ? (
              <>
                <label>Document content (up to 60,000 characters)</label>
                <textarea required rows={10} maxLength={60000} value={textContent} onChange={(event) => setTextContent(event.target.value)} placeholder="Type or paste lesson notes here…" />
                <p className="mt-hint">{textContent.length.toLocaleString()} / 60,000 characters</p>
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
        options: ['single_choice', 'multiple_choice'].includes(type)
          ? [{ text: '', isCorrect: false }, { text: '', isCorrect: false }]
          : [],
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
      if (questions.some((question) => !question.text.trim())) {
        throw new Error('Add question text to every question or remove the empty question.');
      }

      // Build sanitized question payload (server re-sanitizes).
      const payloadQuestions = questions
        .map((q) => {
          const text = q.text.trim();
          const points = q.points === '' || q.points === undefined ? 1 : Math.max(0, Number(q.points) || 0);
          const options = ['single_choice', 'multiple_choice'].includes(q.type)
            ? q.options
                .map((o) => ({ text: o.text.trim(), isCorrect: !!o.isCorrect }))
                .filter((o) => o.text)
            : [];
          const blankAnswers = q.type === 'fill_in_blank'
            ? q.blankAnswers.map((a) => a.trim())
            : [];
          return { type: q.type, text, points, options, blankAnswers };
        })

      for (const [index, question] of payloadQuestions.entries()) {
        if (['single_choice', 'multiple_choice'].includes(question.type)) {
          const correctCount = question.options.filter((option) => option.isCorrect).length;
          if (question.options.length < 2) throw new Error(`Question ${index + 1} needs at least two options.`);
          if (correctCount === 0) throw new Error(`Mark the correct answer for question ${index + 1}.`);
          if (question.type === 'single_choice' && correctCount !== 1) {
            throw new Error(`Single-choice question ${index + 1} must have exactly one correct answer.`);
          }
        }
        if (maxScore !== '' && Number(maxScore) < totalPoints) {
          throw new Error('Maximum score cannot be lower than the total points assigned to questions.');
        }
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
              Add single-choice, select-all, written-response, or fill-in-the-blank questions.
              Choice questions auto-grade; written answers go to the instructor for grading.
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
                      let options = q.options;
                      if (['single_choice', 'multiple_choice'].includes(nextType) && options.length === 0) {
                        options = [{ text: '', isCorrect: false }, { text: '', isCorrect: false }];
                      } else if (nextType === 'single_choice') {
                        const firstCorrect = options.findIndex((option) => option.isCorrect);
                        options = options.map((option, index) => ({
                          ...option,
                          isCorrect: firstCorrect === index,
                        }));
                      }
                      updateQuestion(q.localId, {
                        type: nextType,
                        options,
                        blankAnswers:
                          nextType === 'fill_in_blank' && q.blankAnswers.length === 0
                            ? ['']
                            : q.blankAnswers,
                      });
                    }}
                  >
                    <option value="short_answer">Short answer</option>
                    <option value="long_answer">Long answer</option>
                    <option value="single_choice">Single choice</option>
                    <option value="multiple_choice">Select all that apply</option>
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

                {['single_choice', 'multiple_choice'].includes(q.type) && (
                  <div className="mt-q-options">
                    <small className="mt-hint">
                      {q.type === 'single_choice'
                        ? 'Mark exactly one correct option.'
                        : 'Mark every correct option students must select.'}
                    </small>
                    {q.options.map((opt, oIdx) => (
                      <div key={oIdx} className="mt-q-option">
                        <input
                          type={q.type === 'single_choice' ? 'radio' : 'checkbox'}
                          name={`correct-${q.localId}`}
                          checked={!!opt.isCorrect}
                          onChange={(e) => {
                            const next = q.options.map((o, i) => ({
                              ...o,
                              isCorrect: q.type === 'single_choice'
                                ? i === oIdx
                                : i === oIdx ? e.target.checked : o.isCorrect,
                            }));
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
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('single_choice')}>
              <Plus size={12} /> Single choice
            </button>
            <button type="button" className="mt-btn ghost small" onClick={() => addQuestion('multiple_choice')}>
              <Plus size={12} /> Select all that apply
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
  button.mt-row-main { justify-items: start; border: 0; padding: 0; background: transparent; color: inherit; text-align: left; font: inherit; }
  .mt-ai-status { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 8px 10px; border: 1px solid var(--ins-border); border-radius: 999px; color: var(--ins-muted); background: var(--ins-surface); font-size: 10px; font-weight: 700; }
  .mt-ai-status.ready { color: #17653e; border-color: #b7d9c0; }
  .mt-ai-status.needs-setup { color: #92400e; border-color: #f3d09a; }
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