import { useState, useEffect, useCallback } from 'react';
import { Wallet, RefreshCw, AlertCircle } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import FeeStructureSetup from './FeeStructureSetup';
import StudentsReceipts from './StudentsReceipts';

export default function FinanceTab() {
  const [subTab, setSubTab] = useState('overview');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await secureFetch(`/api/sch-admin/finance/overview?academicYear=${year}`);
      if (!res.ok) throw new Error('Failed to load overview.');
      setOverview(await res.json());
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [year]);

  useEffect(() => { load(); }, [load]);

  const subTabs = [
    { id: 'overview',    label: 'Overview' },
    { id: 'structures',  label: 'Fee Structure' },
    { id: 'leaderboard', label: 'Class Leaderboard' },
    { id: 'students',    label: 'Students & Receipts' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="sa-card" style={{ paddingBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2 className="sa-card-title" style={{ margin: 0 }}>Finance & Fees</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 12, color: 'var(--sa-muted)' }}>Academic year</label>
            <input type="number" value={year} onChange={(e) => setYear(e.target.value)}
              style={{ width: 90, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }} />
            <button className="sa-btn secondary" onClick={load} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> {loading ? '…' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="acad-sub-tabs" style={{ marginTop: 16, marginBottom: 0 }}>
          {subTabs.map(t => (
            <button key={t.id} className={`acad-sub-tab ${subTab === t.id ? 'active' : ''}`} onClick={() => setSubTab(t.id)}>{t.label}</button>
          ))}
        </div>
      </div>

      {error && <div className="sa-alert"><AlertCircle size={14} /> {error}</div>}

      {subTab === 'overview' && overview && <Overview overview={overview} />}
      {subTab === 'structures' && <FeeStructureSetup academicYear={year} onChanged={load} />}
      {subTab === 'leaderboard' && overview && (
        <Leaderboard perClass={overview.perClass} onOpenClass={(classId) => setSubTab('students')} />
      )}
      {subTab === 'students' && <StudentsReceipts academicYear={year} classes={null} />}
    </div>
  );
}

// ── Overview ───────────────────────────────────────────────
function Overview({ overview }) {
  const { kpis, perClass, monthly, academicYear } = overview;
  const fmt = (n) => `KES ${Number(n || 0).toLocaleString()}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
        <KPI label="Expected" value={fmt(kpis.expected)} sub={`${kpis.studentCount} students · ${academicYear}`} accent="#4f46e5" />
        <KPI label="Collected" value={fmt(kpis.collected)} sub="Successful payments" accent="#10b981" />
        <KPI label="Outstanding" value={fmt(kpis.outstanding)} sub="Arrears" accent="#ef4444" />
        <KPI label="Collection Rate" value={`${kpis.rate}%`} sub="Of expected" accent="#f59e0b" />
      </div>

      <div className="sa-card">
        <h3 className="sa-card-title">Monthly collections (last 6 months)</h3>
        <MiniBar data={monthly} dataKey="Income" color="#10b981" />
      </div>

      <div className="sa-card">
        <h3 className="sa-card-title">Expected vs Collected by class</h3>
        <MiniBar
          data={perClass.map(c => ({ name: c.className, Expected: c.expected, Collected: c.collected }))}
          dataKeys={[{ key: 'Expected', color: '#cbd5e1' }, { key: 'Collected', color: '#4f46e5' }]}
        />
      </div>
    </div>
  );
}

function KPI({ label, value, sub, accent }) {
  return (
    <div className="sa-card" style={{ borderLeft: `4px solid ${accent}`, padding: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sa-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, margin: '6px 0 2px' }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--sa-muted)' }}>{sub}</div>
    </div>
  );
}

function MiniBar({ data, dataKey, dataKeys, color }) {
  // Recharts is already loaded in Dashboard bundle
  const R = require('recharts');
  const keys = dataKeys || [{ key: dataKey, color }];
  return (
    <R.ResponsiveContainer width="100%" height={260}>
      <R.BarChart data={data}>
        <R.CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
        <R.XAxis dataKey="name" axisLine={false} tickLine={false} />
        <R.YAxis axisLine={false} tickLine={false} />
        <R.Tooltip />
        <R.Legend />
        {keys.map(k => <R.Bar key={k.key} dataKey={k.key} fill={k.color} radius={[4, 4, 0, 0]} />)}
      </R.BarChart>
    </R.ResponsiveContainer>
  );
}

// ── Leaderboard ────────────────────────────────────────────
function Leaderboard({ perClass, onOpenClass }) {
  const fmt = (n) => `KES ${Number(n || 0).toLocaleString()}`;
  return (
    <div className="sa-card">
      <h3 className="sa-card-title">Class leaderboard</h3>
      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead>
            <tr>
              <th>Class</th><th>Expected</th><th>Collected</th><th>Outstanding</th>
              <th>Rate</th><th>Students</th><th>Fully Paid</th><th>Partial</th><th>Unpaid</th>
            </tr>
          </thead>
          <tbody>
            {perClass.length === 0 && <tr><td colSpan="9" className="sa-empty">No fee structures set up yet.</td></tr>}
            {perClass.map(c => (
              <tr key={String(c.classId)} style={{ cursor: 'pointer' }} onClick={() => onOpenClass(c.classId)}>
                <td><b>{c.className}</b></td>
                <td>{fmt(c.expected)}</td>
                <td>{fmt(c.collected)}</td>
                <td style={{ color: c.outstanding > 0 ? '#ef4444' : 'inherit' }}>{fmt(c.outstanding)}</td>
                <td>
                  <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontWeight: 800, fontSize: 11,
                    background: c.rate >= 80 ? '#d1fae5' : c.rate >= 40 ? '#fef3c7' : '#fee2e2',
                    color: c.rate >= 80 ? '#065f46' : c.rate >= 40 ? '#92400e' : '#991b1b' }}>
                    {c.rate}%
                  </span>
                </td>
                <td>{c.students}</td>
                <td>{c.fullyPaid}</td><td>{c.partial}</td><td>{c.unpaid}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}