import { useState, useEffect, useCallback } from 'react';
import { CreditCard, RefreshCw, CheckCircle2, Clock, Receipt, AlertCircle } from 'lucide-react';
import { secureFetch } from '../auth/authApi';
import PaymentForm from './PaymentForm';

export default function FeesTab() {
  const [fees, setFees] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError('');
    try {
      const res = await secureFetch('/api/student/fees');
      if (!res.ok) throw new Error('Failed to load fees.');
      setFees(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const handleRefresh = useCallback(() => load(true), [load]);

  if (loading) {
    return (
      <div className="fees-wrap">
        <style>{feesCss}</style>
        <div className="fees-loading">
          <div className="fees-spinner" />
          <p>Loading fees…</p>
        </div>
      </div>
    );
  }

  const currency = fees?.currency || 'KES';
  const totalAmount = fees?.totalAmount || 0;
  const totalPaid = fees?.totalPaid || 0;
  const balance = fees?.balance || 0;
  const paidPercent = totalAmount > 0 ? Math.min(100, Math.round((totalPaid / totalAmount) * 100)) : 0;

  return (
    <div className="fees-wrap">
      <style>{feesCss}</style>

      {error && (
        <div className="fees-error">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div className="fees-summary">
        <div className="fees-stat">
          <div className="fees-stat-icon blue"><CreditCard size={16} /></div>
          <div>
            <span>Total fees</span>
            <b>{currency} {totalAmount.toLocaleString()}</b>
          </div>
        </div>
        <div className="fees-stat">
          <div className="fees-stat-icon green"><CheckCircle2 size={16} /></div>
          <div>
            <span>Total paid</span>
            <b>{currency} {totalPaid.toLocaleString()}</b>
          </div>
        </div>
        <div className="fees-stat">
          <div className={`fees-stat-icon ${balance > 0 ? 'amber' : 'green'}`}>
            {balance > 0 ? <Clock size={16} /> : <CheckCircle2 size={16} />}
          </div>
          <div>
            <span>Balance</span>
            <b>{currency} {balance.toLocaleString()}</b>
          </div>
        </div>
      </div>

      {totalAmount > 0 && (
        <div className="fees-progress-card">
          <div className="fees-progress-head">
            <span>Fee progress</span>
            <b>{paidPercent}%</b>
          </div>
          <div className="fees-progress-bar">
            <div className="fees-progress-fill" style={{ width: `${paidPercent}%` }} />
          </div>
          {fees?.term && (
            <span className="fees-term">
              Term: {fees.term} {fees.academicYear ? `· ${fees.academicYear}` : ''}
            </span>
          )}
        </div>
      )}

      <div className="fees-layout">
        <div className="fees-form-col">
          <h3 className="fees-section-title">Make a payment</h3>
          <PaymentForm onPaymentComplete={handleRefresh} />
          <button className="fees-refresh" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh balance'}
          </button>
        </div>

        <div className="fees-history-col">
          <h3 className="fees-section-title">
            <Receipt size={14} /> Payment history
          </h3>
          {!fees?.history || fees.history.length === 0 ? (
            <div className="fees-empty">
              <Receipt size={28} />
              <p>No payments recorded yet.</p>
            </div>
          ) : (
            <ul className="fees-list">
              {fees.history.map((h) => (
                <li key={h._id} className="fees-item">
                  <div className="fees-item-top">
                    <b>{currency} {Number(h.amount).toLocaleString()}</b>
                    <span className="fees-item-badge">Success</span>
                  </div>
                  <div className="fees-item-meta">
                    {h.purpose && <span>{h.purpose}</span>}
                    {h.receipt && <span>#{h.receipt}</span>}
                  </div>
                  <span className="fees-item-date">
                    {new Date(h.paidAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

const feesCss = `
.fees-wrap {
  --fees-text: #0f172a;
  --fees-muted: #64748b;
  --fees-border: #e2e8f0;
  --fees-surface: #fff;
  --fees-bg: #f8fafc;
  font-family: Inter, system-ui, sans-serif;
  color: var(--fees-text);
  padding: 4px 18px 18px;
  display: flex; flex-direction: column; gap: 16px;
}
html.dark-theme .fees-wrap {
  --fees-text: #f8fafc;
  --fees-muted: #94a3b8;
  --fees-border: #334155;
  --fees-surface: #1e293b;
  --fees-bg: #0f172a;
}
.fees-loading {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; padding: 60px 20px; gap: 12px;
  color: var(--fees-muted); font-size: 13px;
}
.fees-spinner {
  width: 32px; height: 32px;
  border: 3px solid var(--fees-border); border-top-color: #16a34a;
  border-radius: 50%; animation: feesSpin 0.8s linear infinite;
}
@keyframes feesSpin { to { transform: rotate(360deg); } }
.spin { animation: feesSpin 0.8s linear infinite; }

.fees-error {
  display: flex; align-items: center; gap: 6px;
  padding: 10px 12px; border-radius: 8px;
  background: #fef2f2; color: #991b1b;
  border: 1px solid #fecaca; font-size: 12px;
}
html.dark-theme .fees-error { background: #7f1d1d; color: #fca5a5; border-color: #991b1b; }

.fees-summary {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
}
.fees-stat {
  background: var(--fees-surface);
  border: 1px solid var(--fees-border);
  border-radius: 12px;
  padding: 14px;
  display: flex; align-items: center; gap: 10px;
}
.fees-stat-icon {
  width: 34px; height: 34px; border-radius: 9px;
  display: grid; place-items: center; flex-shrink: 0;
}
.fees-stat-icon.blue { background: #eff6ff; color: #1d4ed8; }
.fees-stat-icon.green { background: #ecfdf5; color: #047857; }
.fees-stat-icon.amber { background: #fffbeb; color: #b45309; }
html.dark-theme .fees-stat-icon.blue { background: #1e3a8a; color: #93c5fd; }
html.dark-theme .fees-stat-icon.green { background: #064e3b; color: #34d399; }
html.dark-theme .fees-stat-icon.amber { background: #78350f; color: #fbbf24; }
.fees-stat span { font-size: 10.5px; font-weight: 700; color: var(--fees-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.fees-stat b { display: block; font-size: 15px; font-weight: 800; margin-top: 2px; }

.fees-progress-card {
  background: var(--fees-surface);
  border: 1px solid var(--fees-border);
  border-radius: 12px;
  padding: 14px;
  display: flex; flex-direction: column; gap: 8px;
}
.fees-progress-head {
  display: flex; justify-content: space-between;
  font-size: 11px; color: var(--fees-muted); font-weight: 700;
}
.fees-progress-head b { color: var(--fees-text); }
.fees-progress-bar {
  height: 6px; background: var(--fees-bg);
  border-radius: 999px; overflow: hidden;
}
.fees-progress-fill {
  height: 100%; background: #16a34a;
  transition: width 0.4s;
}
.fees-term { font-size: 10.5px; color: var(--fees-muted); }

.fees-layout {
  display: grid;
  grid-template-columns: minmax(320px, 1fr) 1fr;
  gap: 16px;
  align-items: start;
}
.fees-section-title {
  margin: 0 0 10px; font-size: 13px; font-weight: 800;
  color: var(--fees-text);
  display: flex; align-items: center; gap: 6px;
}
.fees-form-col, .fees-history-col {
  background: var(--fees-surface);
  border: 1px solid var(--fees-border);
  border-radius: 12px;
  padding: 14px;
}
.fees-refresh {
  margin-top: 10px;
  width: 100%; padding: 8px;
  background: var(--fees-bg); border: 1px solid var(--fees-border);
  border-radius: 8px; color: var(--fees-text);
  font-size: 11.5px; font-weight: 700; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 6px;
}
.fees-refresh:hover:not(:disabled) { border-color: #16a34a; color: #16a34a; }
.fees-refresh:disabled { opacity: 0.6; cursor: not-allowed; }

.fees-empty {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; padding: 32px 12px; gap: 8px;
  color: var(--fees-muted); font-size: 11.5px; text-align: center;
}
.fees-empty svg { opacity: 0.4; }

.fees-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.fees-item {
  padding: 10px 12px;
  background: var(--fees-bg);
  border-radius: 8px;
  display: flex; flex-direction: column; gap: 3px;
}
.fees-item-top {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.fees-item-top b { font-size: 13px; font-weight: 800; }
.fees-item-badge {
  font-size: 9.5px; font-weight: 800; text-transform: uppercase;
  padding: 2px 7px; border-radius: 999px;
  background: #d1fae5; color: #065f46;
}
html.dark-theme .fees-item-badge { background: #064e3b; color: #34d399; }
.fees-item-meta {
  display: flex; gap: 8px; flex-wrap: wrap;
  font-size: 10.5px; color: var(--fees-muted);
}
.fees-item-date { font-size: 10px; color: var(--fees-muted); }

@media (max-width: 900px) {
  .fees-summary { grid-template-columns: 1fr; }
  .fees-layout { grid-template-columns: 1fr; }
}
`;