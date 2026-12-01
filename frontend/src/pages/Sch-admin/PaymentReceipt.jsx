import { useEffect, useState } from 'react';
import { X, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import { secureFetch } from '../../auth/authApi';

export default function PaymentReceipt({ paymentId, onClose }) {
  const [data, setData] = useState(null);
  const [verification, setVerification] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [res, verifyRes] = await Promise.all([
          secureFetch(`/api/sch-admin/finance/payments/${paymentId}/receipt`),
          secureFetch(`/api/sch-admin/finance/payments/${paymentId}/verification`, { method: 'POST' }),
        ]);
        if (!res.ok) throw new Error('Failed to load receipt.');
        const [receiptData, verifyData] = await Promise.all([
          res.json(),
          verifyRes.json().catch(() => ({})),
        ]);
        if (!verifyRes.ok) throw new Error(verifyData.message || 'Failed to issue receipt verification.');
        const qrCode = await QRCode.toDataURL(verifyData.verificationUrl, { width: 120, margin: 1 });
        setData(receiptData);
        setVerification({ ...verifyData, qrCode });
      } catch (e) { setError(e.message); }
    })();
  }, [paymentId]);

  const print = () => window.print();

  if (error) return <div className="sa-modal-backdrop"><div className="sa-modal">{error}</div></div>;
  if (!data) return <div className="sa-modal-backdrop"><div className="sa-modal">Loading…</div></div>;

  const { school, student, receipt } = data;
  const fmt = (n) => `KES ${Number(n || 0).toLocaleString()}`;

  return (
    <div className="sa-modal-backdrop" onClick={onClose}>
      <style>{printCss}</style>
      <div className="sa-modal sa-modal-wide receipt-printable" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }} className="no-print">
          <h3 style={{ margin: 0 }}>Payment Receipt</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="sa-btn primary" onClick={print}><Printer size={14} /> Print</button>
            <button className="sa-icon-btn" onClick={onClose}><X size={20} /></button>
          </div>
        </div>

        <div className="receipt-a4">
          <div className="receipt-header">
            {school.logo ? <img src={school.logo} alt="" className="receipt-logo" /> : null}
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0 }}>{school.name}</h2>
              {school.address && <p style={{ margin: 0, fontSize: 11 }}>{school.address}</p>}
              {school.phone && <p style={{ margin: 0, fontSize: 11 }}>{school.phone}</p>}
            </div>
          </div>

          <div className="receipt-title">OFFICIAL PAYMENT RECEIPT</div>

          <div className="receipt-grid">
            <div><b>Receipt No:</b> {receipt.mpesaReceipt || `RCP-${receipt._id}`}</div>
            <div><b>Date:</b> {new Date(receipt.paidAt).toLocaleString()}</div>
            <div><b>Student:</b> {student?.name || '—'}</div>
            <div><b>Admission No:</b> {student?.admissionNumber || '—'}</div>
            <div><b>Class:</b> {student?.className} {student?.streamName}</div>
            <div><b>Method:</b> M-Pesa</div>
          </div>

          <table className="receipt-table">
            <thead><tr><th>Purpose</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              <tr>
                <td>{receipt.purpose || 'Fees'}</td>
                <td style={{ textAlign: 'right' }}>{fmt(receipt.amount)}</td>
              </tr>
              <tr className="receipt-total">
                <td>Total paid</td>
                <td style={{ textAlign: 'right' }}>{fmt(receipt.amount)}</td>
              </tr>
            </tbody>
          </table>

          <div className="receipt-signature">
            <div>
              <div className="sig-line" />
              <div>Bursar / Admin Signature</div>
            </div>
            <div>
              <div className="sig-line" />
              <div>Date</div>
            </div>
          </div>

          {verification && (
            <div className="receipt-verification">
              <img src={verification.qrCode} alt="Receipt verification QR code" />
              <div><b>Verify this receipt</b><span>Code: {verification.verificationCode}</span><span>{verification.verificationUrl}</span></div>
            </div>
          )}
          <p className="receipt-footer">Thank you for your payment. This receipt is computer-generated.</p>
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
.receipt-table th, .receipt-table td { padding: 8px; border: 1px solid #cbd5e1; font-size: 12px; }
.receipt-table th { background: #f1f5f9; text-align: left; }
.receipt-total td { font-weight: 800; }
.receipt-signature { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 60px; font-size: 11px; }
.sig-line { border-bottom: 1px solid #0f172a; height: 24px; margin-bottom: 4px; }
.receipt-footer { text-align: center; font-size: 10px; color: #64748b; margin-top: 40px; }
.receipt-verification { display: flex; align-items: center; gap: 12px; margin-top: 24px; padding-top: 12px; border-top: 1px solid #cbd5e1; font-size: 10px; overflow-wrap: anywhere; }
.receipt-verification img { width: 72px; height: 72px; }
.receipt-verification div { display: grid; gap: 3px; }
@media print {
  body * { visibility: hidden; }
  .receipt-printable, .receipt-printable * { visibility: visible; }
  .receipt-printable { position: absolute; inset: 0; margin: 0; }
  .no-print { display: none !important; }
  @page { size: A4 portrait; margin: 12mm; }
}
`;