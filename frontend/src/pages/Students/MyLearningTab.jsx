import React, { useMemo } from 'react';
import { BookOpen, FileText, ClipboardList, CheckCircle2, ArrowRight, Inbox } from 'lucide-react';

export default function MyLearningTab({ data, loading, onOpenMaterials, onOpenAssignments }) {
  const subjects = useMemo(() => {
    if (!data?.classSubjects || !data?.topics) return [];
    return data.classSubjects.map((cs) => {
      const csTopics = data.topics.filter((t) => String(t.classSubjectId) === String(cs.classSubjectId));
      const totalMaterials = csTopics.reduce((s, t) => s + (t.materials?.length || 0), 0);
      const totalAssignments = csTopics.reduce((s, t) => s + (t.assignments?.length || 0), 0);
      const completedAssignments = csTopics.reduce(
        (s, t) => s + (t.assignments || []).filter((a) => a.mySubmission).length, 0
      );
      const gradedAssignments = csTopics.reduce(
        (s, t) => s + (t.assignments || []).filter((a) => a.mySubmission?.status === 'graded').length, 0
      );
      const progress = totalAssignments > 0
        ? Math.round((completedAssignments / totalAssignments) * 100)
        : 0;
      return {
        ...cs,
        topicCount: csTopics.length,
        totalMaterials,
        totalAssignments,
        completedAssignments,
        gradedAssignments,
        progress,
      };
    });
  }, [data]);

  const upcoming = useMemo(() => {
    if (!data?.topics) return [];
    const out = [];
    data.topics.forEach((t) => {
      (t.assignments || []).forEach((a) => {
        if (!a.mySubmission && a.dueDate) {
          out.push({ ...a, topicTitle: t.title });
        }
      });
    });
    return out.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 5);
  }, [data]);

  if (loading || !data) {
    return (
      <div className="ml-wrap">
        <style>{mlCss}</style>
        <div className="ml-loading">
          <div className="ml-spinner" />
          <p>Loading your subjects…</p>
        </div>
      </div>
    );
  }

  if (subjects.length === 0) {
    return (
      <div className="ml-wrap">
        <style>{mlCss}</style>
        <div className="ml-empty">
          <Inbox size={40} />
          <h4>No subjects yet</h4>
          <p>Once you're enrolled, your subjects and progress will appear here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ml-wrap">
      <style>{mlCss}</style>

      {upcoming.length > 0 && (
        <section className="ml-upcoming">
          <div className="ml-section-head">
            <h3>Due soon</h3>
            <button className="ml-link-btn" onClick={onOpenAssignments}>
              All assignments <ArrowRight size={12} />
            </button>
          </div>
          <div className="ml-upcoming-list">
            {upcoming.map((a) => (
              <div key={a._id} className="ml-upcoming-item">
                <div className="ml-upcoming-main">
                  <b>{a.title}</b>
                  <span>{a.topicTitle}</span>
                </div>
                <span className="ml-upcoming-due">
                  {new Date(a.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="ml-section-head">
          <h3>Your subjects</h3>
          <span className="ml-count">{subjects.length}</span>
        </div>
        <div className="ml-grid">
          {subjects.map((s) => (
            <div key={s.classSubjectId} className="ml-card">
              <div className="ml-card-top">
                <div className="ml-card-mark">
                  <BookOpen size={18} />
                </div>
                <div className="ml-card-titles">
                  <h4>{s.subjectName}</h4>
                  {s.subjectCode && <span className="ml-code">{s.subjectCode}</span>}
                </div>
              </div>

              <div className="ml-stats">
                <div className="ml-stat">
                  <FileText size={13} />
                  <span>{s.topicCount} topic{s.topicCount === 1 ? '' : 's'}</span>
                </div>
                <div className="ml-stat">
                  <ClipboardList size={13} />
                  <span>{s.totalMaterials} material{s.totalMaterials === 1 ? '' : 's'}</span>
                </div>
                <div className="ml-stat">
                  <CheckCircle2 size={13} />
                  <span>{s.completedAssignments}/{s.totalAssignments} done</span>
                </div>
              </div>

              <div className="ml-progress">
                <div className="ml-progress-head">
                  <span>Assignment progress</span>
                  <b>{s.progress}%</b>
                </div>
                <div className="ml-progress-bar">
                  <div className="ml-progress-fill" style={{ width: `${s.progress}%` }} />
                </div>
              </div>

              <button
                className="ml-card-btn"
                onClick={() => onOpenMaterials(s.classSubjectId)}
              >
                Open materials <ArrowRight size={12} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const mlCss = `
.ml-wrap {
  --ml-text: #0f172a;
  --ml-muted: #64748b;
  --ml-border: #e2e8f0;
  --ml-surface: #fff;
  --ml-bg: #f8fafc;
  --ml-accent: #2563eb;
  font-family: Inter, system-ui, sans-serif;
  color: var(--ml-text);
  padding: 4px 18px 18px;
  display: flex; flex-direction: column; gap: 20px;
}
html.dark-theme .ml-wrap {
  --ml-text: #f8fafc;
  --ml-muted: #94a3b8;
  --ml-border: #334155;
  --ml-surface: #1e293b;
  --ml-bg: #0f172a;
}
.ml-loading {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; padding: 60px 20px; gap: 12px;
  color: var(--ml-muted); font-size: 13px;
}
.ml-spinner {
  width: 32px; height: 32px;
  border: 3px solid var(--ml-border); border-top-color: var(--ml-accent);
  border-radius: 50%; animation: mlSpin 0.8s linear infinite;
}
@keyframes mlSpin { to { transform: rotate(360deg); } }
.ml-empty {
  text-align: center; padding: 60px 24px;
  background: var(--ml-surface); border: 1px dashed var(--ml-border);
  border-radius: 14px; color: var(--ml-muted);
  display: flex; flex-direction: column; align-items: center; gap: 8px;
}
.ml-empty svg { color: var(--ml-accent); opacity: 0.5; }
.ml-empty h4 { margin: 4px 0 0; font-size: 14px; color: var(--ml-text); }
.ml-empty p { margin: 0; font-size: 12px; max-width: 320px; line-height: 1.5; }

.ml-section-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 10px;
}
.ml-section-head h3 { margin: 0; font-size: 14px; font-weight: 800; }
.ml-link-btn {
  background: none; border: 0; color: var(--ml-accent);
  font-size: 11.5px; font-weight: 700; cursor: pointer;
  display: flex; align-items: center; gap: 3px;
}
.ml-link-btn:hover { text-decoration: underline; }
.ml-count {
  font-size: 10px; font-weight: 800; padding: 2px 8px;
  background: var(--ml-bg); border: 1px solid var(--ml-border);
  border-radius: 999px; color: var(--ml-muted);
}

.ml-upcoming {
  background: var(--ml-surface);
  border: 1px solid var(--ml-border);
  border-radius: 12px;
  padding: 14px;
}
.ml-upcoming-list { display: flex; flex-direction: column; gap: 6px; }
.ml-upcoming-item {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 10px; background: var(--ml-bg); border-radius: 8px;
}
.ml-upcoming-main { min-width: 0; flex: 1; }
.ml-upcoming-main b {
  font-size: 12.5px; display: block;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ml-upcoming-main span { font-size: 10.5px; color: var(--ml-muted); }
.ml-upcoming-due {
  font-size: 11px; font-weight: 800; color: #b45309;
  background: #fef3c7; padding: 2px 8px; border-radius: 999px;
  flex-shrink: 0;
}
html.dark-theme .ml-upcoming-due { background: #78350f; color: #fbbf24; }

.ml-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.ml-card {
  background: var(--ml-surface);
  border: 1px solid var(--ml-border);
  border-radius: 12px;
  padding: 14px;
  display: flex; flex-direction: column; gap: 12px;
  transition: border-color 0.15s, transform 0.15s;
}
.ml-card:hover { border-color: var(--ml-accent); transform: translateY(-1px); }
.ml-card-top { display: flex; align-items: flex-start; gap: 10px; }
.ml-card-mark {
  width: 34px; height: 34px; border-radius: 9px;
  background: #eff6ff; color: #1d4ed8;
  display: grid; place-items: center; flex-shrink: 0;
}
html.dark-theme .ml-card-mark { background: #1e3a8a; color: #93c5fd; }
.ml-card-titles { min-width: 0; flex: 1; }
.ml-card-titles h4 {
  margin: 0; font-size: 13px; font-weight: 700;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ml-code {
  font-size: 9.5px; font-weight: 800; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--ml-muted);
}
.ml-stats { display: flex; flex-direction: column; gap: 4px; }
.ml-stat {
  display: flex; align-items: center; gap: 6px;
  font-size: 11.5px; color: var(--ml-muted);
}
.ml-stat svg { color: var(--ml-accent); flex-shrink: 0; }
.ml-progress { display: flex; flex-direction: column; gap: 4px; }
.ml-progress-head {
  display: flex; justify-content: space-between;
  font-size: 10.5px; color: var(--ml-muted);
}
.ml-progress-head b { color: var(--ml-text); }
.ml-progress-bar {
  height: 5px; background: var(--ml-bg); border-radius: 999px;
  overflow: hidden;
}
.ml-progress-fill {
  height: 100%; background: var(--ml-accent);
  transition: width 0.3s;
}
.ml-card-btn {
  padding: 8px 10px; border-radius: 8px;
  background: var(--ml-accent); color: #fff;
  border: 0; font-size: 11.5px; font-weight: 700;
  cursor: pointer; display: flex; align-items: center;
  justify-content: center; gap: 5px;
}
.ml-card-btn:hover { filter: brightness(1.05); }
`;