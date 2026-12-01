import { useEffect, useState } from 'react';
import {
  X, RefreshCw, ArrowLeft, Users, UserCheck,
  TrendingUp, BarChart3, Award, AlertCircle,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, LineChart, Line, CartesianGrid,
} from 'recharts';
import { secureFetch } from '../../auth/authApi';

const COLORS = {
  male: '#3b82f6',
  female: '#ec4899',
  other: '#a855f7',
  primary: '#6366f1',
};

export default function ClassNStreams({ streamId, onClose, onBack }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!streamId) return;
    let mounted = true;
    void Promise.resolve().then(() => {
      if (!mounted) return undefined;
      setLoading(true);
      setError('');
      return secureFetch(`/api/sch-admin/academics/streams/${streamId}/stats`)
        .then((res) => res.json().catch(() => ({})).then((d) => ({ res, d })))
        .then(({ res, d }) => {
          if (!mounted) return;
          if (!res.ok) throw new Error(d.message || 'Unable to load stats.');
          setData(d);
        })
        .catch((err) => {
          if (mounted) setError(err.message || 'Unable to load stats.');
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    });
    return () => { mounted = false; };
  }, [streamId, reloadKey]);

  const handleClose = () => {
    if (onClose) onClose();
    else if (onBack) onBack();
  };

  const genderData = data ? [
    { name: 'Male', value: data.genderDistribution.male, fill: COLORS.male },
    { name: 'Female', value: data.genderDistribution.female, fill: COLORS.female },
    ...(data.genderDistribution.other > 0 ? [{ name: 'Other', value: data.genderDistribution.other, fill: COLORS.other }] : []),
  ] : [];

  return (
    <div className="cns-shell">
      <style>{css}</style>

      <div className="cns-orb cns-orb-1" />
      <div className="cns-orb cns-orb-2" />
      <div className="cns-orb cns-orb-3" />

      <div className="cns-container">
        <header className="cns-header">
          <div className="cns-header-left">
            {(onBack || onClose) && (
              <button className="cns-back" onClick={handleClose} title="Close">
                <ArrowLeft size={18} />
              </button>
            )}
            <div>
              <div className="cns-eyebrow">CLASS STREAM</div>
              <h1>{data?.stream?.label || 'Loading…'}</h1>
              <p>Class teacher, gender balance, subject coverage, and academic performance.</p>
            </div>
          </div>
          <div className="cns-header-right">
            <button className="cns-refresh" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'cns-spin' : ''} />
              {loading ? 'Loading…' : 'Refresh'}
            </button>
            {onClose && (
              <button className="cns-close" onClick={onClose} title="Close">
                <X size={18} />
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="cns-error"><AlertCircle size={16} /> {error}</div>
        )}

        {loading && !data && (
          <div className="cns-loading">
            <div className="cns-spinner" />
            <p>Loading stream statistics…</p>
          </div>
        )}

        {!loading && data && (
          <>
            <div className="cns-top-grid">
              <div className="cns-glass cns-teacher">
                <div className="cns-section-head">
                  <UserCheck size={16} />
                  <h3>Class Teacher</h3>
                </div>
                {data.classTeacher ? (
                  <div className="cns-teacher-body">
                    <div className="cns-teacher-avatar">
                      {data.classTeacher.photoUrl || data.classTeacher.avatar ? (
                        <img src={data.classTeacher.photoUrl || data.classTeacher.avatar} alt="" />
                      ) : (
                        (data.classTeacher.name || 'T').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div>
                      <p className="cns-teacher-name">{data.classTeacher.name}</p>
                      <p className="cns-teacher-email">{data.classTeacher.email}</p>
                    </div>
                  </div>
                ) : (
                  <p className="cns-empty-inline">No class teacher assigned.</p>
                )}
              </div>

              <div className="cns-glass cns-stat-total">
                <div className="cns-section-head">
                  <Users size={16} />
                  <h3>Total Students</h3>
                </div>
                <p className="cns-big-number">{data.totalStudents}</p>
                <p className="cns-note">enrolled in this stream</p>
              </div>
            </div>

            <div className="cns-two-col">
              <div className="cns-glass">
                <div className="cns-section-head">
                  <BarChart3 size={16} />
                  <h3>Gender Distribution</h3>
                </div>
                {data.totalStudents === 0 ? (
                  <p className="cns-empty-inline">No students yet.</p>
                ) : (
                  <div className="cns-chart">
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={genderData} barCategoryGap={32}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.15)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: 'rgba(15,23,42,0.9)', border: 'none', borderRadius: 10, color: '#fff' }} />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                          {genderData.map((g, i) => <Cell key={i} fill={g.fill} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <div className="cns-legend">
                  {genderData.map((g) => (
                    <span key={g.name} className="cns-legend-item">
                      <i style={{ background: g.fill }} /> {g.name} · {g.value}
                    </span>
                  ))}
                </div>
              </div>

              <div className="cns-glass">
                <div className="cns-section-head">
                  <Award size={16} />
                  <h3>Subject Coverage</h3>
                </div>
                {data.subjects.length === 0 ? (
                  <p className="cns-empty-inline">No subjects assigned to this stream yet.</p>
                ) : (
                  <div className="cns-subject-list">
                    {data.subjects.map((s) => (
                      <div className="cns-subject-row" key={s.classSubjectId}>
                        <div className="cns-subject-meta">
                          <b>{s.name}</b>
                          {s.code && <span className="cns-code">{s.code}</span>}
                          {s.isMandatory && <span className="cns-badge">Mandatory</span>}
                        </div>
                        <div className="cns-subject-progress">
                          <div className="cns-bar">
                            <div className="cns-bar-fill" style={{ width: `${s.percentage}%` }} />
                          </div>
                          <span className="cns-bar-label">
                            {s.enrolledCount}/{data.totalStudents} · {s.percentage}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="cns-glass cns-full">
              <div className="cns-section-head">
                <TrendingUp size={16} />
                <h3>Performance Over Time</h3>
              </div>
              {data.performance.length === 0 ? (
                <p className="cns-empty-inline">No exam results recorded for this stream yet.</p>
              ) : (
                <div className="cns-chart">
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={data.performance} margin={{ top: 8, right: 20, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.15)" />
                      <XAxis
                        dataKey="examTitle"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#94a3b8', fontSize: 10 }}
                        angle={-20}
                        textAnchor="end"
                        height={60}
                      />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} domain={[0, 100]} />
                      <Tooltip
                        contentStyle={{ background: 'rgba(15,23,42,0.9)', border: 'none', borderRadius: 10, color: '#fff' }}
                        formatter={(val) => [`${val}%`, 'Average']}
                      />
                      <Line
                        type="monotone"
                        dataKey="averagePercentage"
                        stroke={COLORS.primary}
                        strokeWidth={3}
                        dot={{ r: 5, fill: COLORS.primary }}
                        activeDot={{ r: 7 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const css = `
.cns-shell { position: fixed; inset: 0; z-index: 150; background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%); overflow-y: auto; padding: 24px; font-family: Inter, system-ui, sans-serif; color: #f8fafc; }
.cns-orb { position: fixed; border-radius: 50%; filter: blur(120px); opacity: 0.35; pointer-events: none; z-index: 0; }
.cns-orb-1 { width: 500px; height: 500px; background: #6366f1; top: -100px; left: -100px; }
.cns-orb-2 { width: 600px; height: 600px; background: #ec4899; bottom: -200px; right: -100px; opacity: 0.25; }
.cns-orb-3 { width: 400px; height: 400px; background: #3b82f6; top: 40%; left: 40%; opacity: 0.15; }
.cns-container { position: relative; z-index: 1; max-width: 1280px; margin: 0 auto; display: grid; gap: 20px; }
.cns-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
.cns-header-left { display: flex; align-items: flex-start; gap: 12px; }
.cns-back, .cns-close { width: 38px; height: 38px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.05); backdrop-filter: blur(20px); color: #f8fafc; cursor: pointer; display: grid; place-items: center; transition: all 0.15s ease; }
.cns-back:hover, .cns-close:hover { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.3); }
.cns-eyebrow { font-size: 10px; font-weight: 900; letter-spacing: 0.14em; color: #a5b4fc; margin-bottom: 4px; }
.cns-header h1 { margin: 0; font-size: 26px; font-weight: 800; color: #f8fafc; letter-spacing: -0.02em; }
.cns-header p { margin: 4px 0 0; font-size: 13px; color: #cbd5e1; }
.cns-header-right { display: flex; gap: 8px; align-items: center; }
.cns-refresh { display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.05); backdrop-filter: blur(20px); color: #f8fafc; font-size: 12px; font-weight: 700; cursor: pointer; }
.cns-refresh:hover:not(:disabled) { background: rgba(255,255,255,0.12); }
.cns-refresh:disabled { opacity: 0.6; cursor: not-allowed; }
.cns-spin { animation: cns-spin 0.8s linear infinite; }
@keyframes cns-spin { to { transform: rotate(360deg); } }
.cns-error { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-radius: 12px; background: rgba(239,68,68,0.15); border: 1px solid rgba(239,68,68,0.35); color: #fca5a5; font-size: 13px; backdrop-filter: blur(20px); }
.cns-loading { display: grid; place-items: center; gap: 12px; padding: 80px 20px; color: #cbd5e1; font-size: 13px; }
.cns-spinner { width: 36px; height: 36px; border: 3px solid rgba(255,255,255,0.15); border-top-color: #818cf8; border-radius: 50%; animation: cns-spin 0.8s linear infinite; }

.cns-glass { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 22px; backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); box-shadow: 0 8px 32px rgba(0,0,0,0.2); }
.cns-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; color: #a5b4fc; }
.cns-section-head h3 { margin: 0; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #cbd5e1; }
.cns-top-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 20px; }
.cns-teacher-body { display: flex; align-items: center; gap: 14px; }
.cns-teacher-avatar { width: 56px; height: 56px; border-radius: 16px; background: linear-gradient(135deg, #6366f1, #ec4899); color: #fff; display: grid; place-items: center; font-size: 22px; font-weight: 900; overflow: hidden; flex-shrink: 0; }
.cns-teacher-avatar img { width: 100%; height: 100%; object-fit: cover; }
.cns-teacher-name { margin: 0; font-size: 16px; font-weight: 800; color: #f8fafc; }
.cns-teacher-email { margin: 2px 0 0; font-size: 12px; color: #94a3b8; }
.cns-big-number { margin: 8px 0 4px; font-size: 44px; font-weight: 900; background: linear-gradient(135deg, #a5b4fc, #f0abfc); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; line-height: 1; }
.cns-note { margin: 0; font-size: 12px; color: #94a3b8; }
.cns-empty-inline { margin: 0; font-size: 13px; color: #94a3b8; font-style: italic; }

.cns-two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.cns-chart { width: 100%; }
.cns-legend { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); }
.cns-legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: #cbd5e1; font-weight: 600; }
.cns-legend-item i { width: 10px; height: 10px; border-radius: 3px; }

.cns-subject-list { display: grid; gap: 8px; max-height: 320px; overflow-y: auto; padding-right: 4px; }
.cns-subject-row { display: grid; gap: 6px; padding: 10px 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; }
.cns-subject-meta { display: flex; align-items: center; gap: 8px; font-size: 13px; flex-wrap: wrap; }
.cns-subject-meta b { color: #f8fafc; font-weight: 700; }
.cns-code { font-size: 10px; font-weight: 800; color: #94a3b8; background: rgba(148,163,184,0.15); padding: 2px 6px; border-radius: 6px; letter-spacing: 0.04em; }
.cns-badge { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: rgba(99,102,241,0.2); color: #a5b4fc; border: 1px solid rgba(99,102,241,0.4); text-transform: uppercase; }
.cns-subject-progress { display: flex; align-items: center; gap: 10px; }
.cns-bar { flex: 1; height: 6px; background: rgba(255,255,255,0.08); border-radius: 3px; overflow: hidden; }
.cns-bar-fill { height: 100%; background: linear-gradient(90deg, #6366f1, #ec4899); border-radius: 3px; transition: width 0.3s ease; }
.cns-bar-label { font-size: 11px; color: #94a3b8; font-weight: 600; white-space: nowrap; }

.cns-full { grid-column: 1 / -1; }

@media (max-width: 900px) {
  .cns-top-grid, .cns-two-col { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .cns-shell { padding: 16px; }
  .cns-header h1 { font-size: 20px; }
  .cns-big-number { font-size: 34px; }
}
`;