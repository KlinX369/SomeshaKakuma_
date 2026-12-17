import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, LogOut, PlayCircle, Award, X, Search, ArrowLeft, ArrowRight, FileText, Image, Video, ClipboardCheck, Trophy, Bot, LockKeyhole, Menu, Settings, PartyPopper } from 'lucide-react';
import QRCode from 'qrcode';
import { BACKEND_URL, secureFetch } from '../../auth/authApi';
import AccountAvatar from '../../components/AccountAvatar';
import BrandLogo from '../../components/BrandLogo';
import PdfCourseViewer from '../../components/PdfCourseViewer';
import IndividualCourseAssistant from './IndividualCourseAssistant';
import IndividualCourseLeaderboard from './IndividualCourseLeaderboard';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

function courseMediaErrorMessage(status) {
  if (status === 404) return 'This resource is missing or is no longer published. Ask the course administrator to check the uploaded file.';
  if (status === 401 || status === 403) return 'Your access to this resource has expired. Sign in again, then retry.';
  if (status >= 500) return 'The server could not read this resource. Please retry; if the problem continues, contact support.';
  return 'This resource could not be loaded. Check your connection and retry.';
}

function createActivityId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const learnerNavigation = [
  { id: 'catalog', label: 'Course catalog', icon: BookOpen },
  { id: 'my-courses', label: 'My learning', icon: PlayCircle },
  { id: 'grading', label: 'Grading', icon: ClipboardCheck },
  { id: 'assistant', label: 'Ask AI', icon: Bot },
  { id: 'certificates', label: 'Certificates', icon: Award },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function CertificateCard({ certificate }) {
  const [qr, setQr] = useState('');
  const template = certificate.snapshot?.template || {};
  const body = String(template.bodyText || '')
    .replaceAll('{learnerName}', certificate.snapshot?.learnerName || '')
    .replaceAll('{courseTitle}', certificate.snapshot?.courseTitle || '');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(certificate.verificationUrl, { width: 140, margin: 1 })
      .then((value) => { if (active) setQr(value); })
      .catch((error) => console.error('Certificate QR generation failed.', error));
    return () => { active = false; };
  }, [certificate.verificationUrl]);

  return (
    <article className="individual-certificate" style={{
      '--certificate-primary': template.primaryColor || '#174d37',
      '--certificate-accent': template.accentColor || '#c79a43',
    }}>
      <div className="certificate-top">
        {template.logoUrl && <img src={template.logoUrl} alt="Certificate issuer logo" />}
        <span>VERIFIED COURSE CERTIFICATE</span>
      </div>
      <h2>{template.titleText || 'Certificate of Completion'}</h2>
      <p>{body}</p>
      <strong>{certificate.snapshot?.learnerName}</strong>
      <h3>{certificate.snapshot?.courseTitle}</h3>
      <div className="certificate-bottom">
        <div>
          <span>Issued {new Date(certificate.issuedAt).toLocaleDateString()}</span>
          <code>{certificate.verificationCode}</code>
          <small>{template.issuerName || 'SomeshaKakuma'}</small>
        </div>
        {qr && <img className="certificate-qr" src={qr} alt="Scan to verify this certificate" />}
      </div>
      <button className="individual-button secondary print-button" onClick={() => window.print()} type="button">Print / Save PDF</button>
    </article>
  );
}

function CourseGradebook({ course, idPrefix = 'individual-gradebook' }) {
  const assignments = course.assignments || [];
  const gradedCount = assignments.filter((assignment) => assignment.submission?.status === 'graded').length;
  const unitsWithAssignments = (course.units || []).map((unit, index) => ({
    ...unit,
    displayIndex: index + 1,
    assignments: assignments.filter((assignment) => assignment.chapterKey === unit.id),
  })).filter((unit) => unit.assignments.length);

  return (
    <section className="individual-gradebook" aria-labelledby={`${idPrefix}-title`}>
      <header className="individual-gradebook-heading">
        <div>
          <h3 id={`${idPrefix}-title`}>Assignment grades</h3>
          <p>Scores and feedback for your work, organized by chapter and topic.</p>
        </div>
        <span className="individual-gradebook-count">{gradedCount} of {assignments.length} graded</span>
      </header>
      {unitsWithAssignments.length ? unitsWithAssignments.map((unit) => {
        const topics = new Map();
        unit.assignments.forEach((assignment) => {
          const topic = assignment.subtopicTitle || 'Assignments';
          if (!topics.has(topic)) topics.set(topic, []);
          topics.get(topic).push(assignment);
        });
        return (
          <section className="individual-grade-unit" key={unit.id} aria-labelledby={`grade-unit-${unit.displayIndex}`}>
            <h4 id={`grade-unit-${unit.displayIndex}`}><span>Chapter {unit.displayIndex}</span>{unit.title}</h4>
            {[...topics.entries()].map(([topic, topicAssignments]) => (
              <section className="individual-grade-topic" key={topic}>
                <h5>{topic}</h5>
                {topicAssignments.map((assignment) => {
                  const submission = assignment.submission;
                  const locked = Boolean(unit.locked || assignment.unitLocked);
                  const graded = submission?.status === 'graded';
                  const status = locked
                    ? 'Locked'
                    : graded
                      ? (submission.passed ? 'Passed' : 'Review needed')
                      : submission?.status === 'review'
                        ? 'Awaiting admin review'
                        : submission?.status === 'submitted'
                          ? 'Submitted'
                          : 'Not submitted';
                  const statusClass = locked ? 'locked' : graded ? (submission.passed ? 'passed' : 'retry') : 'pending';
                  const reviewedAt = submission?.reviewedAt && Number.isFinite(new Date(submission.reviewedAt).getTime())
                    ? new Date(submission.reviewedAt).toLocaleDateString()
                    : '';
                  return (
                    <article className="individual-grade-assignment" key={assignment.id}>
                      <div className="individual-grade-assignment-main">
                        <strong>{assignment.title}</strong>
                        <span>{assignment.isRequired ? 'Required' : 'Optional'} · Pass mark {assignment.passMark}/{assignment.maxScore}</span>
                      </div>
                      <div className="individual-grade-result">
                        <span className={`individual-grade-status ${statusClass}`}>{status}</span>
                        {graded && <strong>{submission.score}<span> / {assignment.maxScore}</span></strong>}
                      </div>
                      {graded && (
                        <div className="individual-grade-feedback">
                          <span>{submission.gradingMethod === 'manual' ? 'Graded by System Admin' : 'System grading'}</span>
                          {reviewedAt && <time dateTime={new Date(submission.reviewedAt).toISOString()}>{reviewedAt}</time>}
                          {submission.feedback && <p>{submission.feedback}</p>}
                        </div>
                      )}
                      {!graded && submission?.status === 'review' && (
                        <p className="individual-grade-pending">Your submission is saved and waiting for an administrator to review it.</p>
                      )}
                      {!graded && submission?.status === 'submitted' && (
                        <p className="individual-grade-pending">Your submission has been received and is being graded.</p>
                      )}
                    </article>
                  );
                })}
              </section>
            ))}
          </section>
        );
      }) : (
        <p className="individual-gradebook-empty">No assignments have been added to this course yet.</p>
      )}
    </section>
  );
}

