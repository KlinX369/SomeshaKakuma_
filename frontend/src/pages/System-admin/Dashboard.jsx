import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock3,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

// Roles that the System Admin is allowed to assign
const MANAGEABLE_ROLES = [
  'finance',
  'instructor',
  'sch-admin',
  'librarian',
  'org-admin',
  'student',
  'academic',
];

const ONLINE_WINDOW = 45_000;

const roleName = (role) => ({
  'system-admin': 'System Admin',
  'org-admin': 'Org Admin',
  'sch-admin': 'School Admin',
  finance: 'Finance',
  instructor: 'Instructor',
  tutor: 'Tutor',
  librarian: 'Librarian',
  academic: 'Academic',
  student: 'Student',
}[role] || role);

const dateText = (v) => (v ? new Date(v).toLocaleString() : 'Never');

const durationText = (seconds) => {
  const t = Math.max(0, Math.floor(Number(seconds || 0)));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
};

const isOnline = (u, now) => {
  if (!u.lastSeenAt) return false;
  const l = new Date(u.lastSeenAt).getTime();
  return Number.isFinite(l) && now - l <= ONLINE_WINDOW;
};

const liveSeconds = (u, now) => {
  const base = Number(u.totalTimeSeconds || 0);
  if (!isOnline(u, now)) return base;
  const l = new Date(u.lastSeenAt).getTime();
  return base + Math.min(30_000, Math.max(0, now - l)) / 1000;
};

async function json(r) {
  return r.json().catch(() => ({}));
}

