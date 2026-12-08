import { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Send, X, AlertCircle, Award } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

// =========================================================
// HELPERS
// =========================================================
const groupStreamsByClass = (streams) => {
  const groups = new Map();
  (streams || []).forEach(s => {
    const cid = String(s.classId?._id || s.classId || 'unknown');
    if (!groups.has(cid)) {
      groups.set(cid, {
        classId: cid,
        className: s.classId?.name || 'Unknown Class',
        streams: [],
      });
    }
    groups.get(cid).streams.push(s);
  });
  return [...groups.values()];
};

// =========================================================
// MAIN
// =========================================================
export default function ExamMatrixTab() {
  // Data
  const [exams, setExams] = useState([]);
  const [streams, setStreams] = useState([]);
  const [selectedExam, setSelectedExam] = useState('');
  const [selectedStream, setSelectedStream] = useState('');
  const [matrixData, setMatrixData] = useState(null);

  // UI
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    academicYear: new Date().getFullYear().toString(),
    term: '',
    date: '',
    maxMarks: 100,
    type: 'Master',
    classStreams: [],
  });
  const [createError, setCreateError] = useState('');
  const [createSubmitting, setCreateSubmitting] = useState(false);

  // ---------------- LOADERS ----------------
  const loadExams = async () => {
    try {
      const res = await secureFetch('/api/academic/exams');
      const data = res.ok ? await res.json() : [];
      setExams(Array.isArray(data) ? data : []);
    } catch {
      setExams([]);
    }
  };

  const loadStreams = async () => {
    try {
      const res = await secureFetch('/api/sch-admin/academics/streams');
      const data = res.ok ? await res.json() : [];
      setStreams(Array.isArray(data) ? data : []);
    } catch {
      setStreams([]);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadExams();
      loadStreams();
    });
  }, []);

  // ---------------- MATRIX FETCH ----------------
  useEffect(() => {
    void Promise.resolve().then(() => {
      if (!selectedExam || !selectedStream) {
        setMatrixData(null);
        return;
      }
      setLoading(true);
      setError('');
      secureFetch(`/api/academic/exams/${selectedExam}/class/${selectedStream}/matrix`)
        .then(res => res.ok ? res.json() : Promise.reject(new Error('Failed to load matrix')))
        .then(data => setMatrixData(data))
        .catch(err => setError(err.message))
        .finally(() => setLoading(false));
    });
  }, [selectedExam, selectedStream]);

  // ---------------- DERIVED ----------------
  const selectedExamDoc = useMemo(
    () => exams.find(e => String(e._id) === String(selectedExam)) || null,
    [exams, selectedExam]
  );

  // Only show streams that belong to the selected exam
  const availableStreams = useMemo(() => {
    if (!selectedExamDoc || !Array.isArray(selectedExamDoc.classStreams) || selectedExamDoc.classStreams.length === 0) {
      return streams; // Legacy exams without classStreams: show all
    }
    const allowed = new Set(selectedExamDoc.classStreams.map(s => String(s._id || s)));
    return streams.filter(s => allowed.has(String(s._id)));
  }, [selectedExamDoc, streams]);

  // ---------------- ACTIONS ----------------
  const handlePublish = async () => {
    if (!selectedExamDoc) return;
    if (!window.confirm(`Publish "${selectedExamDoc.title}"? Instructors will be locked out and cannot edit marks.`)) return;
    setBusyAction(true);
    try {
      const res = await secureFetch(`/api/academic/exams/${selectedExamDoc._id}/publish`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Publish failed');
      await loadExams();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedExamDoc) return;
    if (!window.confirm(`Delete "${selectedExamDoc.title}"? This will also remove any marks already entered.`)) return;
    setBusyAction(true);
    try {
      const res = await secureFetch(`/api/academic/exams/${selectedExamDoc._id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Delete failed');
      setSelectedExam('');
      setSelectedStream('');
      setMatrixData(null);
      await loadExams();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreateError('');
    if (!createForm.title.trim() || !createForm.academicYear.trim() || !createForm.term.trim() || !createForm.date) {
      return setCreateError('Title, academic year, term, and date are required.');
    }
    if (createForm.classStreams.length === 0) {
      return setCreateError('Select at least one class stream.');
    }
    setCreateSubmitting(true);
    try {
      const res = await secureFetch('/api/academic/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Create failed');
      setShowCreate(false);
      setCreateForm({
        title: '', academicYear: new Date().getFullYear().toString(), term: '',
        date: '', maxMarks: 100, type: 'Master', classStreams: [],
      });
      await loadExams();
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setCreateSubmitting(false);
    }
  };

  // ---------------- RENDER ----------------
  const streamGroups = groupStreamsByClass(streams);

  return (
    <div className="sa-card">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
        <div>
          <h3 className="sa-card-title" style={{ marginBottom: 4 }}>Exam Master Matrix</h3>
          <p style={{ fontSize: 13, color: 'var(--sa-muted)', margin: 0 }}>
            Real-time consolidated view of marks across all subjects. Data flows in from instructors automatically.
          </p>
        </div>
        <button className="sa-btn primary" onClick={() => setShowCreate(true)}>
          <Plus size={16} /> New Exam
        </button>
      </div>

      {/* Selectors */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={selectedExam}
          onChange={e => { setSelectedExam(e.target.value); setSelectedStream(''); setMatrixData(null); }}
          style={{ padding: 10, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-surface)', color: 'var(--sa-text)', minWidth: 240 }}
        >
          <option value="">— Select Exam —</option>
          {exams.map(e => (
            <option key={e._id} value={e._id}>
              {e.title} ({e.term} {e.academicYear}){e.status === 'Published' ? ' — Published' : ''}
            </option>
          ))}
        </select>

        <select
          value={selectedStream}
          onChange={e => setSelectedStream(e.target.value)}
          disabled={!selectedExam}
          style={{ padding: 10, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-surface)', color: 'var(--sa-text)', minWidth: 240 }}
        >
          <option value="">— Select Class & Stream —</option>
          {availableStreams.map(s => (
            <option key={s._id} value={s._id}>{s.classId?.name} {s.name}</option>
          ))}
        </select>

        {selectedExamDoc && selectedExamDoc.status === 'Draft' && (
          <>
            <button className="sa-btn primary" onClick={handlePublish} disabled={busyAction}>
              <Send size={14} /> {busyAction ? '…' : 'Publish'}
            </button>
            <button className="sa-btn secondary" onClick={handleDelete} disabled={busyAction} style={{ color: 'var(--sa-danger)' }}>
              <Trash2 size={14} /> Delete
            </button>
          </>
        )}

        {selectedExamDoc && selectedExamDoc.status === 'Published' && (
          <span className="sa-badge success">Published · Locked</span>
        )}
      </div>

      {/* States */}
      {loading && <div className="sa-empty">Loading matrix…</div>}
      {error && !loading && <div className="sa-alert" style={{ marginBottom: 16 }}>{error}</div>}

      {!loading && !error && exams.length === 0 && (
        <div className="sa-empty" style={{ minHeight: 180 }}>
          <AlertCircle size={32} style={{ marginBottom: 8, color: 'var(--sa-muted)' }} />
          <b>No exams created yet.</b>
          <p>Click <b>New Exam</b> above to schedule your first exam.</p>
        </div>
      )}

      {!loading && !error && exams.length > 0 && !selectedExam && (
        <div className="sa-empty" style={{ minHeight: 140 }}>
          Select an exam and a class stream above to view the matrix.
        </div>
      )}

      {!loading && !error && selectedExam && !selectedStream && (
        <div className="sa-empty" style={{ minHeight: 140 }}>
          Now select a class stream to load the matrix.
        </div>
      )}

      {/* Matrix */}
      {matrixData && !loading && !error && (
        <>
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="sa-badge neutral">{matrixData.stream.className} {matrixData.stream.name}</span>
            <span className="sa-badge neutral">{matrixData.subjects.length} subject{matrixData.subjects.length !== 1 ? 's' : ''}</span>
            <span className="sa-badge neutral">{matrixData.matrix.length} student{matrixData.matrix.length !== 1 ? 's' : ''}</span>
            <span className="sa-badge neutral">Max: {matrixData.exam.maxMarks}</span>
          </div>

          {matrixData.matrix.length === 0 ? (
            <div className="sa-empty">No students enrolled in this stream.</div>
          ) : (
            <div className="sa-table-wrapper">
              <table className="sa-table" style={{ minWidth: 700 }}>
                <thead>
                  <tr>
                    <th>Adm. No.</th>
                    <th>Student</th>
                    {matrixData.subjects.map(sub => (
                      <th key={sub._id} style={{ textAlign: 'center' }} title={sub.code || ''}>{sub.name}</th>
                    ))}
                    <th style={{ textAlign: 'center', background: 'var(--sa-bg)' }}>Total</th>
                    <th style={{ textAlign: 'center', background: 'var(--sa-bg)' }}>Avg %</th>
                    <th style={{ textAlign: 'center', background: 'var(--sa-bg)' }}>Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {matrixData.matrix.map(row => (
                    <tr key={row.student.id}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.student.admissionNumber}</td>
                      <td><b>{row.student.name}</b></td>
                      {matrixData.subjects.map(sub => {
                        const cell = row.marks[sub._id];
                        return (
                          <td key={sub._id} style={{ textAlign: 'center' }}>
                            {cell ? (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.1 }}>
                                <span style={{ fontWeight: 800 }}>{cell.marks}</span>
                                <span style={{ fontSize: 10, color: 'var(--sa-muted)', fontWeight: 600 }}>{cell.grade}</span>
                              </div>
                            ) : (
                              <span style={{ color: 'var(--sa-muted)', fontSize: 12 }}>—</span>
                            )}
                          </td>
                        );
                      })}
                      <td style={{ textAlign: 'center', background: 'var(--sa-bg)', fontWeight: 700 }}>
                        {row.markedSubjects > 0 ? `${row.totalObtained}/${row.totalMax}` : '—'}
                      </td>
                      <td style={{ textAlign: 'center', background: 'var(--sa-bg)', fontWeight: 700 }}>
                        {row.markedSubjects > 0 ? `${row.percentage.toFixed(1)}%` : '—'}
                      </td>
                      <td style={{ textAlign: 'center', background: 'var(--sa-bg)' }}>
                        {row.markedSubjects > 0 ? (
                          <span className="sa-badge success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Award size={11} /> {row.grade}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--sa-muted)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ---------------- CREATE EXAM MODAL ---------------- */}
      {showCreate && (
        <div className="sa-modal-backdrop" onClick={() => !createSubmitting && setShowCreate(false)}>
          <form className="sa-modal sa-modal-tall" onClick={e => e.stopPropagation()} onSubmit={handleCreate}>
            <div className="sa-modal-header">
              <h2>New Exam</h2>
              <button type="button" className="sa-icon-btn" onClick={() => setShowCreate(false)} disabled={createSubmitting}>
                <X size={20} />
              </button>
            </div>

            {createError && <div className="sa-alert">{createError}</div>}

            <div className="sa-form-group">
              <label>Exam Title</label>
              <input
                type="text" required value={createForm.title}
                onChange={e => setCreateForm(f => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Term 1 Final Exams"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="sa-form-group">
                <label>Academic Year</label>
                <input
                  type="text" required value={createForm.academicYear}
                  onChange={e => setCreateForm(f => ({ ...f, academicYear: e.target.value }))}
                  placeholder="2025"
                />
              </div>
              <div className="sa-form-group">
                <label>Term</label>
                <input
                  type="text" required value={createForm.term}
                  onChange={e => setCreateForm(f => ({ ...f, term: e.target.value }))}
                  placeholder="Term 1"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <div className="sa-form-group">
                <label>Date</label>
                <input
                  type="date" required value={createForm.date}
                  onChange={e => setCreateForm(f => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="sa-form-group">
                <label>Max Marks / Subject</label>
                <input
                  type="number" min={1} required value={createForm.maxMarks}
                  onChange={e => setCreateForm(f => ({ ...f, maxMarks: Number(e.target.value) }))}
                />
              </div>
              <div className="sa-form-group">
                <label>Type</label>
                <select value={createForm.type} onChange={e => setCreateForm(f => ({ ...f, type: e.target.value }))}>
                  <option value="Master">Master (admin publishes)</option>
                  <option value="Class">Class (instructor publishes)</option>
                </select>
              </div>
            </div>

            <div className="sa-form-group">
              <label>Class Streams Included</label>
              <p style={{ fontSize: 12, color: 'var(--sa-muted)', margin: '0 0 8px 0' }}>
                Select every stream this exam applies to. The matrix will load these students.
              </p>
              <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--sa-border)', borderRadius: 10, padding: 12, background: 'var(--sa-bg)' }}>
                {streamGroups.length === 0 && <p className="sa-subject-empty">No class streams found.</p>}
                {streamGroups.map(group => (
                  <div key={group.classId} style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--sa-muted)', marginBottom: 6 }}>
                      {group.className}
                    </div>
                    {group.streams.map(s => {
                      const checked = createForm.classStreams.includes(s._id);
                      return (
                        <label
                          key={s._id}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px',
                            borderRadius: 6, cursor: 'pointer', marginBottom: 2,
                            background: checked ? 'rgba(79,70,229,0.08)' : 'transparent',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              setCreateForm(f => ({
                                ...f,
                                classStreams: e.target.checked
                                  ? [...f.classStreams, s._id]
                                  : f.classStreams.filter(id => id !== s._id),
                              }));
                            }}
                          />
                          <span>{s.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="sa-modal-footer" style={{ marginTop: 24 }}>
              <button type="button" className="sa-btn secondary" onClick={() => setShowCreate(false)} disabled={createSubmitting}>
                Cancel
              </button>
              <button type="submit" className="sa-btn primary" disabled={createSubmitting}>
                {createSubmitting ? 'Creating…' : 'Create Exam'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}