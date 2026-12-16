import { useState, useEffect } from 'react';
import {
  Building2, Users, Wallet, Megaphone, LayoutDashboard, Menu,
  X, Moon, Sun, LogOut, GraduationCap, ShieldCheck, Settings, Plus,
  Trophy, Key, Trash2, Upload, Send, Calendar, AlertCircle, BarChart3,
  Award, DollarSign, Receipt, ArrowDownRight, ArrowUpRight, Lock, User,
  Mail, RefreshCw, File, Image as ImageIcon, Pencil, ExternalLink,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { secureFetch } from '../../auth/authApi';
import AccountAvatar from '../../components/AccountAvatar';
import BrandLogo from '../../components/BrandLogo';
import useDashboardTheme from '../../hooks/useDashboardTheme';

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchNetworkStats = async () => {
  const res = await secureFetch('/api/org-admin/stats');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Unable to load organization statistics.');
  if (!Number.isFinite(data.totalSchools) || !Number.isFinite(data.totalStudents) || !Number.isFinite(data.totalStaff)) {
    throw new Error('The organization statistics response is invalid.');
  }
  return data;
};

const fetchSchools = async () => {
  const res = await secureFetch('/api/org-admin/schools');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Unable to load schools in your network.');
  if (!Array.isArray(data)) throw new Error('The school directory response is invalid.');
  return data;
};

const fetchAnnouncements = async () => {
  try {
    const res = await secureFetch('/api/org-admin/announcements');
    if (!res.ok) return { items: [], total: 0 };
    return await res.json();
  } catch { return { items: [], total: 0 }; }
};

const fetchFinanceOverview = async () => {
  try {
    const res = await secureFetch('/api/org-admin/finance/overview');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
};

const fetchPerformanceOverview = async () => {
  try {
    const res = await secureFetch('/api/org-admin/performance');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
};

// =========================================================
// UTILS
// =========================================================
const fmtDate = (v) => v ? new Date(v).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtDateTime = (v) => v ? new Date(v).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtMoney = (n) => `KES ${Number(n || 0).toLocaleString()}`;
const fmtBytes = (b) => {
  if (!b) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
};

const emptySchoolEditForm = {
  name: '',
  code: '',
  address: '',
  phone: '',
  logo: '',
  emailDomain: '',
  adminName: '',
  adminEmail: '',
  settings: {
    academicYear: '',
    currentTerm: '',
    termStartDate: '',
    termEndDate: '',
    timezone: 'Africa/Nairobi',
  },
};

const isImage = (mimeType) => typeof mimeType === 'string' && mimeType.startsWith('image/');

// =========================================================
// MODULE-LEVEL COMPONENTS
// =========================================================
const KPICard = ({ icon: Icon, title, value, note, accent = 'indigo' }) => (
  <div className={`oa-kpi oa-kpi-${accent}`}>
    <div className="oa-kpi-icon"><Icon size={22} /></div>
    <div className="oa-kpi-body">
      <p className="oa-kpi-title">{title}</p>
      <h3 className="oa-kpi-value">{value}</h3>
      {note && <p className="oa-kpi-note">{note}</p>}
    </div>
  </div>
);

const EmptyState = ({ icon: Icon, title, message }) => (
  <div className="oa-empty-state">
    <div className="oa-empty-icon"><Icon size={32} /></div>
    <h4>{title}</h4>
    <p>{message}</p>
  </div>
);

const SectionHeader = ({ icon: Icon, title, subtitle, action }) => (
  <div className="oa-section-head">
    <div className="oa-section-head-left">
      <div className="oa-section-icon"><Icon size={16} /></div>
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </div>
    {action}
  </div>
);

// =========================================================
// MAIN COMPONENT
// =========================================================
export default function OrgAdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, toggleTheme] = useDashboardTheme();

  // Core data
  const [stats, setStats] = useState({ totalSchools: 0, totalStudents: 0, totalStaff: 0, revenue: 'KES 0' });
  const [schools, setSchools] = useState([]);
  const [dataLoadError, setDataLoadError] = useState('');

  // Announcements
  const [announcements, setAnnouncements] = useState({ items: [], total: 0 });
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);
  const [isCreateAnnOpen, setIsCreateAnnOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState(null); // null = create, object = edit
  const [annForm, setAnnForm] = useState({ title: '', content: '', priority: 'normal', targetSchools: [], attachments: [] });
  const [annError, setAnnError] = useState('');
  const [annSubmitting, setAnnSubmitting] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  // Finance / Performance
  const [finance, setFinance] = useState(null);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [performance, setPerformance] = useState(null);
  const [performanceLoading, setPerformanceLoading] = useState(false);

  // School creation
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ schoolName: '', schoolCode: '', adminName: '', adminEmail: '' });
  const [createError, setCreateError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // School editing and credential recovery
  const [editingSchool, setEditingSchool] = useState(null);
  const [schoolEditForm, setSchoolEditForm] = useState(emptySchoolEditForm);
  const [schoolEditError, setSchoolEditError] = useState('');
  const [schoolSaving, setSchoolSaving] = useState(false);
  const [confirmCodeChange, setConfirmCodeChange] = useState(false);
  const [credentialBusy, setCredentialBusy] = useState('');
  const [credentialResult, setCredentialResult] = useState(null);

  // Impersonation
  const [isImpersonateModalOpen, setIsImpersonateModalOpen] = useState(false);
  const [impersonateSchoolId, setImpersonateSchoolId] = useState(null);
  const [orgAdminPassword, setOrgAdminPassword] = useState('');
  const [impersonateError, setImpersonateError] = useState('');

  // Change password
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', new: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  const loadData = async () => {
    const [statsResult, schoolsResult] = await Promise.allSettled([
      fetchNetworkStats(),
      fetchSchools(),
    ]);
    const errors = [];
    if (statsResult.status === 'fulfilled') setStats(statsResult.value);
    else errors.push(statsResult.reason?.message || 'Unable to load organization statistics.');
    if (schoolsResult.status === 'fulfilled') setSchools(schoolsResult.value);
    else errors.push(schoolsResult.reason?.message || 'Unable to load the school directory.');
    setDataLoadError(errors.join(' '));
  };

  useEffect(() => { void Promise.resolve().then(loadData); }, []);

  useEffect(() => {
    if (activeTab === 'announcements') {
      void Promise.resolve().then(() => {
        setAnnouncementsLoading(true);
        return fetchAnnouncements().then((d) => { setAnnouncements(d); setAnnouncementsLoading(false); });
      });
    }
    if (activeTab === 'finance') {
      void Promise.resolve().then(() => {
        setFinanceLoading(true);
        return fetchFinanceOverview().then((d) => { setFinance(d); setFinanceLoading(false); });
      });
    }
    if (activeTab === 'performance') {
      void Promise.resolve().then(() => {
        setPerformanceLoading(true);
        return fetchPerformanceOverview().then((d) => { setPerformance(d); setPerformanceLoading(false); });
      });
    }
  }, [activeTab]);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  /* ===== School creation ===== */
  const handleCreateSchool = async (e) => {
    e.preventDefault();
    setCreateError('');
    setIsSubmitting(true);
    try {
      const res = await secureFetch('/api/org-admin/schools', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to create school.');
      setIsCreateModalOpen(false);
      setCreateForm({ schoolName: '', schoolCode: '', adminName: '', adminEmail: '' });
      loadData();
      alert('School created. Credentials have been emailed to the School Admin.');
    } catch (err) { setCreateError(err.message); }
    finally { setIsSubmitting(false); }
  };

  const openSchoolEditor = (school) => {
    setEditingSchool(school);
    setSchoolEditForm({
      ...emptySchoolEditForm,
      name: school.name || '',
      code: school.code || '',
      address: school.address || '',
      phone: school.phone || '',
      logo: school.logo || '',
      emailDomain: school.emailDomain || '',
      adminName: school.admin?.name || '',
      adminEmail: school.admin?.email || '',
      settings: { ...emptySchoolEditForm.settings, ...(school.settings || {}) },
    });
    setConfirmCodeChange(false);
    setSchoolEditError('');
  };

  const updateSchoolEdit = (field, value) => {
    setSchoolEditForm((current) => ({ ...current, [field]: value }));
  };

  const updateSchoolSetting = (field, value) => {
    setSchoolEditForm((current) => ({
      ...current,
      settings: { ...current.settings, [field]: value },
    }));
  };

  const handleUpdateSchool = async (event) => {
    event.preventDefault();
    if (!editingSchool) return;
    const codeChanged = schoolEditForm.code.trim().toUpperCase() !== editingSchool.code;
    if (codeChanged && !confirmCodeChange) {
      setSchoolEditError('Confirm the school code change before saving.');
      return;
    }
    setSchoolSaving(true);
    setSchoolEditError('');
    try {
      const payload = {
        ...schoolEditForm,
        code: schoolEditForm.code.trim().toUpperCase(),
        confirmCodeChange: codeChanged,
      };
      if (!editingSchool.admin) {
        delete payload.adminName;
        delete payload.adminEmail;
      }
      const response = await secureFetch(`/api/org-admin/schools/${editingSchool.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to update the school.');
      setEditingSchool(null);
      setConfirmCodeChange(false);
      await loadData();
      alert('School details updated.');
    } catch (error) {
      setSchoolEditError(error.message || 'Unable to update the school.');
    } finally {
      setSchoolSaving(false);
    }
  };

  const handleResendCredentials = async (school) => {
    if (!school.admin) {
      alert('This school does not have a school administrator account.');
      return;
    }
    if (!window.confirm(`Re-issue credentials for ${school.admin.email || school.name}?`)) return;
    setCredentialBusy(school.id);
    setSchoolEditError('');
    try {
      const response = await secureFetch(`/api/org-admin/schools/${school.id}/resend-credentials`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && !data.credentials) throw new Error(data.message || 'Unable to re-issue credentials.');
      setCredentialResult({
        schoolName: school.name,
        ...data,
      });
      await loadData();
    } catch (error) {
      setSchoolEditError(error.message || 'Unable to re-issue credentials.');
      if (editingSchool) alert(error.message || 'Unable to re-issue credentials.');
    } finally {
      setCredentialBusy('');
    }
  };

  const copyCredentials = async () => {
    if (!credentialResult?.credentials) return;
    const text = `Login: ${credentialResult.credentials.loginEmail}\nPassword: ${credentialResult.credentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      alert('Clipboard access was blocked. Select and copy the credentials manually.');
    }
  };

  /* ===== Impersonation ===== */
  const handleImpersonate = async (e) => {
    e.preventDefault();
    setImpersonateError('');
    setIsSubmitting(true);
    try {
      const res = await secureFetch(`/api/org-admin/impersonate/${impersonateSchoolId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgAdminPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Impersonation failed.');
      localStorage.setItem('original_org_token', localStorage.getItem('auth_token'));
      localStorage.setItem('original_org_user', localStorage.getItem('user_data'));
      localStorage.setItem('auth_token', data.token);
      localStorage.setItem('user_data', JSON.stringify(data.user));
      window.location.href = '/sch-admin/dashboard';
    } catch (err) { setImpersonateError(err.message); }
    finally { setIsSubmitting(false); }
  };

  /* ===== Announcement modal open/close ===== */
  const resetAnnForm = () => {
    setAnnForm({ title: '', content: '', priority: 'normal', targetSchools: [], attachments: [] });
    setAnnError('');
    setEditingAnn(null);
  };

  const openCreateAnnouncement = () => {
    resetAnnForm();
    setIsCreateAnnOpen(true);
  };

  const openEditAnnouncement = (ann) => {
    setAnnError('');
    setEditingAnn(ann);
    setAnnForm({
      title: ann.title || '',
      content: ann.content || '',
      priority: ann.priority || 'normal',
      targetSchools: (ann.targetSchools || []).map((s) => (typeof s === 'string' ? s : s._id)),
      attachments: Array.isArray(ann.attachments) ? ann.attachments.map((a) => ({ ...a })) : [],
    });
    setIsCreateAnnOpen(true);
  };

  const closeAnnouncementModal = () => {
    setIsCreateAnnOpen(false);
    setEditingAnn(null);
    setAnnError('');
  };

  /* ===== School picker ===== */
  const toggleSchool = (schoolId) => {
    setAnnForm((f) => {
      const has = f.targetSchools.includes(schoolId);
      return {
        ...f,
        targetSchools: has ? f.targetSchools.filter((id) => id !== schoolId) : [...f.targetSchools, schoolId],
      };
    });
  };
  const toggleAllSchools = () => {
    setAnnForm((f) => ({
      ...f,
      targetSchools: f.targetSchools.length === schools.length ? [] : schools.map((s) => s.id),
    }));
  };

  /* ===== Attachment upload ===== */
  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAttachment(true);
    setAnnError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('context', 'OTHER');
      const res = await secureFetch('/api/upload', { method: 'POST', body: fd });

      if (res.status === 404) {
        throw new Error(
          'Upload endpoint returned 404. Check that the backend is running and that /api/upload is mounted.'
        );
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Upload failed (HTTP ${res.status}).`);

      setAnnForm((f) => ({
        ...f,
        attachments: [...f.attachments, {
          url: data.file.url,
          fileName: data.file.originalName,
          mimeType: data.file.mimeType,
          size: data.file.size,
        }],
      }));
    } catch (err) {
      setAnnError(err.message || 'Failed to upload attachment.');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const removeAttachment = (idx) => {
    setAnnForm((f) => ({ ...f, attachments: f.attachments.filter((_, i) => i !== idx) }));
  };

  /* ===== Create or update announcement ===== */
  const handleCreateOrUpdateAnnouncement = async (e) => {
    e.preventDefault();
    setAnnError('');
    if (!annForm.title.trim() || !annForm.content.trim()) {
      return setAnnError('Title and content are required.');
    }
    setAnnSubmitting(true);
    try {
      const isEdit = Boolean(editingAnn);
      const url = isEdit
        ? `/api/org-admin/announcements/${editingAnn._id}`
        : '/api/org-admin/announcements';
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(annForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Failed to ${isEdit ? 'update' : 'post'}.`);

      closeAnnouncementModal();
      const d = await fetchAnnouncements();
      setAnnouncements(d);
    } catch (err) { setAnnError(err.message); }
    finally { setAnnSubmitting(false); }
  };

  const handleDeleteAnnouncement = async (id) => {
    if (!window.confirm('Delete this announcement permanently?')) return;
    try {
      const res = await secureFetch(`/api/org-admin/announcements/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        return alert(data.message || 'Failed to delete.');
      }
      const d = await fetchAnnouncements();
      setAnnouncements(d);
    } catch { alert('Failed to delete.'); }
  };

  /* ===== Change password ===== */
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');
    const { current, new: newPw, confirm } = passwordForm;
    if (!current || newPw.length < 8 || newPw !== confirm) {
      return setPasswordError('Enter current password and matching new password (8+ chars).');
    }
    try {
      const res = await secureFetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: newPw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Password change failed.');
      alert('Password changed. Please log in again.');
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      window.location.href = '/login';
    } catch (err) { setPasswordError(err.message); }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'schools', label: 'Schools', icon: Building2 },
    { id: 'performance', label: 'Performance', icon: Trophy },
    { id: 'finance', label: 'Finance', icon: Wallet },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const chartData = schools.length > 0
    ? schools.map((s) => ({ name: s.code || s.name, students: s.students }))
    : [];

  return (
    <div className="oa-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="oa-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* SIDEBAR */}
      <aside className={`oa-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="oa-brand">
          <BrandLogo label="Organization Admin" />
          <button className="oa-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="oa-nav">
          <p className="oa-nav-label">Navigation</p>
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`oa-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="oa-sidebar-bottom">
          <div className="oa-user-mini">
            <AccountAvatar user={user} className="oa-avatar" />
            <div className="oa-user-info">
              <p>{user.name || 'Org Admin'}</p>
              <span>{user.email}</span>
            </div>
          </div>
          <button className="oa-logout" onClick={handleLogout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <main className="oa-main">
        <header className="oa-topbar">
          <div className="oa-topbar-left">
            <button className="oa-menu-btn" onClick={() => setIsSidebarOpen(true)} data-tour-menu-toggle><Menu size={24} /></button>
            <div>
              <div className="oa-eyebrow">ORGANIZATION</div>
              <h2 className="oa-page-title">{navItems.find((n) => n.id === activeTab)?.label}</h2>
            </div>
          </div>
          <div className="oa-topbar-right">
            <button className="oa-icon-btn" onClick={toggleTheme} title="Toggle theme">
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="oa-icon-btn" onClick={() => setPasswordModalOpen(true)} title="Change password">
              <Key size={20} />
            </button>
            <div className="oa-profile-pic">{user.name?.charAt(0) || 'O'}</div>
          </div>
        </header>

        <div className="oa-content">
          {dataLoadError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 16,
                padding: '12px 16px',
                border: '1px solid #ef4444',
                borderRadius: 10,
                color: 'var(--oa-text)',
                background: 'rgba(239,68,68,0.08)',
              }}
            >
              <span>{dataLoadError}</span>
              <button type="button" className="oa-btn outline small" onClick={() => void loadData()}>Retry</button>
            </div>
          )}
          {/* ============ OVERVIEW ============ */}
          {activeTab === 'overview' && (
            <div className="oa-tab-content">
              <div className="oa-kpi-grid">
                <KPICard icon={Building2} title="Total Schools" value={stats.totalSchools} note="In your network" accent="indigo" />
                <KPICard icon={GraduationCap} title="Network Students" value={stats.totalStudents} note="Across all schools" accent="sky" />
                <KPICard icon={Users} title="Total Staff" value={stats.totalStaff} note="All roles" accent="emerald" />
                <KPICard icon={Wallet} title="Network Revenue" value={stats.revenue} note="Term to date" accent="amber" />
              </div>

              <section className="oa-card">
                <SectionHeader icon={BarChart3} title="Enrollment by School" subtitle="Student distribution across your network" />
                {chartData.length === 0 ? (
                  <EmptyState
                    icon={Building2}
                    title={dataLoadError ? 'School data unavailable' : 'No schools yet'}
                    message={dataLoadError ? 'Retry loading the school directory to see enrollment data.' : 'Create your first school to see enrollment data.'}
                  />
                ) : (
                  <div className="oa-chart-container">
                    <ResponsiveContainer width="100%" height={320}>
                      <BarChart data={chartData} barCategoryGap={24}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--oa-border)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--oa-muted)' }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--oa-muted)' }} allowDecimals={false} />
                        <RechartsTooltip cursor={{ fill: 'rgba(99,102,241,0.06)' }} contentStyle={{ borderRadius: 10, border: '1px solid var(--oa-border)', background: 'var(--oa-surface)' }} />
                        <Bar dataKey="students" fill="#6366f1" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============ SCHOOLS ============ */}
          {activeTab === 'schools' && (
            <section className="oa-card">
              <SectionHeader
                icon={Building2}
                title="Schools Directory"
                subtitle={`${schools.length} ${schools.length === 1 ? 'school' : 'schools'} in your network`}
                action={<button className="oa-btn primary" onClick={() => setIsCreateModalOpen(true)}><Plus size={16} /> Create School</button>}
              />

              {schools.length === 0 && dataLoadError ? (
                <EmptyState icon={AlertCircle} title="School data unavailable" message="The directory could not be loaded. Use Retry above to try again." />
              ) : schools.length === 0 ? (
                <EmptyState icon={Building2} title="No schools yet" message="Create your first school to get started." />
              ) : (
                <div className="oa-table-wrapper">
                  <table className="oa-table">
                    <thead>
                      <tr><th>School</th><th>Code</th><th>Students</th><th>Staff</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                    </thead>
                    <tbody>
                      {schools.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <div className="oa-school-cell">
                              <div className="oa-school-mark">{s.name.charAt(0).toUpperCase()}</div>
                              <div>
                                <b>{s.name}</b>
                                {s.address && <span className="oa-muted-text">{s.address}</span>}
                              </div>
                            </div>
                          </td>
                          <td><span className="oa-badge neutral">{s.code}</span></td>
                          <td>{s.students}</td>
                          <td>{s.staff}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div className="oa-school-actions">
                              <button className="oa-btn outline small" onClick={() => openSchoolEditor(s)}>
                                <Pencil size={14} /> Edit
                              </button>
                              <button
                                className="oa-btn outline small"
                                disabled={!s.admin || credentialBusy === s.id}
                                onClick={() => void handleResendCredentials(s)}
                              >
                                <RefreshCw size={14} /> {credentialBusy === s.id ? 'Sending…' : 'Resend credentials'}
                              </button>
                              <button
                                className="oa-btn outline small"
                                onClick={() => { setImpersonateSchoolId(s.id); setIsImpersonateModalOpen(true); }}
                              >
                                <ShieldCheck size={14} /> Login as Admin
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* ============ PERFORMANCE ============ */}
          {activeTab === 'performance' && (
            <>
              {performanceLoading ? (
                <div className="oa-loading"><div className="oa-spinner" />Loading performance data…</div>
              ) : !performance ? (
                <EmptyState icon={Trophy} title="Performance data unavailable" message="No exam results have been recorded across your network yet." />
              ) : (
                <>
                  <section className="oa-card">
                    <SectionHeader icon={Award} title="Top Students (Network-wide)" subtitle="Ranked by average percentage across all published exams" />
                    {performance.topStudents.length === 0 ? (
                      <EmptyState icon={Award} title="No rankings yet" message="Once exams are graded across your schools, top students will appear here." />
                    ) : (
                      <div className="oa-rank-list">
                        {performance.topStudents.map((s, i) => (
                          <div key={s.studentId} className={`oa-rank-row ${i < 3 ? 'top' : ''}`}>
                            <div className={`oa-rank-badge rank-${Math.min(i + 1, 4)}`}>{i + 1}</div>
                            <div className="oa-rank-main">
                              <b>{s.name}</b>
                              <span>{s.schoolName} · {s.examsCount} exam{s.examsCount !== 1 ? 's' : ''}</span>
                            </div>
                            <div className="oa-rank-progress">
                              <div className="oa-progress-track"><div className="oa-progress-fill" style={{ width: `${s.averagePercentage}%` }} /></div>
                              <span className="oa-rank-pct">{s.averagePercentage}%</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="oa-card">
                    <SectionHeader icon={Building2} title="Top Schools" subtitle="Ranked by average student performance" />
                    {performance.topSchools.length === 0 ? (
                      <EmptyState icon={Building2} title="No school rankings" message="School rankings appear once graded exams exist." />
                    ) : (
                      <div className="oa-rank-list">
                        {performance.topSchools.map((s, i) => (
                          <div key={s.schoolId} className={`oa-rank-row ${i < 3 ? 'top' : ''}`}>
                            <div className={`oa-rank-badge rank-${Math.min(i + 1, 4)}`}>{i + 1}</div>
                            <div className="oa-rank-main">
                              <b>{s.name}</b>
                              <span>{s.code} · {s.resultsCount} results</span>
                            </div>
                            <div className="oa-rank-progress">
                              <div className="oa-progress-track"><div className="oa-progress-fill" style={{ width: `${s.averagePercentage}%` }} /></div>
                              <span className="oa-rank-pct">{s.averagePercentage}%</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="oa-card">
                    <SectionHeader icon={Calendar} title="Recent Exams" subtitle="Across the entire network" />
                    {performance.recentExams.length === 0 ? (
                      <EmptyState icon={Calendar} title="No exams" message="No exams have been scheduled yet." />
                    ) : (
                      <div className="oa-table-wrapper">
                        <table className="oa-table">
                          <thead><tr><th>Exam</th><th>Subject</th><th>School</th><th>Date</th><th>Status</th></tr></thead>
                          <tbody>
                            {performance.recentExams.map((e) => (
                              <tr key={e._id}>
                                <td><b>{e.title}</b></td>
                                <td>{e.subject}</td>
                                <td>{e.schoolName}</td>
                                <td>{fmtDate(e.date)}</td>
                                <td><span className={`oa-badge ${e.status === 'Published' ? 'success' : 'neutral'}`}>{e.status}</span></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}

          {/* ============ FINANCE ============ */}
          {activeTab === 'finance' && (
            <>
              {financeLoading ? (
                <div className="oa-loading"><div className="oa-spinner" />Loading finance data…</div>
              ) : !finance ? (
                <EmptyState icon={Wallet} title="Finance data unavailable" message="Could not load finance overview. Try refreshing." />
              ) : (
                <>
                  <div className="oa-kpi-grid">
                    <KPICard icon={ArrowUpRight} title="Total Collected" value={fmtMoney(finance.totalCollected)} note="Fee payments" accent="emerald" />
                    <KPICard icon={ArrowDownRight} title="Total Expenses" value={fmtMoney(finance.totalExpenses)} note="Expenses & payroll" accent="rose" />
                    <KPICard icon={DollarSign} title="Net Income" value={fmtMoney(finance.netIncome)} note="Collected − Expenses" accent={finance.netIncome >= 0 ? 'indigo' : 'rose'} />
                    <KPICard icon={Receipt} title="Recent Transactions" value={finance.recent.length} note="Latest activity" accent="sky" />
                  </div>

                  <section className="oa-card">
                    <SectionHeader icon={Building2} title="Per-School Breakdown" subtitle="Collected vs Expenses" />
                    {finance.bySchool.length === 0 ? (
                      <EmptyState icon={Building2} title="No schools" message="Create schools to see per-school finance." />
                    ) : (
                      <div className="oa-chart-container">
                        <ResponsiveContainer width="100%" height={320}>
                          <BarChart data={finance.bySchool} barCategoryGap={20}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--oa-border)" />
                            <XAxis dataKey="schoolCode" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--oa-muted)' }} />
                            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--oa-muted)' }} />
                            <RechartsTooltip cursor={{ fill: 'rgba(99,102,241,0.06)' }} contentStyle={{ borderRadius: 10, border: '1px solid var(--oa-border)', background: 'var(--oa-surface)' }} formatter={(v) => fmtMoney(v)} />
                            <Legend wrapperStyle={{ fontSize: 12 }} />
                            <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[6, 6, 0, 0]} />
                            <Bar dataKey="expenses" name="Expenses" fill="#ef4444" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </section>

                  <section className="oa-card">
                    <SectionHeader icon={Receipt} title="Recent Transactions" subtitle="Across all schools" />
                    {finance.recent.length === 0 ? (
                      <EmptyState icon={Receipt} title="No transactions" message="No finance activity has been recorded yet." />
                    ) : (
                      <div className="oa-table-wrapper">
                        <table className="oa-table">
                          <thead><tr><th>Date</th><th>School</th><th>Type</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
                          <tbody>
                            {finance.recent.map((t) => (
                              <tr key={t.id}>
                                <td>{fmtDate(t.date)}</td>
                                <td>{t.schoolName}</td>
                                <td><span className={`oa-badge ${t.type === 'Fee' ? 'success' : 'danger'}`}>{t.type}</span></td>
                                <td className="oa-muted-text">{t.description}</td>
                                <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(t.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}

          {/* ============ ANNOUNCEMENTS ============ */}
          {activeTab === 'announcements' && (
            <section className="oa-card">
              <SectionHeader
                icon={Megaphone}
                title="Announcements"
                subtitle={`${announcements.total} total`}
                action={<button className="oa-btn primary" onClick={openCreateAnnouncement}><Plus size={16} /> New Announcement</button>}
              />

              {announcementsLoading ? (
                <div className="oa-loading"><div className="oa-spinner" />Loading announcements…</div>
              ) : announcements.items.length === 0 ? (
                <EmptyState icon={Megaphone} title="No announcements yet" message="Post your first announcement to your network." />
              ) : (
                <div className="oa-ann-grid">
                  {announcements.items.map((a) => {
                    const priority = a.priority || 'normal';
                    return (
                      <AnnouncementCard
                        key={a._id}
                        announcement={a}
                        priority={priority}
                        onEdit={() => openEditAnnouncement(a)}
                        onDelete={() => handleDeleteAnnouncement(a._id)}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============ SETTINGS ============ */}
          {activeTab === 'settings' && (
            <div className="oa-tab-content">
              <section className="oa-card">
                <SectionHeader icon={User} title="Organization Profile" subtitle="Your admin account" />
                <div className="oa-info-grid">
                  <div className="oa-info-row"><span className="oa-info-label"><User size={14} /> Name</span><span className="oa-info-value">{user.name || '—'}</span></div>
                  <div className="oa-info-row"><span className="oa-info-label"><Mail size={14} /> Email</span><span className="oa-info-value">{user.email || '—'}</span></div>
                  <div className="oa-info-row"><span className="oa-info-label"><ShieldCheck size={14} /> Role</span><span className="oa-info-value">{user.role || 'org-admin'}</span></div>
                  <div className="oa-info-row"><span className="oa-info-label"><Building2 size={14} /> Schools</span><span className="oa-info-value">{stats.totalSchools}</span></div>
                </div>
              </section>

              <section className="oa-card">
                <SectionHeader icon={Lock} title="Security" subtitle="Manage your account security" />
                <div className="oa-action-list">
                  <button className="oa-btn primary" onClick={() => setPasswordModalOpen(true)}><Key size={16} /> Change Password</button>
                  <button className="oa-btn outline" onClick={handleLogout}><LogOut size={16} /> Sign Out Everywhere</button>
                </div>
              </section>

              <section className="oa-card">
                <SectionHeader icon={Settings} title="System Information" subtitle="Platform details" />
                <div className="oa-info-grid">
                  <div className="oa-info-row"><span className="oa-info-label">Platform</span><span className="oa-info-value">SomeshaKakuma</span></div>
                  <div className="oa-info-row"><span className="oa-info-label">Version</span><span className="oa-info-value">1.0.0</span></div>
                  <div className="oa-info-row"><span className="oa-info-label">Support</span><span className="oa-info-value">support@someshakakuma.app</span></div>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      {/* ============ CREATE SCHOOL MODAL ============ */}
      {isCreateModalOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal" onSubmit={handleCreateSchool}>
            <div className="oa-modal-header">
              <div><div className="oa-eyebrow">NEW INSTITUTION</div><h2>Create School</h2></div>
              <button type="button" onClick={() => setIsCreateModalOpen(false)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            {createError && <div className="oa-alert"><AlertCircle size={14} /> {createError}</div>}
            <div className="oa-form-section-label">School Details</div>
            <div className="oa-form-group"><label>School Name</label><input type="text" required value={createForm.schoolName} onChange={(e) => setCreateForm({ ...createForm, schoolName: e.target.value })} placeholder="Kakuma Secondary" /></div>
            <div className="oa-form-group"><label>School Code</label><input type="text" required value={createForm.schoolCode} onChange={(e) => setCreateForm({ ...createForm, schoolCode: e.target.value.toUpperCase() })} placeholder="KAK-001" /></div>
            <div className="oa-form-section-label" style={{ marginTop: 20 }}>School Admin</div>
            <div className="oa-form-group"><label>Admin Full Name</label><input type="text" required value={createForm.adminName} onChange={(e) => setCreateForm({ ...createForm, adminName: e.target.value })} placeholder="John Doe" /></div>
            <div className="oa-form-group"><label>Admin Email</label><input type="email" required value={createForm.adminEmail} onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })} placeholder="principal@school.ac.ke" /></div>
            <p className="oa-form-note"><Key size={14} /> A secure password will be auto-generated and emailed to the School Admin.</p>
            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setIsCreateModalOpen(false)}>Cancel</button>
              <button type="submit" className="oa-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create & Email Admin'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ============ EDIT SCHOOL MODAL ============ */}
      {editingSchool && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal oa-modal-lg" onSubmit={handleUpdateSchool}>
            <div className="oa-modal-header">
              <div><div className="oa-eyebrow">SCHOOL MANAGEMENT</div><h2>Edit {editingSchool.name}</h2></div>
              <button type="button" onClick={() => setEditingSchool(null)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            {schoolEditError && <div className="oa-alert"><AlertCircle size={14} /> {schoolEditError}</div>}
            <div className="oa-form-section-label">School Details</div>
            <div className="oa-form-grid">
              <div className="oa-form-group"><label>School name</label><input required maxLength={120} value={schoolEditForm.name} onChange={(event) => updateSchoolEdit('name', event.target.value)} /></div>
              <div className="oa-form-group"><label>School code</label><input required maxLength={40} value={schoolEditForm.code} onChange={(event) => updateSchoolEdit('code', event.target.value.toUpperCase())} /></div>
              <div className="oa-form-group oa-form-wide"><label>Address</label><textarea rows={2} maxLength={500} value={schoolEditForm.address} onChange={(event) => updateSchoolEdit('address', event.target.value)} /></div>
              <div className="oa-form-group"><label>Contact phone</label><input maxLength={40} value={schoolEditForm.phone} onChange={(event) => updateSchoolEdit('phone', event.target.value)} /></div>
              <div className="oa-form-group"><label>Student email domain</label><input maxLength={120} value={schoolEditForm.emailDomain} onChange={(event) => updateSchoolEdit('emailDomain', event.target.value)} placeholder="school.example" /></div>
              <div className="oa-form-group oa-form-wide"><label>Logo URL</label><input type="url" maxLength={2048} value={schoolEditForm.logo} onChange={(event) => updateSchoolEdit('logo', event.target.value)} placeholder="https://…" /></div>
            </div>
            {schoolEditForm.code.trim().toUpperCase() !== editingSchool.code && (
              <label className="oa-confirm-checkbox">
                <input type="checkbox" checked={confirmCodeChange} onChange={(event) => setConfirmCodeChange(event.target.checked)} />
                <span>I confirm that changing this code may affect external references and future generated student usernames.</span>
              </label>
            )}
            <div className="oa-form-section-label">School Administrator</div>
            <div className="oa-form-grid">
              <div className="oa-form-group"><label>Administrator name</label><input maxLength={120} disabled={!editingSchool.admin} value={schoolEditForm.adminName} onChange={(event) => updateSchoolEdit('adminName', event.target.value)} /></div>
              <div className="oa-form-group"><label>Administrator email</label><input type="email" maxLength={254} disabled={!editingSchool.admin} value={schoolEditForm.adminEmail} onChange={(event) => updateSchoolEdit('adminEmail', event.target.value)} /></div>
            </div>
            <p className="oa-form-note"><Key size={14} /> Changing the administrator email does not reset the password. Use Resend credentials to issue a new password.</p>
            <div className="oa-form-section-label">Academic Calendar</div>
            <div className="oa-form-grid">
              <div className="oa-form-group"><label>Academic year</label><input maxLength={20} value={schoolEditForm.settings.academicYear} onChange={(event) => updateSchoolSetting('academicYear', event.target.value)} placeholder="2026 or 2026-2027" /></div>
              <div className="oa-form-group"><label>Current term</label><select value={schoolEditForm.settings.currentTerm} onChange={(event) => updateSchoolSetting('currentTerm', event.target.value)}><option value="">Not set</option><option value="term1">Term 1</option><option value="term2">Term 2</option><option value="term3">Term 3</option></select></div>
              <div className="oa-form-group"><label>Term start date</label><input type="date" value={schoolEditForm.settings.termStartDate} onChange={(event) => updateSchoolSetting('termStartDate', event.target.value)} /></div>
              <div className="oa-form-group"><label>Term end date</label><input type="date" value={schoolEditForm.settings.termEndDate} onChange={(event) => updateSchoolSetting('termEndDate', event.target.value)} /></div>
              <div className="oa-form-group oa-form-wide"><label>Timezone</label><input maxLength={64} value={schoolEditForm.settings.timezone} onChange={(event) => updateSchoolSetting('timezone', event.target.value)} /></div>
            </div>
            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => void handleResendCredentials(editingSchool)} disabled={!editingSchool.admin || credentialBusy === editingSchool.id}>
                <RefreshCw size={15} /> {credentialBusy === editingSchool.id ? 'Re-issuing…' : 'Resend credentials'}
              </button>
              <div>
                <button type="button" className="oa-btn secondary" onClick={() => setEditingSchool(null)}>Cancel</button>
                <button type="submit" className="oa-btn primary" disabled={schoolSaving}>{schoolSaving ? 'Saving…' : 'Save changes'}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ============ CREDENTIAL RESULT MODAL ============ */}
      {credentialResult?.credentials && (
        <div className="oa-modal-backdrop">
          <div className="oa-modal">
            <div className="oa-modal-header">
              <div><div className="oa-eyebrow">CREDENTIALS RE-ISSUED</div><h2>{credentialResult.schoolName}</h2></div>
              <button type="button" onClick={() => setCredentialResult(null)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            <div className={`oa-credential-status ${credentialResult.delivery?.status === 'failed' ? 'failed' : ''}`}>
              {credentialResult.delivery?.status === 'failed' ? 'The password was reset, but email delivery failed.' : 'The new credentials were sent successfully.'}
            </div>
            <div className="oa-credential-box">
              <div><span>Login</span><strong>{credentialResult.credentials.loginEmail}</strong></div>
              <div><span>Password</span><strong>{credentialResult.credentials.password}</strong></div>
            </div>
            <p className="oa-form-note"><AlertCircle size={14} /> Copy these credentials now. The password is shown once and cannot be retrieved later.</p>
            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setCredentialResult(null)}>Close</button>
              <button type="button" className="oa-btn primary" onClick={() => void copyCredentials()}>Copy credentials</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ IMPERSONATE MODAL ============ */}
      {isImpersonateModalOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal" onSubmit={handleImpersonate}>
            <div className="oa-modal-header">
              <div><div className="oa-eyebrow">SECURE ACCESS</div><h2>Impersonate School Admin</h2></div>
              <button type="button" onClick={() => setIsImpersonateModalOpen(false)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            {impersonateError && <div className="oa-alert"><AlertCircle size={14} /> {impersonateError}</div>}
            <p className="oa-modal-desc">
              Confirm your Organization Admin password to log in as the School Admin of
              <b> {schools.find((s) => s.id === impersonateSchoolId)?.name || 'this school'}</b>.
              This action is logged for security auditing.
            </p>
            <div className="oa-form-group"><label>Your Password</label><input type="password" required value={orgAdminPassword} onChange={(e) => setOrgAdminPassword(e.target.value)} placeholder="Enter your password" autoFocus /></div>
            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setIsImpersonateModalOpen(false)}>Cancel</button>
              <button type="submit" className="oa-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Verifying…' : 'Verify & Login'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ============ CREATE / EDIT ANNOUNCEMENT MODAL ============ */}
      {isCreateAnnOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal oa-modal-lg" onSubmit={handleCreateOrUpdateAnnouncement}>
            <div className="oa-modal-header">
              <div>
                <div className="oa-eyebrow">{editingAnn ? 'EDIT POST' : 'NEW POST'}</div>
                <h2>{editingAnn ? 'Edit Announcement' : 'Create Announcement'}</h2>
              </div>
              <button type="button" onClick={closeAnnouncementModal} className="oa-icon-btn"><X size={20} /></button>
            </div>

            {annError && <div className="oa-alert"><AlertCircle size={14} /> {annError}</div>}

            <div className="oa-form-group">
              <label>Title</label>
              <input type="text" required value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} placeholder="Brief headline" maxLength={200} />
            </div>

            <div className="oa-form-group">
              <label>Content</label>
              <textarea required value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} placeholder="Write your announcement..." rows={5} maxLength={5000} />
            </div>

            <div className="oa-form-group">
              <label>Priority</label>
              <div className="oa-priority-group">
                {['normal', 'high', 'urgent'].map((p) => (
                  <button type="button" key={p} className={`oa-priority-btn ${annForm.priority === p ? 'active' : ''} ${p}`} onClick={() => setAnnForm({ ...annForm, priority: p })}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="oa-form-group">
              <label>
                Target Schools
                <span className="oa-label-hint">{annForm.targetSchools.length === 0 ? 'All schools' : `${annForm.targetSchools.length} selected`}</span>
              </label>
              {schools.length > 0 && (
                <div className="oa-school-picker">
                  <label className="oa-select-all">
                    <input type="checkbox" checked={annForm.targetSchools.length === schools.length && schools.length > 0} onChange={toggleAllSchools} />
                    <span>Select All Schools ({schools.length})</span>
                  </label>
                  <div className="oa-school-chips">
                    {schools.map((s) => (
                      <label key={s.id} className={`oa-school-chip ${annForm.targetSchools.includes(s.id) ? 'selected' : ''}`}>
                        <input type="checkbox" checked={annForm.targetSchools.includes(s.id)} onChange={() => toggleSchool(s.id)} />
                        <span>{s.name}</span>
                      </label>
                    ))}
                  </div>
                  <p className="oa-label-hint" style={{ marginTop: 6 }}>Leave empty to send to <b>all schools</b>.</p>
                </div>
              )}
            </div>

            <div className="oa-form-group">
              <label>Attachments</label>
              <div className="oa-upload-zone">
                <input type="file" id="ann-attachment-input" hidden onChange={handleAttachmentUpload} accept="image/*,.pdf,.doc,.docx" />
                <label htmlFor="ann-attachment-input" className="oa-upload-btn">
                  {uploadingAttachment ? <RefreshCw size={16} className="oa-spin" /> : <Upload size={16} />}
                  {uploadingAttachment ? 'Uploading…' : 'Upload File or Image'}
                </label>
                {annForm.attachments.length > 0 && (
                  <div className="oa-attachment-list">
                    {annForm.attachments.map((a, i) => (
                      <div key={i} className="oa-attachment-chip editable">
                        {isImage(a.mimeType) ? <ImageIcon size={13} /> : <File size={13} />}
                        <span>{a.fileName}</span>
                        <span className="oa-muted-text">{fmtBytes(a.size)}</span>
                        <button type="button" className="oa-chip-remove" onClick={() => removeAttachment(i)} title="Remove"><X size={12} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={closeAnnouncementModal}>Cancel</button>
              <button type="submit" className="oa-btn primary" disabled={annSubmitting || uploadingAttachment}>
                <Send size={15} /> {annSubmitting ? 'Saving…' : editingAnn ? 'Save Changes' : 'Post Announcement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============ PASSWORD MODAL ============ */}
      {passwordModalOpen && (
        <div className="oa-modal-backdrop">
          <form className="oa-modal" onSubmit={handleChangePassword}>
            <div className="oa-modal-header">
              <div><div className="oa-eyebrow">SECURITY</div><h2>Change Password</h2></div>
              <button type="button" onClick={() => setPasswordModalOpen(false)} className="oa-icon-btn"><X size={20} /></button>
            </div>
            {passwordError && <div className="oa-alert"><AlertCircle size={14} /> {passwordError}</div>}
            <div className="oa-form-group"><label>Current Password</label><input type="password" required value={passwordForm.current} onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })} /></div>
            <div className="oa-form-group"><label>New Password <span className="oa-label-hint">Min 8 characters</span></label><input type="password" required value={passwordForm.new} onChange={(e) => setPasswordForm({ ...passwordForm, new: e.target.value })} /></div>
            <div className="oa-form-group"><label>Confirm New Password</label><input type="password" required value={passwordForm.confirm} onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })} /></div>
            <p className="oa-form-note"><Lock size={14} /> Changing your password will sign you out of all sessions.</p>
            <div className="oa-modal-footer">
              <button type="button" className="oa-btn secondary" onClick={() => setPasswordModalOpen(false)}>Cancel</button>
              <button type="submit" className="oa-btn primary">Change Password</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================
// ANNOUNCEMENT CARD — redesigned
// =========================================================
function AnnouncementCard({ announcement: a, priority, onEdit, onDelete }) {
  const targets = a.targetSchools || [];
  const attachments = a.attachments || [];
  const images = attachments.filter((att) => isImage(att.mimeType));
  const docs = attachments.filter((att) => !isImage(att.mimeType));

  return (
    <article className={`oa-ann priority-${priority}`}>
      <div className="oa-ann-accent" aria-hidden="true" />

      <div className="oa-ann-content-wrap">
        {/* Header */}
        <div className="oa-ann-header">
          <div className="oa-ann-title-block">
            <div className="oa-ann-badges">
              {priority !== 'normal' && (
                <span className={`oa-ann-badge ${priority}`}>
                  {priority === 'urgent' ? 'URGENT' : 'HIGH'}
                </span>
              )}
              <span className="oa-ann-badge subtle">
                {targets.length === 0 ? 'Network-wide' : `${targets.length} school${targets.length === 1 ? '' : 's'}`}
              </span>
            </div>
            <h4 className="oa-ann-title">{a.title}</h4>
          </div>

          <div className="oa-ann-actions">
            <button className="oa-ann-action-btn" onClick={onEdit} title="Edit announcement">
              <Pencil size={15} />
            </button>
            <button className="oa-ann-action-btn danger" onClick={onDelete} title="Delete announcement">
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {/* Meta */}
        <div className="oa-ann-meta">
          <span><Calendar size={12} /> {fmtDateTime(a.createdAt)}</span>
          {a.createdBy?.name && <span><User size={12} /> {a.createdBy.name}</span>}
          {targets.length > 0 && (
            <span className="oa-ann-target-line">
              <Building2 size={12} /> {targets.map((s) => s.name).join(' · ')}
            </span>
          )}
        </div>

        {/* Body */}
        <div className="oa-ann-text">{a.content}</div>

        {/* Images */}
        {images.length > 0 && (
          <div className={`oa-ann-images ${images.length === 1 ? 'single' : ''}`}>
            {images.map((img, i) => (
              <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" className="oa-ann-image-tile">
                <img
                  src={img.url}
                  alt={img.fileName}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const fallback = e.currentTarget.parentElement.querySelector('.oa-ann-image-fallback');
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
                <span className="oa-ann-image-fallback" style={{ display: 'none' }}>
                  <ImageIcon size={16} /> {img.fileName}
                </span>
              </a>
            ))}
          </div>
        )}

        {/* Documents */}
        {docs.length > 0 && (
          <div className="oa-ann-docs">
            {docs.map((doc, i) => (
              <a key={i} href={doc.url} target="_blank" rel="noopener noreferrer" className="oa-ann-doc-chip">
                <File size={14} />
                <div className="oa-ann-doc-info">
                  <span className="oa-ann-doc-name">{doc.fileName}</span>
                  <span className="oa-ann-doc-size">{fmtBytes(doc.size)}</span>
                </div>
                <ExternalLink size={12} className="oa-ann-doc-ext" />
              </a>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

// =========================================================
// STYLES
// =========================================================
const css = `
  :root {
    --oa-bg: #f6f8fb;
    --oa-bg-grad: linear-gradient(135deg, #f6f8fb 0%, #eef2f9 100%);
    --oa-surface: #ffffff;
    --oa-text: #0f172a;
    --oa-muted: #64748b;
    --oa-border: #e5e9f0;
    --oa-primary: #6366f1;
    --oa-success: #10b981;
    --oa-danger: #ef4444;
    --oa-warning: #f59e0b;
    --oa-shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.04);
    --oa-shadow-md: 0 4px 12px rgba(15, 23, 42, 0.06);
    --oa-shadow-lg: 0 12px 32px rgba(15, 23, 42, 0.08);
    --oa-radius: 14px;
  }
  .dark {
    --oa-bg: #0a0f1e;
    --oa-bg-grad: linear-gradient(135deg, #0a0f1e 0%, #0d1528 100%);
    --oa-surface: #131c33;
    --oa-text: #f1f5f9;
    --oa-muted: #94a3b8;
    --oa-border: #263354;
    --oa-shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.3);
    --oa-shadow-md: 0 4px 12px rgba(0, 0, 0, 0.25);
    --oa-shadow-lg: 0 12px 32px rgba(0, 0, 0, 0.4);
  }
  * { box-sizing: border-box; }
  .oa-wrapper { display: flex; min-height: 100vh; background: var(--oa-bg-grad); color: var(--oa-text); font-family: 'Inter', -apple-system, system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  
  /* SIDEBAR */
  .oa-sidebar { width: 260px; background: var(--oa-surface); border-right: 1px solid var(--oa-border); display: flex; flex-direction: column; position: fixed; top: 0; bottom: 0; left: 0; height: 100vh; height: 100dvh; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .oa-sidebar { position: static; height: auto; transform: translateX(0); } }
  .oa-sidebar.open { transform: translateX(0); }
  .oa-brand { display: flex; align-items: center; gap: 12px; padding: 22px 24px; border-bottom: 1px solid var(--oa-border); }
  .oa-logo { width: 40px; height: 40px; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; display: grid; place-items: center; border-radius: 11px; font-weight: 800; font-size: 18px; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3); }
  .oa-brand-text h1 { font-size: 15px; font-weight: 800; margin: 0; letter-spacing: -0.01em; }
  .oa-brand-text p { font-size: 11px; color: var(--oa-muted); margin: 2px 0 0; font-weight: 500; }
  .oa-close-btn { display: none; background: none; border: none; color: var(--oa-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .oa-close-btn { display: block; } }
  
  .oa-nav { padding: 18px 14px; flex: 1; overflow-y: auto; }
  .oa-nav-label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: var(--oa-muted); margin: 0 0 10px; padding: 0 12px; }
  .oa-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 11px 14px; border: none; background: none; border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--oa-muted); cursor: pointer; transition: all 0.18s; margin-bottom: 3px; text-align: left; }
  .oa-nav-item:hover { background: rgba(99, 102, 241, 0.08); color: var(--oa-text); }
  .oa-nav-item.active { background: linear-gradient(135deg, #6366f1, #7c3aed); color: #fff; box-shadow: 0 4px 14px rgba(99, 102, 241, 0.32); }
  
  .oa-sidebar-bottom { padding: 18px; border-top: 1px solid var(--oa-border); }
  .oa-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .oa-avatar { width: 38px; height: 38px; border-radius: 50%; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 14px; flex-shrink: 0; }
  .oa-user-info { min-width: 0; }
  .oa-user-info p { font-size: 13px; font-weight: 700; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .oa-user-info span { font-size: 11px; color: var(--oa-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; }
  .oa-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--oa-border); border-radius: 10px; font-size: 12px; font-weight: 700; color: var(--oa-muted); cursor: pointer; transition: all 0.18s; }
  .oa-logout:hover { color: var(--oa-danger); border-color: var(--oa-danger); background: rgba(239, 68, 68, 0.05); }

  /* MAIN */
  .oa-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .oa-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 28px; background: var(--oa-surface); border-bottom: 1px solid var(--oa-border); }
  .oa-topbar-left { display: flex; align-items: center; gap: 16px; }
  .oa-menu-btn { display: block; background: none; border: none; color: var(--oa-text); cursor: pointer; }
  @media (min-width: 1024px) { .oa-menu-btn { display: none; } }
  .oa-eyebrow { font-size: 10px; font-weight: 800; letter-spacing: 0.1em; color: var(--oa-primary); margin-bottom: 2px; }
  .oa-page-title { font-size: 20px; font-weight: 800; margin: 0; letter-spacing: -0.015em; }
  .oa-topbar-right { display: flex; align-items: center; gap: 8px; }
  .oa-icon-btn { background: none; border: none; color: var(--oa-muted); cursor: pointer; width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; transition: all 0.15s; }
  .oa-icon-btn:hover { background: var(--oa-bg); color: var(--oa-text); }
  .oa-profile-pic { width: 38px; height: 38px; border-radius: 50%; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 14px; }

  .oa-content { padding: 28px; flex: 1; overflow-y: auto; }
  .oa-tab-content { display: grid; gap: 24px; }

  /* CARDS */
  .oa-card { background: var(--oa-surface); border: 1px solid var(--oa-border); border-radius: var(--oa-radius); padding: 24px; box-shadow: var(--oa-shadow-sm); }
  .oa-card:hover { box-shadow: var(--oa-shadow-md); transition: box-shadow 0.2s; }

  .oa-section-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .oa-section-head-left { display: flex; align-items: center; gap: 12px; }
  .oa-section-icon { width: 34px; height: 34px; border-radius: 10px; background: rgba(99, 102, 241, 0.1); color: var(--oa-primary); display: grid; place-items: center; flex-shrink: 0; }
  .oa-section-head h3 { margin: 0; font-size: 15px; font-weight: 800; letter-spacing: -0.01em; }
  .oa-section-head p { margin: 2px 0 0; font-size: 12px; color: var(--oa-muted); }

  /* KPI */
  .oa-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 18px; margin-bottom: 24px; }
  .oa-kpi { background: var(--oa-surface); border: 1px solid var(--oa-border); border-radius: var(--oa-radius); padding: 20px; display: flex; align-items: flex-start; gap: 14px; transition: all 0.2s; }
  .oa-kpi:hover { transform: translateY(-2px); box-shadow: var(--oa-shadow-md); }
  .oa-kpi-icon { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; flex-shrink: 0; }
  .oa-kpi-indigo .oa-kpi-icon { background: rgba(99, 102, 241, 0.12); color: #6366f1; }
  .oa-kpi-sky .oa-kpi-icon { background: rgba(14, 165, 233, 0.12); color: #0ea5e9; }
  .oa-kpi-emerald .oa-kpi-icon { background: rgba(16, 185, 129, 0.12); color: #10b981; }
  .oa-kpi-amber .oa-kpi-icon { background: rgba(245, 158, 11, 0.14); color: #f59e0b; }
  .oa-kpi-rose .oa-kpi-icon { background: rgba(239, 68, 68, 0.12); color: #ef4444; }
  .oa-kpi-body { min-width: 0; }
  .oa-kpi-title { font-size: 11px; font-weight: 700; color: var(--oa-muted); text-transform: uppercase; letter-spacing: 0.04em; margin: 0 0 4px; }
  .oa-kpi-value { font-size: 22px; font-weight: 800; margin: 0; letter-spacing: -0.02em; }
  .oa-kpi-note { font-size: 11px; color: var(--oa-muted); margin: 4px 0 0; }

  /* CHART */
  .oa-chart-container { position: relative; width: 100%; }

  /* TABLE */
  .oa-table-wrapper { overflow-x: auto; border-radius: 10px; }
  .oa-table { width: 100%; border-collapse: collapse; text-align: left; }
  .oa-table th { padding: 12px 14px; font-size: 10px; font-weight: 800; color: var(--oa-muted); border-bottom: 2px solid var(--oa-border); text-transform: uppercase; letter-spacing: 0.05em; }
  .oa-table td { padding: 14px; font-size: 13px; border-bottom: 1px solid var(--oa-border); }
  .oa-table tr:last-child td { border-bottom: none; }
  .oa-table tr:hover { background: rgba(99, 102, 241, 0.03); }
  .oa-school-cell { display: flex; align-items: center; gap: 10px; }
  .oa-school-mark { width: 34px; height: 34px; border-radius: 10px; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 13px; flex-shrink: 0; }
  .oa-muted-text { color: var(--oa-muted); font-size: 12px; font-weight: 500; }

  /* BADGES */
  .oa-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; display: inline-block; }
  .oa-badge.neutral { background: var(--oa-bg); color: var(--oa-text); border: 1px solid var(--oa-border); }
  .oa-badge.success { background: rgba(16, 185, 129, 0.12); color: #047857; }
  .dark .oa-badge.success { background: rgba(16, 185, 129, 0.2); color: #34d399; }
  .oa-badge.danger { background: rgba(239, 68, 68, 0.12); color: #b91c1c; }
  .dark .oa-badge.danger { background: rgba(239, 68, 68, 0.2); color: #f87171; }

  /* BUTTONS */
  .oa-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 9px; font-size: 13px; font-weight: 700; cursor: pointer; border: none; transition: all 0.18s; }
  .oa-btn.primary { background: linear-gradient(135deg, #6366f1, #7c3aed); color: #fff; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.25); }
  .oa-btn.primary:hover { box-shadow: 0 6px 18px rgba(99, 102, 241, 0.35); transform: translateY(-1px); }
  .oa-btn.primary:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }
  .oa-btn.secondary { background: var(--oa-bg); color: var(--oa-text); }
  .oa-btn.outline { background: transparent; border: 1px solid var(--oa-border); color: var(--oa-text); }
  .oa-btn.outline:hover { background: var(--oa-bg); border-color: var(--oa-primary); color: var(--oa-primary); }
  .oa-btn.small { padding: 7px 12px; font-size: 12px; }

  /* EMPTY */
  .oa-empty-state { display: grid; place-items: center; gap: 10px; padding: 60px 20px; text-align: center; }
  .oa-empty-icon { width: 64px; height: 64px; border-radius: 50%; background: rgba(99, 102, 241, 0.1); color: var(--oa-primary); display: grid; place-items: center; }
  .oa-empty-state h4 { margin: 4px 0 0; font-size: 15px; font-weight: 800; }
  .oa-empty-state p { margin: 0; font-size: 13px; color: var(--oa-muted); max-width: 380px; }

  /* RANKING */
  .oa-rank-list { display: grid; gap: 8px; }
  .oa-rank-row { display: flex; align-items: center; gap: 14px; padding: 12px 14px; background: var(--oa-bg); border-radius: 10px; border: 1px solid transparent; transition: all 0.15s; }
  .oa-rank-row:hover { border-color: var(--oa-border); background: var(--oa-surface); }
  .oa-rank-row.top { background: rgba(99, 102, 241, 0.05); border-color: rgba(99, 102, 241, 0.15); }
  .oa-rank-badge { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; font-weight: 800; font-size: 12px; background: var(--oa-surface); border: 1px solid var(--oa-border); color: var(--oa-text); flex-shrink: 0; }
  .oa-rank-badge.rank-1 { background: linear-gradient(135deg, #fbbf24, #f59e0b); color: #fff; border-color: transparent; }
  .oa-rank-badge.rank-2 { background: linear-gradient(135deg, #94a3b8, #64748b); color: #fff; border-color: transparent; }
  .oa-rank-badge.rank-3 { background: linear-gradient(135deg, #f97316, #ea580c); color: #fff; border-color: transparent; }
  .oa-rank-main { flex: 1; min-width: 0; }
  .oa-rank-main b { font-size: 13px; font-weight: 700; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .oa-rank-main span { font-size: 11px; color: var(--oa-muted); }
  .oa-rank-progress { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
  .oa-progress-track { width: 100px; height: 6px; background: var(--oa-border); border-radius: 3px; overflow: hidden; }
  .oa-progress-fill { height: 100%; background: linear-gradient(90deg, #6366f1, #8b5cf6); border-radius: 3px; transition: width 0.3s; }
  .oa-rank-pct { font-size: 12px; font-weight: 800; color: var(--oa-primary); min-width: 40px; text-align: right; }

  /* ====== ANNOUNCEMENTS — redesigned ====== */
  .oa-ann-grid { display: grid; gap: 18px; }
  .oa-ann { position: relative; display: grid; grid-template-columns: 4px 1fr; background: var(--oa-bg); border: 1px solid var(--oa-border); border-radius: var(--oa-radius); overflow: hidden; transition: all 0.2s; }
  .oa-ann:hover { border-color: rgba(99, 102, 241, 0.3); box-shadow: var(--oa-shadow-md); }
  .oa-ann-accent { background: var(--oa-primary); }
  .oa-ann.priority-high .oa-ann-accent { background: var(--oa-warning); }
  .oa-ann.priority-urgent .oa-ann-accent { background: var(--oa-danger); }

  .oa-ann-content-wrap { padding: 20px 22px; min-width: 0; }
  .oa-ann-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; margin-bottom: 10px; }
  .oa-ann-title-block { min-width: 0; flex: 1; }
  .oa-ann-badges { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
  .oa-ann-badge { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; padding: 3px 9px; border-radius: 999px; }
  .oa-ann-badge.subtle { background: var(--oa-surface); color: var(--oa-muted); border: 1px solid var(--oa-border); }
  .oa-ann-badge.high { background: rgba(245, 158, 11, 0.15); color: #92400e; }
  .dark .oa-ann-badge.high { background: rgba(245, 158, 11, 0.25); color: #fbbf24; }
  .oa-ann-badge.urgent { background: rgba(239, 68, 68, 0.15); color: #991b1b; }
  .dark .oa-ann-badge.urgent { background: rgba(239, 68, 68, 0.25); color: #fca5a5; }

  .oa-ann-title { margin: 0; font-size: 17px; font-weight: 800; letter-spacing: -0.015em; line-height: 1.3; color: var(--oa-text); }

  .oa-ann-actions { display: flex; gap: 4px; flex-shrink: 0; }
  .oa-ann-action-btn { width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--oa-border); background: var(--oa-surface); color: var(--oa-muted); cursor: pointer; display: grid; place-items: center; transition: all 0.15s; }
  .oa-ann-action-btn:hover { color: var(--oa-primary); border-color: var(--oa-primary); background: rgba(99, 102, 241, 0.06); }
  .oa-ann-action-btn.danger:hover { color: var(--oa-danger); border-color: var(--oa-danger); background: rgba(239, 68, 68, 0.06); }

  .oa-ann-meta { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; font-size: 11px; color: var(--oa-muted); margin-bottom: 14px; }
  .oa-ann-meta span { display: inline-flex; align-items: center; gap: 5px; }
  .oa-ann-target-line { flex-basis: 100%; font-weight: 600; }

  .oa-ann-text { margin: 0 0 16px; font-size: 13px; line-height: 1.7; color: var(--oa-text); white-space: pre-wrap; word-break: break-word; }

  /* Image grid */
  .oa-ann-images { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; margin-bottom: 14px; }
  .oa-ann-images.single { grid-template-columns: 1fr; max-width: 400px; }
  .oa-ann-image-tile { display: block; position: relative; aspect-ratio: 16/10; border-radius: 10px; overflow: hidden; background: var(--oa-surface); border: 1px solid var(--oa-border); transition: all 0.15s; }
  .oa-ann-image-tile:hover { border-color: var(--oa-primary); box-shadow: 0 4px 14px rgba(99, 102, 241, 0.2); }
  .oa-ann-image-tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .oa-ann-images.single .oa-ann-image-tile { aspect-ratio: 16/9; }
  .oa-ann-image-fallback { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 11px; color: var(--oa-muted); padding: 8px; text-align: center; word-break: break-all; background: var(--oa-surface); }

  /* Document chips */
  .oa-ann-docs { display: grid; gap: 6px; }
  .oa-ann-doc-chip { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: var(--oa-surface); border: 1px solid var(--oa-border); border-radius: 10px; text-decoration: none; color: var(--oa-text); transition: all 0.15s; }
  .oa-ann-doc-chip:hover { border-color: var(--oa-primary); background: rgba(99, 102, 241, 0.04); }
  .oa-ann-doc-info { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .oa-ann-doc-name { font-size: 12px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .oa-ann-doc-size { font-size: 10px; color: var(--oa-muted); }
  .oa-ann-doc-ext { color: var(--oa-muted); flex-shrink: 0; }

  /* SETTINGS */
  .oa-info-grid { display: grid; gap: 10px; }
  .oa-info-row { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: var(--oa-bg); border-radius: 10px; }
  .oa-info-label { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--oa-muted); font-weight: 600; }
  .oa-info-value { font-size: 13px; font-weight: 700; color: var(--oa-text); text-align: right; }
  .oa-action-list { display: flex; gap: 10px; flex-wrap: wrap; }

  /* LOADING */
  .oa-loading { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 80px 20px; color: var(--oa-muted); font-size: 13px; font-weight: 500; }
  .oa-spinner { width: 26px; height: 26px; border: 3px solid var(--oa-border); border-top-color: var(--oa-primary); border-radius: 50%; animation: spin 0.8s linear infinite; }
  .oa-spin { animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* MODALS */
  .oa-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.6); backdrop-filter: blur(6px); display: grid; place-items: center; z-index: 100; padding: 20px; overflow-y: auto; }
  .oa-modal { background: var(--oa-surface); border-radius: var(--oa-radius); padding: 28px; width: 100%; max-width: 480px; max-height: calc(100vh - 40px); overflow-y: auto; box-shadow: var(--oa-shadow-lg); animation: modalIn 0.2s ease; }
  .oa-modal.oa-modal-lg { max-width: 620px; }
  .oa-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .oa-form-wide { grid-column: 1 / -1; }
  .oa-confirm-checkbox { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; margin: 0 0 18px; border: 1px solid #f59e0b; border-radius: 8px; background: #fffbeb; color: #92400e; font-size: 12px; line-height: 1.45; }
  .oa-confirm-checkbox input { margin-top: 2px; }
  .oa-school-actions { display: flex; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
  .oa-credential-status { padding: 10px 12px; border: 1px solid #86efac; border-radius: 8px; background: #f0fdf4; color: #166534; font-size: 12px; }
  .oa-credential-status.failed { border-color: #fca5a5; background: #fef2f2; color: #991b1b; }
  .oa-credential-box { display: grid; gap: 10px; margin: 14px 0; padding: 14px; border: 1px solid var(--oa-border); border-radius: 10px; background: var(--oa-bg); }
  .oa-credential-box div { display: grid; gap: 4px; }
  .oa-credential-box span { color: var(--oa-muted); font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
  .oa-credential-box strong { overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
  @keyframes modalIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
  .oa-modal-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 22px; gap: 12px; }
  .oa-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; letter-spacing: -0.02em; }
  .oa-modal-desc { font-size: 13px; color: var(--oa-muted); margin: 0 0 18px; line-height: 1.55; }

  .oa-form-section-label { font-size: 11px; font-weight: 800; text-transform: uppercase; color: var(--oa-primary); letter-spacing: 0.06em; padding-bottom: 8px; border-bottom: 1px solid var(--oa-border); margin-bottom: 14px; }
  .oa-form-group { margin-bottom: 16px; }
  .oa-form-group label { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 700; color: var(--oa-text); margin-bottom: 6px; }
  .oa-label-hint { font-size: 11px; font-weight: 500; color: var(--oa-muted); }
  .oa-form-group input, .oa-form-group textarea, .oa-form-group select { width: 100%; padding: 10px 12px; border-radius: 9px; border: 1px solid var(--oa-border); background: var(--oa-bg); color: var(--oa-text); font-size: 13px; outline: none; font-family: inherit; transition: all 0.15s; }
  .oa-form-group input:focus, .oa-form-group textarea:focus { border-color: var(--oa-primary); box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1); }
  .oa-form-group textarea { resize: vertical; min-height: 100px; }
  .oa-form-note { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--oa-muted); background: var(--oa-bg); padding: 12px; border-radius: 9px; margin-bottom: 20px; }
  .oa-modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
  .oa-alert { display: flex; align-items: center; gap: 8px; background: rgba(239, 68, 68, 0.1); color: #b91c1c; padding: 10px 12px; border-radius: 9px; font-size: 12px; margin-bottom: 16px; border: 1px solid rgba(239, 68, 68, 0.2); }

  .oa-priority-group { display: flex; gap: 8px; }
  .oa-priority-btn { flex: 1; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--oa-border); background: var(--oa-bg); color: var(--oa-text); font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.15s; }
  .oa-priority-btn:hover { border-color: var(--oa-primary); }
  .oa-priority-btn.active.normal { background: rgba(99, 102, 241, 0.1); border-color: var(--oa-primary); color: var(--oa-primary); }
  .oa-priority-btn.active.high { background: rgba(245, 158, 11, 0.15); border-color: var(--oa-warning); color: var(--oa-warning); }
  .oa-priority-btn.active.urgent { background: rgba(239, 68, 68, 0.12); border-color: var(--oa-danger); color: var(--oa-danger); }

  .oa-school-picker { display: grid; gap: 10px; }
  .oa-select-all { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: var(--oa-bg); border: 1px solid var(--oa-border); border-radius: 9px; cursor: pointer; font-size: 12px; font-weight: 700; }
  .oa-select-all input { width: auto; margin: 0; cursor: pointer; }
  .oa-school-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; max-height: 160px; overflow-y: auto; padding: 4px; }
  .oa-school-chip { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: var(--oa-bg); border: 1px solid var(--oa-border); border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; transition: all 0.15s; }
  .oa-school-chip:hover { border-color: var(--oa-primary); }
  .oa-school-chip.selected { background: rgba(99, 102, 241, 0.1); border-color: var(--oa-primary); color: var(--oa-primary); }
  .oa-school-chip input { width: auto; margin: 0; cursor: pointer; }

  .oa-upload-zone { display: grid; gap: 10px; }
  .oa-upload-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border: 1.5px dashed var(--oa-border); border-radius: 9px; background: var(--oa-bg); color: var(--oa-muted); font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.15s; justify-self: start; }
  .oa-upload-btn:hover { border-color: var(--oa-primary); color: var(--oa-primary); background: rgba(99, 102, 241, 0.04); }
  .oa-attachment-list { display: flex; flex-wrap: wrap; gap: 6px; }
  .oa-attachment-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; background: var(--oa-surface); border: 1px solid var(--oa-border); border-radius: 8px; font-size: 12px; color: var(--oa-text); }
  .oa-attachment-chip.editable { background: var(--oa-bg); }
  .oa-attachment-chip .oa-muted-text { font-size: 10px; }
  .oa-chip-remove { background: none; border: none; color: var(--oa-danger); cursor: pointer; display: grid; place-items: center; padding: 2px; border-radius: 4px; }
  .oa-chip-remove:hover { background: rgba(239, 68, 68, 0.1); }

  .oa-overlay { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); z-index: 40; }

  @media (max-width: 640px) {
    .oa-content { padding: 18px; }
    .oa-topbar { padding: 0 18px; }
    .oa-kpi-grid { grid-template-columns: 1fr 1fr; }
    .oa-rank-progress { display: none; }
    .oa-school-chips { grid-template-columns: 1fr 1fr; }
    .oa-form-grid { grid-template-columns: 1fr; }
    .oa-form-wide { grid-column: auto; }
    .oa-modal { padding: 20px; }
    .oa-ann-header { flex-direction: column; align-items: stretch; }
    .oa-ann-actions { justify-content: flex-end; }
  }
  @media (max-width: 420px) {
    .oa-kpi-grid { grid-template-columns: 1fr; }
  }
`;