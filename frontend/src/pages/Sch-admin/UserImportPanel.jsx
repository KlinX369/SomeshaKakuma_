import { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const fieldStyle = {
  display: 'grid',
  gap: 6,
  minWidth: 180,
  color: 'var(--sa-text)',
  fontSize: 13,
};

const inputStyle = {
  width: '100%',
  minHeight: 38,
  padding: '8px 10px',
  border: '1px solid var(--sa-border)',
  borderRadius: 8,
  background: 'var(--sa-bg)',
  color: 'var(--sa-text)',
};

const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

function downloadResults(results, type) {
  const isStudentImport = type === 'student';
  const rows = [
    isStudentImport
      ? ['Row', 'Status', 'Name', 'Login email', 'Invitation delivery status', 'Errors']
      : ['Row', 'Status', 'Name', 'Login email', 'Temporary password', 'Delivery status', 'Errors'],
    ...results.map((result) => [
      result.rowNumber,
      result.status,
      result.name || result.preview?.name || '',
      result.credentials?.loginEmail || '',
      ...(!isStudentImport ? [result.credentials?.password || ''] : []),
      result.delivery?.status || '',
      (result.errors || []).join('; '),
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `user-import-results-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatDelivery(delivery) {
  if (!delivery) return '—';
  const channels = (delivery.channels || []).map((channel) => (
    `${channel.channel}: ${channel.status || (channel.ok === false ? 'failed' : 'sent')}`
  ));
  return [delivery.status, ...channels].join(' · ');
}

async function responseData(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Import request failed (${response.status}).`);
  return data;
}

export default function UserImportPanel({ onClose, onImported }) {
  const [type, setType] = useState('student');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [dryRun, setDryRun] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [resultsPage, setResultsPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [resendingAccountId, setResendingAccountId] = useState(null);
  const [error, setError] = useState('');

  const clearResults = () => {
    setDryRun(null);
    setImportResult(null);
    setResultsPage(0);
  };

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    setFile(selected);
    setPreview(null);
    setMapping({});
    clearResults();
    setError('');
  };

  const makeFormData = ({ includeMapping = false, dryRunValue = false } = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);
    if (includeMapping) {
      formData.append('mapping', JSON.stringify(mapping));
      formData.append('dryRun', String(dryRunValue));
    }
    return formData;
  };

  const handlePreview = async () => {
    if (!file) {
      setError('Choose an .xlsx or .csv file first.');
      return;
    }
    setBusy(true);
    setError('');
    clearResults();
    try {
      const response = await secureFetch('/api/sch-admin/users/import/preview', {
        method: 'POST',
        body: makeFormData(),
      });
      const data = await responseData(response);
      setPreview(data);
      setMapping(data.suggestedMapping || {});
    } catch (requestError) {
      setError(requestError.message || 'Could not preview this file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDryRun = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await secureFetch('/api/sch-admin/users/import', {
        method: 'POST',
        body: makeFormData({ includeMapping: true, dryRunValue: true }),
      });
      const data = await responseData(response);
      setDryRun(data);
      setImportResult(null);
      setResultsPage(0);
    } catch (requestError) {
      setError(requestError.message || 'Could not validate these rows.');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!dryRun?.summary?.valid) return;
    const confirmed = window.confirm(
      type === 'student'
        ? `Save ${dryRun.summary.valid} valid student record(s) to the school roster? Invalid and duplicate rows will be skipped.`
        : `Create ${dryRun.summary.valid} staff account(s)? Invalid rows will be skipped.`
    );
    if (!confirmed) return;
    setBusy(true);
    setError('');
    try {
      const response = await secureFetch('/api/sch-admin/users/import', {
        method: 'POST',
        body: makeFormData({ includeMapping: true }),
      });
      const data = await responseData(response);
      setImportResult(data);
      setResultsPage(0);
      if (data.summary.created > 0) onImported?.(type);
    } catch (requestError) {
      setError(requestError.message || 'Could not import these users.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendInvitation = async (result) => {
    if (!result.accountId) return;
    setResendingAccountId(result.accountId);
    setError('');
    try {
      const response = await secureFetch(`/api/sch-admin/students/${result.accountId}/resend-invitation`, {
        method: 'POST',
      });
      const data = await responseData(response);
      setImportResult((current) => current && ({
        ...current,
        results: current.results.map((item) => (
          item.accountId === result.accountId ? { ...item, delivery: data.delivery } : item
        )),
      }));
    } catch (requestError) {
      setError(requestError.message || 'Could not resend the student setup link.');
    } finally {
      setResendingAccountId(null);
    }
  };

  const results = importResult?.results || dryRun?.results || [];
  const pageSize = 100;
  const pageCount = Math.ceil(results.length / pageSize);
  const visibleResults = results.slice(resultsPage * pageSize, (resultsPage + 1) * pageSize);

  return (
    <section className="sa-card" aria-label="Import users from spreadsheet">
      <div className="sa-table-header">
        <div>
          <h3 className="sa-card-title"><FileSpreadsheet size={18} /> Import users from spreadsheet</h3>
          <p style={{ margin: '5px 0 0', color: 'var(--sa-muted)', fontSize: 13 }}>
            Upload an Excel workbook (.xlsx) or CSV, map its columns, review validation, then confirm creation.
          </p>
        </div>
        <button type="button" className="sa-icon-btn" onClick={onClose} aria-label="Close import panel">
          <X size={18} />
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'end', margin: '18px 0' }}>
        <label style={fieldStyle}>
          Import type
          <select
            style={inputStyle}
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setPreview(null);
              setMapping({});
              clearResults();
              setError('');
            }}
            disabled={busy}
          >
            <option value="student">Students</option>
            <option value="staff">Staff</option>
          </select>
        </label>
        <label style={{ ...fieldStyle, flex: '1 1 260px' }}>
          Spreadsheet
          <input
            style={inputStyle}
            type="file"
            accept=".xlsx,.csv"
            onChange={handleFileChange}
            disabled={busy}
          />
        </label>
        <button type="button" className="sa-btn primary" onClick={handlePreview} disabled={busy || !file}>
          <Upload size={15} /> {busy && !preview ? 'Reading…' : 'Preview file'}
        </button>
      </div>

      {preview && (
        <>
          <div className="sa-section-box">
            <div className="sa-section-title">Column mapping</div>
            <p style={{ color: 'var(--sa-muted)', fontSize: 13, margin: '5px 0 12px' }}>
              {preview.rowCount} data row(s) detected. Review the suggested mapping; fields marked required must be mapped.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
              {preview.fields.map((field) => (
                <label key={field.key} style={fieldStyle}>
                  {field.label}{field.required ? ' *' : ''}
                  <select
                    style={inputStyle}
                    value={mapping[field.key] || ''}
                    onChange={(event) => {
                      setMapping((current) => ({ ...current, [field.key]: event.target.value }));
                      clearResults();
                    }}
                    disabled={busy}
                  >
                    <option value="">Do not map</option>
                    {preview.headers.map((header) => <option key={header} value={header}>{header}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              <button type="button" className="sa-btn secondary" onClick={handleDryRun} disabled={busy}>
                {busy ? 'Validating…' : 'Validate rows'}
              </button>
            </div>
          </div>

          <div className="sa-table-wrapper" style={{ marginTop: 14 }}>
            <table className="sa-table">
              <thead>
                <tr>{preview.headers.map((header) => <th key={header}>{header}</th>)}</tr>
              </thead>
              <tbody>
                {preview.previewRows.map((row, index) => (
                  <tr key={`${row.rowNumber || index}-${index}`}>
                    {preview.headers.map((header) => <td key={header}>{row.values[header] || '—'}</td>)}
                  </tr>
                ))}
                {!preview.previewRows.length && (
                  <tr><td className="sa-empty" colSpan={preview.headers.length || 1}>No data rows found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {dryRun && (
        <div style={{ marginTop: 16 }}>
          <div className="sa-section-box">
            <div className="sa-section-title">
              <CheckCircle2 size={16} /> Validation: {dryRun.summary.valid} valid, {dryRun.summary.invalid} invalid of {dryRun.summary.total}
            </div>
            {dryRun.summary.invalid > 0 && (
              <p style={{ color: 'var(--sa-muted)', fontSize: 13, marginBottom: 0 }}>
                Invalid rows will not be created. Review the row-level messages below.
              </p>
            )}
          </div>
          {!importResult && (
            <button
              type="button"
              className="sa-btn primary"
              style={{ marginTop: 12 }}
              onClick={handleImport}
              disabled={busy || dryRun.summary.valid === 0}
            >
              {busy
                ? (type === 'student' ? 'Saving students…' : 'Creating staff…')
                : type === 'student'
                  ? `Save & add ${dryRun.summary.valid} students`
                  : `Create ${dryRun.summary.valid} staff accounts`}
            </button>
          )}
        </div>
      )}

      {importResult && (
        <div className="sa-section-box" style={{ marginTop: 16 }}>
          <div className="sa-table-header">
            <div>
              <div className="sa-section-title">
                Import complete: {importResult.summary.created} created, {importResult.summary.failed} failed, {importResult.summary.invalid} skipped
              </div>
              <p style={{ color: 'var(--sa-muted)', fontSize: 13 }}>
                {type === 'student'
                  ? 'Saved records are added to the Students list below. Missing profile photos and details can be added later with Edit; no passwords are included.'
                  : 'Credential columns contain temporary passwords. Download only to a secure location and share credentials privately.'}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {type === 'student' && (
                <button type="button" className="sa-btn secondary" onClick={onClose}>
                  View saved students
                </button>
              )}
              <button type="button" className="sa-btn secondary" onClick={() => downloadResults(importResult.results, type)}>
                <Download size={15} /> Download result CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {(dryRun || importResult) && (
        <div className="sa-table-wrapper" style={{ marginTop: 14 }}>
          <table className="sa-table">
            <thead>
              <tr>
                <th>Row</th><th>Status</th><th>Name</th>
                {importResult && (
                  <>
                    <th>Login email</th>
                    {type === 'staff' && <th>Temporary password</th>}
                    <th>Delivery</th>
                    {type === 'student' && <th>Action</th>}
                  </>
                )}
                <th>Validation / result</th>
              </tr>
            </thead>
            <tbody>
              {visibleResults.map((result) => (
                <tr key={result.rowNumber}>
                  <td>{result.rowNumber}</td>
                  <td>{result.status}</td>
                  <td>{result.name || result.preview?.name || result.payload?.name || '—'}</td>
                  {importResult && (
                    <>
                      <td>{result.credentials?.loginEmail || '—'}</td>
                      {type === 'staff' && <td>{result.credentials?.password || '—'}</td>}
                      <td>{formatDelivery(result.delivery)}</td>
                      {type === 'student' && (
                        <td>
                          {result.accountId && (
                            <button
                              type="button"
                              className="sa-btn secondary"
                              onClick={() => handleResendInvitation(result)}
                              disabled={resendingAccountId === result.accountId}
                            >
                              {resendingAccountId === result.accountId ? 'Sending…' : 'Resend setup link'}
                            </button>
                          )}
                        </td>
                      )}
                    </>
                  )}
                  <td>{(result.errors || []).join(' ') || (result.status === 'valid' ? 'Ready to create' : result.status === 'created' ? 'Account created' : result.status === 'failed' ? 'Creation failed' : '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pageCount > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10 }}>
              <span style={{ color: 'var(--sa-muted)', fontSize: 13 }}>
                Showing {resultsPage * pageSize + 1}–{Math.min((resultsPage + 1) * pageSize, results.length)} of {results.length} rows
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="sa-btn secondary"
                  onClick={() => setResultsPage((page) => Math.max(0, page - 1))}
                  disabled={resultsPage === 0}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="sa-btn secondary"
                  onClick={() => setResultsPage((page) => Math.min(pageCount - 1, page + 1))}
                  disabled={resultsPage >= pageCount - 1}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="sa-alert" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}
    </section>
  );
}
