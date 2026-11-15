import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen, Users, FileText, CalendarDays, CheckCircle2,
  Clock3, LogOut, Menu, Moon, Sun, RefreshCw, ShieldCheck,
  KeyRound, X, Search, Bell, ClipboardList, GraduationCap,
  TrendingUp, Upload, CheckSquare
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import FileUploader from '../../components/FileUploader';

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
  if (!res.ok) return { exams: [] };
  return await res.json();
};

const fetchStudentRoster = async () => {
  const res = await secureFetch('/api/sch-admin/users');
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data.filter(u => u.role === 'student') : [];
};

export default function InstructorDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Modals & Forms
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  // Grading State
  const [selectedExam, setSelectedExam] = useState(null);
  const [marks, setMarks] = useState({});
  
  // Attendance State
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [attendanceData, setAttendanceData] = useState({});

  // NEW: Material Upload State
  const [newMaterial, setNewMaterial] = useState({ title: '', fileUrl: '', fileName: '' });
  const [isSubmittingMaterial, setIsSubmittingMaterial] = useState(false);

  // =========================================================
  // DATA QUERIES
  // =========================================================
  const { data: user, isLoading: userLoading } = useQuery({ queryKey: ['instructorProfile'], queryFn: fetchInstructorProfile });
  const { data: dashboardData, isLoading: dashboardLoading, refetch: refetchDashboard } = useQuery({ queryKey: ['instructorDashboard'], queryFn: fetchInstructorDashboard });
  const { data: roster, isLoading: rosterLoading } = useQuery({ queryKey: ['studentRoster'], queryFn: fetchStudentRoster });

  const exams = dashboardData?.exams || [];

  // Dark mode
  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  // =========================================================
  // HANDLERS
  // =========================================================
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

  const handleSaveMarks = async () => {
    if (!selectedExam) return;
    const results = Object.keys(marks).map(studentId => ({ studentId, marksObtained: Number(marks[studentId]) }));
    if (results.length === 0) return alert('Please enter marks first.');
    
    try {
      const res = await secureFetch('/api/instructor/submit-marks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId: selectedExam._id, results })
      });
      if (res.ok) {
        alert('Marks saved successfully.');
        setSelectedExam(null);
        setMarks({});
        refetchDashboard();
      } else { alert('Failed to save marks.'); }
    } catch (err) { alert('Error saving marks.'); }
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

  const handleSaveAttendance = async () => {
    const records = Object.keys(attendanceData).map(studentId => ({ studentId, status: attendanceData[studentId] }));
    if (records.length === 0) return alert('Please mark attendance first.');
    try {
      const res = await secureFetch('/api/instructor/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: 'Form 3 East', date: attendanceDate, records })
      });
      if (res.ok) alert('Attendance saved successfully.');
      else alert('Failed to save attendance.');
    } catch (err) { alert('Failed to save attendance.'); }
  };

  // NEW: Save Material Handler
  const handleSaveMaterial = async (e) => {
    e.preventDefault();
    if (!newMaterial.title || !newMaterial.fileUrl) {
      return alert('Please provide a title and upload a file.');
    }
    setIsSubmittingMaterial(true);
    try {
      const res = await secureFetch('/api/instructor/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMaterial)
      });
      if (res.ok) {
        alert('Material published successfully!');
        setNewMaterial({ title: '', fileUrl: '', fileName: '' });
      } else {
        alert('Failed to save material to database.');
      }
    } catch (err) {
      alert('Error saving material.');
    } finally {
      setIsSubmittingMaterial(false);
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: CheckCircle2 },
    { id: 'classes', label: 'My Classes', icon: BookOpen },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'grading', label: 'Grading & Assessments', icon: ClipboardList },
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
              <input type="text" placeholder="Search students, classes..." />
            </div>
          </div>
          <div className="ins-topbar-right">
            <button onClick={() => setIsDark(!isDark)} className="ins-icon-btn">
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button onClick={() => setPasswordModalOpen(true)} className="ins-icon-btn" title="Change password">
              <KeyRound size={20} />
            </button>
            <button className="ins-icon-btn" style={{ position: 'relative' }}>
              <Bell size={20} />
              <span style={{ position: 'absolute', top: '8px', right: '8px', width: '8px', height: '8px', background: '#ef4444', borderRadius: '50%', border: '2px solid var(--ins-surface)' }}></span>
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

            {/* STUDENTS TAB */}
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
                      {rosterLoading ? <tr><td colSpan="3" className="ins-table-empty">Loading roster...</td></tr> : roster?.length > 0 ? (
                        roster.map((s) => (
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
                      ) : <tr><td colSpan="3" className="ins-table-empty">No students enrolled yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* GRADING TAB */}
            {activeTab === 'grading' && (
              <div className="ins-card ins-fade-in">
                {!selectedExam ? (
                  <>
                    <div className="ins-card-header"><h3>Exams & Assessments</h3></div>
                    <div className="ins-table-wrapper">
                      <table className="ins-table">
                        <thead>
                          <tr><th>Exam Title</th><th>Type</th><th>Status</th><th>Actions</th></tr>
                        </thead>
                        <tbody>
                          {dashboardLoading ? <tr><td colSpan="4" className="ins-table-empty">Loading exams...</td></tr> : exams?.map(e => (
                            <tr key={e._id}>
                              <td><b>{e.title}</b> ({e.subject})</td>
                              <td><span className="ins-badge neutral">{e.type}</span></td>
                              <td><span className={`ins-badge ${e.status === 'Published' ? 'success' : 'warning'}`}>{e.status}</span></td>
                              <td>
                                <div className="ins-action-row">
                                  <button className="ins-btn primary small" onClick={() => setSelectedExam(e)}>Enter Marks</button>
                                  {e.type === 'Class' && e.status !== 'Published' && (
                                    <button className="ins-btn secondary small" onClick={() => handlePublishExam(e._id)}>Publish</button>
                                  )}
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
                    <button className="ins-back-btn" onClick={() => { setSelectedExam(null); setMarks({}); }}>← Back to Exams</button>
                    <div className="ins-card-header"><h3>Entering marks: {selectedExam.title}</h3></div>
                    <div className="ins-table-wrapper">
                      <table className="ins-table">
                        <thead>
                          <tr><th>Student Name</th><th>Marks (Max: {selectedExam.maxMarks})</th></tr>
                        </thead>
                        <tbody>
                          {roster?.map(s => (
                            <tr key={s.id || s._id}>
                              <td>{s.name}</td>
                              <td>
                                <input 
                                  type="number" 
                                  className="ins-input" 
                                  value={marks[s.id || s._id] || ''} 
                                  onChange={e => setMarks({ ...marks, [s.id || s._id]: e.target.value })} 
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button className="ins-btn primary" style={{ marginTop: '20px' }} onClick={handleSaveMarks}>Save Marks</button>
                  </>
                )}
              </div>
            )}

            {/* ATTENDANCE TAB */}
            {activeTab === 'attendance' && (
              <div className="ins-card ins-fade-in">
                <div className="ins-card-header ins-flex-between">
                  <h3>Mark Attendance</h3>
                  <input type="date" className="ins-input" value={attendanceDate} onChange={e => setAttendanceDate(e.target.value)} />
                </div>
                <div className="ins-table-wrapper">
                  <table className="ins-table">
                    <thead>
                      <tr><th>Student Name</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {roster?.map(s => (
                        <tr key={s.id || s._id}>
                          <td>{s.name}</td>
                          <td>
                            <div className="ins-attendance-toggles">
                              {['Present', 'Absent', 'Excused'].map(status => (
                                <button
                                  key={status}
                                  className={`ins-toggle ${attendanceData[s.id || s._id] === status ? `active ${status.toLowerCase()}` : ''}`}
                                  onClick={() => setAttendanceData({ ...attendanceData, [s.id || s._id]: status })}
                                >
                                  {status}
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className="ins-btn primary" style={{ marginTop: '20px' }} onClick={handleSaveAttendance}>Save Attendance</button>
              </div>
            )}

            {/* UPDATED MATERIALS TAB */}
            {activeTab === 'materials' && (
              <div className="ins-card ins-fade-in">
                <div className="ins-card-header">
                  <h3>Upload Learning Material</h3>
                  <p>Share notes, slides, or PDFs with your students.</p>
                </div>
                
                <form onSubmit={handleSaveMaterial} style={{ maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '8px', color: 'var(--ins-text)' }}>Material Title</label>
                    <input 
                      type="text" 
                      required
                      value={newMaterial.title} 
                      onChange={e => setNewMaterial({ ...newMaterial, title: e.target.value })}
                      placeholder="e.g. Chapter 1: Introduction to Algebra Notes" 
                      className="ins-input"
                      style={{ maxWidth: '100%' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '8px', color: 'var(--ins-text)' }}>File Upload (PDF, Image)</label>
                    {newMaterial.fileUrl ? (
                      <div style={{ padding: '16px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '13px', fontWeight: '600', color: '#065f46', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {newMaterial.fileName}
                        </span>
                        <button type="button" onClick={() => setNewMaterial({ ...newMaterial, fileUrl: '', fileName: '' })} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
                          <X size={18} />
                        </button>
                      </div>
                    ) : (
                      <FileUploader 
                        context="MATERIAL" 
                        label="Click to upload notes, PDFs, or slides"
                        onUploadSuccess={(file) => setNewMaterial({ ...newMaterial, fileUrl: file.url, fileName: file.originalName })} 
                      />
                    )}
                  </div>

                  <button 
                    type="submit" 
                    disabled={isSubmittingMaterial || !newMaterial.fileUrl}
                    className="ins-btn primary"
                    style={{ opacity: (isSubmittingMaterial || !newMaterial.fileUrl) ? 0.5 : 1 }}
                  >
                    {isSubmittingMaterial ? 'Publishing...' : 'Publish Material'}
                  </button>
                </form>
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
// FULL CSS STYLES (Unchanged)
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

  /* ATTENDANCE TOGGLES */
  .ins-attendance-toggles { display: flex; gap: 8px; flex-wrap: wrap; }
  .ins-toggle { padding: 6px 12px; border-radius: 6px; border: 1px solid var(--ins-border); background: var(--ins-surface); color: var(--ins-muted); cursor: pointer; font-size: 12px; font-weight: 600; transition: 0.2s; }
  .ins-toggle:hover { background: var(--ins-bg); }
  .ins-toggle.active.present { background: #10b981; color: #fff; border-color: #10b981; }
  .ins-toggle.active.absent { background: #ef4444; color: #fff; border-color: #ef4444; }
  .ins-toggle.active.excused { background: #f59e0b; color: #fff; border-color: #f59e0b; }

  /* EMPTY STATE */
  .ins-empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; min-height: 400px; }
  .ins-empty-icon { width: 64px; height: 64px; background: #eff6ff; color: #3b82f6; border-radius: 16px; display: grid; place-items: center; margin-bottom: 16px; }
  .ins-empty-state h3 { font-size: 20px; font-weight: 700; margin-bottom: 8px; }
  .ins-empty-state p { font-size: 14px; color: var(--ins-muted); max-width: 400px; }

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
`;