import { useEffect, useState } from 'react';
import { X, Printer } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

export default function ArrearsStatement({ studentId, academicYear, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await secureFetch(`/api/sch-admin/finance/students/${studentId}/statement?academicYear=${academicYear}`);
        if (!res.ok) throw new Error('Failed to load statement.');
        setData(await res.json());
      } catch (e) { setError(e.message); }
    })();
  }, [studentId, academicYear]);

  const print = () => window.print();

  if (error) return <div className="sa-modal-backdrop"><div className="sa-modal">{error}</div></div>;
  if (!data) return <div className="sa-modal-backdrop"><div className="sa-modal">Loading…</div></div>;

  const { school, student, expected, breakdown, paid, arrears, payments } = data;
  const fmt = (n) => `KES ${Number(n || 0).toLocaleString()}`;
  const today = new Date().toLocaleDateString();
  const paymentRows = payments.reduce((rows, payment) => {
    const previousBalance = rows[rows.length - 1]?.running || 0;
    return [...rows, { payment, running: previousBalance + payment.amount }];
  }, []);

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <style>{printCss}</style>
      <div className="sa-modal sa-modal-wide receipt-printable" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }} className="no-print">
          <h3 style={{ margin: 0 }}>Arrears Statement</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="sa-btn primary" onClick={print}><Printer size={14} /> Print</button>
            <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
          </div>
        </div>

        <div className="receipt-a4">
          <div className="receipt-header">
            {school?.logo ? <img src={school.logo} alt="" className="receipt-logo" /> : null}
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0 }}>{school?.name}</h2>
              {school?.address && <p style={{ margin: 0, fontSize: 11 }}>{school.address}</p>}
            </div>
          </div>

          <div className="receipt-title">FEE STATEMENT OF ACCOUNT — {academicYear}</div>

          <div className="receipt-grid">
            <div><b>Student:</b> {student.name}</div>
            <div><b>Admission No:</b> {student.admissionNumber}</div>
            <div><b>Class:</b> {student.className} {student.streamName}</div>
            <div><b>Generated:</b> {today}</div>
            <div><b>Guardian:</b> {student.guardianName || '—'}</div>
            <div><b>Contact:</b> {student.guardianPhone || student.guardianEmail || '—'}</div>
          </div>

          <div style={{ marginBottom: 20, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #cbd5e1' }}>
              <span>School fees</span><span>{fmt(breakdown.schoolFees)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #cbd5e1' }}>
              <span>Remedials</span><span>{fmt(breakdown.remedials)}</span>
            </div>
            {breakdown.other > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #cbd5e1' }}>
                <span>Other</span><span>{fmt(breakdown.other)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontWeight: 800 }}>
              <span>Expected total</span><span>{fmt(expected)}</span>
            </div>
          </div>

          <div className="receipt-title" style={{ fontSize: 12 }}>PAYMENT HISTORY</div>
          <table className="receipt-table">
            <thead>
              <tr><th>Date</th><th>Receipt #</th><th>Purpose</th><th style={{ textAlign: 'right' }}>Paid</th><th style={{ textAlign: 'right' }}>Running balance</th></tr>
            </thead>
            <tbody>
              {payments.length === 0 && <tr><td colSpan="5" style={{ textAlign: 'center', padding: 16 }}>No payments recorded.</td></tr>}
              {paymentRows.map(({ payment: p, running }) => (
                  <tr key={p._id}>
                    <td>{new Date(p.paidAt).toLocaleDateString()}</td>
                    <td>{p.receipt || '—'}</td>
                    <td>{p.purpose}</td>
                    <td style={{ textAlign: 'right' }}>{fmt(p.amount)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt(Math.max(0, expected - running))}</td>
                  </tr>
              ))}
              <tr className="receipt-total">
                <td colSpan="3">Totals</td>
                <td style={{ textAlign: 'right' }}>{fmt(paid)}</td>
                <td style={{ textAlign: 'right' }}>{fmt(arrears)}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ textAlign: 'right', fontWeight: 800, fontSize: 14, marginTop: 20 }}>
            Arrears outstanding: {fmt(arrears)}
          </div>

          <div className="receipt-signature">
            <div><div className="sig-line" /><div>Bursar / Admin Signature</div></div>
            <div><div className="sig-line" /><div>Date</div></div>
          </div>

          <p className="receipt-footer">This statement is computer-generated. Contact the school office for any discrepancy.</p>
        </div>
      </div>
    </div>
  );
}

const printCss = `
.receipt-a4 { background: #fff; color: #0f172a; padding: 32px; font-family: 'Inter', sans-serif; }
.receipt-header { display: flex; gap: 16px; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
.receipt-logo { width: 64px; height: 64px; object-fit: contain; }
.receipt-title { text-align: center; font-weight: 800; letter-spacing: .12em; margin: 20px 0; font-size: 14px; }
.receipt-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; margin-bottom: 20px; }
.receipt-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
.receipt-table th, .receipt-table td { padding: 8px; border: 1px solid #cbd5e1; font-size: 11px; }
.receipt-table th { background: #f1f5f9; text-align: left; }
.receipt-total td { font-weight: 800; }
.receipt-signature { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 60px; font-size: 11px; }
.sig-line { border-bottom: 1px solid #0f172a; height: 24px; margin-bottom: 4px; }
.receipt-footer { text-align: center; font-size: 10px; color: #64748b; margin-top: 40px; }
@media print {
  body * { visibility: hidden; }
  .receipt-printable, .receipt-printable * { visibility: visible; }
  .receipt-printable { position: absolute; inset: 0; margin: 0; }
  .no-print { display: none !important; }
  @page { size: A4 portrait; margin: 12mm; }
}
`;