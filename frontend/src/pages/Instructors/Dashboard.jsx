import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen, Users, FileText, CalendarDays, CheckCircle2,
  LogOut, Menu, Moon, Sun, RefreshCw, ShieldCheck,
  KeyRound, X, Search, ClipboardList, GraduationCap,
  Upload, CheckSquare, UserCheck, AlertCircle, MessageCircle
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import AccountAvatar from '../../components/AccountAvatar';
import BrandLogo from '../../components/BrandLogo';
import useDashboardTheme from '../../hooks/useDashboardTheme';
import MaterialsTab from './MaterialsTab';                          // NEW (was: FileUploader import)
import NotificationBell from '../../components/NotificationBell';    // NEW
import InstructorAssignmentsTab from './InstructorAssignmentsTab';  // NEW
import CommunicationsWorkspace from '../../components/CommunicationsWorkspace';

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
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to load instructor classes and exams.');
  }
  return await res.json();
};

const fetchMyClasses = async () => {
  const res = await secureFetch('/api/instructor/classes');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Failed to load your classes.');
  return data;
};

const fetchStudentRoster = async () => {
  const res = await secureFetch('/api/sch-admin/users');
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data.filter(u => u.role === 'student') : [];
};

const fetchOverview = async (date) => {
  const res = await secureFetch(`/api/instructor/attendance/overview?date=${date}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to load attendance overview.');
  }
  return await res.json();
};

const fetchRoster = async (params) => {
  const q = new URLSearchParams(params).toString();
  const res = await secureFetch(`/api/instructor/attendance/roster?${q}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to load attendance details.');
  }
  return await res.json();
};

const fetchMarkingRoster = async (streamId, subjectId, date) => {
  const q = new URLSearchParams({
    streamId,
    ...(subjectId ? { subjectId } : {}),
    ...(date ? { date } : {}),
  }).toString();
  const res = await secureFetch(`/api/instructor/attendance/marking-roster?${q}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to load attendance roster.');
  }
  return await res.json();
};

const fetchAssessmentRoster = async (classSubjectId, examId) => {
  const q = new URLSearchParams({ classSubjectId, examId }).toString();
  const res = await secureFetch(`/api/instructor/assessment-roster?${q}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to load assessment roster.');
  }
  return await res.json();
};