export default function IndividualDashboard() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  });
  const [profileForm, setProfileForm] = useState(() => ({
    name: user.name || '',
    bio: user.bio || '',
    phone: user.phone || '',
    location: user.location || '',
  }));
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const learnerName = String(user.name || 'Individual learner').trim() || 'Individual learner';
  const learnerNameParts = learnerName.split(/\s+/);
  const learnerFirstName = learnerNameParts[0];
  const [section, setSection] = useState('catalog');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobileNavigation, setIsMobileNavigation] = useState(() => (
    typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 1023px)').matches
  ));
  const sidebarRef = useRef(null);
  const menuButtonRef = useRef(null);
  const [courses, setCourses] = useState([]);
  const [learnerGradebooks, setLearnerGradebooks] = useState([]);
  const [gradebooksLoading, setGradebooksLoading] = useState(false);
  const [enrollmentCelebration, setEnrollmentCelebration] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [courseSearch, setCourseSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [courseSort, setCourseSort] = useState('recommended');
  const [certificates, setCertificates] = useState([]);
  const [course, setCourse] = useState(null);
  const [activeCourseTab, setActiveCourseTab] = useState('learn');
  const [activeUnitId, setActiveUnitId] = useState('');
  const [contentFilter, setContentFilter] = useState('all');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [activeLessonId, setActiveLessonId] = useState('');
  const [lessonAnswer, setLessonAnswer] = useState('');
  const [fileLoad, setFileLoad] = useState({ lessonId: '', attempt: -1, url: '', status: 'idle', message: '' });
  const [fileLoadAttempt, setFileLoadAttempt] = useState(0);
  const [payment, setPayment] = useState(null);
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [timeTrackingError, setTimeTrackingError] = useState('');

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mobileQuery = window.matchMedia('(max-width: 1023px)');
    const updateMobileNavigation = (event) => setIsMobileNavigation(event.matches);
    updateMobileNavigation(mobileQuery);
    if (mobileQuery.addEventListener) mobileQuery.addEventListener('change', updateMobileNavigation);
    else mobileQuery.addListener(updateMobileNavigation);
    return () => {
      if (mobileQuery.removeEventListener) mobileQuery.removeEventListener('change', updateMobileNavigation);
      else mobileQuery.removeListener(updateMobileNavigation);
    };
  }, []);

  useEffect(() => {
    const syncProfile = (event) => {
      if (!event.detail) return;
      setUser((current) => ({ ...current, ...event.detail }));
    };
    window.addEventListener('somesha:profile-avatar-updated', syncProfile);
    return () => window.removeEventListener('somesha:profile-avatar-updated', syncProfile);
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscapeAndTrapFocus = (event) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...(sidebarRef.current?.querySelectorAll(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      ) || [])];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !sidebarRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !sidebarRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    const desktopQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)')
      : null;
    const menuButton = menuButtonRef.current;
    const closeOnDesktop = (event) => {
      if (event.matches) setSidebarOpen(false);
    };
    const closeButton = sidebarRef.current?.querySelector('.individual-sidebar-close');
    closeButton?.focus();
    window.addEventListener('keydown', closeOnEscapeAndTrapFocus);
    desktopQuery?.addEventListener?.('change', closeOnDesktop);
    return () => {
      window.removeEventListener('keydown', closeOnEscapeAndTrapFocus);
      desktopQuery?.removeEventListener?.('change', closeOnDesktop);
      document.body.style.overflow = previousOverflow;
      menuButton?.focus();
    };
  }, [sidebarOpen]);

  useEffect(() => {
    if (!enrollmentCelebration) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setEnrollmentCelebration('');
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [enrollmentCelebration]);

  useEffect(() => {
    const courseId = course?.course?.id;
    if (!courseId || section !== 'course' || activeCourseTab !== 'learn') {
      return undefined;
    }

    const sessionId = createActivityId();
    let mounted = true;
    let isActive = false;
    let heartbeatQueue = Promise.resolve();
    const hasFocus = () => document.visibilityState === 'visible' && document.hasFocus();
    const sendHeartbeat = (active) => {
      if (active && !hasFocus()) return;
      if (!active && !isActive) return;
      isActive = active;
      const body = JSON.stringify({
        sessionId,
        heartbeatId: createActivityId(),
        active,
      });
      heartbeatQueue = heartbeatQueue
        .then(() => requestJson(
          `/api/individual-learning/courses/${encodeURIComponent(courseId)}/activity/heartbeat`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            keepalive: !active,
          }
        ))
        .then(() => {
          if (mounted) setTimeTrackingError('');
        })
        .catch((trackingError) => {
          if (mounted) {
            setTimeTrackingError('Active study time could not be recorded yet. Your course remains available.');
            console.error('Course active-time heartbeat failed.', trackingError);
          }
        });
    };
    const synchronizeActivity = () => {
      if (hasFocus()) {
        if (!isActive) sendHeartbeat(true);
      } else {
        sendHeartbeat(false);
      }
    };
    const interval = window.setInterval(() => sendHeartbeat(hasFocus()), 60_000);
    document.addEventListener('visibilitychange', synchronizeActivity);
    window.addEventListener('focus', synchronizeActivity);
    window.addEventListener('blur', synchronizeActivity);
    if (hasFocus()) sendHeartbeat(true);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', synchronizeActivity);
      window.removeEventListener('focus', synchronizeActivity);
      window.removeEventListener('blur', synchronizeActivity);
      sendHeartbeat(false);
    };
  }, [activeCourseTab, course?.course?.id, section]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [catalog, issued] = await Promise.all([
        requestJson('/api/individual-learning/courses'),
        requestJson('/api/individual-learning/certificates'),
      ]);
      setCourses(catalog.courses || []);
      setCertificates(issued.certificates || []);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadLearnerGrades = useCallback(async () => {
    setGradebooksLoading(true);
    setError('');
    try {
      const result = await requestJson('/api/individual-learning/grades');
      setLearnerGradebooks(result.courses || []);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setGradebooksLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadCatalog).catch((loadError) => setError(loadError.message));
  }, [loadCatalog]);

  const openCourse = async (courseId) => {
    setError('');
    setNotice('');
    setTimeTrackingError('');
    setCourse(null);
    try {
      const data = await requestJson(`/api/individual-learning/courses/${encodeURIComponent(courseId)}`);
      setCourse(data);
      const firstAvailableLesson = data.lessons?.find((lesson) => !lesson.unitLocked);
      setActiveLessonId(firstAvailableLesson?.id || '');
      setActiveUnitId(data.units?.[0]?.id || '');
      setActiveCourseTab('learn');
      setContentFilter('all');
      setSelectedAssignmentId(data.assignments?.[0]?.id || '');
      setLessonAnswer('');
      setPayment(data.pendingPayment || null);
      setSection('course');
      void requestJson(`/api/individual-learning/courses/${encodeURIComponent(courseId)}/activity/visit`, { method: 'POST' })
        .catch((activityError) => setError(activityError.message));
      return true;
    } catch (courseError) {
      setError(courseError.message);
      return false;
    }
  };

  const refreshCourse = async () => {
    if (course?.course?.id) {
      const currentCourse = await requestJson(`/api/individual-learning/courses/${encodeURIComponent(course.course.id)}`);
      setCourse(currentCourse);
      setPayment(currentCourse.pendingPayment || null);
      if (!currentCourse.lessons?.some((lesson) => lesson.id === activeLessonId)) {
        setActiveLessonId(currentCourse.lessons?.find((lesson) => !lesson.unitLocked)?.id || '');
      }
      if (!currentCourse.units?.some((unit) => unit.id === activeUnitId)) {
        setActiveUnitId(currentCourse.units?.[0]?.id || '');
      }
    }
    await loadCatalog();
  };

  const selectedLesson = useMemo(
    () => course?.lessons?.find((lesson) => lesson.id === activeLessonId) || null,
    [course, activeLessonId]
  );
  const activeUnit = useMemo(
    () => course?.units?.find((unit) => unit.id === activeUnitId) || course?.units?.[0] || null,
    [course, activeUnitId]
  );
  const unitLessons = useMemo(
    () => course?.lessons?.filter((lesson) => lesson.chapterKey === activeUnit?.id) || [],
    [course, activeUnit]
  );
  const unitAssignments = useMemo(
    () => course?.assignments?.filter((assignment) => assignment.chapterKey === activeUnit?.id) || [],
    [course, activeUnit]
  );
  const visibleUnitItems = useMemo(() => {
    if (contentFilter === 'tasks') return unitAssignments;
    return unitLessons.filter((lesson) => contentFilter === 'all' || lesson.kind === contentFilter);
  }, [unitLessons, unitAssignments, contentFilter]);
  const subtopicGroups = useMemo(() => {
    const groups = new Map();
    visibleUnitItems.forEach((item) => {
      const title = item.subtopicTitle || (contentFilter === 'tasks' ? 'Course tasks' : 'Core lesson materials');
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(item);
    });
    return [...groups.entries()];
  }, [visibleUnitItems, contentFilter]);
  const selectedAssignment = course?.assignments?.find((assignment) => assignment.id === selectedAssignmentId) || null;
  const availableLessons = course?.lessons?.filter((lesson) => (
    !lesson.unitLocked && (contentFilter === 'all' || lesson.kind === contentFilter)
  )) || [];
  const visibleCourses = useMemo(() => {
    const query = courseSearch.trim().toLowerCase();
    const filtered = courses.filter((item) => {
      const enrolled = Boolean(item.enrollmentId);
      if (section === 'my-courses' && !enrolled) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return !query || [item.title, item.description, item.category, item.level]
        .some((value) => String(value || '').toLowerCase().includes(query));
    });
    if (courseSort === 'name') return filtered.slice().sort((a, b) => a.title.localeCompare(b.title));
    if (courseSort === 'progress') return filtered.slice().sort((a, b) => Number(b.progressPercent) - Number(a.progressPercent));
    return filtered;
  }, [courses, section, categoryFilter, courseSearch, courseSort]);
  const courseCategories = useMemo(
    () => [...new Set(courses.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [courses]
  );
  const enrolledCourses = courses.filter((item) => item.enrollmentId);
  const completedCourses = enrolledCourses.filter((item) => item.progressPercent === 100).length;
  const fileLoadIsCurrent = fileLoad.lessonId === selectedLesson?.id && fileLoad.attempt === fileLoadAttempt;
  const fileUrl = fileLoadIsCurrent ? fileLoad.url : '';
  const fileLoadStatus = fileLoadIsCurrent ? fileLoad.status : 'loading';
  const pdfUrl = selectedLesson?.fileUrl
    ? new URL(selectedLesson.fileUrl, BACKEND_URL).toString()
    : '';

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!selectedLesson?.fileUrl || !['image', 'video'].includes(selectedLesson.kind)) {
      return () => { active = false; };
    }

    const accessPath = `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/file-access`;
    secureFetch(accessPath, { method: 'POST', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          const error = new Error(data.message || 'Course media could not be prepared.');
          error.status = response.status;
          throw error;
        }
        if (typeof data.fileUrl !== 'string' || !data.fileUrl) {
          throw new Error('The server did not provide a media URL.');
        }
        return new URL(data.fileUrl, BACKEND_URL).toString();
      })
      .then((url) => {
        if (active) {
          setFileLoad({
            lessonId: selectedLesson.id,
            attempt: fileLoadAttempt,
            url,
            status: 'loading',
            message: '',
          });
        }
      })
      .catch((fileError) => {
        if (active && fileError.name !== 'AbortError') {
          setFileLoad({
            lessonId: selectedLesson.id,
            attempt: fileLoadAttempt,
            status: 'error',
            message: courseMediaErrorMessage(fileError.status),
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [course?.course?.id, selectedLesson?.fileUrl, selectedLesson?.id, selectedLesson?.kind, fileLoadAttempt]);

  const retryCourseMedia = () => setFileLoadAttempt((attempt) => attempt + 1);
  const markCourseMediaLoaded = () => setFileLoad((current) => (
    current.lessonId === selectedLesson?.id && current.attempt === fileLoadAttempt
      ? { ...current, status: 'ready', message: '' }
      : current
  ));
  const markCourseMediaFailed = () => setFileLoad((current) => (
    current.lessonId === selectedLesson?.id && current.attempt === fileLoadAttempt
      ? { ...current, status: 'error', message: courseMediaErrorMessage(0) }
      : current
  ));

  const paymentId = payment?.paymentId;
  useEffect(() => {
    if (!paymentId) return undefined;
    let active = true;
    let attempts = 0;
    let timer;
    const poll = async () => {
      attempts += 1;
      try {
        const status = await requestJson(
          `/api/individual-learning/certificate-payments/${encodeURIComponent(paymentId)}/status`
        );
        if (!active) return;
        setPayment((current) => ({ ...current, ...status }));
        if (status.certificate) {
          setNotice('Payment confirmed. Your certificate is ready.');
          await loadCatalog();
          return;
        }
        if (status.status === 'failed' || status.status === 'review') {
          setError(status.message || 'Payment needs attention. Contact support before trying again.');
          return;
        }
      } catch (pollError) {
        if (active) setError(pollError.message);
      }
      if (active && attempts < 60) timer = window.setTimeout(poll, 3000);
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [paymentId, loadCatalog]);

  const enroll = async (courseId) => {
    const enrolledCourseTitle = courses.find((item) => item.id === courseId)?.title || 'Your new course';
    setBusy(true);
    setError('');
    try {
      await requestJson(`/api/individual-learning/courses/${encodeURIComponent(courseId)}/enroll`, { method: 'POST' });
      await loadCatalog();
      const opened = await openCourse(courseId);
      if (opened) {
        setEnrollmentCelebration(enrolledCourseTitle);
      }
    } catch (enrollError) {
      setError(enrollError.message);
    } finally {
      setBusy(false);
    }
  };

  const completeLesson = async () => {
    if (!course?.course?.id || !selectedLesson) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(selectedLesson.id)}/complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer: lessonAnswer }),
        }
      );
      await refreshCourse();
      setLessonAnswer('');
      setNotice(result.xpAwarded ? `Lesson complete. You earned ${result.xpAwarded} XP.` : 'Lesson marked complete.');
    } catch (progressError) {
      setError(progressError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitAssignment = async (assignmentId, answer) => {
    if (!course?.course?.id) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/assignments/${encodeURIComponent(assignmentId)}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer }),
        }
      );
      await refreshCourse();
      setNotice(result.message || 'Task submitted and graded.');
    } catch (submissionError) {
      setError(submissionError.message);
    } finally {
      setBusy(false);
    }
  };

  const payForCertificate = async (event) => {
    event.preventDefault();
    if (!course?.course?.id) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const started = await requestJson(
        `/api/individual-learning/courses/${encodeURIComponent(course.course.id)}/certificate-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone }),
        }
      );
      setPayment({ ...started, status: 'pending' });
      setNotice(started.message || 'Approve the M-Pesa prompt on your phone.');
    } catch (paymentError) {
      setError(paymentError.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await secureFetch('/api/auth/logout', { method: 'POST' });
    } catch (logoutError) {
      console.error('Sign-out request failed.', logoutError);
    } finally {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      window.location.assign('/login');
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSettingsBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await requestJson('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      });
      const updatedUser = { ...user, ...result.user };
      setUser(updatedUser);
      localStorage.setItem('user_data', JSON.stringify(updatedUser));
      setNotice(result.message || 'Profile updated.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSettingsBusy(false);
    }
  };

  const updatePassword = async (event) => {
    event.preventDefault();
    setSettingsBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await requestJson('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passwordForm),
      });
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      setNotice(result.message || 'Password changed. Please sign in again.');
      window.setTimeout(() => window.location.assign('/login'), 900);
    } catch (passwordError) {
      setError(passwordError.message);
      setSettingsBusy(false);
    }
  };

  const activeSectionTitle = section === 'catalog'
    ? 'Course catalog'
    : section === 'my-courses'
      ? 'My learning'
      : section === 'grading'
        ? 'Grading'
      : section === 'assistant'
        ? 'Ask AI'
      : section === 'certificates'
        ? 'Certificates'
        : section === 'settings'
          ? 'Settings'
        : course?.course?.title || 'Course';
  const openSection = (nextSection) => {
    setSection(nextSection);
    setCourse(null);
    setSidebarOpen(false);
    if (nextSection === 'grading') void loadLearnerGrades();
  };
  const activeNavigationSection = section === 'course' ? 'my-courses' : section;

  return (
    <div className="individual-page">
      <style>{styles}</style>
      {sidebarOpen && (
        <button
          type="button"
          className="individual-sidebar-backdrop"
          aria-label="Dismiss navigation overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        id="individual-sidebar"
        className={`individual-sidebar ${sidebarOpen ? 'open' : ''}`}
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen ? 'true' : undefined}
        aria-hidden={isMobileNavigation && !sidebarOpen ? 'true' : undefined}
        inert={isMobileNavigation && !sidebarOpen}
        aria-label="Individual learner navigation"
      >
        <div className="individual-sidebar-brand">
          <div className="individual-brand-lockup">
            <BrandLogo compact className="individual-brand-mark" />
            <span className="individual-brand-name" id="individual-sidebar-title">Somesha<span>Kakuma</span></span>
          </div>
          <button type="button" className="individual-sidebar-close" aria-label="Close navigation menu" onClick={() => setSidebarOpen(false)}>
            <X size={19} />
          </button>
        </div>
        <nav className="individual-navigation" aria-label="Individual learner navigation">
          <p className="individual-nav-label">Your learning</p>
          {learnerNavigation.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-current={activeNavigationSection === id ? 'page' : undefined}
              className={activeNavigationSection === id ? 'active' : ''}
              onClick={() => openSection(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="individual-sidebar-footer">
          <div className="individual-profile">
            <AccountAvatar user={user} className="individual-profile-avatar" size={39} />
            <span className="individual-profile-copy"><strong>{learnerName}</strong><small>{user.email || 'Individual learner'}</small></span>
          </div>
          <button type="button" className="individual-sign-out" onClick={logout}><LogOut size={17} /> <span>Sign out</span></button>
        </div>
      </aside>

      <div className="individual-workspace" inert={sidebarOpen}>
        <header className="individual-topbar">
          <button
            type="button"
            ref={menuButtonRef}
            className="individual-menu-button"
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
            aria-controls="individual-sidebar"
            data-tour-menu-toggle
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={21} />
          </button>
          <div className="individual-mobile-brand">
            <div className="individual-brand-lockup">
              <BrandLogo compact className="individual-brand-mark" />
              <span className="individual-brand-name">Somesha<span>Kakuma</span></span>
            </div>
          </div>
          <div className="individual-topbar-context">
            <small>LEARNER PORTAL</small>
            <strong>{activeSectionTitle}</strong>
          </div>
        </header>
      <main className="individual-main">
        <header className="individual-header">
          <div className="individual-heading-copy">
            <small>YOUR LEARNING SPACE</small>
            <h1>{activeSectionTitle}</h1>
            <p>{section === 'my-courses'
              ? 'Pick up where you left off and keep moving toward your goals.'
                : section === 'grading'
                  ? 'Review your assignment scores, feedback, and progress across courses.'
              : section === 'certificates'
                ? 'Celebrate and share the milestones you have earned.'
                : section === 'assistant'
                  ? 'Get thoughtful help as you work through your learning journey.'
                    : section === 'settings'
                      ? 'Manage your personal information and account security.'
                  : 'Explore new skills and take your next step at your own pace.'}</p>
          </div>
          <div className="individual-welcome-card">
            <AccountAvatar user={user} className="individual-welcome-avatar" size={48} />
            <span><small>WELCOME BACK</small><strong>{learnerFirstName}</strong><span>Ready to make progress today?</span></span>
          </div>
        </header>
        {(error || notice) && <div className={error ? 'individual-alert error' : 'individual-alert'} role="status">{error || notice}<button onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss"><X size={15} /></button></div>}

        {section === 'grading' && (
          <section className="individual-course-catalog" aria-labelledby="individual-grading-title">
            <div className="individual-section-head">
              <div><h2 id="individual-grading-title">Your grades</h2><p>Assignment results and instructor feedback from every enrolled course.</p></div>
              <button type="button" onClick={() => void loadLearnerGrades()} disabled={gradebooksLoading}>
                {gradebooksLoading ? 'Refreshing…' : 'Refresh grades'}
              </button>
            </div>
            {gradebooksLoading && <div className="individual-empty" role="status">Loading your grades…</div>}
            {!gradebooksLoading && learnerGradebooks.length > 0 && (
              <div className="individual-grade-courses">
                {learnerGradebooks.map((gradebook) => (
                  <section className="individual-grade-course" key={gradebook.id}>
                    <header>
                      <div>
                        <span className="individual-tag">{gradebook.category || gradebook.level}</span>
                        <h3>{gradebook.title}</h3>
                        {gradebook.description && <p>{gradebook.description}</p>}
                      </div>
                      <span className="individual-grade-course-progress">{gradebook.progressPercent}% complete</span>
                    </header>
                    <CourseGradebook course={gradebook} idPrefix={`individual-gradebook-${gradebook.id}`} />
                  </section>
                ))}
              </div>
            )}
            {!gradebooksLoading && learnerGradebooks.length === 0 && (
              <div className="individual-empty">Your course grades will appear here after you enroll in a course.</div>
            )}
          </section>
        )}

        {section === 'settings' && (
          <section className="individual-settings-grid" aria-label="Account settings">
            <form className="individual-settings-card" onSubmit={saveProfile}>
              <div><h2>Profile details</h2><p>Update how your learner profile appears.</p></div>
              <label>Full name
                <input value={profileForm.name} maxLength={120} required onChange={(event) => setProfileForm({ ...profileForm, name: event.target.value })} />
              </label>
              <label>Email address
                <input value={user.email || ''} type="email" readOnly aria-describedby="individual-email-help" />
                <small id="individual-email-help">Email address cannot be changed here.</small>
              </label>
              <label>Bio
                <textarea value={profileForm.bio} maxLength={500} rows={4} placeholder="Tell others a little about yourself" onChange={(event) => setProfileForm({ ...profileForm, bio: event.target.value })} />
                <small>{profileForm.bio.length}/500 characters</small>
              </label>
              <div className="individual-settings-fields">
                <label>Phone
                  <input value={profileForm.phone} maxLength={30} autoComplete="tel" onChange={(event) => setProfileForm({ ...profileForm, phone: event.target.value })} />
                </label>
                <label>Location
                  <input value={profileForm.location} maxLength={100} autoComplete="address-level2" onChange={(event) => setProfileForm({ ...profileForm, location: event.target.value })} />
                </label>
              </div>
              <button className="individual-button" disabled={settingsBusy}>Save profile</button>
            </form>

            <form className="individual-settings-card" onSubmit={updatePassword}>
              <div><h2>Change password</h2><p>Use your current password to set a new one.</p></div>
              <label>Current password
                <input type="password" autoComplete="current-password" required value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} />
              </label>
              <label>New password
                <input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} />
                <small>Use 8-128 characters with uppercase, lowercase, a number, and a symbol.</small>
              </label>
              <button className="individual-button" disabled={settingsBusy}>Update password</button>
            </form>
          </section>
        )}

        {section === 'course' && course && (
          <section className="individual-course-view">
            <button className="individual-back" onClick={() => { setSection('my-courses'); setCourse(null); }}>← Back to courses</button>
            {timeTrackingError && <p className="individual-time-tracking-error" role="status">{timeTrackingError}</p>}
            <div className="individual-course-heading">
              <div><span className="individual-tag">{course.course.category || course.course.level}</span><h2>{course.course.title}</h2><p>{course.course.description}</p></div>
              <div className="individual-progress"><strong>{course.course.progressPercent}%</strong><span>course completion</span><div><i style={{ width: `${course.course.progressPercent}%` }} /></div></div>
            </div>
            <nav className="individual-course-tabs" aria-label="Course sections">
              <button className={activeCourseTab === 'learn' ? 'active' : ''} onClick={() => setActiveCourseTab('learn')}><BookOpen size={16} /> Course path</button>
              <button className={activeCourseTab === 'grades' ? 'active' : ''} onClick={() => setActiveCourseTab('grades')}><ClipboardCheck size={16} /> Grades</button>
              <button className={activeCourseTab === 'leaderboard' ? 'active' : ''} onClick={() => setActiveCourseTab('leaderboard')}><Trophy size={16} /> XP & leaderboard</button>
              <button className={activeCourseTab === 'assistant' ? 'active' : ''} onClick={() => setActiveCourseTab('assistant')}><Bot size={16} /> Course assistant</button>
            </nav>
            {activeCourseTab === 'learn' && (
              <>
                <div className="individual-learning-grid">
                  <aside className="individual-content-list">
                    <div className="individual-content-heading"><h3>Course path</h3><span>{course.units?.length || 0} units</span></div>
                    <div className="individual-material-filters" role="group" aria-label="Filter course content">
                      {[['all', 'All'], ['pdf', 'PDF'], ['image', 'Images'], ['video', 'Videos'], ['tasks', 'Tasks']].map(([value, label]) => (
                        <button type="button" key={value} className={contentFilter === value ? 'active' : ''} onClick={() => {
                          setContentFilter(value);
                          if (value === 'tasks') setSelectedAssignmentId(unitAssignments[0]?.id || '');
                          else {
                            const nextLesson = unitLessons.find((lesson) => value === 'all' || lesson.kind === value);
                            setActiveLessonId(nextLesson?.id || '');
                          }
                        }}>{label}</button>
                      ))}
                    </div>
                    {(course.units || []).map((unit, unitIndex) => (
                      <div className={`individual-unit ${unit.locked ? 'locked' : ''}`} key={unit.id}>
                        <button
                          type="button"
                          className={`individual-unit-button ${activeUnit?.id === unit.id ? 'selected' : ''}`}
                          disabled={unit.locked}
                          onClick={() => {
                            setActiveUnitId(unit.id);
                            if (contentFilter === 'tasks') {
                              setSelectedAssignmentId(course.assignments.find((assignment) => assignment.chapterKey === unit.id)?.id || '');
                            } else {
                              const first = course.lessons.find((lesson) => lesson.chapterKey === unit.id && (contentFilter === 'all' || lesson.kind === contentFilter));
                              setActiveLessonId(first?.id || '');
                            }
                          }}
                        >
                          <span>{unit.locked ? <LockKeyhole size={16} /> : unit.completed ? <CheckCircle2 size={16} /> : <PlayCircle size={16} />}</span>
                          <span><b>Unit {unitIndex + 1}: {unit.title}</b><small>{unit.locked ? 'Complete the previous unit to unlock' : `${unit.progressPercent}% complete · ${unit.lessonCount} lessons · ${unit.taskCount} tasks`}</small></span>
                        </button>
                        {activeUnit?.id === unit.id && !unit.locked && (
                          <div className="individual-unit-items">
                            {subtopicGroups.map(([subtopic, items]) => (
                              <section className="individual-subtopic" key={subtopic}>
                                <h4>{subtopic}</h4>
                                {items.map((item, index) => contentFilter === 'tasks' ? (
                                  <button type="button" className={`individual-outline-item ${selectedAssignmentId === item.id ? 'selected' : ''}`} key={item.id} onClick={() => setSelectedAssignmentId(item.id)}>
                                    <ClipboardCheck size={15} /><span>{item.title}<small>{item.submission?.passed ? `Passed · ${item.submission.score}/${item.maxScore}` : item.submission?.status === 'review' ? 'Waiting for instructor review' : `${item.isRequired ? 'Required' : 'Optional'} · ${item.maxScore} points`}</small></span>
                                  </button>
                                ) : (
                                  <button type="button" className={`individual-outline-item ${activeLessonId === item.id ? 'selected' : ''}`} key={item.id} onClick={() => { setActiveLessonId(item.id); setLessonAnswer(''); }}>
                                    {item.kind === 'pdf' ? <FileText size={15} /> : item.kind === 'image' ? <Image size={15} /> : item.kind === 'video' ? <Video size={15} /> : <BookOpen size={15} />}
                                    <span>{index + 1}. {item.title}<small>{item.completed ? 'Completed' : item.kind.toUpperCase()}</small></span>
                                    {item.completed && <CheckCircle2 size={14} />}
                                  </button>
                                ))}
                              </section>
                            ))}
                            {!subtopicGroups.length && <p className="individual-unit-empty">No {contentFilter === 'tasks' ? 'tasks' : `${contentFilter} materials`} in this unit.</p>}
                          </div>
                        )}
                      </div>
                    ))}
                    {!course.lessons.length && <p>No published lessons are available.</p>}
                  </aside>
                  <div className="individual-lesson-panel">
                    {contentFilter === 'tasks' ? (
                      selectedAssignment
                        ? <AssignmentCard key={selectedAssignment.id} assignment={selectedAssignment} busy={busy} onSubmit={submitAssignment} />
                        : <p>Select a task to begin.</p>
                    ) : selectedLesson ? (
                      <>
                        <div className="individual-lesson-title"><span>{selectedLesson.chapterTitle}{selectedLesson.subtopicTitle ? ` · ${selectedLesson.subtopicTitle}` : ''}</span><h3>{selectedLesson.title}</h3><p>{selectedLesson.description}</p></div>
                        {selectedLesson.kind === 'text' && <article className="individual-text-content">{selectedLesson.content}</article>}
                        {selectedLesson.kind === 'link' && <a className="individual-button" href={selectedLesson.externalUrl} target="_blank" rel="noreferrer">Open lesson resource</a>}
                        {selectedLesson.kind === 'pdf' && (pdfUrl
                          ? <PdfCourseViewer url={pdfUrl} title={selectedLesson.title} />
                          : <p>PDF is unavailable.</p>)}
                        {selectedLesson.kind === 'image' && (
                          <>
                            {fileUrl && fileLoadStatus !== 'error' && <img className="individual-image" src={fileUrl} alt={selectedLesson.description || selectedLesson.title} referrerPolicy="no-referrer" onLoad={markCourseMediaLoaded} onError={markCourseMediaFailed} />}
                            {fileLoadStatus === 'loading' && <p role="status">Loading image…</p>}
                            {fileLoadStatus === 'error' && <div role="alert"><p>{fileLoad.message}</p><button className="individual-button secondary" type="button" onClick={retryCourseMedia}>Retry loading image</button></div>}
                          </>
                        )}
                        {selectedLesson.kind === 'video' && (
                          <>
                            {fileUrl && fileLoadStatus !== 'error' && <video className="individual-video" controls preload="metadata" src={fileUrl} referrerPolicy="no-referrer" onLoadedMetadata={markCourseMediaLoaded} onError={markCourseMediaFailed} />}
                            {fileLoadStatus === 'loading' && <p role="status">Preparing video…</p>}
                            {fileLoadStatus === 'error' && <div role="alert"><p>{fileLoad.message}</p><button className="individual-button secondary" type="button" onClick={retryCourseMedia}>Retry loading video</button></div>}
                          </>
                        )}
                        {selectedLesson.completionQuestion ? (
                          <div className="individual-completion-check">
                            <label>{selectedLesson.completionQuestion}
                              <input value={lessonAnswer} onChange={(event) => setLessonAnswer(event.target.value)} maxLength={200} disabled={selectedLesson.completed} />
                            </label>
                            <button className="individual-button" onClick={completeLesson} disabled={busy || selectedLesson.completed || !lessonAnswer.trim()}>
                              {selectedLesson.completed ? 'Lesson completed' : 'Check answer and complete lesson'}
                            </button>
                          </div>
                        ) : <p className="individual-check-pending">A completion check must be configured for this lesson before progress can be recorded.</p>}
                        <div className="individual-lesson-navigation">
                          <button
                            type="button"
                            className="individual-button secondary"
                            disabled={availableLessons.findIndex((lesson) => lesson.id === selectedLesson.id) <= 0}
                            onClick={() => {
                              const index = availableLessons.findIndex((lesson) => lesson.id === selectedLesson.id);
                              const nextLesson = availableLessons[index - 1];
                              if (nextLesson) { setActiveLessonId(nextLesson.id); setActiveUnitId(nextLesson.chapterKey); setLessonAnswer(''); }
                            }}
                          ><ArrowLeft size={15} /> Previous</button>
                          <span>{availableLessons.findIndex((lesson) => lesson.id === selectedLesson.id) + 1} of {availableLessons.length} unlocked lessons</span>
                          <button
                            type="button"
                            className="individual-button secondary"
                            disabled={availableLessons.findIndex((lesson) => lesson.id === selectedLesson.id) >= availableLessons.length - 1}
                            onClick={() => {
                              const index = availableLessons.findIndex((lesson) => lesson.id === selectedLesson.id);
                              const nextLesson = availableLessons[index + 1];
                              if (nextLesson) { setActiveLessonId(nextLesson.id); setActiveUnitId(nextLesson.chapterKey); setLessonAnswer(''); }
                            }}
                          >Next <ArrowRight size={15} /></button>
                        </div>
                      </>
                    ) : <p>Select a unit material to start learning.</p>}
                  </div>
                </div>
                {contentFilter !== 'tasks' && (
                  <section className="individual-assignments">
                    <h3>Unit tasks</h3>
                    {(course.units || []).filter((unit) => !unit.locked).map((unit, index) => {
                      const tasks = course.assignments.filter((assignment) => assignment.chapterKey === unit.id);
                      return tasks.length ? (
                        <div className="individual-unit-tasks" key={unit.id}>
                          <h4>Unit {index + 1}: {unit.title}</h4>
                          {tasks.map((assignment) => <AssignmentCard key={assignment.id} assignment={assignment} busy={busy} onSubmit={submitAssignment} />)}
                        </div>
                      ) : null;
                    })}
                    {!course.assignments.length && <p>This course has no tasks.</p>}
                  </section>
                )}
                <section className="individual-certificate-checkout">
              <div><span>COURSE CERTIFICATE</span><h3>Earn your certificate</h3><p>Complete every lesson and pass all required assignments. The certificate fee is paid securely through M-Pesa.</p></div>
              <form onSubmit={payForCertificate}>
                <strong>KES {Number(course.course.certificateFee || 0).toLocaleString()}</strong>
                <input aria-label="M-Pesa phone number" placeholder="07XX XXX XXX" value={phone} onChange={(event) => setPhone(event.target.value)} required />
                <button className="individual-button" disabled={busy || !course.completionEligible || payment?.status === 'pending'}>
                  {!course.completionEligible ? 'Complete course to unlock' : 'Pay certificate fee'}
                </button>
                {payment?.status === 'pending' && <small>Waiting for M-Pesa confirmation…</small>}
                {payment?.certificate && <small>Certificate issued: {payment.certificate.verificationCode}</small>}
              </form>
                </section>
                {payment?.certificate && <CertificateCard certificate={payment.certificate} />}
              </>
            )}
            {activeCourseTab === 'grades' && <CourseGradebook course={course} />}
            {activeCourseTab === 'leaderboard' && <IndividualCourseLeaderboard courseId={course.course.id} />}
            {activeCourseTab === 'assistant' && <IndividualCourseAssistant key={`course-${course.course.id}`} courseId={course.course.id} />}
          </section>
        )}

        {(section === 'catalog' || section === 'my-courses') && (
          <section className="individual-course-catalog">
            <div className="individual-section-head">
              <div><h2>{section === 'catalog' ? 'Explore available courses' : 'Continue your learning'}</h2><p>{section === 'catalog' ? 'Find a course that fits your goals and start learning at your own pace.' : 'Pick up where you left off and keep building your skills.'}</p></div>
              <button onClick={() => loadCatalog().catch((loadError) => setError(loadError.message))} disabled={catalogLoading}>Refresh</button>
            </div>
            {section === 'my-courses' && (
              <div className="individual-learning-summary">
                <article><strong>{enrolledCourses.length}</strong><span>Enrolled courses</span></article>
                <article><strong>{completedCourses}</strong><span>Completed courses</span></article>
                <article><strong>{certificates.length}</strong><span>Certificates earned</span></article>
              </div>
            )}
            <div className="individual-course-filters">
              <label className="individual-course-search"><Search size={17} /><input value={courseSearch} onChange={(event) => setCourseSearch(event.target.value)} placeholder="Search courses, topics, or levels" aria-label="Search courses" /></label>
              <label className="individual-filter-label">Category
                <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                  <option value="all">All categories</option>
                  {courseCategories.map((category) => <option value={category} key={category}>{category}</option>)}
                </select>
              </label>
              <label className="individual-filter-label">Sort by
                <select value={courseSort} onChange={(event) => setCourseSort(event.target.value)}>
                  <option value="recommended">Recommended</option>
                  {section === 'my-courses' && <option value="progress">Most progress</option>}
                  <option value="name">Course name</option>
                </select>
              </label>
            </div>
            <div className="individual-course-grid">
              {visibleCourses.map((item) => {
                const lessonCount = Number(item.lessonCount) || 0;
                const assignmentCount = Number(item.assignmentCount) || 0;
                return (
                  <article className="individual-course-card" key={item.id}>
                    <div className="individual-course-card-media">
                      {item.thumbnailUrl
                        ? <img className="individual-course-thumbnail" src={item.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                        : <div className="individual-course-thumbnail-fallback" aria-hidden="true"><BookOpen size={32} /></div>}
                    </div>
                    <div className="individual-course-card-body">
                      <div className="individual-course-card-tags">
                        <span className="individual-tag">{item.category || item.level}</span>
                        {item.progressPercent === 100 && <span className="individual-complete-tag"><CheckCircle2 size={13} /> Completed</span>}
                      </div>
                      <h3>{item.title}</h3>
                      {item.description && <p>{item.description}</p>}
                      <div className="individual-course-meta">
                        <strong>{lessonCount + assignmentCount} materials</strong>
                        <span>{lessonCount} lessons</span>
                        <span>{assignmentCount} assignments</span>
                      </div>
                      {item.enrollmentId && (
                        <div className="individual-card-progress">
                          <span><b>Learning progress</b><strong>{item.progressPercent}%</strong></span>
                          <div role="progressbar" aria-label={`${item.title} learning progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progressPercent}>
                            <i style={{ width: `${item.progressPercent}%` }} />
                          </div>
                        </div>
                      )}
                      {item.enrollmentId
                        ? <button className="individual-button" onClick={() => openCourse(item.id)}>{item.progressPercent === 100 ? 'Review course' : item.progressPercent > 0 ? 'Continue course' : 'Start learning'}</button>
                        : <button className="individual-button" onClick={() => enroll(item.id)} disabled={busy}>Enroll for free</button>}
                    </div>
                  </article>
                );
              })}
            </div>
            {catalogLoading && <div className="individual-empty" role="status">Loading your courses…</div>}
            {!catalogLoading && visibleCourses.length === 0 && (
              <div className="individual-empty">
                {section === 'my-courses' && !enrolledCourses.length
                  ? <>You have not enrolled in a course yet. <button className="individual-inline-link" onClick={() => setSection('catalog')}>Explore the course catalog</button></>
                  : courses.length === 0
                    ? 'No courses are published yet. Please check back soon.'
                    : 'No courses match your search. Try another keyword or category.'}
              </div>
            )}
          </section>
        )}

        {section === 'assistant' && <IndividualCourseAssistant key="learning-assistant" />}

        {section === 'certificates' && (
          <section className="individual-course-catalog">
            <div className="individual-section-head"><div><h2>Your certificates</h2><p>Each certificate includes a QR code that links to its public authenticity check.</p></div></div>
            {certificates.length
              ? <div className="individual-certificate-grid">{certificates.map((certificate) => <CertificateCard key={certificate.id} certificate={certificate} />)}</div>
              : <div className="individual-empty">Certificates for completed courses will appear here after payment confirmation.</div>}
          </section>
        )}
      </main>
      </div>
      {enrollmentCelebration && (
        <div className="individual-enrollment-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setEnrollmentCelebration('');
        }}>
          <section
            className="individual-enrollment-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="individual-enrollment-title"
            aria-describedby="individual-enrollment-description"
          >
            <span className="individual-enrollment-icon"><PartyPopper size={28} /></span>
            <h2 id="individual-enrollment-title">Congratulations!</h2>
            <p id="individual-enrollment-description"><strong>{enrollmentCelebration}</strong> is now in your learning space. Your lessons and course materials are unlocked.</p>
            <button type="button" autoFocus className="individual-button" onClick={() => setEnrollmentCelebration('')}>Start learning</button>
          </section>
        </div>
      )}
    </div>
  );
}

