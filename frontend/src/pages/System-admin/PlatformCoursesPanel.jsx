import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ClipboardCheck, FileBadge2, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

const emptyCourse = { title: '', description: '', category: '', level: 'Beginner', certificateFee: '' };
const emptyLesson = {
  title: '',
  description: '',
  kind: 'pdf',
  chapterTitle: 'Course introduction',
  chapterOrderIndex: '0',
  subtopicTitle: '',
  orderIndex: '0',
  externalUrl: '',
  textContent: '',
  completionQuestion: '',
  completionAnswer: '',
  file: null,
};
const emptyAssignment = {
  title: '',
  instructions: '',
  gradingCriteria: '',
  chapterTitle: 'Course introduction',
  chapterOrderIndex: '0',
  subtopicTitle: '',
  orderIndex: '0',
  maxScore: '100',
  passMark: '50',
  isRequired: true,
  isPublished: true,
};
const emptyTemplate = {
  titleText: 'Certificate of Completion',
  bodyText: 'This certifies that {learnerName} has successfully completed {courseTitle}.',
  issuerName: 'SomeshaKakuma',
  logoUrl: '',
  primaryColor: '#174d37',
  accentColor: '#c79a43',
};

export default function PlatformCoursesPanel() {
  const [view, setView] = useState('courses');
  const [courses, setCourses] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState('all');
  const [submissionCourseFilter, setSubmissionCourseFilter] = useState('all');
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [template, setTemplate] = useState(emptyTemplate);
  const [courseForm, setCourseForm] = useState(emptyCourse);
  const [feeEdits, setFeeEdits] = useState({});
  const [lessonForm, setLessonForm] = useState(emptyLesson);
  const [editingLessonId, setEditingLessonId] = useState('');
  const [quizDraft, setQuizDraft] = useState(null);
  const [assignmentForm, setAssignmentForm] = useState(emptyAssignment);
  const [editingAssignmentId, setEditingAssignmentId] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [courseData, submissionData, templateData] = await Promise.all([
        requestJson('/api/system-admin/courses'),
        requestJson('/api/system-admin/course-submissions'),
        requestJson('/api/system-admin/certificate-template'),
      ]);
      setCourses(courseData.courses || []);
      setSubmissions(submissionData.submissions || []);
      setTemplate({ ...emptyTemplate, ...(templateData.template || {}) });
      setSelectedCourseId((current) => current || courseData.courses?.[0]?._id || '');
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const selectedCourse = courses.find((course) => course._id === selectedCourseId);
  const feeEdit = feeEdits[selectedCourseId] ?? String(selectedCourse?.certificateFee || '');
  const visibleSubmissions = useMemo(() => {
    const query = submissionSearch.trim().toLowerCase();
    return submissions.filter((submission) => {
      if (submissionCourseFilter !== 'all' && String(submission.courseId?._id) !== submissionCourseFilter) return false;
      if (submissionStatusFilter === 'needs-review' && !['submitted', 'review'].includes(submission.status)) return false;
      if (submissionStatusFilter === 'graded' && submission.status !== 'graded') return false;
      if (!query) return true;
      return [
        submission.assignmentId?.title,
        submission.courseId?.title,
        submission.learnerId?.name,
        submission.learnerId?.email,
        submission.answer,
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [submissions, submissionCourseFilter, submissionStatusFilter, submissionSearch]);
  const adminAction = async (action, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successMessage);
      await load();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const createCourse = (event) => {
    event.preventDefault();
    adminAction(async () => {
      await requestJson('/api/system-admin/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...courseForm, certificateFee: Number(courseForm.certificateFee) }),
      });
      setCourseForm(emptyCourse);
    }, 'Course created as a draft.');
  };

  const changeCourseStatus = (course, status) => adminAction(
    () => requestJson(`/api/system-admin/courses/${encodeURIComponent(course._id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),
    `Course ${status}.`
  );

  const saveCourseFee = (event) => {
    event.preventDefault();
    if (!selectedCourse) return;
    adminAction(
      () => requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourse._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ certificateFee: Number(feeEdit) }),
      }),
      'Certificate fee updated.'
    );
  };

  const createLesson = (event) => {
    event.preventDefault();
    if (!selectedCourseId) return;
    adminAction(async () => {
      const body = new FormData();
      body.append('title', lessonForm.title);
      body.append('description', lessonForm.description);
      body.append('kind', lessonForm.kind);
      body.append('chapterTitle', lessonForm.chapterTitle);
      body.append('chapterOrderIndex', lessonForm.chapterOrderIndex);
      body.append('subtopicTitle', lessonForm.subtopicTitle);
      body.append('orderIndex', lessonForm.orderIndex);
      body.append('externalUrl', lessonForm.externalUrl);
      body.append('textContent', lessonForm.textContent);
      body.append('completionQuestion', lessonForm.completionQuestion);
      body.append('completionAnswer', lessonForm.completionAnswer);
      if (lessonForm.file) body.append('file', lessonForm.file);
      await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/lessons`, {
        method: 'POST',
        body,
      });
      setLessonForm(emptyLesson);
    }, 'Lesson added.');
  };

  const saveLessonCheck = (event, lesson) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    adminAction(async () => {
      await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/lessons/${encodeURIComponent(lesson._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          completionQuestion: form.get('completionQuestion'),
          completionAnswer: form.get('completionAnswer'),
        }),
      });
      setQuizDraft(null);
    }, 'Lesson completion check saved. Existing completion progress for this lesson was reset.');
  };

  const saveLessonDetails = (event, lesson) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = Object.fromEntries(form.entries());
    details.chapterOrderIndex = Number(details.chapterOrderIndex);
    details.orderIndex = Number(details.orderIndex);
    adminAction(async () => {
      await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/lessons/${encodeURIComponent(lesson._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(details),
      });
      setEditingLessonId('');
    }, 'Lesson details updated.');
  };

  const deleteLesson = (lesson) => {
    if (!window.confirm(`Delete "${lesson.title}" from this course?`)) return;
    adminAction(
      () => requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/lessons/${encodeURIComponent(lesson._id)}`, { method: 'DELETE' }),
      'Lesson deleted.'
    );
  };

  const createAssignment = (event) => {
    event.preventDefault();
    if (!selectedCourseId) return;
    adminAction(async () => {
      await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...assignmentForm,
          maxScore: Number(assignmentForm.maxScore),
          passMark: Number(assignmentForm.passMark),
        }),
      });
      setAssignmentForm(emptyAssignment);
    }, 'Assignment added.');
  };

  const saveAssignmentDetails = (event, assignment) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = Object.fromEntries(form.entries());
    details.isRequired = form.get('isRequired') === 'on';
    details.isPublished = form.get('isPublished') === 'on';
    details.chapterOrderIndex = Number(details.chapterOrderIndex);
    details.orderIndex = Number(details.orderIndex);
    details.maxScore = Number(details.maxScore);
    details.passMark = Number(details.passMark);
    adminAction(async () => {
      await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/assignments/${encodeURIComponent(assignment._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(details),
      });
      setEditingAssignmentId('');
    }, 'Assignment details updated.');
  };

  const deleteAssignment = (assignment) => {
    if (!window.confirm(`Delete "${assignment.title}" and its submissions?`)) return;
    adminAction(
      () => requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourseId)}/assignments/${encodeURIComponent(assignment._id)}`, { method: 'DELETE' }),
      'Assignment and submissions deleted.'
    );
  };

  const gradeSubmission = (event, submission) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    adminAction(
      () => requestJson(`/api/system-admin/course-submissions/${encodeURIComponent(submission._id)}/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: Number(form.get('score')), feedback: form.get('feedback') }),
      }),
      'Submission graded.'
    );
  };

  const saveTemplate = (event) => {
    event.preventDefault();
    adminAction(
      () => requestJson('/api/system-admin/certificate-template', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(template),
      }),
      'Certificate template saved.'
    );
  };

  return (
    <section className="pc-panel">
      <style>{styles}</style>
      <div className="pc-heading">
        <div><h2>Independent learning courses</h2><p>Create public courses, grade assignments, and design the certificate learners receive after payment.</p></div>
        <button className="pc-refresh" onClick={() => { setLoading(true); void load(); }} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </div>
      <div className="pc-tabs">
        <button className={view === 'courses' ? 'active' : ''} onClick={() => setView('courses')}><BookOpen size={16} /> Courses</button>
        <button className={view === 'grading' ? 'active' : ''} onClick={() => setView('grading')}><ClipboardCheck size={16} /> Assignment grading <span>{submissions.filter((item) => item.status === 'submitted' || item.status === 'review').length}</span></button>
        <button className={view === 'template' ? 'active' : ''} onClick={() => setView('template')}><FileBadge2 size={16} /> Certificate template</button>
      </div>
      {error && <div className="pc-alert error">{error}</div>}
      {notice && <div className="pc-alert">{notice}</div>}
      {loading ? <div className="pc-empty">Loading course administration…</div> : null}

      {!loading && view === 'courses' && (
        <div className="pc-layout">
          <div className="pc-course-list">
            {courses.map((course) => (
              <button key={course._id} className={selectedCourseId === course._id ? 'selected' : ''} onClick={() => setSelectedCourseId(course._id)}>
                <b>{course.title}</b><span>{course.status} · {course.enrollmentCount} enrolled</span><small>KES {Number(course.certificateFee || 0).toLocaleString()} certificate fee</small>
              </button>
            ))}
            {!courses.length && <p>No courses yet. Create the first course below.</p>}
            <form className="pc-form" onSubmit={createCourse}>
              <h3><Plus size={16} /> Create a course</h3>
              <label>Course title<input value={courseForm.title} onChange={(event) => setCourseForm({ ...courseForm, title: event.target.value })} maxLength={200} required /></label>
              <label>Description<textarea value={courseForm.description} onChange={(event) => setCourseForm({ ...courseForm, description: event.target.value })} maxLength={5000} /></label>
              <div className="pc-two"><label>Category<input value={courseForm.category} onChange={(event) => setCourseForm({ ...courseForm, category: event.target.value })} maxLength={120} /></label><label>Level<input value={courseForm.level} onChange={(event) => setCourseForm({ ...courseForm, level: event.target.value })} maxLength={80} /></label></div>
              <label>Certificate fee (KES)<input type="number" min="1" max="150000" step="1" value={courseForm.certificateFee} onChange={(event) => setCourseForm({ ...courseForm, certificateFee: event.target.value })} required /></label>
              <button className="pc-primary" disabled={busy}>Create draft</button>
            </form>
          </div>

          <div className="pc-course-workspace">
            {!selectedCourse ? <div className="pc-empty">Select a course or create one to add materials.</div> : (
              <>
                <div className="pc-course-summary">
                  <div><span className={`pc-status ${selectedCourse.status}`}>{selectedCourse.status}</span><h3>{selectedCourse.title}</h3><p>{selectedCourse.description}</p><small>{selectedCourse.lessonCount} lessons · {selectedCourse.assignmentCount} assignments · {selectedCourse.enrollmentCount} learners</small></div>
                  <div className="pc-course-actions">
                    <form className="pc-fee-edit" onSubmit={saveCourseFee}>
                      <label>Certificate fee (KES)<input type="number" min="1" max="150000" step="1" value={feeEdit} onChange={(event) => setFeeEdits({ ...feeEdits, [selectedCourseId]: event.target.value })} required /></label>
                      <button className="pc-secondary" disabled={busy}>Update fee</button>
                    </form>
                    {selectedCourse.status !== 'published' && <button className="pc-primary" onClick={() => changeCourseStatus(selectedCourse, 'published')} disabled={busy}>Publish course</button>}
                    {selectedCourse.status === 'published' && <button className="pc-secondary" onClick={() => changeCourseStatus(selectedCourse, 'draft')} disabled={busy}>Unpublish</button>}
                  </div>
                </div>
                <div className="pc-content-columns">
                  <section className="pc-content-block">
                    <h3>Lessons and materials</h3>
                    {(selectedCourse.lessons || []).map((lesson, index) => (
                      <div key={lesson._id}>
                      <div className="pc-list-row"><span>{index + 1}.</span><div><b>{lesson.title}</b><small>Chapter {Number(lesson.chapterOrderIndex || 0) + 1}: {lesson.chapterTitle || 'Course introduction'}{lesson.subtopicTitle ? ` · ${lesson.subtopicTitle}` : ''} · {lesson.kind.toUpperCase()} · {lesson.completionQuestion ? 'completion check configured' : 'completion check required'}</small></div><button className="pc-edit-button" type="button" onClick={() => setEditingLessonId(editingLessonId === lesson._id ? '' : lesson._id)}>Edit details</button><button type="button" onClick={() => setQuizDraft({ lessonId: lesson._id, completionQuestion: lesson.completionQuestion || '' })}>{lesson.completionQuestion ? 'Edit check' : 'Add check'}</button><button type="button" onClick={() => deleteLesson(lesson)} aria-label="Delete lesson"><Trash2 size={15} /></button></div>
                      {editingLessonId === lesson._id && (
                        <form className="pc-form pc-edit-form" onSubmit={(event) => saveLessonDetails(event, lesson)}>
                          <h4>Edit lesson details</h4>
                          <label>Title<input name="title" defaultValue={lesson.title} maxLength={200} required /></label>
                          <label>Description<textarea name="description" defaultValue={lesson.description || ''} maxLength={2000} /></label>
                          <div className="pc-two"><label>Chapter title<input name="chapterTitle" defaultValue={lesson.chapterTitle || 'Course introduction'} maxLength={120} required /></label><label>Chapter order<input name="chapterOrderIndex" type="number" min="0" max="10000" step="1" defaultValue={lesson.chapterOrderIndex || 0} required /></label></div>
                          <div className="pc-two"><label>Subtopic title<input name="subtopicTitle" defaultValue={lesson.subtopicTitle || ''} maxLength={120} /></label><label>Material order<input name="orderIndex" type="number" min="0" max="10000" step="1" defaultValue={lesson.orderIndex || 0} required /></label></div>
                          <div className="pc-course-actions"><button className="pc-primary" disabled={busy}>Save details</button><button className="pc-secondary" type="button" onClick={() => setEditingLessonId('')}>Cancel</button></div>
                        </form>
                      )}
                        {quizDraft?.lessonId === lesson._id && (
                          <form className="pc-form pc-lesson-check-form" onSubmit={(event) => saveLessonCheck(event, lesson)}>
                            <label>Completion question<input name="completionQuestion" defaultValue={quizDraft.completionQuestion} maxLength={1000} required /></label>
                            <label>Expected answer (8-200 characters)<input name="completionAnswer" minLength="8" maxLength="200" required /></label>
                            <small>The answer is stored as a hash and never shown to learners. Update the course material so learners can find the answer.</small>
                            <button className="pc-primary" disabled={busy}>Save completion check</button>
                          </form>
                        )}
                      </div>
                    ))}
                    <form className="pc-form" onSubmit={createLesson}>
                      <h4>Add course material</h4>
                      <label>Title<input value={lessonForm.title} onChange={(event) => setLessonForm({ ...lessonForm, title: event.target.value })} maxLength={200} required /></label>
                      <label>Description<input value={lessonForm.description} onChange={(event) => setLessonForm({ ...lessonForm, description: event.target.value })} maxLength={2000} /></label>
                      <div className="pc-two"><label>Chapter title<input value={lessonForm.chapterTitle} onChange={(event) => setLessonForm({ ...lessonForm, chapterTitle: event.target.value })} maxLength={120} required /></label><label>Chapter order<input type="number" min="0" max="10000" step="1" value={lessonForm.chapterOrderIndex} onChange={(event) => setLessonForm({ ...lessonForm, chapterOrderIndex: event.target.value })} required /></label></div>
                      <div className="pc-two"><label>Subtopic title<input value={lessonForm.subtopicTitle} onChange={(event) => setLessonForm({ ...lessonForm, subtopicTitle: event.target.value })} maxLength={120} placeholder="Optional" /></label><label>Material order<input type="number" min="0" max="10000" step="1" value={lessonForm.orderIndex} onChange={(event) => setLessonForm({ ...lessonForm, orderIndex: event.target.value })} required /></label></div>
                      <label>Content type<select value={lessonForm.kind} onChange={(event) => setLessonForm({ ...lessonForm, kind: event.target.value, file: null })}><option value="pdf">PDF file</option><option value="image">Image</option><option value="video">Video file</option><option value="text">Text lesson</option><option value="link">HTTPS link</option></select></label>
                      {['pdf', 'image', 'video'].includes(lessonForm.kind) && <label>File<input type="file" accept={lessonForm.kind === 'pdf' ? '.pdf,application/pdf' : lessonForm.kind === 'image' ? '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp' : '.mp4,.webm,video/mp4,video/webm'} onChange={(event) => setLessonForm({ ...lessonForm, file: event.target.files?.[0] || null })} required /></label>}
                      {lessonForm.kind === 'text' && <label>Lesson content<textarea value={lessonForm.textContent} onChange={(event) => setLessonForm({ ...lessonForm, textContent: event.target.value })} maxLength={50000} required /></label>}
                      {lessonForm.kind === 'link' && <label>HTTPS URL<input type="url" value={lessonForm.externalUrl} onChange={(event) => setLessonForm({ ...lessonForm, externalUrl: event.target.value })} required /></label>}
                      <label>Completion question<input value={lessonForm.completionQuestion} onChange={(event) => setLessonForm({ ...lessonForm, completionQuestion: event.target.value })} maxLength={1000} required /></label>
                      <label>Expected answer (8-200 characters)<input value={lessonForm.completionAnswer} onChange={(event) => setLessonForm({ ...lessonForm, completionAnswer: event.target.value })} minLength={8} maxLength={200} required /></label>
                      <small>Add the answer to the course material so learners can complete the check after studying.</small>
                      <button className="pc-primary" disabled={busy}>Add lesson</button>
                    </form>
                  </section>
                  <section className="pc-content-block">
                    <h3>Assignments and grading scale</h3>
                    {(selectedCourse.assignments || []).map((assignment) => (
                      <div key={assignment._id}>
                        <div className="pc-list-row"><span><ClipboardCheck size={15} /></span><div><b>{assignment.title}</b><small>Chapter {Number(assignment.chapterOrderIndex || 0) + 1}: {assignment.chapterTitle || 'Course introduction'}{assignment.subtopicTitle ? ` · ${assignment.subtopicTitle}` : ''} · {assignment.isPublished ? 'Published' : 'Draft'} · {assignment.isRequired ? 'Required' : 'Optional'} · pass {assignment.passMark}/{assignment.maxScore}</small></div><button className="pc-edit-button" type="button" onClick={() => setEditingAssignmentId(editingAssignmentId === assignment._id ? '' : assignment._id)}>Edit details</button><button type="button" onClick={() => deleteAssignment(assignment)} aria-label="Delete assignment"><Trash2 size={15} /></button></div>
                        {editingAssignmentId === assignment._id && (
                          <form className="pc-form pc-edit-form" onSubmit={(event) => saveAssignmentDetails(event, assignment)}>
                            <h4>Edit task details</h4>
                            <label>Title<input name="title" defaultValue={assignment.title} maxLength={200} required /></label>
                            <label>Instructions<textarea name="instructions" defaultValue={assignment.instructions || ''} maxLength={10000} /></label>
                            <label>Marking criteria<textarea name="gradingCriteria" defaultValue={assignment.gradingCriteria || ''} maxLength={5000} /></label>
                            <div className="pc-two"><label>Chapter title<input name="chapterTitle" defaultValue={assignment.chapterTitle || 'Course introduction'} maxLength={120} required /></label><label>Chapter order<input name="chapterOrderIndex" type="number" min="0" max="10000" step="1" defaultValue={assignment.chapterOrderIndex || 0} required /></label></div>
                            <div className="pc-two"><label>Subtopic title<input name="subtopicTitle" defaultValue={assignment.subtopicTitle || ''} maxLength={120} /></label><label>Task order<input name="orderIndex" type="number" min="0" max="10000" step="1" defaultValue={assignment.orderIndex || 0} required /></label></div>
                            <div className="pc-two"><label>Maximum score<input name="maxScore" type="number" min="1" max="100000" step="1" defaultValue={assignment.maxScore} required /></label><label>Pass mark<input name="passMark" type="number" min="0" max="100000" step="1" defaultValue={assignment.passMark} required /></label></div>
                            <label className="pc-check"><input name="isRequired" type="checkbox" defaultChecked={assignment.isRequired} /> Required for course certificate</label>
                            <label className="pc-check"><input name="isPublished" type="checkbox" defaultChecked={assignment.isPublished} /> Published and visible to learners</label>
                            <div className="pc-course-actions"><button className="pc-primary" disabled={busy}>Save details</button><button className="pc-secondary" type="button" onClick={() => setEditingAssignmentId('')}>Cancel</button></div>
                          </form>
                        )}
                      </div>
                    ))}
                    <form className="pc-form" onSubmit={createAssignment}>
                      <h4>Add an auto-marked task</h4>
                      <label>Title<input value={assignmentForm.title} onChange={(event) => setAssignmentForm({ ...assignmentForm, title: event.target.value })} maxLength={200} required /></label>
                      <label>Instructions<textarea value={assignmentForm.instructions} onChange={(event) => setAssignmentForm({ ...assignmentForm, instructions: event.target.value })} maxLength={10000} /></label>
                      <label>Marking criteria<textarea value={assignmentForm.gradingCriteria} onChange={(event) => setAssignmentForm({ ...assignmentForm, gradingCriteria: event.target.value })} maxLength={5000} placeholder="Explain what a correct answer must include; used by the instant AI marker." /></label>
                      <div className="pc-two"><label>Chapter title<input value={assignmentForm.chapterTitle} onChange={(event) => setAssignmentForm({ ...assignmentForm, chapterTitle: event.target.value })} maxLength={120} required /></label><label>Chapter order<input type="number" min="0" max="10000" step="1" value={assignmentForm.chapterOrderIndex} onChange={(event) => setAssignmentForm({ ...assignmentForm, chapterOrderIndex: event.target.value })} required /></label></div>
                      <div className="pc-two"><label>Subtopic title<input value={assignmentForm.subtopicTitle} onChange={(event) => setAssignmentForm({ ...assignmentForm, subtopicTitle: event.target.value })} maxLength={120} placeholder="Optional" /></label><label>Task order<input type="number" min="0" max="10000" step="1" value={assignmentForm.orderIndex} onChange={(event) => setAssignmentForm({ ...assignmentForm, orderIndex: event.target.value })} required /></label></div>
                      <div className="pc-two"><label>Maximum score<input type="number" min="1" max="100000" step="1" value={assignmentForm.maxScore} onChange={(event) => setAssignmentForm({ ...assignmentForm, maxScore: event.target.value })} required /></label><label>Pass mark<input type="number" min="0" max={Number(assignmentForm.maxScore) || undefined} step="1" value={assignmentForm.passMark} onChange={(event) => setAssignmentForm({ ...assignmentForm, passMark: event.target.value })} required /></label></div>
                      <label className="pc-check"><input type="checkbox" checked={assignmentForm.isRequired} onChange={(event) => setAssignmentForm({ ...assignmentForm, isRequired: event.target.checked })} /> Required for course certificate</label>
                      <label className="pc-check"><input type="checkbox" checked={assignmentForm.isPublished} onChange={(event) => setAssignmentForm({ ...assignmentForm, isPublished: event.target.checked })} /> Publish assignment to learners</label>
                      <button className="pc-primary" disabled={busy}>Add assignment</button>
                    </form>
                  </section>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {!loading && view === 'grading' && (
        <>
        <div className="pc-grading-filters">
          <label>Status
            <select value={submissionStatusFilter} onChange={(event) => setSubmissionStatusFilter(event.target.value)}>
              <option value="all">All submissions</option>
              <option value="needs-review">Needs review</option>
              <option value="graded">Graded</option>
            </select>
          </label>
          <label>Course
            <select value={submissionCourseFilter} onChange={(event) => setSubmissionCourseFilter(event.target.value)}>
              <option value="all">All courses</option>
              {courses.map((course) => <option value={course._id} key={course._id}>{course.title}</option>)}
            </select>
          </label>
          <label>Learner, assignment, or answer
            <input value={submissionSearch} onChange={(event) => setSubmissionSearch(event.target.value)} placeholder="Search submissions" />
          </label>
        </div>
        <div className="pc-grading-list">
          {visibleSubmissions.map((submission) => (
            <form className="pc-submission" key={submission._id} onSubmit={(event) => gradeSubmission(event, submission)}>
              <div><span className={`pc-status ${submission.status}`}>{submission.status === 'review' ? 'Needs review' : submission.status}</span> {submission.gradingMethod === 'ai' && <span className="pc-status graded">AI graded</span>}<h3>{submission.assignmentId?.title || 'Assignment'}</h3><p>{submission.courseId?.title} · {submission.learnerId?.name} ({submission.learnerId?.email})</p><p>{submission.assignmentId?.chapterTitle || 'Course introduction'}{submission.assignmentId?.subtopicTitle ? ` · ${submission.assignmentId.subtopicTitle}` : ''}</p><blockquote>{submission.answer}</blockquote>{submission.feedback && <p className="pc-feedback">{submission.feedback}</p>}</div>
              <div className="pc-grade-inputs"><label>Score / {submission.assignmentId?.maxScore}<input name="score" type="number" min="0" max={submission.assignmentId?.maxScore} step="1" defaultValue={submission.score ?? ''} required /></label><label>Feedback<textarea name="feedback" defaultValue={submission.feedback || ''} maxLength={5000} /></label><button className="pc-primary" disabled={busy}>Save grade (pass: {submission.assignmentId?.passMark})</button></div>
            </form>
          ))}
          {!visibleSubmissions.length && <div className="pc-empty">{submissions.length ? 'No submissions match these filters.' : 'No learner submissions yet.'}</div>}
        </div>
        </>
      )}

      {!loading && view === 'template' && (
        <form className="pc-template" onSubmit={saveTemplate}>
          <div><h3>Certificate design</h3><p>Changes apply to certificates issued after the template is saved. Each certificate snapshots the template at issuance.</p></div>
          <label>Certificate heading<input value={template.titleText} onChange={(event) => setTemplate({ ...template, titleText: event.target.value })} maxLength={160} /></label>
          <label>Certificate statement<textarea value={template.bodyText} onChange={(event) => setTemplate({ ...template, bodyText: event.target.value })} maxLength={1000} /><small>Use {'{learnerName}'} and {'{courseTitle}'} for personalized text.</small></label>
          <label>Issuer name<input value={template.issuerName} onChange={(event) => setTemplate({ ...template, issuerName: event.target.value })} maxLength={160} /></label>
          <label>Logo image HTTPS URL<input type="url" value={template.logoUrl} onChange={(event) => setTemplate({ ...template, logoUrl: event.target.value })} placeholder="https://example.org/logo.png" /></label>
          <div className="pc-two"><label>Primary color<input type="color" value={template.primaryColor} onChange={(event) => setTemplate({ ...template, primaryColor: event.target.value })} /></label><label>Accent color<input type="color" value={template.accentColor} onChange={(event) => setTemplate({ ...template, accentColor: event.target.value })} /></label></div>
          <button className="pc-primary" disabled={busy}><Save size={16} /> Save certificate design</button>
        </form>
      )}
    </section>
  );
}

const styles = `
.pc-grading-filters{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(180px,1fr) minmax(220px,1.4fr);gap:10px;margin-bottom:12px}.pc-grading-filters label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.pc-grading-filters input,.pc-grading-filters select{width:100%;box-sizing:border-box;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;font:inherit;font-size:12px;color:#27372c}
@media(max-width:600px){.pc-grading-filters{grid-template-columns:1fr}}
.pc-panel{background:#fff;border:1px solid #e1e8e2;border-radius:16px;padding:22px;margin-top:18px;color:#24342a}.pc-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:15px}.pc-heading h2{margin:0 0 6px;font-size:20px}.pc-heading p{margin:0;color:#6b786d;font-size:13px}.pc-refresh,.pc-secondary{display:inline-flex;align-items:center;gap:7px;border:1px solid #d5e0d7;background:#fff;border-radius:8px;color:#315d3d;padding:9px 12px;cursor:pointer;font:inherit}.pc-tabs{display:flex;gap:7px;border-bottom:1px solid #e7ece8;margin:18px 0}.pc-tabs button{display:flex;align-items:center;gap:7px;border:0;border-bottom:2px solid transparent;background:transparent;padding:11px 9px;color:#6b786d;cursor:pointer;font:inherit;font-size:12px}.pc-tabs button.active{border-color:#277345;color:#23663e;font-weight:750}.pc-tabs button span{background:#edf4ee;border-radius:20px;padding:2px 6px}.pc-alert{padding:10px 12px;margin:12px 0;background:#eaf5ed;color:#24683b;border-radius:8px;font-size:13px}.pc-alert.error{background:#fff0ed;color:#a23a2b}.pc-layout{display:grid;grid-template-columns:minmax(230px,300px) 1fr;gap:18px}.pc-course-list{display:grid;align-content:start;gap:8px}.pc-course-list>button{text-align:left;border:1px solid #e5ebe6;border-radius:9px;padding:11px;background:#fff;cursor:pointer;color:#34433a}.pc-course-list>button.selected{border-color:#5a9a6d;background:#f4faf5}.pc-course-list>button b,.pc-course-list>button span,.pc-course-list>button small{display:block}.pc-course-list>button span,.pc-course-list>button small{font-size:10px;color:#77827a;margin-top:4px}.pc-form,.pc-template{display:grid;gap:10px;border:1px solid #e3eae4;border-radius:11px;background:#fafcfb;padding:14px}.pc-form h3,.pc-form h4{display:flex;align-items:center;gap:5px;margin:2px 0 4px;font-size:14px}.pc-form label,.pc-template label,.pc-grade-inputs label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.pc-form input,.pc-form textarea,.pc-form select,.pc-template input,.pc-template textarea,.pc-grade-inputs input,.pc-grade-inputs textarea{width:100%;box-sizing:border-box;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;font:inherit;font-size:12px;color:#27372c}.pc-form textarea,.pc-template textarea,.pc-grade-inputs textarea{min-height:75px;resize:vertical}.pc-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.pc-check{display:flex!important;align-items:center;gap:8px!important}.pc-check input{width:auto}.pc-primary{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:8px;background:#17653e;color:white;padding:10px 13px;font:inherit;font-size:12px;font-weight:750;cursor:pointer}.pc-primary:disabled,.pc-refresh:disabled{opacity:.55;cursor:not-allowed}.pc-course-workspace{min-width:0}.pc-course-summary{display:flex;justify-content:space-between;gap:15px;align-items:flex-start;border:1px solid #e5ebe6;border-radius:11px;padding:16px;margin-bottom:14px}.pc-course-summary h3{margin:7px 0}.pc-course-summary p{margin:0 0 8px;color:#6b786d;font-size:12px}.pc-course-summary small{color:#7a867d}.pc-course-actions{display:flex;gap:8px;flex-shrink:0}.pc-status{display:inline-flex;text-transform:capitalize;background:#edf1ee;color:#617066;padding:4px 7px;border-radius:20px;font-size:9px;font-weight:800}.pc-status.published,.pc-status.graded{background:#e6f4ea;color:#237342}.pc-status.submitted{background:#fff4df;color:#8c6312}.pc-content-columns{display:grid;grid-template-columns:1fr 1fr;gap:14px}.pc-content-block{border:1px solid #e5ebe6;border-radius:11px;padding:14px;min-width:0}.pc-content-block h3{font-size:14px;margin:0 0 10px}.pc-list-row{display:flex;align-items:center;gap:9px;padding:9px 2px;border-bottom:1px solid #eef1ef;font-size:11px}.pc-list-row>span{color:#68806d}.pc-list-row>div{flex:1;min-width:0}.pc-list-row b,.pc-list-row small{display:block;overflow-wrap:anywhere}.pc-list-row small{color:#758178;margin-top:3px;font-size:9px}.pc-list-row>button{border:0;background:transparent;color:#9b493c;cursor:pointer}.pc-list-row>button.pc-edit-button{color:#315d3d;white-space:nowrap;font-size:10px}.pc-content-block .pc-form{margin-top:14px}.pc-edit-form{margin:8px 0 12px}.pc-edit-form .pc-course-actions{justify-content:flex-start}.pc-grading-list{display:grid;gap:12px}.pc-submission{display:grid;grid-template-columns:1.2fr .8fr;gap:16px;padding:15px;border:1px solid #e3eae4;border-radius:10px}.pc-submission h3{margin:8px 0 3px;font-size:15px}.pc-submission p,.pc-submission blockquote{font-size:12px;color:#67756b}.pc-submission blockquote{white-space:pre-wrap;background:#f7faf7;padding:12px;border-radius:8px;margin:10px 0}.pc-grade-inputs{display:grid;gap:9px;align-content:start}.pc-template{max-width:680px}.pc-template>div h3{margin:2px 0}.pc-template>div p,.pc-template small{font-size:12px;color:#6b786d}.pc-template input[type=color]{height:38px;padding:3px}.pc-empty{padding:24px;color:#718075;text-align:center}.pc-course-list>p{font-size:12px;color:#718075}
@media(max-width:920px){.pc-layout,.pc-content-columns{grid-template-columns:1fr}.pc-course-list{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.pc-course-list>.pc-form{grid-column:1/-1}.pc-submission{grid-template-columns:1fr}}@media(max-width:600px){.pc-panel{padding:14px}.pc-heading{align-items:flex-start}.pc-heading h2{font-size:17px}.pc-tabs{overflow:auto}.pc-tabs button{white-space:nowrap}.pc-two{grid-template-columns:1fr}}
`;
