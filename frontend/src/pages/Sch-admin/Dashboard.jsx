import React, { useState, useEffect } from 'react';
import { 
  Users, GraduationCap, Wallet, Megaphone, LayoutDashboard, 
  Search, Bell, Menu, X, Moon, Sun, LogOut, CheckCircle2, 
  Plus, Settings, BookOpen, ShieldCheck, AlertCircle, 
  UserX, UserCheck, Trash2, Zap, Edit // <-- Added Edit icon
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer, PieChart, Pie, Cell 
} from 'recharts';
import { secureFetch } from '../../auth/authApi';

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchSchoolStats = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/stats');
    if (!res.ok) return { students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' };
    return await res.json();
  } catch { return { students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' }; }
};

const fetchUsers = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/users');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
};

const fetchSubjects = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/subjects'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchClasses = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/classes'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchStreams = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/streams'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchClusters = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/clusters'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

// =========================================================
// COMPONENTS
// =========================================================
const KPICard = ({ title, value, icon: Icon, note }) => (
  <div className="sa-card kpi-card">
    <div className="kpi-icon"><Icon size={22} /></div>
    <div>
      <p className="kpi-title">{title}</p>
      <h3 className="kpi-value">{value}</h3>
      <p className="kpi-note">{note}</p>
    </div>
  </div>
);