function AssignmentCard({ assignment, busy, onSubmit }) {
  const [answer, setAnswer] = useState(assignment.submission?.answer || '');
  const passed = assignment.submission?.passed;
  const awaitingReview = assignment.submission?.status === 'review';
  return (
    <article className="individual-assignment">
      <div><b>{assignment.title}</b><span>{assignment.isRequired ? 'Required' : 'Optional'} · Pass mark {assignment.passMark}/{assignment.maxScore}</span><p>{assignment.instructions}</p></div>
      {assignment.submission?.status === 'graded' && (
        <p className={passed ? 'assignment-result passed' : 'assignment-result'}>
          Score: {assignment.submission.score}/{assignment.maxScore}. {assignment.submission.gradingMethod === 'ai' ? 'Instant AI marking. ' : ''}{assignment.submission.feedback || (passed ? 'Passed.' : 'You may submit a new attempt.')}
        </p>
      )}
      {assignment.submission?.status === 'submitted' && <p className="assignment-result">Submitted for grading.</p>}
      {awaitingReview && <p className="assignment-result">Your submission is saved and waiting for an administrator to review it.</p>}
      {!passed && assignment.submission?.status !== 'submitted' && !awaitingReview && (
        <form onSubmit={(event) => { event.preventDefault(); onSubmit(assignment.id, answer); }}>
          <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={20000} required placeholder="Write your assignment response" />
          <button className="individual-button" disabled={busy}>Submit for grading</button>
        </form>
      )}
    </article>
  );
}

