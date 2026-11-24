import { useEffect, useState } from 'react';
import { 
  BookOpen, Bot, CalendarDays, CheckCircle2, Clock3, CreditCard, 
  FileText, FlaskConical, KeyRound, Library, LogOut, Menu, Moon, 
  RefreshCw, ShieldCheck, Sun, UserRound, X, Search, Bell, ArrowRight,
  AlertCircle // <-- NEW: For enrollment form
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import FileUploader from '../../components/FileUploader';
import NotificationBell from '../../components/NotificationBell'; // NEW
import StudentProfile from './StudentProfile';
import StudentMaterialsTab from './StudentMaterialsTab';   // NEW

const dateText = (value) => value ? new Date(value).toLocaleString() : 'Never';
const durationText = (seconds) => { 
  const t = Math.max(0, Math.floor(Number(seconds || 0))); 
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60); 
  return h ? `${h}h ${m}m` : m ? `${m}m ${t % 60}s` : `${t}s`; 
};
const json = (r) => r.json().catch(() => ({}));

// NEW: student learning content fetcher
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
  
  // Local Sidebar & Theme State
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Password Modal State
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  // Assignment Submission State
  const [submissionUrl, setSubmissionUrl] = useState('');
  const [submissionFileName, setSubmissionFileName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // NEW: Enrollment Form State
  const [enrollmentData, setEnrollmentData] = useState(null);
  const [choices, setChoices] = useState({});
  const [isEnrolling, setIsEnrolling] = useState(false);

  // NEW: Academic data (grades, attendance)
  const [gradesData, setGradesData] = useState(null);
  const [attendanceData, setAttendanceData] = useState(null);

  // NEW: Learning content (materials + assignments)
  const [contentData, setContentData] = useState(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [activeContent, setActiveContent] = useState('materials'); // 'materials' | 'assignments'
  const [submitFor, setSubmitFor] = useState(null); // assignment object being submitted
  const [submitText, setSubmitText] = useState('');
  const [submitFile, setSubmitFile] = useState(null); // { url, originalName, fileSize, mimeType }

  const load = async () => {
    setError('');
    try {
      const r = await secureFetch('/api/auth/me');
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Unable to load your account.');
      setUser(d.user || null);

      // NEW: Enrollment Gate check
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

  // Theme Toggle Logic
  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark-theme');
    else document.documentElement.classList.remove('dark-theme');
  }, [isDark]);

  // NEW: Academic data loaders
  const loadGrades = async () => {
    try {
      const res = await secureFetch('/api/student/grades');
      if (res.ok) setGradesData(await json(res));
    } catch (_) { /* silent */ }
  };
  const loadAttendance = async () => {
    try {
      const res = await secureFetch('/api/student/attendance');
      if (res.ok) setAttendanceData(await json(res));
    } catch (_) { /* silent */ }
  };

  // NEW: Optimistic content loader — keep old data visible on refresh
  const loadContent = async () => {
    if (!contentData) setLoadingContent(true); // only spinner on very first load
    try { setContentData(await fetchStudentContent()); }
    finally { setLoadingContent(false); }
  };

  // NEW: Prefetch learning content on mount (optimistic)
  useEffect(() => {
    void loadContent();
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

  const handleSubmitAssignment = async (assignmentId = 'current-active-id') => {
    if (!submissionUrl) return alert('Please upload a file first.');
    
    setIsSubmitting(true);
    try {
      const res = await secureFetch(`/api/student/assignments/${assignmentId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: submissionUrl })
      });
      
      if (res.ok) {
        alert('Assignment submitted successfully!');
        setSubmissionUrl('');
        setSubmissionFileName('');
      } else {
        alert('Failed to submit assignment.');
      }
    } catch (err) {
      alert('Error submitting assignment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // NEW: Handle Enrollment Submission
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
        const err = await json(res);
        alert(err.message || 'Failed to submit enrollment.');
      }
    } catch (err) {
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
    if (targetTab === 'content' || targetTab === 'assignments') loadContent();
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
            <div className="dash-mark">S</div>
            <div><b>SomeshaKakuma</b><span>Student Portal</span></div>
          </div>
          <nav>
            <Nav active={tab === 'overview'} onClick={() => handleNav('overview')} icon={<CheckCircle2 size={17}/>} text="Overview"/>
            <Nav active={tab === 'learning'} onClick={() => handleNav('learning')} icon={<BookOpen size={17}/>} text="My Learning"/>
            <Nav active={tab === 'grades'} onClick={() => handleNav('grades')} icon={<FileText size={17}/>} text="Grades"/>
            <Nav active={tab === 'attendance'} onClick={() => handleNav('attendance')} icon={<Clock3 size={17}/>} text="Attendance"/>
            <Nav active={tab === 'labs'} onClick={() => handleNav('labs')} icon={<FlaskConical size={17}/>} text="Virtual Labs"/>
            <Nav active={tab === 'content'} onClick={() => handleNav('content')} icon={<FileText size={17}/>} text="Materials"/>
            <Nav active={tab === 'assignments'} onClick={() => handleNav('assignments')} icon={<FileText size={17}/>} text="Assignments"/>
            <Nav active={tab === 'schedule'} onClick={() => handleNav('schedule')} icon={<CalendarDays size={17}/>} text="Schedule"/>
            <Nav active={tab === 'fees'} onClick={() => handleNav('fees')} icon={<CreditCard size={17}/>} text="Fees & Payment"/>
            <Nav active={tab === 'ai-assistant'} onClick={() => handleNav('ai-assistant')} icon={<Bot size={17}/>} text="AI Assistant"/>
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
                 : tab === 'grades' ? 'Grades & Results'
                 : tab === 'attendance' ? 'Attendance'
                 : tab === 'labs' ? 'Virtual Labs'
                 : tab === 'content' ? 'Learning Materials'
                 : tab === 'assignments' ? 'Assignments'
                 : tab === 'schedule' ? 'Schedule'
                 : tab === 'fees' ? 'Fees & Payment'
                 : tab === 'ai-assistant' ? 'AI Assistant'
                 : 'My Profile'}
              </h1>
              <p>Learning, academic work and account security in one place.</p>
            </div>
          </div>
          <div className="dash-actions">
            <span className="secure-badge">● Secure session</span>
            <NotificationBell onNavigate={(link) => handleNav(link)} />
            <button className="secondary theme-toggle-btn" onClick={() => setIsDark(!isDark)} title="Toggle theme">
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
                <p>Course, assignment, schedule and academic-record surfaces are prepared for the academic APIs.</p>
                <div className="hero-buttons">
                  <button className="primary" onClick={() => setTab('learning')}><BookOpen size={15}/>Open learning</button>
                  <button className="secondary" onClick={() => setTab('profile')}><ShieldCheck size={15}/>Account security</button>
                </div>
              </div>
              <BookOpen className="hero-icon" size={58}/>
            </section>
            <section className="stat-grid">
              <Stat title="Courses" value="—" note="Course API not connected" icon={<BookOpen size={18}/>}/>
              <Stat title="Assignments" value="—" note="Assignment API not connected" icon={<FileText size={18}/>}/>
              <Stat title="Portal time" value={durationText(activity.totalTimeSeconds)} note="Server-tracked activity" icon={<Clock3 size={18}/>}/>
              <Stat title="Account" value={user?.isVerified ? 'Verified' : 'Pending'} note={user?.role || 'student'} icon={<CheckCircle2 size={18}/>}/>
            </section>
            <div className="grid-2">
              <Panel title="Upcoming work" subtitle="Ready for academic assignment data.">
                <div className="empty">
                  <FileText size={24}/>
                  <b>No live assignments yet.</b>
                  <p>Connect the assignment service to show deadlines, priorities and submission status.</p>
                </div>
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
          <Panel title="My Learning" subtitle="Course cards are ready for live academic records.">
            <div className="feature-grid">
              <Feature icon={<BookOpen size={18}/>} title="Courses" text="Course list, modules, materials and progress."/>
              <Feature icon={<CheckCircle2 size={18}/>} title="Achievements" text="Certificates and completion milestones."/>
              <Feature icon={<Clock3 size={18}/>} title="Progress" text="Engagement and completion insights."/>
            </div>
            <div className="empty">
              <BookOpen size={24}/>
              <b>No course data connected.</b>
              <p>The authentication system is ready; course records belong to the academic data service.</p>
            </div>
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
            <div className="empty" style={{ minHeight: '300px' }}>
              <FlaskConical size={32} style={{ opacity: 0.5, marginBottom: '10px' }}/>
              <b>Labs Module</b>
              <p>The lab environment is currently under construction. Your practical simulations will appear here.</p>
            </div>
          </Panel>
        )}

        {tab === 'content' && (
          <Panel title="Learning Materials" subtitle="Browse materials and assignments by subject and topic.">
            <StudentMaterialsTab
              data={contentData}
              loading={loadingContent}
              onSubmitAssignment={(a) => { setSubmitFor(a); setSubmitText(''); setSubmitFile(null); }}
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

                        {/* NEW: Questions render */}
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
                            onClick={() => { setSubmitFor(a); setSubmitText(''); setSubmitFile(null); }}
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

        {tab === 'schedule' && (
          <Panel title="Schedule" subtitle="Your timetable will appear here.">
            <div className="empty">
              <CalendarDays size={24}/>
              <b>No schedule records connected.</b>
              <p>Connect the timetable service for classes, rooms, meetings and reminders.</p>
            </div>
          </Panel>
        )}

        {tab === 'fees' && (
          <Panel title="Fees & Payment" subtitle="Pay your academic fees securely.">
            <div className="empty" style={{ minHeight: '300px' }}>
              <CreditCard size={32} style={{ opacity: 0.5, marginBottom: '10px' }}/>
              <b>Payments Module</b>
              <p>M-Pesa payment integration is currently disabled on this system. Please contact the administration to pay your fees.</p>
            </div>
          </Panel>
        )}

        {tab === 'ai-assistant' && (
          <Panel title="AI Assistant" subtitle="Ask questions about your courses and materials.">
            <div className="empty" style={{ minHeight: '300px' }}>
              <Bot size={32} style={{ opacity: 0.5, marginBottom: '10px' }}/>
              <b>AI Tutor</b>
              <p>The AI assistant is currently offline. It will be activated once the vector database is connected.</p>
            </div>
          </Panel>
        )}

        {tab === 'profile' && (
          <Panel title="Profile & Security" subtitle="Identity is controlled by the secure authentication service.">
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
            <StudentProfile user={user} />
            <button className="primary full" onClick={() => setPasswordOpen(true)}>
              <KeyRound size={15}/>Change password
            </button>
          </Panel>
        )}
      </main>

      {/* NEW: Submit Assignment Modal */}
      {submitFor && (
        <div className="modal-back">
          <div className="modal" style={{ maxWidth: 560 }}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">SUBMIT ASSIGNMENT</div>
                <h2>{submitFor.title}</h2>
              </div>
              <button className="icon" type="button" onClick={() => setSubmitFor(null)}><X size={18}/></button>
            </div>

            {/* NEW: questions in submit modal */}
            {submitFor.questions?.length > 0 && (
              <div style={{ maxHeight: 260, overflowY: 'auto', marginBottom: 8 }}>
                <AssignmentQuestionsView questions={submitFor.questions} />
              </div>
            )}

            {(submitFor.submissionType === 'text' || submitFor.submissionType === 'either') && (
              <>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>Your answer</label>
                <textarea
                  rows={6}
                  value={submitText}
                  onChange={(e) => setSubmitText(e.target.value)}
                  placeholder={submitFor.questions?.length > 0 ? 'Type your answers here (e.g. 1: …, 2: (a) …, 3: blank = …)' : 'Type your answer here…'}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontFamily: 'inherit', fontSize: '13px' }}
                />
              </>
            )}

            {(submitFor.submissionType === 'file' || submitFor.submissionType === 'either') && (
              <>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginTop: '10px', display: 'block' }}>
                  Attach a file {submitFor.submissionType === 'either' ? '(or fill the text above)' : ''}
                </label>
                {submitFile ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', marginTop: '6px' }}>
                    <FileText size={14} />
                    <span style={{ flex: 1, fontSize: '12px', fontWeight: 600, color: '#065f46' }}>{submitFile.originalName}</span>
                    <button type="button" onClick={() => setSubmitFile(null)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}><X size={16}/></button>
                  </div>
                ) : (
                  <FileUploader
                    context="ASSIGNMENT_SUBMIT"
                    label="Upload your work (PDF, DOCX, image)"
                    onUploadSuccess={(data) => setSubmitFile(data)}
                  />
                )}
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '18px' }}>
              <button className="secondary" onClick={() => setSubmitFor(null)} disabled={isSubmitting}>Cancel</button>
              <button
                className="primary"
                disabled={isSubmitting}
                onClick={async () => {
                  const textAnswer = submitText.trim();
                  const files = submitFile ? [{
                    fileUrl: submitFile.url,
                    fileName: submitFile.originalName,
                    fileSize: submitFile.fileSize,
                    mimeType: submitFile.mimeType,
                  }] : [];
                  if (submitFor.submissionType === 'file' && files.length === 0) return alert('Please upload a file.');
                  if (submitFor.submissionType === 'text' && !textAnswer) return alert('Please enter your answer.');

                  setIsSubmitting(true);
                  try {
                    const res = await secureFetch(`/api/student-materials/assignments/${submitFor._id}/submit`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ textAnswer, files }),
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message || 'Failed to submit.');
                    alert('Submitted successfully.');
                    setSubmitFor(null);
                    await loadContent();
                  } catch (err) {
                    alert(err.message);
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
              >
                {isSubmitting ? 'Submitting…' : 'Submit'}
              </button>
            </div>
          </div>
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

function Feature({icon, title, text}) {
  return (
    <div className="feature">
      <div className="feature-icon">{icon}</div>
      <b>{title}</b>
      <p>{text}</p>
    </div>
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

// NEW: assignment question view (used on the card and inside the submit modal)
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
            <span className="aq-item-type">{String(q.type || '').replace(/_/g, ' ')}</span>
          </div>
          <p className="aq-item-text">{q.text}</p>
          {q.type === 'multiple_choice' && Array.isArray(q.options) && q.options.length > 0 && (
            <ul className="aq-item-options">
              {q.options.map((opt, oIdx) => (
                <li key={oIdx}>
                  <span className="aq-opt-letter">{String.fromCharCode(65 + oIdx)}.</span> {opt.text}
                </li>
              ))}
            </ul>
          )}
          {q.type === 'fill_in_blank' && (
            <p className="aq-item-hint">
              Fill in the blank
              {Array.isArray(q.blankAnswers) && q.blankAnswers.length > 1 ? 's' : ''} in your answer below.
            </p>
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

/* MOBILE SIDEBAR */
.hamburger-btn { display: none; background: transparent; border: 0; color: #0f172a; cursor: pointer; padding: 4px; margin-top: 4px; }
.mobile-close-btn { display: none; background: transparent; border: 0; color: #94a3b8; cursor: pointer; position: absolute; top: 18px; right: 14px; }
.sidebar-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(2px); z-index: 999; }

/* DARK MODE OVERRIDES */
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

/* =========================================================
   NEW: ENROLLMENT FORM STYLES
   ========================================================= */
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

/* NEW: Grades & Attendance */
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

/* =========================================================
   NEW: Assignment questions view (student side)
   ========================================================= */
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
html.dark-theme .aq-view { border-color: #334155; background: #0f172a; }
html.dark-theme .aq-view-head h4 { color: #f8fafc; }
html.dark-theme .aq-view-total { color: #94a3b8; }
html.dark-theme .aq-item { border-top-color: #334155; }
html.dark-theme .aq-item-points { background: #334155; color: #cbd5e1; }
html.dark-theme .aq-item-text { color: #f8fafc; }
html.dark-theme .aq-item-options li { color: #cbd5e1; }
html.dark-theme .aq-item-hint { color: #94a3b8; }
`;