export default function SystemAdminDashboard() {
  const [user, setUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [logs, setLogs] = useState([]);

  const [tab, setTab] = useState('overview');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(() => Date.now());
  
  // Sidebar & Theme (built-in to replace external hooks for simplicity)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState('light');
  
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.classList.toggle('dark-theme', next === 'dark');
  };

  const load = async (manual = false) => {
    if (manual) setRefreshing(true);
    setError('');
    try {
      const [meRes, usersRes, statsRes, logsRes] = await Promise.all([
        secureFetch('/api/auth/me'),
        secureFetch('/api/auth/admin/users'),
        secureFetch('/api/auth/admin/stats'),
        secureFetch('/api/auth/admin/audit-logs?limit=100'),
      ]);
      
      const [me, usersData, statsData, logsData] = await Promise.all([
        json(meRes),
        json(usersRes),
        json(statsRes),
        json(logsRes),
      ]);
      
      if (!usersRes.ok) throw new Error(usersData.message || 'Unable to load users.');
      if (!statsRes.ok) throw new Error(statsData.message || 'Unable to load statistics.');
      
      setUser(me.user || null);
      setUsers(Array.isArray(usersData.users) ? usersData.users : []);
      setStats(statsData || null);
      setLogs(Array.isArray(logsData.logs) ? logsData.logs : []);
    } catch (err) {
      setError(err.message || 'Unable to load administration data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => { void load(); }, 0);
    const r = setInterval(() => { void load(); }, 10000); // Poll every 10s
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(t);
      clearInterval(r);
      clearInterval(c);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((item) => {
      const h = [item.name, item.email, item.department, item.role, ...(item.authMethods || [])].join(' ').toLowerCase();
      const online = isOnline(item, now);
      const m1 = !q || h.includes(q);
      const m2 = roleFilter === 'all' || item.role === roleFilter;
      const m3 =
        statusFilter === 'all' ||
        (statusFilter === 'online' && online) ||
        (statusFilter === 'offline' && !online) ||
        (statusFilter === 'active' && item.isActive) ||
        (statusFilter === 'inactive' && !item.isActive);
      return m1 && m2 && m3;
    });
  }, [users, search, roleFilter, statusFilter, now]);

  const adminStats = stats || {
    total: users.length,
    active: users.filter((x) => x.isActive).length,
    verified: users.filter((x) => x.isVerified).length,
    online: users.filter((x) => isOnline(x, now)).length,
    totalTimeSeconds: users.reduce((s, x) => s + Number(x.totalTimeSeconds || 0), 0),
    roles: {},
  };

  const action = async (userId, url, options, ok = '') => {
    setBusy(userId);
    setError('');
    try {
      const r = await secureFetch(url, options);
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Action failed.');
      if (ok) window.alert(ok);
      await load(true);
    } catch (err) {
      setError(err.message || 'Action failed.');
    } finally {
      setBusy('');
    }
  };

  const logout = async () => {
    try {
      await secureFetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
    } finally {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      window.location.href = '/login';
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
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
    } catch (err) {
      setError(err.message || 'Password change failed.');
    }
  };

  const handleNav = (targetTab) => {
    setTab(targetTab);
    setSidebarOpen(false);
  };

  if (loading) return <Loading />;

  return (
    <div className="admin-page">
      <style>{styles}</style>

      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <button className="mobile-close-btn" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
          <X size={20} />
        </button>
        <div>
          <div className="brand">
            <div className="brand-mark">S</div>
            <div>
              <b>SomeshaKakuma</b>
              <span>System Admin</span>
            </div>
          </div>
          <nav>
            <button className={tab === 'overview' ? 'nav active' : 'nav'} onClick={() => handleNav('overview')}>
              <LayoutDashboard size={17} /> Overview
            </button>
            <button className={tab === 'users' ? 'nav active' : 'nav'} onClick={() => handleNav('users')}>
              <Users size={17} /> User Management
            </button>
            <button className={tab === 'security' ? 'nav active' : 'nav'} onClick={() => handleNav('security')}>
              <ShieldCheck size={17} /> Security Audit
            </button>
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="mini-user">
            <Avatar user={user} />
            <div>
              <b>{user?.name || 'System Admin'}</b>
              <span>{user?.email}</span>
            </div>
          </div>
          <button className="logout" onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="hamburger-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu size={24} />
            </button>
            <div>
              <div className="eyebrow">SYSTEM ADMINISTRATION</div>
              <h1>
                {tab === 'users' ? 'User Management' : tab === 'security' ? 'Security Audit' : 'System Overview'}
              </h1>
              <p>Monitor identity, access, sessions and platform activity.</p>
            </div>
          </div>
          <div className="top-actions">
            <span className="online-badge">
              <i /> {adminStats.online || 0} online
            </span>
            <button className="secondary theme-toggle-btn" onClick={toggleTheme} title="Toggle theme">
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button className="secondary" onClick={() => load(true)} disabled={refreshing}>
              <RefreshCw size={15} /> {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button className="secondary" onClick={() => setPasswordOpen(true)}>
              <KeyRound size={15} /> Password
            </button>
          </div>
        </header>

        {error && <div className="alert">{error}</div>}

        {tab === 'overview' && (
          <>
            <section className="stat-grid">
              <Stat title="Accounts" value={adminStats.total} note="All registered identities" icon={<Users size={18} />} />
              <Stat title="Online now" value={adminStats.online || 0} note="45-second presence window" icon={<Activity size={18} />} />
              <Stat title="Active" value={adminStats.active} note="Allowed to sign in" icon={<CheckCircle2 size={18} />} />
              <Stat title="Verified" value={adminStats.verified} note="Verified identities" icon={<ShieldCheck size={18} />} />
              <Stat title="Platform time" value={durationText(users.reduce((s, x) => s + liveSeconds(x, now), 0))} note="Live tracked activity" icon={<Clock3 size={18} />} />
            </section>

            <div className="two-col">
              <section className="panel">
                <PanelHead title="Role distribution" subtitle="Authoritative roles stored in MongoDB." />
                <div className="roles">
                  {MANAGEABLE_ROLES.map((role) => {
                    const count = adminStats.roles?.[role] || 0;
                    const total = Math.max(adminStats.total || 1, 1);
                    return (
                      <div key={role} className="role-row">
                        <div>
                          <span>{roleName(role)}</span>
                          <b>{count}</b>
                        </div>
                        <div className="bar">
                          <i style={{ width: `${(count / total) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
              <section className="panel">
                <PanelHead title="Security posture" subtitle="Controls active in this authentication layer." />
                <div className="checks">
                  {[
                    'Bearer Token JWT authentication',
                    'CSRF token + Origin validation',
                    'Server-side MongoDB RBAC',
                    'Hashed OTP and reset tokens',
                    'Session revocation + audit logging',
                  ].map((x) => (
                    <div key={x}>
                      <CheckCircle2 size={16} />
                      {x}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <section className="panel">
              <PanelHead title="Live user presence" subtitle="Heartbeat-backed online status and time spent." />
              <div className="presence">
                {users.slice(0, 12).map((x) => (
                  <div className="presence-row" key={x.id}>
                    <Avatar user={x} />
                    <div className="grow">
                      <b>{x.name || 'User'}</b>
                      <span>{x.email}</span>
                    </div>
                    <strong className={isOnline(x, now) ? 'green' : 'muted'}>
                      {isOnline(x, now) ? 'Online' : 'Offline'}
                    </strong>
                    <span>{dateText(x.lastVisitAt)}</span>
                    <b>{durationText(liveSeconds(x, now))}</b>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {tab === 'users' && (
          <section className="panel">
            <PanelHead title="All User Accounts" subtitle="Assign roles, change status and revoke active sessions." />
            <div className="filters">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, department or provider…"
              />
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                <option value="all">All roles</option>
                {MANAGEABLE_ROLES.map(r => (
                  <option key={r} value={r}>{roleName(r)}</option>
                ))}
                <option value="system-admin">System Admin</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All status</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
                <option value="active">Active</option>
                <option value="inactive">Disabled</option>
              </select>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last visit</th>
                    <th>Time spent</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <div className="user-cell">
                          <Avatar user={x} />
                          <div>
                            <b>{x.name || 'User'}</b>
                            <span>{x.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {x.role === 'system-admin' ? (
                          <span className="protected-role">System Admin</span>
                        ) : (
                          <select
                            className="role-select"
                            value={MANAGEABLE_ROLES.includes(x.role) ? x.role : 'student'}
                            disabled={busy === x.id}
                            onChange={(e) =>
                              action(x.id, `/api/auth/admin/users/${x.id}/role`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ role: e.target.value }),
                              })
                            }
                          >
                            {MANAGEABLE_ROLES.map(r => (
                              <option key={r} value={r}>{roleName(r)}</option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td>
                        <span className={x.isActive ? 'pill good' : 'pill bad'}>
                          {x.isActive ? 'Active' : 'Disabled'}
                        </span>
                        <small className={isOnline(x, now) ? 'green block' : 'muted block'}>
                          {isOnline(x, now) ? 'Online now' : 'Offline'}
                        </small>
                      </td>
                      <td>{dateText(x.lastVisitAt)}</td>
                      <td>{durationText(liveSeconds(x, now))}</td>
                      <td>
                        <div className="action-list">
                          {x.role !== 'system-admin' && (
                            <button
                              disabled={busy === x.id}
                              onClick={() =>
                                action(
                                  x.id,
                                  `/api/auth/admin/users/${x.id}/status`,
                                  {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ isActive: !x.isActive }),
                                  }
                                )
                              }
                            >
                              {x.isActive ? 'Disable' : 'Activate'}
                            </button>
                          )}
                          {x.role !== 'system-admin' && (
                            <button
                              disabled={busy === x.id}
                              onClick={() =>
                                action(
                                  x.id,
                                  `/api/auth/admin/users/${x.id}/revoke-sessions`,
                                  {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: '{}',
                                  },
                                  'All sessions revoked.'
                                )
                              }
                            >
                              Force logout
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && <div className="empty">No accounts match your filters.</div>}
            <div className="note">
              <b>System Administrator Protection:</b> the configured sole system administrator cannot be reassigned or
              deactivated from this dashboard. Role changes invalidate that account’s existing sessions immediately.
            </div>
          </section>
        )}

        {tab === 'security' && (
          <section className="panel">
            <PanelHead title="Security Audit Activity" subtitle="Recent authentication and administrative events." />
            <div className="audit-list">
              {logs.length ? (
                logs.map((log) => (
                  <div className="audit-row" key={log.id}>
                    <div className={log.success ? 'audit-icon good-bg' : 'audit-icon bad-bg'}>
                      {log.success ? '✓' : '!'}
                    </div>
                    <div>
                      <b>{String(log.event || 'EVENT').replaceAll('_', ' ')}</b>
                      <span>
                        {log.user?.name || log.user?.email || 'System'}
                        {log.user?.role ? ` · ${roleName(log.user.role)}` : ''}
                      </span>
                    </div>
                    <time>{dateText(log.createdAt)}</time>
                  </div>
                ))
              ) : (
                <div className="empty">No audit events are available.</div>
              )}
            </div>
          </section>
        )}
      </main>

      {passwordOpen && (
        <div className="modal-back">
          <form className="modal" onSubmit={changePassword}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">SECURITY</div>
                <h2>Change admin password</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setPasswordOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <input
              type="password"
              placeholder="Current password"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
            />
            <input
              type="password"
              placeholder="New password"
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
            />
            <input
              type="password"
              placeholder="Confirm new password"
              value={passwords.confirmPassword}
              onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
            />
            <p>Changing the password revokes all current sessions.</p>
            <button className="primary" type="submit">Change password</button>
          </form>
        </div>
      )}
    </div>
  );
}

function Stat({ title, value, note, icon }) {
  return (
    <div className="stat">
      <div className="stat-icon">{icon}</div>
      <small>{title}</small>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}

function PanelHead({ title, subtitle }) {
  return (
    <div className="panel-head">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function Avatar({ user }) {
  return user?.avatar ? (
    <img className="avatar" src={user.avatar} alt="" />
  ) : (
    <div className="avatar avatar-fallback">
      {(user?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
    </div>
  );
}

function Loading() {
  return (
    <div className="loading">
      <div className="spinner" />
      Loading system data…
      <style>{styles}</style>
    </div>
  );
}

const styles = `
*{box-sizing:border-box}
.admin-page{min-height:100vh;display:flex;background:#f6f8fb;color:#0f172a;font-family:Inter,system-ui,sans-serif;transition:background 0.2s, color 0.2s;}
.admin-sidebar{width:245px;flex:0 0 245px;min-height:100vh;background:#0b1220;color:#fff;padding:18px 14px;display:flex;flex-direction:column;justify-content:space-between}
.brand{display:flex;gap:10px;align-items:center;padding:6px 6px 24px}
.brand-mark{width:36px;height:36px;border-radius:11px;background:linear-gradient(135deg,#2563eb,#4f46e5);display:grid;place-items:center;font-weight:900;color:#fff}
.brand b,.mini-user b{display:block;font-size:13px;color:#ffffff}
.brand span,.mini-user span{display:block;color:#cbd5e1;font-size:10px;margin-top:2px}
.nav{width:100%;display:flex;align-items:center;gap:10px;background:transparent;border:0;color:#cbd5e1;padding:11px 12px;border-radius:10px;font-weight:800;cursor:pointer;margin:4px 0}
.nav:hover,.nav.active{background:#1d4ed8;color:#fff}
.sidebar-bottom{display:grid;gap:12px}
.mini-user{display:flex;align-items:center;gap:9px;border-top:1px solid #1e293b;padding:14px 5px}
.logout,.secondary,.primary,.icon-btn{display:flex;align-items:center;justify-content:center;gap:7px;border-radius:10px;font-weight:800;cursor:pointer;transition:all 0.15s ease;}
.logout{border:1px solid #334155;background:#111827;color:#e2e8f0;padding:10px}
.admin-main{flex:1;min-width:0;padding:26px}
.topbar{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:20px}
.topbar-left{display:flex;align-items:flex-start;gap:16px}
.eyebrow{font-size:10px;font-weight:900;letter-spacing:.14em;color:#1d4ed8}
.topbar h1{margin:6px 0;font-size:30px;letter-spacing:-.03em;color:#0f172a}
.topbar p{margin:0;color:#334155;font-size:13px}
.top-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.online-badge,.pill{border-radius:999px;padding:8px 10px;font-size:10px;font-weight:900}
.online-badge{background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe}
.online-badge i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#2563eb}
.secondary{border:1px solid #cbd5e1;background:#fff;color:#1e293b;padding:9px 11px}
.secondary:disabled{opacity:.6}
.alert{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:11px}
.stat-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:14px}
.stat,.panel{background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 12px 32px rgba(15,23,42,.04);transition:background 0.2s, border-color 0.2s;}
.stat{padding:15px}
.stat-icon{width:32px;height:32px;border-radius:10px;background:#eff6ff;color:#1d4ed8;display:grid;place-items:center}
.stat small{display:block;margin-top:10px;color:#334155;font-size:10px;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.stat strong{display:block;font-size:19px;margin-top:5px;letter-spacing:-.02em;word-break:break-word;color:#0f172a}
.stat span{display:block;color:#475569;font-size:10px;margin-top:4px}
.two-col{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.panel{overflow:hidden;margin-bottom:14px}
.panel-head{padding:17px 18px}
.panel-head h2{margin:0;font-size:16px;color:#0f172a}
.panel-head p{margin:4px 0 0;color:#475569;font-size:11px}
.roles{padding:0 18px 18px}
.role-row{margin-top:13px}
.role-row>div:first-child{display:flex;justify-content:space-between;font-size:11px;font-weight:800;margin-bottom:6px;color:#1e293b}
.bar{height:8px;background:#eef2f7;border-radius:999px;overflow:hidden}
.bar i{display:block;height:100%;background:#2563eb;border-radius:999px}
.checks{padding:0 18px 18px;display:grid;gap:9px}
.checks div{display:flex;align-items:flex-start;gap:8px;padding:9px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;color:#334155;font-size:10px}
.checks svg{color:#047857;flex:0 0 auto}
.presence{padding:0 18px 18px}
.presence-row{display:grid;grid-template-columns:36px minmax(0,1fr) 70px 170px 80px;gap:10px;align-items:center;padding:11px 0;border-top:1px solid #eef2f7;font-size:11px;color:#0f172a}
.avatar{width:36px;height:36px;border-radius:11px;object-fit:cover;background:#eef2ff;color:#3730a3;display:grid;place-items:center;font-weight:900}
.grow{min-width:0}
.grow b,.grow span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.grow b{color:#0f172a}
.grow span{color:#475569;margin-top:2px}
.green{color:#047857}
.muted{color:#475569}
.block{display:block;margin-top:3px;font-size:9px;color:#475569}
.filters{display:grid;grid-template-columns:minmax(0,1fr) 170px 170px;gap:9px;padding:0 18px 14px}
.filters input,.filters select,.role-select,.modal input{height:40px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;padding:0 10px;outline:0;color:#0f172a;font-size:11px;transition:background 0.2s, color 0.2s, border-color 0.2s;}
.filters input::placeholder{color:#64748b}
.table-wrap{overflow:auto}
table{width:100%;min-width:900px;border-collapse:collapse}
th,td{text-align:left;padding:12px 14px;border-top:1px solid #eef2f7;vertical-align:middle;font-size:11px;color:#0f172a}
th{background:#f1f5f9;color:#334155;font-size:9px;text-transform:uppercase;letter-spacing:.08em;font-weight:800}
.user-cell{display:flex;align-items:center;gap:8px;min-width:200px}
.user-cell b,.user-cell span{display:block}
.user-cell b{color:#0f172a}
.user-cell span{color:#475569;margin-top:2px}
.protected-role{font-size:10px;font-weight:900;color:#4338ca}
.pill.good{background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0}
.pill.bad{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}
.action-list{display:flex;gap:6px;flex-wrap:wrap}
.action-list button{display:inline-flex;align-items:center;justify-content:center;gap:5px;border:1px solid #cbd5e1;background:#ffffff;color:#1e293b;border-radius:8px;padding:8px 11px;font-size:11px;font-weight:800;line-height:1;cursor:pointer;transition:background .12s ease, border-color .12s ease, color .12s ease}
.action-list button:hover:not(:disabled){background:#f1f5f9;border-color:#94a3b8}
.action-list button:disabled{opacity:.5;cursor:not-allowed}
.note{margin:16px 18px 18px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:11px;color:#334155;font-size:10px;line-height:1.6}
.empty{padding:32px;text-align:center;color:#64748b;font-size:11px}
.audit-list{padding:0 18px 18px}
.audit-row{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:9px;align-items:center;padding:11px 0;border-top:1px solid #eef2f7}
.audit-icon{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;font-weight:900}
.good-bg{background:#ecfdf5;color:#047857}
.bad-bg{background:#fef2f2;color:#b91c1c}
.audit-row b,.audit-row span{display:block}
.audit-row b{font-size:11px;text-transform:capitalize;color:#0f172a}
.audit-row span,.audit-row time{font-size:10px;color:#475569;margin-top:2px}
.modal-back{position:fixed;inset:0;background:rgba(15,23,42,.45);backdrop-filter:blur(5px);display:grid;place-items:center;padding:18px;z-index:100}
.modal{width:min(100%,430px);background:#fff;border-radius:18px;padding:20px;display:grid;gap:11px;transition:background 0.2s;}
.modal-head{display:flex;justify-content:space-between}
.modal h2{margin:5px 0 0;font-size:20px;color:#0f172a}
.modal p{font-size:10px;color:#475569}
.modal input{width:100%}
.primary{border:0;background:#2563eb;color:#fff;padding:11px}
.icon-btn{width:34px;height:34px;border:1px solid #cbd5e1;background:#fff;color:#1e293b}
.loading{min-height:100vh;display:grid;place-items:center;align-content:center;gap:12px;background:#f6f8fb;color:#334155;font-family:Inter,system-ui,sans-serif}
.spinner{width:34px;height:34px;border:3px solid #e2e8f0;border-top-color:#2563eb;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

/* MOBILE SIDEBAR */
.hamburger-btn { display: none; background: transparent; border: 0; color: #0f172a; cursor: pointer; padding: 4px; margin-top: 4px; }
.mobile-close-btn { display: none; background: transparent; border: 0; color: #94a3b8; cursor: pointer; position: absolute; top: 18px; right: 14px; }
.sidebar-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(2px); z-index: 999; }

/* DARK MODE OVERRIDES */
html.dark-theme body { background-color: #0b1220; }
html.dark-theme .admin-page { background: #0b1220; color: #f8fafc; }
html.dark-theme .admin-sidebar { background: #111c33; border-right: 1px solid #1e293b; }
html.dark-theme .brand b, html.dark-theme .mini-user b { color: #f8fafc; }
html.dark-theme .nav { color: #94a3b8; }
html.dark-theme .nav:hover, html.dark-theme .nav.active { background: #1d4ed8; color: #fff; }
html.dark-theme .mini-user { border-top-color: #1e293b; }
html.dark-theme .logout { border-color: #334155; background: #0f172a; color: #cbd5e1; }
html.dark-theme .topbar h1 { color: #f8fafc; }
html.dark-theme .topbar p { color: #94a3b8; }
html.dark-theme .stat, html.dark-theme .panel { background: #1e293b; border-color: #334155; box-shadow: 0 12px 32px rgba(0,0,0,.2); }
html.dark-theme .stat small { color: #cbd5e1; }
html.dark-theme .stat strong, html.dark-theme .panel-head h2, html.dark-theme .grow b, html.dark-theme .user-cell b, html.dark-theme .audit-row b, html.dark-theme .modal h2 { color: #f8fafc; }
html.dark-theme .stat span, html.dark-theme .panel-head p, html.dark-theme .grow span, html.dark-theme .user-cell span, html.dark-theme .audit-row span, html.dark-theme .audit-row time, html.dark-theme .modal p, html.dark-theme .note { color: #94a3b8; }
html.dark-theme .secondary { background: #1e293b; border-color: #334155; color: #f8fafc; }
html.dark-theme .secondary:hover:not(:disabled) { background: #334155; }
html.dark-theme .filters input, html.dark-theme .filters select, html.dark-theme .role-select, html.dark-theme .modal input { background: #0f172a; border-color: #334155; color: #f8fafc; }
html.dark-theme .filters input::placeholder { color: #64748b; }
html.dark-theme th { background: #0f172a; color: #cbd5e1; border-top-color: #334155; }
html.dark-theme th, html.dark-theme td { border-top-color: #334155; color: #cbd5e1; }
html.dark-theme .bar { background: #0f172a; }
html.dark-theme .checks div { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .action-list button { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .action-list button:hover:not(:disabled) { background: #1e293b; border-color: #64748b; }
html.dark-theme .note { background: #0f172a; border-color: #334155; }
html.dark-theme .modal { background: #1e293b; border: 1px solid #334155; }
html.dark-theme .icon-btn { background: #0f172a; border-color: #334155; color: #cbd5e1; }
html.dark-theme .empty { color: #64748b; }
html.dark-theme .audit-icon.good-bg { background: #064e3b; color: #34d399; }
html.dark-theme .audit-icon.bad-bg { background: #7f1d1d; color: #f87171; }
html.dark-theme .hamburger-btn { color: #f8fafc; }
html.dark-theme .loading { background: #0b1220; color: #cbd5e1; }

@media(max-width:1100px){
  .stat-grid{grid-template-columns:repeat(3,1fr)}
  .two-col{grid-template-columns:1fr}
}
@media(max-width:850px){
  .hamburger-btn { display: block; }
  .mobile-close-btn { display: block; }
  .admin-sidebar {
    position: fixed; top: 0; bottom: 0; left: 0; width: min(300px, 85vw); z-index: 1000;
    transform: translateX(-100%); transition: transform 0.25s ease; overflow-y: auto;
  }
  .admin-sidebar.open { transform: translateX(0); }
  .admin-main{padding:18px}
  .topbar{flex-direction:column}
  .stat-grid{grid-template-columns:repeat(2,1fr)}
  .filters{grid-template-columns:1fr}
  .presence-row{grid-template-columns:36px 1fr 70px}
}
@media(max-width:560px){
  .stat-grid{grid-template-columns:1fr}
  .top-actions{width:100%}
  .secondary,.online-badge{flex:1}
  .presence-row span:nth-last-child(2),.presence-row>b{display:none}
}
`;