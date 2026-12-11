import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, BookOpen, CheckCircle2, ClipboardCheck, FileBadge2, Plus, RefreshCw, Save, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import CourseGenerationWizard from './CourseGenerationWizard';
import PlatformCourseAnalytics from './PlatformCourseAnalytics';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

const emptyCourse = { title: '', description: '', thumbnailUrl: '', category: '', level: 'Beginner', certificateFee: '' };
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
  answerKey: '',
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

function getCourseChapters(course) {
  const chapters = new Map();
  [...(course?.lessons || []), ...(course?.assignments || [])].forEach((item) => {
    const orderIndex = Math.max(0, Number(item.chapterOrderIndex) || 0);
    if (!chapters.has(orderIndex)) {
      chapters.set(orderIndex, item.chapterTitle || 'Course introduction');
    }
  });
  return Array.from(chapters, ([orderIndex, title]) => ({ orderIndex, title }))
    .sort((left, right) => left.orderIndex - right.orderIndex);
}

function getNextChapterOrder(course) {
  const chapters = getCourseChapters(course);
  return chapters.length ? Math.max(...chapters.map((chapter) => chapter.orderIndex)) + 1 : 0;
}

function getNextItemOrder(items, chapterOrderIndex) {
  const matchingItems = (items || []).filter(
    (item) => Number(item.chapterOrderIndex || 0) === Number(chapterOrderIndex)
  );
  return matchingItems.length
    ? Math.max(...matchingItems.map((item) => Number(item.orderIndex) || 0)) + 1
    : 0;
}

function createLessonDraft(course) {
  const chapters = getCourseChapters(course);
  const chapter = chapters[chapters.length - 1] || { title: 'Course introduction', orderIndex: 0 };
  return {
    ...emptyLesson,
    chapterTitle: chapter.title,
    chapterOrderIndex: String(chapter.orderIndex),
    orderIndex: String(getNextItemOrder(course?.lessons, chapter.orderIndex)),
  };
}

function createAssignmentDraft(course) {
  const chapters = getCourseChapters(course);
  const chapter = chapters[chapters.length - 1] || { title: 'Course introduction', orderIndex: 0 };
  return {
    ...emptyAssignment,
    chapterTitle: chapter.title,
    chapterOrderIndex: String(chapter.orderIndex),
    orderIndex: String(getNextItemOrder(course?.assignments, chapter.orderIndex)),
  };
}

