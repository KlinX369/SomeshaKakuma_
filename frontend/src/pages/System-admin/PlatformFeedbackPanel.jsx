import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const STATUS_OPTIONS = [
  ['open', 'Open'],
  ['in_review', 'In review'],
  ['resolved', 'Resolved'],
  ['closed', 'Closed'],
];
const CATEGORY_LABELS = {
  bug: 'Not working',
  crash: 'Crash or failure',
  access: 'Access',
  content: 'Content',
  billing: 'Billing',
  suggestion: 'Suggestion',
  other: 'Other',
};

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The feedback request could not be completed.');
  return data;
}

export default function PlatformFeedbackPanel() {
  const [reports, setReports] = useState([]);
  const [statusFilter, setStatusFilter] = useState('open');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '25', page: String(page) });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const data = await readResponse(await secureFetch(`/api/platform-feedback?${params}`));
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setPages(Math.max(1, Number(data.pages) || 1));
      setTotal(Number(data.total) || 0);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load feedback reports.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const updateReport = async (report, event) => {
    event.preventDefault();
    setBusyId(String(report._id));
    setError('');
    setNotice('');
    const formData = new FormData(event.currentTarget);
    try {
      await readResponse(await secureFetch(`/api/platform-feedback/${encodeURIComponent(report._id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: formData.get('status'), adminNote: formData.get('adminNote') }),
      }));
      setNotice('Feedback report updated.');
      await load();
    } catch (updateError) {
      setError(updateError.message || 'Unable to update the report.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="panel feedback-admin-panel">
      <div className="panel-head">
        <div><h2>Platform feedback</h2><p>Review issues and suggestions sent from any dashboard.</p></div>
        <div className="feedback-admin-actions">
          <select aria-label="Filter reports by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
            <option value="open">Open</option>
            <option value="in_review">In review</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="all">All statuses</option>
          </select>
          <button type="button" className="secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="feedback-admin-notice" role="status">{notice}</div>}
      {loading ? <p className="feedback-admin-empty">Loading reports…</p> : reports.length === 0 ? (
        <div className="feedback-admin-empty">No reports in this view. New reports will appear here.</div>
      ) : (
        <>
          <p className="feedback-admin-count">{total} report{total === 1 ? '' : 's'}</p>
          <div className="feedback-admin-list">
            {reports.map((report) => (
            <article className="feedback-admin-card" key={report._id}>
              <div className="feedback-admin-card-head">
                <div><span className="feedback-admin-category">{CATEGORY_LABELS[report.category] || report.category}</span><span className={`feedback-impact ${report.impact}`}>{report.impact} impact</span></div>
                <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time>
              </div>
              <h3>{report.title}</h3>
              <p className="feedback-admin-description">{report.description}</p>
              <div className="feedback-admin-meta">
                <span>{report.reporterName} · {report.reporterEmail}</span>
                <span>{report.reporterRole}</span>
                {report.pageUrl && <span>Page: {report.pageUrl}</span>}
              </div>
              {report.userAgent && <details className="feedback-diagnostics"><summary>Browser diagnostics</summary><code>{report.userAgent}</code></details>}
              <form className="feedback-admin-form" onSubmit={(event) => updateReport(report, event)}>
                <label>Status
                  <select name="status" defaultValue={report.status}>
                    {STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>Internal note
                  <textarea name="adminNote" defaultValue={report.adminNote || ''} maxLength={3000} rows={2} placeholder="Optional note for the platform team" />
                </label>
                <button className="primary" type="submit" disabled={busyId === String(report._id)}>
                  <Send size={14} /> {busyId === String(report._id) ? 'Saving…' : 'Save update'}
                </button>
              </form>
            </article>
            ))}
          </div>
          <div className="feedback-admin-pagination">
            <button type="button" className="secondary" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" className="secondary" onClick={() => setPage((current) => Math.min(pages, current + 1))} disabled={page >= pages || loading}>Next</button>
          </div>
        </>
      )}
      <style>{`
        .feedback-admin-panel{display:grid;gap:16px}
        .feedback-admin-panel .panel-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
        .feedback-admin-panel .panel-head h2{margin:0 0 4px}
        .feedback-admin-panel .panel-head p{margin:0;color:#738078;font-size:13px}
        .feedback-admin-actions{display:flex;align-items:center;gap:8px}
        .feedback-admin-actions select,.feedback-admin-form select,.feedback-admin-form textarea{border:1px solid #d7e0d9;border-radius:8px;padding:9px 10px;background:#fff;color:#26382d;font:inherit}
        .feedback-admin-list{display:grid;gap:13px}
        .feedback-admin-count{margin:0;color:#738078;font-size:12px}
        .feedback-admin-pagination{display:flex;justify-content:center;align-items:center;gap:14px;color:#68776c;font-size:12px}
        .feedback-admin-pagination button{border:1px solid #d6e0d8;border-radius:8px;background:#fff;padding:8px 11px;color:#315b40;cursor:pointer}
        .feedback-admin-pagination button:disabled{opacity:.5;cursor:not-allowed}
        .feedback-admin-card{border:1px solid #e1e9e3;border-radius:12px;padding:16px;background:var(--panel-bg,#fff)}
        .feedback-admin-card-head,.feedback-admin-card-head>div{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .feedback-admin-card-head{justify-content:space-between}
        .feedback-admin-card-head time,.feedback-admin-meta{color:#738078;font-size:11px}
        .feedback-admin-category,.feedback-impact{border-radius:99px;background:#edf5ef;padding:4px 8px;color:#326344;font-size:10px;font-weight:750}
        .feedback-impact.high{background:#fff0eb;color:#a03923}
        .feedback-impact.low{background:#f1f3f1;color:#637067}
        .feedback-admin-card h3{margin:12px 0 6px;font-size:16px}
        .feedback-admin-description{white-space:pre-wrap;line-height:1.55;color:#425147;margin:0 0 12px}
        .feedback-admin-meta{display:flex;gap:12px;flex-wrap:wrap}
        .feedback-diagnostics{margin-top:10px;font-size:11px;color:#66746a}
        .feedback-diagnostics code{display:block;overflow-wrap:anywhere;margin-top:6px}
        .feedback-admin-form{display:grid;grid-template-columns:160px 1fr auto;align-items:end;gap:10px;margin-top:14px}
        .feedback-admin-form label{display:grid;gap:5px;color:#526157;font-size:11px;font-weight:700}
        .feedback-admin-form .primary{display:flex;align-items:center;justify-content:center;gap:6px;border:0;border-radius:8px;background:#17653e;color:#fff;padding:10px 12px;font:inherit;font-weight:700;cursor:pointer}
        .feedback-admin-form .primary:disabled{opacity:.6}
        .feedback-admin-empty,.feedback-admin-notice{padding:18px;border-radius:10px;background:#f5f8f5;color:#68776c}
        .feedback-admin-notice{background:#e8f4eb;color:#1c603b}
        @media(max-width:700px){.feedback-admin-panel .panel-head,.feedback-admin-actions{align-items:stretch;flex-direction:column}.feedback-admin-form{grid-template-columns:1fr}}
      `}</style>
    </section>
  );
}
