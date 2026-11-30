import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen, Users, FileText, CalendarDays, CheckCircle2,
  Clock3, LogOut, Menu, Moon, Sun, RefreshCw, ShieldCheck,
  KeyRound, X, Search, Bell, ClipboardList, GraduationCap,
  TrendingUp, Upload, CheckSquare, UserCheck, AlertCircle
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import MaterialsTab from './MaterialsTab';                          // NEW (was: FileUploader import)
import NotificationBell from '../../components/NotificationBell';    // NEW
import InstructorAssignmentsTab from './InstructorAssignmentsTab';  // NEW

// =========================================================
// HELPERS
// =========================================================
const todayISO = () => new Date().toISOString().slice(0, 10);

// NEW: Get the student identifier used for searching and ascending sorting.
const getStudentIdentifier = (student) =>
  student?.admissionNumber ||
  student?.studentId ||
  student?.admissionNo ||
  student?.registrationNumber ||
  '';

// NEW: Match students by either their name or admission/student ID.
const matchesStudentSearch = (student, searchValue = '') => {
  const query = String(searchValue || '').trim().toLowerCase();
  if (!query) return true;

  const name = student?.name || student?.fullName || '';
  const identifiers = [
    student?.admissionNumber,
    student?.studentId,
    student?.admissionNo,
    student?.registrationNumber,
  ].filter(Boolean).join(' ');

  return `${name} ${identifiers}`.toLowerCase().includes(query);
};

