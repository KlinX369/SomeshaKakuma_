import { useEffect, useState } from 'react';
import { ExternalLink, FilePlus2, Printer, ShieldCheck, XCircle } from 'lucide-react';
import QRCode from 'qrcode';
import { secureFetch } from '../../auth/authApi';
import VerifiedDocumentCopy from '../../components/VerifiedDocumentCopy';
import './DocumentVerificationTab.css';

const requestJson = async (url, options) => {
  const response = await secureFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
};

export default function DocumentVerificationTab() {
  const [documents, setDocuments] = useState([]);
  const [issuedCopy, setIssuedCopy] = useState(null);
  const [form, setForm] = useState({ documentType: 'certificate', title: '', recipient: '', details: '' });
  const [qrCode, setQrCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDocuments = async () => {
    const data = await requestJson('/api/document-verification');
    setDocuments(Array.isArray(data.documents) ? data.documents : []);
  };

  useEffect(() => {
    let active = true;
    requestJson('/api/document-verification')
      .then((data) => {
        if (active) setDocuments(Array.isArray(data.documents) ? data.documents : []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load issued documents.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const issueDocument = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    setIssuedCopy(null);
    setQrCode('');
    try {
      const data = await requestJson('/api/document-verification/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType: form.documentType,
          title: form.title,
          data: {
            recipient: form.recipient,
            details: form.details,
          },
        }),
      });
      const copyResponse = await secureFetch(`/api/document-verification/public/${encodeURIComponent(data.verificationCode)}`);
      const copy = await copyResponse.json().catch(() => ({}));
      if (!copyResponse.ok) throw new Error(copy.message || 'The document was issued, but its public verification copy could not be loaded.');
      const qr = await QRCode.toDataURL(data.verificationUrl, { width: 144, margin: 1 });
      setIssuedCopy(copy);
      setQrCode(qr);
      setNotice(`Document issued. Verification code: ${data.verificationCode}`);
      setForm({ documentType: form.documentType, title: '', recipient: '', details: '' });
      await loadDocuments();
    } catch (issueError) {
      setError(issueError.message || 'Unable to issue this document.');
    } finally {
      setSaving(false);
    }
  };

  const revokeDocument = async (document) => {
    const reason = window.prompt('Enter a reason for revoking this document (at least 10 characters):');
    if (reason === null) return;
    setError('');
    setNotice('');
    try {
      await requestJson(`/api/document-verification/${encodeURIComponent(document._id)}/revoke`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      await loadDocuments();
      setNotice('Document verification has been revoked.');
    } catch (revokeError) {
      setError(revokeError.message || 'Unable to revoke document verification.');
    }
  };

  return (
    <div className="dv-workspace">
      <header className="dv-heading">
        <div>
          <h2>Document verification</h2>
          <p>Issue verifiable certificates and official letters, then review or revoke their public verification access.</p>
        </div>
        <ShieldCheck aria-hidden="true" />
      </header>
      {error && <div className="dv-alert error" role="alert">{error}</div>}
      {notice && <div className="dv-alert success" role="status">{notice}</div>}

      <section className="dv-panel">
        <h3><FilePlus2 size={18} /> Issue a document</h3>
        <form className="dv-form" onSubmit={issueDocument}>
          <label>
            Document type
            <select value={form.documentType} onChange={(event) => setForm({ ...form, documentType: event.target.value })}>
              <option value="certificate">Certificate</option>
              <option value="official_letter">Official letter</option>
              <option value="other">Other official document</option>
            </select>
          </label>
          <label>
            Document title
            <input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Certificate of Completion" />
          </label>
          <label>
            Recipient
            <input required maxLength={200} value={form.recipient} onChange={(event) => setForm({ ...form, recipient: event.target.value })} placeholder="Full name" />
          </label>
          <label className="dv-wide">
            Document details
            <textarea required maxLength={2000} rows={4} value={form.details} onChange={(event) => setForm({ ...form, details: event.target.value })} placeholder="Enter the statement or details to appear on the issued copy." />
          </label>
          <button type="submit" className="dv-button primary" disabled={saving}>
            <FilePlus2 size={16} /> {saving ? 'Issuing…' : 'Issue document'}
          </button>
        </form>
      </section>

      {issuedCopy && (
        <section className="dv-panel dv-issued">
          <div className="dv-issued-toolbar">
            <div>
              <h3>Issued read-only copy</h3>
              <p>Print or scan this QR code to verify the exact signed snapshot.</p>
            </div>
            <div className="dv-actions">
              <button type="button" className="dv-button" onClick={() => window.print()}><Printer size={15} /> Print</button>
              <a className="dv-button" href={issuedCopy.verificationUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open verification</a>
            </div>
          </div>
          <div className="dv-proof">
            <div><img src={qrCode} alt="Document verification QR code" /><strong>{issuedCopy.verificationCode}</strong></div>
            <VerifiedDocumentCopy result={issuedCopy} />
          </div>
        </section>
      )}

      <section className="dv-panel">
        <div className="dv-list-heading"><h3>Recently issued</h3><span>Latest 100 documents</span></div>
        {loading ? <p className="dv-empty">Loading issued documents…</p> : (
          <div className="dv-table-wrap">
            <table className="dv-table">
              <thead><tr><th>Title</th><th>Type</th><th>Issued</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {documents.map((document) => (
                  <tr key={document._id}>
                    <td>{document.snapshot?.title || 'Official document'}</td>
                    <td>{String(document.documentType || '').replace(/_/g, ' ')}</td>
                    <td>{document.issuedAt ? new Date(document.issuedAt).toLocaleDateString() : '—'}</td>
                    <td><span className={`dv-status ${document.status}`}>{document.status}</span></td>
                    <td>
                      {document.status === 'active' && (
                        <button type="button" className="dv-revoke" onClick={() => revokeDocument(document)}>
                          <XCircle size={15} /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!documents.length && <tr><td className="dv-empty" colSpan="5">No verifiable documents have been issued yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
