import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, LoaderCircle, ShieldCheck } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { secureFetch } from '../auth/authApi';

const emptyForm = {
  schoolName: '',
  schoolCode: '',
  organizationName: '',
  address: '',
  adminName: '',
  adminEmail: '',
  phone: '',
};

const amountText = (amount) => (
  Number.isSafeInteger(amount) ? `KES ${amount.toLocaleString('en-KE')}` : 'Price not set'
);

export default function PurchasePlan() {
  const [searchParams] = useSearchParams();
  const tenantType = searchParams.get('type') === 'organization' ? 'organization' : 'institution';
  const [pricing, setPricing] = useState(null);
  const [billingPeriod, setBillingPeriod] = useState('yearly');
  const [form, setForm] = useState(emptyForm);
  const [purchase, setPurchase] = useState(null);
  const [purchaseStatus, setPurchaseStatus] = useState(null);
  const [statusRefresh, setStatusRefresh] = useState(0);
  const [loadingPricing, setLoadingPricing] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let active = true;
    const loadPricing = async () => {
      try {
        const response = await secureFetch('/api/platform-billing/pricing');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to load current license pricing.');
        if (active) setPricing(data);
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load current license pricing.');
      } finally {
        if (active) setLoadingPricing(false);
      }
    };
    void loadPricing();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!purchase) return undefined;
    let active = true;
    let intervalId;
    let checks = 0;
    const checkStatus = async () => {
      try {
        const response = await secureFetch(
          `/api/platform-billing/purchases/${encodeURIComponent(purchase.purchaseId)}/status`,
          { headers: { 'X-Purchase-Token': purchase.statusToken } }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to check payment status.');
        if (!active) return;
        setPurchaseStatus(data);
        setStatusError('');
        if (['approved', 'pending_approval', 'payment_failed', 'payment_review', 'rejected'].includes(data.status)) {
          window.clearInterval(intervalId);
        }
      } catch (statusLoadError) {
        if (active) setStatusError(statusLoadError.message || 'Payment status is temporarily unavailable.');
      }
    };
    void checkStatus();
    intervalId = window.setInterval(() => {
      checks += 1;
      if (checks >= 20) {
        window.clearInterval(intervalId);
        return;
      }
      void checkStatus();
    }, 15000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [purchase, statusRefresh]);

  const tenantPrefix = tenantType === 'institution' ? 'institution' : 'organization';
  const periodSuffix = billingPeriod === 'yearly' ? 'Annual' : billingPeriod === 'monthly' ? 'Monthly' : 'Lifetime';
  const price = pricing?.[`${tenantPrefix}${periodSuffix}Price`];
  const darajaPriceAvailable = Number.isSafeInteger(price) && price >= 1 && price <= 150000;
  const tenantName = tenantType === 'institution' ? 'Institution' : 'Organization';
  const periodLabel = billingPeriod === 'yearly' ? 'Yearly' : billingPeriod === 'monthly' ? 'Monthly' : 'Lifetime';
  const paymentConfirmed = purchaseStatus?.paymentStatus === 'success'
    || ['pending_approval', 'approved'].includes(purchaseStatus?.status);

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const submitPurchase = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await secureFetch('/api/platform-billing/purchases', {
        method: 'POST',
        body: JSON.stringify({
          tenantType,
          billingPeriod,
          schoolName: form.schoolName,
          schoolCode: form.schoolCode,
          organizationName: form.organizationName,
          address: form.address,
          adminName: form.adminName,
          adminEmail: form.adminEmail,
          phone: form.phone,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to start M-Pesa checkout.');
      setPurchase(data);
      setPurchaseStatus({
        status: 'payment_pending',
        paymentStatus: 'pending',
        amount: data.amount,
        currency: data.currency,
      });
    } catch (submitError) {
      setError(submitError.message || 'Unable to start M-Pesa checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="purchase-shell">
      <style>{styles}</style>
      <header className="purchase-header">
        <Link to="/" aria-label="SomeshaKakuma home"><BrandLogo /></Link>
        <Link className="purchase-back" to="/"><ArrowLeft size={16} /> Back to SomeshaKakuma</Link>
      </header>

      <section className="purchase-layout">
        <div className="purchase-intro">
          <div className="purchase-icon"><Building2 size={22} /></div>
          <span className="purchase-eyebrow">{periodLabel.toUpperCase()} PLATFORM ACCESS</span>
          <h1>Set up your {tenantType === 'institution' ? 'institution' : 'organization'} workspace.</h1>
          <p>Choose an access period, submit administrator details, and confirm the license payment on your registered M-Pesa phone.</p>
          <div className="purchase-price">
            <span>{tenantName} {periodLabel.toLowerCase()} license</span>
            <strong>{loadingPricing ? 'Loading price…' : amountText(price)}</strong>
            <small>{billingPeriod === 'lifetime' ? 'Lifetime access' : billingPeriod === 'monthly' ? 'One-month access' : 'One-year access'} · Kenyan shillings</small>
          </div>
          <div className="purchase-security"><ShieldCheck size={18} /><span>Access is created only after payment confirmation and system administrator approval.</span></div>
        </div>

        <div className="purchase-card">
          {!purchase ? (
            <form onSubmit={submitPurchase}>
              <h2>Purchase request</h2>
              <p className="purchase-card-copy">Use the details of the administrator who will manage this workspace.</p>
              <label htmlFor="billingPeriod">License period</label>
              <select id="billingPeriod" value={billingPeriod} onChange={(event) => setBillingPeriod(event.target.value)}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="lifetime">Lifetime</option>
              </select>
              {pricing && !pricing.checkoutAvailable && (
                <div className="purchase-alert" role="status">
                  {pricing.checkoutBlockers?.length
                    ? pricing.checkoutBlockers.join(' ')
                    : pricing.checkoutUnavailableReason || 'Online checkout is unavailable. Contact the platform administrator before submitting payment details.'}
                </div>
              )}
              {pricing?.checkoutAvailable && pricing.paymentEnvironment === 'sandbox' && (
                <div className="purchase-alert" role="status">Daraja sandbox is active. This can test the STK flow but will not charge a real M-Pesa account.</div>
              )}
              {pricing && (!Number.isSafeInteger(price) || price < 1) && (
                <div className="purchase-alert" role="status">This license period has no valid price configured. Contact the System Administrator.</div>
              )}
              {Number.isSafeInteger(price) && price > 150000 && (
                <div className="purchase-alert" role="status">This plan exceeds the M-Pesa checkout limit. Contact the platform administrator for a verified bank payment.</div>
              )}
              {tenantType === 'institution' ? (
                <>
                  <label htmlFor="schoolName">Institution name</label>
                  <input id="schoolName" name="schoolName" required maxLength={200} value={form.schoolName} onChange={updateForm} />
                  <label htmlFor="schoolCode">Institution code</label>
                  <input id="schoolCode" name="schoolCode" required maxLength={40} value={form.schoolCode} onChange={updateForm} />
                </>
              ) : (
                <>
                  <label htmlFor="organizationName">Organization name</label>
                  <input id="organizationName" name="organizationName" required maxLength={200} value={form.organizationName} onChange={updateForm} />
                </>
              )}
              <label htmlFor="address">Address</label>
              <input id="address" name="address" maxLength={500} value={form.address} onChange={updateForm} />
              <label htmlFor="adminName">Administrator full name</label>
              <input id="adminName" name="adminName" required maxLength={120} value={form.adminName} onChange={updateForm} />
              <label htmlFor="adminEmail">Administrator email</label>
              <input id="adminEmail" name="adminEmail" type="email" required maxLength={254} autoComplete="email" value={form.adminEmail} onChange={updateForm} />
              <label htmlFor="phone">M-Pesa phone number</label>
              <input id="phone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="2547XXXXXXXX" pattern="254[0-9]{9}" value={form.phone} onChange={updateForm} />
              {error && <div className="purchase-alert" role="alert">{error}</div>}
              <button className="purchase-submit" type="submit" disabled={submitting || loadingPricing || !pricing?.checkoutAvailable || !darajaPriceAvailable}>
                {submitting ? <><LoaderCircle className="purchase-spin" size={17} /> Sending payment request…</> : `Pay ${amountText(price)} with M-Pesa`}
              </button>
              <small className="purchase-consent">An M-Pesa prompt will appear on the number above. No password is collected here.</small>
            </form>
          ) : (
            <div className="purchase-progress" aria-live="polite">
              <div className="purchase-progress-icon">
                {paymentConfirmed ? <CheckCircle2 size={25} /> : <LoaderCircle className="purchase-spin" size={25} />}
              </div>
              <h2>
                {purchaseStatus?.status === 'approved'
                  ? 'Access approved'
                  : purchaseStatus?.status === 'payment_failed'
                  ? 'Payment not completed'
                  : purchaseStatus?.status === 'payment_review'
                  ? 'Payment needs review'
                  : purchaseStatus?.status === 'pending_approval'
                  ? 'Payment received'
                  : purchaseStatus?.paymentStatus === 'success'
                  ? 'Payment received'
                  : 'Confirm payment on your phone'}
              </h2>
              <p>
                {purchaseStatus?.status === 'approved'
                  ? 'Your workspace is ready. Check the administrator email for a one-time password setup link.'
                  : purchaseStatus?.status === 'payment_failed'
                  ? 'The payment was not completed. You can return to pricing and submit a new request.'
                  : purchaseStatus?.status === 'payment_review'
                  ? 'The payment details need manual reconciliation. Do not retry unless the platform team asks you to.'
                  : purchaseStatus?.status === 'pending_approval'
                  ? 'The M-Pesa receipt is confirmed. A system administrator will approve the workspace and email a one-time password setup link.'
                  : purchaseStatus?.paymentStatus === 'success'
                  ? 'Your payment is confirmed. The purchase is in the System Admin approval queue; an administrator will approve the workspace and email a one-time password setup link.'
                  : 'Approve the M-Pesa prompt to continue. This page will update when Daraja confirms the payment.'}
              </p>
              <div className="purchase-reference">
                <span>Purchase reference</span>
                <strong>{purchase.purchaseId}</strong>
                <small>{purchaseStatus?.currency || purchase.currency} {Number(purchaseStatus?.amount || purchase.amount).toLocaleString('en-KE')}</small>
                {purchaseStatus?.paymentReference && (
                  <>
                    <span>M-Pesa receipt</span>
                    <strong>{purchaseStatus.paymentReference}</strong>
                  </>
                )}
              </div>
              {statusError && <div className="purchase-alert" role="status">{statusError}</div>}
              <button
                type="button"
                className="purchase-recheck"
                disabled={['approved', 'pending_approval', 'payment_failed', 'payment_review', 'rejected'].includes(purchaseStatus?.status)}
                onClick={() => setStatusRefresh((value) => value + 1)}
              >
                Check payment status
              </button>
              <Link className="purchase-home" to="/">Return to the home page</Link>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

const styles = `
  .purchase-shell{min-height:100vh;background:#f4f7f4;color:#17241e;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
  .purchase-header{height:76px;padding:0 clamp(20px,5vw,72px);display:flex;align-items:center;justify-content:space-between;background:#fff;border-bottom:1px solid #e4ebe5}
  .purchase-header>a:first-child{display:inline-flex}
  .purchase-back,.purchase-home{display:inline-flex;align-items:center;gap:8px;color:#326149;font-size:.88rem;font-weight:700}
  .purchase-layout{width:min(1080px,calc(100% - 36px));margin:54px auto;display:grid;grid-template-columns:.9fr 1.1fr;gap:28px;align-items:start}
  .purchase-intro,.purchase-card{background:#fff;border:1px solid #e1e9e2;border-radius:22px;box-shadow:0 20px 55px rgba(13,45,32,.06)}
  .purchase-intro{padding:34px;background:linear-gradient(150deg,#fff 20%,#f1f8f2)}
  .purchase-icon{width:48px;height:48px;display:grid;place-items:center;border-radius:15px;color:#fff;background:#14734f;margin-bottom:26px}
  .purchase-eyebrow{font-size:.68rem;font-weight:850;letter-spacing:.14em;color:#16845b}
  .purchase-intro h1{font-size:clamp(2rem,4vw,2.7rem);line-height:1.13;letter-spacing:-.05em;margin:12px 0}
  .purchase-intro>p,.purchase-card-copy,.purchase-progress>p{color:#65756b;line-height:1.7;font-size:.94rem}
  .purchase-price{display:grid;gap:5px;margin-top:30px;padding:20px;border-radius:16px;background:#f1f6f1;border:1px solid #e2ece3}
  .purchase-price>span,.purchase-price small{font-size:.78rem;color:#64756a}
  .purchase-price strong{font-size:1.7rem;letter-spacing:-.04em;color:#0c452f}
  .purchase-security{display:flex;gap:11px;align-items:flex-start;margin-top:18px;color:#386b4d;font-size:.8rem;line-height:1.6}
  .purchase-security svg{flex:0 0 auto;margin-top:1px}
  .purchase-card{padding:30px}
  .purchase-card h2,.purchase-progress h2{margin:0;font-size:1.38rem;letter-spacing:-.035em}
  .purchase-card-copy{margin:7px 0 23px;font-size:.84rem}
  .purchase-card form{display:grid}
  .purchase-card label{margin:13px 0 6px;font-size:.78rem;font-weight:750;color:#35453a}
  .purchase-card input{width:100%;height:44px;padding:0 12px;border:1px solid #d5e0d7;border-radius:10px;background:#fff;color:#17241e;font-size:.88rem}
  .purchase-card input:focus{outline:3px solid rgba(32,163,111,.18);border-color:#16845b}
  .purchase-submit{min-height:48px;margin-top:22px;border:0;border-radius:11px;background:#14734f;color:#fff;font-size:.9rem;font-weight:780;display:flex;align-items:center;justify-content:center;gap:9px}
  .purchase-submit:hover:not(:disabled){background:#0b5138}
  .purchase-submit:disabled{opacity:.55;cursor:not-allowed}
  .purchase-consent{margin-top:11px;text-align:center;color:#718077;font-size:.73rem}
  .purchase-alert{margin-top:14px;padding:11px 13px;border:1px solid #f4c7bd;border-radius:10px;color:#9a3412;background:#fff7f4;font-size:.83rem}
  .purchase-progress{text-align:center;padding:24px 2px}
  .purchase-progress-icon{width:56px;height:56px;margin:0 auto 18px;display:grid;place-items:center;border-radius:18px;background:#e8f4eb;color:#14734f}
  .purchase-progress>p{max-width:440px;margin:10px auto 23px}
  .purchase-reference{display:grid;gap:5px;padding:16px;border:1px solid #e1e9e2;border-radius:13px;background:#f7faf7}
  .purchase-reference span,.purchase-reference small{font-size:.75rem;color:#718077}
  .purchase-reference strong{font-size:.85rem;overflow-wrap:anywhere}
  .purchase-home{margin-top:20px}
  .purchase-recheck{margin-top:18px;padding:8px 12px;border:1px solid #d5e2d8;border-radius:9px;background:#fff;color:#326149;font-size:.78rem;font-weight:750}
  .purchase-recheck:disabled{opacity:.55;cursor:not-allowed}
  .purchase-spin{animation:purchase-spin 1s linear infinite}
  @keyframes purchase-spin{to{transform:rotate(360deg)}}
  @media(max-width:780px){.purchase-layout{grid-template-columns:1fr;margin:24px auto}.purchase-intro{padding:26px}.purchase-card{padding:23px}.purchase-header{padding:0 18px}.purchase-back{font-size:0}.purchase-back svg{width:20px;height:20px}}
`;