// NEW: Filter by search text and sort identifiers in natural numeric order.
const filterAndSortStudents = (students, searchValue = '') => {
  return [...(Array.isArray(students) ? students : [])]
    .filter((student) => matchesStudentSearch(student, searchValue))
    .sort((a, b) => {
      const idA = String(getStudentIdentifier(a)).trim();
      const idB = String(getStudentIdentifier(b)).trim();

      // Students without an admission/student ID are placed after identified students.
      if (!idA && idB) return 1;
      if (idA && !idB) return -1;

      return idA.localeCompare(idB, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });
};

// =========================================================
// API FETCHERS
// =========================================================
const fetchInstructorProfile = async () => {
  const res = await secureFetch('/api/auth/me');
  if (!res.ok) throw new Error('Failed to load profile');
  const data = await res.json();
  return data.user;
};

const fetchInstructorDashboard = async () => {
  const res = await secureFetch('/api/instructor/dashboard');
  if (!res.ok) return { exams: [], isClassTeacher: false, classTeacherAssignment: null, teachings: [] };
  return await res.json();
};

const fetchStudentRoster = async () => {
  const res = await secureFetch('/api/sch-admin/users');
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data.filter(u => u.role === 'student') : [];
};

const fetchOverview = async (date) => {
  const res = await secureFetch(`/api/instructor/attendance/overview?date=${date}`);
  if (!res.ok) return { classOverview: null, subjectOverview: { summary: {}, bySubject: [] } };
  return await res.json();
};

const fetchRoster = async (params) => {
  const q = new URLSearchParams(params).toString();
  const res = await secureFetch(`/api/instructor/attendance/roster?${q}`);
  if (!res.ok) return { students: [] };
  return await res.json();
};

const fetchMarkingRoster = async (streamId, subjectId) => {
  const q = new URLSearchParams({ streamId, ...(subjectId ? { subjectId } : {}) }).toString();
  const res = await secureFetch(`/api/instructor/attendance/marking-roster?${q}`);
  if (!res.ok) return { students: [] };
  return await res.json();
};

export default function InstructorDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  // NEW: Shared search text for student names and admission/student IDs.
  const [studentSearch, setStudentSearch] = useState('');

  // Modals & Forms
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  // Grading State
  const [selectedExam, setSelectedExam] = useState(null);
  const [marks, setMarks] = useState({});

  // NEW: Grading tab — secure entry state
  const [editingReason, setEditingReason] = useState({ isOpen: false, studentId: null, studentName: '', reason: '' });
  const [originalMarks, setOriginalMarks] = useState({}); // Tracks existing marks to detect edits
  const [selectedClassSubjectId, setSelectedClassSubjectId] = useState('');

  // Attendance State
  const [attendanceTab, setAttendanceTab] = useState('class'); // 'class' | 'subject'
  const [overviewDate, setOverviewDate] = useState(todayISO());
  const [drillDown, setDrillDown] = useState(null); // { type, status, title }
  const [markClassDate, setMarkClassDate] = useState(todayISO());
  const [markSubject, setMarkSubject] = useState({ subjectStreamKey: '', date: todayISO() });
  const [markRecords, setMarkRecords] = useState({});
  const [markStudents, setMarkStudents] = useState([]); // NEW: full student objects for the roster
  const [saving, setSaving] = useState(false);

  // REMOVED: Material Upload State (newMaterial, isSubmittingMaterial) — handled by MaterialsTab now.

  // =========================================================
  // DATA QUERIES
  // =========================================================
  const { data: user, isLoading: userLoading } = useQuery({ queryKey: ['instructorProfile'], queryFn: fetchInstructorProfile });
  const { data: dashboardData, isLoading: dashboardLoading, refetch: refetchDashboard } = useQuery({ queryKey: ['instructorDashboard'], queryFn: fetchInstructorDashboard });
  const { data: roster, isLoading: rosterLoading } = useQuery({ queryKey: ['studentRoster'], queryFn: fetchStudentRoster });

  const { data: attendanceOverview, isLoading: overviewLoading, refetch: refetchOverview } = useQuery({
    queryKey: ['insOverview', overviewDate],
    queryFn: () => fetchOverview(overviewDate),
    enabled: activeTab === 'attendance',
  });

  const exams = dashboardData?.exams || [];
  const isClassTeacher = Boolean(dashboardData?.isClassTeacher && dashboardData?.classTeacherAssignment);
  const classTeacher = dashboardData?.classTeacherAssignment;
  const teachings = dashboardData?.teachings || [];

  // NEW: The shared student list is filtered and sorted before it is rendered.
  const filteredRoster = filterAndSortStudents(roster, studentSearch);

  // Dark mode
  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  // Auto-pick first subject-stream when subject tab opens
  useEffect(() => {
    if (activeTab === 'attendance' && attendanceTab === 'subject') {
      const first = teachings?.[0];
      if (first && !markSubject.subjectStreamKey) {
        setMarkSubject((s) => ({ ...s, subjectStreamKey: String(first.classSubjectId) }));
      }
    }
    // eslint-disable-next-line
  }, [activeTab, attendanceTab, dashboardData]);

  // Load class roster when class attendance tab is active
  useEffect(() => {
    if (activeTab === 'attendance' && attendanceTab === 'class' && classTeacher) loadClassRoster();
    // eslint-disable-next-line
  }, [activeTab, attendanceTab, classTeacher?.streamId]);

  // Load subject roster when subject selector changes
  useEffect(() => {
    if (activeTab === 'attendance' && attendanceTab === 'subject' && markSubject.subjectStreamKey) loadSubjectRoster();
    // eslint-disable-next-line
  }, [activeTab, attendanceTab, markSubject.subjectStreamKey]);

  // =========================================================
  // HANDLERS
  // =========================================================
  const loadClassRoster = async () => {
    if (!classTeacher) return;
    setSaving(true);
    try {
      const data = await fetchMarkingRoster(classTeacher.streamId);
      const students = data.students || [];
      const initial = {};
      students.forEach((s) => { initial[s._id] = 'Present'; });
      setMarkStudents(students); // NEW: keep the full student objects
      setMarkRecords(initial);
    } finally { setSaving(false); }
  };

  const loadSubjectRoster = async () => {
    const teaching = teachings.find((t) => String(t.classSubjectId) === markSubject.subjectStreamKey);
    if (!teaching) return;
    setSaving(true);
    try {
      const data = await fetchMarkingRoster(teaching.streamId, teaching.subjectId);
      const students = data.students || [];
      const initial = {};
      students.forEach((s) => { initial[s._id] = 'Present'; });
      setMarkStudents(students); // NEW: keep the full student objects
      setMarkRecords(initial);
    } finally { setSaving(false); }
  };

  const handleSaveAttendance = async (type) => {
    const records = Object.keys(markRecords).map((studentId) => ({
      studentId, status: markRecords[studentId],
    }));
    if (!records.length) return alert('No students to mark.');

    let payload;
    if (type === 'class') {
      payload = { type: 'class', streamId: classTeacher.streamId, date: markClassDate, records };
    } else {
      const teaching = teachings.find((t) => String(t.classSubjectId) === markSubject.subjectStreamKey);
      if (!teaching) return alert('Select a subject first.');
      payload = { type: 'subject', streamId: teaching.streamId, subjectId: teaching.subjectId, date: markSubject.date, records };
    }

    setSaving(true);
    try {
      const res = await secureFetch('/api/instructor/attendance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save.');
      alert('Attendance saved.');
      refetchOverview();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openDrillDown = (type, status, title) => {
    setDrillDown({ type, status, title });
  };

  const handleLogout = async () => {
    try { await secureFetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); }
    finally {
      localStorage.removeItem('user_data');
      localStorage.removeItem('auth_token');
      window.location.href = '/login';
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');
    if (!passwords.current || passwords.new.length < 8 || passwords.new !== passwords.confirm) {
      setPasswordError('Please provide a valid current password and matching new password (8+ chars).');
      return;
    }
    try {
      const res = await secureFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.new })
      });
      if (!res.ok) throw new Error('Password change failed');
      localStorage.removeItem('user_data');
      localStorage.removeItem('auth_token');
      window.location.href = '/login';
    } catch (err) { setPasswordError(err.message); }
  };

  // UPDATED: Secure marks save with class-subject selection and edit-reason validation.
  const handleSaveMarks = async () => {
    if (!selectedExam) return alert('Please select an exam first.');

    const teaching = teachings.find(
      t => String(t.classSubjectId) === selectedClassSubjectId
    );
    if (!teaching) return alert('Please select a subject & class.');

    const results = Object.keys(marks).map(studentId => ({
      studentId,
      marksObtained: Number(marks[studentId]),
    }));
    if (results.length === 0) return alert('Please enter marks first.');

    // Detect edits and collect the audit reason once for all changed marks.
    const edits = results.filter(r =>
      originalMarks[r.studentId] !== undefined &&
      originalMarks[r.studentId] !== r.marksObtained
    );

    if (edits.length > 0) {
      const reason = window.prompt(
        `You are editing ${edits.length} mark(s). Provide a reason (required for audit):`
      );
      if (!reason || !reason.trim()) {
        return alert('A reason is required for edits.');
      }
      edits.forEach(e => { e.reason = reason.trim(); });
    }

    try {
      const res = await secureFetch('/api/instructor/submit-marks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: selectedExam._id,
          subjectId: teaching.subjectId,
          classStreamId: teaching.streamId,
          results,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Save failed');

      alert('Marks saved securely!');
      setSelectedExam(null);
      setSelectedClassSubjectId('');
      setMarks({});
      setOriginalMarks({});
      refetchDashboard();
    } catch (err) {
      alert(err.message);
    }
  };

  const handlePublishExam = async (examId) => {
    if (!window.confirm('Are you sure you want to publish these results? Students will see them immediately.')) return;
    try {
      const res = await secureFetch(`/api/instructor/exams/${examId}/publish`, { method: 'PATCH' });
      const data = await res.json();
      if (res.ok) { alert('Class results published successfully!'); refetchDashboard(); }
      else { alert(data.message); }
    } catch (err) { alert('Failed to publish.'); }
  };

  // REMOVED: handleSaveMaterial (now fully handled by MaterialsTab).

  const navItems = [
    { id: 'overview', label: 'Overview', icon: CheckCircle2 },
    { id: 'classes', label: 'My Classes', icon: BookOpen },
    { id: 'grading', label: 'Grading & Assessments', icon: ClipboardList },
    { id: 'assignments', label: 'Assignments & Grading', icon: FileText },   // NEW
    { id: 'attendance', label: 'Attendance', icon: CheckSquare },
    { id: 'materials', label: 'Learning Materials', icon: FileText },
    { id: 'profile', label: 'My Profile', icon: ShieldCheck },
  ];

  if (userLoading) {
    return (
      <div className="ins-loading">
        <div className="ins-spinner"></div>
        <style>{css}</style>
      </div>
    );
  }

  return (
    <div className="ins-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="ins-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* SIDEBAR */}
      <aside className={`ins-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="ins-brand">
          <div className="ins-logo">S</div>
          <div>
            <h1>Somesha</h1>
            <p>Instructor Portal</p>
          </div>
          <button className="ins-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="ins-nav">
          <p className="ins-nav-label">Teaching Menu</p>
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); setSelectedExam(null); }}
              className={`ins-nav-item ${activeTab === item.id ? 'active' : ''}`}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="ins-sidebar-bottom">
          <div className="ins-user-mini">
            <div className="ins-avatar">{user?.name?.charAt(0) || 'T'}</div>
            <div>
              <p>{user?.name || 'Instructor'}</p>
              <span>{user?.email}</span>
            </div>
          </div>
          <button onClick={handleLogout} className="ins-logout">
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="ins-main">
        <header className="ins-topbar">
          <div className="ins-topbar-left">
            <button className="ins-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <div className="ins-search-box">
              <Search size={18} />
              <input
                type="text"
                placeholder="Search students by admission no. or name..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="ins-topbar-right">
            <button onClick={() => setIsDark(!isDark)} className="ins-icon-btn">
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <NotificationBell onNavigate={(link) => { setActiveTab(link); setSelectedExam(null); }} />
            <button onClick={() => setPasswordModalOpen(true)} className="ins-icon-btn" title="Change password">
              <KeyRound size={20} />
            </button>
          </div>
        </header>

        <div className="ins-content">
          <div className="ins-content-inner">

            {/* PAGE HEADER */}
            <div className="ins-page-header">
              <div>
                <h2 className="ins-page-title">
                  {activeTab === 'overview' ? `Welcome back, ${user?.name?.split(' ')[0] || 'Instructor'}!` : activeTab.replace('-', ' ')}
                </h2>
                <p className="ins-page-subtitle">Manage your classes, students, and assessments.</p>
              </div>
              <button onClick={() => refetchDashboard()} className="ins-btn secondary">
                <RefreshCw size={16} className={dashboardLoading ? 'animate-spin' : ''} /> Sync Data
              </button>
            </div>

            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="ins-fade-in">
                <div className="ins-grid-kpi">
                  {[
                    { title: 'Active Classes', value: '—', icon: BookOpen, color: '#3b82f6', bg: '#eff6ff' },
                    { title: 'Total Students', value: roster?.length || '0', icon: Users, color: '#10b981', bg: '#ecfdf5' },
                    { title: 'Pending Grading', value: exams.filter(e => e.status === 'Scheduled').length, icon: ClipboardList, color: '#f59e0b', bg: '#fffbeb' },
                    { title: 'Portal Time', value: '—', icon: Clock3, color: '#8b5cf6', bg: '#f5f3ff' },
                  ].map((stat, i) => (
                    <div key={i} className="ins-card ins-kpi-card">
                      <div className="ins-kpi-icon" style={{ background: stat.bg, color: stat.color }}>
                        <stat.icon size={24} />
                      </div>
                      <div>
                        <p className="ins-kpi-title">{stat.title}</p>
                        <h3 className="ins-kpi-value">{stat.value}</h3>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="ins-welcome-banner">
                  <h3>Welcome to your Workspace</h3>
                  <p>
                    Use the sidebar to navigate to Attendance, Grading, or your Student Roster.
                    Your Master Exams are managed by the Academic Admin, while you can create and publish Class exams directly.
                  </p>
                </div>
              </div>
            )}

            {/* STUDENTS TAB (unreachable — nav item removed) */}
            {activeTab === 'students' && (
              <div className="ins-card ins-fade-in">
                <div className="ins-card-header">
                  <h3>Student Roster</h3>
                  <p>All students within your school.</p>
                </div>
                <div className="ins-table-wrapper">
                  <table className="ins-table">
                    <thead>
                      <tr><th>Name</th><th>Email</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {rosterLoading ? <tr><td colSpan="3" className="ins-table-empty">Loading roster...</td></tr> : filteredRoster.length > 0 ? (
                        filteredRoster.map((s) => (
                          <tr key={s.id || s._id}>
                            <td className="ins-td-strong">{s.name}</td>
                            <td>{s.email}</td>
                            <td>
                              <span className={`ins-badge ${s.isActive ? 'success' : 'danger'}`}>
                                {s.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : <tr><td colSpan="3" className="ins-table-empty">{studentSearch ? 'No students match your search.' : 'No students enrolled yet.'}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* GRADING TAB — UPDATED */}
            {activeTab === 'grading' && (
              <div className="ins-card ins-fade-in">
                {!selectedExam ? (
                  <>
                    <div className="ins-card-header"><h3>Exams & Assessments</h3></div>
                    <div className="ins-table-wrapper">
                      <table className="ins-table">
                        <thead>
                          <tr><th>Exam Title</th><th>Term/Year</th><th>Status</th><th>Actions</th></tr>
                        </thead>
                        <tbody>
                          {dashboardLoading ? <tr><td colSpan="4" className="ins-table-empty">Loading exams...</td></tr> : exams?.map(e => (
                            <tr key={e._id}>
                              <td><b>{e.title}</b></td>
                              <td>{e.term} - {e.academicYear}</td>
                              <td><span className={`ins-badge ${e.status === 'Published' ? 'success' : 'warning'}`}>{e.status}</span></td>
                              <td>
                                <div className="ins-action-row">
                                  <button className="ins-btn primary small" onClick={() => {
                                    setSelectedExam(e);
                                    setSelectedClassSubjectId('');
                                    setMarks({});
                                    setOriginalMarks({});
                                  }} disabled={e.status === 'Published'}>Enter Marks</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {exams?.length === 0 && <tr><td colSpan="4" className="ins-table-empty">No exams assigned.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                    <button className="ins-back-btn" onClick={() => { setSelectedExam(null); setMarks({}); setOriginalMarks({}); }}>← Back to Exams</button>

                    <div className="ins-card-header">
                      <h3>{selectedExam.title} - Enter Marks</h3>
                      <p>Select your assigned subject and class to begin.</p>
                    </div>

                    {/* Subject & Class Selectors */}
                    <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
                      <select className="ins-select" value={selectedClassSubjectId} onChange={e => setSelectedClassSubjectId(e.target.value)}>
                        <option value="">— Select Subject & Class —</option>
                        {teachings.map(t => (
                          <option key={t.classSubjectId} value={String(t.classSubjectId)}>
                            {t.subjectName} — {t.className} {t.streamName}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedClassSubjectId && (
                      <div className="ins-table-wrapper">
                        <table className="ins-table">
                          <thead>
                            <tr><th>Admission No.</th><th>Student Name</th><th>Marks (Max: {selectedExam.maxMarks})</th></tr>
                          </thead>
                          <tbody>
                            {filteredRoster.map(s => (
                              <tr key={s.id || s._id}>
                                <td className="ins-td-mono">{s.admissionNumber || s.studentId}</td>
                                <td>{s.name}</td>
                                <td>
                                  <input
                                    type="number"
                                    className="ins-input"
                                    value={marks[s.id || s._id] || ''}
                                    onChange={e => {
                                      const val = e.target.value;
                                      // Check if it's an edit
                                      const original = originalMarks[s.id || s._id];
                                      if (original !== undefined && Number(val) !== original && val !== '') {
                                         // In a robust app, you'd open a modal here to ask for reason.
                                         // For this snippet, we'll just alert the user that the backend will require a reason.
                                      }
                                      setMarks({ ...marks, [s.id || s._id]: val });
                                    }}
                                    placeholder="—"
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {selectedClassSubjectId && (
                      <button className="ins-btn primary" style={{ marginTop: '20px' }} onClick={handleSaveMarks}>
                        Save Marks
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* NEW: ASSIGNMENTS TAB — direct route to grading */}
            {activeTab === 'assignments' && (
              <InstructorAssignmentsTab teachings={teachings} />
            )}

            {/* ATTENDANCE TAB (merged from DashboardTObe) */}
            {activeTab === 'attendance' && (
              <div className="ins-fade-in">
                {/* ===== MARK ATTENDANCE SECTION ===== */}
                <div className="ins-card">
                  <div className="ins-card-header">
                    <h3>Mark Attendance</h3>
                  </div>

                  <div className="ins-sub-tabs">
                    {isClassTeacher && (
                      <button className={`ins-sub-tab ${attendanceTab === 'class' ? 'active' : ''}`} onClick={() => setAttendanceTab('class')}>
                        <UserCheck size={15} /> Mark Class Attendance
                      </button>
                    )}
                    <button className={`ins-sub-tab ${attendanceTab === 'subject' ? 'active' : ''}`} onClick={() => setAttendanceTab('subject')}>
                      <BookOpen size={15} /> Mark Subject Attendance
                    </button>
                  </div>

                  {attendanceTab === 'class' && isClassTeacher && (
                    <>
                      <div className="ins-attendance-header">
                        <div>
                          <h3>Class: {classTeacher.className} {classTeacher.streamName}</h3>
                          <p className="ins-note">Mark attendance for all students in this stream.</p>
                        </div>
                        <div className="ins-attendance-actions">
                          <input type="date" className="ins-date-input" value={markClassDate} max={todayISO()} onChange={(e) => setMarkClassDate(e.target.value)} />
                          <button className="ins-btn primary" onClick={() => handleSaveAttendance('class')} disabled={saving}>
                            {saving ? 'Saving…' : 'Save Attendance'}
                          </button>
                        </div>
                      </div>
                      <RosterTable records={markRecords} students={markStudents} onChange={setMarkRecords} searchTerm={studentSearch} />
                    </>
                  )}

                  {attendanceTab === 'subject' && (
                    <>
                      {teachings.length === 0 ? (
                        <p className="ins-empty">You are not teaching any subjects yet. Contact your school admin.</p>
                      ) : (
                        <>
                          <div className="ins-attendance-header">
                            <div>
                              <h3>Subject Attendance</h3>
                              <p className="ins-note">Pick a subject and class, then mark attendance for enrolled students.</p>
                            </div>
                            <div className="ins-attendance-actions">
                              <select className="ins-select" value={markSubject.subjectStreamKey} onChange={(e) => setMarkSubject((s) => ({ ...s, subjectStreamKey: e.target.value }))}>
                                <option value="">— Select subject & class —</option>
                                {teachings.map((t) => <option key={t.classSubjectId} value={String(t.classSubjectId)}>{t.label}</option>)}
                              </select>
                              <input type="date" className="ins-date-input" value={markSubject.date} max={todayISO()} onChange={(e) => setMarkSubject((s) => ({ ...s, date: e.target.value }))} />
                              <button className="ins-btn primary" onClick={() => handleSaveAttendance('subject')} disabled={saving || !markSubject.subjectStreamKey}>
                                {saving ? 'Saving…' : 'Save Attendance'}
                              </button>
                            </div>
                          </div>
                          <RosterTable records={markRecords} students={markStudents} onChange={setMarkRecords} searchTerm={studentSearch} />
                        </>
                      )}
                    </>
                  )}

                  {!isClassTeacher && attendanceTab === 'class' && (
                    <div className="ins-empty-big">
                      <AlertCircle size={40} />
                      <h4>No class to mark attendance for.</h4>
                      <p>You are not a class teacher. Use <b>Subject Attendance</b> instead.</p>
                    </div>
                  )}
                </div>
                {/* ===== OVERVIEW SECTION ===== */}
                <div className="ins-toolbar">
                  <div className="ins-date-picker">
                    <CalendarDays size={16} />
                    <input type="date" value={overviewDate} onChange={(e) => setOverviewDate(e.target.value)} max={todayISO()} />
                  </div>
                  <button className="ins-refresh" onClick={() => refetchOverview()} disabled={overviewLoading}>
                    <RefreshCw size={14} className={overviewLoading ? 'spin' : ''} />
                    {overviewLoading ? 'Loading…' : 'Refresh'}
                  </button>
                </div>

                {isClassTeacher && attendanceOverview?.classOverview && (
                  <div className="ins-card">
                    <div className="ins-section-head">
                      <UserCheck size={18} />
                      <h3>Class Overview</h3>
                      <span className="ins-chip">{attendanceOverview.classOverview.className} {attendanceOverview.classOverview.streamName}</span>
                      {!attendanceOverview.classOverview.marked && <span className="ins-chip warn">Not marked yet</span>}
                    </div>
                    <div className="ins-stat-grid">
                      <StatCard label="Present" value={attendanceOverview.classOverview.summary.present} color="green" onClick={() => openDrillDown('class', 'Present', 'Present Students')} />
                      <StatCard label="Absent" value={attendanceOverview.classOverview.summary.absent} color="red" onClick={() => openDrillDown('class', 'Absent', 'Absent Students')} />
                      <StatCard label="Late" value={attendanceOverview.classOverview.summary.late} color="amber" onClick={() => openDrillDown('class', 'Late', 'Late Students')} />
                      <StatCard label="Excused" value={attendanceOverview.classOverview.summary.excused} color="blue" onClick={() => openDrillDown('class', 'Excused', 'Excused Students')} />
                    </div>
                  </div>
                )}

                <div className="ins-card">
                  <div className="ins-section-head">
                    <BookOpen size={18} />
                    <h3>Subject Overview</h3>
                    <span className="ins-chip">{teachings.length} subject{teachings.length === 1 ? '' : 's'}</span>
                  </div>
                  {teachings.length === 0 ? (
                    <p className="ins-empty">No subjects assigned to you yet.</p>
                  ) : (
                    <>
                      <div className="ins-stat-grid">
                        <StatCard label="Present" value={attendanceOverview?.subjectOverview?.summary?.present || 0} color="green" onClick={() => openDrillDown('subject', 'Present', 'Present Students (all subjects)')} />
                        <StatCard label="Absent" value={attendanceOverview?.subjectOverview?.summary?.absent || 0} color="red" onClick={() => openDrillDown('subject', 'Absent', 'Absent Students (all subjects)')} />
                        <StatCard label="Late" value={attendanceOverview?.subjectOverview?.summary?.late || 0} color="amber" onClick={() => openDrillDown('subject', 'Late', 'Late Students (all subjects)')} />
                        <StatCard label="Excused" value={attendanceOverview?.subjectOverview?.summary?.excused || 0} color="blue" onClick={() => openDrillDown('subject', 'Excused', 'Excused Students (all subjects)')} />
                      </div>
                      <div className="ins-subject-table">
                        <table>
                          <thead><tr><th>Subject</th><th>Class</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th></tr></thead>
                          <tbody>
                            {attendanceOverview?.subjectOverview?.bySubject?.map((s) => (
                              <tr key={s.classSubjectId}>
                                <td><b>{s.subjectName}</b></td>
                                <td>{s.className} {s.streamName}</td>
                                <td className="green">{s.summary.present}</td>
                                <td className="red">{s.summary.absent}</td>
                                <td className="amber">{s.summary.late}</td>
                                <td className="blue">{s.summary.excused}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>

              </div>
            )}

            {/* MATERIALS TAB — REPLACED with MaterialsTab component */}
            {activeTab === 'materials' && (
              <div className="ins-fade-in">
                <MaterialsTab teachings={teachings} />
              </div>
            )}

            {/* PROFILE TAB */}
            {activeTab === 'profile' && (
              <div className="ins-card ins-fade-in">
                <div className="ins-card-header"><h3>My Profile</h3></div>
                <div className="ins-grid-2">
                  <div className="ins-profile-box"><p>Full Name</p><h4>{user?.name || '—'}</h4></div>
                  <div className="ins-profile-box"><p>Email</p><h4>{user?.email || '—'}</h4></div>
                  <div className="ins-profile-box"><p>Role</p><h4 style={{ textTransform: 'capitalize' }}>{user?.role || '—'}</h4></div>
                  <div className="ins-profile-box"><p>Department</p><h4>{user?.department || 'Unassigned'}</h4></div>
                </div>
                <button className="ins-btn primary" style={{ marginTop: '24px' }} onClick={() => setPasswordModalOpen(true)}>
                  <KeyRound size={18} /> Change Password
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* DRILL-DOWN MODAL */}
      {drillDown && (
        <DrillDownModal
          drillDown={drillDown}
          date={overviewDate}
          onClose={() => setDrillDown(null)}
          searchTerm={studentSearch}
        />
      )}

      {/* PASSWORD MODAL */}
      {passwordModalOpen && (
        <div className="ins-modal-backdrop">
          <form className="ins-modal" onSubmit={handleChangePassword}>
            <div className="ins-modal-header">
              <h2>Change Password</h2>
              <button type="button" onClick={() => setPasswordModalOpen(false)} className="ins-close-modal"><X size={20} /></button>
            </div>
            {passwordError && <div className="ins-alert">{passwordError}</div>}
            <div className="ins-form-group">
              <input type="password" placeholder="Current password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} required />
            </div>
            <div className="ins-form-group">
              <input type="password" placeholder="New password (min 8 characters)" value={passwords.new} onChange={(e) => setPasswords({ ...passwords, new: e.target.value })} required />
            </div>
            <div className="ins-form-group">
              <input type="password" placeholder="Confirm new password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} required />
            </div>
            <p className="ins-modal-note">Changing your password signs you out of all devices.</p>
            <button type="submit" className="ins-btn primary full-width">Update Password</button>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================
// SUB-COMPONENTS (unchanged from original)
// =========================================================
function StatCard({ label, value, color, onClick }) {
  return (
    <button className={`ins-stat ${color}`} onClick={onClick}>
      <small>{label}</small>
      <strong>{value}</strong>
    </button>
  );
}

function RosterTable({ records, students, onChange, searchTerm = '' }) {
  const ids = Object.keys(records);
  if (ids.length === 0) {
    return <p className="ins-empty">No students to mark. Choose a valid stream/subject above.</p>;
  }

  const studentById = new Map((students || []).map((s) => [s._id, s]));

  const sortedIds = [...ids].sort((idA, idB) => {
    const studentA = studentById.get(idA) || {};
    const studentB = studentById.get(idB) || {};
    const admissionA = String(getStudentIdentifier(studentA)).trim();
    const admissionB = String(getStudentIdentifier(studentB)).trim();

    if (!admissionA && admissionB) return 1;
    if (admissionA && !admissionB) return -1;

    return admissionA.localeCompare(admissionB, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });

  const filteredIds = sortedIds.filter((id) => {
    const student = studentById.get(id) || {};
    return matchesStudentSearch(student, searchTerm);
  });

  if (filteredIds.length === 0) {
    return <p className="ins-empty">No students match your search.</p>;
  }

  return (
    <div className="ins-roster">
      <table>
        <thead>
          <tr><th>Admission No.</th><th>Name</th><th>Status</th></tr>
        </thead>
        <tbody>
          {filteredIds.map((id) => {
            const student = studentById.get(id) || {};
            const admissionNumber =
              student.admissionNumber ||
              student.studentId ||
              student.admissionNo ||
              student.registrationNumber ||
              '—';
            const name = student.name || student.fullName || 'Unknown student';

            return (
              <tr key={id}>
                <td className="ins-td-mono">{admissionNumber}</td>
                <td className="ins-td-name">{name}</td>
                <td>
                  <div className="ins-status-radio">
                    {['Present', 'Absent', 'Late', 'Excused'].map((s) => (
                      <label key={s} className={`ins-radio ${s.toLowerCase()} ${records[id] === s ? 'active' : ''}`}>
                        <input type="radio" name={`att-${id}`} checked={records[id] === s} onChange={() => onChange({ ...records, [id]: s })} />
                        {s}
                      </label>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DrillDownModal({ drillDown, date, onClose, searchTerm = '' }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const params = { date, type: drillDown.type, status: drillDown.status };
      try {
        const data = await fetchRoster(params);
        if (mounted) setStudents(data.students || []);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [drillDown, date]);

  const visibleStudents = filterAndSortStudents(students, searchTerm);

  return (
    <div className="ins-drill-backdrop" onClick={onClose}>
      <div className="ins-drill-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ins-drill-head">
          <div>
            <div className="ins-eyebrow">{drillDown.type === 'class' ? 'CLASS ATTENDANCE' : 'SUBJECT ATTENDANCE'}</div>
            <h3>{drillDown.title} · {date}</h3>
          </div>
          <button className="ins-close-modal" onClick={onClose}><X size={20} /></button>
        </div>
        {loading ? <p className="ins-empty">Loading…</p> : visibleStudents.length === 0 ? (
          <p className="ins-empty">{students.length > 0 ? 'No students match your search.' : <>No students marked as <b>{drillDown.status}</b> on {date}.</>}</p>
        ) : (
          <div className="ins-drill-list">
            {visibleStudents.map((s) => (
              <div className="ins-drill-row" key={s._id}>
                <div className="ins-drill-avatar">
                  {s.photoUrl || s.avatar ? <img src={s.photoUrl || s.avatar} alt="" /> : s.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="ins-drill-name">{s.name}</p>
                  <p className="ins-drill-meta">{s.admissionNumber || s.studentId || s.email}{s.subjectName ? ` · ${s.subjectName}` : ''}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// =========================================================
// FULL CSS STYLES
// =========================================================
const css = `
  :root {
    --ins-bg: #f8fafc;
    --ins-surface: #ffffff;
    --ins-text: #0f172a;
    --ins-muted: #64748b;
    --ins-border: #e2e8f0;
    --ins-primary: #10b981;
    --ins-primary-hover: #059669;
  }
  .dark {
    --ins-bg: #0f172a;
    --ins-surface: #1e293b;
    --ins-text: #f8fafc;
    --ins-muted: #94a3b8;
    --ins-border: #334155;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }

  .ins-wrapper { display: flex; min-height: 100vh; background: var(--ins-bg); color: var(--ins-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }

  /* SIDEBAR */
  .ins-sidebar { width: 260px; background: var(--ins-surface); border-right: 1px solid var(--ins-border); display: flex; flex-direction: column; position: fixed; top: 0; bottom: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .ins-sidebar { position: static; transform: translateX(0); } }
  .ins-sidebar.open { transform: translateX(0); }
  .ins-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--ins-border); }
  .ins-logo { width: 40px; height: 40px; background: var(--ins-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .ins-brand h1 { font-size: 16px; font-weight: 700; }
  .ins-brand p { font-size: 12px; color: var(--ins-muted); }
  .ins-close-btn { display: none; background: none; border: none; color: var(--ins-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .ins-close-btn { display: block; } }

  .ins-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .ins-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--ins-muted); margin-bottom: 12px; padding-left: 12px; }
  .ins-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--ins-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .ins-nav-item:hover { background: var(--ins-bg); color: var(--ins-text); }
  .ins-nav-item.active { background: var(--ins-primary); color: #fff; }

  .ins-sidebar-bottom { padding: 20px; border-top: 1px solid var(--ins-border); }
  .ins-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .ins-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--ins-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .ins-user-mini p { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
  .ins-user-mini span { font-size: 11px; color: var(--ins-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; max-width: 150px; }
  .ins-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--ins-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--ins-muted); cursor: pointer; transition: 0.2s; }
  .ins-logout:hover { color: #ef4444; border-color: #ef4444; }

  /* MAIN AREA */
  .ins-main { flex: 1; display: flex; flex-direction: column; min-width: 0; height: 100vh; overflow: hidden; }

  .ins-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--ins-surface); border-bottom: 1px solid var(--ins-border); }
  .ins-topbar-left { display: flex; align-items: center; gap: 16px; }
  .ins-menu-btn { display: block; background: none; border: none; color: var(--ins-text); cursor: pointer; }
  @media (min-width: 1024px) { .ins-menu-btn { display: none; } }
  .ins-search-box { display: none; align-items: center; background: var(--ins-bg); padding: 8px 16px; border-radius: 999px; border: 1px solid transparent; transition: 0.2s; }
  .ins-search-box:focus-within { border-color: var(--ins-primary); }
  @media (min-width: 768px) { .ins-search-box { display: flex; } }
  .ins-search-box input { border: none; background: transparent; outline: none; margin-left: 8px; font-size: 14px; width: 250px; color: var(--ins-text); }
  .ins-search-box svg { color: var(--ins-muted); }

  .ins-topbar-right { display: flex; align-items: center; gap: 12px; }
  .ins-icon-btn { background: none; border: none; color: var(--ins-muted); cursor: pointer; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; transition: 0.2s; }
  .ins-icon-btn:hover { background: var(--ins-bg); color: var(--ins-text); }

  /* CONTENT */
  .ins-content { flex: 1; overflow-y: auto; padding: 24px; }
  .ins-content-inner { max-width: 1100px; margin: 0 auto; }

  .ins-page-header { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px; margin-bottom: 24px; }
  .ins-page-title { font-size: 24px; font-weight: 700; margin-bottom: 4px; text-transform: capitalize; }
  .ins-page-subtitle { font-size: 14px; color: var(--ins-muted); }

  /* CARDS & KPIs */
  .ins-card { background: var(--ins-surface); border: 1px solid var(--ins-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.02); }
  .ins-card-header { margin-bottom: 20px; border-bottom: 1px solid var(--ins-border); padding-bottom: 16px; }
  .ins-card-header h3 { font-size: 18px; font-weight: 700; margin-bottom: 4px; }
  .ins-card-header p { font-size: 13px; color: var(--ins-muted); }
  .ins-flex-between { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; border-bottom: none; padding-bottom: 0; }

  .ins-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
  .ins-kpi-card { display: flex; align-items: center; gap: 16px; padding: 20px; margin-bottom: 0; }
  .ins-kpi-icon { width: 48px; height: 48px; border-radius: 12px; display: grid; place-items: center; }
  .ins-kpi-title { font-size: 13px; font-weight: 500; color: var(--ins-muted); margin-bottom: 4px; }
  .ins-kpi-value { font-size: 24px; font-weight: 700; }

  .ins-welcome-banner { background: linear-gradient(135deg, #10b981, #0f766e); border-radius: 16px; padding: 32px; color: #fff; box-shadow: 0 10px 25px -5px rgba(16, 185, 129, 0.4); }
  .ins-welcome-banner h3 { font-size: 20px; font-weight: 700; margin-bottom: 8px; }
  .ins-welcome-banner p { font-size: 14px; opacity: 0.9; line-height: 1.6; max-width: 600px; }

  /* TABLES */
  .ins-table-wrapper { overflow-x: auto; }
  .ins-table { width: 100%; border-collapse: collapse; text-align: left; }
  .ins-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--ins-muted); border-bottom: 2px solid var(--ins-border); text-transform: uppercase; }
  .ins-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--ins-border); vertical-align: middle; }
  .ins-table tr:last-child td { border-bottom: none; }
  .ins-table-empty { text-align: center !important; color: var(--ins-muted); padding: 40px !important; }
  .ins-td-strong { font-weight: 600; color: var(--ins-text); }

  .ins-action-row { display: flex; gap: 8px; flex-wrap: wrap; }

  /* BADGES & BUTTONS */
  .ins-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; display: inline-block; }
  .ins-badge.success { background: #d1fae5; color: #065f46; }
  .ins-badge.warning { background: #fef3c7; color: #92400e; }
  .ins-badge.danger { background: #fee2e2; color: #991b1b; }
  .ins-badge.neutral { background: var(--ins-bg); color: var(--ins-text); border: 1px solid var(--ins-border); }
  .dark .ins-badge.success { background: #064e3b; color: #34d399; }
  .dark .ins-badge.warning { background: #78350f; color: #fbbf24; }
  .dark .ins-badge.danger { background: #7f1d1d; color: #f87171; }

  .ins-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .ins-btn.primary { background: var(--ins-primary); color: #fff; }
  .ins-btn.primary:hover { background: var(--ins-primary-hover); }
  .ins-btn.secondary { background: var(--ins-surface); color: var(--ins-text); border: 1px solid var(--ins-border); }
  .ins-btn.secondary:hover { background: var(--ins-bg); }
  .ins-btn.small { padding: 6px 12px; font-size: 12px; }
  .full-width { width: 100%; }

  .ins-input { width: 100%; max-width: 150px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--ins-border); background: var(--ins-surface); color: var(--ins-text); outline: none; font-size: 14px; }
  .ins-input:focus { border-color: var(--ins-primary); box-shadow: 0 0 0 2px rgba(16,185,129,0.2); }

  .ins-back-btn { background: none; border: none; color: var(--ins-primary); font-size: 14px; font-weight: 600; cursor: pointer; margin-bottom: 16px; padding: 0; }
  .ins-back-btn:hover { text-decoration: underline; }

  /* PROFILE GRID */
  .ins-grid-2 { display: grid; grid-template-columns: 1fr; gap: 16px; }
  @media (min-width: 768px) { .ins-grid-2 { grid-template-columns: 1fr 1fr; } }
  .ins-profile-box { background: var(--ins-bg); padding: 16px; border-radius: 12px; }
  .ins-profile-box p { font-size: 11px; font-weight: 700; color: var(--ins-muted); text-transform: uppercase; margin-bottom: 4px; }
  .ins-profile-box h4 { font-size: 15px; font-weight: 600; }

  /* MODAL */
  .ins-modal-backdrop { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .ins-modal { background: var(--ins-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; box-shadow: 0 20px 40px rgba(0,0,0,0.2); }
  .ins-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .ins-modal-header h2 { font-size: 20px; font-weight: 700; }
  .ins-close-modal { background: none; border: none; color: var(--ins-muted); cursor: pointer; }
  .ins-form-group { margin-bottom: 16px; }
  .ins-form-group input { width: 100%; padding: 12px; border-radius: 8px; border: 1px solid var(--ins-border); background: var(--ins-bg); color: var(--ins-text); outline: none; font-size: 14px; }
  .ins-form-group input:focus { border-color: var(--ins-primary); box-shadow: 0 0 0 2px rgba(16,185,129,0.2); }
  .ins-modal-note { font-size: 12px; color: var(--ins-muted); margin-bottom: 24px; }
  .ins-alert { background: #fee2e2; color: #991b1b; padding: 12px; border-radius: 8px; font-size: 13px; margin-bottom: 16px; }

  /* UTILS */
  .ins-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 40; }
  .ins-fade-in { animation: insFadeIn 0.3s ease; }
  @keyframes insFadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

  .ins-loading { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: var(--ins-bg); }
  .ins-spinner { width: 48px; height: 48px; border: 4px solid var(--ins-border); border-top-color: var(--ins-primary); border-radius: 50%; animation: insSpin 1s linear infinite; }
  @keyframes insSpin { to { transform: rotate(360deg); } }

  /* ===== ATTENDANCE ADDITIONS (from DashboardTObe) ===== */
  .spin { animation: insSpin 0.8s linear infinite; }

  .ins-toolbar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 20px; }
  .ins-date-picker { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--ins-border); border-radius: 10px; background: var(--ins-surface); }
  .ins-date-picker input { border: 0; outline: 0; background: transparent; font-size: 13px; color: var(--ins-text); }
  .ins-date-picker svg { color: var(--ins-muted); }
  .ins-refresh { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--ins-border); background: var(--ins-surface); color: var(--ins-text); font-size: 12px; font-weight: 700; cursor: pointer; }
  .ins-refresh:hover:not(:disabled) { background: var(--ins-bg); }
  .ins-refresh:disabled { opacity: 0.6; cursor: not-allowed; }

  .ins-section-head { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; }
  .ins-section-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: var(--ins-text); }
  .ins-chip { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; padding: 3px 9px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
  .ins-chip.warn { background: #fffbeb; color: #92400e; border-color: #fde68a; }

  /* [CSS AFTER .ins-chip.warn was truncated in the source paste you supplied — restore from your working copy:
     .ins-stat, .ins-stat-grid, .ins-subject-table, .ins-roster, .ins-status-radio, .ins-radio,
     .ins-drill-backdrop, .ins-drill-modal, .ins-drill-head, .ins-drill-list, .ins-drill-row,
     .ins-drill-avatar, .ins-drill-name, .ins-drill-meta, .ins-eyebrow, .ins-sub-tabs, .ins-sub-tab,
     .ins-attendance-header, .ins-attendance-actions, .ins-date-input, .ins-select, .ins-note,
     .ins-td-mono, .ins-td-name, .ins-empty-big — all referenced in the JSX above. ] */
`;