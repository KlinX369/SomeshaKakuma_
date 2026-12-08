import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X, FileText } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const fetchSubmissions = async (assignmentId) => {
  const res = await secureFetch(`/api/instructor/assignments/${assignmentId}/submissions`);
  const responseData = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(responseData.message || 'Failed to load submissions.');
  return responseData;
};

const formatBytes = (bytes) => {
  if (!bytes) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(1)} ${u[i]}`;
};

export function SubmissionsModal({ assignment, onClose }) {
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [gradeError, setGradeError] = useState('');
  const [fileError, setFileError] = useState('');
  const submissionsQuery = useQuery({
    queryKey: ['instructorAssignmentSubmissions', assignment._id],
    queryFn: () => fetchSubmissions(assignment._id),
  });
  const data = submissionsQuery.data;
  const error = gradeError || submissionsQuery.error?.message;
  const loading = submissionsQuery.isLoading;
  const parsedGradeScore = Number(editing?.score);
  const canSaveGrade = editing
    && editing.score !== ''
    && editing.score !== null
    && Number.isFinite(parsedGradeScore)
    && parsedGradeScore >= 0
    && parsedGradeScore <= assignment.maxScore;

  const downloadSubmissionFile = async (file) => {
    setFileError('');
    try {
      const response = await secureFetch(file.fileUrl);
      if (!response.ok) throw new Error('You are not authorized to access this submission file.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = String(file.fileName || 'assignment-submission').replace(/[\\/:*?"<>|]/g, '_');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (downloadError) {
      setFileError(downloadError.message || 'Unable to download the submission file.');
    }
  };

  const saveGrade = async (submissionId, score, feedback) => {
    setSaving(true);
    setGradeError('');
    try {
      const res = await secureFetch(`/api/instructor/submissions/${submissionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score, feedback, status: 'graded' }),
      });
      const responseData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(responseData.message || 'Failed to grade.');
      const reload = await submissionsQuery.refetch();
      if (reload.error) throw new Error(`Grade saved, but the roster could not be refreshed: ${reload.error.message}`);
      setEditing(null);
    } catch (err) { setGradeError(err.message || 'Failed to save grade.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="mt-modal-bd" onClick={onClose}>
      <div className="mt-modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="mt-modal-head">
          <div>
            <h3>Submissions — {assignment.title}</h3>
            {data?.summary && <p className="mt-hint">{data.summary.submitted} submitted · {data.summary.graded} graded · {data.summary.total} students</p>}
          </div>
          <button className="mt-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {error && (
          <div className="mt-error" role="alert">
            <p>{error}</p>
            {submissionsQuery.error && (
              <button className="mt-btn ghost small" onClick={() => submissionsQuery.refetch()} disabled={loading}>
                {loading ? 'Retrying…' : 'Retry'}
              </button>
            )}
          </div>
        )}
        {loading ? <p className="mt-empty">Loading…</p> : submissionsQuery.error ? null : data?.roster?.length === 0 ? (
          <p className="mt-empty">No students in this class.</p>
        ) : !Array.isArray(data?.roster) ? (
          <p className="mt-empty">The server returned an invalid submissions roster.</p>
        ) : (
          <div className="mt-sub-list">
            {data.roster.map(({ student, submission }) => (
              <div key={student._id} className="mt-sub-row">
                <div className="mt-sub-name">
                  <b>{student.name}</b>
                  <span className="mt-row-sub">{student.admissionNumber || student.email}</span>
                </div>
                <div className="mt-sub-status">
                  {!submission ? (
                    <span className="mt-pill draft">Not submitted</span>
                  ) : submission.status === 'graded' ? (
                    <span className="mt-pill published">Graded · {submission.score}/{assignment.maxScore}</span>
                  ) : (
                    <span className="mt-pill warning">Submitted · ungraded</span>
                  )}
                </div>
                {submission && (
                  <div className="mt-sub-actions">
                    <button className="mt-btn ghost small" onClick={() => setEditing({ ...submission })}>
                      {submission.status === 'graded' ? 'Edit Grade' : 'Grade'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {editing && (
          <div className="mt-grade-panel">
            <div className="mt-modal-head" style={{ marginTop: 8 }}>
              <h4>Grade submission</h4>
              <button className="mt-icon-btn" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            {editing.textAnswer && (
              <div className="mt-answer">
                <div className="mt-row-sub">Text answer</div>
                <pre>{editing.textAnswer}</pre>
              </div>
            )}
            {editing.files?.length > 0 && (
              <div className="mt-answer">
                <div className="mt-row-sub">Attached files</div>
                {editing.files.map((f, i) => (
                  <button key={i} type="button" onClick={() => downloadSubmissionFile(f)} className="mt-file-link">
                    <FileText size={14} /> {f.fileName} ({formatBytes(f.fileSize)})
                  </button>
                ))}
                {fileError && <p className="mt-error">{fileError}</p>}
              </div>
            )}
            {editing.answers?.length > 0 && (
              <div className="mt-question-answers">
                <div className="mt-row-sub">Question answers</div>
                {(assignment.questions || []).map((question, index) => {
                  const answer = editing.answers.find(
                    (item) => String(item.questionId) === String(question._id)
                  );
                  if (!answer) return null;
                  const isChoice = ['single_choice', 'multiple_choice'].includes(question.type);
                  const selectedOptions = (answer.selectedOptionIndexes || [])
                    .map((optionIndex) => question.options?.[optionIndex]?.text)
                    .filter(Boolean);
                  const correctOptions = (question.options || [])
                    .filter((option) => option.isCorrect)
                    .map((option) => option.text);
                  return (
                    <article className="mt-question-answer" key={question._id || index}>
                      <b>Q{index + 1}. {question.text}</b>
                      <span>
                        {isChoice
                          ? `Student selected: ${selectedOptions.join(', ') || 'No option selected'}`
                          : question.type === 'fill_in_blank'
                          ? `Student answers: ${(answer.textAnswers || []).join(' · ') || 'No answer'}`
                          : `Student answer: ${answer.textAnswer || 'No answer'}`}
                      </span>
                      {isChoice && <small>Correct answer: {correctOptions.join(', ') || 'Not configured'}</small>}
                      {question.type === 'fill_in_blank' && (
                        <small>Expected: {(question.blankAnswers || []).join(' · ') || 'Manual grading required'}</small>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
            <label>Score (0–{assignment.maxScore})</label>
            <input
              type="number"
              min="0"
              max={assignment.maxScore}
              value={editing.score ?? ''}
              onChange={(e) => setEditing({ ...editing, score: e.target.value })}
            />
            <label>Feedback</label>
            <textarea rows={3} value={editing.feedback || ''} onChange={(e) => setEditing({ ...editing, feedback: e.target.value })} />
            <div className="mt-form-actions">
              <button className="mt-btn ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button
                className="mt-btn primary"
                disabled={saving || !canSaveGrade}
                onClick={() => saveGrade(editing._id, Number(editing.score), editing.feedback)}
              >
                {saving ? 'Saving…' : 'Save Grade'}
              </button>
            </div>
          </div>
        )}
      </div>

      <style>{submissionsModalCSS}</style>
    </div>
  );
}

const submissionsModalCSS = `
  .mt-modal-bd { position: fixed; inset: 0; background: rgba(15,23,42,0.55); backdrop-filter: blur(4px); z-index: 1000; display: grid; place-items: center; padding: 20px; }
  .mt-modal { background: var(--ins-surface, #fff); border: 1px solid var(--ins-border, #e2e8f0); border-radius: 16px; padding: 22px; width: min(100%, 480px); max-height: calc(100vh - 40px); overflow-y: auto; color: var(--ins-text, #0f172a); }
  .mt-modal.wide { width: min(100%, 720px); }
  .mt-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--ins-border, #e2e8f0); }
  .mt-modal-head h3, .mt-modal-head h4 { margin: 0; font-size: 16px; font-weight: 800; }
  .mt-icon-btn { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--ins-border, #e2e8f0); background: var(--ins-surface, #fff); color: var(--ins-muted, #64748b); cursor: pointer; display: grid; place-items: center; transition: .15s; }
  .mt-icon-btn:hover:not(:disabled) { color: var(--ins-text, #0f172a); background: var(--ins-bg, #f8fafc); }
  .mt-empty { text-align: center; padding: 32px 12px; font-size: 14px; color: var(--ins-muted, #64748b); }
  .mt-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px; border: 1px solid #fca5a5; border-radius: 10px; background: #fef2f2; color: #991b1b; font-size: 13px; }
  .mt-error p { margin: 0; }
  .mt-hint { font-size: 11px; color: var(--ins-muted, #64748b); margin: 0; }
  .mt-sub-list { display: flex; flex-direction: column; gap: 8px; }
  .mt-sub-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--ins-border, #e2e8f0); border-radius: 10px; background: var(--ins-bg, #f8fafc); }
  .mt-sub-name { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .mt-sub-name b { font-size: 13px; }
  .mt-row-sub { font-size: 11px; color: var(--ins-muted, #64748b); }
  .mt-sub-status { flex-shrink: 0; }
  .mt-sub-actions { flex-shrink: 0; }
  .mt-pill { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
  .mt-pill.published { background: #d1fae5; color: #065f46; }
  .mt-pill.draft { background: var(--ins-bg, #f8fafc); color: var(--ins-muted, #64748b); border: 1px solid var(--ins-border, #e2e8f0); }
  .mt-pill.warning { background: #fef3c7; color: #92400e; }
  .dark .mt-pill.published { background: #064e3b; color: #34d399; }
  .dark .mt-pill.draft { background: #0f172a; color: #94a3b8; border-color: #334155; }
  .dark .mt-pill.warning { background: #78350f; color: #fbbf24; }
  .mt-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 14px; border-radius: 9px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; transition: .15s; }
  .mt-btn.primary { background: var(--ins-primary, #10b981); color: #fff; }
  .mt-btn.ghost { background: var(--ins-surface, #fff); color: var(--ins-text, #0f172a); border-color: var(--ins-border, #e2e8f0); }
  .mt-btn.small { padding: 6px 10px; font-size: 12px; }
  .mt-btn:disabled { opacity: .5; cursor: not-allowed; }
  .mt-grade-panel { margin-top: 16px; padding: 14px; background: var(--ins-bg, #f8fafc); border-radius: 12px; border: 1px solid var(--ins-border, #e2e8f0); display: flex; flex-direction: column; gap: 10px; }
  .mt-grade-panel label { font-size: 12px; font-weight: 700; color: var(--ins-muted, #64748b); }
  .mt-grade-panel input, .mt-grade-panel textarea { width: 100%; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--ins-border, #e2e8f0); background: var(--ins-surface, #fff); color: var(--ins-text, #0f172a); font-family: inherit; font-size: 13px; outline: none; }
  .mt-answer pre { white-space: pre-wrap; font-size: 12px; background: var(--ins-surface, #fff); padding: 10px; border-radius: 8px; border: 1px solid var(--ins-border, #e2e8f0); max-height: 200px; overflow-y: auto; }
  .mt-question-answers{display:grid;gap:8px}.mt-question-answer{display:grid;gap:5px;padding:10px;border:1px solid var(--ins-border,#e2e8f0);border-radius:9px;background:var(--ins-surface,#fff)}.mt-question-answer>b{font-size:12px;line-height:1.45}.mt-question-answer>span,.mt-question-answer>small{font-size:11px;color:var(--ins-muted,#64748b);line-height:1.45}
  .mt-file-link { display: inline-flex; align-items: center; gap: 6px; color: var(--ins-primary, #10b981); font-size: 12px; text-decoration: none; margin-top: 6px; border: 0; padding: 0; background: transparent; cursor: pointer; font-family: inherit; }
  .mt-file-link:hover { text-decoration: underline; }
  .mt-form-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
`;