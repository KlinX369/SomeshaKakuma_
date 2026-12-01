import { useState, useEffect, useCallback } from 'react';
import { Search, Printer, Mail, AlertCircle } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';
import PaymentReceipt from './PaymentReceipt';
import ArrearsStatement from './ArrearsStatement';

export default function StudentsReceipts({ academicYear }) {
  const [classes, setClasses] = useState([]);
  const [streams, setStreams] = useState([]);
  const [classId, setClassId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [receiptModal, setReceiptModal] = useState(null);     // { paymentId } | { studentId, kind:'arrears' }
  const [paymentsModal, setPaymentsModal] = useState(null);   // { studentId, studentName, payments[] }

  useEffect(() => {
    Promise.all([
      secureFetch('/api/sch-admin/academics/classes').then(r => r.ok ? r.json() : []),
      secureFetch('/api/sch-admin/academics/streams').then(r => r.ok ? r.json() : []),
    ]).then(([c, s]) => { setClasses(Array.isArray(c) ? c : []); setStreams(Array.isArray(s) ? s : []); });
  }, []);

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ classId, academicYear });
      if (streamId) params.set('streamId', streamId);
      if (status) params.set('status', status);
      if (q) params.set('q', q);
      const res = await secureFetch(`/api/sch-admin/finance/students?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load students.');
      const data = await res.json();
      setRows(data.students || []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [classId, streamId, status, q, academicYear]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const streamOptions = streams.filter(s => String(s.classId?._id || s.classId) === String(classId));

  const openPayments = async (row) => {
    try {
      const res = await secureFetch(`/api/sch-admin/finance/students/${row.studentId}/statement?academicYear=${academicYear}`);
      if (!res.ok) throw new Error('Failed to load payments.');
      const data = await res.json();
      setPaymentsModal({ studentName: row.name, ...data });
    } catch (e) { alert(e.message); }
  };

  const dispatchStatement = async (row) => {
    if (!window.confirm(`Send fee statement to ${row.name}'s guardian?`)) return;
    const res = await secureFetch('/api/sch-admin/finance/statements/dispatch', {
      method: 'POST',
      body: JSON.stringify({ studentId: row.studentId, academicYear }),
    });
    if (res.ok) alert('Statement dispatched.');
    else alert('Failed to dispatch.');
  };

  return (
    <div className="sa-card">
      <h3 className="sa-card-title">Students · {academicYear}</h3>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
        <select value={classId} onChange={e => { setClassId(e.target.value); setStreamId(''); }}
          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }}>
          <option value="">— Class * —</option>
          {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        <select value={streamId} onChange={e => setStreamId(e.target.value)} disabled={!classId}
          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }}>
          <option value="">All streams</option>
          {streamOptions.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)}
          style={{ padding: 8, borderRadius: 8, border: '1px solid var(--sa-border)', background: 'var(--sa-bg)', color: 'var(--sa-text)' }}>
          <option value="">All statuses</option>
          <option value="paid">Fully paid</option>
          <option value="partial">Partial</option>
          <option value="unpaid">Unpaid</option>
        </select>
        <div className="sa-search-box">
          <Search size={14} />
          <input placeholder="Search name or admission #" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>

      {error && <div className="sa-alert"><AlertCircle size={14} /> {error}</div>}

      <div className="sa-table-wrapper">
        <table className="sa-table">
          <thead>
            <tr><th>Admission #</th><th>Name</th><th>Expected</th><th>Paid</th><th>Arrears</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {!classId && <tr><td colSpan="7" className="sa-empty">Select a class to load students.</td></tr>}
            {classId && rows.length === 0 && !loading && <tr><td colSpan="7" className="sa-empty">No students match.</td></tr>}
            {rows.map(r => (
              <tr key={r.studentId}>
                <td>{r.admissionNumber || '—'}</td>
                <td><b>{r.name}</b></td>
                <td>KES {r.expected.toLocaleString()}</td>
                <td>KES {r.paid.toLocaleString()}</td>
                <td style={{ color: r.arrears > 0 ? '#ef4444' : 'inherit' }}>KES {r.arrears.toLocaleString()}</td>
                <td>
                  <span className={`sa-badge ${r.status === 'paid' ? 'success' : r.status === 'partial' ? 'neutral' : 'danger'}`}>
                    {r.status}
                  </span>
                </td>
                <td>
                  <div className="sa-actions">
                    <button className="sa-icon-btn" title="View payments" onClick={() => openPayments(r)}>
                      <Printer size={14} color="#4f46e5" />
                    </button>
                    <button className="sa-icon-btn" title="Print arrears statement" onClick={() => setReceiptModal({ kind: 'arrears', studentId: r.studentId })}>
                      <Printer size={14} color="#ef4444" />
                    </button>
                    <button className="sa-icon-btn" title="Email / SMS statement" onClick={() => dispatchStatement(r)}>
                      <Mail size={14} color="#2563eb" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {paymentsModal && (
        <div className="sa-modal-backdrop" onClick={() => setPaymentsModal(null)}>
          <div className="sa-modal sa-modal-wide" onClick={e => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{paymentsModal.studentName} — Payments</h3>
            {paymentsModal.payments.length === 0 ? <p>No successful payments.</p> : (
              <table className="sa-table">
                <thead><tr><th>Date</th><th>Amount</th><th>Purpose</th><th>M-Pesa #</th><th></th></tr></thead>
                <tbody>
                  {paymentsModal.payments.map(p => (
                    <tr key={p._id}>
                      <td>{new Date(p.paidAt).toLocaleDateString()}</td>
                      <td>KES {p.amount.toLocaleString()}</td>
                      <td>{p.purpose}</td>
                      <td>{p.receipt || '—'}</td>
                      <td>
                        <button className="sa-icon-btn" onClick={() => setReceiptModal({ kind: 'receipt', paymentId: p._id })}>
                          <Printer size={14} color="#4f46e5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ textAlign: 'right', marginTop: 12 }}>
              <button className="sa-btn secondary" onClick={() => setPaymentsModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {receiptModal?.kind === 'receipt' && (
        <PaymentReceipt
          paymentId={receiptModal.paymentId}
          onClose={() => setReceiptModal(null)}
        />
      )}
      {receiptModal?.kind === 'arrears' && (
        <ArrearsStatement
          studentId={receiptModal.studentId}
          academicYear={academicYear}
          onClose={() => setReceiptModal(null)}
        />
      )}
    </div>
  );
}