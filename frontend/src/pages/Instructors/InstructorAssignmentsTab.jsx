import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, ClipboardList } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import { SubmissionsModal } from './SubmissionsModal';

const fetchAssignmentGroups = async (teachings) => Promise.all(
  teachings.map(async (teaching) => {
    try {
      const res = await secureFetch(`/api/instructor/topics?classSubjectId=${teaching.classSubjectId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to load this subject’s assignments.');
      const assignments = (data.topics || []).flatMap((topic) =>
        (topic.assignments || []).map((assignment) => ({
          ...assignment,
          topicTitle: topic.title,
          topicId: topic._id,
        }))
      );
      return { teaching, assignments };
    } catch (error) {
      return {
        teaching,
        assignments: [],
        error: error.message || 'Failed to load this subject’s assignments.',
      };
    }
  })
);

export default function InstructorAssignmentsTab({ teachings = [] }) {
  const [activeAssignment, setActiveAssignment] = useState(null);
  const teachingKey = teachings.map((teaching) => `${teaching.classSubjectId}:${teaching.label}`).join('|');
  const assignmentsQuery = useQuery({
    queryKey: ['instructorAssignments', teachingKey],
    queryFn: () => fetchAssignmentGroups(teachings),
  });
  const groups = assignmentsQuery.data || [];
  const loading = assignmentsQuery.isLoading;

  const totalAssignments = groups.reduce((sum, g) => sum + g.assignments.length, 0);
  const hasGroupErrors = groups.some((group) => group.error);

  return (
    <div className="ins-fade-in">
      <div className="ins-card">
        <div className="ins-card-header ins-flex-between">
          <div>
            <h3>Assignments & Grading</h3>
            <p>All assignments across your subjects. Click Grade Submissions to review and score student work.</p>
          </div>
          <button className="ins-btn secondary" onClick={() => assignmentsQuery.refetch()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="ins-empty">Loading assignments…</p>
        ) : assignmentsQuery.error ? (
          <div className="ins-inline-error" role="alert">{assignmentsQuery.error.message}</div>
        ) : totalAssignments === 0 && !hasGroupErrors ? (
          <div className="ins-empty-big">
            <ClipboardList size={40} />
            <h4>No assignments yet</h4>
            <p>Create an assignment from the <b>Learning Materials</b> tab once you have a topic.</p>
          </div>
        ) : (
          groups.map((group) => group.error ? (
            <div key={group.teaching.classSubjectId} className="ins-inline-error" role="alert" style={{ marginBottom: 16 }}>
              Could not load assignments for {group.teaching.label}: {group.error}
            </div>
          ) : group.assignments.length === 0 ? null : (
            <div key={group.teaching.classSubjectId} style={{ marginBottom: 24 }}>
              <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: 'var(--ins-text)' }}>
                {group.teaching.label}
              </h4>
              <div className="ins-table-wrapper">
                <table className="ins-table">
                  <thead>
                    <tr>
                      <th>Assignment</th>
                      <th>Topic</th>
                      <th>Due</th>
                      <th>Max</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.assignments.map((a) => (
                      <tr key={a._id}>
                        <td><b>{a.title}</b></td>
                        <td className="ins-td-mono">{a.topicTitle}</td>
                        <td>{a.dueDate ? new Date(a.dueDate).toLocaleDateString() : '—'}</td>
                        <td>{a.maxScore}</td>
                        <td>
                          <span className={`ins-badge ${a.isPublished ? 'success' : 'warning'}`}>
                            {a.isPublished ? 'Published' : 'Draft'}
                          </span>
                          {a.pendingSubmissions > 0 && (
                            <span className="ins-badge neutral" style={{ marginLeft: 6 }}>
                              {a.pendingSubmissions} pending
                            </span>
                          )}
                        </td>
                        <td>
                          <button className="ins-btn primary small" onClick={() => setActiveAssignment(a)}>
                            Grade Submissions
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {activeAssignment && (
        <SubmissionsModal
          assignment={activeAssignment}
          onClose={() => setActiveAssignment(null)}
        />
      )}
    </div>
  );
}