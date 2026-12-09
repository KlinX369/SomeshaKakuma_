import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  HandCoins,
  LoaderCircle,
  Mail,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const emptyManualPurchase = {
  tenantType: 'institution',
  billingPeriod: 'yearly',
  schoolName: '',
  schoolCode: '',
  organizationName: '',
  address: '',
  adminName: '',
  adminEmail: '',
  phone: '',
  paymentReference: '',
};

const emptyWithdrawal = {
  amount: '',
  payeeName: '',
  payoutMethod: 'mpesa',
  payoutDestination: '',
  reason: '',
};

const emptyDonation = {
  amount: '',
  donorName: '',
  donorEmail: '',
  providerReference: '',
  description: '',
};

const dateText = (value) => (value ? new Date(value).toLocaleString() : '—');
const moneyText = (amount, currency = 'KES') => `${currency} ${Number(amount || 0).toLocaleString('en-KE')}`;

async function responseJson(response) {
  return response.json().catch(() => ({}));
}

export default function PlatformBillingPanel({ view }) {
  const [pricing, setPricing] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [licenses, setLicenses] = useState([]);
  const [finance, setFinance] = useState(null);
  const [purchasePage, setPurchasePage] = useState(1);
  const [purchaseCount, setPurchaseCount] = useState(0);
  const [transactionPage, setTransactionPage] = useState(1);
  const [donationReviewPage, setDonationReviewPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPurchase, setManualPurchase] = useState(emptyManualPurchase);
  const [withdrawal, setWithdrawal] = useState(emptyWithdrawal);
  const [donation, setDonation] = useState(emptyDonation);
  const [payoutReferences, setPayoutReferences] = useState({});
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [freezeReasons, setFreezeReasons] = useState({});
  const [licensePayments, setLicensePayments] = useState({});

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    setError('');
    try {
      if (view === 'finance') {
        const query = new URLSearchParams({
          page: String(transactionPage),
          limit: '50',
          donationReviewPage: String(donationReviewPage),
        });
        const response = await secureFetch(`/api/system-admin/platform-finance?${query}`);
        const data = await responseJson(response);
        if (!response.ok) throw new Error(data.message || 'Unable to load platform finance.');
        setFinance(data);
      } else if (view === 'licenses') {
        const response = await secureFetch('/api/system-admin/platform-licenses');
        const data = await responseJson(response);
        if (!response.ok) throw new Error(data.message || 'Unable to load tenant licenses.');
        setLicenses(Array.isArray(data.licenses) ? data.licenses : []);
        setPricing(data.pricing || {});
      } else {
        const [pricingResponse, purchaseResponse] = await Promise.all([
          secureFetch('/api/system-admin/platform-pricing'),
          secureFetch(`/api/system-admin/platform-purchases?page=${purchasePage}&limit=50`),
        ]);
        const [pricingData, purchaseData] = await Promise.all([
          responseJson(pricingResponse),
          responseJson(purchaseResponse),
        ]);
        if (!pricingResponse.ok) throw new Error(pricingData.message || 'Unable to load platform pricing.');
        if (!purchaseResponse.ok) throw new Error(purchaseData.message || 'Unable to load purchases.');
        setPricing(pricingData);
        setPurchases(Array.isArray(purchaseData.purchases) ? purchaseData.purchases : []);
        setPurchaseCount(Number(purchaseData.total) || 0);
      }
    } catch (loadError) {
      setError(loadError.message || 'Unable to load platform billing data.');
    } finally {
      if (!background) setLoading(false);
    }
  }, [view, purchasePage, transactionPage, donationReviewPage]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!['sales', 'finance'].includes(view)) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [load, view]);

  const updatePricing = (event) => {
    const { name, value, type, checked } = event.target;
    setPricing((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const savePricing = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch('/api/system-admin/platform-pricing', {
        method: 'PUT',
        body: JSON.stringify({
          institutionAnnualPrice: Number(pricing.institutionAnnualPrice),
          institutionMonthlyPrice: Number(pricing.institutionMonthlyPrice),
          institutionLifetimePrice: Number(pricing.institutionLifetimePrice),
          organizationMonthlyPrice: Number(pricing.organizationMonthlyPrice),
          organizationAnnualPrice: Number(pricing.organizationAnnualPrice),
          organizationLifetimePrice: Number(pricing.organizationLifetimePrice),
          isActive: Boolean(pricing.isActive),
        }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to save pricing.');
      setPricing(data);
      setNotice('License pricing saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save pricing.');
    } finally {
      setSaving(false);
    }
  };

  const submitManualPurchase = async (event) => {
    event.preventDefault();
    setBusy('manual');
    setError('');
    setNotice('');
    try {
      const response = await secureFetch('/api/system-admin/platform-purchases/manual', {
        method: 'POST',
        body: JSON.stringify(manualPurchase),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to record the external payment.');
      setNotice(data.message || 'Payment recorded for reconciliation.');
      setManualPurchase(emptyManualPurchase);
      setManualOpen(false);
      await load();
    } catch (submitError) {
      setError(submitError.message || 'Unable to record the external payment.');
    } finally {
      setBusy('');
    }
  };

  const verifyPayment = async (purchase) => {
    const reference = purchase.paymentReference || window.prompt('Enter the provider receipt/reference to verify:', '');
    if (!reference) return;
    const confirmed = window.confirm(
      `Confirm that ${reference} was checked against the M-Pesa or bank statement and paid in full (${moneyText(purchase.amount)}).`
    );
    if (!confirmed) return;
    setBusy(`verify-${purchase.id}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/system-admin/platform-purchases/${purchase.id}/verify-payment`, {
        method: 'PATCH',
        body: JSON.stringify({
          paymentReference: reference,
          verifiedAmount: purchase.amount,
          providerStatementChecked: true,
        }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to verify this payment.');
      setNotice(data.message || 'Payment verified.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to verify this payment.');
    } finally {
      setBusy('');
    }
  };

  const approvePurchase = async (purchase) => {
    if (!window.confirm(`Approve ${purchase.tenantType} access for ${purchase.adminEmail} and email a one-time setup link?`)) return;
    setBusy(`approve-${purchase.id}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/system-admin/platform-purchases/${purchase.id}/approve`, { method: 'POST' });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to approve the purchase.');
      setNotice(data.message || 'Purchase approved.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to approve the purchase.');
    } finally {
      setBusy('');
    }
  };

  const resendInvitation = async (purchase) => {
    setBusy(`invite-${purchase.id}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/system-admin/platform-purchases/${purchase.id}/resend-invitation`, { method: 'POST' });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to resend the invitation.');
      setNotice(data.message || 'Invitation sent.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to resend the invitation.');
    } finally {
      setBusy('');
    }
  };

  const submitWithdrawal = async (event) => {
    event.preventDefault();
    setBusy('withdrawal');
    setError('');
    setNotice('');
    try {
      const response = await secureFetch('/api/system-admin/platform-withdrawals', {
        method: 'POST',
        body: JSON.stringify({ ...withdrawal, amount: Number(withdrawal.amount) }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to request a withdrawal.');
      setNotice(data.message || 'Withdrawal request recorded.');
      setWithdrawal(emptyWithdrawal);
      await load();
    } catch (submitError) {
      setError(submitError.message || 'Unable to request a withdrawal.');
    } finally {
      setBusy('');
    }
  };

  const submitDonation = async (event) => {
    event.preventDefault();
    if (!window.confirm('Confirm that the donation receipt or cash record has been reconciled.')) return;
    setBusy('donation');
    setError('');
    setNotice('');
    try {
      const response = await secureFetch('/api/system-admin/platform-donations', {
        method: 'POST',
        body: JSON.stringify({
          ...donation,
          amount: Number(donation.amount),
          providerStatementChecked: true,
        }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to record the donation.');
      setNotice(data.message || 'Donation reconciled.');
      setDonation(emptyDonation);
      await load();
    } catch (submitError) {
      setError(submitError.message || 'Unable to record the donation.');
    } finally {
      setBusy('');
    }
  };

  const reconcileDonation = (item) => {
    const providerReference = item.mpesaReceiptNumber
      || window.prompt('Enter the M-Pesa receipt after checking the provider statement:', '');
    if (!providerReference) return;
    const amountInput = window.prompt(
      'Enter the amount confirmed on the provider statement (KES):',
      String(item.amountReceived || item.amount || '')
    );
    if (amountInput === null) return;
    const verifiedAmount = Number(amountInput);
    if (!Number.isSafeInteger(verifiedAmount) || verifiedAmount < 1) {
      setError('Enter the whole-number donation amount shown on the provider statement.');
      return;
    }
    if (!window.confirm(`Confirm that M-Pesa receipt ${providerReference} was checked and KES ${verifiedAmount.toLocaleString('en-KE')} was received.`)) return;
    setBusy(`donation-review-${item._id}`);
    setError('');
    setNotice('');
    void secureFetch(`/api/system-admin/platform-donations/${item._id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({
        providerReference,
        verifiedAmount,
        providerStatementChecked: true,
      }),
    })
      .then(async (response) => {
        const data = await responseJson(response);
        if (!response.ok) throw new Error(data.message || 'Unable to reconcile this donation.');
        setNotice(data.message || 'Donation reconciled.');
        await load();
      })
      .catch((actionError) => {
        setError(actionError.message || 'Unable to reconcile this donation.');
      })
      .finally(() => setBusy(''));
  };

  const markWithdrawalPaid = async (item) => {
    const payoutReference = String(payoutReferences[item._id] || '').trim();
    if (payoutReference.length < 3) {
      setError('Enter the external payout reference before marking a withdrawal paid.');
      return;
    }
    if (!window.confirm(`Confirm that ${moneyText(item.amount)} was paid externally to ${item.payeeName}?`)) return;
    setBusy(`paid-${item._id}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/system-admin/platform-withdrawals/${item._id}/paid`, {
        method: 'PATCH',
        body: JSON.stringify({ payoutReference }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to record the payout.');
      setNotice(data.message || 'Payout recorded.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to record the payout.');
    } finally {
      setBusy('');
    }
  };

  const rejectWithdrawal = async (item) => {
    const reason = String(rejectionReasons[item._id] || '').trim();
    if (reason.length < 3) {
      setError('Enter a reason before rejecting a withdrawal.');
      return;
    }
    setBusy(`reject-${item._id}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(`/api/system-admin/platform-withdrawals/${item._id}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to reject the withdrawal.');
      setNotice(data.message || 'Withdrawal rejected.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to reject the withdrawal.');
    } finally {
      setBusy('');
    }
  };

  const currentLicensePrice = (license, billingPeriod) => {
    const tenantPrefix = license.tenantType === 'institution' ? 'institution' : 'organization';
    const periodSuffix = billingPeriod === 'yearly' ? 'Annual' : billingPeriod === 'monthly' ? 'Monthly' : 'Lifetime';
    return Number(pricing?.[`${tenantPrefix}${periodSuffix}Price`] || 0);
  };

  const freezeLicense = async (license) => {
    const reason = String(freezeReasons[license.tenantId] || '').trim();
    if (reason.length < 3) {
      setError('Enter a reason before freezing tenant access.');
      return;
    }
    if (!window.confirm(`Freeze ${license.tenantName}? All tenant records will remain intact.`)) return;
    setBusy(`freeze-${license.tenantId}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(
        `/api/system-admin/platform-licenses/${license.tenantType}/${license.tenantId}/freeze`,
        { method: 'PATCH', body: JSON.stringify({ reason }) }
      );
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to freeze tenant access.');
      setNotice(data.message || 'Tenant access frozen.');
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to freeze tenant access.');
    } finally {
      setBusy('');
    }
  };

  const renewLicense = async (license) => {
    const payment = licensePayments[license.tenantId] || { billingPeriod: 'yearly', providerReference: '' };
    const providerReference = String(payment.providerReference || '').trim();
    const amount = currentLicensePrice(license, payment.billingPeriod);
    if (!providerReference || providerReference.length < 3 || !Number.isSafeInteger(amount) || amount < 1) {
      setError('Choose a configured plan and enter its reconciled payment reference.');
      return;
    }
    if (!window.confirm(`Confirm the ${moneyText(amount)} ${payment.billingPeriod} payment was checked against the provider statement for ${license.tenantName}?`)) return;
    setBusy(`renew-${license.tenantId}`);
    setError('');
    setNotice('');
    try {
      const response = await secureFetch(
        `/api/system-admin/platform-licenses/${license.tenantType}/${license.tenantId}/renew`,
        {
          method: 'POST',
          body: JSON.stringify({
            billingPeriod: payment.billingPeriod,
            providerReference,
            amount,
            providerStatementChecked: true,
          }),
        }
      );
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.message || 'Unable to reconcile the license payment.');
      setNotice(data.message || 'Payment reconciled and tenant reactivated.');
      setLicensePayments((current) => ({ ...current, [license.tenantId]: { billingPeriod: 'yearly', providerReference: '' } }));
      await load();
    } catch (actionError) {
      setError(actionError.message || 'Unable to reconcile the license payment.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="platform-billing">
      <style>{styles}</style>
      <div className="pb-toolbar">
        <div>
          <span className="pb-eyebrow">{view === 'finance' ? 'PLATFORM TREASURY' : view === 'licenses' ? 'TENANT ACCESS CONTROL' : 'SUBSCRIPTIONS & PRICING'}</span>
          <h2>{view === 'finance' ? 'Platform finance' : view === 'licenses' ? 'Tenant licenses' : 'Plans and payments'}</h2>
          <p>{view === 'finance'
            ? 'Reconcile license revenue and record externally executed withdrawals.'
            : view === 'licenses'
            ? 'Review plan deadlines, manually freeze overdue tenants, and reactivate after verified payment.'
            : 'Set monthly, yearly, and lifetime rates, verify payments, and provision administrator access.'}</p>
        </div>
        <button type="button" className="pb-button pb-button-muted" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'pb-spin' : ''} /> Refresh
        </button>
      </div>

      {error && <div className="pb-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {notice && <div className="pb-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      {loading && <div className="pb-loading"><LoaderCircle className="pb-spin" size={20} /> Loading platform billing…</div>}

      {!loading && view === 'sales' && (
        <>
          <section className="pb-panel">
            <div className="pb-panel-heading">
              <div><h3>License prices</h3><p>Set monthly, yearly, and lifetime prices for each tenant type, in KES.</p></div>
              <span className={pricing?.isActive ? 'pb-state pb-state-green' : 'pb-state'}>{pricing?.isActive ? 'Sales active' : 'Sales paused'}</span>
            </div>
            <div className={`pb-gateway-status ${pricing?.paymentGateway?.ready ? 'ready' : 'blocked'}`} role="status">
              <strong>
                M-Pesa gateway: {pricing?.paymentGateway?.ready
                  ? `${pricing.paymentGateway.environment} ready`
                  : 'not ready'}
              </strong>
              {pricing?.paymentGateway?.ready
                ? pricing.paymentGateway.environment === 'sandbox'
                  ? <span>Sandbox only; real customer charges require live Daraja credentials and MPESA_ENV=production.</span>
                  : <span>Production mode is configured. Safaricom account activation and live callback delivery still need provider verification.</span>
                : <span>Configure these backend settings and restart the backend: {pricing?.paymentGateway?.missingSettings?.join(', ') || 'Daraja credentials and the public HTTPS callback URL'}.</span>}
            </div>
            <form className="pb-pricing-form" onSubmit={savePricing}>
              <label>Institution monthly (KES)<input name="institutionMonthlyPrice" type="number" min="1" step="1" required value={pricing?.institutionMonthlyPrice ?? ''} onChange={updatePricing} /></label>
              <label>Institution yearly (KES)<input name="institutionAnnualPrice" type="number" min="1" step="1" required value={pricing?.institutionAnnualPrice ?? ''} onChange={updatePricing} /></label>
              <label>Institution lifetime (KES)<input name="institutionLifetimePrice" type="number" min="1" step="1" required value={pricing?.institutionLifetimePrice ?? ''} onChange={updatePricing} /></label>
              <label>Organization monthly (KES)<input name="organizationMonthlyPrice" type="number" min="1" step="1" required value={pricing?.organizationMonthlyPrice ?? ''} onChange={updatePricing} /></label>
              <label>Organization yearly (KES)<input name="organizationAnnualPrice" type="number" min="1" step="1" required value={pricing?.organizationAnnualPrice ?? ''} onChange={updatePricing} /></label>
              <label>Organization lifetime (KES)<input name="organizationLifetimePrice" type="number" min="1" step="1" required value={pricing?.organizationLifetimePrice ?? ''} onChange={updatePricing} /></label>
              <label className="pb-toggle"><input name="isActive" type="checkbox" checked={Boolean(pricing?.isActive)} onChange={updatePricing} /> Public checkout active</label>
              <button type="submit" className="pb-button pb-button-primary" disabled={saving}>
                {saving ? <LoaderCircle size={15} className="pb-spin" /> : <Check size={15} />} Save prices
              </button>
            </form>
            <p className="pb-note"><ShieldCheck size={14} />To enable online software purchases, configure all six plan prices, tick Public checkout active, and save. Daraja checkout supports up to 150,000 KES per request. Larger plans can be paid by bank transfer and reconciled manually. Approved licenses start when access is provisioned.</p>
          </section>

          <section className="pb-panel">
            <div className="pb-panel-heading">
              <div><h3>Purchase requests</h3><p>{purchaseCount} records · public checkout and admin-entered payments · refreshes every 15 seconds</p></div>
              <button type="button" className="pb-button pb-button-muted" onClick={() => setManualOpen((open) => !open)}>
                <Banknote size={15} /> {manualOpen ? 'Close manual entry' : 'Record external payment'}
              </button>
            </div>
            {manualOpen && (
              <form className="pb-manual-form" onSubmit={submitManualPurchase}>
                <h4>External payment entry</h4>
                <p>Record an offline M-Pesa or bank payment, then verify its receipt against the provider statement.</p>
                <div className="pb-form-grid">
                  <label>Workspace type<select name="tenantType" value={manualPurchase.tenantType} onChange={(event) => setManualPurchase({ ...manualPurchase, tenantType: event.target.value })}><option value="institution">Institution</option><option value="organization">Organization</option></select></label>
                  <label>License period<select name="billingPeriod" value={manualPurchase.billingPeriod} onChange={(event) => setManualPurchase({ ...manualPurchase, billingPeriod: event.target.value })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="lifetime">Lifetime</option></select></label>
                  {manualPurchase.tenantType === 'institution' ? (
                    <>
                      <label>Institution name<input required maxLength={200} value={manualPurchase.schoolName} onChange={(event) => setManualPurchase({ ...manualPurchase, schoolName: event.target.value })} /></label>
                      <label>Institution code<input required maxLength={40} value={manualPurchase.schoolCode} onChange={(event) => setManualPurchase({ ...manualPurchase, schoolCode: event.target.value })} /></label>
                    </>
                  ) : (
                    <label>Organization name<input required maxLength={200} value={manualPurchase.organizationName} onChange={(event) => setManualPurchase({ ...manualPurchase, organizationName: event.target.value })} /></label>
                  )}
                  <label>Address<input maxLength={500} value={manualPurchase.address} onChange={(event) => setManualPurchase({ ...manualPurchase, address: event.target.value })} /></label>
                  <label>Administrator name<input required maxLength={120} value={manualPurchase.adminName} onChange={(event) => setManualPurchase({ ...manualPurchase, adminName: event.target.value })} /></label>
                  <label>Administrator email<input required type="email" maxLength={254} value={manualPurchase.adminEmail} onChange={(event) => setManualPurchase({ ...manualPurchase, adminEmail: event.target.value })} /></label>
                  <label>Payer phone (254XXXXXXXXX)<input required pattern="254[0-9]{9}" value={manualPurchase.phone} onChange={(event) => setManualPurchase({ ...manualPurchase, phone: event.target.value })} /></label>
                  <label>Payment reference<input required maxLength={120} value={manualPurchase.paymentReference} onChange={(event) => setManualPurchase({ ...manualPurchase, paymentReference: event.target.value })} /></label>
                </div>
                <button className="pb-button pb-button-primary" type="submit" disabled={busy === 'manual'}>{busy === 'manual' ? 'Saving…' : 'Save for verification'}</button>
              </form>
            )}

            {purchases.length === 0 ? <div className="pb-empty">No subscription purchases have been recorded.</div> : (
              <div className="pb-table-wrap">
                <table className="pb-table">
                  <thead><tr><th>Buyer / workspace</th><th>Amount</th><th>Payment</th><th>Status</th><th>Received</th><th>Action</th></tr></thead>
                  <tbody>
                    {purchases.map((purchase) => (
                      <tr key={purchase.id}>
                        <td>
                          <strong>{purchase.tenantType === 'institution' ? purchase.schoolName : purchase.organizationName}</strong>
                          <span>{purchase.adminName} · {purchase.adminEmail}</span>
                          <small>{purchase.source === 'public' ? 'Public request' : 'Admin entry'} · {purchase.schoolCode || purchase.phone}</small>
                        </td>
                        <td><strong>{moneyText(purchase.amount, purchase.currency)}</strong></td>
                        <td><span>{purchase.paymentMethod === 'mpesa' ? 'M-Pesa' : 'External'}</span><small>{purchase.paymentReference || purchase.paymentStatus}</small>{purchase.amountReceived != null && <small>Received {moneyText(purchase.amountReceived, purchase.currency)}</small>}</td>
                        <td><span className={`pb-state ${purchase.status === 'approved' ? 'pb-state-green' : purchase.status === 'pending_approval' ? 'pb-state-blue' : ''}`}>{purchase.status.replaceAll('_', ' ')}</span></td>
                        <td>{dateText(purchase.paidAt || purchase.createdAt)}</td>
                        <td className="pb-actions">
                          {['awaiting_payment_verification', 'payment_review'].includes(purchase.status) && (
                            <button type="button" className="pb-button pb-button-muted" disabled={busy === `verify-${purchase.id}`} onClick={() => void verifyPayment(purchase)}>
                              <CheckCircle2 size={14} /> Verify
                            </button>
                          )}
                          {purchase.status === 'pending_approval' && (
                            <button type="button" className="pb-button pb-button-primary" disabled={busy === `approve-${purchase.id}`} onClick={() => void approvePurchase(purchase)}>
                              <ShieldCheck size={14} /> Approve
                            </button>
                          )}
                          {purchase.status === 'approved' && purchase.credentialEmailStatus !== 'sent' && (
                            <button type="button" className="pb-button pb-button-muted" disabled={busy === `invite-${purchase.id}`} onClick={() => void resendInvitation(purchase)}>
                              <Mail size={14} /> Resend invite
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {purchaseCount > 50 && (
              <div className="pb-pagination">
                <span>Page {purchasePage} of {Math.ceil(purchaseCount / 50)}</span>
                <button type="button" className="pb-button pb-button-muted" disabled={purchasePage <= 1 || loading} onClick={() => setPurchasePage((page) => page - 1)}>Previous</button>
                <button type="button" className="pb-button pb-button-muted" disabled={purchasePage >= Math.ceil(purchaseCount / 50) || loading} onClick={() => setPurchasePage((page) => page + 1)}>Next</button>
              </div>
            )}
          </section>
        </>
      )}

      {!loading && view === 'licenses' && (
        <section className="pb-panel">
          <div className="pb-panel-heading">
            <div><h3>Institutions and organizations</h3><p>Payment reminders are emailed daily from seven days before the deadline through the due date. Expiry does not delete data or freeze access automatically.</p></div>
          </div>
          {!licenses.length ? <div className="pb-empty">No institutions or organizations are available.</div> : (
            <div className="pb-license-list">
              {licenses.map((license) => {
                const payment = licensePayments[license.tenantId] || { billingPeriod: 'yearly', providerReference: '' };
                const currentPrice = currentLicensePrice(license, payment.billingPeriod);
                const stateLabel = license.status === 'frozen'
                  ? 'Frozen'
                  : license.isExpired
                  ? 'Payment overdue'
                  : 'Active';
                return (
                  <article className="pb-license-card" key={`${license.tenantType}:${license.tenantId}`}>
                    <div className="pb-license-heading">
                      <div>
                        <span className="pb-license-type">{license.tenantType === 'institution' ? 'Institution' : 'Organization'}</span>
                        <h4>{license.tenantName}</h4>
                        <p>{license.adminName || 'Administrator not assigned'}{license.adminEmail ? ` · ${license.adminEmail}` : ''}{license.tenantCode ? ` · ${license.tenantCode}` : ''}</p>
                      </div>
                      <span className={`pb-state ${license.status === 'frozen' ? '' : license.isExpired ? 'pb-state-amber' : 'pb-state-green'}`}>{stateLabel}</span>
                    </div>
                    <div className="pb-license-facts">
                      <span>Plan <strong>{license.isComplimentary ? 'Complimentary lifetime' : license.billingPeriod === 'yearly' || license.billingPeriod === 'annual' ? 'Yearly' : license.billingPeriod}</strong></span>
                      <span>Deadline <strong>{license.expiresAt ? dateText(license.expiresAt) : 'No expiry'}</strong></span>
                      <span>Last payment <strong>{license.lastPaymentAt ? `${moneyText(license.lastPaymentAmount)} · ${dateText(license.lastPaymentAt)}` : 'No payment recorded'}</strong></span>
                    </div>
                    <div className="pb-license-actions">
                      {license.status !== 'frozen' && (
                        <div className="pb-license-freeze">
                          <label>Freeze reason<input maxLength={500} value={freezeReasons[license.tenantId] || ''} onChange={(event) => setFreezeReasons({ ...freezeReasons, [license.tenantId]: event.target.value })} /></label>
                          <button type="button" className="pb-button pb-button-danger" disabled={busy === `freeze-${license.tenantId}`} onClick={() => void freezeLicense(license)}>Freeze access</button>
                        </div>
                      )}
                      <div className="pb-license-renew">
                        <label>Paid plan<select value={payment.billingPeriod} onChange={(event) => setLicensePayments({ ...licensePayments, [license.tenantId]: { ...payment, billingPeriod: event.target.value } })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="lifetime">Lifetime</option></select></label>
                        <label>Receipt / bank reference<input maxLength={120} value={payment.providerReference} onChange={(event) => setLicensePayments({ ...licensePayments, [license.tenantId]: { ...payment, providerReference: event.target.value } })} /></label>
                        <span className="pb-license-amount">{moneyText(currentPrice)}</span>
                        <button type="button" className="pb-button pb-button-primary" disabled={busy === `renew-${license.tenantId}`} onClick={() => void renewLicense(license)}>Verify payment &amp; reactivate</button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {!loading && view === 'finance' && finance && (
        <>
          <section className="pb-stats">
            <FinanceStat title="Total received" amount={finance.totalReceived} currency={finance.currency} icon={<ArrowDownLeft size={17} />} tone="green" />
            <FinanceStat title="Total withdrawn" amount={finance.totalWithdrawn} currency={finance.currency} icon={<ArrowUpRight size={17} />} tone="blue" />
            <FinanceStat title="Available" amount={finance.availableBalance} currency={finance.currency} icon={<Wallet size={17} />} tone="green" />
            <FinanceStat title="Reserved" amount={finance.reservedBalance} currency={finance.currency} icon={<CreditCard size={17} />} tone="amber" />
          </section>
          {finance.donationReviewCount > 0 && (
            <section className="pb-panel">
              <div className="pb-panel-heading"><div><h3>Donations requiring review</h3><p>{finance.donationReviewCount} records · match each callback with the provider statement before recording it.</p></div></div>
              <div className="pb-table-wrap">
                <table className="pb-table">
                  <thead><tr><th>Donor</th><th>Amount</th><th>Receipt</th><th>Received</th><th>Action</th></tr></thead>
                  <tbody>
                    {finance.donationsRequiringReview.map((item) => (
                      <tr key={item._id}>
                        <td><strong>{item.donorName}</strong><span>{item.donorEmail || item.phone}</span></td>
                        <td>{moneyText(item.amountReceived || item.amount)}</td>
                        <td>{item.mpesaReceiptNumber || 'Not returned'}</td>
                        <td>{dateText(item.createdAt)}</td>
                        <td><button type="button" className="pb-button pb-button-muted" disabled={busy === `donation-review-${item._id}`} onClick={() => reconcileDonation(item)}>{busy === `donation-review-${item._id}` ? 'Reconciling…' : 'Reconcile & credit'}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pb-pagination">
                <span>Page {finance.donationReviewPage} of {Math.ceil(finance.donationReviewCount / finance.donationReviewLimit)}</span>
                <button type="button" className="pb-button pb-button-muted" disabled={finance.donationReviewPage <= 1 || loading} onClick={() => setDonationReviewPage((page) => page - 1)}>Previous</button>
                <button type="button" className="pb-button pb-button-muted" disabled={finance.donationReviewPage >= Math.ceil(finance.donationReviewCount / finance.donationReviewLimit) || loading} onClick={() => setDonationReviewPage((page) => page + 1)}>Next</button>
              </div>
            </section>
          )}
          <section className="pb-panel" id="record-platform-donation">
            <div className="pb-panel-heading"><div><h3>Record a donation</h3><p>Only add funds after reconciling the receipt or cash record.</p></div></div>
            <form className="pb-withdrawal-form pb-donation-form" onSubmit={submitDonation}>
              <label>Amount (KES)<input type="number" min="1" step="1" required value={donation.amount} onChange={(event) => setDonation({ ...donation, amount: event.target.value })} /></label>
              <label>Donor name<input required maxLength={120} value={donation.donorName} onChange={(event) => setDonation({ ...donation, donorName: event.target.value })} /></label>
              <label>Donor email (optional)<input type="email" maxLength={254} value={donation.donorEmail} onChange={(event) => setDonation({ ...donation, donorEmail: event.target.value })} /></label>
              <label>Receipt or cash record reference<input required minLength={3} maxLength={120} value={donation.providerReference} onChange={(event) => setDonation({ ...donation, providerReference: event.target.value })} /></label>
              <label>Purpose / description<input required maxLength={300} value={donation.description} onChange={(event) => setDonation({ ...donation, description: event.target.value })} /></label>
              <button className="pb-button pb-button-primary" type="submit" disabled={busy === 'donation'}>
                {busy === 'donation' ? <LoaderCircle size={15} className="pb-spin" /> : <HandCoins size={15} />} Record reconciled donation
              </button>
            </form>
            <p className="pb-note"><ShieldCheck size={14} />The reference is unique across platform payments and donations to prevent double-crediting.</p>
          </section>
          <section className="pb-panel pb-finance-grid">
            <div>
              <div className="pb-panel-heading"><div><h3>Request a withdrawal</h3><p>This records a request; it does not transfer money automatically.</p></div></div>
              <form className="pb-withdrawal-form" onSubmit={submitWithdrawal}>
                <label>Amount (KES)<input type="number" min="1" max={finance.availableBalance} step="1" required value={withdrawal.amount} onChange={(event) => setWithdrawal({ ...withdrawal, amount: event.target.value })} /></label>
                <label>Payee name<input required maxLength={120} value={withdrawal.payeeName} onChange={(event) => setWithdrawal({ ...withdrawal, payeeName: event.target.value })} /></label>
                <label>Payout method<select value={withdrawal.payoutMethod} onChange={(event) => setWithdrawal({ ...withdrawal, payoutMethod: event.target.value, payoutDestination: '' })}><option value="mpesa">M-Pesa</option><option value="bank">Bank transfer</option></select></label>
                <label>{withdrawal.payoutMethod === 'mpesa' ? 'M-Pesa number (254XXXXXXXXX)' : 'Bank and account details'}
                  <input required maxLength={120} pattern={withdrawal.payoutMethod === 'mpesa' ? '254[0-9]{9}' : undefined} value={withdrawal.payoutDestination} onChange={(event) => setWithdrawal({ ...withdrawal, payoutDestination: event.target.value })} />
                </label>
                <label>Reason<input required maxLength={500} value={withdrawal.reason} onChange={(event) => setWithdrawal({ ...withdrawal, reason: event.target.value })} /></label>
                <button className="pb-button pb-button-primary" type="submit" disabled={busy === 'withdrawal' || Number(withdrawal.amount) > finance.availableBalance}>{busy === 'withdrawal' ? 'Recording…' : 'Reserve withdrawal amount'}</button>
              </form>
              <p className="pb-note"><ShieldCheck size={14} />Execute the transfer in your bank or M-Pesa account, then record its provider reference below. Rejected requests release reserved funds.</p>
            </div>

            <div>
              <div className="pb-panel-heading"><div><h3>Withdrawal requests</h3><p>Funds remain reserved until paid or rejected.</p></div></div>
              {!finance.openWithdrawals?.length ? <div className="pb-empty">No open withdrawal requests.</div> : (
                <div className="pb-withdrawals">
                  {finance.openWithdrawals.map((item) => (
                    <div className="pb-withdrawal" key={item._id}>
                      <div className="pb-withdrawal-head">
                        <strong>{moneyText(item.amount)}</strong>
                        <span>{item.payoutMethod === 'mpesa' ? 'M-Pesa' : 'Bank transfer'}</span>
                      </div>
                      <p>{item.payeeName} · {item.payoutDestination}</p>
                      <small>{item.reason} · Requested {dateText(item.createdAt)}</small>
                      <label>External payout reference<input value={payoutReferences[item._id] || ''} onChange={(event) => setPayoutReferences({ ...payoutReferences, [item._id]: event.target.value })} /></label>
                      <div className="pb-withdrawal-actions">
                        <button className="pb-button pb-button-primary" type="button" disabled={busy === `paid-${item._id}`} onClick={() => void markWithdrawalPaid(item)}>Mark paid</button>
                        <input aria-label="Rejection reason" placeholder="Reason if rejecting" value={rejectionReasons[item._id] || ''} onChange={(event) => setRejectionReasons({ ...rejectionReasons, [item._id]: event.target.value })} />
                        <button className="pb-button pb-button-danger" type="button" disabled={busy === `reject-${item._id}`} onClick={() => void rejectWithdrawal(item)}>Reject</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="pb-panel">
            <div className="pb-panel-heading"><div><h3>Platform transactions</h3><p>{finance.transactionCount} recorded payments and payouts · includes purchase, donation, and course receipts.</p></div></div>
            {!finance.transactions?.length ? <div className="pb-empty">No completed platform transactions.</div> : (
              <div className="pb-table-wrap">
                <table className="pb-table">
                  <thead><tr><th>Transaction</th><th>Counterparty</th><th>Receipt / reference</th><th>Amount</th><th>Date</th></tr></thead>
                  <tbody>
                    {finance.transactions.map((transaction) => (
                      <tr key={transaction.idempotencyKey}>
                        <td><span className={`pb-direction ${transaction.direction}`}>{transaction.direction === 'credit' ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}{transaction.category.replaceAll('_', ' ')}</span></td>
                        <td><strong>{transaction.counterpartyName}</strong><span>{transaction.counterpartyEmail || 'Platform payout'}</span></td>
                        <td>{transaction.reference}</td>
                        <td className={transaction.direction === 'credit' ? 'pb-credit' : 'pb-debit'}>{transaction.direction === 'credit' ? '+' : '−'}{moneyText(transaction.amount, transaction.currency)}</td>
                        <td>{dateText(transaction.occurredAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {finance.transactionCount > finance.transactionLimit && (
              <div className="pb-pagination">
                <span>Page {finance.transactionPage} of {Math.ceil(finance.transactionCount / finance.transactionLimit)}</span>
                <button type="button" className="pb-button pb-button-muted" disabled={finance.transactionPage <= 1 || loading} onClick={() => setTransactionPage((page) => page - 1)}>Previous</button>
                <button type="button" className="pb-button pb-button-muted" disabled={finance.transactionPage >= Math.ceil(finance.transactionCount / finance.transactionLimit) || loading} onClick={() => setTransactionPage((page) => page + 1)}>Next</button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function FinanceStat({ title, amount, currency, icon, tone }) {
  return (
    <article className="pb-stat">
      <div className={`pb-stat-icon ${tone}`}>{icon}</div>
      <span>{title}</span>
      <strong>{moneyText(amount, currency)}</strong>
    </article>
  );
}

const styles = `
  .platform-billing{display:grid;gap:18px;margin-top:20px}
  .pb-toolbar,.pb-panel-heading{display:flex;align-items:center;justify-content:space-between;gap:14px}
  .pb-toolbar{margin-bottom:2px}.pb-toolbar h2{margin:4px 0;font-size:1.55rem;letter-spacing:-.04em}.pb-toolbar p,.pb-panel-heading p{margin:3px 0 0;color:#7b8797;font-size:.8rem}
  .pb-eyebrow{color:#16845b;font-size:.64rem;font-weight:850;letter-spacing:.14em}
  .pb-panel{padding:18px;background:#fff;border:1px solid #e7ebf1;border-radius:16px;box-shadow:0 6px 20px rgba(15,23,42,.035)}
  .pb-panel-heading{margin-bottom:15px}.pb-panel-heading h3{margin:0;font-size:1rem;letter-spacing:-.02em}.pb-panel-heading h4{margin:0}
  .pb-button{min-height:36px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid transparent;border-radius:9px;font-size:.76rem;font-weight:750;cursor:pointer;white-space:nowrap}
  .pb-button:disabled{opacity:.55;cursor:not-allowed}.pb-button-primary{background:#14734f;color:#fff}.pb-button-primary:hover:not(:disabled){background:#0b5138}
  .pb-button-muted{background:#f8fafc;border-color:#e2e8f0;color:#334155}.pb-button-muted:hover:not(:disabled){background:#f1f5f9}
  .pb-button-danger{background:#fff7f4;border-color:#f5d0c8;color:#9a3412}
  .pb-pricing-form{display:grid;grid-template-columns:repeat(2,minmax(170px,1fr)) auto auto;gap:12px;align-items:end}
  .pb-pricing-form label,.pb-manual-form label,.pb-withdrawal-form label,.pb-withdrawal label{display:grid;gap:6px;color:#475569;font-size:.72rem;font-weight:750}
  .pb-pricing-form input:not([type=checkbox]),.pb-manual-form input,.pb-manual-form select,.pb-withdrawal-form input,.pb-withdrawal-form select,.pb-withdrawal input{height:39px;width:100%;padding:0 10px;border:1px solid #dbe2ea;border-radius:9px;background:#fff;color:#0f172a;font:inherit;font-weight:500}
  .pb-toggle{display:flex!important;align-items:center;gap:8px;white-space:nowrap}.pb-toggle input{width:16px;height:16px;accent-color:#14734f}
  .pb-note{display:flex;align-items:flex-start;gap:8px;margin:14px 0 0;color:#758294;font-size:.72rem;line-height:1.55}.pb-note svg{flex:0 0 auto;color:#16845b}
  .pb-gateway-status{display:grid;gap:4px;padding:11px 13px;margin:0 0 14px;border:1px solid;border-radius:10px;font-size:.75rem;line-height:1.5}.pb-gateway-status span{font-size:.72rem}.pb-gateway-status.ready{background:#edf8ef;border-color:#cfe8d3;color:#21643a}.pb-gateway-status.blocked{background:#fff7f4;border-color:#f4c7bd;color:#9a3412}
  .pb-state{display:inline-flex;align-items:center;padding:5px 9px;border-radius:999px;background:#f1f5f9;color:#526174;font-size:.66rem;font-weight:800;text-transform:capitalize;white-space:nowrap}
  .pb-state-green{background:#e8f5ed;color:#14734f}.pb-state-blue{background:#eaf2ff;color:#2259a5}
  .pb-alert,.pb-notice{display:flex;align-items:flex-start;gap:8px;padding:11px 13px;border-radius:10px;font-size:.8rem}.pb-alert{background:#fff7f4;border:1px solid #f4c7bd;color:#9a3412}.pb-notice{background:#edf8ef;border:1px solid #cfe8d3;color:#21643a}
  .pb-loading,.pb-empty{display:flex;align-items:center;justify-content:center;gap:9px;padding:28px;color:#748195;font-size:.82rem}
  .pb-pagination{display:flex;align-items:center;justify-content:flex-end;gap:9px;margin-top:14px;color:#64748b;font-size:.74rem}.pb-pagination>span{margin-right:auto}
  .pb-manual-form{margin:0 0 18px;padding:16px;border:1px solid #e1e9e2;border-radius:13px;background:#f8fbf8}.pb-manual-form h4{margin:0;font-size:.9rem}.pb-manual-form>p{margin:4px 0 14px;color:#718077;font-size:.76rem}
  .pb-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;margin-bottom:14px}
  .pb-table-wrap{overflow:auto}.pb-table{width:100%;border-collapse:collapse;min-width:760px}.pb-table th{padding:10px;text-align:left;background:#f8fafc;color:#778397;font-size:.64rem;letter-spacing:.07em;text-transform:uppercase}
  .pb-table td{padding:12px 10px;border-bottom:1px solid #edf0f4;color:#344054;font-size:.76rem;vertical-align:middle}.pb-table td:first-child{min-width:180px}.pb-table td strong,.pb-table td span,.pb-table td small{display:block}.pb-table td span,.pb-table td small{margin-top:3px;color:#778397;font-size:.69rem}
  .pb-actions{min-width:130px}.pb-actions .pb-button{margin:2px}
  .pb-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .pb-stat{min-height:118px;padding:15px;background:#fff;border:1px solid #e7ebf1;border-radius:14px;display:grid;align-content:start;gap:7px}.pb-stat-icon{width:31px;height:31px;border-radius:10px;display:grid;place-items:center}.pb-stat-icon.green{background:#e8f5ed;color:#14734f}.pb-stat-icon.blue{background:#eaf2ff;color:#2259a5}.pb-stat-icon.amber{background:#fff5e6;color:#a15c08}.pb-stat span{color:#778397;font-size:.7rem}.pb-stat strong{font-size:1.04rem;letter-spacing:-.025em}
  .pb-finance-grid{display:grid;grid-template-columns:minmax(260px,.78fr) minmax(0,1.22fr);gap:22px}
  .pb-donation-form{grid-template-columns:repeat(3,minmax(0,1fr));align-items:end}
  .pb-state-amber{background:#fff5e6;color:#a15c08}
  .pb-license-list{display:grid;gap:12px}
  .pb-license-card{padding:16px;border:1px solid #e5eaf0;border-radius:13px;background:#fff}
  .pb-license-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
  .pb-license-heading h4{margin:4px 0;font-size:.95rem}.pb-license-heading p{margin:0;color:#778397;font-size:.72rem}
  .pb-license-type{color:#16845b;font-size:.62rem;font-weight:850;letter-spacing:.1em;text-transform:uppercase}
  .pb-license-facts{display:flex;gap:22px;flex-wrap:wrap;margin:14px 0;padding:11px 0;border-top:1px solid #edf0f4;border-bottom:1px solid #edf0f4}
  .pb-license-facts span{display:grid;gap:3px;color:#778397;font-size:.67rem}.pb-license-facts strong{color:#334155;font-size:.73rem;font-weight:750}
  .pb-license-actions{display:grid;grid-template-columns:minmax(180px,.8fr) minmax(300px,1.2fr);gap:16px;align-items:end}
  .pb-license-freeze,.pb-license-renew{display:flex;align-items:end;gap:8px;flex-wrap:wrap}
  .pb-license-freeze label,.pb-license-renew label{display:grid;flex:1;min-width:130px;gap:6px;color:#475569;font-size:.68rem;font-weight:750}
  .pb-license-freeze input,.pb-license-renew input,.pb-license-renew select{height:36px;width:100%;padding:0 9px;border:1px solid #dbe2ea;border-radius:8px;background:#fff;color:#0f172a;font:inherit;font-weight:500}
  .pb-license-amount{padding:9px 0;color:#14734f;font-size:.73rem;font-weight:850;white-space:nowrap}
  .pb-withdrawal-form{display:grid;gap:11px}.pb-withdrawal-form .pb-button{margin-top:4px;justify-self:start}
  .pb-withdrawals{display:grid;gap:11px}.pb-withdrawal{padding:13px;border:1px solid #e5eaf0;border-radius:12px}.pb-withdrawal-head{display:flex;justify-content:space-between;align-items:center}.pb-withdrawal-head strong{font-size:.92rem}.pb-withdrawal-head span,.pb-withdrawal small{color:#758294;font-size:.69rem}.pb-withdrawal p{margin:7px 0;color:#475569;font-size:.77rem}.pb-withdrawal small{display:block;line-height:1.5}.pb-withdrawal label{margin-top:10px}.pb-withdrawal-actions{display:grid;grid-template-columns:auto minmax(100px,1fr) auto;gap:7px;align-items:center;margin-top:9px}.pb-withdrawal-actions input{height:35px;font-size:.73rem}
  .pb-direction{display:inline-flex!important;align-items:center;gap:6px;text-transform:capitalize;color:#475569!important}.pb-direction.credit{color:#14734f!important}.pb-direction.debit{color:#2259a5!important}.pb-credit{color:#14734f!important;font-weight:800}.pb-debit{color:#2259a5!important;font-weight:800}
  .pb-spin{animation:pb-spin 1s linear infinite}@keyframes pb-spin{to{transform:rotate(360deg)}}
  @media(max-width:900px){.pb-pricing-form{grid-template-columns:repeat(2,minmax(0,1fr))}.pb-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pb-finance-grid{grid-template-columns:1fr}.pb-donation-form{grid-template-columns:repeat(2,minmax(0,1fr))}.pb-license-actions{grid-template-columns:1fr}}
  @media(max-width:600px){.pb-toolbar,.pb-panel-heading{align-items:flex-start;flex-direction:column}.pb-pricing-form,.pb-form-grid,.pb-donation-form{grid-template-columns:1fr}.pb-stats{grid-template-columns:1fr 1fr}.pb-withdrawal-actions{grid-template-columns:1fr}.pb-panel{padding:14px}.pb-license-heading{align-items:flex-start;flex-direction:column}}
`;