export default function SchAdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Data State
  const [stats, setStats] = useState({ students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' });
  const [users, setUsers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [classes, setClasses] = useState([]);
  const [streams, setStreams] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // UI State
  const [acadSubTab, setAcadSubTab] = useState('subjects');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  
  // Modal States
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState(''); 
  const [editingId, setEditingId] = useState(null); // Tracks if we are editing
  
  // Form States
  const [userForm, setUserForm] = useState({ name: '', email: '', role: 'student', classId: '', streamId: '' });
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
  const [classForm, setClassForm] = useState({ name: '' });
  const [streamForm, setStreamForm] = useState({ classId: '', name: '' });
  const [clusterForm, setClusterForm] = useState({ classId: '', name: '', minSelections: 1, maxSelections: 1, subjectIds: [] });
  const [compulsoryForm, setCompulsoryForm] = useState({ subjectIds: [] }); // New
  
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  const loadData = async () => {
    setLoading(true);
    const [sData, uData, subData, clsData, strData, clusData] = await Promise.all([
      fetchSchoolStats(), fetchUsers(), fetchSubjects(), fetchClasses(), fetchStreams(), fetchClusters()
    ]);
    setStats(sData);
    setUsers(uData);
    setSubjects(subData);
    setClasses(clsData);
    setStreams(strData);
    setClusters(clusData);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  const openModal = (type, data = null) => {
    setModalType(type);
    setFormError('');
    setEditingId(data ? data._id : null);

    if (type === 'user') setUserForm({ name: '', email: '', role: 'student', classId: '', streamId: '' });
    if (type === 'subject') setSubjectForm(data ? { name: data.name, code: data.code } : { name: '', code: '' });
    if (type === 'class') setClassForm({ name: '' });
    if (type === 'stream') setStreamForm({ classId: '', name: '' });
    if (type === 'compulsory') {
      const currentCompulsories = subjects.filter(s => s.isCompulsory).map(s => s._id);
      setCompulsoryForm({ subjectIds: currentCompulsories });
    }
    if (type === 'cluster') {
      setClusterForm(data ? {
        classId: data.classId?._id || data.classId,
        name: data.name,
        minSelections: data.minSelections,
        maxSelections: data.maxSelections,
        subjectIds: data.subjectIds?.map(s => s._id || s) || []
      } : { classId: '', name: '', minSelections: 1, maxSelections: 1, subjectIds: [] });
    }

    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setIsSubmitting(true);
    
    try {
      let url = '';
      let method = editingId ? 'PATCH' : 'POST';
      let payload = {};

      if (modalType === 'user') {
        url = '/api/sch-admin/users';
        payload = userForm;
      } else if (modalType === 'subject') {
        url = editingId ? `/api/sch-admin/academics/subjects/${editingId}` : '/api/sch-admin/academics/subjects';
        payload = subjectForm;
      } else if (modalType === 'class') {
        url = '/api/sch-admin/academics/classes';
        payload = classForm;
      } else if (modalType === 'stream') {
        url = '/api/sch-admin/academics/streams';
        payload = streamForm;
      } else if (modalType === 'compulsory') {
        url = '/api/sch-admin/academics/compulsories';
        payload = compulsoryForm;
      } else if (modalType === 'cluster') {
        url = editingId ? `/api/sch-admin/academics/clusters/${editingId}` : '/api/sch-admin/academics/clusters';
        payload = clusterForm;
      }

      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.message || 'Failed to save.');
      
      setModalOpen(false);
      loadData();
      alert('Saved successfully!');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole })
      });
      if (res.ok) loadData();
    } catch (err) { console.error(err); }
  };

  const handleToggleStatus = async (userId) => {
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}/status`, { method: 'PATCH' });
      if (res.ok) loadData();
    } catch (err) { console.error(err); }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Permanently delete this user?')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting user.'); }
  };

  const handleDeleteClass = async (classId) => {
    if (!window.confirm('Delete this class? All streams inside it must be deleted first.')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/academics/classes/${classId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting class.'); }
  };

  const handleDeleteStream = async (streamId) => {
    if (!window.confirm('Delete this stream? Ensure no subjects/students are assigned.')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/academics/streams/${streamId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting stream.'); }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'academics', label: 'Academics', icon: GraduationCap },
    { id: 'finance', label: 'Finance & Fees', icon: Wallet },
    { id: 'library', label: 'Library', icon: BookOpen },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'settings', label: 'School Settings', icon: Settings },
  ];

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.name.toLowerCase().includes(searchQuery.toLowerCase()) || u.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const modalStreams = streams.filter(s => s.classId?._id === userForm.classId);

  return (
    <div className="sa-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="sa-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`sa-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="sa-brand">
          <div className="sa-logo">S</div>
          <div><h1>SomeshaKakuma</h1><p>School Admin</p></div>
          <button className="sa-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="sa-nav">
          <p className="sa-nav-label">Main Menu</p>
          {navItems.map(item => (
            <button key={item.id} className={`sa-nav-item ${activeTab === item.id ? 'active' : ''}`} onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}>
              <item.icon size={18} />{item.label}
            </button>
          ))}
        </nav>

        <div className="sa-sidebar-bottom">
          <div className="sa-user-mini">
            <div className="sa-avatar">{user.name?.charAt(0) || 'A'}</div>
            <div><p>{user.name || 'School Admin'}</p><span>{user.email}</span></div>
          </div>
          <button className="sa-logout" onClick={handleLogout}><LogOut size={16} /> Sign Out</button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="sa-main">
        <header className="sa-topbar">
          <div className="sa-topbar-left">
            <button className="sa-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <h2 className="sa-page-title">{navItems.find(n => n.id === activeTab)?.label}</h2>
          </div>
          <div className="sa-topbar-right">
            <button className="sa-icon-btn" onClick={() => setIsDark(!isDark)}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="sa-icon-btn"><Bell size={20} /></button>
            <div className="sa-profile-pic">{user.name?.charAt(0) || 'A'}</div>
          </div>
        </header>

        <div className="sa-content">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="sa-tab-content">
              <div className="sa-grid-kpi">
                <KPICard title="Total Students" value={stats.students} icon={GraduationCap} note="Enrolled this term" />
                <KPICard title="Total Staff" value={stats.staff} icon={Users} note={`${stats.activeStaff} active`} />
                <KPICard title="Attendance Rate" value={stats.attendance} icon={CheckCircle2} note="Today's average" />
                <KPICard title="Fees Collected" value={stats.revenue} icon={Wallet} note="Term to date" />
              </div>

              <div className="sa-grid-charts">
                <div className="sa-card">
                  <h3 className="sa-card-title">Enrollment Trend</h3>
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={[{ name: 'Term 1', students: 0 }, { name: 'Term 2', students: 0 }]}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} />
                      <YAxis axisLine={false} tickLine={false} />
                      <RechartsTooltip cursor={{ fill: 'transparent' }} />
                      <Bar dataKey="students" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="sa-card">
                  <h3 className="sa-card-title">Role Distribution</h3>
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie data={[
                        { name: 'Students', value: users.filter(u => u.role === 'student').length || 1 },
                        { name: 'Staff', value: users.filter(u => u.role !== 'student').length || 1 }
                      ]} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                        <Cell fill="#4f46e5" /><Cell fill="#10b981" />
                      </Pie>
                      <RechartsTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* USER MANAGEMENT */}
          {activeTab === 'users' && (
            <div className="sa-card">
              <div className="sa-table-header">
                <div>
                  <h3 className="sa-card-title">User Management</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--sa-muted)' }}>Manage staff and students.</p>
                </div>
                <button className="sa-btn primary" onClick={() => openModal('user')}><Plus size={16} /> Create User</button>
              </div>

              <div className="sa-filters">
                <div className="sa-search-box"><Search size={16} /><input type="text" placeholder="Search..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} /></div>
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="all">All Roles</option><option value="student">Students</option><option value="instructor">Instructors</option>
                  <option value="finance">Finance</option><option value="librarian">Librarians</option><option value="academic">Academic</option>
                </select>
              </div>

              <div className="sa-table-wrapper">
                <table className="sa-table">
                  <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u._id}>
                        <td><b>{u.name}</b></td><td>{u.email}</td>
                        <td>
                          <select className="sa-role-select" value={u.role} onChange={(e) => handleRoleChange(u._id, e.target.value)} disabled={u.email === user.email}>
                            <option value="student">Student</option><option value="instructor">Instructor</option>
                            <option value="finance">Finance</option><option value="librarian">Librarian</option><option value="academic">Academic</option>
                          </select>
                        </td>
                        <td><span className={`sa-badge ${u.isActive ? 'success' : 'danger'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                        <td>
                          <div className="sa-actions">
                            <button className="sa-icon-btn" onClick={() => handleToggleStatus(u._id)} disabled={u.email === user.email}>
                              {u.isActive ? <UserX size={16} color="#ef4444" /> : <UserCheck size={16} color="#10b981" />}
                            </button>
                            <button className="sa-icon-btn" onClick={() => handleDeleteUser(u._id)} disabled={u.email === user.email}>
                              <Trash2 size={16} color="#ef4444" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && <tr><td colSpan="5" className="sa-empty">No users found.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ACADEMICS TAB */}
          {activeTab === 'academics' && (
            <div className="sa-card">
              <div className="acad-sub-tabs">
                {['subjects', 'classes', 'streams', 'compulsories', 'clusters'].map(t => (
                  <button key={t} className={`acad-sub-tab ${acadSubTab === t ? 'active' : ''}`} onClick={() => setAcadSubTab(t)}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>

              {/* SUBJECTS */}
              {acadSubTab === 'subjects' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Subjects</h3>
                    <button className="sa-btn primary" onClick={() => openModal('subject')}><Plus size={16} /> Add Subject</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Subject Name</th><th>Code</th><th>Actions</th></tr></thead>
                    <tbody>
                      {subjects.map(s => (
                        <tr key={s._id}>
                          <td>{s.name}</td><td>{s.code}</td>
                          <td>
                            <button className="sa-icon-btn" onClick={() => openModal('subject', s)}><Edit size={16} color="#4f46e5" /></button>
                          </td>
                        </tr>
                      ))}
                      {subjects.length === 0 && <tr><td colSpan="3" className="sa-empty">No subjects.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {/* CLASSES */}
              {acadSubTab === 'classes' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Classes</h3>
                    <button className="sa-btn primary" onClick={() => openModal('class')}><Plus size={16} /> Add Class</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class Name</th><th>Total Streams</th><th>Actions</th></tr></thead>
                    <tbody>
                      {classes.map(c => (
                        <tr key={c._id}>
                          <td>{c.name}</td>
                          <td>{streams.filter(s => s.classId?._id === c._id).length} streams</td>
                          <td>
                            <button className="sa-icon-btn" onClick={() => handleDeleteClass(c._id)}><Trash2 size={16} color="#ef4444" /></button>
                          </td>
                        </tr>
                      ))}
                      {classes.length === 0 && <tr><td colSpan="3" className="sa-empty">No classes.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {/* STREAMS */}
              {acadSubTab === 'streams' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Class Streams</h3>
                    <button className="sa-btn primary" onClick={() => openModal('stream')}><Plus size={16} /> Add Stream</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class</th><th>Stream Name</th><th>Actions</th></tr></thead>
                    <tbody>
                      {streams.map(s => (
                        <tr key={s._id}>
                          <td>{s.classId?.name}</td><td>{s.name}</td>
                          <td>
                            <button className="sa-icon-btn" onClick={() => handleDeleteStream(s._id)}><Trash2 size={16} color="#ef4444" /></button>
                          </td>
                        </tr>
                      ))}
                      {streams.length === 0 && <tr><td colSpan="3" className="sa-empty">No streams.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {/* COMPULSORIES */}
              {acadSubTab === 'compulsories' && (
                <div>
                  <div className="sa-table-header">
                    <div>
                      <h3 className="sa-card-title">Compulsory Subjects</h3>
                      <p style={{ fontSize: '13px', color: 'var(--sa-muted)', marginTop: '4px' }}>Mandatory for the entire school (all classes & streams).</p>
                    </div>
                    <button className="sa-btn primary" onClick={() => openModal('compulsory')}><Zap size={16} /> Manage Compulsories</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Subject Name</th><th>Code</th></tr></thead>
                    <tbody>
                      {subjects.filter(s => s.isCompulsory).map(s => (
                        <tr key={s._id}><td>{s.name}</td><td>{s.code}</td></tr>
                      ))}
                      {subjects.filter(s => s.isCompulsory).length === 0 && <tr><td colSpan="2" className="sa-empty">No compulsory subjects set yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {/* CLUSTERS */}
              {acadSubTab === 'clusters' && (
                <div>
                  <div className="sa-table-header">
                    <div>
                      <h3 className="sa-card-title">Optional Clusters</h3>
                      <p style={{ fontSize: '13px', color: 'var(--sa-muted)', marginTop: '4px' }}>Groups of optional subjects per class.</p>
                    </div>
                    <button className="sa-btn primary" onClick={() => openModal('cluster')}><Plus size={16} /> Create Cluster</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class</th><th>Cluster Name</th><th>Subjects</th><th>Pick</th><th>Actions</th></tr></thead>
                    <tbody>
                      {clusters.map(c => (
                        <tr key={c._id}>
                          <td>{c.classId?.name}</td>
                          <td>{c.name}</td>
                          <td>{c.subjectIds?.map(s => s.name).join(', ')}</td>
                          <td>{c.minSelections}–{c.maxSelections}</td>
                          <td>
                            <button className="sa-icon-btn" onClick={() => openModal('cluster', c)}><Edit size={16} color="#4f46e5" /></button>
                          </td>
                        </tr>
                      ))}
                      {clusters.length === 0 && <tr><td colSpan="5" className="sa-empty">No clusters.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* PLACEHOLDER TABS */}
          {['finance', 'library', 'announcements', 'settings'].includes(activeTab) && (
            <div className="sa-card"><div className="sa-empty" style={{ minHeight: '300px' }}>
              <ShieldCheck size={48} style={{ color: 'var(--sa-primary)' }} />
              <h4 style={{ fontSize: '18px', fontWeight: 'bold' }}>Module Pending</h4>
            </div></div>
          )}
        </div>
      </main>

      {/* CREATE / EDIT MODALS */}
      {modalOpen && (
        <div className="sa-modal-backdrop">
          <form className="sa-modal" onSubmit={handleSave}>
            <div className="sa-modal-header">
              <h2>{editingId ? 'Edit' : 'Create'} {modalType === 'compulsory' ? 'Compulsories' : modalType}</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="sa-icon-btn"><X size={20} /></button>
            </div>
            
            {formError && <div className="sa-alert">{formError}</div>}

            {modalType === 'user' && (
              <>
                <div className="sa-form-group"><label>Full Name</label><input type="text" required value={userForm.name} onChange={e => setUserForm({ ...userForm, name: e.target.value })} /></div>
                <div className="sa-form-group"><label>Email</label><input type="email" required value={userForm.email} onChange={e => setUserForm({ ...userForm, email: e.target.value })} /></div>
                <div className="sa-form-group">
                  <label>Role</label>
                  <select value={userForm.role} onChange={e => setUserForm({ ...userForm, role: e.target.value, classId: '', streamId: '' })}>
                    <option value="student">Student</option><option value="instructor">Instructor</option>
                    <option value="finance">Finance</option><option value="librarian">Librarian</option><option value="academic">Academic</option>
                  </select>
                </div>
                {userForm.role === 'student' && (
                  <>
                    <div className="sa-form-group">
                      <label>Class</label>
                      <select required value={userForm.classId} onChange={e => setUserForm({ ...userForm, classId: e.target.value, streamId: '' })}>
                        <option value="">-- Select --</option>
                        {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div className="sa-form-group">
                      <label>Stream</label>
                      <select required value={userForm.streamId} onChange={e => setUserForm({ ...userForm, streamId: e.target.value })} disabled={!userForm.classId}>
                        <option value="">-- Select --</option>
                        {modalStreams.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                      </select>
                    </div>
                  </>
                )}
                <p className="sa-form-note"><AlertCircle size={14} /> User will receive an email with login credentials.</p>
              </>
            )}

            {modalType === 'subject' && (
              <>
                <div className="sa-form-group"><label>Subject Name</label><input type="text" required value={subjectForm.name} onChange={e => setSubjectForm({...subjectForm, name: e.target.value})} /></div>
                <div className="sa-form-group"><label>Code</label><input type="text" required value={subjectForm.code} onChange={e => setSubjectForm({...subjectForm, code: e.target.value})} /></div>
              </>
            )}

            {modalType === 'class' && (
              <div className="sa-form-group"><label>Class Name</label><input type="text" required value={classForm.name} onChange={e => setClassForm({...classForm, name: e.target.value})} placeholder="e.g. Form 3" /></div>
            )}

            {modalType === 'stream' && (
              <>
                <div className="sa-form-group">
                  <label>Class</label>
                  <select required value={streamForm.classId} onChange={e => setStreamForm({...streamForm, classId: e.target.value})}>
                    <option value="">-- Select Class --</option>
                    {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="sa-form-group"><label>Stream Name</label><input type="text" required value={streamForm.name} onChange={e => setStreamForm({...streamForm, name: e.target.value})} placeholder="e.g. East" /></div>
              </>
            )}

            {modalType === 'compulsory' && (
              <div className="sa-form-group">
                <label>Select Subjects (Ctrl+Click for multiple)</label>
                <p style={{ fontSize: '12px', color: 'var(--sa-muted)', marginBottom: '8px' }}>These subjects will be mandated for every student in the school.</p>
                <select multiple required value={compulsoryForm.subjectIds} onChange={e => setCompulsoryForm({ subjectIds: Array.from(e.target.selectedOptions, o => o.value) })} style={{ height: '150px' }}>
                  {subjects.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
              </div>
            )}

            {modalType === 'cluster' && (
              <>
                <div className="sa-form-group">
                  <label>Class</label>
                  <select required value={clusterForm.classId} onChange={e => setClusterForm({...clusterForm, classId: e.target.value})}>
                    <option value="">-- Select Class --</option>
                    {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="sa-form-group"><label>Cluster Name</label><input type="text" required value={clusterForm.name} onChange={e => setClusterForm({...clusterForm, name: e.target.value})} placeholder="e.g. Humanities" /></div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="sa-form-group"><label>Min Picks</label><input type="number" min="1" required value={clusterForm.minSelections} onChange={e => setClusterForm({...clusterForm, minSelections: Number(e.target.value)})} /></div>
                  <div className="sa-form-group"><label>Max Picks</label><input type="number" min="1" required value={clusterForm.maxSelections} onChange={e => setClusterForm({...clusterForm, maxSelections: Number(e.target.value)})} /></div>
                </div>
                <div className="sa-form-group">
                  <label>Subjects (Ctrl+Click for multiple)</label>
                  <select multiple required value={clusterForm.subjectIds} onChange={e => setClusterForm({...clusterForm, subjectIds: Array.from(e.target.selectedOptions, o => o.value)})} style={{ height: '100px' }}>
                    {subjects.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                </div>
              </>
            )}

            <div className="sa-modal-footer" style={{ marginTop: '24px' }}>
              <button type="button" className="sa-btn secondary" onClick={() => setModalOpen(false)}>Cancel</button>
              <button type="submit" className="sa-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================
// STYLES (Unchanged)
// =========================================================
const css = `
  :root {
    --sa-bg: #f8fafc; --sa-surface: #ffffff; --sa-text: #0f172a; --sa-muted: #64748b;
    --sa-border: #e2e8f0; --sa-primary: #4f46e5; --sa-success: #10b981; --sa-danger: #ef4444;
  }
  .dark { --sa-bg: #0f172a; --sa-surface: #1e293b; --sa-text: #f8fafc; --sa-muted: #94a3b8; --sa-border: #334155; }
  * { box-sizing: border-box; }
  .sa-wrapper { display: flex; min-height: 100vh; background: var(--sa-bg); color: var(--sa-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  
  .sa-sidebar { width: 260px; background: var(--sa-surface); border-right: 1px solid var(--sa-border); display: flex; flex-direction: column; position: fixed; inset-y: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .sa-sidebar { position: static; transform: translateX(0); } }
  .sa-sidebar.open { transform: translateX(0); }
  .sa-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--sa-border); }
  .sa-logo { width: 40px; height: 40px; background: var(--sa-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .sa-brand h1 { font-size: 16px; font-weight: 700; margin: 0; }
  .sa-brand p { font-size: 12px; color: var(--sa-muted); margin: 0; }
  .sa-close-btn { display: none; background: none; border: none; color: var(--sa-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .sa-close-btn { display: block; } }
  
  .sa-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .sa-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--sa-muted); margin-bottom: 12px; padding-left: 12px; }
  .sa-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--sa-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .sa-nav-item:hover { background: var(--sa-bg); color: var(--sa-text); }
  .sa-nav-item.active { background: var(--sa-primary); color: #fff; }
  
  .sa-sidebar-bottom { padding: 20px; border-top: 1px solid var(--sa-border); }
  .sa-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .sa-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--sa-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .sa-user-mini p { font-size: 13px; font-weight: 600; margin: 0; }
  .sa-user-mini span { font-size: 11px; color: var(--sa-muted); }
  .sa-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--sa-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--sa-muted); cursor: pointer; }
  .sa-logout:hover { color: var(--sa-danger); border-color: var(--sa-danger); }

  .sa-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .sa-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--sa-surface); border-bottom: 1px solid var(--sa-border); }
  .sa-topbar-left { display: flex; align-items: center; gap: 16px; }
  .sa-menu-btn { display: block; background: none; border: none; color: var(--sa-text); cursor: pointer; }
  @media (min-width: 1024px) { .sa-menu-btn { display: none; } }
  .sa-page-title { font-size: 18px; font-weight: 700; margin: 0; }
  .sa-topbar-right { display: flex; align-items: center; gap: 16px; }
  .sa-icon-btn { background: none; border: none; color: var(--sa-muted); cursor: pointer; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
  .sa-icon-btn:hover { background: var(--sa-bg); }
  .sa-profile-pic { width: 36px; height: 36px; border-radius: 50%; background: var(--sa-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }

  .sa-content { padding: 24px; flex: 1; overflow-y: auto; }
  .sa-card { background: var(--sa-surface); border: 1px solid var(--sa-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .sa-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }

  .sa-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
  .kpi-card { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 0; }
  .kpi-icon { width: 48px; height: 48px; border-radius: 12px; background: #e0e7ff; color: var(--sa-primary); display: grid; place-items: center; }
  .dark .kpi-icon { background: #312e81; color: #a5b4fc; }
  .kpi-title { font-size: 13px; color: var(--sa-muted); margin: 0 0 4px 0; font-weight: 500; }
  .kpi-value { font-size: 24px; font-weight: 800; margin: 0; }
  .kpi-note { font-size: 11px; color: var(--sa-muted); margin: 4px 0 0 0; }

  .sa-grid-charts { display: grid; grid-template-columns: 1fr; gap: 24px; }
  @media (min-width: 1024px) { .sa-grid-charts { grid-template-columns: 1fr 1fr; } }
  .sa-chart-container { position: relative; width: 100%; height: 250px; }

  .sa-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 16px; }
  .sa-filters { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  .sa-search-box { display: flex; align-items: center; gap: 8px; background: var(--sa-bg); border: 1px solid var(--sa-border); padding: 8px 12px; border-radius: 8px; flex: 1; min-width: 200px; }
  .sa-search-box input { border: none; background: none; outline: none; color: var(--sa-text); width: 100%; font-size: 14px; }
  .sa-filters select { padding: 8px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-text); outline: none; }
  
  .sa-table-wrapper { overflow-x: auto; }
  .sa-table { width: 100%; border-collapse: collapse; text-align: left; }
  .sa-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--sa-muted); border-bottom: 2px solid var(--sa-border); text-transform: uppercase; }
  .sa-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--sa-border); }
  .sa-table tr:last-child td { border-bottom: none; }
  .sa-empty { text-align: center; padding: 40px !important; color: var(--sa-muted); font-size: 14px; }

  .sa-role-select { padding: 6px 10px; border-radius: 6px; border: 1px solid var(--sa-border); background: var(--sa-bg); color: var(--sa-text); font-size: 13px; outline: none; cursor: pointer; }
  
  .sa-actions { display: flex; gap: 8px; }
  
  .sa-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .sa-badge.success { background: #d1fae5; color: #065f46; }
  .sa-badge.danger { background: #fee2e2; color: #991b1b; }
  .sa-badge.neutral { background: var(--sa-bg); color: var(--sa-text); }
  .dark .sa-badge.success { background: #064e3b; color: #34d399; }
  .dark .sa-badge.danger { background: #7f1d1d; color: #f87171; }
  
  .sa-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .sa-btn.primary { background: var(--sa-primary); color: #fff; }
  .sa-btn.primary:hover { background: #4338ca; }
  .sa-btn.secondary { background: var(--sa-bg); color: var(--sa-text); }
  .sa-btn:disabled { opacity: 0.6; cursor: not-allowed; }

  .sa-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .sa-modal { background: var(--sa-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; }
  .sa-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .sa-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; }
  .sa-form-group { margin-bottom: 16px; }
  .sa-form-group label { display: block; font-size: 13px; font-weight: 600; color: var(--sa-muted); margin-bottom: 6px; }
  .sa-form-group input, .sa-form-group select { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-bg); color: var(--sa-text); font-size: 14px; outline: none; }
  .sa-form-group input:focus, .sa-form-group select:focus { border-color: var(--sa-primary); }
  .sa-form-note { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--sa-muted); background: var(--sa-bg); padding: 12px; border-radius: 8px; margin-bottom: 24px; }
  .sa-modal-footer { display: flex; justify-content: flex-end; gap: 12px; }
  .sa-alert { background: #fee2e2; color: #991b1b; padding: 12px; border-radius: 8px; font-size: 13px; margin-bottom: 16px; }
  
  .sa-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 40; }
  
  .acad-sub-tabs { display: flex; gap: 8px; margin-bottom: 24px; border-bottom: 1px solid var(--sa-border); padding-bottom: 12px; flex-wrap: wrap; }
  .acad-sub-tab { padding: 8px 16px; border-radius: 8px; border: none; background: none; cursor: pointer; font-size: 14px; font-weight: 600; color: var(--sa-muted); }
  .acad-sub-tab.active { background: var(--sa-primary); color: #fff; }
`;