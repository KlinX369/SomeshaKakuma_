import React, { useState, useEffect } from 'react';
import { 
  Building2, Users, Wallet, Megaphone, LayoutDashboard, 
  Search, Bell, Menu, X, Moon, Sun, LogOut, GraduationCap, 
  ShieldCheck, Settings, Plus, FileText, Trophy, ArrowRight, Key
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer 
} from 'recharts';
import { secureFetch } from '../../auth/authApi';

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchNetworkStats = async () => {
  try {
    const res = await secureFetch('/api/org-admin/stats');
    if (!res.ok) return { totalSchools: 0, totalStudents: 0, totalStaff: 0, revenue: 'KES 0' };
    return await res.json();
  } catch { return { totalSchools: 0, totalStudents: 0, totalStaff: 0, revenue: 'KES 0' }; }
};

const fetchSchools = async () => {
  try {
    const res = await secureFetch('/api/org-admin/schools');
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
};

export default function OrgAdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Data State
  const [stats, setStats] = useState({ totalSchools: 0, totalStudents: 0, totalStaff: 0, revenue: 'KES 0' });
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modals State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ schoolName: '', schoolCode: '', adminName: '', adminEmail: '' });
  const [createError, setCreateError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isImpersonateModalOpen, setIsImpersonateModalOpen] = useState(false);
  const [impersonateSchoolId, setImpersonateSchoolId] = useState(null);
  const [orgAdminPassword, setOrgAdminPassword] = useState('');
  const [impersonateError, setImpersonateError] = useState('');

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  const loadData = async () => {
    setLoading(true);
    const [sData, schData] = await Promise.all([fetchNetworkStats(), fetchSchools()]);
    setStats(sData);
    setSchools(schData);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  // Submit School Creation
  const handleCreateSchool = async (e) => {
    e.preventDefault();
    setCreateError('');
    setIsSubmitting(true);
    try {
      const res = await secureFetch('/api/org-admin/schools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to create school.');
      
      setIsCreateModalOpen(false);
      setCreateForm({ schoolName: '', schoolCode: '', adminName: '', adminEmail: '' });
      loadData();
      alert('School created! Login credentials have been emailed to the School Admin.');
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Impersonation
  const handleImpersonate = async (e) => {
    e.preventDefault();
    setImpersonateError('');
    setIsSubmitting(true);
    try {
      const res = await secureFetch(`/api/org-admin/impersonate/${impersonateSchoolId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgAdminPassword })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Impersonation failed.');
      
      // Securely swap tokens
      localStorage.setItem('original_org_token', localStorage.getItem('auth_token'));
      localStorage.setItem('original_org_user', localStorage.getItem('user_data'));
      
      localStorage.setItem('auth_token', data.token);
      localStorage.setItem('user_data', JSON.stringify(data.user));
      
      window.location.href = '/sch-admin/dashboard';
    } catch (err) {
      setImpersonateError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'schools', label: 'Schools Directory', icon: Building2 },
    { id: 'performance', label: 'Performance', icon: Trophy },
    { id: 'finance', label: 'Finance & Grants', icon: Wallet },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'minutes', label: 'Org Minutes', icon: FileText },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Chart Data Preparation
  const chartData = schools.length > 0 
    ? schools.map(s => ({ name: s.name, students: s.students }))
    : [{ name: 'No Schools', students: 0 }];

  return (
    <div className="oa-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="oa-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`oa-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="oa-brand">
          <div className="oa-logo">S</div>
          <div>
            <h1>SomeshaKakuma</h1>
            <p>Organization Admin</p>
          </div>
          <button className="oa-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="oa-nav">
          <p className="oa-nav-label">Menu</p>
          {navItems.map(item => (
            <button 
              key={item.id} 
              className={`oa-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="oa-sidebar-bottom">
          <div className="oa-user-mini">
            <div className="oa-avatar">{user.name?.charAt(0) || 'O'}</div>
            <div>
              <p>{user.name || 'Org Admin'}</p>
              <span>{user.email}</span>
            </div>
          </div>
          <button className="oa-logout" onClick={handleLogout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="oa-main">
        <header className="oa-topbar">
          <div className="oa-topbar-left">
            <button className="oa-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <h2 className="oa-page-title">{navItems.find(n => n.id === activeTab)?.label}</h2>
          </div>
          <div className="oa-topbar-right">
            <button className="oa-icon-btn" onClick={() => setIsDark(!isDark)}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="oa-icon-btn"><Bell size={20} /></button>
            <div className="oa-profile-pic">{user.name?.charAt(0) || 'O'}</div>
          </div>
        </header>

        <div className="oa-content">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="oa-tab-content">
              <div className="oa-grid-kpi">
                <div className="oa-card kpi-card">
                  <div className="kpi-icon"><Building2 size={22} /></div>
                  <div>
                    <p className="kpi-title">Total Schools</p>
                    <h3 className="kpi-value">{stats.totalSchools}</h3>
                  </div>
                </div>
                <div className="oa-card kpi-card">
                  <div className="kpi-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}><GraduationCap size={22} /></div>
                  <div>
                    <p className="kpi-title">Network Students</p>
                    <h3 className="kpi-value">{stats.totalStudents}</h3>
                  </div>
                </div>
                <div className="oa-card kpi-card">
                  <div className="kpi-icon" style={{ background: '#d1fae5', color: '#059669' }}><Users size={22} /></div>
                  <div>
                    <p className="kpi-title">Total Staff</p>
                    <h3 className="kpi-value">{stats.totalStaff}</h3>
                  </div>
                </div>
                <div className="oa-card kpi-card">
                  <div className="kpi-icon" style={{ background: '#fef3c7', color: '#d97706' }}><Wallet size={22} /></div>
                  <div>
                    <p className="kpi-title">Network Revenue</p>
                    <h3 className="kpi-value">{stats.revenue}</h3>
                  </div>
                </div>
              </div>

              <div className="oa-card">
                <h3 className="oa-card-title">Student Enrollment by School</h3>
                <div className="oa-chart-container">
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--oa-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} />
                      <YAxis axisLine={false} tickLine={false} />
                      <RechartsTooltip cursor={{ fill: 'transparent' }} />
                      <Bar dataKey="students" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* SCHOOLS DIRECTORY TAB */}
          {activeTab === 'schools' && (
            <div className="oa-card">
              <div className="oa-table-header">
                <div>
                  <h3 className="oa-card-title">Schools Directory</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--oa-muted)' }}>Manage your network of institutions.</p>
                </div>
                <button className="oa-btn primary" onClick={() => setIsCreateModalOpen(true)}>
                  <Plus size={16} /> Create School
                </button>
              </div>

              <div className="oa-table-wrapper">
                <table className="oa-table">
                  <thead>
                    <tr>
                      <th>School Name</th>
                      <th>Code</th>
                      <th>Students</th>
                      <th>Staff</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schools.length > 0 ? schools.map(s => (
                      <tr key={s.id}>
                        <td><b>{s.name}</b></td>
                        <td><span className="oa-badge neutral">{s.code}</span></td>
                        <td>{s.students}</td>
                        <td>{s.staff}</td>
                        <td>
                          <button 
                            className="oa-btn outline small" 
                            onClick={() => { setImpersonateSchoolId(s.id); setIsImpersonateModalOpen(true); }}
                          >
                            <ShieldCheck size={14} /> Login as Admin
                          </button>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="5" className="oa-empty">No schools found. Create your first school!</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* OTHER TABS (Placeholder) */}
          {['performance', 'finance', 'announcements', 'minutes', 'settings'].includes(activeTab) && (
            <div className="oa-card">
              <div className="oa-empty" style={{ minHeight: '300px' }}>
                <ShieldCheck size={48} className="oa-empty-icon" style={{ color: 'var(--oa-primary)' }} />
                <h4 style={{ fontSize: '18px', fontWeight: 'bold' }}>Module Under Construction</h4>
                <p>The <b>{navItems.find(n => n.id === activeTab)?.label}</b> module will be added in the next phase.</p>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* CREATE SCHOOL MODAL */}
      {isCreateModalOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal" onSubmit={handleCreateSchool}>
            <div className="oa-modal-header">
              <h2>Create New School</h2>
              <button type="button" onClick={() => setIsCreateModalOpen(false)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            
            {createError && <div className="oa-alert">{createError}</div>}

            <h4 className="oa-section-title">School Details</h4>
            <div className="oa-form-group">
              <label>School Name</label>
              <input type="text" required value={createForm.schoolName} onChange={e => setCreateForm({ ...createForm, schoolName: e.target.value })} placeholder="e.g. Kakuma Secondary" />
            </div>
            <div className="oa-form-group">
              <label>School Code</label>
              <input type="text" required value={createForm.schoolCode} onChange={e => setCreateForm({ ...createForm, schoolCode: e.target.value.toUpperCase() })} placeholder="e.g. KAK-001" />
            </div>

            <h4 className="oa-section-title" style={{ marginTop: '20px' }}>School Admin Details</h4>
            <div className="oa-form-group">
              <label>Admin Full Name</label>
              <input type="text" required value={createForm.adminName} onChange={e => setCreateForm({ ...createForm, adminName: e.target.value })} placeholder="e.g. John Doe" />
            </div>
            <div className="oa-form-group">
              <label>Admin Email</label>
              <input type="email" required value={createForm.adminEmail} onChange={e => setCreateForm({ ...createForm, adminEmail: e.target.value })} placeholder="principal@school.ac.ke" />
            </div>

            <p className="oa-form-note">
              <Key size={14} /> A secure password will be auto-generated and emailed to the School Admin.
            </p>

            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setIsCreateModalOpen(false)}>Cancel</button>
              <button type="submit" className="oa-btn primary" disabled={isSubmitting}>
                {isSubmitting ? 'Creating...' : 'Create & Email Admin'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IMPERSONATION MODAL */}
      {isImpersonateModalOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal" onSubmit={handleImpersonate}>
            <div className="oa-modal-header">
              <h2>Secure Impersonation</h2>
              <button type="button" onClick={() => setIsImpersonateModalOpen(false)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            
            {impersonateError && <div className="oa-alert">{impersonateError}</div>}

            <p style={{ fontSize: '13px', color: 'var(--oa-muted)', marginBottom: '16px' }}>
              To log in as this School Admin, please confirm your Organization Admin password. This action will be logged for security auditing.
            </p>

            <div className="oa-form-group">
              <label>Your Password</label>
              <input 
                type="password" 
                required 
                value={orgAdminPassword} 
                onChange={e => setOrgAdminPassword(e.target.value)} 
                placeholder="Enter your password to confirm"
              />
            </div>

            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setIsImpersonateModalOpen(false)}>Cancel</button>
              <button type="submit" className="oa-btn primary" disabled={isSubmitting}>
                {isSubmitting ? 'Verifying...' : 'Verify & Login'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================
// STYLES
// =========================================================
const css = `
  :root {
    --oa-bg: #f8fafc;
    --oa-surface: #ffffff;
    --oa-text: #0f172a;
    --oa-muted: #64748b;
    --oa-border: #e2e8f0;
    --oa-primary: #4f46e5;
  }
  .dark {
    --oa-bg: #0f172a;
    --oa-surface: #1e293b;
    --oa-text: #f8fafc;
    --oa-muted: #94a3b8;
    --oa-border: #334155;
  }
  * { box-sizing: border-box; }
  .oa-wrapper { display: flex; min-height: 100vh; background: var(--oa-bg); color: var(--oa-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  
  .oa-sidebar { width: 260px; background: var(--oa-surface); border-right: 1px solid var(--oa-border); display: flex; flex-direction: column; position: fixed; inset-y: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .oa-sidebar { position: static; transform: translateX(0); } }
  .oa-sidebar.open { transform: translateX(0); }
  .oa-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--oa-border); }
  .oa-logo { width: 40px; height: 40px; background: var(--oa-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .oa-brand h1 { font-size: 16px; font-weight: 700; margin: 0; }
  .oa-brand p { font-size: 12px; color: var(--oa-muted); margin: 0; }
  .oa-close-btn { display: none; background: none; border: none; color: var(--oa-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .oa-close-btn { display: block; } }
  
  .oa-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .oa-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--oa-muted); margin-bottom: 12px; padding-left: 12px; }
  .oa-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--oa-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .oa-nav-item:hover { background: var(--oa-bg); color: var(--oa-text); }
  .oa-nav-item.active { background: var(--oa-primary); color: #fff; }
  
  .oa-sidebar-bottom { padding: 20px; border-top: 1px solid var(--oa-border); }
  .oa-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .oa-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--oa-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .oa-user-mini p { font-size: 13px; font-weight: 600; margin: 0; }
  .oa-user-mini span { font-size: 11px; color: var(--oa-muted); }
  .oa-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--oa-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--oa-muted); cursor: pointer; }
  .oa-logout:hover { color: #ef4444; border-color: #ef4444; }

  .oa-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .oa-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--oa-surface); border-bottom: 1px solid var(--oa-border); }
  .oa-topbar-left { display: flex; align-items: center; gap: 16px; }
  .oa-menu-btn { display: block; background: none; border: none; color: var(--oa-text); cursor: pointer; }
  @media (min-width: 1024px) { .oa-menu-btn { display: none; } }
  .oa-page-title { font-size: 18px; font-weight: 700; margin: 0; }
  .oa-topbar-right { display: flex; align-items: center; gap: 16px; }
  .oa-icon-btn { background: none; border: none; color: var(--oa-muted); cursor: pointer; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
  .oa-icon-btn:hover { background: var(--oa-bg); }
  .oa-profile-pic { width: 36px; height: 36px; border-radius: 50%; background: var(--oa-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }

  .oa-content { padding: 24px; flex: 1; overflow-y: auto; }
  .oa-card { background: var(--oa-surface); border: 1px solid var(--oa-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .oa-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }

  .oa-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
  .kpi-card { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 0; }
  .kpi-icon { width: 48px; height: 48px; border-radius: 12px; background: #e0e7ff; color: var(--oa-primary); display: grid; place-items: center; }
  .dark .kpi-icon { background: #312e81; color: #a5b4fc; }
  .kpi-title { font-size: 13px; color: var(--oa-muted); margin: 0 0 4px 0; font-weight: 500; }
  .kpi-value { font-size: 24px; font-weight: 800; margin: 0; }

  .oa-chart-container { position: relative; width: 100%; height: 300px; }

  .oa-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 16px; }
  .oa-table-wrapper { overflow-x: auto; }
  .oa-table { width: 100%; border-collapse: collapse; text-align: left; }
  .oa-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--oa-muted); border-bottom: 2px solid var(--oa-border); text-transform: uppercase; }
  .oa-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--oa-border); }
  .oa-table tr:last-child td { border-bottom: none; }
  .oa-empty { text-align: center; padding: 40px !important; color: var(--oa-muted); font-size: 14px; }

  .oa-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .oa-badge.neutral { background: var(--oa-bg); color: var(--oa-text); border: 1px solid var(--oa-border); }
  
  .oa-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .oa-btn.primary { background: var(--oa-primary); color: #fff; }
  .oa-btn.primary:hover { background: #4338ca; }
  .oa-btn.secondary { background: var(--oa-bg); color: var(--oa-text); }
  .oa-btn.outline { background: transparent; border: 1px solid var(--oa-border); color: var(--oa-text); }
  .oa-btn.outline:hover { background: var(--oa-bg); }
  .oa-btn.small { padding: 6px 12px; font-size: 12px; }

  .oa-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .oa-modal { background: var(--oa-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; max-height: 90vh; overflow-y: auto; }
  .oa-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .oa-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; }
  .oa-section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--oa-primary); margin: 0 0 12px 0; border-bottom: 1px solid var(--oa-border); padding-bottom: 8px; }
  .oa-form-group { margin-bottom: 16px; }
  .oa-form-group label { display: block; font-size: 13px; font-weight: 600; color: var(--oa-muted); margin-bottom: 6px; }
  .oa-form-group input { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--oa-border); background: var(--oa-bg); color: var(--oa-text); font-size: 14px; outline: none; }
  .oa-form-group input:focus { border-color: var(--oa-primary); }
  .oa-form-note { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--oa-muted); background: var(--oa-bg); padding: 12px; border-radius: 8px; margin-bottom: 24px; }
  .oa-modal-footer { display: flex; justify-content: flex-end; gap: 12px; }
  .oa-alert { background: #fee2e2; color: #991b1b; padding: 12px; border-radius: 8px; font-size: 13px; margin-bottom: 16px; }
  
  .oa-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 40; }
`;