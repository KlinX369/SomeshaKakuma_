import { useEffect, useState } from 'react';
import { 
  BookOpen, Bot, CalendarDays, CheckCircle2, Clock3, CreditCard, 
  FileText, FlaskConical, KeyRound, Library, LogOut, Menu, Moon, MessageCircle,
  RefreshCw, ShieldCheck, Sun, UserRound, X,
  AlertCircle, Megaphone
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import BrandLogo from '../../components/BrandLogo';
import useDashboardTheme from '../../hooks/useDashboardTheme';
import FileUploader from '../../components/FileUploader';
import NotificationBell from '../../components/NotificationBell';
import StudentProfile from './StudentProfile';
import AIAssistantTab from './AIAssistantTab';
import StudentMaterialsTab from './StudentMaterialsTab';
import CalendarTab from './CalendarTab';
import MyLearningTab from './MyLearningTab';
import VirtualLabsTab from './VirtualLabsTab';
import FeesTab from '../../payments/FeesTab';
import Announcement from './Announcement';
import CommunicationsWorkspace from '../../components/CommunicationsWorkspace';
import CourseAssistantTab from './CourseAssistantTab';
import StudentLibraryTab from './StudentLibraryTab';

const dateText = (value) => value ? new Date(value).toLocaleString() : 'Never';
const durationText = (seconds) => { 
  const t = Math.max(0, Math.floor(Number(seconds || 0))); 
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60); 
  return h ? `${h}h ${m}m` : m ? `${m}m ${t % 60}s` : `${t}s`; 
};
const json = (r) => r.json().catch(() => ({}));
const assignmentQuestionLabel = (type) => ({
  short_answer: 'Short answer',
  long_answer: 'Long answer',
  single_choice: 'Choose one',
  multiple_choice: 'Select all that apply',
  fill_in_blank: 'Fill in the blanks',
}[type] || 'Question');

const createAnswerDrafts = (questions = []) => Object.fromEntries(
  questions.map((question) => {
    const questionId = String(question._id);
    const blankCount = Math.max(1, Number(question.blankCount || question.blankAnswers?.length) || 0);
    return [questionId, {
      questionId,
      textAnswer: '',
      textAnswers: question.type === 'fill_in_blank' ? Array.from({ length: blankCount }, () => '') : [],
      selectedOptionIndexes: [],
    }];
  })
);

const hasCompleteQuestionAnswers = (questions, answerDrafts) => questions.every((question) => {
  const answer = answerDrafts[String(question._id)];
  if (!answer) return false;
  if (question.type === 'single_choice') return answer.selectedOptionIndexes.length === 1;
  if (question.type === 'multiple_choice') return answer.selectedOptionIndexes.length > 0;
  if (question.type === 'fill_in_blank') {
    return answer.textAnswers.length > 0 && answer.textAnswers.every((value) => value.trim());
  }
  return Boolean(answer.textAnswer.trim());
});

const fetchStudentContent = async () => {
  const res = await secureFetch('/api/student-materials/materials');
  if (!res.ok) return { classSubjects: [], topics: [] };
  return await res.json();
};

