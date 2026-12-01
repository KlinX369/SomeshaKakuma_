import { useEffect, useMemo, useState } from 'react';
import { Clock3, ExternalLink, FileText, Plus, Save, ShieldCheck, Users } from 'lucide-react';
import QRCode from 'qrcode';
import { secureFetch } from '../../auth/authApi';

const PAYMENT_METHODS = ['Cash', 'M-Pesa', 'Bank Transfer'];

const requestJson = async (url, options) => {
  const response = await secureFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status}).`);
  }
  return data;
};

const formatMoney = (value) => `KES ${Number(value || 0).toLocaleString()}`;
const dateOnly = (value) => (value ? new Date(value).toLocaleDateString() : '—');

export default function FinanceWorkflows({ activeTab, onSettingsChange }) {
  const [staff, setStaff] = useState([]);
  const [payroll, setPayroll] = useState([]);
  const [invoiceOptions, setInvoiceOptions] = useState({ classes: [], streams: [], academicYears: [] });
  const [invoices, setInvoices] = useState([]);
  const [invoiceVerifications, setInvoiceVerifications] = useState({});
  const [issuingInvoiceId, setIssuingInvoiceId] = useState('');
  const [settings, setSettings] = useState({
    receiptPrefix: 'RCP',
    paymentMethods: PAYMENT_METHODS,
    defaultPaymentMethod: 'M-Pesa',
  });
  const [payrollForm, setPayrollForm] = useState({
    staffId: '',
    periodStart: '',
    periodEnd: '',
    amount: '',
    notes: '',
  });
  const [invoiceForm, setInvoiceForm] = useState({
    classId: '',
    streamId: '',
    academicYear: '',
    term: '',
  });
  const [invoiceFilters, setInvoiceFilters] = useState({
    classId: '',
    streamId: '',
    academicYear: '',
    term: '',
  });
  const [payrollStatusFilter, setPayrollStatusFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setNotice('');
      try {
        if (activeTab === 'payroll') {
          const [staffData, payrollData] = await Promise.all([
            requestJson('/api/finance/payroll/staff'),
            requestJson('/api/finance/payroll'),
          ]);
          if (active) {
            setStaff(staffData);
            setPayroll(payrollData);
          }
        } else if (activeTab === 'invoices') {
          const [options, invoiceData] = await Promise.all([
            requestJson('/api/finance/invoices/options'),
            requestJson('/api/finance/invoices'),
          ]);
          if (active) {
            setInvoiceOptions(options);
            setInvoices(invoiceData);
          }
        } else if (activeTab === 'settings') {
          const data = await requestJson('/api/finance/settings');
          if (active) {
            setSettings(data);
            onSettingsChange?.(data);
          }
        }
      } catch (loadError) {
        console.error('Failed to load finance workflow data:', loadError);
        if (active) setError(loadError.message || 'Unable to load this finance module.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [activeTab, onSettingsChange]);

  const filteredPayroll = useMemo(() => (
    payrollStatusFilter === 'all'
      ? payroll
      : payroll.filter((record) => record.status === payrollStatusFilter)
  ), [payroll, payrollStatusFilter]);

  const availableStreams = useMemo(() => (
    invoiceOptions.streams.filter((stream) => (
      !invoiceForm.classId || String(stream.classId) === String(invoiceForm.classId)
    ))
  ), [invoiceOptions.streams, invoiceForm.classId]);

  const availableFilterStreams = useMemo(() => (
    invoiceOptions.streams.filter((stream) => (
      !invoiceFilters.classId || String(stream.classId) === String(invoiceFilters.classId)
    ))
  ), [invoiceOptions.streams, invoiceFilters.classId]);

  const refreshPayroll = async () => {
    setPayroll(await requestJson('/api/finance/payroll'));
  };

  const refreshInvoices = async (filters = invoiceFilters) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const query = params.toString();
    setInvoices(await requestJson(`/api/finance/invoices${query ? `?${query}` : ''}`));
  };

  const handlePayrollSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await requestJson('/api/finance/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payrollForm,
          amount: Number(payrollForm.amount),
        }),
      });
      setPayrollForm({ staffId: '', periodStart: '', periodEnd: '', amount: '', notes: '' });
      await refreshPayroll();
      setNotice('Payroll record created and awaiting approval.');
    } catch (submitError) {
      console.error('Failed to create payroll record:', submitError);
      setError(submitError.message || 'Unable to create the payroll record.');
    } finally {
      setSaving(false);
    }
  };

  const handlePayrollStatus = async (record, status) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await requestJson(`/api/finance/payroll/${record._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await refreshPayroll();
      setNotice(status === 'approved' ? 'Payroll record approved.' : 'Payroll record marked paid manually.');
    } catch (statusError) {
      console.error('Failed to update payroll status:', statusError);
      setError(statusError.message || 'Unable to update the payroll status.');
    } finally {
      setSaving(false);
    }
  };

  const handleInvoiceGenerate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await requestJson('/api/finance/invoices/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invoiceForm),
      });
      await refreshInvoices(invoiceForm);
      setNotice(`${result.message} Existing: ${result.existing}; skipped without fees: ${result.withoutFees}.`);
    } catch (generateError) {
      console.error('Failed to generate invoices:', generateError);
      setError(generateError.message || 'Unable to generate invoices.');
    } finally {
      setSaving(false);
    }
  };

  const handleInvoiceFilter = async (event) => {
    event?.preventDefault();
    setLoading(true);
    setError('');
    try {
      await refreshInvoices(invoiceFilters);
    } catch (filterError) {
      console.error('Failed to filter invoices:', filterError);
      setError(filterError.message || 'Unable to filter invoices.');
    } finally {
      setLoading(false);
    }
  };

  const issueInvoiceVerification = async (invoice) => {
    setIssuingInvoiceId(invoice._id);
    setError('');
    try {
      const data = await requestJson(`/api/document-verification/invoices/${encodeURIComponent(invoice._id)}`, {
        method: 'POST',
      });
      const qrCode = await QRCode.toDataURL(data.verificationUrl, { width: 96, margin: 1 });
      setInvoiceVerifications((current) => ({ ...current, [invoice._id]: { ...data, qrCode } }));
    } catch (verificationError) {
      setError(verificationError.message || 'Unable to issue invoice verification.');
    } finally {
      setIssuingInvoiceId('');
    }
  };

  const handleSettingsSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await requestJson('/api/finance/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      setSettings(saved);
      onSettingsChange?.(saved);
      setNotice('Finance settings saved.');
    } catch (settingsError) {
      console.error('Failed to save finance settings:', settingsError);
      setError(settingsError.message || 'Unable to save finance settings.');
    } finally {
      setSaving(false);
    }
  };

  const togglePaymentMethod = (method) => {
    setSettings((current) => {
      const methods = current.paymentMethods.includes(method)
        ? current.paymentMethods.filter((item) => item !== method)
        : [...current.paymentMethods, method];
      if (methods.length === 0) return current;
      return {
        ...current,
        paymentMethods: methods,
        defaultPaymentMethod: methods.includes(current.defaultPaymentMethod)
          ? current.defaultPaymentMethod
          : methods[0],
      };
    });
  };

  return (
    <div className="fm-workflows">
      <style>{workflowStyles}</style>
      {error && <div className="fm-alert error" role="alert">{error}</div>}
      {notice && <div className="fm-alert success" role="status">{notice}</div>}
      {loading && <div className="fm-loading" role="status">Loading finance data…</div>}

      {activeTab === 'payroll' && (
        <>
          <section className="fn-card">
            <div className="fm-heading">
              <div>
                <h3 className="fn-card-title">Create payroll record</h3>
                <p>Manual records require approval. Marking a record paid is a manual confirmation; no tax calculation or payout is initiated.</p>
              </div>
              <Users size={24} aria-hidden="true" />
            </div>
            <form className="fm-grid" onSubmit={handlePayrollSubmit}>
              <div className="fn-form-group">
                <label htmlFor="payroll-staff">Staff member</label>
                <select
                  id="payroll-staff"
                  required
                  value={payrollForm.staffId}
                  onChange={(event) => setPayrollForm({ ...payrollForm, staffId: event.target.value })}
                >
                  <option value="">Select staff</option>
                  {staff.map((member) => (
                    <option key={member._id} value={member._id}>{member.name} · {member.role}</option>
                  ))}
                </select>
              </div>
              <div className="fn-form-group">
                <label htmlFor="payroll-amount">Amount (KES)</label>
                <input
                  id="payroll-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={payrollForm.amount}
                  onChange={(event) => setPayrollForm({ ...payrollForm, amount: event.target.value })}
                />
              </div>
              <div className="fn-form-group">
                <label htmlFor="payroll-period-start">Period start</label>
                <input
                  id="payroll-period-start"
                  type="date"
                  required
                  value={payrollForm.periodStart}
                  onChange={(event) => setPayrollForm({ ...payrollForm, periodStart: event.target.value })}
                />
              </div>
              <div className="fn-form-group">
                <label htmlFor="payroll-period-end">Period end</label>
                <input
                  id="payroll-period-end"
                  type="date"
                  required
                  value={payrollForm.periodEnd}
                  onChange={(event) => setPayrollForm({ ...payrollForm, periodEnd: event.target.value })}
                />
              </div>
              <div className="fn-form-group fm-span">
                <label htmlFor="payroll-notes">Notes (optional)</label>
                <input
                  id="payroll-notes"
                  type="text"
                  maxLength="500"
                  value={payrollForm.notes}
                  onChange={(event) => setPayrollForm({ ...payrollForm, notes: event.target.value })}
                  placeholder="Short internal note"
                />
              </div>
              <div className="fm-actions fm-span">
                <button className="fn-btn primary" type="submit" disabled={saving || staff.length === 0}>
                  <Plus size={16} /> {saving ? 'Saving…' : 'Add payroll record'}
                </button>
                {staff.length === 0 && <span className="fm-muted">No staff members are available in this school.</span>}
              </div>
            </form>
          </section>

          <section className="fn-card">
            <div className="fn-table-header">
              <div>
                <h3 className="fn-card-title">Payroll records</h3>
                <p className="fm-muted">Records are isolated to this school and advance from pending to approved to paid.</p>
              </div>
              <label className="fm-filter">
                <span>Status</span>
                <select value={payrollStatusFilter} onChange={(event) => setPayrollStatusFilter(event.target.value)}>
                  <option value="all">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                </select>
              </label>
            </div>
            <div className="fn-table-wrapper">
              <table className="fn-table">
                <thead>
                  <tr><th>Staff</th><th>Period</th><th>Amount</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {filteredPayroll.map((record) => (
                    <tr key={record._id}>
                      <td><b>{record.staffId?.name || 'Unknown staff'}</b><small className="fm-subtext">{record.staffId?.role}</small></td>
                      <td>{dateOnly(record.periodStart)} – {dateOnly(record.periodEnd)}</td>
                      <td>{formatMoney(record.amount)}</td>
                      <td><span className={`fm-status ${record.status}`}>{record.status}</span></td>
                      <td>
                        {record.status === 'pending' && (
                          <button className="fn-btn outline small" disabled={saving} onClick={() => handlePayrollStatus(record, 'approved')}>
                            Approve
                          </button>
                        )}
                        {record.status === 'approved' && (
                          <button className="fn-btn outline small" disabled={saving} onClick={() => handlePayrollStatus(record, 'paid')}>
                            Mark paid
                          </button>
                        )}
                        {record.status === 'paid' && <span className="fm-muted">Recorded</span>}
                      </td>
                    </tr>
                  ))}
                  {filteredPayroll.length === 0 && (
                    <tr><td colSpan="5" className="fn-empty">No payroll records match this filter.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {activeTab === 'invoices' && (
        <>
          <section className="fn-card">
            <div className="fm-heading">
              <div>
                <h3 className="fn-card-title">Generate class invoices</h3>
                <p>Creates one invoice per student from the active fee structures. Repeated generation keeps existing invoice snapshots unchanged.</p>
              </div>
              <FileText size={24} aria-hidden="true" />
            </div>
            <form className="fm-grid" onSubmit={handleInvoiceGenerate}>
              <div className="fn-form-group">
                <label htmlFor="invoice-class">Class</label>
                <select
                  id="invoice-class"
                  required
                  value={invoiceForm.classId}
                  onChange={(event) => setInvoiceForm({ ...invoiceForm, classId: event.target.value, streamId: '' })}
                >
                  <option value="">Choose class</option>
                  {invoiceOptions.classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                </select>
              </div>
              <div className="fn-form-group">
                <label htmlFor="invoice-stream">Stream (optional)</label>
                <select
                  id="invoice-stream"
                  value={invoiceForm.streamId}
                  onChange={(event) => setInvoiceForm({ ...invoiceForm, streamId: event.target.value })}
                  disabled={!invoiceForm.classId}
                >
                  <option value="">All streams</option>
                  {availableStreams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                </select>
              </div>
              <div className="fn-form-group">
                <label htmlFor="invoice-year">Academic year</label>
                <input
                  id="invoice-year"
                  list="invoice-year-options"
                  required
                  maxLength="20"
                  value={invoiceForm.academicYear}
                  onChange={(event) => setInvoiceForm({ ...invoiceForm, academicYear: event.target.value })}
                  placeholder="e.g. 2026"
                />
                <datalist id="invoice-year-options">
                  {invoiceOptions.academicYears.map((year) => <option key={year} value={year} />)}
                </datalist>
              </div>
              <div className="fn-form-group">
                <label htmlFor="invoice-term">Term</label>
                <select
                  id="invoice-term"
                  required
                  value={invoiceForm.term}
                  onChange={(event) => setInvoiceForm({ ...invoiceForm, term: event.target.value })}
                >
                  <option value="">Choose term</option>
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
              <div className="fm-actions fm-span">
                <button className="fn-btn primary" type="submit" disabled={saving || invoiceOptions.classes.length === 0}>
                  <FileText size={16} /> {saving ? 'Generating…' : 'Generate invoices'}
                </button>
                {invoiceOptions.classes.length === 0 && <span className="fm-muted">No classes are available for this school.</span>}
              </div>
            </form>
          </section>

          <section className="fn-card">
            <div className="fn-table-header">
              <div>
                <h3 className="fn-card-title">Issued invoices</h3>
                <p className="fm-muted">Paid totals include successful fee payments recorded against the same student, year, and term.</p>
              </div>
              <button className="fn-btn outline" type="button" disabled={loading} onClick={() => { void handleInvoiceFilter(); }}>
                Refresh list
              </button>
            </div>
            <form className="fm-filter-row" onSubmit={handleInvoiceFilter}>
              <label className="fm-filter">
                <span>Class</span>
                <select value={invoiceFilters.classId} onChange={(event) => setInvoiceFilters({ ...invoiceFilters, classId: event.target.value, streamId: '' })}>
                  <option value="">All classes</option>
                  {invoiceOptions.classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                </select>
              </label>
              <label className="fm-filter">
                <span>Stream</span>
                <select value={invoiceFilters.streamId} onChange={(event) => setInvoiceFilters({ ...invoiceFilters, streamId: event.target.value })}>
                  <option value="">All streams</option>
                  {availableFilterStreams.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                </select>
              </label>
              <label className="fm-filter">
                <span>Year</span>
                <input
                  value={invoiceFilters.academicYear}
                  maxLength="20"
                  onChange={(event) => setInvoiceFilters({ ...invoiceFilters, academicYear: event.target.value })}
                  placeholder="All years"
                />
              </label>
              <label className="fm-filter">
                <span>Term</span>
                <select value={invoiceFilters.term} onChange={(event) => setInvoiceFilters({ ...invoiceFilters, term: event.target.value })}>
                  <option value="">All terms</option>
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </label>
              <button className="fn-btn outline" type="submit" disabled={loading}>Apply filters</button>
            </form>
            <div className="fn-table-wrapper">
              <table className="fn-table">
                <thead>
                  <tr><th>Invoice</th><th>Student</th><th>Class / stream</th><th>Period</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Verification</th></tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice._id}>
                      <td><span className="fn-badge neutral">{invoice.invoiceNo}</span></td>
                      <td><b>{invoice.studentId?.name || 'Student unavailable'}</b><small className="fm-subtext">{invoice.studentId?.studentId}</small></td>
                      <td>{invoice.classId?.name || '—'} / {invoice.streamId?.name || 'All streams'}</td>
                      <td>{invoice.academicYear} · {invoice.term}</td>
                      <td>{formatMoney(invoice.totalAmount)}</td>
                      <td>{formatMoney(invoice.paidAmount)}</td>
                      <td>{formatMoney(invoice.balance)}</td>
                      <td><span className={`fm-status ${invoice.status}`}>{invoice.status}</span></td>
                      <td>
                        {invoiceVerifications[invoice._id] ? (
                          <div className="fm-invoice-verification">
                            <img src={invoiceVerifications[invoice._id].qrCode} alt={`Verification QR for ${invoice.invoiceNo}`} />
                            <code>{invoiceVerifications[invoice._id].verificationCode}</code>
                            <a href={invoiceVerifications[invoice._id].verificationUrl} target="_blank" rel="noreferrer" aria-label={`Open verification for ${invoice.invoiceNo}`}><ExternalLink size={14} /></a>
                          </div>
                        ) : (
                          <button className="fn-btn outline" type="button" disabled={issuingInvoiceId === invoice._id} onClick={() => issueInvoiceVerification(invoice)}>
                            <ShieldCheck size={14} /> {issuingInvoiceId === invoice._id ? 'Issuing…' : 'Verify'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr><td colSpan="9" className="fn-empty">No invoices found. Generate them from an active fee structure.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {activeTab === 'settings' && (
        <section className="fn-card">
          <div className="fm-heading">
            <div>
              <h3 className="fn-card-title">Finance settings</h3>
              <p>Configure receipt numbering and payment methods available when recording school transactions.</p>
            </div>
            <Clock3 size={24} aria-hidden="true" />
          </div>
          <form className="fm-settings-form" onSubmit={handleSettingsSubmit}>
            <div className="fn-form-group">
              <label htmlFor="receipt-prefix">Receipt prefix</label>
              <input
                id="receipt-prefix"
                value={settings.receiptPrefix}
                maxLength="8"
                minLength="2"
                pattern="[A-Za-z0-9]{2,8}"
                required
                onChange={(event) => setSettings({ ...settings, receiptPrefix: event.target.value.toUpperCase() })}
              />
              <small>2–8 letters or numbers. New receipts will use this prefix.</small>
            </div>
            <fieldset className="fm-payment-methods">
              <legend>Enabled payment methods</legend>
              {PAYMENT_METHODS.map((method) => (
                <label key={method}>
                  <input
                    type="checkbox"
                    checked={settings.paymentMethods.includes(method)}
                    onChange={() => togglePaymentMethod(method)}
                  />
                  {method}
                </label>
              ))}
            </fieldset>
            <div className="fn-form-group">
              <label htmlFor="default-payment-method">Default payment method</label>
              <select
                id="default-payment-method"
                value={settings.defaultPaymentMethod}
                onChange={(event) => setSettings({ ...settings, defaultPaymentMethod: event.target.value })}
              >
                {settings.paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
              </select>
            </div>
            <button className="fn-btn primary" type="submit" disabled={saving || settings.paymentMethods.length === 0}>
              <Save size={16} /> {saving ? 'Saving…' : 'Save settings'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

const workflowStyles = `
  .fm-workflows { display: grid; gap: 18px; min-width: 0; }
  .fm-workflows .fn-card { min-width: 0; }
  .fm-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
  .fm-heading h3 { margin-bottom: 6px; }
  .fm-heading p, .fm-muted { color: var(--fn-muted); font-size: 13px; line-height: 1.55; margin: 0; }
  .fm-heading > svg { color: var(--fn-primary); flex: 0 0 auto; }
  .fm-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
  .fm-span { grid-column: 1 / -1; }
  .fm-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .fm-actions .fn-btn { width: fit-content; }
  .fm-loading { color: var(--fn-muted); font-size: 13px; }
  .fm-alert { padding: 12px 14px; border-radius: 10px; font-size: 13px; }
  .fm-alert.error { background: #fee2e2; color: #991b1b; }
  .fm-alert.success { background: #dcfce7; color: #166534; }
  .fm-table-wrapper { max-width: 100%; }
  .fm-invoice-verification { display: grid; justify-items: center; gap: 3px; min-width: 92px; }
  .fm-invoice-verification img { width: 58px; height: 58px; }
  .fm-invoice-verification code { font-size: 9px; overflow-wrap: anywhere; }
  .fm-invoice-verification a { display: inline-flex; color: var(--fn-primary); }
  .fm-subtext { display: block; color: var(--fn-muted); font-size: 11px; margin-top: 3px; }
  .fm-status { display: inline-flex; padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: capitalize; }
  .fm-status.pending, .fm-status.partial { background: #fef3c7; color: #92400e; }
  .fm-status.approved, .fm-status.paid { background: #dcfce7; color: #166534; }
  .fm-status.unpaid { background: #fee2e2; color: #991b1b; }
  .fm-filter-row { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 14px; }
  .fm-filter { display: grid; gap: 5px; font-size: 12px; color: var(--fn-muted); min-width: 135px; }
  .fm-filter input, .fm-filter select { min-height: 38px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--fn-border); background: var(--fn-bg); color: var(--fn-text); }
  .fm-settings-form { display: grid; gap: 12px; max-width: 640px; }
  .fm-settings-form .fn-form-group { margin: 0; }
  .fm-settings-form small { display: block; color: var(--fn-muted); margin-top: 5px; }
  .fm-payment-methods { display: flex; border: 1px solid var(--fn-border); border-radius: 10px; padding: 14px; gap: 16px; flex-wrap: wrap; }
  .fm-payment-methods legend { color: var(--fn-muted); font-size: 13px; font-weight: 600; padding: 0 5px; }
  .fm-payment-methods label { display: flex; align-items: center; gap: 7px; font-size: 13px; }
  .fm-payment-methods input { accent-color: var(--fn-primary); }
  @media (max-width: 700px) {
    .fm-grid { grid-template-columns: minmax(0, 1fr); }
    .fm-span { grid-column: auto; }
    .fm-heading { gap: 10px; }
    .fm-filter { flex: 1 1 130px; }
    .fm-filter-row > .fn-btn { width: 100%; justify-content: center; }
    .fm-workflows .fn-card { padding: 16px; }
  }
`;
