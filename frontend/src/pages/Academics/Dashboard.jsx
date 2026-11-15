import React, { useState, useEffect } from 'react';
import { 
  GraduationCap, BookOpen, Trophy, LayoutDashboard, Search, Bell, 
  Menu, X, Moon, Sun, LogOut, Plus, FileText, Settings, CheckCircle2, 
  Clock, Play, CheckSquare, Edit3
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer, PieChart, Pie, Cell 
} from 'recharts';
import { secureFetch } from '../../auth/authApi';

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchStats = async () => {
  try {
    const res = await secureFetch('/api/academic/stats');
    if (!res.ok) return { totalExams: 0, totalStudents: 0, averageScore: 0, grades: [] };
    return await res.json();
  } catch { return { totalExams: 0, totalStudents: 0, averageScore: 0, grades: [] }; }
};

const fetchExams = async () => {
  try {
    const res = await secureFetch('/api/academic/exams');
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
};

const fetchCurriculum = async () => {
  try {
    const res = await secureFetch('/api/academic/curriculum');
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
};

const fetchGradingScale = async () => {
  try {
    const res = await secureFetch('/api/academic/grading-scale');
    if (!res.ok) return { name: 'Default CBC Scale', ranges: [] };
    return await res.json();
  } catch { return { name: 'Default CBC Scale', ranges: [] }; }
};

export default function AcademicDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Data State
  const [stats, setStats] = useState({ totalExams: 0, totalStudents: 0, averageScore: 0, grades: [] });
  const [exams, setExams] = useState([]);
  const [curriculum, setCurriculum] = useState([]);
  const [scale, setScale] = useState({ name: '', ranges: [] });
  const [isSavingScale, setIsSavingScale] = useState(false);
  
  // Rankings State
  const [selectedExamId, setSelectedExamId] = useState('');
  const [rankings, setRankings] = useState([]);
  const [isLoadingRankings, setIsLoadingRankings] = useState(false);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [formData, setFormData] = useState({ title: '', stream: 'Form 1', subject: '', date: '', maxMarks: 100 });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  const loadData = async () => {
    const [sData, eData, cData, scData] = await Promise.all([
      fetchStats(), fetchExams(), fetchCurriculum(), fetchGradingScale()
    ]);
    setStats(sData);
    setExams(eData);
    setCurriculum(cData);
    setScale(scData);
    if (eData.length > 0) setSelectedExamId(eData[0]._id);
  };

  useEffect(() => { loadData(); }, []);

  // Fetch rankings when an exam is selected
  useEffect(() => {
    if (!selectedExamId) return;
    const loadRankings = async () => {
      setIsLoadingRankings(true);
      try {
        const res = await secureFetch(`/api/academic/rankings?examId=${selectedExamId}`);
        if (res.ok) setRankings(await res.json());
        else setRankings([]);
      } catch { setRankings([]); }
      finally { setIsLoadingRankings(false); }
    };
    loadRankings();
  }, [selectedExamId]);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  const handleCreateExam = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await secureFetch('/api/academic/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      if (res.ok) {
        setIsCreateModalOpen(false);
        setFormData({ title: '', stream: 'Form 1', subject: '', date: '', maxMarks: 100 });
        loadData();
      }
    } catch (err) { console.error(err); }
    finally { setIsSubmitting(false); }
  };

  const handlePublishMaster = async (examId) => {
    if (!window.confirm('Are you sure you want to publish these results? Students will see them immediately.')) return;
    try {
      const res = await secureFetch(`/api/academic/exams/${examId}/publish`, { method: 'PATCH' });
      const data = await res.json();
      if (res.ok) {
        alert('Master exam results published to all students!');
        loadData();
      } else {
        alert(data.message);
      }
    } catch (err) { alert('Failed to publish.'); }
  };

  const handleSaveScale = async () => {
    setIsSavingScale(true);
    try {
      const res = await secureFetch('/api/academic/grading-scale', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scale)
      });
      if (res.ok) alert('Grading scale saved successfully!');
    } catch (err) { alert('Failed to save scale.'); }
    finally { setIsSavingScale(false); }
  };

  const handleUpdateCurriculum = async (id, currentStatus) => {
    const nextStatus = currentStatus === 'Pending' ? 'In Progress' : currentStatus === 'In Progress' ? 'Completed' : 'Pending';
    try {
      const res = await secureFetch(`/api/academic/curriculum/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      if (res.ok) loadData();
    } catch (err) { console.error(err); }
  };

  const handleScaleChange = (index, field, value) => {
    const newRanges = [...scale.ranges];
    newRanges[index][field] = field === 'grade' ? value : Number(value);
    setScale({ ...scale, ranges: newRanges });
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'exams', label: 'Exams & Grading', icon: FileText },
    { id: 'rankings', label: 'Rankings', icon: Trophy },
    { id: 'curriculum', label: 'Curriculum', icon: BookOpen },
    { id: 'scale', label: 'Grading Scale', icon: Edit3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Chart Data
  const chartData = [
    { name: 'Math', score: 75 }, { name: 'English', score: 82 }, 
    { name: 'Science', score: 68 }, { name: 'History', score: 90 }
  ];

  const gradeData = stats.grades.length > 0 
    ? stats.grades.map(g => ({ name: g._id, value: g.count }))
    : [{ name: 'No Data', value: 1 }];
    
  const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6'];

  return (
    <div className="ac-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="ac-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`ac-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="ac-brand">
          <div className="ac-logo">S</div>
          <div>
            <h1>SomeshaKakuma</h1>
            <p>Academic Portal</p>
          </div>
          <button className="ac-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="ac-nav">
          <p className="ac-nav-label">Academic Menu</p>
          {navItems.map(item => (
            <button 
              key={item.id} 
              className={`ac-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="ac-sidebar-bottom">
          <div className="ac-user-mini">
            <div className="ac-avatar">{user.name?.charAt(0) || 'A'}</div>
            <div>
              <p>{user.name || 'Academic Director'}</p>
              <span>{user.email}</span>
            </div>
          </div>
          <button className="ac-logout" onClick={handleLogout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="ac-main">
        <header className="ac-topbar">
          <div className="ac-topbar-left">
            <button className="ac-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <h2 className="ac-page-title">{navItems.find(n => n.id === activeTab)?.label}</h2>
          </div>
          <div className="ac-topbar-right">
            <button className="ac-icon-btn" onClick={() => setIsDark(!isDark)}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="ac-icon-btn"><Bell size={20} /></button>
            <div className="ac-profile-pic">{user.name?.charAt(0) || 'A'}</div>
          </div>
        </header>

        <div className="ac-content">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="ac-tab-content">
              <div className="ac-grid-kpi">
                <div className="ac-card kpi-card">
                  <div className="kpi-icon"><FileText size={22} /></div>
                  <div>
                    <p className="kpi-title">Total Exams</p>
                    <h3 className="kpi-value">{stats.totalExams}</h3>
                  </div>
                </div>
                <div className="ac-card kpi-card">
                  <div className="kpi-icon" style={{ background: '#d1fae5', color: '#10b981' }}><GraduationCap size={22} /></div>
                  <div>
                    <p className="kpi-title">Avg. Score</p>
                    <h3 className="kpi-value">{stats.averageScore}%</h3>
                  </div>
                </div>
                <div className="ac-card kpi-card">
                  <div className="kpi-icon" style={{ background: '#fef3c7', color: '#d97706' }}><Trophy size={22} /></div>
                  <div>
                    <p className="kpi-title">Pass Rate</p>
                    <h3 className="kpi-value">{stats.passRate}</h3>
                  </div>
                </div>
              </div>

              <div className="ac-grid-charts">
                <div className="ac-card">
                  <h3 className="ac-card-title">Subject Performance</h3>
                  <div className="ac-chart-container">
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--ac-border)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} />
                        <YAxis axisLine={false} tickLine={false} />
                        <RechartsTooltip cursor={{ fill: 'transparent' }} />
                        <Bar dataKey="score" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="ac-card">
                  <h3 className="ac-card-title">Grade Distribution</h3>
                  <div className="ac-chart-container pie">
                    <ResponsiveContainer width="100%" height={250}>
                      <PieChart>
                        <Pie data={gradeData} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                          {gradeData.map((entry, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}
                        </Pie>
                        <RechartsTooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* EXAMS TAB */}
          {activeTab === 'exams' && (
            <div className="ac-card">
              <div className="ac-table-header">
                <div>
                  <h3 className="ac-card-title">Master Exams Schedule</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--ac-muted)' }}>Schedule and manage exams for all streams.</p>
                </div>
                <button className="ac-btn primary" onClick={() => setIsCreateModalOpen(true)}>
                  <Plus size={16} /> Create Master Exam
                </button>
              </div>

              <div className="ac-table-wrapper">
                <table className="ac-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Exam Title</th>
                      <th>Stream</th>
                      <th>Subject</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.length > 0 ? exams.map(e => (
                      <tr key={e._id}>
                        <td>{new Date(e.date).toLocaleDateString()}</td>
                        <td><b>{e.title}</b></td>
                        <td><span className="ac-badge neutral">{e.stream}</span></td>
                        <td>{e.subject}</td>
                        <td>
                          <span className={`ac-badge ${e.status === 'Published' ? 'success' : e.status === 'Grading' ? 'warning' : 'neutral'}`}>
                            {e.status}
                          </span>
                        </td>
                        <td>
                          {e.type === 'Master' && e.status !== 'Published' ? (
                            <button className="ac-btn primary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => handlePublishMaster(e._id)}>
                              Publish Results
                            </button>
                          ) : e.status === 'Published' ? (
                            <span style={{ fontSize: '13px', color: 'var(--ac-muted)' }}>Published</span>
                          ) : (
                            <span style={{ fontSize: '13px', color: 'var(--ac-muted)' }}>Awaiting Instructor</span>
                          )}
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="6" className="ac-empty">No exams scheduled yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* RANKINGS TAB */}
          {activeTab === 'rankings' && (
            <div className="ac-card">
              <div className="ac-table-header">
                <div>
                  <h3 className="ac-card-title">Exam Rankings</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--ac-muted)' }}>View student performance for a specific exam.</p>
                </div>
                <select 
                  className="ac-select" 
                  value={selectedExamId} 
                  onChange={e => setSelectedExamId(e.target.value)}
                >
                  <option value="" disabled>Select an Exam</option>
                  {exams.map(e => <option key={e._id} value={e._id}>{e.title} ({e.stream})</option>)}
                </select>
              </div>

              <div className="ac-table-wrapper">
                <table className="ac-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Student Name</th>
                      <th>Marks Obtained</th>
                      <th>Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoadingRankings ? (
                      <tr><td colSpan="4" className="ac-empty">Loading rankings...</td></tr>
                    ) : rankings.length > 0 ? rankings.map(r => (
                      <tr key={r.rank}>
                        <td><b>#{r.rank}</b></td>
                        <td>{r.studentName}</td>
                        <td>{r.marks}</td>
                        <td>
                          <span className={`ac-badge ${r.grade === 'A' || r.grade === 'EE' ? 'success' : r.grade === 'E' || r.grade === 'BE' ? 'danger' : 'neutral'}`}>
                            {r.grade}
                          </span>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="4" className="ac-empty">No results recorded for this exam yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CURRICULUM TAB */}
          {activeTab === 'curriculum' && (
            <div className="ac-card">
              <div className="ac-table-header">
                <h3 className="ac-card-title">Curriculum Tracking</h3>
              </div>
              <div className="ac-table-wrapper">
                <table className="ac-table">
                  <thead>
                    <tr>
                      <th>Stream</th>
                      <th>Subject</th>
                      <th>Topic</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {curriculum.length > 0 ? curriculum.map(c => (
                      <tr key={c._id}>
                        <td><b>{c.stream}</b></td>
                        <td>{c.subject}</td>
                        <td>{c.topic}</td>
                        <td>
                          <button 
                            className={`ac-badge btn-badge ${c.status === 'Completed' ? 'success' : c.status === 'In Progress' ? 'warning' : 'neutral'}`}
                            onClick={() => handleUpdateCurriculum(c._id, c.status)}
                          >
                            {c.status === 'Completed' ? <CheckCircle2 size={12}/> : c.status === 'In Progress' ? <Clock size={12}/> : <Play size={12}/>}
                            {c.status}
                          </button>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="4" className="ac-empty">No curriculum data available.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* GRADING SCALE TAB */}
          {activeTab === 'scale' && (
            <div className="ac-card">
              <div className="ac-table-header">
                <div>
                  <h3 className="ac-card-title">CBC Grading Scale</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--ac-muted)' }}>Define how raw marks are converted to grades and points.</p>
                </div>
                <button className="ac-btn primary" onClick={handleSaveScale} disabled={isSavingScale}>
                  {isSavingScale ? 'Saving...' : 'Save Scale'}
                </button>
              </div>
              <div className="ac-table-wrapper">
                <table className="ac-table">
                  <thead>
                    <tr>
                      <th>Min Score</th>
                      <th>Max Score</th>
                      <th>Grade</th>
                      <th>Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scale.ranges.map((r, i) => (
                      <tr key={i}>
                        <td><input type="number" className="ac-input" value={r.min} onChange={(e) => handleScaleChange(i, 'min', e.target.value)} /></td>
                        <td><input type="number" className="ac-input" value={r.max} onChange={(e) => handleScaleChange(i, 'max', e.target.value)} /></td>
                        <td><input type="text" className="ac-input" value={r.grade} onChange={(e) => handleScaleChange(i, 'grade', e.target.value)} /></td>
                        <td><input type="number" className="ac-input" value={r.points} onChange={(e) => handleScaleChange(i, 'points', e.target.value)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SETTINGS TAB */}
          {activeTab === 'settings' && (
            <div className="ac-card">
              <div className="ac-empty" style={{ minHeight: '300px' }}>
                <Settings size={48} className="ac-empty-icon" style={{ color: 'var(--ac-primary)' }} />
                <h4 style={{ fontSize: '18px', fontWeight: 'bold' }}>Academic Settings</h4>
                <p>Configure term dates and academic calendar settings here.</p>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* CREATE EXAM MODAL */}
      {isCreateModalOpen && (
        <div className="ac-modal-backdrop">
          <form className="ac-modal" onSubmit={handleCreateExam}>
            <div className="ac-modal-header">
              <h2>Create Master Exam</h2>
              <button type="button" onClick={() => setIsCreateModalOpen(false)} className="ac-icon-btn"><X size={20} /></button>
            </div>

            <div className="ac-form-group">
              <label>Exam Title</label>
              <input type="text" required value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} placeholder="e.g. End of Term 1 Exam" />
            </div>
            <div className="ac-form-group">
              <label>Stream</label>
              <select value={formData.stream} onChange={e => setFormData({ ...formData, stream: e.target.value })}>
                <option value="Form 1">Form 1</option>
                <option value="Form 2">Form 2</option>
                <option value="Form 3">Form 3</option>
                <option value="Form 4">Form 4</option>
              </select>
            </div>
            <div className="ac-form-group">
              <label>Subject</label>
              <input type="text" required value={formData.subject} onChange={e => setFormData({ ...formData, subject: e.target.value })} placeholder="e.g. Mathematics" />
            </div>
            <div className="ac-form-group">
              <label>Date</label>
              <input type="date" required value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} />
            </div>

            <div className="ac-modal-footer">
              <button type="button" className="ac-btn secondary" onClick={() => setIsCreateModalOpen(false)}>Cancel</button>
              <button type="submit" className="ac-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Scheduling...' : 'Schedule Exam'}</button>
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
    --ac-bg: #f8fafc;
    --ac-surface: #ffffff;
    --ac-text: #0f172a;
    --ac-muted: #64748b;
    --ac-border: #e2e8f0;
    --ac-primary: #4f46e5;
  }
  .dark {
    --ac-bg: #0f172a;
    --ac-surface: #1e293b;
    --ac-text: #f8fafc;
    --ac-muted: #94a3b8;
    --ac-border: #334155;
  }
  * { box-sizing: border-box; }
  .ac-wrapper { display: flex; min-height: 100vh; background: var(--ac-bg); color: var(--ac-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  
  .ac-sidebar { width: 260px; background: var(--ac-surface); border-right: 1px solid var(--ac-border); display: flex; flex-direction: column; position: fixed; inset-y: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .ac-sidebar { position: static; transform: translateX(0); } }
  .ac-sidebar.open { transform: translateX(0); }
  .ac-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--ac-border); }
  .ac-logo { width: 40px; height: 40px; background: var(--ac-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .ac-brand h1 { font-size: 16px; font-weight: 700; margin: 0; }
  .ac-brand p { font-size: 12px; color: var(--ac-muted); margin: 0; }
  .ac-close-btn { display: none; background: none; border: none; color: var(--ac-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .ac-close-btn { display: block; } }
  
  .ac-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .ac-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--ac-muted); margin-bottom: 12px; padding-left: 12px; }
  .ac-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--ac-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .ac-nav-item:hover { background: var(--ac-bg); color: var(--ac-text); }
  .ac-nav-item.active { background: var(--ac-primary); color: #fff; }
  
  .ac-sidebar-bottom { padding: 20px; border-top: 1px solid var(--ac-border); }
  .ac-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .ac-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--ac-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .ac-user-mini p { font-size: 13px; font-weight: 600; margin: 0; }
  .ac-user-mini span { font-size: 11px; color: var(--ac-muted); }
  .ac-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--ac-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--ac-muted); cursor: pointer; }
  .ac-logout:hover { color: #ef4444; border-color: #ef4444; }

  .ac-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .ac-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--ac-surface); border-bottom: 1px solid var(--ac-border); }
  .ac-topbar-left { display: flex; align-items: center; gap: 16px; }
  .ac-menu-btn { display: block; background: none; border: none; color: var(--ac-text); cursor: pointer; }
  @media (min-width: 1024px) { .ac-menu-btn { display: none; } }
  .ac-page-title { font-size: 18px; font-weight: 700; margin: 0; }
  .ac-topbar-right { display: flex; align-items: center; gap: 16px; }
  .ac-icon-btn { background: none; border: none; color: var(--ac-muted); cursor: pointer; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
  .ac-icon-btn:hover { background: var(--ac-bg); }
  .ac-profile-pic { width: 36px; height: 36px; border-radius: 50%; background: var(--ac-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }

  .ac-content { padding: 24px; flex: 1; overflow-y: auto; }
  .ac-card { background: var(--ac-surface); border: 1px solid var(--ac-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .ac-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }

  .ac-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
  .kpi-card { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 0; }
  .kpi-icon { width: 48px; height: 48px; border-radius: 12px; background: #e0e7ff; color: var(--ac-primary); display: grid; place-items: center; }
  .dark .kpi-icon { background: #312e81; color: #a5b4fc; }
  .kpi-title { font-size: 13px; color: var(--ac-muted); margin: 0 0 4px 0; font-weight: 500; }
  .kpi-value { font-size: 24px; font-weight: 800; margin: 0; }

  .ac-grid-charts { display: grid; grid-template-columns: 1fr; gap: 24px; }
  @media (min-width: 1024px) { .ac-grid-charts { grid-template-columns: 1fr 1fr; } }
  .ac-chart-container { position: relative; width: 100%; height: 250px; }
  .ac-chart-container.pie { display: flex; justify-content: center; align-items: center; }

  .ac-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 16px; }
  .ac-table-wrapper { overflow-x: auto; }
  .ac-table { width: 100%; border-collapse: collapse; text-align: left; }
  .ac-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--ac-muted); border-bottom: 2px solid var(--ac-border); text-transform: uppercase; }
  .ac-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--ac-border); }
  .ac-table tr:last-child td { border-bottom: none; }
  .ac-empty { text-align: center; padding: 40px !important; color: var(--ac-muted); font-size: 14px; }

  .ac-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; }
  .ac-badge.neutral { background: var(--ac-bg); color: var(--ac-text); border: 1px solid var(--ac-border); }
  .ac-badge.success { background: #d1fae5; color: #065f46; }
  .ac-badge.warning { background: #fef3c7; color: #92400e; }
  .ac-badge.danger { background: #fee2e2; color: #991b1b; }
  .dark .ac-badge.success { background: #064e3b; color: #34d399; }
  .dark .ac-badge.warning { background: #78350f; color: #fbbf24; }
  .dark .ac-badge.danger { background: #7f1d1d; color: #f87171; }
  
  .btn-badge { cursor: pointer; border: none; outline: none; transition: 0.2s; }
  .btn-badge:hover { opacity: 0.8; }

  .ac-select { padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ac-border); background: var(--ac-surface); color: var(--ac-text); outline: none; font-size: 14px; }
  .ac-input { width: 80px; padding: 8px 12px; border-radius: 6px; border: 1px solid var(--ac-border); background: var(--ac-bg); color: var(--ac-text); font-size: 14px; outline: none; }
  .ac-input:focus { border-color: var(--ac-primary); }

  .ac-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .ac-btn.primary { background: var(--ac-primary); color: #fff; }
  .ac-btn.primary:hover { background: #4338ca; }
  .ac-btn.secondary { background: var(--ac-bg); color: var(--ac-text); }
  .ac-btn:disabled { opacity: 0.6; cursor: not-allowed; }

  .ac-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .ac-modal { background: var(--ac-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; }
  .ac-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .ac-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; }
  .ac-form-group { margin-bottom: 16px; }
  .ac-form-group label { display: block; font-size: 13px; font-weight: 600; color: var(--ac-muted); margin-bottom: 6px; }
  .ac-form-group input, .ac-form-group select { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ac-border); background: var(--ac-bg); color: var(--ac-text); font-size: 14px; outline: none; }
  .ac-form-group input:focus, .ac-form-group select:focus { border-color: var(--ac-primary); }
  .ac-modal-footer { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; }
  
  .ac-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 40; }
`;