export default function StudentDashboard() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDark, toggleTheme] = useDashboardTheme();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [enrollmentData, setEnrollmentData] = useState(null);
  const [choices, setChoices] = useState({});
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [gradesData, setGradesData] = useState(null);
  const [attendanceData, setAttendanceData] = useState(null);
  const [contentData, setContentData] = useState(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [submitFor, setSubmitFor] = useState(null);
  const [submitText, setSubmitText] = useState('');
  const [submitFile, setSubmitFile] = useState(null);
  const [submitAnswers, setSubmitAnswers] = useState({});
  const [submitError, setSubmitError] = useState('');

  const load = async () => {
    setError('');
    try {
      const r = await secureFetch('/api/auth/me');
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Unable to load your account.');
      setUser(d.user || null);
      if (d.user?.role === 'student' && d.user?.hasCompletedEnrollment === false) {
        const setupRes = await secureFetch('/api/student/enrollment-setup');
        if (setupRes.ok) setEnrollmentData(await setupRes.json());
      }
    } catch (e) {
      setError(e.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const loadGrades = async () => {
    try {
      const res = await secureFetch('/api/student/grades');
      if (res.ok) setGradesData(await json(res));
    } catch { /* optional dashboard data */ }
  };
  const loadAttendance = async () => {
    try {
      const res = await secureFetch('/api/student/attendance');
      if (res.ok) setAttendanceData(await json(res));
    } catch { /* optional dashboard data */ }
  };

  const loadContent = async () => {
    if (!contentData) setLoadingContent(true);
    try { setContentData(await fetchStudentContent()); }
    finally { setLoadingContent(false); }
  };

  useEffect(() => {
    void Promise.resolve().then(loadContent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = async () => {
    try {
      await secureFetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } finally {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      window.location.href = '/login';
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    const { currentPassword, newPassword, confirmPassword } = passwords;
    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      setError('Enter a valid current password and matching new password.');
      return;
    }
    try {
      const r = await secureFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Password change failed.');
      alert('Password changed successfully. Please log in again.');
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      window.location.href = '/login';
    } catch (e) {
      setError(e.message || 'Password change failed.');
    }
  };

  const handleSubmitEnrollment = async () => {
    if (!enrollmentData) return;
    for (const cluster of enrollmentData.optionalClusters) {
      if (!choices[cluster.clusterId]) {
        return alert(`Please select a subject for ${cluster.clusterName}`);
      }
    }
    setIsEnrolling(true);
    try {
      const formattedChoices = Object.keys(choices).map(clusterId => ({
        clusterId,
        classSubjectId: choices[clusterId]
      }));
      const res = await secureFetch('/api/student/submit-enrollment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choices: formattedChoices })
      });
      if (res.ok) {
        alert('Enrollment complete! Your dashboard is now ready.');
        setUser({ ...user, hasCompletedEnrollment: true });
      } else {
        const data = await json(res);
        alert(data.message || 'Failed to submit enrollment.');
      }
    } catch {
      alert('Error submitting enrollment.');
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleNav = (targetTab) => {
    setTab(targetTab);
    setSidebarOpen(false);
    if (targetTab === 'grades') loadGrades();
    if (targetTab === 'attendance') loadAttendance();
    if (targetTab === 'content' || targetTab === 'assignments' || targetTab === 'learning') loadContent();
  };

  const openAssignmentSubmission = (assignment) => {
    setSubmitFor(assignment);
    setSubmitText('');
    setSubmitFile(null);
    setSubmitAnswers(createAnswerDrafts(assignment.questions || []));
    setSubmitError('');
  };

  const updateQuestionAnswer = (questionId, update) => {
    setSubmitAnswers((current) => ({
      ...current,
      [questionId]: { ...current[questionId], ...update },
    }));
    setSubmitError('');
  };

  const submitAssignment = async () => {
    const questions = submitFor.questions || [];
    if (questions.length && !hasCompleteQuestionAnswers(questions, submitAnswers)) {
      setSubmitError('Answer each question before submitting.');
      return;
    }

    const textAnswer = submitText.trim();
    const files = submitFile ? [{
      fileUrl: submitFile.relativeUrl,
      fileName: submitFile.originalName,
      fileSize: submitFile.fileSize,
      mimeType: submitFile.mimeType,
    }] : [];
    if (submitFor.submissionType === 'file' && files.length === 0) {
      setSubmitError('Upload your work before submitting.');
      return;
    }
    if (submitFor.submissionType === 'text' && !questions.length && !textAnswer) {
      setSubmitError('Enter your answer before submitting.');
      return;
    }
    if (
      submitFor.submissionType === 'either'
      && !questions.length
      && !textAnswer
      && files.length === 0
    ) {
      setSubmitError('Enter an answer or upload your work before submitting.');
      return;
    }

    const answers = questions.map((question) => submitAnswers[String(question._id)]);
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const response = await secureFetch(`/api/student-materials/assignments/${submitFor._id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textAnswer, files, answers }),
      });
      const data = await json(response);
      if (!response.ok) throw new Error(data.message || 'Failed to submit.');
      setSubmitFor(null);
      await loadContent();
    } catch (submissionError) {
      setSubmitError(submissionError.message || 'Failed to submit.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return <div className="dash-loading">Loading student portal…<style>{styles}</style></div>;

  if (user?.role === 'student' && user?.hasCompletedEnrollment === false) {
    return (
      <div className="enroll-wrapper">
        <style>{styles}</style>
        <div className="enroll-card">
          <div className="enroll-header">
            <ShieldCheck size={40} className="enroll-icon" />
            <h1>Welcome to SomeshaKakuma</h1>
            <p>Please verify your details and select your optional subjects to continue.</p>
          </div>
          {enrollmentData ? (
            <div className="enroll-body">
              <div className="enroll-readonly">
                <div><label>Name</label><b>{enrollmentData.student.name}</b></div>
                <div><label>Email</label><b>{enrollmentData.student.email}</b></div>
                <div><label>Class</label><b>{enrollmentData.student.class}</b></div>
              </div>
              <div className="enroll-section">
                <h3>Mandatory Subjects</h3>
                <div className="mandatory-list">
                  {enrollmentData.mandatorySubjects.map(s => (
                    <div key={s.classSubjectId} className="mandatory-item">
                      <CheckCircle2 size={16} /> {s.name}
                    </div>
                  ))}
                </div>
              </div>
              <div className="enroll-section">
                <h3>Optional Clusters</h3>
                <p className="enroll-subtitle">You must select exactly 1 subject from each cluster below.</p>
                {enrollmentData.optionalClusters.map(cluster => (
                  <div key={cluster.clusterId} className="cluster-box">
                    <h4>{cluster.clusterName}</h4>
                    <div className="cluster-options">
                      {cluster.subjects.map(sub => (
                        <label key={sub.classSubjectId} className={`cluster-radio ${choices[cluster.clusterId] === sub.classSubjectId ? 'selected' : ''}`}>
                          <input
                            type="radio"
                            name={cluster.clusterId}
                            value={sub.classSubjectId}
                            checked={choices[cluster.clusterId] === sub.classSubjectId}
                            onChange={() => setChoices({ ...choices, [cluster.clusterId]: sub.classSubjectId })}
                          />
                          {sub.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button className="enroll-btn" onClick={handleSubmitEnrollment} disabled={isEnrolling}>
                {isEnrolling ? 'Submitting...' : 'Complete Enrollment'}
              </button>
            </div>
          ) : (
            <div className="enroll-error">
              <AlertCircle size={24} />
              <p>You are not assigned to a class. Please contact your School Admin.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activity = user?.activity || {};
  const first = (user?.name || 'Student').split(' ')[0];
  const studentAssignments = (contentData?.topics || []).flatMap((topic) => (
    (topic.assignments || []).map((assignment) => ({ ...assignment, topicTitle: topic.title }))
  ));
  const pendingAssignments = studentAssignments
    .filter((assignment) => !assignment.mySubmission)
    .sort((left, right) => (
      (left.dueDate ? new Date(left.dueDate).getTime() : Number.MAX_SAFE_INTEGER)
      - (right.dueDate ? new Date(right.dueDate).getTime() : Number.MAX_SAFE_INTEGER)
    ));

  return (
    <div className="dash-shell">
      <style>{styles}</style>

      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      <aside className={`dash-side ${sidebarOpen ? 'open' : ''}`}>
        <button className="mobile-close-btn" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
          <X size={20} />
        </button>
        <div>
          <div className="dash-brand">
            <BrandLogo label="Student Portal" />
          </div>
          <nav>
            <Nav active={tab === 'overview'} onClick={() => handleNav('overview')} icon={<CheckCircle2 size={17}/>} text="Overview"/>
            <Nav active={tab === 'learning'} onClick={() => handleNav('learning')} icon={<BookOpen size={17}/>} text="My Learning"/>
            <Nav active={tab === 'library'} onClick={() => handleNav('library')} icon={<Library size={17}/>} text="Library"/>
            <Nav active={tab === 'announcements'} onClick={() => handleNav('announcements')} icon={<Megaphone size={17}/>} text="Announcements"/>
            <Nav active={tab === 'communications'} onClick={() => handleNav('communications')} icon={<MessageCircle size={17}/>} text="Discussions & Messages"/>
            <Nav active={tab === 'grades'} onClick={() => handleNav('grades')} icon={<FileText size={17}/>} text="Grades"/>
            <Nav active={tab === 'attendance'} onClick={() => handleNav('attendance')} icon={<Clock3 size={17}/>} text="Attendance"/>
            <Nav active={tab === 'labs'} onClick={() => handleNav('labs')} icon={<FlaskConical size={17}/>} text="Virtual Labs"/>
            <Nav active={tab === 'content'} onClick={() => handleNav('content')} icon={<FileText size={17}/>} text="Materials"/>
            <Nav active={tab === 'assignments'} onClick={() => handleNav('assignments')} icon={<FileText size={17}/>} text="Assignments"/>
            <Nav active={tab === 'calendar'} onClick={() => handleNav('calendar')} icon={<CalendarDays size={17}/>} text="Calendar"/>
            <Nav active={tab === 'fees'} onClick={() => handleNav('fees')} icon={<CreditCard size={17}/>} text="Fees & Payment"/>
            <Nav active={tab === 'ai-assistant'} onClick={() => handleNav('ai-assistant')} icon={<Bot size={17}/>} text="AI Assistant"/>
            <Nav active={tab === 'course-ai'} onClick={() => handleNav('course-ai')} icon={<Bot size={17}/>} text="Course Q&A"/>
            <Nav active={tab === 'profile'} onClick={() => handleNav('profile')} icon={<UserRound size={17}/>} text="Profile"/>
          </nav>
        </div>
        <div>
          <div className="dash-user">
            <Avatar user={user}/>
            <div><b>{user?.name || 'Student'}</b><span>{user?.email}</span></div>
          </div>
          <button className="dash-logout" onClick={logout}><LogOut size={16}/>Sign out</button>
        </div>
      </aside>

      <main className="dash-main">
        <header className="dash-top">
          <div className="dash-top-left">
            <button className="hamburger-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu size={24} />
            </button>
            <div>
              <div className="eyebrow">STUDENT PORTAL</div>
              <h1>
                {tab === 'overview' ? `Good to see you, ${first}`
                 : tab === 'learning' ? 'My Learning'
                 : tab === 'library' ? 'Library'
                 : tab === 'announcements' ? 'Announcements'
                 : tab === 'communications' ? 'Discussions & Messages'
                 : tab === 'grades' ? 'Grades & Results'
                 : tab === 'attendance' ? 'Attendance'
                 : tab === 'labs' ? 'Virtual Labs'
                 : tab === 'content' ? 'Learning Materials'
                 : tab === 'assignments' ? 'Assignments'
                 : tab === 'calendar' ? 'Calendar'
                 : tab === 'fees' ? 'Fees & Payment'
                 : tab === 'ai-assistant' ? 'AI Assistant'
                 : tab === 'course-ai' ? 'Course Q&A'
                 : 'My Profile'}
              </h1>
              <p>Learning, academic work and account security in one place.</p>
            </div>
          </div>
          <div className="dash-actions">
            <span className="secure-badge">● Secure session</span>
            <NotificationBell onNavigate={(link) => handleNav(link)} />
            <button className="secondary theme-toggle-btn" onClick={toggleTheme} title="Toggle theme">
              {!isDark ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button className="secondary" onClick={() => { setRefreshing(true); load(); }} disabled={refreshing}>
              <RefreshCw size={15}/>{refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button className="secondary" onClick={() => setPasswordOpen(true)}>
              <KeyRound size={15}/>Password
            </button>
          </div>
        </header>

        {error && <div className="alert">{error}</div>}

        {tab === 'overview' && (
          <>
            <section className="hero">
              <div>
                <span>LEARNING DASHBOARD</span>
                <h2>Your academic workspace is ready.</h2>
                <p>See your enrolled subjects, assignment deadlines, submissions, and academic activity.</p>
                <div className="hero-buttons">
                  <button className="primary" onClick={() => setTab('learning')}><BookOpen size={15}/>Open learning</button>
                  <button className="secondary" onClick={() => setTab('profile')}><ShieldCheck size={15}/>Account security</button>
                </div>
              </div>
              <BookOpen className="hero-icon" size={58}/>
            </section>
            <section className="stat-grid">
              <Stat title="Courses" value={contentData?.classSubjects?.length ?? '—'} note="Enrolled subjects" icon={<BookOpen size={18}/>}/>
              <Stat title="Assignments" value={studentAssignments.length} note={`${pendingAssignments.length} awaiting submission`} icon={<FileText size={18}/>}/>
              <Stat title="Portal time" value={durationText(activity.totalTimeSeconds)} note="Server-tracked activity" icon={<Clock3 size={18}/>}/>
              <Stat title="Account" value={user?.isVerified ? 'Verified' : 'Pending'} note={user?.role || 'student'} icon={<CheckCircle2 size={18}/>}/>
            </section>
            <div className="grid-2">
              <Panel title="Upcoming work" subtitle="Published assignments that still need your attention.">
                {loadingContent || !contentData ? (
                  <div className="empty">
                    <RefreshCw className="spin" size={24}/>
                    <b>Loading assignments</b>
                  </div>
                ) : pendingAssignments.length ? (
                  <div className="assignment-overview-list">
                    {pendingAssignments.slice(0, 5).map((assignment) => {
                      const overdue = assignment.dueDate && new Date(assignment.dueDate) < new Date();
                      return (
                        <div className="assignment-overview-item" key={assignment._id}>
                          <div>
                            <b>{assignment.title}</b>
                            <span>{assignment.topicTitle} · {assignment.dueDate
                              ? `${overdue ? 'Overdue · ' : 'Due '}${new Date(assignment.dueDate).toLocaleDateString()}`
                              : 'No due date'}</span>
                          </div>
                          <FileText size={16} />
                        </div>
                      );
                    })}
                    <button className="secondary assignment-overview-link" onClick={() => handleNav('assignments')}>
                      Open assignments
                    </button>
                  </div>
                ) : (
                  <div className="empty">
                    <CheckCircle2 size={24}/>
                    <b>{studentAssignments.length ? 'You are all caught up.' : 'No assignments yet.'}</b>
                    <p>{studentAssignments.length
                      ? 'You have submitted every published assignment.'
                      : 'Published assignments from your instructors will appear here.'}</p>
                  </div>
                )}
              </Panel>
              <Panel title="Your activity" subtitle="Authentication and platform-use information.">
                <Rows items={[
                  ["Login count", activity.loginCount || 0],
                  ["Last login", dateText(activity.lastLoginAt)],
                  ["Last visit", dateText(activity.lastVisitAt)],
                  ["Last active", dateText(activity.lastSeenAt)]
                ]}/>
              </Panel>
            </div>
          </>
        )}

        {tab === 'learning' && (
          <Panel title="My Learning" subtitle="Your enrolled subjects and progress.">
            <MyLearningTab
              data={contentData}
              loading={loadingContent}
              onOpenMaterials={() => handleNav('content')}
              onOpenAssignments={() => handleNav('assignments')}
            />
          </Panel>
        )}

        {tab === 'library' && (
          <Panel title="Library" subtitle="Browse books, request a physical copy, and access digital reading.">
            <StudentLibraryTab />
          </Panel>
        )}

        {tab === 'announcements' && (
          <Panel title="Announcements" subtitle="Updates and notices from your school.">
            <Announcement />
          </Panel>
        )}

        {tab === 'grades' && (
          <Panel title="Grades & Results" subtitle="Your published exam results.">
            {!gradesData ? (
              <div className="empty"><FileText size={24}/><b>Loading…</b></div>
            ) : gradesData.grades?.length === 0 ? (
              <div className="empty">
                <FileText size={24}/>
                <b>No grades yet.</b>
                <p>Your exam results will appear here once published by your instructor.</p>
              </div>
            ) : (
              <>
                <div className="acad-stat-grid">
                  <div className="acad-stat blue">
                    <small>Total Exams</small>
                    <strong>{gradesData.summary.total}</strong>
                  </div>
                  <div className="acad-stat green">
                    <small>Average</small>
                    <strong>{gradesData.summary.averagePercentage}%</strong>
                  </div>
                  <div className="acad-stat amber">
                    <small>Best Grade</small>
                    <strong>{gradesData.summary.bestGrade}</strong>
                  </div>
                </div>
                <div className="acad-table-wrap">
                  <table className="acad-table">
                    <thead>
                      <tr>
                        <th>Exam</th><th>Subject</th><th>Date</th><th>Marks</th><th>Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gradesData.grades.map((g, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{g.examTitle}</td>
                          <td className="muted">{g.subject}</td>
                          <td className="muted" style={{ fontSize: '11px' }}>{new Date(g.date).toLocaleDateString()}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{g.marksObtained}/{g.maxMarks}</td>
                          <td style={{ textAlign: 'center' }}>
                            <span className="grade-badge">{g.grade}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        )}

        {tab === 'attendance' && (
          <Panel title="Attendance" subtitle="Your class attendance record.">
            {!attendanceData ? (
              <div className="empty"><Clock3 size={24}/><b>Loading…</b></div>
            ) : attendanceData.records?.length === 0 ? (
              <div className="empty">
                <Clock3 size={24}/>
                <b>No attendance records yet.</b>
                <p>Your instructor will mark attendance during class.</p>
              </div>
            ) : (
              <>
                <div className="acad-stat-grid">
                  <div className="acad-stat green"><small>Present</small><strong>{attendanceData.summary.present}</strong></div>
                  <div className="acad-stat red"><small>Absent</small><strong>{attendanceData.summary.absent}</strong></div>
                  <div className="acad-stat amber"><small>Excused</small><strong>{attendanceData.summary.excused}</strong></div>
                  <div className="acad-stat blue"><small>Rate</small><strong>{attendanceData.summary.attendanceRate}%</strong></div>
                </div>
                <div className="acad-table-wrap">
                  <table className="acad-table">
                    <thead>
                      <tr><th>Date</th><th>Status</th><th>Marked by</th></tr>
                    </thead>
                    <tbody>
                      {attendanceData.records.map((r, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{new Date(r.date).toLocaleDateString()}</td>
                          <td>
                            <span className={`status-badge ${r.status.toLowerCase()}`}>{r.status}</span>
                          </td>
                          <td className="muted">{r.instructor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        )}

        {tab === 'labs' && (
          <Panel title="Virtual Labs" subtitle="Virtual experiments and hands-on practicals.">
            <VirtualLabsTab />
          </Panel>
        )}

        {tab === 'content' && (
          <Panel title="Learning Materials" subtitle="Browse materials and assignments by subject and topic.">
            <StudentMaterialsTab
              data={contentData}
              loading={loadingContent}
              onSubmitAssignment={openAssignmentSubmission}
            />
          </Panel>
        )}

        {tab === 'assignments' && (
          <Panel title="Assignments" subtitle="Submit your work here.">
            {loadingContent ? (
              <div className="empty"><RefreshCw className="spin" size={24}/><b>Loading…</b></div>
            ) : !contentData || contentData.topics.filter(t => t.assignments.length > 0).length === 0 ? (
              <div className="empty">
                <FileText size={24}/>
                <b>No assignments yet.</b>
                <p>Your instructors haven’t published any assignments for your subjects yet.</p>
              </div>
            ) : (
              contentData.topics.map((topic) => topic.assignments.length === 0 ? null : (
                <div key={topic._id} style={{ padding: '16px 18px', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                  <h3 style={{ fontSize: '14px', marginBottom: '10px' }}>{topic.title}</h3>
                  {topic.assignments.map((a) => {
                    const submitted = a.mySubmission;
                    return (
                      <div key={a._id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', marginTop: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                          <div style={{ minWidth: 0 }}>
                            <b style={{ fontSize: '13px' }}>{a.title}</b>
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              {a.dueDate ? `Due ${new Date(a.dueDate).toLocaleDateString()} · ` : ''}
                              Max {a.maxScore} · Submission: {a.submissionType}
                            </div>
                          </div>
                          {submitted ? (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: submitted.status === 'graded' ? '#d1fae5' : '#fef3c7', color: submitted.status === 'graded' ? '#065f46' : '#92400e' }}>
                              {submitted.status === 'graded' ? `Graded · ${submitted.score}/${a.maxScore}` : 'Submitted'}
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: '#fee2e2', color: '#991b1b' }}>Not submitted</span>
                          )}
                        </div>
                        {a.instructions && (
                          <p style={{ fontSize: '12px', color: '#475569', marginTop: '8px', whiteSpace: 'pre-wrap' }}>{a.instructions}</p>
                        )}
                        {a.questions?.length > 0 && (
                          <AssignmentQuestionsView questions={a.questions} />
                        )}
                        {a.attachments?.length > 0 && (
                          <div style={{ marginTop: '8px' }}>
                            {a.attachments.map((f, i) => (
                              <a key={i} href={f.fileUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#2563eb', marginRight: '12px' }}>
                                <FileText size={12} /> {f.fileName}
                              </a>
                            ))}
                          </div>
                        )}
                        {submitted?.feedback && (
                          <div style={{ marginTop: '8px', padding: '8px 10px', background: '#f8fafc', borderRadius: '8px', fontSize: '12px' }}>
                            <b>Feedback:</b> {submitted.feedback}
                          </div>
                        )}
                        {!submitted && (
                          <button
                            className="primary"
                            style={{ marginTop: '10px' }}
                            onClick={() => openAssignmentSubmission(a)}
                          >
                            Submit Assignment
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </Panel>
        )}

        {tab === 'calendar' && (
          <Panel title="Calendar" subtitle="Track lessons, deadlines, and set reminders.">
            <CalendarTab />
          </Panel>
        )}

        {tab === 'fees' && (
          <Panel title="Fees & Payment" subtitle="Pay academic fees securely via M-Pesa.">
            <FeesTab />
          </Panel>
        )}

        {tab === 'ai-assistant' && (
          <AIAssistantTab />
        )}

        {tab === 'course-ai' && (
          <CourseAssistantTab />
        )}

        {tab === 'communications' && (
          <CommunicationsWorkspace role={user?.role} currentUserId={user?.id} />
        )}

        {tab === 'profile' && (
          <Panel title="Profile & Security" subtitle="Identity is controlled by the secure authentication service.">
          {/*
            <div className="profile">
              <div className="profile-card">
                <div className="big-avatar">{first.slice(0,1).toUpperCase()}</div>
                <h2>{user?.name || 'Student'}</h2>
                <p>{user?.email}</p>
                <span>{user?.role || 'student'}</span>
              </div>
              <Rows items={[
                ["Verified", user?.isVerified ? 'Yes' : 'No'],
                ["Active", user?.isActive ? 'Yes' : 'No'],
                ["Department", user?.department || 'Unassigned'],
                ["Auth methods", (user?.authMethods || []).join(', ') || '—'],
                ["First seen", dateText(activity.firstSeenAt)]
              ]}/>
            </div>
            */}
            <StudentProfile user={user} />
            <button className="primary full" onClick={() => setPasswordOpen(true)}>
              <KeyRound size={15}/>Change password
            </button>
          </Panel>
        )}
      </main>

      {submitFor && (
        <div className="modal-back">
          <form
            className="modal assignment-submit-modal"
            style={{ maxWidth: 680 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-submit-title"
            onSubmit={(event) => {
              event.preventDefault();
              void submitAssignment();
            }}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">SUBMIT ASSIGNMENT</div>
                <h2 id="assignment-submit-title">{submitFor.title}</h2>
              </div>
              <button className="icon" type="button" onClick={() => setSubmitFor(null)} disabled={isSubmitting} aria-label="Close assignment">
                <X size={18}/>
              </button>
            </div>
            {submitFor.questions?.length > 0 && (
              <div className="assignment-submit-scroll">
                <AssignmentAnswerForm
                  assignment={submitFor}
                  answers={submitAnswers}
                  onAnswerChange={updateQuestionAnswer}
                />
              </div>
            )}
            {(!submitFor.questions || submitFor.questions.length === 0)
              && (submitFor.submissionType === 'text' || submitFor.submissionType === 'either') && (
              <>
                <label className="assignment-free-text-label" htmlFor="assignment-free-answer">Your answer</label>
                <textarea
                  id="assignment-free-answer"
                  rows={6}
                  value={submitText}
                  onChange={(e) => setSubmitText(e.target.value)}
                  placeholder="Type your answer here…"
                />
              </>
            )}
            {(submitFor.submissionType === 'file' || submitFor.submissionType === 'either') && (
              <>
                <label className="assignment-file-label">
                  {submitFor.submissionType === 'either' ? 'Supporting file (optional)' : 'Upload your work'}
                </label>
                {submitFile ? (
                  <div className="assignment-file-selected">
                    <FileText size={14} />
                    <span>{submitFile.originalName}</span>
                    <button type="button" onClick={() => setSubmitFile(null)} aria-label="Remove attached file">
                      <X size={16}/>
                    </button>
                  </div>
                ) : (
                  <FileUploader
                    context="ASSIGNMENT_SUBMIT"
                    label="Choose a file (PDF, DOCX, or image)"
                    onUploadSuccess={(data) => { setSubmitFile(data); setSubmitError(''); }}
                  />
                )}
              </>
            )}
            {submitError && <div className="assignment-submit-error" role="alert">{submitError}</div>}
            <div className="assignment-submit-actions">
              <button className="secondary" type="button" onClick={() => setSubmitFor(null)} disabled={isSubmitting}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Submitting…' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {passwordOpen && (
        <div className="modal-back">
          <form className="modal" onSubmit={changePassword}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">SECURITY</div>
                <h2>Change password</h2>
              </div>
              <button className="icon" type="button" onClick={() => setPasswordOpen(false)}>
                <X size={18}/>
              </button>
            </div>
            <input type="password" placeholder="Current password" value={passwords.currentPassword} onChange={e=>setPasswords({...passwords, currentPassword: e.target.value})}/>
            <input type="password" placeholder="New password" value={passwords.newPassword} onChange={e=>setPasswords({...passwords, newPassword: e.target.value})}/>
            <input type="password" placeholder="Confirm new password" value={passwords.confirmPassword} onChange={e=>setPasswords({...passwords, confirmPassword: e.target.value})}/>
            <p>Changing your password revokes existing sessions.</p>
            <button className="primary" type="submit">Change password</button>
          </form>
        </div>
      )}
    </div>
  );
}

function Nav({active, onClick, icon, text}) {
  return <button className={active ? 'nav active' : 'nav'} onClick={onClick}>{icon}{text}</button>
}

function Avatar({user}) {
  return user?.avatar
    ? <img className="avatar" src={user.avatar} alt=""/>
    : <div className="avatar">{(user?.name || user?.email || 'U').slice(0,1).toUpperCase()}</div>
}

function Stat({title, value, note, icon}) {
  return (
    <div className="stat">
      <div className="stat-icon">{icon}</div>
      <small>{title}</small>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  )
}

function Panel({title, subtitle, children}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {children}
    </section>
  )
}

function Rows({items}) {
  return (
    <div className="rows">
      {items.map(([a,b]) => (
        <div className="row" key={a}>
          <span>{a}</span>
          <b>{b}</b>
        </div>
      ))}
    </div>
  )
}

function AssignmentAnswerForm({ assignment, answers, onAnswerChange }) {
  const questions = assignment.questions || [];
  return (
    <div className="aq-form">
      <div className="aq-form-heading">
        <div>
          <strong>Answer each question</strong>
          <span>Your responses are saved with this submission.</span>
        </div>
        <span>{questions.length} total</span>
      </div>
      {questions.map((question, index) => {
        const questionId = String(question._id);
        const answer = answers[questionId] || {};
        const selectedOptionIndexes = answer.selectedOptionIndexes || [];
        const blankCount = Math.max(1, Number(question.blankCount || question.blankAnswers?.length) || 0);
        return (
          <section className="aq-answer-card" key={questionId}>
            <div className="aq-answer-meta">
              <span>Question {index + 1}</span>
              <span>{Number(question.points) || 0} pt{Number(question.points) === 1 ? '' : 's'}</span>
            </div>
            <h4>{question.text}</h4>
            {question.type === 'single_choice' || question.type === 'multiple_choice' ? (
              <fieldset className="aq-choice-list">
                <legend>{question.type === 'single_choice' ? 'Choose one answer' : 'Select all that apply'}</legend>
                {(question.options || []).map((option, optionIndex) => {
                  const checked = selectedOptionIndexes.includes(optionIndex);
                  return (
                    <label className={`aq-choice-option ${checked ? 'selected' : ''}`} key={optionIndex}>
                      <input
                        type={question.type === 'single_choice' ? 'radio' : 'checkbox'}
                        name={`assignment-${assignment._id}-question-${questionId}`}
                        checked={checked}
                        onChange={() => {
                          const next = question.type === 'single_choice'
                            ? [optionIndex]
                            : checked
                              ? selectedOptionIndexes.filter((selected) => selected !== optionIndex)
                              : [...selectedOptionIndexes, optionIndex].sort((a, b) => a - b);
                          onAnswerChange(questionId, { selectedOptionIndexes: next });
                        }}
                      />
                      <span className="aq-choice-letter">{String.fromCharCode(65 + optionIndex)}</span>
                      <span>{option.text}</span>
                    </label>
                  );
                })}
              </fieldset>
            ) : question.type === 'fill_in_blank' ? (
              <div className="aq-blank-fields">
                {Array.from({ length: blankCount }, (_, blankIndex) => (
                  <label key={blankIndex}>
                    <span>Blank {blankIndex + 1}</span>
                    <input
                      type="text"
                      maxLength={20000}
                      value={answer.textAnswers?.[blankIndex] || ''}
                      onChange={(event) => {
                        const next = Array.from({ length: blankCount }, (_, index) => (
                          answer.textAnswers?.[index] || ''
                        ));
                        next[blankIndex] = event.target.value;
                        onAnswerChange(questionId, { textAnswers: next });
                      }}
                    />
                  </label>
                ))}
              </div>
            ) : question.type === 'long_answer' ? (
              <textarea
                rows={5}
                maxLength={20000}
                aria-label={`Answer for question ${index + 1}`}
                placeholder="Write your answer…"
                value={answer.textAnswer || ''}
                onChange={(event) => onAnswerChange(questionId, { textAnswer: event.target.value })}
              />
            ) : (
              <input
                type="text"
                maxLength={20000}
                aria-label={`Answer for question ${index + 1}`}
                placeholder="Write your answer…"
                value={answer.textAnswer || ''}
                onChange={(event) => onAnswerChange(questionId, { textAnswer: event.target.value })}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}

function AssignmentQuestionsView({ questions }) {
  if (!Array.isArray(questions) || questions.length === 0) return null;
  const total = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
  return (
    <div className="aq-view">
      <div className="aq-view-head">
        <h4>Questions</h4>
        <span className="aq-view-total">
          {questions.length} question{questions.length === 1 ? '' : 's'} · {total} pt{total === 1 ? '' : 's'} total
        </span>
      </div>
      {questions.map((q, idx) => (
        <div key={q._id || idx} className="aq-item">
          <div className="aq-item-head">
            <b>Q{idx + 1}.</b>
            <span className="aq-item-points">{Number(q.points) || 0} pt{Number(q.points) === 1 ? '' : 's'}</span>
            <span className="aq-item-type">{assignmentQuestionLabel(q.type)}</span>
          </div>
          <p className="aq-item-text">{q.text}</p>
          {['single_choice', 'multiple_choice'].includes(q.type) && Array.isArray(q.options) && q.options.length > 0 && (
            <ul className="aq-item-options">
              {q.options.map((opt, oIdx) => (
                <li key={oIdx}>
                  <span className="aq-opt-letter">{String.fromCharCode(65 + oIdx)}.</span> {opt.text}
                </li>
              ))}
            </ul>
          )}
          {q.type === 'fill_in_blank' && (
            <p className="aq-item-hint">Fill in {Math.max(1, Number(q.blankCount) || 0)} blank{Number(q.blankCount) === 1 ? '' : 's'} below.</p>
          )}
        </div>
      ))}
    </div>
  );
}

const styles = `
* { box-sizing: border-box; }
.dash-shell { min-height: 100vh; display: flex; background: #f6f8fb; color: #0f172a; font-family: Inter, system-ui, sans-serif; transition: background 0.2s, color 0.2s; }
.dash-side { width: 245px; flex: 0 0 245px; min-height: 100vh; background: #0b1220; color: #fff; padding: 18px 14px; display: flex; flex-direction: column; justify-content: space-between; }
.dash-brand { display: flex; gap: 10px; align-items: center; padding: 6px 6px 24px; }
.dash-mark { width: 36px; height: 36px; border-radius: 11px; background: linear-gradient(135deg,#2563eb,#7c3aed); display: grid; place-items: center; font-weight: 900; }
.dash-brand b, .dash-user b { display: block; font-size: 13px; }
.dash-brand span, .dash-user span { display: block; color: #94a3b8; font-size: 10px; margin-top: 2px; }
.nav { width: 100%; display: flex; align-items: center; gap: 10px; background: transparent; border: 0; color: #94a3b8; padding: 11px 12px; border-radius: 10px; font-weight: 800; cursor: pointer; margin: 4px 0; }
.nav:hover, .nav.active { background: #1d4ed8; color: #fff; }
.dash-user { display: flex; align-items: center; gap: 9px; border-top: 1px solid #1e293b; padding: 14px 5px; }
.avatar { width: 36px; height: 36px; border-radius: 11px; background: #eef2ff; color: #4338ca; display: grid; place-items: center; font-weight: 900; object-fit: cover; }
.dash-logout { width: 100%; display: flex; justify-content: center; align-items: center; gap: 7px; border: 1px solid #334155; background: #111827; color: #e2e8f0; border-radius: 10px; padding: 10px; font-weight: 800; cursor: pointer; }
.dash-main { flex: 1; min-width: 0; padding: 26px; }
.dash-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; margin-bottom: 20px; }
.dash-top-left { display: flex; align-items: flex-start; gap: 16px; }
.eyebrow { font-size: 10px; font-weight: 900; letter-spacing: .14em; color: #2563eb; }
.dash-top h1 { margin: 6px 0; font-size: 30px; }
.dash-top p { margin: 0; color: #64748b; font-size: 13px; }
.dash-actions, .hero-buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.secure-badge { background: #ecfdf5; color: #047857; border: 1px solid #bbf7d0; border-radius: 999px; padding: 8px 10px; font-size: 10px; font-weight: 900; }
.secondary, .primary, .icon { display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: 10px; font-weight: 800; cursor: pointer; transition: all 0.15s ease; }
.secondary { background: #fff; border: 1px solid #dbe3ec; color: #334155; padding: 9px 11px; }
.primary { border: 0; background: #2563eb; color: #fff; padding: 11px; }
.full { width: calc(100% - 36px); margin: 0 18px 18px; }
.alert { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 10px; padding: 10px 12px; margin-bottom: 14px; font-size: 11px; }
.hero { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 24px; border-radius: 18px; color: #fff; background: linear-gradient(135deg,#0f1f44,#1d4ed8); margin-bottom: 14px; }
.hero>div:first-child>span { font-size: 9px; font-weight: 900; letter-spacing: .1em; color: #dbeafe; }
.hero h2 { margin: 10px 0 7px; font-size: 25px; }
.hero p { max-width: 650px; color: #dbeafe; line-height: 1.6; font-size: 12px; }
.hero-icon { opacity: .8; }
.hero .secondary { color: #1d4ed8; }
.stat-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 12px; margin-bottom: 14px; }
.stat, .panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 12px 32px rgba(15,23,42,.04); transition: background 0.2s, border-color 0.2s; }
.stat { padding: 15px; }
.stat-icon { width: 32px; height: 32px; border-radius: 10px; background: #eff6ff; color: #2563eb; display: grid; place-items: center; }
.stat small { display: block; color: #64748b; font-size: 10px; margin-top: 10px; }
.stat strong { display: block; font-size: 22px; margin-top: 5px; }
.stat span { display: block; color: #94a3b8; font-size: 9px; margin-top: 3px; }
.grid-2 { display: grid; grid-template-columns: 1.2fr .8fr; gap: 14px; }
.panel { overflow: hidden; margin-bottom: 14px; }
.panel-head { padding: 17px 18px; }
.panel-head h2 { margin: 0; font-size: 16px; }
.panel-head p { margin: 4px 0 0; color: #64748b; font-size: 11px; }
.feature-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 10px; padding: 18px; }
.feature { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 13px; padding: 14px; }
.feature-icon { width: 32px; height: 32px; border-radius: 10px; background: #eef2ff; color: #4338ca; display: grid; place-items: center; margin-bottom: 10px; }
.feature b { font-size: 12px; }
.feature p { margin: 6px 0 0; color: #64748b; font-size: 10px; line-height: 1.6; }
.rows { padding: 0 18px 12px; }
.row { display: flex; justify-content: space-between; gap: 10px; padding: 10px 0; border-bottom: 1px solid #eef2f7; font-size: 10px; }
.row span { color: #64748b; }
.row b { text-align: right; }
.empty { min-height: 220px; display: grid; place-items: center; align-content: center; gap: 8px; text-align: center; padding: 28px; color: #94a3b8; }
.empty b { color: #334155; font-size: 13px; }
.empty p { max-width: 520px; margin: 4px 0 0; color: #64748b; font-size: 10px; line-height: 1.6; }
.profile { display: grid; grid-template-columns: 250px 1fr; gap: 14px; padding: 18px; }
.profile-card { padding: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; text-align: center; }
.big-avatar { width: 68px; height: 68px; border-radius: 20px; background: #eef2ff; color: #4338ca; display: grid; place-items: center; margin: 0 auto 10px; font-size: 22px; font-weight: 900; }
.profile-card h2 { margin: 0; font-size: 17px; }
.profile-card p { margin: 5px 0 9px; color: #64748b; font-size: 10px; }
.profile-card span { display: inline-block; border-radius: 999px; background: #e0e7ff; color: #4338ca; padding: 5px 8px; font-size: 9px; font-weight: 900; }
.modal-back { position: fixed; inset: 0; background: rgba(15,23,42,.45); backdrop-filter: blur(5px); display: grid; place-items: center; padding: 18px; z-index: 100; }
.modal { width: min(100%,430px); background: #fff; border-radius: 18px; padding: 20px; display: grid; gap: 11px; transition: background 0.2s; }
.modal-head { display: flex; justify-content: space-between; }
.modal h2 { margin: 5px 0 0; font-size: 20px; }
.modal input { height: 42px; border: 1px solid #dbe3ec; border-radius: 10px; padding: 0 11px; transition: background 0.2s, border-color 0.2s, color 0.2s; }
.modal p { margin: 0; color: #64748b; font-size: 10px; }
.icon { width: 34px; height: 34px; border: 1px solid #dbe3ec; background: #fff; color: #475569; }
.dash-loading { min-height: 100vh; display: grid; place-items: center; background: #f6f8fb; color: #64748b; font-family: Inter, system-ui, sans-serif; }

.hamburger-btn { display: none; background: transparent; border: 0; color: #0f172a; cursor: pointer; padding: 4px; margin-top: 4px; }
.mobile-close-btn { display: none; background: transparent; border: 0; color: #94a3b8; cursor: pointer; position: absolute; top: 18px; right: 14px; }
.sidebar-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(2px); z-index: 999; }

html.dark-theme body { background-color: #0b1220; }
html.dark-theme .dash-shell { background: #0b1220; color: #f8fafc; }
html.dark-theme .dash-side { background: #111c33; border-right: 1px solid #1e293b; }
html.dark-theme .dash-brand b, html.dark-theme .dash-user b { color: #f8fafc; }
html.dark-theme .nav { color: #94a3b8; }
html.dark-theme .nav:hover, html.dark-theme .nav.active { background: #1d4ed8; color: #fff; }
html.dark-theme .dash-top h1 { color: #f8fafc; }
html.dark-theme .dash-top p { color: #94a3b8; }
html.dark-theme .stat, html.dark-theme .panel { background: #1e293b; border-color: #334155; box-shadow: 0 12px 32px rgba(0,0,0,.2); }
html.dark-theme .stat small, html.dark-theme .panel-head p { color: #cbd5e1; }
html.dark-theme .stat strong, html.dark-theme .panel-head h2, html.dark-theme .row b, html.dark-theme .profile-card h2 { color: #f8fafc; }
html.dark-theme .stat span, html.dark-theme .row span, html.dark-theme .profile-card p { color: #94a3b8; }
html.dark-theme .secondary { background: #1e293b; border-color: #334155; color: #f8fafc; }
html.dark-theme .secondary:hover:not(:disabled) { background: #334155; }
html.dark-theme .feature, html.dark-theme .profile-card { background: #0f172a; border-color: #334155; }
html.dark-theme .feature p { color: #94a3b8; }
html.dark-theme .row { border-bottom-color: #334155; }
html.dark-theme .modal { background: #1e293b; border: 1px solid #334155; }
html.dark-theme .modal h2, html.dark-theme .modal input { color: #f8fafc; }
html.dark-theme .modal input { background: #0f172a; border-color: #334155; }
html.dark-theme .icon { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .dash-loading { background: #0b1220; color: #cbd5e1; }
html.dark-theme .hamburger-btn { color: #f8fafc; }
html.dark-theme .empty { color: #64748b; }
html.dark-theme .hero { background: linear-gradient(135deg,#020617,#1e1b4b); border: 1px solid #334155; }
html.dark-theme .empty b { color: #cbd5e1; }

@media(max-width:1000px){
  .stat-grid { grid-template-columns: repeat(2,1fr); }
  .grid-2 { grid-template-columns: 1fr; }
  .profile { grid-template-columns: 1fr; }
}
@media(max-width:800px){
  .hamburger-btn { display: block; }
  .mobile-close-btn { display: block; }
  .dash-side { position: fixed; top: 0; bottom: 0; left: 0; width: min(300px, 85vw); z-index: 1000; transform: translateX(-100%); transition: transform 0.25s ease; overflow-y: auto; }
  .dash-side.open { transform: translateX(0); }
  .dash-main { padding: 18px; }
  .dash-top { flex-direction: column; }
  .feature-grid { grid-template-columns: 1fr; }
  .hero { align-items: flex-start; }
  .hero-icon { display: none; }
}
@media(max-width:540px){
  .stat-grid { grid-template-columns: 1fr; }
  .dash-actions { width: 100%; }
  .secondary, .secure-badge { flex: 1; }
}

.enroll-wrapper { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f6f8fb; padding: 20px; font-family: Inter, system-ui, sans-serif; }
.enroll-card { background: #fff; width: 100%; max-width: 600px; border-radius: 24px; padding: 40px; box-shadow: 0 20px 40px rgba(0,0,0,0.05); }
.enroll-header { text-align: center; margin-bottom: 32px; }
.enroll-icon { color: #2563eb; margin-bottom: 16px; display: inline-block; }
.enroll-header h1 { font-size: 24px; margin-bottom: 8px; color: #0f172a; }
.enroll-header p { color: #64748b; font-size: 14px; }
.enroll-readonly { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f8fafc; padding: 20px; border-radius: 12px; margin-bottom: 24px; }
.enroll-readonly label { font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700; display: block; margin-bottom: 4px; }
.enroll-readonly b { font-size: 14px; color: #0f172a; }
.enroll-section { margin-bottom: 24px; }
.enroll-section h3 { font-size: 16px; font-weight: 700; color: #0f172a; margin-bottom: 8px; }
.enroll-subtitle { font-size: 13px; color: #64748b; margin-bottom: 12px; }
.mandatory-list { display: flex; gap: 8px; flex-wrap: wrap; }
.mandatory-item { display: flex; align-items: center; gap: 6px; background: #ecfdf5; color: #065f46; padding: 8px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; border: 1px solid #a7f3d0; }
.cluster-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 12px; }
.cluster-box h4 { font-size: 14px; font-weight: 700; color: #1e293b; margin-bottom: 12px; }
.cluster-options { display: flex; flex-direction: column; gap: 8px; }
.cluster-radio { display: flex; align-items: center; gap: 10px; padding: 12px; border: 1px solid #e2e8f0; border-radius: 8px; cursor: pointer; font-size: 14px; background: #fff; transition: all 0.2s; }
.cluster-radio.selected { border-color: #2563eb; background: #eff6ff; color: #1d4ed8; font-weight: 600; }
.cluster-radio input { display: none; }
.enroll-btn { width: 100%; padding: 16px; background: #2563eb; color: #fff; border: none; border-radius: 12px; font-size: 16px; font-weight: 700; cursor: pointer; transition: 0.2s; }
.enroll-btn:hover { background: #1d4ed8; }
.enroll-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.enroll-error { text-align: center; padding: 32px; color: #ef4444; display: flex; flex-direction: column; align-items: center; gap: 12px; }

.acad-stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px; padding: 0 18px 18px; }
.acad-stat { padding: 16px; border-radius: 12px; border: 1px solid; }
.acad-stat small { font-weight: 700; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; display: block; }
.acad-stat strong { font-size: 24px; font-weight: 800; margin-top: 4px; display: block; }
.acad-stat.blue { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
.acad-stat.blue small { color: #2563eb; }
.acad-stat.green { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
.acad-stat.green small { color: #059669; }
.acad-stat.red { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
.acad-stat.red small { color: #dc2626; }
.acad-stat.amber { background: #fffbeb; border-color: #fde68a; color: #92400e; }
.acad-stat.amber small { color: #b45309; }
.acad-table-wrap { overflow-x: auto; }
.acad-table { width: 100%; border-collapse: collapse; }
.acad-table th { padding: 10px 14px; text-align: left; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; color: #475569; background: #f1f5f9; }
.acad-table td { padding: 12px 14px; border-top: 1px solid #eef2f7; font-size: 12px; color: #0f172a; }
.acad-table td.muted { color: #64748b; }
.acad-table .grade-badge { padding: 4px 10px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; font-size: 11px; font-weight: 800; }
.acad-table .status-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; }
.acad-table .status-badge.present { background: #ecfdf5; color: #047857; }
.acad-table .status-badge.absent { background: #fef2f2; color: #b91c1c; }
.acad-table .status-badge.excused { background: #fffbeb; color: #92400e; }
html.dark-theme .acad-table th { background: #0f172a; color: #cbd5e1; }
html.dark-theme .acad-table td { border-top-color: #334155; color: #f8fafc; }
html.dark-theme .acad-table td.muted { color: #94a3b8; }
html.dark-theme .acad-stat.blue { background: #1e3a8a; border-color: #1d4ed8; color: #93c5fd; }
html.dark-theme .acad-stat.green { background: #064e3b; border-color: #047857; color: #34d399; }
html.dark-theme .acad-stat.red { background: #7f1d1d; border-color: #991b1b; color: #fca5a5; }
html.dark-theme .acad-stat.amber { background: #422006; border-color: #78350f; color: #fbbf24; }

.aq-view { margin: 12px 0 4px; padding: 12px 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
.aq-view-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
.aq-view-head h4 { margin: 0; font-size: 12px; font-weight: 800; color: #0f172a; }
.aq-view-total { font-size: 11px; color: #64748b; }
.aq-item { padding: 8px 0; border-top: 1px solid #e2e8f0; }
.aq-item:first-child { border-top: 0; padding-top: 0; }
.aq-item-head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; flex-wrap: wrap; }
.aq-item-head b { font-size: 12px; color: #2563eb; }
.aq-item-points { font-size: 10px; font-weight: 700; color: #475569; padding: 2px 6px; background: #e2e8f0; border-radius: 999px; }
.aq-item-type { font-size: 10px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: .04em; }
.aq-item-text { margin: 0; font-size: 12px; color: #0f172a; line-height: 1.5; white-space: pre-wrap; }
.aq-item-options { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.aq-item-options li { font-size: 12px; color: #334155; line-height: 1.5; }
.aq-opt-letter { font-weight: 700; color: #475569; }
.aq-item-hint { margin: 4px 0 0; font-size: 11px; color: #64748b; font-style: italic; }
.assignment-overview-list { display: grid; gap: 8px; padding: 0 18px 16px; }
.assignment-overview-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 12px; border: 1px solid #e2e8f0; border-radius: 11px; background: #f8fafc; color: #2563eb; }
.assignment-overview-item div { min-width: 0; display: grid; gap: 4px; }
.assignment-overview-item b { overflow: hidden; color: #0f172a; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.assignment-overview-item span { color: #64748b; font-size: 10px; }
.assignment-overview-link { justify-self: start; margin-top: 4px; }
.assignment-submit-modal { width: min(100%,680px); max-height: calc(100vh - 36px); overflow-y: auto; }
.assignment-submit-modal textarea { width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 9px; background: #fff; color: #0f172a; font: inherit; font-size: 13px; resize: vertical; }
.assignment-submit-modal textarea:focus, .assignment-submit-modal input:focus { outline: 2px solid #93c5fd; outline-offset: 1px; border-color: #2563eb; }
.assignment-submit-scroll { max-height: min(52vh,520px); overflow-y: auto; padding: 2px 4px 4px 0; }
.aq-form-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 2px 10px; color: #475569; font-size: 11px; }
.aq-form-heading div { display: grid; gap: 3px; }
.aq-form-heading strong { color: #0f172a; font-size: 13px; }
.aq-form-heading span:last-child { white-space: nowrap; }
.aq-answer-card { display: grid; gap: 10px; margin: 0 0 10px; padding: 13px; border: 1px solid #e2e8f0; border-radius: 11px; background: #fff; }
.aq-answer-meta { display: flex; align-items: center; justify-content: space-between; color: #2563eb; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; }
.aq-answer-meta span:last-child { padding: 3px 7px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; }
.aq-answer-card h4 { margin: 0; color: #0f172a; font-size: 13px; line-height: 1.5; white-space: pre-wrap; }
.aq-choice-list { display: grid; gap: 7px; min-width: 0; margin: 0; padding: 0; border: 0; }
.aq-choice-list legend { margin-bottom: 2px; color: #64748b; font-size: 11px; }
.aq-choice-option { display: flex; align-items: center; gap: 9px; min-height: 42px; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 9px; background: #fff; color: #334155; font-size: 12px; line-height: 1.4; cursor: pointer; }
.aq-choice-option.selected { border-color: #60a5fa; background: #eff6ff; color: #1e3a8a; }
.aq-choice-option input { width: 16px; height: 16px; flex: 0 0 16px; margin: 0; accent-color: #2563eb; }
.aq-choice-letter { display: grid; width: 22px; height: 22px; flex: 0 0 22px; place-items: center; border-radius: 7px; background: #f1f5f9; color: #475569; font-size: 10px; font-weight: 800; }
.aq-blank-fields { display: grid; gap: 8px; }
.aq-blank-fields label { display: grid; gap: 5px; color: #64748b; font-size: 10px; font-weight: 700; }
.aq-blank-fields input, .assignment-submit-modal .aq-answer-card input[type="text"] { width: 100%; min-width: 0; height: 40px; padding: 0 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0f172a; font: inherit; font-size: 12px; }
.assignment-free-text-label, .assignment-file-label { color: #334155; font-size: 12px; font-weight: 750; }
.assignment-file-selected { display: flex; align-items: center; gap: 9px; padding: 10px; border: 1px solid #a7f3d0; border-radius: 9px; background: #ecfdf5; color: #047857; }
.assignment-file-selected span { flex: 1; overflow: hidden; font-size: 12px; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.assignment-file-selected button { display: grid; place-items: center; border: 0; background: transparent; color: #b91c1c; cursor: pointer; }
.assignment-submit-error { padding: 10px 12px; border: 1px solid #fecaca; border-radius: 9px; background: #fef2f2; color: #991b1b; font-size: 12px; }
.assignment-submit-actions { display: flex; justify-content: flex-end; gap: 9px; padding-top: 4px; border-top: 1px solid #e2e8f0; }
html.dark-theme .aq-view { border-color: #334155; background: #0f172a; }
html.dark-theme .aq-view-head h4 { color: #f8fafc; }
html.dark-theme .aq-view-total { color: #94a3b8; }
html.dark-theme .aq-item { border-top-color: #334155; }
html.dark-theme .aq-item-points { background: #334155; color: #cbd5e1; }
html.dark-theme .aq-item-text { color: #f8fafc; }
html.dark-theme .aq-item-options li { color: #cbd5e1; }
html.dark-theme .aq-item-hint { color: #94a3b8; }
html.dark-theme .assignment-overview-item { border-color: #334155; background: #0f172a; }
html.dark-theme .assignment-overview-item b, html.dark-theme .aq-form-heading strong, html.dark-theme .aq-answer-card h4 { color: #f8fafc; }
html.dark-theme .assignment-overview-item span, html.dark-theme .aq-form-heading, html.dark-theme .aq-choice-list legend { color: #94a3b8; }
html.dark-theme .aq-answer-card, html.dark-theme .aq-choice-option { border-color: #334155; background: #1e293b; }
html.dark-theme .aq-choice-option { color: #e2e8f0; }
html.dark-theme .aq-choice-option.selected { border-color: #3b82f6; background: #172554; color: #dbeafe; }
html.dark-theme .aq-choice-letter { background: #0f172a; color: #cbd5e1; }
html.dark-theme .aq-blank-fields label, html.dark-theme .assignment-free-text-label, html.dark-theme .assignment-file-label { color: #cbd5e1; }
html.dark-theme .aq-blank-fields input, html.dark-theme .assignment-submit-modal textarea, html.dark-theme .assignment-submit-modal .aq-answer-card input[type="text"] { border-color: #475569; background: #0f172a; color: #f8fafc; }
html.dark-theme .assignment-submit-actions { border-top-color: #334155; }
html.dark-theme .assignment-submit-error { border-color: #7f1d1d; background: #450a0a; color: #fecaca; }
`;