const styles = `
html,body,#root{min-width:0}
.individual-page{display:flex;min-height:100vh;background:#f4f7f5;color:#17231b;font-family:Inter,system-ui,sans-serif}
.individual-workspace{flex:1;min-width:0}
.individual-sidebar{position:sticky;top:0;z-index:30;display:flex;flex:0 0 272px;flex-direction:column;width:272px;height:100vh;height:100dvh;min-height:0;overflow:hidden;border-right:1px solid #e1e9e3;background:#fff;color:#173c2b;padding:22px 17px 17px}
.individual-sidebar-brand{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 4px 19px;border-bottom:1px solid #e8eee9}
.individual-brand-lockup{display:flex;align-items:center;gap:12px;min-width:0}
.individual-brand-mark.sk-brand-lockup{display:inline-flex;flex-direction:row;align-items:center;justify-content:center;flex:none;width:46px;height:46px;gap:0;overflow:hidden;border-radius:13px;background:#fff}
.individual-brand-mark.sk-brand-lockup img{width:46px;height:46px;max-width:none;object-fit:contain;border-radius:13px}
.individual-brand-name{color:#173c2b;font-size:21px;font-weight:780;letter-spacing:-.045em;white-space:nowrap}
.individual-brand-name>span{color:#288055}
.individual-navigation{display:flex;flex:1;flex-direction:column;align-items:stretch;gap:5px;min-height:0;overflow-y:auto;margin:22px 0 15px;padding:0;border:0;background:transparent}
.individual-nav-label{margin:0 0 8px;padding:0 10px;color:#859188;font-size:10px;font-weight:800;letter-spacing:.13em;text-transform:uppercase}
.individual-navigation button{display:flex;width:100%;align-items:center;justify-content:flex-start;gap:11px;min-height:46px;border:0;border-radius:11px;background:transparent;color:#53645a;padding:11px 12px;text-align:left;cursor:pointer;font:inherit;font-size:13px;font-weight:650;transition:background .16s ease,color .16s ease,box-shadow .16s ease}
.individual-navigation button span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.individual-navigation button.active{background:#17653e;color:#fff;box-shadow:0 4px 10px #17653e25}
.individual-navigation button:hover:not(.active){background:#e8f1e9;color:#1b6039}
.individual-navigation button:focus-visible,.individual-sign-out:focus-visible,.individual-menu-button:focus-visible,.individual-sidebar-close:focus-visible,.individual-button:focus-visible{outline:3px solid #e6bf63;outline-offset:2px}
.individual-sidebar-footer{display:grid;flex:none;gap:11px;padding-top:15px;border-top:1px solid #e8eee9}
.individual-profile{display:flex;align-items:center;gap:10px;min-width:0}
.individual-profile-avatar{display:grid;place-items:center;flex:none;width:39px;height:39px;border:1px solid #d5e7db;border-radius:50%;background:#eaf4ed;color:#216b40;font-size:12px;font-weight:800}
.individual-profile-copy{display:grid;gap:2px;min-width:0;max-width:190px}
.individual-profile-copy strong,.individual-profile-copy small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.individual-profile-copy strong{color:#1d3024;font-size:12px;font-weight:750}
.individual-profile-copy small{color:#75847a;font-size:10px}
.individual-sign-out{display:flex;width:100%;align-items:center;gap:10px;min-height:43px;border:1px solid #f2d3cf;border-radius:10px;background:#fff;color:#a33d32;padding:10px 12px;text-align:left;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.individual-sign-out:hover{background:#fff0ee;color:#8f2f25}
.individual-sidebar-close,.individual-menu-button{display:none}
.individual-sidebar-backdrop{display:none}
.individual-topbar{position:sticky;top:0;z-index:20;display:flex;min-height:70px;align-items:center;gap:14px;border-bottom:1px solid #e1e9e3;background:#fff;color:#173c2b;padding:12px clamp(20px,3vw,42px);box-shadow:0 6px 24px #102f200d}
.individual-topbar-context{display:grid;gap:3px}
.individual-topbar-context small{color:#819087;font-size:9px;font-weight:800;letter-spacing:.14em}
.individual-topbar-context strong{color:#244331;font-size:15px;font-weight:750}
.individual-mobile-brand{display:none}
.individual-main{width:min(100%,1400px);min-width:0;margin:0 auto;padding:0 34px 48px}.individual-lesson-title>span,.individual-certificate-checkout>div>span{font-size:10px;letter-spacing:.13em;color:#62806b;font-weight:800}.individual-alert{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:20px 0;padding:13px 15px;border-radius:10px;background:#e8f4eb;color:#1c603b}.individual-alert.error{background:#fff1ed;color:#9e3320}.individual-alert button{border:0;background:none;color:inherit;cursor:pointer}
.individual-header{min-height:168px;margin:23px 0 20px;padding:24px 28px;border:0;border-radius:22px;background:linear-gradient(118deg,#143f2e 0%,#1d5a3b 70%,#2d704b 100%);box-shadow:0 16px 38px #123d2e20;display:flex;align-items:center;justify-content:space-between;gap:24px;color:#fff}
.individual-heading-copy{max-width:650px;min-width:0}
.individual-header .individual-heading-copy>small{font-size:10px;letter-spacing:.16em;color:#c7e4cf;font-weight:800}
.individual-header h1{margin:7px 0 8px;color:#fff;font-size:clamp(24px,3vw,34px);line-height:1.12;letter-spacing:-.035em}
.individual-heading-copy p{max-width:580px;margin:0;color:#d7e8dc;font-size:13px;line-height:1.6}
.individual-welcome-card{display:flex;align-items:center;gap:13px;min-width:250px;padding:14px 16px;border:1px solid #ffffff35;border-radius:16px;background:#ffffff14}
.individual-welcome-avatar{display:grid;place-items:center;flex:none;width:48px;height:48px;border:2px solid #ffffff55;border-radius:50%;background:#e6b64e;color:#173c2b;font-size:14px;font-weight:850}
.individual-welcome-card>span:last-child{display:grid;gap:3px}
.individual-welcome-card small{color:#c7e4cf;font-size:9px;font-weight:800;letter-spacing:.13em}
.individual-welcome-card strong{color:#fff;font-size:15px}
.individual-welcome-card>span:last-child>span{color:#e1eee4;font-size:10px}
.individual-alert{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:20px 0;padding:13px 15px;border-radius:10px;background:#e8f4eb;color:#1c603b}.individual-alert.error{background:#fff1ed;color:#9e3320}.individual-alert button{border:0;background:none;color:inherit;cursor:pointer}
.individual-section-head{display:flex;justify-content:space-between;align-items:center;margin:26px 0 18px}.individual-section-head h2{margin:0 0 6px;font-size:22px}.individual-section-head p,.individual-course-heading p{color:#6b786d;margin:0}.individual-section-head>button,.individual-back{border:1px solid #d6e0d8;border-radius:9px;background:#fff;padding:9px 13px;color:#315b40;cursor:pointer}.individual-section-head>button:disabled{opacity:.55;cursor:wait}
.individual-learning-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:20px 0}.individual-learning-summary article{display:grid;gap:4px;padding:17px 19px;border:1px solid #e1e9e3;border-radius:12px;background:#fff}.individual-learning-summary strong{font-size:23px;color:#226840}.individual-learning-summary span{font-size:12px;color:#758078}
.individual-course-filters{display:flex;align-items:end;gap:12px;margin:18px 0}.individual-course-search{display:flex;align-items:center;gap:8px;flex:1;min-width:170px;border:1px solid #d6e0d8;border-radius:9px;background:#fff;padding:0 11px;color:#728076}.individual-course-search input{width:100%;border:0;outline:0;background:transparent;padding:11px 0;font:inherit;font-size:13px;color:#24362a}.individual-filter-label{display:grid;gap:5px;color:#708074;font-size:10px;font-weight:750}.individual-filter-label select{min-width:145px;border:1px solid #d6e0d8;border-radius:9px;background:#fff;padding:10px;color:#315b40;font:inherit;font-size:12px}
.individual-course-card{position:relative}.individual-complete-tag{display:inline-flex;align-items:center;gap:4px;color:#287343;font-size:10px;font-weight:750;margin:10px 0 -7px}
.individual-inline-link{border:0;background:none;color:#17653e;text-decoration:underline;font:inherit;cursor:pointer}
.individual-course-thumbnail{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin-bottom:12px;background:#edf3ee}
.individual-course-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}.individual-course-card{background:#fff;border:1px solid #e2e9e3;border-radius:15px;padding:20px;box-shadow:0 5px 18px #183a2110;display:flex;flex-direction:column;min-height:235px}.individual-tag{display:inline-flex;width:max-content;background:#eaf4ed;color:#347147;border-radius:99px;padding:5px 9px;font-size:11px;font-weight:700}.individual-course-card h3{margin:14px 0 7px;font-size:18px}.individual-course-card p{color:#6c786f;font-size:13px;line-height:1.55;flex:1}.individual-course-meta{display:flex;gap:12px;color:#748078;font-size:11px;margin:8px 0 14px}.individual-card-progress,.individual-progress>div{height:7px;border-radius:10px;background:#e9eee9;overflow:hidden}.individual-card-progress{margin:0 0 14px}.individual-card-progress span{display:block;font-size:11px;margin-bottom:7px;color:#586c5d}.individual-card-progress i,.individual-progress i{height:100%;display:block;background:#318452;border-radius:10px}
.individual-button{display:inline-flex;justify-content:center;align-items:center;border:0;border-radius:9px;background:#17653e;color:#fff;padding:11px 15px;text-decoration:none;font:inherit;font-size:13px;font-weight:750;cursor:pointer}.individual-button:disabled{opacity:.55;cursor:not-allowed}.individual-button.secondary{border:1px solid #d4dfd6;color:#285d3b;background:#fff}.individual-empty{margin-top:24px;padding:36px 20px;text-align:center;border:1px dashed #cbd9ce;border-radius:14px;color:#708074;background:#fff}
.individual-course-view{max-width:1120px;margin:22px auto}.individual-back{margin-bottom:20px}.individual-course-heading{display:flex;justify-content:space-between;gap:30px;align-items:center;background:#fff;padding:24px;border:1px solid #e1e9e3;border-radius:16px}.individual-course-heading h2{font-size:28px;margin:10px 0}.individual-progress{min-width:190px;display:grid;gap:5px;text-align:right}.individual-progress strong{font-size:27px;color:#24683e}.individual-progress span{font-size:11px;color:#6b786d}.individual-progress>div{margin-top:6px}.individual-learning-grid{display:grid;grid-template-columns:280px 1fr;gap:18px;margin-top:18px}.individual-content-list,.individual-lesson-panel,.individual-assignments,.individual-certificate-checkout{background:#fff;border:1px solid #e2e9e3;border-radius:15px;padding:20px}.individual-content-list h3,.individual-assignments h3{margin:0 0 14px}.individual-content-list>button{width:100%;display:flex;gap:10px;text-align:left;border:0;border-radius:9px;background:transparent;padding:11px 8px;color:#46564a;cursor:pointer}.individual-content-list>button.selected{background:#edf5ef;color:#1d6b3b}.individual-content-list>button>span:first-child{padding-top:2px}.individual-content-list>button small{display:block;color:#8b968d;font-size:9px;margin-top:3px}.individual-lesson-panel{min-height:320px}.individual-lesson-title h3{font-size:21px;margin:6px 0}.individual-lesson-title p{color:#718075}.individual-text-content{white-space:pre-wrap;line-height:1.7;color:#36453a;padding:15px;background:#f8faf8;border-radius:10px;margin:15px 0}.individual-pdf,.individual-video{width:100%;height:440px;border:1px solid #e1e7e2;border-radius:10px;margin:12px 0}.individual-video{height:auto;max-height:520px;background:#101813}.individual-assignments{margin-top:18px}.individual-assignment{border-top:1px solid #edf0ed;padding:16px 0}.individual-assignment>div>span{display:block;color:#748078;font-size:11px;margin:5px 0}.individual-assignment p{color:#6c786f;font-size:13px;white-space:pre-wrap}.individual-assignment textarea{width:100%;min-height:110px;box-sizing:border-box;padding:12px;border:1px solid #d9e2db;border-radius:9px;font:inherit}.individual-assignment form{display:grid;gap:10px}.assignment-result.passed{color:#217642;font-weight:700}
.individual-certificate-checkout{display:flex;align-items:center;justify-content:space-between;gap:25px;margin-top:18px;background:#f0f7f1}.individual-certificate-checkout h3{margin:6px 0}.individual-certificate-checkout p{max-width:580px;color:#6e7c71;font-size:13px}.individual-certificate-checkout form{display:grid;min-width:210px;gap:8px}.individual-certificate-checkout form strong{font-size:21px}.individual-certificate-checkout input{border:1px solid #d3dfd5;border-radius:8px;padding:10px;font:inherit}.individual-certificate-checkout small{color:#56745e}
.individual-certificate-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px}.individual-certificate{position:relative;background:#fff;border:8px double var(--certificate-accent);padding:30px;text-align:center;min-height:300px;box-sizing:border-box;color:#23372a}.certificate-top{display:flex;justify-content:center;align-items:center;gap:9px;color:#68806c;font-size:9px;letter-spacing:.16em;font-weight:800}.certificate-top img{max-width:65px;max-height:48px;object-fit:contain}.individual-certificate h2{color:var(--certificate-primary);font-family:Georgia,serif;font-size:25px;margin:22px 0 10px}.individual-certificate>p{color:#6c786f;line-height:1.6}.individual-certificate>strong{display:block;font-family:Georgia,serif;font-size:24px;margin:10px}.individual-certificate h3{font-family:Georgia,serif;color:var(--certificate-primary)}.certificate-bottom{display:flex;justify-content:space-between;align-items:end;text-align:left;margin-top:20px}.certificate-bottom>div{display:grid;gap:5px}.certificate-bottom span,.certificate-bottom small{font-size:10px;color:#708074}.certificate-bottom code{font-size:13px;color:var(--certificate-primary);font-weight:800}.certificate-qr{width:70px;height:70px}.print-button{margin-top:16px}
.individual-lesson-navigation{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:22px;padding-top:16px;border-top:1px solid #edf0ed}.individual-lesson-navigation .individual-button{gap:6px}.individual-lesson-navigation>span{color:#708074;font-size:11px}
.individual-image{display:block;max-width:100%;max-height:620px;object-fit:contain;margin:16px auto;border:1px solid #e1e7e2;border-radius:10px}
.individual-course-tabs{display:flex;gap:8px;margin:18px 0 4px;padding-bottom:10px;border-bottom:1px solid #e1e9e3;overflow:auto}
.individual-course-tabs button{display:inline-flex;align-items:center;gap:7px;flex-shrink:0;border:1px solid #dfe8e1;border-radius:9px;background:#fff;padding:10px 13px;color:#516257;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.individual-course-tabs button.active{border-color:#9fc6a8;background:#edf6ef;color:#1c673a}
.individual-content-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}.individual-content-heading h3{margin:0}.individual-content-heading>span{font-size:10px;color:#748078}
.individual-material-filters{display:flex;flex-wrap:wrap;gap:5px;margin:14px 0}.individual-material-filters button{border:1px solid #e0e8e1;border-radius:7px;background:#fff;padding:6px 8px;color:#58685d;font:inherit;font-size:10px;cursor:pointer}.individual-material-filters button.active{background:#e9f4eb;border-color:#a6cbae;color:#21653a;font-weight:750}
.individual-unit{border-top:1px solid #edf0ed;padding:8px 0}.individual-unit-button{width:100%;display:flex;align-items:flex-start;gap:9px;text-align:left;border:0;border-radius:8px;background:transparent;padding:9px 5px;color:#405047;font:inherit;cursor:pointer}.individual-unit-button.selected,.individual-unit-button:hover{background:#f0f6f1}.individual-unit-button>span:first-child{padding-top:2px;color:#428052}.individual-unit-button b,.individual-unit-button small{display:block}.individual-unit-button b{font-size:12px}.individual-unit-button small{margin-top:4px;color:#7a877d;font-size:10px}.individual-unit.locked .individual-unit-button{color:#96a097;cursor:not-allowed}.individual-unit.locked .individual-unit-button>span:first-child{color:#9aa39c}
.individual-unit-items{padding-left:12px}.individual-subtopic{margin:5px 0 10px}.individual-subtopic h4,.individual-unit-tasks h4{margin:8px 0 5px;color:#7b887e;font-size:10px;text-transform:uppercase;letter-spacing:.06em}
.individual-outline-item{width:100%;display:flex;align-items:flex-start;gap:8px;text-align:left;border:0;border-radius:7px;background:transparent;padding:8px;color:#516157;font:inherit;font-size:11px;cursor:pointer}.individual-outline-item:hover,.individual-outline-item.selected{background:#eaf4ec;color:#1e6c3a}.individual-outline-item>span{flex:1;min-width:0}.individual-outline-item small{display:block;margin-top:4px;color:#849087;font-size:9px}.individual-unit-empty{color:#7b887e;font-size:11px}
.individual-assignments{margin-top:18px}.individual-unit-tasks{margin:8px 0 18px}.individual-unit-tasks h4{font-size:12px;text-transform:none;letter-spacing:0;color:#526357}.individual-assignment{scroll-margin-top:24px}
.individual-course-assistant,.individual-leaderboard{margin:20px auto;background:#fff;border:1px solid #e2e9e3;border-radius:15px;padding:22px}.individual-assistant-prompts{display:flex;flex-wrap:wrap;gap:8px;margin:-4px 0 15px}.individual-assistant-prompts button{border:1px solid #dce8de;border-radius:99px;background:#f7faf7;color:#3d6548;padding:8px 11px;font:inherit;font-size:11px;cursor:pointer}.individual-assistant-prompts button:hover{border-color:#9fc6a8;background:#edf6ef}.individual-assistant-prompts button:disabled{opacity:.55;cursor:not-allowed}.individual-course-assistant>header,.leaderboard-heading{display:flex;align-items:flex-start;gap:12px}.individual-assistant-icon{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;background:#edf5ef;color:#21653a}.individual-course-assistant>header>div:last-child{flex:1}.individual-course-assistant>header span,.leaderboard-winner small{font-size:9px;letter-spacing:.13em;color:#698072;font-weight:800}.individual-course-assistant h2,.leaderboard-heading h2{margin:4px 0;font-size:20px}.individual-course-assistant>header p,.leaderboard-heading p{margin:0;color:#748078;font-size:12px}.individual-assistant-notice{display:flex;align-items:center;gap:7px;padding:10px 12px;border-radius:9px;background:#f1f7f2;color:#647368;font-size:11px}.individual-assistant-messages{display:grid;gap:12px;max-height:460px;overflow:auto;margin:15px 0}.individual-assistant-empty{display:grid;justify-items:center;gap:8px;padding:34px 15px;color:#6b7b70;text-align:center}.individual-assistant-empty svg{color:#35804d}.individual-assistant-empty span{font-size:12px}.individual-assistant-message{display:flex;gap:9px;padding:12px;border:1px solid #e8eee9;border-radius:10px}.individual-assistant-avatar{display:grid;place-items:center;flex:none;width:27px;height:27px;border-radius:50%;background:#eef5ef;color:#36774a}.individual-assistant-message.user .individual-assistant-avatar{background:#eef2f8;color:#4b658d}.individual-assistant-message>div{min-width:0}.individual-assistant-message b{font-size:11px}.individual-assistant-message p{white-space:pre-wrap;line-height:1.55;color:#425147;font-size:12px}.individual-assistant-message small{color:#718077;font-size:10px}.individual-assistant-pending,.individual-assistant-error{font-size:12px;color:#69796e}.individual-assistant-error{color:#a03923}.individual-assistant-form{display:grid;grid-template-columns:1fr auto;gap:9px}.individual-assistant-form textarea{min-height:55px;resize:vertical;border:1px solid #d7e1d9;border-radius:9px;padding:11px;font:inherit;font-size:12px}.individual-assistant-form .individual-button{align-self:end;gap:6px}
.leaderboard-heading{justify-content:space-between;align-items:center}.leaderboard-heading>div{flex:1}.leaderboard-heading .individual-button{gap:6px}.leaderboard-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px;margin:18px 0}.leaderboard-stats article{display:grid;gap:6px;padding:15px;border:1px solid #e1e9e3;border-radius:11px;background:#f8faf8}.leaderboard-stats article>span{display:flex;align-items:center;gap:6px;color:#627368;font-size:10px;font-weight:750}.leaderboard-stats article>span svg{color:#36804c}.leaderboard-stats strong{font-size:22px;color:#1d6039}.leaderboard-stats small{color:#718077;font-size:10px;line-height:1.4}.leaderboard-winner{position:relative;display:flex;align-items:center;gap:14px;overflow:hidden;padding:18px;margin:10px 0 16px;border:1px solid #ead9a9;border-radius:12px;background:linear-gradient(110deg,#fff8e4,#fffdf5 70%);color:#ab7b16;animation:championReveal .55s ease-out both}.leaderboard-winner>svg{flex:none;animation:trophyLift 1.6s ease-in-out infinite}.leaderboard-winner>div{display:grid;gap:3px}.leaderboard-winner strong{color:#624915;font-size:17px}.leaderboard-winner>div>span{color:#7c6a45;font-size:10px}.winner-sparkle{position:absolute;color:#d09d32;animation:sparkleFloat 2s ease-in-out infinite}.sparkle-one{right:33px;top:7px}.sparkle-two{right:67px;bottom:8px;animation-delay:.7s}.winner-confetti{margin-left:auto;color:#cf9d32;font-size:17px;animation:sparkleFloat 2.4s ease-in-out infinite}.leaderboard-table-wrap{overflow:auto;border:1px solid #e4ebe5;border-radius:10px}.leaderboard-table{width:100%;border-collapse:collapse;min-width:500px}.leaderboard-table th,.leaderboard-table td{padding:12px 14px;text-align:left;border-bottom:1px solid #edf0ed;font-size:11px}.leaderboard-table th{background:#f7faf7;color:#78857b;font-size:9px;text-transform:uppercase;letter-spacing:.06em}.leaderboard-table td{color:#4b5c50}.leaderboard-table tbody tr:last-child td{border-bottom:0}.leaderboard-table .current-learner{background:#edf6ef}.leaderboard-table .current-learner td{color:#1f6039;font-weight:700}.leaderboard-medal{display:inline-flex;align-items:center;gap:4px;font-weight:750}.leaderboard-medal.rank-1{color:#bd8c23}.leaderboard-medal.rank-2{color:#75838b}.leaderboard-medal.rank-3{color:#a66b42}.leaderboard-you{margin-left:7px;border-radius:99px;background:#d8ecdc;padding:3px 6px;font-size:9px}.leaderboard-empty{padding:20px;text-align:center;color:#718077;font-size:12px}.leaderboard-error{color:#a03923;font-size:12px}.leaderboard-updated{text-align:right;color:#7b877e;font-size:10px}
@keyframes trophyLift{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-5px) rotate(4deg)}}@keyframes sparkleFloat{0%,100%{transform:translateY(0) scale(.8);opacity:.55}50%{transform:translateY(-5px) scale(1.1);opacity:1}}@keyframes championReveal{from{transform:translateY(8px);opacity:0}to{transform:translateY(0);opacity:1}}
@media(prefers-reduced-motion:reduce){.leaderboard-winner,.leaderboard-winner>svg,.winner-sparkle,.winner-confetti{animation:none}}
html.dark-theme .individual-page{background:#0b1410;color:#e8f0ea}
html.dark-theme .individual-assistant-prompts button{background:#1b3022;border-color:#38523e;color:#c7e0cc}
html.dark-theme .individual-assistant-prompts button:hover{background:#233b2a;border-color:#5f9069}
html.dark-theme .individual-assistant-notice{background:#1b3022;color:#c1d2c4}
html.dark-theme .individual-assistant-message{border-color:#2b4033}
html.dark-theme .individual-assistant-message p,html.dark-theme .individual-assistant-message small,html.dark-theme .individual-assistant-empty,html.dark-theme .individual-assistant-pending{color:#c4d2c7}
html.dark-theme .individual-header{border-color:#293a30}
html.dark-theme .individual-header small,html.dark-theme .individual-lesson-title>span,html.dark-theme .individual-certificate-checkout>div>span{color:#a7c7ae}
html.dark-theme .individual-sidebar,html.dark-theme .individual-topbar{background:#101d15;border-color:#2b4033;color:#e8f0ea}
html.dark-theme .individual-sidebar-brand,html.dark-theme .individual-sidebar-footer{border-color:#2b4033}
html.dark-theme .individual-brand-name,html.dark-theme .individual-profile-copy strong{color:#e8f0ea}
html.dark-theme .individual-brand-name>span{color:#8ed1a7}
html.dark-theme .individual-nav-label,html.dark-theme .individual-topbar-context small{color:#9baea0}
html.dark-theme .individual-topbar-context strong{color:#e8f0ea}
html.dark-theme .individual-navigation button{color:#c4d2c7}
html.dark-theme .individual-navigation button.active{background:#246b43;color:#fff}
html.dark-theme .individual-sign-out{background:#301e1c;border-color:#65403a;color:#ffc9c1}
html.dark-theme .individual-sign-out:hover{background:#472521;color:#fff}
html.dark-theme .individual-profile-avatar{background:#1b3524;border-color:#385b40;color:#c7f0d2}
html.dark-theme .individual-section-head p,html.dark-theme .individual-course-heading p,html.dark-theme .individual-course-card p,html.dark-theme .individual-course-meta,html.dark-theme .individual-progress span{color:#aab8ad}
html.dark-theme .individual-section-head>button,html.dark-theme .individual-back,html.dark-theme .individual-course-heading,html.dark-theme .individual-learning-summary article,html.dark-theme .individual-course-search,html.dark-theme .individual-filter-label select,html.dark-theme .individual-course-card,html.dark-theme .individual-empty,html.dark-theme .individual-content-list,html.dark-theme .individual-lesson-panel,html.dark-theme .individual-assignments,html.dark-theme .individual-certificate-checkout,html.dark-theme .individual-course-tabs button,html.dark-theme .individual-course-assistant,html.dark-theme .individual-leaderboard{background:#14231a;border-color:#2b4033;color:#e8f0ea}
html.dark-theme .individual-learning-summary strong,html.dark-theme .individual-progress strong,html.dark-theme .individual-course-card h3,html.dark-theme .individual-course-heading h2,html.dark-theme .individual-section-head h2,html.dark-theme .individual-content-list h3,html.dark-theme .individual-assignments h3,html.dark-theme .individual-lesson-title h3,html.dark-theme .individual-course-assistant h2,html.dark-theme .leaderboard-heading h2{color:#e8f0ea}
html.dark-theme .individual-course-search input,html.dark-theme .individual-filter-label select,html.dark-theme .individual-assignment textarea,html.dark-theme .individual-completion-check input,html.dark-theme .individual-certificate-checkout input,html.dark-theme .individual-assistant-form textarea{background:#0f1b14;border-color:#3a5141;color:#e8f0ea}
html.dark-theme .individual-course-search input::placeholder,html.dark-theme .individual-assistant-form textarea::placeholder{color:#91a398}
html.dark-theme .individual-tag,html.dark-theme .individual-material-filters button.active,html.dark-theme .individual-outline-item:hover,html.dark-theme .individual-outline-item.selected,html.dark-theme .individual-unit-button.selected,html.dark-theme .individual-unit-button:hover,html.dark-theme .individual-course-tabs button.active{background:#1d3b29;border-color:#3a7650;color:#c7f0d2}
html.dark-theme .individual-material-filters button,html.dark-theme .individual-button.secondary{background:#17291e;border-color:#3a5141;color:#d4ead8}
html.dark-theme .individual-text-content,html.dark-theme .individual-assistant-notice,html.dark-theme .leaderboard-stats article{background:#0f1b14;border-color:#2b4033;color:#d4e4d7}
html.dark-theme .individual-text-content,html.dark-theme .individual-assistant-message p,html.dark-theme .individual-assignment p,html.dark-theme .individual-course-assistant>header p,html.dark-theme .leaderboard-heading p,html.dark-theme .individual-outline-item,html.dark-theme .individual-unit-button{color:#c4d2c7}
html.dark-theme .individual-assistant-message,html.dark-theme .leaderboard-table-wrap{background:#111d15;border-color:#2b4033}
html.dark-theme .leaderboard-table th,html.dark-theme .leaderboard-table td{background:#14231a;border-color:#2b4033;color:#cad8cd}
html.dark-theme .leaderboard-table .current-learner{background:#1b3524}
html.dark-theme .individual-menu-button,html.dark-theme .individual-sidebar-close{border-color:#395443;background:#14231a;color:#d9ebdd}
html.dark-theme .individual-progress>div{background:#273a2d}
html.dark-theme .individual-alert{background:#173622;color:#c7f0d2}
html.dark-theme .individual-alert.error{background:#3a201a;color:#fecaca}
html.dark-theme .individual-inline-link{color:#91d5a5}
html.dark-theme .individual-assistant-error,html.dark-theme .leaderboard-error{color:#fca5a5}
html.dark-theme .leaderboard-winner{border-color:#745f2e;background:linear-gradient(110deg,#352d19,#282416 70%);color:#e8c66c}
.individual-menu-button{width:42px;height:42px;place-items:center;flex:none;border:1px solid #d6e0d8;border-radius:11px;background:#fff;color:#315b40;cursor:pointer}
.individual-menu-button:hover,.individual-sidebar-close:hover{border-color:#8bb89a;background:#f0f7f1}
.individual-sidebar-close{width:36px;height:36px;place-items:center;flex:none;border:1px solid #d6e0d8;border-radius:10px;background:#fff;color:#53645a;cursor:pointer}
.individual-settings-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));align-items:start;gap:18px;margin:22px 0}
.individual-settings-card{display:grid;gap:15px;padding:22px;border:1px solid #e2e9e3;border-radius:15px;background:#fff;box-shadow:0 5px 18px #183a2110}
.individual-settings-card>div:first-child h2{margin:0 0 5px;font-size:19px}.individual-settings-card>div:first-child p{margin:0;color:#718075;font-size:12px}
.individual-settings-card label{display:grid;gap:6px;color:#425549;font-size:12px;font-weight:700}
.individual-settings-card input,.individual-settings-card textarea{box-sizing:border-box;width:100%;border:1px solid #d6e0d8;border-radius:9px;background:#fff;padding:11px 12px;color:#24362a;font:inherit;font-size:13px;font-weight:400}
.individual-settings-card textarea{resize:vertical;min-height:96px}.individual-settings-card input[readonly]{background:#f3f6f3;color:#748078}
.individual-settings-card label small{color:#78857b;font-size:10px;font-weight:400;line-height:1.5}
.individual-settings-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.individual-course-card{overflow:hidden;padding:0;min-height:100%;border-radius:16px;box-shadow:0 6px 20px #183a2110}
.individual-course-card-media{aspect-ratio:16/8.5;overflow:hidden;background:#e8f0e9}
.individual-course-thumbnail{width:100%;height:100%;margin:0;border-radius:0;object-fit:cover}
.individual-course-thumbnail-fallback{display:grid;width:100%;height:100%;place-items:center;background:linear-gradient(135deg,#e1eee4,#f2f6f2);color:#4b815b}
.individual-course-card-body{display:flex;flex:1;flex-direction:column;align-items:stretch;padding:19px}
.individual-course-card-tags{display:flex;flex-wrap:wrap;align-items:center;gap:7px;min-height:26px}
.individual-course-card .individual-complete-tag{margin:0}
.individual-course-card h3{margin:13px 0 6px;font-size:18px;line-height:1.3;letter-spacing:-.02em}
.individual-course-card p{display:block;min-height:0;margin:0 0 16px;overflow:visible}
.individual-course-meta{flex-wrap:wrap;gap:7px 12px;margin:0 0 14px}
.individual-course-meta strong{color:#365744;font-size:11px}
.individual-card-progress{height:auto;margin-top:auto;padding-top:12px;background:transparent;overflow:visible}
.individual-card-progress>span{display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;color:#66776a}
.individual-card-progress>span b{font-size:11px}
.individual-card-progress>span strong{color:#24683e;font-size:12px;font-variant-numeric:tabular-nums}
.individual-card-progress>div{height:7px;border-radius:10px;background:#e4ece5;overflow:hidden}
.individual-course-card-body>.individual-button{width:100%;margin-top:13px}
.individual-gradebook{margin:18px 0;padding:24px;border:1px solid #e1e9e3;border-radius:16px;background:#fff}
.individual-gradebook-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;padding-bottom:18px;border-bottom:1px solid #e8eee9}
.individual-gradebook-heading h3{margin:0 0 6px;font-size:21px;color:#203a2b}
.individual-gradebook-heading p{margin:0;color:#6b786d;font-size:13px;line-height:1.55}
.individual-gradebook-count{flex:none;padding:7px 10px;border:1px solid #d5e5d8;border-radius:999px;background:#f0f7f1;color:#2d6740;font-size:11px;font-weight:750;font-variant-numeric:tabular-nums}
.individual-grade-unit{padding:21px 0 8px;border-bottom:1px solid #e8eee9}
.individual-grade-unit:last-child{border-bottom:0}
.individual-grade-unit>h4{display:grid;gap:5px;margin:0 0 15px;color:#1c3828;font-size:17px}
.individual-grade-unit>h4 span{color:#6b866f;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.individual-grade-topic{margin:0 0 17px}
.individual-grade-topic>h5{margin:0 0 7px;color:#516b58;font-size:12px;font-weight:750}
.individual-grade-assignment{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:9px 16px;padding:13px 0;border-top:1px solid #edf1ed}
.individual-grade-assignment-main{display:grid;gap:5px;min-width:0}
.individual-grade-assignment-main>strong{color:#273a2c;font-size:13px;line-height:1.45}
.individual-grade-assignment-main>span,.individual-grade-feedback>span,.individual-grade-feedback time{color:#758078;font-size:10px;line-height:1.45}
.individual-grade-result{display:flex;align-items:center;gap:10px}
.individual-grade-result>strong{color:#205d39;font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap}
.individual-grade-result>strong span{color:#718075;font-size:11px;font-weight:500}
.individual-grade-status{display:inline-flex;align-items:center;min-height:24px;padding:4px 8px;border:1px solid #d7e5d9;border-radius:999px;background:#f2f7f2;color:#356445;font-size:10px;font-weight:750;white-space:nowrap}
.individual-grade-status.passed{border-color:#b9ddc0;background:#eaf6ed;color:#216b39}
.individual-grade-status.retry{border-color:#f0d7b5;background:#fff7e9;color:#80571d}
.individual-grade-status.pending{border-color:#dbe3e5;background:#f4f7f7;color:#52686a}
.individual-grade-status.locked{border-color:#e1e5e2;background:#f5f6f5;color:#6b746d}
.individual-grade-feedback,.individual-grade-pending{grid-column:1/-1;margin:0}
.individual-grade-feedback{display:grid;grid-template-columns:auto auto;justify-content:start;gap:4px 11px}
.individual-grade-feedback p{grid-column:1/-1;margin:4px 0 0;color:#4f6254;font-size:12px;line-height:1.6;white-space:pre-wrap}
.individual-grade-pending{color:#65776a;font-size:11px;line-height:1.55}
.individual-gradebook-empty{margin:20px 0 0;color:#69796d;font-size:13px}
.individual-grade-courses{display:grid;gap:14px}
.individual-grade-course{min-width:0}
.individual-grade-course>header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:20px 2px 12px;border-bottom:1px solid #e1e9e3}
.individual-grade-course>header h3{margin:8px 0 4px;color:#203a2b;font-size:18px}
.individual-grade-course>header p{margin:0;color:#6b786d;font-size:12px;line-height:1.55}
.individual-grade-course-progress{flex:none;padding:6px 9px;border:1px solid #d5e5d8;border-radius:999px;background:#f0f7f1;color:#2d6740;font-size:10px;font-weight:750;font-variant-numeric:tabular-nums}
.individual-grade-course .individual-gradebook{margin:0;border-top:0;border-top-left-radius:0;border-top-right-radius:0}
.individual-enrollment-backdrop{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:20px;background:#10251caa}
.individual-enrollment-dialog{display:grid;justify-items:center;gap:14px;width:min(100%,440px);box-sizing:border-box;padding:34px 30px;border:1px solid #dce8df;border-radius:22px;background:#fff;color:#203a2b;text-align:center;box-shadow:0 24px 70px #08180f55;animation:enrollmentReveal .44s cubic-bezier(.16,1,.3,1) both}
.individual-enrollment-icon{display:grid;place-items:center;width:58px;height:58px;border:1px solid #cfe5d3;border-radius:18px;background:#eaf5ec;color:#227342;animation:enrollmentSeal .5s cubic-bezier(.16,1,.3,1) .08s both}
.individual-enrollment-dialog h2{margin:0;font-size:26px;letter-spacing:-.03em}
.individual-enrollment-dialog p{max-width:34ch;margin:0;color:#53675a;font-size:14px;line-height:1.6}
.individual-enrollment-dialog p strong{color:#245b38}
.individual-enrollment-dialog .individual-button{margin-top:5px;min-width:160px}
@keyframes enrollmentReveal{from{opacity:0;transform:translateY(12px) scale(.96);filter:blur(4px)}to{opacity:1;transform:translateY(0) scale(1);filter:blur(0)}}
@keyframes enrollmentSeal{from{opacity:0;transform:scale(.75) rotate(-8deg)}to{opacity:1;transform:scale(1) rotate(0)}}
html.dark-theme .individual-grade-course>header{border-color:#2b4033}
html.dark-theme .individual-grade-course>header h3{color:#e8f0ea}
html.dark-theme .individual-grade-course>header p{color:#aab8ad}
html.dark-theme .individual-grade-course-progress{background:#1b3022;border-color:#38523e;color:#c7e0cc}
html.dark-theme .individual-enrollment-dialog{background:#14231a;border-color:#2b4033;color:#e8f0ea}
html.dark-theme .individual-enrollment-dialog p{color:#c4d2c7}
html.dark-theme .individual-enrollment-dialog p strong{color:#b8ebc2}
html.dark-theme .individual-enrollment-icon{background:#1b3524;border-color:#385b40;color:#b8ebc2}
@media(max-width:600px){.individual-grade-course>header{align-items:flex-start;flex-direction:column;gap:9px}.individual-enrollment-dialog{padding:28px 20px}.individual-enrollment-dialog h2{font-size:23px}}
@media(prefers-reduced-motion:reduce){.individual-enrollment-dialog,.individual-enrollment-icon{animation-duration:1ms;animation-iteration-count:1}}
html.dark-theme .individual-course-card-media{background:#1b3022}
html.dark-theme .individual-course-thumbnail-fallback{background:linear-gradient(135deg,#1c3123,#15251b);color:#90c79d}
html.dark-theme .individual-course-meta strong,html.dark-theme .individual-card-progress>span strong{color:#a7d8b2}
html.dark-theme .individual-card-progress>div{background:#273a2d}
html.dark-theme .individual-gradebook{background:#14231a;border-color:#2b4033}
html.dark-theme .individual-gradebook-heading{border-color:#2b4033}
html.dark-theme .individual-gradebook-heading h3,html.dark-theme .individual-grade-unit>h4,html.dark-theme .individual-grade-assignment-main>strong{color:#e8f0ea}
html.dark-theme .individual-gradebook-heading p,html.dark-theme .individual-grade-assignment-main>span,html.dark-theme .individual-grade-feedback>span,html.dark-theme .individual-grade-feedback time,html.dark-theme .individual-grade-pending,html.dark-theme .individual-gradebook-empty{color:#aab8ad}
html.dark-theme .individual-grade-unit,html.dark-theme .individual-grade-assignment{border-color:#2b4033}
html.dark-theme .individual-grade-unit>h4 span,html.dark-theme .individual-grade-topic>h5{color:#a7c7ae}
html.dark-theme .individual-grade-result>strong{color:#a7d8b2}
html.dark-theme .individual-grade-result>strong span,html.dark-theme .individual-grade-feedback p{color:#c4d2c7}
html.dark-theme .individual-gradebook-count{background:#1b3022;border-color:#38523e;color:#c7e0cc}
html.dark-theme .individual-grade-status{background:#1b3022;border-color:#38523e;color:#c7e0cc}
html.dark-theme .individual-grade-status.passed{background:#173622;border-color:#3b7349;color:#b8ebc2}
html.dark-theme .individual-grade-status.retry{background:#382d1a;border-color:#6b532c;color:#f0d28e}
html.dark-theme .individual-grade-status.pending{background:#1c2a2a;border-color:#3a5150;color:#c1d7d4}
html.dark-theme .individual-grade-status.locked{background:#1b211d;border-color:#38403a;color:#c1cbc3}
@media(max-width:600px){.individual-course-card-body{padding:16px}.individual-gradebook{padding:18px}.individual-gradebook-heading{align-items:flex-start;flex-direction:column;gap:10px}.individual-grade-assignment{grid-template-columns:minmax(0,1fr)}.individual-grade-result{justify-content:space-between}.individual-grade-feedback{grid-template-columns:1fr}}
@media(max-width:360px){.individual-course-card-media{aspect-ratio:16/10}.individual-gradebook{padding:14px}.individual-grade-result{align-items:flex-start;flex-direction:column;gap:6px}}
@media(max-width:1023px){.individual-sidebar{z-index:50;padding-bottom:max(18px,env(safe-area-inset-bottom));overscroll-behavior:contain}.individual-sidebar.open{box-shadow:16px 0 44px #07150d52}.individual-sidebar-backdrop{z-index:49;background:#07150dc7}.individual-menu-button,.individual-sidebar-close{min-width:44px;min-height:44px}.individual-navigation{overscroll-behavior:contain}.individual-navigation button{min-height:48px}}
@media(prefers-reduced-motion:reduce){.individual-sidebar{transition:none!important}}
html.dark-theme .individual-settings-card{background:#14231a;border-color:#2b4033;color:#e8f0ea}
html.dark-theme .individual-settings-card>div:first-child h2{color:#e8f0ea}
html.dark-theme .individual-settings-card input,html.dark-theme .individual-settings-card textarea{background:#102018;border-color:#344b3b;color:#e8f0ea}
html.dark-theme .individual-settings-card input[readonly]{background:#1b2b20;color:#aab8ad}
@media(max-width:1023px){.individual-sidebar{position:fixed;top:0;bottom:0;left:0;width:min(86vw,312px);height:100vh;height:100dvh;visibility:hidden;transform:translateX(-105%);transition:transform .24s ease,visibility 0s linear .24s;box-shadow:none;padding-top:max(18px,env(safe-area-inset-top))}.individual-sidebar.open{visibility:visible;transform:translateX(0);transition:transform .24s ease,visibility 0s;box-shadow:14px 0 42px #07150d38}.individual-sidebar-backdrop{position:fixed;inset:0;z-index:29;display:block;border:0;background:#07150d99;backdrop-filter:blur(3px)}.individual-sidebar-close,.individual-menu-button{display:grid}.individual-topbar{min-height:66px;padding:10px 18px}.individual-mobile-brand{display:flex;align-items:center;min-width:0}.individual-mobile-brand .individual-brand-mark.sk-brand-lockup,.individual-mobile-brand .individual-brand-mark.sk-brand-lockup img{width:38px;height:38px}.individual-mobile-brand .individual-brand-lockup{gap:9px}.individual-topbar-context{display:none}}
@media(max-width:850px){.individual-main{padding:0 18px 36px}.individual-course-heading{align-items:flex-start;flex-direction:column}.individual-progress{width:100%;text-align:left}.individual-learning-grid{grid-template-columns:1fr}.individual-content-list{max-height:300px;overflow:auto}.individual-certificate-checkout{align-items:flex-start;flex-direction:column}.individual-certificate-grid{grid-template-columns:1fr}.individual-course-filters{align-items:stretch;flex-direction:column}.individual-filter-label select{width:100%}.leaderboard-stats{grid-template-columns:1fr}.individual-assistant-form{grid-template-columns:1fr}.individual-assistant-form .individual-button{justify-self:end}.leaderboard-heading{align-items:flex-start}.leaderboard-heading .individual-button{padding:8px}.individual-course-tabs{margin-right:-4px}.individual-lesson-navigation>span{display:none}}
@media(max-width:850px){.individual-main{padding:0 18px 36px}.individual-learning-summary{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:680px){.individual-topbar{padding:10px 12px;gap:10px}.individual-brand-name{font-size:18px}.individual-menu-button{width:40px;height:40px}.individual-header{min-height:0;align-items:stretch;flex-direction:column;padding:22px;gap:17px}.individual-welcome-card{min-width:0;width:100%}}
@media(max-width:480px){.individual-mobile-brand .individual-brand-name{font-size:18px}.individual-mobile-brand .individual-brand-mark.sk-brand-lockup,.individual-mobile-brand .individual-brand-mark.sk-brand-lockup img{width:36px;height:36px}.individual-main{padding:0 12px 28px}.individual-header{padding:19px 16px;border-radius:17px}.individual-header h1{font-size:23px}.individual-heading-copy p{font-size:12px}.individual-welcome-card{padding:12px}.individual-section-head{align-items:flex-start;gap:12px}.individual-section-head h2{font-size:19px}.individual-section-head>button{flex-shrink:0}.individual-learning-summary{grid-template-columns:1fr}.individual-course-grid{grid-template-columns:minmax(0,1fr)}.individual-course-card{padding:17px}.individual-course-meta{flex-wrap:wrap}.individual-course-heading{padding:18px}.individual-course-heading h2{font-size:23px}.individual-content-list,.individual-lesson-panel,.individual-assignments,.individual-certificate-checkout,.individual-course-assistant,.individual-leaderboard{padding:15px}.individual-certificate{padding:18px 12px;border-width:5px}.individual-certificate h2{font-size:21px}.individual-certificate>strong{font-size:20px}.certificate-bottom{gap:10px}.individual-lesson-navigation{flex-wrap:wrap}.individual-lesson-navigation .individual-button{flex:1}.individual-lesson-navigation>span{display:none}.leaderboard-stats{grid-template-columns:1fr}.individual-assistant-form{grid-template-columns:minmax(0,1fr)}.individual-course-tabs button{padding:9px 10px}.individual-course-filters{gap:9px}.individual-pdf{height:60vh;min-height:300px}}
@media(max-width:350px){.individual-brand-name{font-size:17px}.individual-navigation button{font-size:11px;gap:6px}.individual-header h1{font-size:21px}.individual-main{padding-right:9px;padding-left:9px}.individual-course-card{padding:14px}.individual-certificate h2{font-size:18px}}
@media(prefers-reduced-motion:reduce){.individual-navigation button{transition:none}}
@media print{.individual-sidebar,.individual-topbar,.individual-header,.individual-alert,.individual-course-catalog,.individual-back,.individual-assignments,.individual-certificate-checkout,.print-button{display:none!important}.individual-page{display:block;background:#fff}.individual-main{padding:0}.individual-certificate{page-break-inside:avoid;box-shadow:none}}
.individual-time-tracking-error{margin:0 0 12px;color:#8a4d17;font-size:12px;line-height:1.5}
html.dark-theme .individual-time-tracking-error{color:#f0d28e}
`;