export default function InstructorDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, toggleTheme] = useDashboardTheme();

  // NEW: Shared search text for student names and admission/student IDs.
  const [studentSearch, setStudentSearch] = useState('');
  const [assessmentSearch, setAssessmentSearch] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [selectedClassStreamId, setSelectedClassStreamId] = useState('');
  const [profilePhotoUploading, setProfilePhotoUploading] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const [profilePhotoSuccess, setProfilePhotoSuccess] = useState('');
  const queryClient = useQueryClient();

  // Modals & Forms
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  // Grading State
  const [selectedExam, setSelectedExam] = useState(null);
  const [selectedClassSubjectId, setSelectedClassSubjectId] = useState('');
  const [assessmentDrafts, setAssessmentDrafts] = useState({});
  const [savingMarks, setSavingMarks] = useState(false);

  // Attendance State
  const [attendanceTab, setAttendanceTab] = useState('class'); // 'class' | 'subject'
  const [overviewDate, setOverviewDate] = useState(todayISO());
  const [drillDown, setDrillDown] = useState(null); // { type, status, title }
  const [markClassDate, setMarkClassDate] = useState(todayISO());
  const [markSubject, setMarkSubject] = useState({ subjectStreamKey: '', date: todayISO() });
  const [attendanceDrafts, setAttendanceDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [attendanceSearch, setAttendanceSearch] = useState('');

  // REMOVED: Material Upload State (newMaterial, isSubmittingMaterial) — handled by MaterialsTab now.

  // =========================================================
  // DATA QUERIES
  // =========================================================
  const { data: user, isLoading: userLoading } = useQuery({ queryKey: ['instructorProfile'], queryFn: fetchInstructorProfile });
  const { data: dashboardData, isLoading: dashboardLoading, error: dashboardError, refetch: refetchDashboard } = useQuery({ queryKey: ['instructorDashboard'], queryFn: fetchInstructorDashboard });
  const { data: roster, isLoading: rosterLoading } = useQuery({ queryKey: ['studentRoster'], queryFn: fetchStudentRoster });
  const { data: myClassesData, isLoading: myClassesLoading, error: myClassesError, refetch: refetchMyClasses } = useQuery({
    queryKey: ['instructorClasses'],
    queryFn: fetchMyClasses,
    enabled: activeTab === 'classes',
  });

  const { data: attendanceOverview, isLoading: overviewLoading, error: overviewError, refetch: refetchOverview } = useQuery({
    queryKey: ['insOverview', overviewDate],
    queryFn: () => fetchOverview(overviewDate),
    enabled: activeTab === 'attendance',
  });

  const exams = dashboardData?.exams || [];
  const isClassTeacher = Boolean(dashboardData?.isClassTeacher && dashboardData?.classTeacherAssignment);
  const classTeacher = dashboardData?.classTeacherAssignment;
  const teachings = dashboardData?.teachings || [];
  const dashboardMetrics = dashboardData?.metrics || {};
  const myClasses = myClassesData?.classes || [];
  const selectedClass = myClasses.find((classItem) => String(classItem.streamId) === selectedClassStreamId);
  const normalizedClassSearch = classSearch.trim().toLowerCase();
  const filteredClasses = myClasses.filter((classItem) => (
    `${classItem.className} ${classItem.streamName} ${classItem.subjects.map((subject) => subject.subjectName).join(' ')} ${classItem.students.map((student) => `${student.name} ${student.studentId}`).join(' ')}`
      .toLowerCase()
      .includes(normalizedClassSearch)
  ));
  const filteredClassStudents = filterAndSortStudents(selectedClass?.students, classSearch);
  const profilePhotoUrl = user?.photoUrl || user?.avatar || '';
  const activeMarkSubjectKey = markSubject.subjectStreamKey || String(teachings[0]?.classSubjectId || '');

  const assessmentKey = `${selectedExam?._id || ''}:${selectedClassSubjectId}`;
  const assessmentQuery = useQuery({
    queryKey: ['instructorAssessmentRoster', selectedExam?._id, selectedClassSubjectId],
    queryFn: () => fetchAssessmentRoster(selectedClassSubjectId, selectedExam._id),
    enabled: Boolean(selectedExam?._id && selectedClassSubjectId),
  });
  const assessmentStudents = assessmentQuery.data?.students || [];
  const assessmentMarks = assessmentDrafts[assessmentKey] || {};

  const activeTeaching = teachings.find((teaching) => String(teaching.classSubjectId) === activeMarkSubjectKey);
  const attendanceStreamId = attendanceTab === 'class' ? classTeacher?.streamId : activeTeaching?.streamId;
  const attendanceSubjectId = attendanceTab === 'subject' ? activeTeaching?.subjectId : null;
  const attendanceDate = attendanceTab === 'class' ? markClassDate : markSubject.date;
  const attendanceKey = `${attendanceTab}:${attendanceStreamId || ''}:${attendanceSubjectId || ''}:${attendanceDate}`;
  const attendanceRosterQuery = useQuery({
    queryKey: ['instructorAttendanceRoster', attendanceKey],
    queryFn: () => fetchMarkingRoster(attendanceStreamId, attendanceSubjectId, attendanceDate),
    enabled: Boolean(
      activeTab === 'attendance' &&
      attendanceStreamId &&
      (attendanceTab !== 'subject' || activeTeaching)
    ),
  });
  const markStudents = attendanceRosterQuery.data?.students || [];
  const markRecords = attendanceDrafts[attendanceKey] || attendanceRosterQuery.data?.attendance || {};

  // NEW: The shared student list is filtered and sorted before it is rendered.
  const filteredRoster = filterAndSortStudents(roster, studentSearch);
  const filteredAssessmentStudents = filterAndSortStudents(assessmentStudents, assessmentSearch);
  const attendanceCounts = markStudents.reduce((counts, student) => {
    const status = markRecords[student._id];
    if (status) counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
  const unmarkedCount = markStudents.filter((student) => !markRecords[student._id]).length;

  // =========================================================
  // HANDLERS
  // =========================================================
  const handleSaveAttendance = async (type) => {
    const records = markStudents
      .map((student) => ({ studentId: student._id, status: markRecords[student._id] }))
      .filter((record) => record.status);
    if (!records.length) return alert('No students to mark.');
    if (records.length !== markStudents.length) {
      return alert('Mark every student, or use “Mark all present” before saving.');
    }

    let payload;
    if (type === 'class') {
      payload = { type: 'class', streamId: classTeacher.streamId, date: markClassDate, records };
    } else {
      const teaching = activeTeaching;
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
      const savedDate = type === 'class' ? markClassDate : markSubject.date;
      setAttendanceDrafts((drafts) => {
        const next = { ...drafts };
        delete next[attendanceKey];
        return next;
      });
      await attendanceRosterQuery.refetch();
      if (overviewDate === savedDate) {
        await refetchOverview();
      } else {
        setOverviewDate(savedDate);
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openDrillDown = (type, status, title) => {
    setDrillDown({ type, status, title });
  };

  const handleProfilePhotoChange = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setProfilePhotoError('');
    setProfilePhotoSuccess('');
    if (!file.type.startsWith('image/')) {
      setProfilePhotoError('Choose an image file for your profile photo.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfilePhotoError('Profile photos must be 5 MB or smaller.');
      return;
    }

    setProfilePhotoUploading(true);
    try {
      const formData = new FormData();
      formData.append('context', 'profile-pic');
      formData.append('file', file);
      const uploadResponse = await secureFetch('/api/upload', { method: 'POST', body: formData });
      const uploadData = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || !uploadData.url) {
        throw new Error(uploadData.message || 'Profile photo upload failed.');
      }

      const profileResponse = await secureFetch('/api/instructor/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoUrl: uploadData.url }),
      });
      const profileData = await profileResponse.json().catch(() => ({}));
      if (!profileResponse.ok) {
        throw new Error(profileData.message || 'The photo uploaded, but your profile could not be updated.');
      }

      const savedPhotoUrl = profileData.photoUrl || uploadData.url;
      queryClient.setQueryData(['instructorProfile'], (current) => ({
        ...current,
        photoUrl: savedPhotoUrl,
        avatar: savedPhotoUrl,
      }));
      setProfilePhotoSuccess('Profile photo updated and synced to your sidebar.');
    } catch (error) {
      setProfilePhotoError(error.message || 'Profile photo update failed.');
    } finally {
      setProfilePhotoUploading(false);
    }
  };

  const navigateToTab = (tab) => {
    setActiveTab(tab);
    setSelectedExam(null);
    setIsSidebarOpen(false);
  };

  const openClassAttendance = (classItem) => {
    if (classItem.isClassTeacher || String(classTeacher?.streamId) === String(classItem.streamId)) {
      setAttendanceTab('class');
    } else if (classItem.subjects.length > 0) {
      setAttendanceTab('subject');
      setMarkSubject((current) => ({
        ...current,
        subjectStreamKey: String(classItem.subjects[0].classSubjectId),
      }));
    }
    navigateToTab('attendance');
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

    const results = assessmentStudents.flatMap((student) => {
      const value = assessmentMarks[student._id] ?? student.marksObtained;
      if (value === '' || value === null || value === undefined) return [];
      return [{ studentId: student._id, marksObtained: Number(value) }];
    });
    if (results.length === 0) return alert('Please enter marks first.');

    // Detect edits and collect the audit reason once for all changed marks.
    const originalMarks = new Map(assessmentStudents.map((student) => [
      String(student._id),
      student.marksObtained === null || student.marksObtained === undefined ? undefined : Number(student.marksObtained),
    ]));
    const edits = results.filter((result) =>
      originalMarks.get(String(result.studentId)) !== undefined &&
      originalMarks.get(String(result.studentId)) !== result.marksObtained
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

    setSavingMarks(true);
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
      setAssessmentDrafts((drafts) => {
        const next = { ...drafts };
        delete next[assessmentKey];
        return next;
      });
      await assessmentQuery.refetch();
    } catch (err) {
      alert(err.message);
    } finally { setSavingMarks(false); }
  };

  // REMOVED: handleSaveMaterial (now fully handled by MaterialsTab).

  const navItems = [
    { id: 'overview', label: 'Overview', icon: CheckCircle2 },
    { id: 'classes', label: 'My Classes', icon: BookOpen },
    { id: 'grading', label: 'Grading & Assessments', icon: ClipboardList },
    { id: 'assignments', label: 'Assignments & Grading', icon: FileText },   // NEW
    { id: 'attendance', label: 'Attendance', icon: CheckSquare },
    { id: 'materials', label: 'Learning Materials', icon: FileText },
    { id: 'communications', label: user?.safeguardingOfficer ? 'Communications & Safeguarding' : 'Communications', icon: MessageCircle },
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
          <BrandLogo label="Instructor Portal" />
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
            <AccountAvatar
              user={user}
              className="ins-avatar"
              onAvatarUpdated={(updatedUser) => queryClient.setQueryData(['instructorProfile'], (current) => ({
                ...current,
                avatar: updatedUser.avatar,
                photoUrl: updatedUser.photoUrl,
              }))}
            />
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
            <button className="ins-menu-btn" onClick={() => setIsSidebarOpen(true)} data-tour-menu-toggle><Menu size={24} /></button>
            {activeTab !== 'classes' && (
              <div className="ins-search-box">
                <Search size={18} />
                <input
                  type="text"
                  placeholder="Search students by admission no. or name..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>
            )}
          </div>
          <div className="ins-topbar-right">
            <button onClick={toggleTheme} className="ins-icon-btn">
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
                {dashboardError && <p className="ins-inline-error" role="alert">{dashboardError.message}</p>}
                <div className="ins-grid-kpi">
                  {[
                    { title: 'Active Classes', value: dashboardLoading ? '…' : dashboardError ? '—' : dashboardMetrics.activeClasses ?? 0, detail: 'Unique class and stream groups', icon: BookOpen, color: '#3b82f6', bg: '#eff6ff' },
                    { title: 'Total Students', value: dashboardLoading ? '…' : dashboardError ? '—' : dashboardMetrics.totalStudents ?? 0, detail: 'Students across your classes', icon: Users, color: '#10b981', bg: '#ecfdf5' },
                    { title: 'Pending Grading', value: dashboardLoading ? '…' : dashboardError ? '—' : dashboardMetrics.pendingGradings ?? 0, detail: 'Submitted work to review', icon: ClipboardList, color: '#f59e0b', bg: '#fffbeb' },
                    { title: 'Subjects Taught', value: dashboardLoading ? '…' : dashboardError ? '—' : dashboardMetrics.subjectsTaught ?? teachings.length, detail: 'Assigned class subjects', icon: GraduationCap, color: '#8b5cf6', bg: '#f5f3ff' },
                  ].map((stat, i) => (
                    <div key={i} className="ins-card ins-kpi-card">
                      <div className="ins-kpi-icon" style={{ background: stat.bg, color: stat.color }}>
                        <stat.icon size={24} />
                      </div>
                      <div>
                        <p className="ins-kpi-title">{stat.title}</p>
                        <h3 className="ins-kpi-value">{stat.value}</h3>
                        <span className="ins-kpi-detail">{stat.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="ins-welcome-banner">
                  <h3>Welcome to your Workspace</h3>
                  <p>
                    Review your classes, keep student registers up to date, and work through submitted assignments that are waiting for grades.
                  </p>
                  <div className="ins-overview-actions">
                    <button className="ins-btn secondary" onClick={() => navigateToTab('classes')}>View my classes</button>
                    <button className="ins-btn secondary" onClick={() => navigateToTab('assignments')}>Review submissions</button>
                    <button className="ins-btn secondary" onClick={() => navigateToTab('attendance')}>Open attendance</button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'classes' && (
              <div className="ins-fade-in">
                <section className="ins-card">
                  <div className="ins-card-header ins-flex-between">
                    <div>
                      <h3>My Classes</h3>
                      <p>Review your assigned class streams, student rosters, and assessment workload.</p>
                    </div>
                    <div className="ins-class-toolbar">
                      <label className="ins-search-field">
                        <Search size={16} />
                        <input value={classSearch} onChange={(e) => setClassSearch(e.target.value)} placeholder="Search classes or students" />
                      </label>
                      <button className="ins-btn secondary" onClick={() => refetchMyClasses()} disabled={myClassesLoading}>
                        <RefreshCw size={15} className={myClassesLoading ? 'animate-spin' : ''} />
                        {myClassesLoading ? 'Refreshing…' : 'Refresh'}
                      </button>
                    </div>
                  </div>
                  {myClassesError && <p className="ins-inline-error" role="alert">{myClassesError.message}</p>}
                  {myClassesLoading ? (
                    <div className="ins-class-empty">Loading your classes…</div>
                  ) : myClassesError ? null : filteredClasses.length === 0 ? (
                    <div className="ins-class-empty">
                      <BookOpen size={30} />
                      <b>{normalizedClassSearch ? 'No classes match your search.' : 'No teaching assignments yet.'}</b>
                      <span>Ask the school admin to assign you to a class stream and subject.</span>
                    </div>
                  ) : (
                    <div className="ins-class-grid">
                      {filteredClasses.map((classItem) => (
                        <article className="ins-class-card" key={classItem.streamId}>
                          <div className="ins-class-card-top">
                            <span className="ins-class-icon"><BookOpen size={18} /></span>
                            <span className="ins-class-student-count">{classItem.studentCount} students</span>
                          </div>
                          <h4>{classItem.className} <span>· {classItem.streamName}</span></h4>
                          <p className="ins-class-subjects">
                            {classItem.subjects.length
                              ? classItem.subjects.map((subject) => subject.subjectName).join(' · ')
                              : 'Class teacher assignment'}
                          </p>
                          <div className="ins-class-stats">
                            <span>{classItem.subjects.length} subject{classItem.subjects.length === 1 ? '' : 's'}</span>
                            <span>{classItem.subjects.reduce((sum, subject) => sum + subject.assignmentsCount, 0)} assignments</span>
                            <span>{classItem.subjects.reduce((sum, subject) => sum + subject.pendingGradings, 0)} to grade</span>
                          </div>
                          <div className="ins-class-actions">
                            <button className="ins-btn primary small" onClick={() => setSelectedClassStreamId(String(classItem.streamId))}>
                              View roster
                            </button>
                            <button className="ins-btn secondary small" onClick={() => openClassAttendance(classItem)}>
                              Attendance
                            </button>
                            <button className="ins-btn secondary small" onClick={() => navigateToTab('grading')}>
                              Assessments
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>

                {selectedClass && (
                  <section className="ins-card">
                    <div className="ins-card-header ins-flex-between">
                      <div>
                        <h3>{selectedClass.className} · {selectedClass.streamName}</h3>
                        <p>{selectedClass.studentCount} students · {selectedClass.subjects.length} assigned subjects</p>
                      </div>
                      <button className="ins-btn secondary" onClick={() => setSelectedClassStreamId('')}>Close roster</button>
                    </div>
                    <div className="ins-class-detail-actions">
                      <button className="ins-btn primary small" onClick={() => navigateToTab('assignments')}>Manage assignments</button>
                      <button className="ins-btn secondary small" onClick={() => navigateToTab('grading')}>Open exam grading</button>
                      <button className="ins-btn secondary small" onClick={() => openClassAttendance(selectedClass)}>Take attendance</button>
                    </div>

                    <h4 className="ins-class-section-title">Subjects and grading workload</h4>
                    {selectedClass.subjects.length ? (
                      <div className="ins-table-wrapper">
                        <table className="ins-table">
                          <thead><tr><th>Subject</th><th>Type</th><th>Assignments</th><th>Pending grading</th></tr></thead>
                          <tbody>
                            {selectedClass.subjects.map((subject) => (
                              <tr key={subject.classSubjectId}>
                                <td><b>{subject.subjectName}</b>{subject.subjectCode && <span className="ins-class-code"> {subject.subjectCode}</span>}</td>
                                <td>{subject.isMandatory ? 'Compulsory' : 'Optional'}</td>
                                <td>{subject.assignmentsCount}</td>
                                <td>{subject.pendingGradings}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : <p className="ins-empty">No subject assignments are attached to this class stream.</p>}

                    <h4 className="ins-class-section-title">Student roster</h4>
                    {filteredClassStudents.length ? (
                      <div className="ins-table-wrapper">
                        <table className="ins-table">
                          <thead><tr><th>Admission No.</th><th>Student</th><th>Email</th></tr></thead>
                          <tbody>
                            {filteredClassStudents.map((student) => (
                              <tr key={student._id}>
                                <td className="ins-td-mono">{student.studentId || '—'}</td>
                                <td>
                                  <span className="ins-class-student">
                                    <span className="ins-class-student-avatar">
                                      {student.photoUrl || student.avatar
                                        ? <img src={student.photoUrl || student.avatar} alt="" />
                                        : student.name?.charAt(0) || '?'}
                                    </span>
                                    {student.name}
                                  </span>
                                </td>
                                <td>{student.email || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="ins-class-empty">{classSearch ? 'No students match your search.' : 'No students are assigned to this stream.'}</p>
                    )}
                  </section>
                )}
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
                          {dashboardLoading ? <tr><td colSpan="4" className="ins-table-empty">Loading exams...</td></tr> :
                            dashboardError ? <tr><td colSpan="4" className="ins-table-empty ins-error">{dashboardError.message}</td></tr> :
                              exams?.map(e => (
                            <tr key={e._id}>
                              <td><b>{e.title}</b></td>
                              <td>{e.term} - {e.academicYear}</td>
                              <td><span className={`ins-badge ${e.status === 'Published' ? 'success' : 'warning'}`}>{e.status}</span></td>
                              <td>
                                <div className="ins-action-row">
                                  <button className="ins-btn primary small" onClick={() => {
                                    setSelectedExam(e);
                                    setSelectedClassSubjectId('');
                                    setAssessmentSearch('');
                                  }} disabled={e.status === 'Published'}>Enter Marks</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {!dashboardLoading && !dashboardError && exams.length === 0 && <tr><td colSpan="4" className="ins-table-empty">No exams assigned.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                    <button className="ins-back-btn" onClick={() => { setSelectedExam(null); setSelectedClassSubjectId(''); }}>← Back to Exams</button>

                    <div className="ins-card-header">
                      <h3>{selectedExam.title} - Enter Marks</h3>
                      <p>Select your assigned subject and class to begin.</p>
                    </div>
                    {dashboardError && <p className="ins-inline-error">{dashboardError.message}</p>}

                    {/* Subject & Class Selectors */}
                    <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
                      <select className="ins-select" value={selectedClassSubjectId} onChange={e => {
                        setSelectedClassSubjectId(e.target.value);
                        setAssessmentSearch('');
                      }} disabled={dashboardLoading || Boolean(dashboardError)}>
                        <option value="">— Select Subject & Class —</option>
                        {teachings.map(t => (
                          <option key={t.classSubjectId} value={String(t.classSubjectId)}>
                            {t.subjectName} — {t.className} {t.streamName}
                          </option>
                        ))}
                      </select>
                    </div>
                    {!dashboardLoading && !dashboardError && teachings.length === 0 && (
                      <p className="ins-inline-error">No teaching assignments are available for this account. Ask the school admin to assign your class and subject.</p>
                    )}

                    {selectedClassSubjectId && (
                      <>
                      <div className="ins-assessment-context">
                        <span>{teachings.find((t) => String(t.classSubjectId) === selectedClassSubjectId)?.label}</span>
                        <span>{assessmentStudents.length} students</span>
                        <span>{assessmentStudents.filter((student) => student.marksObtained !== null && student.marksObtained !== undefined).length} marks already saved</span>
                      </div>
                      <label className="ins-search-field ins-assessment-search">
                        <Search size={16} />
                        <input
                          value={assessmentSearch}
                          onChange={(e) => setAssessmentSearch(e.target.value)}
                          placeholder="Search this class roster by name or admission number"
                        />
                      </label>
                      <div className="ins-table-wrapper">
                        <table className="ins-table">
                          <thead>
                            <tr><th>Admission No.</th><th>Student Name</th><th>Marks (Max: {selectedExam.maxMarks})</th></tr>
                          </thead>
                          <tbody>
                            {assessmentQuery.isLoading ? <tr><td colSpan="3" className="ins-table-empty">Loading class roster…</td></tr> :
                              assessmentQuery.error ? <tr><td colSpan="3" className="ins-table-empty ins-error">{assessmentQuery.error.message}</td></tr> :
                              filteredAssessmentStudents.length ? filteredAssessmentStudents.map(s => (
                              <tr key={s.id || s._id}>
                                <td className="ins-td-mono">{s.admissionNumber || s.studentId}</td>
                                <td>{s.name}</td>
                                <td>
                                  <input
                                    type="number"
                                    className="ins-input"
                                    value={assessmentMarks[s._id] ?? (s.marksObtained ?? '')}
                                    min="0"
                                    max={selectedExam.maxMarks}
                                    onChange={e => {
                                      const val = e.target.value;
                                      setAssessmentDrafts((drafts) => ({
                                        ...drafts,
                                        [assessmentKey]: {
                                          ...(drafts[assessmentKey] || {}),
                                          [s._id]: val,
                                        },
                                      }));
                                    }}
                                    placeholder="—"
                                  />
                                </td>
                              </tr>
                            )) : <tr><td colSpan="3" className="ins-table-empty">
                              {assessmentSearch ? 'No students match your search.' : 'No students are assigned to this subject and stream.'}
                            </td></tr>}
                          </tbody>
                        </table>
                      </div>
                      </>
                    )}

                    {selectedClassSubjectId && (
                      <button className="ins-btn primary" style={{ marginTop: '20px' }} onClick={handleSaveMarks} disabled={savingMarks || assessmentQuery.isLoading || Boolean(assessmentQuery.error)}>
                        {savingMarks ? 'Saving…' : 'Save Marks'}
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
                    <h3>Attendance register</h3>
                    <p>Choose a class or subject, review the roster, and record each student’s status for the selected date.</p>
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
                          <span className="ins-eyebrow">Class register</span>
                          <h3>{classTeacher.className} · {classTeacher.streamName}</h3>
                          <p className="ins-note">This list includes every student assigned to your class and stream.</p>
                        </div>
                        <div className="ins-attendance-actions">
                          <label className="ins-date-field">
                            <span>Attendance date</span>
                            <input type="date" className="ins-date-input" value={markClassDate} max={todayISO()} onChange={(e) => setMarkClassDate(e.target.value)} />
                          </label>
                          <button className="ins-btn secondary" onClick={() => setAttendanceDrafts((drafts) => ({
                            ...drafts,
                            [attendanceKey]: Object.fromEntries(markStudents.map((student) => [student._id, 'Present'])),
                          }))} disabled={saving || attendanceRosterQuery.isLoading || !markStudents.length}>
                            Mark all present
                          </button>
                          <button className="ins-btn primary" onClick={() => handleSaveAttendance('class')} disabled={saving || attendanceRosterQuery.isLoading || !markStudents.length || unmarkedCount > 0}>
                            {saving ? 'Saving…' : unmarkedCount ? `Mark ${unmarkedCount} remaining` : 'Save register'}
                          </button>
                        </div>
                      </div>
                      <AttendanceSummary counts={attendanceCounts} total={markStudents.length} unmarked={unmarkedCount} />
                      <div className="ins-roster-toolbar">
                        <label className="ins-search-field">
                          <Search size={16} />
                          <input value={attendanceSearch} onChange={(e) => setAttendanceSearch(e.target.value)} placeholder="Search by student name or admission number" />
                        </label>
                        <span>{markStudents.length} students in this register</span>
                      </div>
                      {attendanceRosterQuery.error ? <p className="ins-inline-error">{attendanceRosterQuery.error.message}</p> :
                        attendanceRosterQuery.isLoading ? <div className="ins-roster-loading">Loading class roster…</div> :
                          <RosterTable records={markRecords} students={markStudents} onChange={(records) => setAttendanceDrafts((drafts) => ({ ...drafts, [attendanceKey]: records }))} searchTerm={attendanceSearch} />}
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
                              <span className="ins-eyebrow">Subject register</span>
                              <h3>Record a lesson register</h3>
                              <p className="ins-note">Subjects use their enrolled students when available; if no enrollment is recorded, the full stream is available for marking.</p>
                            </div>
                            <div className="ins-attendance-actions">
                              <select aria-label="Select subject and class" className="ins-select" value={activeMarkSubjectKey} onChange={(e) => {
                                setMarkSubject((s) => ({ ...s, subjectStreamKey: e.target.value }));
                                setAttendanceSearch('');
                              }}>
                                <option value="">— Select subject & class —</option>
                                {teachings.map((t) => <option key={t.classSubjectId} value={String(t.classSubjectId)}>{t.label}</option>)}
                              </select>
                              <label className="ins-date-field">
                                <span>Attendance date</span>
                                <input type="date" className="ins-date-input" value={markSubject.date} max={todayISO()} onChange={(e) => setMarkSubject((s) => ({ ...s, date: e.target.value }))} />
                              </label>
                              <button className="ins-btn secondary" onClick={() => setAttendanceDrafts((drafts) => ({
                                ...drafts,
                                [attendanceKey]: Object.fromEntries(markStudents.map((student) => [student._id, 'Present'])),
                              }))} disabled={saving || attendanceRosterQuery.isLoading || !markStudents.length}>
                                Mark all present
                              </button>
                              <button className="ins-btn primary" onClick={() => handleSaveAttendance('subject')} disabled={saving || attendanceRosterQuery.isLoading || !activeMarkSubjectKey || !markStudents.length || unmarkedCount > 0}>
                                {saving ? 'Saving…' : unmarkedCount ? `Mark ${unmarkedCount} remaining` : 'Save register'}
                              </button>
                            </div>
                          </div>
                          {activeMarkSubjectKey && <>
                            <AttendanceSummary counts={attendanceCounts} total={markStudents.length} unmarked={unmarkedCount} />
                            <div className="ins-roster-toolbar">
                              <label className="ins-search-field">
                                <Search size={16} />
                                <input value={attendanceSearch} onChange={(e) => setAttendanceSearch(e.target.value)} placeholder="Search by student name or admission number" />
                              </label>
                              <span>{markStudents.length} students in this register</span>
                            </div>
                            {attendanceRosterQuery.error ? <p className="ins-inline-error">{attendanceRosterQuery.error.message}</p> :
                              attendanceRosterQuery.isLoading ? <div className="ins-roster-loading">Loading subject roster…</div> :
                                <RosterTable records={markRecords} students={markStudents} onChange={(records) => setAttendanceDrafts((drafts) => ({ ...drafts, [attendanceKey]: records }))} searchTerm={attendanceSearch} />}
                          </>}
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

                {overviewError && <p className="ins-inline-error">{overviewError.message}</p>}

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
                          <thead><tr><th>Subject</th><th>Class</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Students</th><th>Register</th></tr></thead>
                          <tbody>
                            {attendanceOverview?.subjectOverview?.bySubject?.map((s) => (
                              <tr key={s.classSubjectId}>
                                <td><b>{s.subjectName}</b></td>
                                <td>{s.className} {s.streamName}</td>
                                <td className="green">{s.summary.present}</td>
                                <td className="red">{s.summary.absent}</td>
                                <td className="amber">{s.summary.late}</td>
                                <td className="blue">{s.summary.excused}</td>
                                <td>{s.summary.total}</td>
                                <td><span className={`ins-chip ${s.marked ? '' : 'warn'}`}>{s.marked ? 'Saved' : 'Not marked'}</span></td>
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

            {activeTab === 'communications' && (
              <div className="ins-fade-in">
                <CommunicationsWorkspace
                  role={user?.role}
                  currentUserId={user?.id}
                  canMonitor={Boolean(user?.safeguardingOfficer)}
                />
              </div>
            )}

            {/* PROFILE TAB */}
            {activeTab === 'profile' && (
              <div className="ins-card ins-fade-in">
                <div className="ins-card-header">
                  <h3>My Profile</h3>
                  <p>Your profile photo is shared with the instructor account shown in the navigation sidebar.</p>
                </div>
                <div className="ins-profile-summary">
                  <div className="ins-profile-photo">
                    {profilePhotoUrl
                      ? <img src={profilePhotoUrl} alt={`${user?.name || 'Instructor'} profile`} />
                      : <span>{user?.name?.charAt(0) || 'T'}</span>}
                  </div>
                  <div className="ins-profile-photo-copy">
                    <h4>{user?.name || 'Instructor'}</h4>
                    <p>{user?.email || '—'}</p>
                    <label className={`ins-btn primary ${profilePhotoUploading ? 'disabled' : ''}`}>
                      <Upload size={16} />
                      {profilePhotoUploading ? 'Uploading photo…' : profilePhotoUrl ? 'Change profile photo' : 'Add profile photo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleProfilePhotoChange}
                        disabled={profilePhotoUploading}
                        hidden
                      />
                    </label>
                    <span className="ins-profile-photo-hint">Image files only · maximum 5 MB</span>
                  </div>
                </div>
                {profilePhotoError && <p className="ins-inline-error" role="alert">{profilePhotoError}</p>}
                {profilePhotoSuccess && <p className="ins-inline-success" role="status">{profilePhotoSuccess}</p>}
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

function AttendanceSummary({ counts, total, unmarked }) {
  return (
    <div className="ins-attendance-summary">
      {[
        ['Present', counts.Present || 0, 'present'],
        ['Absent', counts.Absent || 0, 'absent'],
        ['Late', counts.Late || 0, 'late'],
        ['Excused', counts.Excused || 0, 'excused'],
      ].map(([label, count, color]) => (
        <div className={`ins-attendance-count ${color}`} key={label}>
          <span>{label}</span>
          <strong>{count}</strong>
        </div>
      ))}
      <div className={`ins-attendance-count ${unmarked ? 'unmarked' : 'complete'}`}>
        <span>{unmarked ? 'Unmarked' : 'Roster total'}</span>
        <strong>{unmarked || total}</strong>
      </div>
    </div>
  );
}

function RosterTable({ records, students, onChange, searchTerm = '' }) {
  const ids = (students || []).map((student) => String(student._id));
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
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      const params = { date, type: drillDown.type, status: drillDown.status };
      try {
        const data = await fetchRoster(params);
        if (mounted) setStudents(data.students || []);
      } catch (requestError) {
        if (mounted) setError(requestError.message);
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
        {loading ? <p className="ins-empty">Loading…</p> : error ? <p className="ins-inline-error">{error}</p> : visibleStudents.length === 0 ? (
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
  .ins-avatar { width: 36px; height: 36px; flex: 0 0 36px; overflow: hidden; border-radius: 50%; background: var(--ins-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .ins-avatar img { width: 100%; height: 100%; object-fit: cover; }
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
  .ins-kpi-detail { display: block; margin-top: 3px; color: var(--ins-muted); font-size: 11px; }

  .ins-welcome-banner { background: linear-gradient(135deg, #10b981, #0f766e); border-radius: 16px; padding: 32px; color: #fff; box-shadow: 0 10px 25px -5px rgba(16, 185, 129, 0.4); }
  .ins-welcome-banner h3 { font-size: 20px; font-weight: 700; margin-bottom: 8px; }
  .ins-welcome-banner p { font-size: 14px; opacity: 0.9; line-height: 1.6; max-width: 600px; }
  .ins-overview-actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 20px; }
  .ins-overview-actions .ins-btn { background: rgba(255,255,255,.95); color: #065f46; }

  .ins-class-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
  .ins-class-toolbar { display: flex; align-items: center; gap: 10px; }
  .ins-class-toolbar .ins-search-field { width: min(100%, 300px); }
  .ins-class-card { min-width: 0; padding: 18px; border: 1px solid var(--ins-border); border-radius: 14px; background: var(--ins-bg); }
  .ins-class-card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .ins-class-icon { width: 36px; height: 36px; display: grid; place-items: center; border-radius: 10px; background: rgba(16,185,129,.12); color: var(--ins-primary-hover); }
  .ins-class-student-count { padding: 5px 9px; border-radius: 999px; background: var(--ins-surface); color: var(--ins-muted); font-size: 11px; font-weight: 700; }
  .ins-class-card h4 { font-size: 16px; font-weight: 800; }
  .ins-class-card h4 span { color: var(--ins-muted); font-weight: 600; }
  .ins-class-subjects { min-height: 34px; margin-top: 6px; color: var(--ins-muted); font-size: 12px; line-height: 1.5; }
  .ins-class-stats { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0; }
  .ins-class-stats span { padding: 5px 8px; border: 1px solid var(--ins-border); border-radius: 7px; color: var(--ins-muted); font-size: 10px; font-weight: 700; }
  .ins-class-actions, .ins-class-detail-actions { display: flex; flex-wrap: wrap; gap: 7px; }
  .ins-class-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 36px 16px; color: var(--ins-muted); text-align: center; font-size: 12px; }
  .ins-class-empty b { color: var(--ins-text); font-size: 14px; }
  .ins-class-detail-actions { margin: -4px 0 20px; }
  .ins-class-section-title { margin: 20px 0 10px; font-size: 13px; font-weight: 800; }
  .ins-class-code { color: var(--ins-muted); font-size: 11px; }
  .ins-class-student { display: inline-flex; align-items: center; gap: 9px; font-weight: 600; }
  .ins-class-student-avatar { width: 30px; height: 30px; display: grid; place-items: center; overflow: hidden; flex: 0 0 30px; border-radius: 50%; background: var(--ins-border); color: var(--ins-muted); font-size: 11px; font-weight: 800; }
  .ins-class-student-avatar img { width: 100%; height: 100%; object-fit: cover; }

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
  .ins-profile-summary { display: flex; align-items: center; gap: 20px; margin-bottom: 24px; padding: 20px; border: 1px solid var(--ins-border); border-radius: 14px; background: var(--ins-bg); }
  .ins-profile-photo { width: 96px; height: 96px; display: grid; place-items: center; overflow: hidden; flex: 0 0 96px; border-radius: 50%; background: var(--ins-border); color: var(--ins-primary-hover); font-size: 30px; font-weight: 800; }
  .ins-profile-photo img { width: 100%; height: 100%; object-fit: cover; }
  .ins-profile-photo-copy { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; }
  .ins-profile-photo-copy h4 { font-size: 18px; font-weight: 800; }
  .ins-profile-photo-copy p, .ins-profile-photo-hint { color: var(--ins-muted); font-size: 12px; }
  .ins-profile-photo-copy .ins-btn { margin-top: 5px; cursor: pointer; }
  .ins-profile-photo-copy .ins-btn.disabled { opacity: .65; pointer-events: none; }
  .ins-inline-success { margin: 10px 0; color: #047857; font-size: 13px; font-weight: 600; }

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

  .ins-stat-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 18px 0 24px; }
  .ins-stat { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 18px; border: 1px solid var(--ins-border); border-radius: 14px; background: var(--ins-surface); color: var(--ins-text); text-align: left; cursor: pointer; transition: transform 0.18s, box-shadow 0.18s; }
  .ins-stat:hover { transform: translateY(-2px); box-shadow: 0 8px 18px rgba(15, 23, 42, 0.08); }
  .ins-stat small { color: var(--ins-muted); font-size: 12px; font-weight: 700; }
  .ins-stat strong { font-size: 25px; line-height: 1; }
  .ins-stat.green strong, .green { color: #059669; }
  .ins-stat.red strong, .red { color: #dc2626; }
  .ins-stat.amber strong, .amber { color: #d97706; }
  .ins-stat.blue strong, .blue { color: #2563eb; }
  .ins-subject-table { overflow-x: auto; border: 1px solid var(--ins-border); border-radius: 12px; }
  .ins-subject-table table, .ins-roster table { width: 100%; border-collapse: collapse; text-align: left; }
  .ins-subject-table th, .ins-roster th { position: sticky; top: 0; z-index: 1; background: var(--ins-bg); color: var(--ins-muted); font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; }
  .ins-subject-table th, .ins-subject-table td, .ins-roster th, .ins-roster td { padding: 13px 15px; border-bottom: 1px solid var(--ins-border); white-space: nowrap; }
  .ins-subject-table td, .ins-roster td { font-size: 13px; }
  .ins-subject-table tr:last-child td, .ins-roster tr:last-child td { border-bottom: 0; }
  .ins-roster { max-height: 560px; overflow: auto; border: 1px solid var(--ins-border); border-radius: 12px; }
  .ins-roster th:first-child, .ins-roster td:first-child { width: 150px; }
  .ins-td-mono { color: var(--ins-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px !important; }
  .ins-td-name { color: var(--ins-text); font-weight: 700; }
  .ins-status-radio { display: flex; flex-wrap: wrap; gap: 6px; }
  .ins-radio { display: inline-flex; align-items: center; gap: 6px; padding: 7px 10px; border: 1px solid var(--ins-border); border-radius: 999px; background: var(--ins-surface); color: var(--ins-muted); cursor: pointer; font-size: 11px; font-weight: 700; transition: 0.15s ease; }
  .ins-radio input { position: absolute; opacity: 0; pointer-events: none; }
  .ins-radio:focus-within { outline: 2px solid var(--ins-primary); outline-offset: 2px; }
  .ins-radio.active.present { color: #047857; background: #d1fae5; border-color: #6ee7b7; }
  .ins-radio.active.absent { color: #b91c1c; background: #fee2e2; border-color: #fca5a5; }
  .ins-radio.active.late { color: #b45309; background: #fef3c7; border-color: #fcd34d; }
  .ins-radio.active.excused { color: #1d4ed8; background: #dbeafe; border-color: #93c5fd; }
  .ins-sub-tabs { display: flex; gap: 8px; padding: 5px; width: fit-content; max-width: 100%; margin-bottom: 22px; border: 1px solid var(--ins-border); border-radius: 12px; background: var(--ins-bg); }
  .ins-sub-tab { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 0; border-radius: 9px; background: transparent; color: var(--ins-muted); cursor: pointer; font-size: 13px; font-weight: 700; }
  .ins-sub-tab.active { background: var(--ins-surface); color: var(--ins-primary-hover); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12); }
  .ins-attendance-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 18px; flex-wrap: wrap; padding: 20px; border: 1px solid var(--ins-border); border-radius: 14px; background: linear-gradient(120deg, var(--ins-bg), var(--ins-surface)); }
  .ins-attendance-header h3 { margin: 5px 0; font-size: 18px; font-weight: 800; }
  .ins-attendance-actions { display: flex; align-items: flex-end; justify-content: flex-end; gap: 9px; flex-wrap: wrap; }
  .ins-date-field { display: grid; gap: 5px; color: var(--ins-muted); font-size: 10px; font-weight: 800; text-transform: uppercase; }
  .ins-date-input, .ins-select { min-height: 40px; padding: 9px 11px; border: 1px solid var(--ins-border); border-radius: 9px; background: var(--ins-surface); color: var(--ins-text); font: inherit; font-size: 12px; }
  .ins-select { min-width: 220px; max-width: 100%; }
  .ins-note { margin-top: 4px; color: var(--ins-muted); font-size: 12px; line-height: 1.5; }
  .ins-eyebrow { color: var(--ins-primary-hover); font-size: 10px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; }
  .ins-attendance-summary { display: grid; grid-template-columns: repeat(5, minmax(90px, 1fr)); gap: 10px; margin: 16px 0; }
  .ins-attendance-count { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 14px; border: 1px solid var(--ins-border); border-radius: 11px; background: var(--ins-surface); }
  .ins-attendance-count span { color: var(--ins-muted); font-size: 11px; font-weight: 700; }
  .ins-attendance-count strong { font-size: 17px; }
  .ins-attendance-count.present strong { color: #059669; }
  .ins-attendance-count.absent strong { color: #dc2626; }
  .ins-attendance-count.late strong { color: #d97706; }
  .ins-attendance-count.excused strong { color: #2563eb; }
  .ins-attendance-count.unmarked { background: #fff7ed; border-color: #fed7aa; }
  .ins-attendance-count.unmarked strong { color: #c2410c; }
  .ins-attendance-count.complete { background: #ecfdf5; border-color: #a7f3d0; }
  .ins-attendance-count.complete strong { color: #047857; }
  .ins-roster-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 16px 0 10px; color: var(--ins-muted); font-size: 11px; font-weight: 700; }
  .ins-search-field { display: flex; align-items: center; gap: 8px; width: min(100%, 380px); padding: 9px 11px; border: 1px solid var(--ins-border); border-radius: 9px; background: var(--ins-surface); color: var(--ins-muted); }
  .ins-search-field input { width: 100%; border: 0; outline: 0; background: transparent; color: var(--ins-text); font: inherit; font-size: 12px; }
  .ins-roster-loading, .ins-empty, .ins-empty-big { padding: 28px 16px; color: var(--ins-muted); text-align: center; }
  .ins-empty-big { display: grid; justify-items: center; gap: 10px; }
  .ins-empty-big h4 { color: var(--ins-text); }
  .ins-inline-error, .ins-error { color: #b91c1c !important; }
  .ins-assessment-context { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
  .ins-assessment-context span { padding: 6px 10px; border: 1px solid var(--ins-border); border-radius: 999px; background: var(--ins-bg); color: var(--ins-muted); font-size: 11px; font-weight: 700; }
  .ins-drill-backdrop { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; padding: 18px; background: rgba(15, 23, 42, 0.56); }
  .ins-drill-modal { width: min(100%, 520px); max-height: min(80vh, 680px); overflow: auto; padding: 22px; border: 1px solid var(--ins-border); border-radius: 16px; background: var(--ins-surface); box-shadow: 0 24px 70px rgba(15, 23, 42, 0.24); }
  .ins-drill-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px; }
  .ins-drill-head h3 { margin-top: 5px; font-size: 16px; }
  .ins-close-modal { display: grid; place-items: center; width: 34px; height: 34px; border: 0; border-radius: 9px; background: var(--ins-bg); color: var(--ins-muted); cursor: pointer; }
  .ins-drill-list { display: grid; gap: 8px; }
  .ins-drill-row { display: flex; align-items: center; gap: 11px; padding: 10px; border: 1px solid var(--ins-border); border-radius: 11px; }
  .ins-drill-avatar { display: grid; flex: 0 0 38px; place-items: center; width: 38px; height: 38px; overflow: hidden; border-radius: 50%; background: var(--ins-bg); color: var(--ins-primary-hover); font-weight: 800; }
  .ins-drill-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .ins-drill-name { color: var(--ins-text); font-size: 12px; font-weight: 800; }
  .ins-drill-meta { margin-top: 3px; color: var(--ins-muted); font-size: 10px; }
  .dark .ins-radio.active.present { background: #064e3b; color: #6ee7b7; border-color: #047857; }
  .dark .ins-radio.active.absent { background: #7f1d1d; color: #fca5a5; border-color: #b91c1c; }
  .dark .ins-radio.active.late { background: #78350f; color: #fcd34d; border-color: #b45309; }
  .dark .ins-radio.active.excused { background: #1e3a8a; color: #bfdbfe; border-color: #2563eb; }
  .dark .ins-attendance-count.unmarked { background: #431407; border-color: #9a3412; }
  .dark .ins-attendance-count.complete { background: #052e25; border-color: #047857; }
  @media (max-width: 760px) {
    .ins-stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ins-attendance-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ins-attendance-header { align-items: stretch; padding: 15px; }
    .ins-attendance-actions { justify-content: flex-start; }
    .ins-attendance-actions > * { flex: 1 1 150px; }
    .ins-select { min-width: 0; }
    .ins-roster-toolbar { align-items: stretch; flex-direction: column; }
    .ins-roster { max-height: 62vh; }
    .ins-radio { padding: 7px 8px; }
    .ins-profile-summary { align-items: flex-start; flex-direction: column; }
    .ins-profile-photo { width: 76px; height: 76px; flex-basis: 76px; }
    .ins-class-actions .ins-btn { flex: 1 1 auto; }
    .ins-class-toolbar { align-items: stretch; flex-direction: column; width: 100%; }
    .ins-class-toolbar .ins-search-field { width: 100%; }
  }
`;