export default function PlatformCoursesPanel() {
  const [view, setView] = useState('analytics');
  const [courses, setCourses] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState('all');
  const [submissionCourseFilter, setSubmissionCourseFilter] = useState('all');
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [template, setTemplate] = useState(emptyTemplate);
  const [courseForm, setCourseForm] = useState(emptyCourse);
  const [courseThumbnailFile, setCourseThumbnailFile] = useState(null);
  const [courseThumbnailInputKey, setCourseThumbnailInputKey] = useState(0);
  const [taxonomyOptions, setTaxonomyOptions] = useState([]);
  const [taxonomyModalOpen, setTaxonomyModalOpen] = useState(false);
  const [taxonomyType, setTaxonomyType] = useState('category');
  const [taxonomyValue, setTaxonomyValue] = useState('');
  const [taxonomyModalError, setTaxonomyModalError] = useState('');
  const [taxonomyBusy, setTaxonomyBusy] = useState('');
  const taxonomyCreatedCallbackRef = useRef(null);
  const [thumbnailEdit, setThumbnailEdit] = useState('');
  const [thumbnailEditFile, setThumbnailEditFile] = useState(null);
  const [thumbnailEditInputKey, setThumbnailEditInputKey] = useState(0);
  const [feeEdits, setFeeEdits] = useState({});
  const [lessonForm, setLessonForm] = useState(emptyLesson);
  const [lessonFileInputKey, setLessonFileInputKey] = useState(0);
  const [editingLessonId, setEditingLessonId] = useState('');
  const [quizDraft, setQuizDraft] = useState(null);
  const [assignmentForm, setAssignmentForm] = useState(emptyAssignment);
  const [editingAssignmentId, setEditingAssignmentId] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [showCourseGenerator, setShowCourseGenerator] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selectedCourseIdRef = useRef('');
  const buildCourseIdRef = useRef('');
  const materialFormRef = useRef(null);
  const taxonomyModalRef = useRef(null);
  const taxonomyInputRef = useRef(null);

  const selectCourse = useCallback((course) => {
    selectedCourseIdRef.current = course._id;
    setSelectedCourseId(course._id);
    setThumbnailEdit(course.thumbnailUrl || '');
    setThumbnailEditFile(null);
    setThumbnailEditInputKey((key) => key + 1);
    setLessonForm(createLessonDraft(course));
    setAssignmentForm(createAssignmentDraft(course));
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const [courseData, submissionData, templateData, taxonomyData] = await Promise.all([
        requestJson('/api/system-admin/courses'),
        requestJson('/api/system-admin/course-submissions'),
        requestJson('/api/system-admin/certificate-template'),
        requestJson('/api/system-admin/course-taxonomy-options'),
      ]);
      const availableCourses = courseData.courses || [];
      setCourses(availableCourses);
      setSubmissions(submissionData.submissions || []);
      setTemplate({ ...emptyTemplate, ...(templateData.template || {}) });
      if (!Array.isArray(taxonomyData.options)) {
        throw new Error('The course options service returned an invalid response.');
      }
      setTaxonomyOptions(taxonomyData.options || []);
      const preferredCourse = availableCourses.find((course) => course._id === selectedCourseIdRef.current) || availableCourses[0];
      if (preferredCourse && preferredCourse._id !== selectedCourseIdRef.current) {
        selectCourse(preferredCourse);
      } else if (!preferredCourse) {
        selectedCourseIdRef.current = '';
        setSelectedCourseId('');
      }
      return availableCourses;
    } catch (loadError) {
      setError(loadError.message);
      return [];
    } finally {
      setLoading(false);
    }
  }, [selectCourse]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  useEffect(() => {
    if (!taxonomyModalOpen) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscapeAndTrapFocus = (event) => {
      if (event.key === 'Escape') {
        taxonomyCreatedCallbackRef.current = null;
        setTaxonomyModalOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...(taxonomyModalRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
      ) || [])];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    taxonomyInputRef.current?.focus();
    window.addEventListener('keydown', closeOnEscapeAndTrapFocus);
    return () => {
      window.removeEventListener('keydown', closeOnEscapeAndTrapFocus);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [taxonomyModalOpen]);

  useEffect(() => {
    const buildCourseId = buildCourseIdRef.current;
    if (!buildCourseId || loading || selectedCourseId !== buildCourseId ||
        !courses.some((course) => course._id === buildCourseId)) return;
    materialFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    buildCourseIdRef.current = '';
  }, [courses, loading, selectedCourseId]);

  const selectedCourse = courses.find((course) => course._id === selectedCourseId);
  const activeTaxonomyOptions = useMemo(() => ({
    category: taxonomyOptions.filter((option) => option.type === 'category' && option.isActive),
    level: taxonomyOptions.filter((option) => option.type === 'level' && option.isActive),
  }), [taxonomyOptions]);
  const courseChapters = useMemo(() => getCourseChapters(selectedCourse), [selectedCourse]);
  const feeEdit = feeEdits[selectedCourseId] ?? String(selectedCourse?.certificateFee || '');
  const publishedLessons = (selectedCourse?.lessons || []).filter((lesson) => lesson.isPublished !== false);
  const hasPublishedLessons = publishedLessons.length > 0;
  const hasCompletionChecks = hasPublishedLessons && publishedLessons.every((lesson) => Boolean(lesson.completionQuestion));
  const hasValidCertificateFee = Number.isSafeInteger(Number(selectedCourse?.certificateFee)) &&
    Number(selectedCourse?.certificateFee) >= 1 && Number(selectedCourse?.certificateFee) <= 150000;
  const readyToPublish = Boolean(selectedCourse?.title && hasValidCertificateFee && hasPublishedLessons && hasCompletionChecks);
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
  const addTaxonomyOption = async (event) => {
    event.preventDefault();
    setTaxonomyBusy('create');
    setTaxonomyModalError('');
    try {
      const result = await requestJson('/api/system-admin/course-taxonomy-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: taxonomyType, value: taxonomyValue }),
      });
      setTaxonomyOptions((current) => [...current, result.option].sort((left, right) => (
        left.type.localeCompare(right.type) || left.value.localeCompare(right.value)
      )));
      setTaxonomyValue('');
      if (taxonomyCreatedCallbackRef.current) {
        taxonomyCreatedCallbackRef.current(result.option);
        taxonomyCreatedCallbackRef.current = null;
        setTaxonomyModalOpen(false);
      }
    } catch (optionError) {
      setTaxonomyModalError(optionError.message);
    } finally {
      setTaxonomyBusy('');
    }
  };
  const toggleTaxonomyOption = async (option) => {
    setTaxonomyBusy(option._id);
    setTaxonomyModalError('');
    try {
      const result = await requestJson(
        `/api/system-admin/course-taxonomy-options/${encodeURIComponent(option._id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: !option.isActive }),
        }
      );
      setTaxonomyOptions((current) => current.map((item) => (
        item._id === result.option._id ? result.option : item
      )));
      if (result.option.isActive && taxonomyCreatedCallbackRef.current) {
        taxonomyCreatedCallbackRef.current(result.option);
        taxonomyCreatedCallbackRef.current = null;
        setTaxonomyModalOpen(false);
      }
    } catch (optionError) {
      setTaxonomyModalError(optionError.message);
    } finally {
      setTaxonomyBusy('');
    }
  };
  const openTaxonomyManager = (type, onCreated, initialValue = '') => {
    taxonomyCreatedCallbackRef.current = onCreated || null;
    setTaxonomyType(type);
    setTaxonomyValue(initialValue);
    setTaxonomyModalError('');
    setTaxonomyModalOpen(true);
  };
  const updateLessonChapter = (title) => {
    const chapter = courseChapters.find((item) => item.title.toLowerCase() === title.trim().toLowerCase());
    const chapterOrderIndex = chapter ? chapter.orderIndex : getNextChapterOrder(selectedCourse);
    setLessonForm((current) => ({
      ...current,
      chapterTitle: title,
      chapterOrderIndex: String(chapterOrderIndex),
      orderIndex: String(getNextItemOrder(selectedCourse?.lessons, chapterOrderIndex)),
    }));
  };
  const updateAssignmentChapter = (title) => {
    const chapter = courseChapters.find((item) => item.title.toLowerCase() === title.trim().toLowerCase());
    const chapterOrderIndex = chapter ? chapter.orderIndex : getNextChapterOrder(selectedCourse);
    setAssignmentForm((current) => ({
      ...current,
      chapterTitle: title,
      chapterOrderIndex: String(chapterOrderIndex),
      orderIndex: String(getNextItemOrder(selectedCourse?.assignments, chapterOrderIndex)),
    }));
  };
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
      let body;
      let options;
      if (courseThumbnailFile) {
        body = new FormData();
        Object.entries(courseForm).forEach(([key, value]) => body.append(key, value));
        body.append('thumbnail', courseThumbnailFile);
        body.set('certificateFee', String(Number(courseForm.certificateFee)));
        options = { method: 'POST', body };
      } else {
        body = { ...courseForm, certificateFee: Number(courseForm.certificateFee) };
        options = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
      }
      const result = await requestJson('/api/system-admin/courses', {
        ...options,
      });
      if (!result.course?._id) throw new Error('Course was created but could not be opened. Refresh and select it from the list.');
      selectCourse(result.course);
      buildCourseIdRef.current = result.course._id;
      setCourseForm(emptyCourse);
      setCourseThumbnailFile(null);
      setCourseThumbnailInputKey((key) => key + 1);
    }, 'Course created as a draft.');
  };

  const handleCourseGenerationCommitted = async (courseId) => {
    setShowCourseGenerator(false);
    setView('courses');
    const availableCourses = await load();
    const committedCourse = availableCourses.find((course) => course._id === courseId);
    if (committedCourse) selectCourse(committedCourse);
    setNotice('AI-generated course saved as a draft. Review it before publishing.');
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

  const saveCourseThumbnail = (event) => {
    event.preventDefault();
    if (!selectedCourse) return;
    adminAction(
      async () => {
        let options;
        if (thumbnailEditFile) {
          const body = new FormData();
          body.append('thumbnail', thumbnailEditFile);
          options = { method: 'PATCH', body };
        } else {
          options = {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ thumbnailUrl: thumbnailEdit }),
          };
        }
        const result = await requestJson(`/api/system-admin/courses/${encodeURIComponent(selectedCourse._id)}`, options);
        setThumbnailEdit(result.course.thumbnailUrl || '');
        setThumbnailEditFile(null);
        setThumbnailEditInputKey((key) => key + 1);
      },
      'Course thumbnail updated.'
    );
  };

  const createLesson = (event) => {
    event.preventDefault();
    if (!selectedCourseId) return;
    const addAnother = event.nativeEvent.submitter?.value === 'another';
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
      const chapterOrderIndex = Number(lessonForm.chapterOrderIndex);
      const nextOrder = Math.max(
        getNextItemOrder(selectedCourse?.lessons, chapterOrderIndex),
        Number(lessonForm.orderIndex) + 1
      );
      setLessonForm({
        ...emptyLesson,
        chapterTitle: lessonForm.chapterTitle,
        chapterOrderIndex: String(chapterOrderIndex),
        subtopicTitle: lessonForm.subtopicTitle,
        orderIndex: String(nextOrder),
      });
      setLessonFileInputKey((key) => key + 1);
    }, addAnother ? 'Material added. Add the next item to the same chapter.' : 'Material added.');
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
      const chapterOrderIndex = Number(assignmentForm.chapterOrderIndex);
      const nextOrder = Math.max(
        getNextItemOrder(selectedCourse?.assignments, chapterOrderIndex),
        Number(assignmentForm.orderIndex) + 1
      );
      setAssignmentForm({
        ...emptyAssignment,
        chapterTitle: assignmentForm.chapterTitle,
        chapterOrderIndex: String(chapterOrderIndex),
        subtopicTitle: assignmentForm.subtopicTitle,
        orderIndex: String(nextOrder),
      });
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
        <div className="pc-heading-actions">
          {view === 'courses' && !showCourseGenerator && <button className="pc-primary" onClick={() => { setError(''); setNotice(''); setShowCourseGenerator(true); }}><Sparkles size={15} /> Build course with AI</button>}
          {!showCourseGenerator && <button className="pc-refresh" onClick={() => { setLoading(true); void load(); }} disabled={loading}><RefreshCw size={15} /> Refresh</button>}
        </div>
      </div>
      {!showCourseGenerator && <div className="pc-tabs">
        <button className={view === 'courses' ? 'active' : ''} onClick={() => setView('courses')}><BookOpen size={16} /> Courses</button>
        <button className={view === 'analytics' ? 'active' : ''} onClick={() => setView('analytics')}><Activity size={16} /> Analytics</button>
        <button className={view === 'grading' ? 'active' : ''} onClick={() => setView('grading')}><ClipboardCheck size={16} /> Assignment grading <span>{submissions.filter((item) => item.status === 'submitted' || item.status === 'review').length}</span></button>
        <button className={view === 'template' ? 'active' : ''} onClick={() => setView('template')}><FileBadge2 size={16} /> Certificate template</button>
      </div>}
      {error && <div className="pc-alert error">{error}</div>}
      {notice && <div className="pc-alert">{notice}</div>}
      {!showCourseGenerator && !loading && view === 'analytics' && <PlatformCourseAnalytics courses={courses} />}
      {showCourseGenerator && view === 'courses' && <CourseGenerationWizard
        onClose={() => setShowCourseGenerator(false)}
        onCommitted={handleCourseGenerationCommitted}
        taxonomyOptions={taxonomyOptions}
        onManageTaxonomy={openTaxonomyManager}
      />}
      {!showCourseGenerator && loading ? <div className="pc-empty">Loading course administration…</div> : null}

      {!showCourseGenerator && !loading && view === 'courses' && (
        <div className="pc-layout">
          <div className="pc-course-list">
            {courses.map((course) => (
              <button key={course._id} className={selectedCourseId === course._id ? 'selected' : ''} onClick={() => selectCourse(course)}>
                <b>{course.title}</b><span>{course.status} · {course.enrollmentCount} enrolled</span><small>KES {Number(course.certificateFee || 0).toLocaleString()} certificate fee</small>
              </button>
            ))}
            {!courses.length && <p>No courses yet. Create the first course below.</p>}
            <form className="pc-form" onSubmit={createCourse}>
              <h3><Plus size={16} /> Create a course</h3>
              <label>Course title<input value={courseForm.title} onChange={(event) => setCourseForm({ ...courseForm, title: event.target.value })} maxLength={200} required /></label>
              <label>Description<textarea value={courseForm.description} onChange={(event) => setCourseForm({ ...courseForm, description: event.target.value })} maxLength={5000} /></label>
              <label>Course thumbnail image URL (optional)<input type="url" value={courseForm.thumbnailUrl} onChange={(event) => { setCourseThumbnailFile(null); setCourseThumbnailInputKey((key) => key + 1); setCourseForm({ ...courseForm, thumbnailUrl: event.target.value }); }} maxLength={2048} placeholder="https://…" /><small>Use a public HTTPS image URL, or choose an image file below.</small></label>
              <label>Upload thumbnail from this device<input key={courseThumbnailInputKey} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
                  setError('Choose a PNG, JPEG, or WebP image no larger than 5 MB.');
                  setCourseThumbnailFile(null);
                  setCourseThumbnailInputKey((key) => key + 1);
                  return;
                }
                setError('');
                setCourseThumbnailFile(file);
                setCourseForm((current) => ({ ...current, thumbnailUrl: '' }));
              }} /><small>PNG, JPEG, or WebP · maximum 5 MB</small></label>
              {courseThumbnailFile && <div className="pc-selected-thumbnail"><span>Selected image: {courseThumbnailFile.name}</span><button type="button" className="pc-secondary" onClick={() => { setCourseThumbnailFile(null); setCourseThumbnailInputKey((key) => key + 1); }}>Remove image</button></div>}
              {courseForm.thumbnailUrl && <img className="pc-thumbnail-preview" src={courseForm.thumbnailUrl} alt="Course thumbnail preview" referrerPolicy="no-referrer" />}
              <div className="pc-two">
                <div className="pc-taxonomy-field">
                  <label htmlFor="pc-course-category">Category<select id="pc-course-category" value={courseForm.category} onChange={(event) => setCourseForm({ ...courseForm, category: event.target.value })}><option value="">Uncategorized</option>{activeTaxonomyOptions.category.map((option) => <option key={option._id} value={option.value}>{option.value}</option>)}</select></label>
                  <button type="button" className="pc-manage-options" onClick={() => openTaxonomyManager('category')}><Settings2 size={13} /> Manage</button>
                </div>
                <div className="pc-taxonomy-field">
                  <label htmlFor="pc-course-level">Level<select id="pc-course-level" value={courseForm.level} onChange={(event) => setCourseForm({ ...courseForm, level: event.target.value })} required>{activeTaxonomyOptions.level.map((option) => <option key={option._id} value={option.value}>{option.value}</option>)}</select></label>
                  <button type="button" className="pc-manage-options" onClick={() => openTaxonomyManager('level')}><Settings2 size={13} /> Manage</button>
                </div>
              </div>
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
                <form className="pc-form pc-thumbnail-edit" onSubmit={saveCourseThumbnail}>
                  <label>Course thumbnail image URL
                    <input type="url" value={thumbnailEdit} onChange={(event) => { setThumbnailEditFile(null); setThumbnailEditInputKey((key) => key + 1); setThumbnailEdit(event.target.value); }} maxLength={2048} placeholder="https://…" />
                    <small>Leave blank to remove the thumbnail, or replace it with an image from your device.</small>
                  </label>
                  <label>Choose a replacement image<input key={thumbnailEditInputKey} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
                      setError('Choose a PNG, JPEG, or WebP image no larger than 5 MB.');
                      setThumbnailEditFile(null);
                      setThumbnailEditInputKey((key) => key + 1);
                      return;
                    }
                    setError('');
                    setThumbnailEditFile(file);
                  }} /><small>PNG, JPEG, or WebP · maximum 5 MB. Saving replaces the current thumbnail.</small></label>
                  {thumbnailEditFile && <div className="pc-selected-thumbnail"><span>Selected replacement: {thumbnailEditFile.name}</span><button type="button" className="pc-secondary" onClick={() => { setThumbnailEditFile(null); setThumbnailEditInputKey((key) => key + 1); }}>Remove image</button></div>}
                  <button className="pc-secondary" disabled={busy}>Save thumbnail</button>
                  {!thumbnailEditFile && thumbnailEdit && <img className="pc-thumbnail-preview" src={thumbnailEdit} alt="Course thumbnail preview" referrerPolicy="no-referrer" />}
                </form>
                {selectedCourse.status !== 'published' && (
                  <div className="pc-readiness" aria-live="polite">
                    <div className="pc-readiness-heading">
                      <div><h4>Publishing checklist</h4><p>Confirm the essentials before making this course available to learners.</p></div>
                      <span className={`pc-readiness-status ${readyToPublish ? 'ready' : ''}`}>{readyToPublish ? 'Ready to publish' : 'More to do'}</span>
                    </div>
                    <ul>
                      <li className={selectedCourse.title && hasValidCertificateFee ? 'complete' : ''}><CheckCircle2 size={16} /> Course title and certificate fee are set</li>
                      <li className={hasPublishedLessons ? 'complete' : ''}><CheckCircle2 size={16} /> At least one lesson is published</li>
                      <li className={hasCompletionChecks ? 'complete' : ''}><CheckCircle2 size={16} /> Every published lesson has a saved completion check</li>
                    </ul>
                    {!readyToPublish && <small>The publish action will explain any remaining requirement if the course is not ready.</small>}
                  </div>
                )}
                {courseChapters.length > 0 && <datalist id="pc-course-chapters">{courseChapters.map((chapter) => <option key={chapter.orderIndex} value={chapter.title} />)}</datalist>}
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
                    <form className="pc-form" onSubmit={createLesson} ref={materialFormRef}>
                      <h4>Add course material</h4>
                      <label>Material title<input value={lessonForm.title} onChange={(event) => setLessonForm({ ...lessonForm, title: event.target.value })} maxLength={200} placeholder="e.g. Introduction to the topic" required /></label>
                      <label>Description<input value={lessonForm.description} onChange={(event) => setLessonForm({ ...lessonForm, description: event.target.value })} maxLength={2000} /></label>
                      <div className="pc-two"><label>Chapter name<input list="pc-course-chapters" value={lessonForm.chapterTitle} onChange={(event) => updateLessonChapter(event.target.value)} maxLength={120} placeholder="Choose an existing chapter or type a new one" required /></label><div className="pc-auto-field"><span>Chapter position</span><small>Set automatically: Chapter {Number(lessonForm.chapterOrderIndex) + 1}</small></div></div>
                      <div className="pc-two"><label>Subtopic title<input value={lessonForm.subtopicTitle} onChange={(event) => setLessonForm({ ...lessonForm, subtopicTitle: event.target.value })} maxLength={120} placeholder="Optional" /></label><label>Material order<input type="number" min="0" max="10000" step="1" value={lessonForm.orderIndex} onChange={(event) => setLessonForm({ ...lessonForm, orderIndex: event.target.value })} required /></label></div>
                      <label>Content type<select value={lessonForm.kind} onChange={(event) => setLessonForm({ ...lessonForm, kind: event.target.value, file: null })}><option value="pdf">PDF file</option><option value="image">Image</option><option value="video">Video file</option><option value="text">Text lesson</option><option value="link">HTTPS link</option></select></label>
                      {['pdf', 'image', 'video'].includes(lessonForm.kind) && <label>Choose file<input key={lessonFileInputKey} type="file" accept={lessonForm.kind === 'pdf' ? '.pdf,application/pdf' : lessonForm.kind === 'image' ? '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp' : '.mp4,.webm,video/mp4,video/webm'} onChange={(event) => setLessonForm({ ...lessonForm, file: event.target.files?.[0] || null })} required /></label>}
                      {lessonForm.kind === 'text' && <label>Lesson content<textarea value={lessonForm.textContent} onChange={(event) => setLessonForm({ ...lessonForm, textContent: event.target.value })} maxLength={50000} required /></label>}
                      {lessonForm.kind === 'link' && <label>HTTPS URL<input type="url" value={lessonForm.externalUrl} onChange={(event) => setLessonForm({ ...lessonForm, externalUrl: event.target.value })} required /></label>}
                      <label>Question learners answer after studying<input value={lessonForm.completionQuestion} onChange={(event) => setLessonForm({ ...lessonForm, completionQuestion: event.target.value })} maxLength={1000} placeholder="Ask a question the material explains" required /></label>
                      <label>Expected answer (8-200 characters)<input value={lessonForm.completionAnswer} onChange={(event) => setLessonForm({ ...lessonForm, completionAnswer: event.target.value })} minLength={8} maxLength={200} placeholder="Enter the answer learners should find in the material" required /></label>
                      <small>The expected answer is stored securely and never shown to learners. Include it in the material so learners can complete the check.</small>
                      <div className="pc-course-actions"><button className="pc-primary" disabled={busy}>Add material</button><button className="pc-secondary" type="submit" name="addAnother" value="another" disabled={busy}>Save and add another</button></div>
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
                            <label>Answer key (admin-only)<textarea name="answerKey" defaultValue={assignment.answerKey || ''} maxLength={10000} /></label>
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
                      <h4>Add an assignment</h4>
                      <label>Assignment title<input value={assignmentForm.title} onChange={(event) => setAssignmentForm({ ...assignmentForm, title: event.target.value })} maxLength={200} placeholder="e.g. Apply what you learned in Chapter 1" required /></label>
                      <label>Instructions for learners<textarea value={assignmentForm.instructions} onChange={(event) => setAssignmentForm({ ...assignmentForm, instructions: event.target.value })} maxLength={10000} placeholder="Describe what learners should submit." /></label>
                      <label>Marking criteria<textarea value={assignmentForm.gradingCriteria} onChange={(event) => setAssignmentForm({ ...assignmentForm, gradingCriteria: event.target.value })} maxLength={5000} placeholder="Explain what a correct answer must include; this guides the instant AI marker." /></label>
                      <label>Answer key (admin-only)<textarea value={assignmentForm.answerKey} onChange={(event) => setAssignmentForm({ ...assignmentForm, answerKey: event.target.value })} maxLength={10000} placeholder="Provide a model answer or key points. Learners will not see this." /></label>
                      <div className="pc-two"><label>Chapter name<input list="pc-course-chapters" value={assignmentForm.chapterTitle} onChange={(event) => updateAssignmentChapter(event.target.value)} maxLength={120} placeholder="Choose an existing chapter or type a new one" required /></label><div className="pc-auto-field"><span>Chapter position</span><small>Set automatically: Chapter {Number(assignmentForm.chapterOrderIndex) + 1}</small></div></div>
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

      {!showCourseGenerator && !loading && view === 'grading' && (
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

      {!showCourseGenerator && !loading && view === 'template' && (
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
      {taxonomyModalOpen && (
        <div className="pc-taxonomy-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            taxonomyCreatedCallbackRef.current = null;
            setTaxonomyModalOpen(false);
          }
        }}>
          <section className="pc-taxonomy-dialog" role="dialog" aria-modal="true" aria-labelledby="pc-taxonomy-title" ref={taxonomyModalRef}>
            <header>
              <div><h3 id="pc-taxonomy-title">Course categories and levels</h3><p>Keep course labels consistent. Deactivated options remain on existing courses.</p></div>
              <button type="button" className="pc-icon-button" aria-label="Close option manager" onClick={() => {
                taxonomyCreatedCallbackRef.current = null;
                setTaxonomyModalOpen(false);
              }}><X size={18} /></button>
            </header>
            <div className="pc-taxonomy-switch" role="group" aria-label="Option type">
              {['category', 'level'].map((type) => (
                <button key={type} type="button" aria-pressed={taxonomyType === type} className={taxonomyType === type ? 'active' : ''} onClick={() => {
                  setTaxonomyType(type);
                  setTaxonomyValue('');
                  setTaxonomyModalError('');
                }}>{type === 'category' ? 'Categories' : 'Levels'}</button>
              ))}
            </div>
            <form className="pc-taxonomy-create" onSubmit={addTaxonomyOption}>
              <label htmlFor="pc-taxonomy-value">New {taxonomyType}
                <input ref={taxonomyInputRef} id="pc-taxonomy-value" value={taxonomyValue} onChange={(event) => setTaxonomyValue(event.target.value)} maxLength={taxonomyType === 'category' ? 120 : 80} required />
              </label>
              <button className="pc-primary" disabled={Boolean(taxonomyBusy) || !taxonomyValue.trim()}><Plus size={15} /> Add {taxonomyType}</button>
            </form>
            {taxonomyModalError && <p className="pc-taxonomy-error" role="alert">{taxonomyModalError}</p>}
            <ul className="pc-taxonomy-options">
              {taxonomyOptions.filter((option) => option.type === taxonomyType).map((option) => (
                <li key={option._id}>
                  <span><b>{option.value}</b><small>{option.isActive ? 'Available for new courses' : 'Inactive · existing courses keep this value'}</small></span>
                  <button type="button" className="pc-secondary" onClick={() => void toggleTaxonomyOption(option)} disabled={Boolean(taxonomyBusy)}>{taxonomyBusy === option._id ? 'Saving…' : option.isActive ? 'Deactivate' : 'Activate'}</button>
                </li>
              ))}
              {!taxonomyOptions.some((option) => option.type === taxonomyType) && <li className="pc-taxonomy-empty">No {taxonomyType} options yet. Add one above.</li>}
            </ul>
          </section>
        </div>
      )}
    </section>
  );
}

const styles = `
.pc-grading-filters{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(180px,1fr) minmax(220px,1.4fr);gap:10px;margin-bottom:12px}.pc-grading-filters label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.pc-grading-filters input,.pc-grading-filters select{width:100%;box-sizing:border-box;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;font:inherit;font-size:12px;color:#27372c}
@media(max-width:600px){.pc-grading-filters{grid-template-columns:1fr}}
.pc-readiness{border:1px solid #e3eae4;border-radius:10px;padding:13px 15px;margin-bottom:14px;background:#fafcfb}.pc-readiness-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.pc-readiness-heading h4{margin:0 0 4px;font-size:13px}.pc-readiness-heading p,.pc-readiness>small{margin:0;color:#6b786d;font-size:11px}.pc-readiness-status{white-space:nowrap;border-radius:20px;padding:5px 8px;background:#fff4df;color:#8c6312;font-size:10px;font-weight:750}.pc-readiness-status.ready{background:#e6f4ea;color:#237342}.pc-readiness ul{display:grid;gap:6px;list-style:none;padding:0;margin:11px 0}.pc-readiness li{display:flex;align-items:center;gap:7px;color:#8c6312;font-size:11px}.pc-readiness li svg{flex-shrink:0}.pc-readiness li.complete{color:#237342}.pc-form label>small,.pc-auto-field small{font-size:11px;font-weight:400;color:#6b786d}.pc-auto-field{display:grid;align-content:start;gap:5px;color:#506054;font-size:11px;font-weight:700}
.pc-panel{background:#fff;border:1px solid #e1e8e2;border-radius:16px;padding:22px;margin-top:18px;color:#24342a}.pc-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:15px}.pc-heading h2{margin:0 0 6px;font-size:20px}.pc-heading p{margin:0;color:#6b786d;font-size:13px}.pc-heading-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}.pc-refresh,.pc-secondary{display:inline-flex;align-items:center;gap:7px;border:1px solid #d5e0d7;background:#fff;border-radius:8px;color:#315d3d;padding:9px 12px;cursor:pointer;font:inherit}.pc-tabs{display:flex;gap:7px;border-bottom:1px solid #e7ece8;margin:18px 0}.pc-tabs button{display:flex;align-items:center;gap:7px;border:0;border-bottom:2px solid transparent;background:transparent;padding:11px 9px;color:#6b786d;cursor:pointer;font:inherit;font-size:12px}.pc-tabs button.active{border-color:#277345;color:#23663e;font-weight:750}.pc-tabs button span{background:#edf4ee;border-radius:20px;padding:2px 6px}.pc-alert{padding:10px 12px;margin:12px 0;background:#eaf5ed;color:#24683b;border-radius:8px;font-size:13px}.pc-alert.error{background:#fff0ed;color:#a23a2b}.pc-layout{display:grid;grid-template-columns:minmax(230px,300px) 1fr;gap:18px}.pc-course-list{display:grid;align-content:start;gap:8px}.pc-course-list>button{text-align:left;border:1px solid #e5ebe6;border-radius:9px;padding:11px;background:#fff;cursor:pointer;color:#34433a}.pc-course-list>button.selected{border-color:#5a9a6d;background:#f4faf5}.pc-course-list>button b,.pc-course-list>button span,.pc-course-list>button small{display:block}.pc-course-list>button span,.pc-course-list>button small{font-size:10px;color:#77827a;margin-top:4px}.pc-form,.pc-template{display:grid;gap:10px;border:1px solid #e3eae4;border-radius:11px;background:#fafcfb;padding:14px}.pc-form h3,.pc-form h4{display:flex;align-items:center;gap:5px;margin:2px 0 4px;font-size:14px}.pc-form label,.pc-template label,.pc-grade-inputs label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.pc-form input,.pc-form textarea,.pc-form select,.pc-template input,.pc-template textarea,.pc-grade-inputs input,.pc-grade-inputs textarea{width:100%;box-sizing:border-box;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;font:inherit;font-size:12px;color:#27372c}.pc-form textarea,.pc-template textarea,.pc-grade-inputs textarea{min-height:75px;resize:vertical}.pc-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.pc-check{display:flex!important;align-items:center;gap:8px!important}.pc-check input{width:auto}.pc-primary{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:8px;background:#17653e;color:white;padding:10px 13px;font:inherit;font-size:12px;font-weight:750;cursor:pointer}.pc-primary:disabled,.pc-refresh:disabled{opacity:.55;cursor:not-allowed}.pc-course-workspace{min-width:0}.pc-course-summary{display:flex;justify-content:space-between;gap:15px;align-items:flex-start;border:1px solid #e5ebe6;border-radius:11px;padding:16px;margin-bottom:14px}.pc-course-summary h3{margin:7px 0}.pc-course-summary p{margin:0 0 8px;color:#6b786d;font-size:12px}.pc-course-summary small{color:#7a867d}.pc-course-actions{display:flex;gap:8px;flex-shrink:0}.pc-status{display:inline-flex;text-transform:capitalize;background:#edf1ee;color:#617066;padding:4px 7px;border-radius:20px;font-size:9px;font-weight:800}.pc-status.published,.pc-status.graded{background:#e6f4ea;color:#237342}.pc-status.submitted{background:#fff4df;color:#8c6312}.pc-content-columns{display:grid;grid-template-columns:1fr 1fr;gap:14px}.pc-content-block{border:1px solid #e5ebe6;border-radius:11px;padding:14px;min-width:0}.pc-content-block h3{font-size:14px;margin:0 0 10px}.pc-list-row{display:flex;align-items:center;gap:9px;padding:9px 2px;border-bottom:1px solid #eef1ef;font-size:11px}.pc-list-row>span{color:#68806d}.pc-list-row>div{flex:1;min-width:0}.pc-list-row b,.pc-list-row small{display:block;overflow-wrap:anywhere}.pc-list-row small{color:#758178;margin-top:3px;font-size:9px}.pc-list-row>button{border:0;background:transparent;color:#9b493c;cursor:pointer}.pc-list-row>button.pc-edit-button{color:#315d3d;white-space:nowrap;font-size:10px}.pc-content-block .pc-form{margin-top:14px}.pc-edit-form{margin:8px 0 12px}.pc-edit-form .pc-course-actions{justify-content:flex-start}.pc-grading-list{display:grid;gap:12px}.pc-submission{display:grid;grid-template-columns:1.2fr .8fr;gap:16px;padding:15px;border:1px solid #e3eae4;border-radius:10px}.pc-submission h3{margin:8px 0 3px;font-size:15px}.pc-submission p,.pc-submission blockquote{font-size:12px;color:#67756b}.pc-submission blockquote{white-space:pre-wrap;background:#f7faf7;padding:12px;border-radius:8px;margin:10px 0}.pc-grade-inputs{display:grid;gap:9px;align-content:start}.pc-template{max-width:680px}.pc-template>div h3{margin:2px 0}.pc-template>div p,.pc-template small{font-size:12px;color:#6b786d}.pc-template input[type=color]{height:38px;padding:3px}.pc-empty{padding:24px;color:#718075;text-align:center}.pc-course-list>p{font-size:12px;color:#718075}
@media(max-width:920px){.pc-layout,.pc-content-columns{grid-template-columns:1fr}.pc-course-list{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.pc-course-list>.pc-form{grid-column:1/-1}.pc-submission{grid-template-columns:1fr}}@media(max-width:600px){.pc-panel{padding:14px}.pc-heading{align-items:flex-start}.pc-heading h2{font-size:17px}.pc-tabs{overflow:auto}.pc-tabs button{white-space:nowrap}.pc-two{grid-template-columns:1fr}}
.pc-thumbnail-preview{display:block;width:100%;max-width:320px;aspect-ratio:16/9;object-fit:cover;border:1px solid #e3eae4;border-radius:8px;background:#edf2ee}.pc-thumbnail-edit{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:end;margin-bottom:14px}.pc-thumbnail-edit .pc-thumbnail-preview{grid-column:1/-1}.pc-thumbnail-edit button{white-space:nowrap}.pc-selected-thumbnail{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px;border:1px solid #d9e7db;border-radius:8px;background:#f3f8f3;color:#315d3d;font-size:11px;overflow-wrap:anywhere}.pc-selected-thumbnail button{flex:none}@media(max-width:600px){.pc-thumbnail-edit{grid-template-columns:1fr}.pc-selected-thumbnail{align-items:flex-start;flex-direction:column}}
.pc-taxonomy-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:6px}.pc-taxonomy-field select{height:36px}.pc-manage-options{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:#315d3d;padding:7px 2px;cursor:pointer;font:inherit;font-size:10px;font-weight:700}.pc-manage-options:hover{text-decoration:underline;text-underline-offset:3px}.pc-taxonomy-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(12,28,18,.55)}.pc-taxonomy-dialog{width:min(100%,520px);max-height:min(80vh,680px);overflow:auto;border:1px solid #dce5dd;border-radius:14px;background:#fff;padding:22px;color:#24342a;box-shadow:0 18px 55px rgba(13,33,20,.25)}.pc-taxonomy-dialog header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.pc-taxonomy-dialog h3{margin:0 0 5px;font-size:18px}.pc-taxonomy-dialog header p{margin:0;color:#627167;font-size:12px;line-height:1.5}.pc-icon-button{display:grid;place-items:center;width:34px;height:34px;flex:none;border:1px solid #dbe4dc;border-radius:8px;background:#fff;color:#315d3d;cursor:pointer}.pc-taxonomy-switch{display:flex;gap:6px;margin:18px 0 12px;border-bottom:1px solid #e5ebe6}.pc-taxonomy-switch button{border:0;border-bottom:2px solid transparent;background:transparent;padding:9px 10px;color:#627167;cursor:pointer;font:inherit;font-size:12px}.pc-taxonomy-switch button.active{border-color:#277345;color:#23663e;font-weight:750}.pc-taxonomy-create{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:10px}.pc-taxonomy-create label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.pc-taxonomy-create input{box-sizing:border-box;width:100%;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;color:#27372c;font:inherit;font-size:12px}.pc-taxonomy-options{display:grid;gap:7px;list-style:none;padding:0;margin:16px 0 0}.pc-taxonomy-options li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #edf1ed}.pc-taxonomy-options li span{display:grid;gap:3px;min-width:0}.pc-taxonomy-options li b{font-size:12px;overflow-wrap:anywhere}.pc-taxonomy-options li small{color:#627167;font-size:10px}.pc-taxonomy-options .pc-secondary{flex:none;padding:7px 9px;font-size:10px}.pc-taxonomy-empty{color:#627167;font-size:12px}.pc-taxonomy-error{margin:12px 0 0;color:#a23a2b;font-size:12px}.pc-taxonomy-dialog :focus-visible,.pc-manage-options:focus-visible{outline:3px solid #8fc39b;outline-offset:2px}@media(max-width:600px){.pc-taxonomy-dialog{padding:16px}.pc-taxonomy-create{grid-template-columns:1fr}.pc-taxonomy-field{grid-template-columns:1fr auto}.pc-taxonomy-options li{align-items:flex-start}}
`;
