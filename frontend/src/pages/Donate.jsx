import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, HeartHandshake, LoaderCircle, ShieldCheck } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { secureFetch } from '../auth/authApi';

const emptyDonor = { amount: '', donorName: '', donorEmail: '', phone: '' };
const amountText = (amount) => `KES ${Number(amount || 0).toLocaleString('en-KE')}`;

export default function Donate() {
  const [donor, setDonor] = useState(emptyDonor);
  const [checkoutAvailable, setCheckoutAvailable] = useState(false);
  const [loadingPricing, setLoadingPricing] = useState(true);
  const [donation, setDonation] = useState(null);
  const [status, setStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    secureFetch('/api/platform-billing/pricing')
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Donation checkout is unavailable.');
        if (active) setCheckoutAvailable(Boolean(data.donationCheckoutAvailable));
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Donation checkout is unavailable.');
      })
      .finally(() => {
        if (active) setLoadingPricing(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!donation) return undefined;
    let active = true;
    let intervalId;
    let attempts = 0;
    const checkStatus = async () => {
      try {
        const response = await secureFetch(
          `/api/platform-billing/donations/${encodeURIComponent(donation.donationId)}/status`,
          { headers: { 'X-Donation-Token': donation.statusToken } }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to check donation status.');
        if (!active) return;
        setStatus(data);
        setStatusError('');
        if (['confirmed', 'payment_failed', 'payment_review'].includes(data.status)) {
          window.clearInterval(intervalId);
        }
      } catch (statusLoadError) {
        if (active) setStatusError(statusLoadError.message || 'Donation status is temporarily unavailable.');
      }
    };
    void checkStatus();
    intervalId = window.setInterval(() => {
      attempts += 1;
      if (attempts >= 30) {
        window.clearInterval(intervalId);
        return;
      }
      void checkStatus();
    }, 10000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [donation, refresh]);

  const updateDonor = (event) => {
    const { name, value } = event.target;
    setDonor((current) => ({ ...current, [name]: value }));
  };

  const submitDonation = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await secureFetch('/api/platform-billing/donations', {
        method: 'POST',
        body: JSON.stringify({ ...donor, amount: Number(donor.amount) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to send the M-Pesa payment prompt.');
      setDonation(data);
      setStatus({
        status: 'payment_pending',
        amount: data.amount,
        currency: data.currency,
      });
    } catch (submitError) {
      setError(submitError.message || 'Unable to start the donation.');
    } finally {
      setSubmitting(false);
    }
  };

  const startAnotherDonation = () => {
    setDonation(null);
    setStatus(null);
    setStatusError('');
    setError('');
    setDonor(emptyDonor);
  };

  const isTerminal = ['confirmed', 'payment_failed', 'payment_review'].includes(status?.status);

  return (
    <main className="donate-shell">
      <style>{styles}</style>
      <header className="donate-header">
        <Link to="/" aria-label="SomeshaKakuma home"><BrandLogo /></Link>
        <Link className="donate-back" to="/"><ArrowLeft size={16} /> Back to SomeshaKakuma</Link>
      </header>
      <section className="donate-layout">
        <div className="donate-intro">
          <div className="donate-icon"><HeartHandshake size={23} /></div>
          <span className="donate-eyebrow">SUPPORT THE MISSION</span>
          <h1>Help make learning more connected.</h1>
          <p>Your contribution supports digital access, educator capacity, learning resources and tools that help education communities coordinate their work.</p>
          <div className="donate-security"><ShieldCheck size={18} /><span>Payments are processed by M-Pesa. Enter your PIN only on the prompt sent to your phone.</span></div>
        </div>
        <div className="donate-card">
          {!donation ? (
            <form onSubmit={submitDonation}>
              <h2>Make a donation</h2>
              <p className="donate-card-copy">Choose an amount and confirm the M-Pesa prompt on your phone.</p>
              {!checkoutAvailable && !loadingPricing && (
                <div className="donate-alert" role="status">{error || 'Online M-Pesa donations are not configured yet. Please try again later.'}</div>
              )}
              <label htmlFor="donationAmount">Amount (KES)</label>
              <input id="donationAmount" name="amount" type="number" min="1" max="150000" step="1" required value={donor.amount} onChange={updateDonor} />
              <label htmlFor="donorName">Your name</label>
              <input id="donorName" name="donorName" required maxLength="120" autoComplete="name" value={donor.donorName} onChange={updateDonor} />
              <label htmlFor="donorEmail">Email (optional)</label>
              <input id="donorEmail" name="donorEmail" type="email" maxLength="254" autoComplete="email" value={donor.donorEmail} onChange={updateDonor} />
              <label htmlFor="donorPhone">M-Pesa phone number</label>
              <input id="donorPhone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="2547XXXXXXXX" pattern="254[0-9]{9}" value={donor.phone} onChange={updateDonor} />
              {error && checkoutAvailable && <div className="donate-alert" role="alert">{error}</div>}
              <button type="submit" className="donate-submit" disabled={submitting || loadingPricing || !checkoutAvailable}>
                {submitting ? <><LoaderCircle className="donate-spin" size={17} /> Sending prompt…</> : `Donate ${amountText(donor.amount)} with M-Pesa`}
              </button>
              <small className="donate-consent">A payment receipt will appear here after M-Pesa confirms the transaction.</small>
            </form>
          ) : (
            <div className="donate-progress" aria-live="polite">
              <div className="donate-progress-icon">
                {status?.status === 'confirmed'
                  ? <CheckCircle2 size={26} />
                  : <LoaderCircle className="donate-spin" size={25} />}
              </div>
              <h2>
                {status?.status === 'confirmed'
                  ? 'Donation confirmed'
                  : status?.status === 'payment_failed'
                  ? 'Payment not completed'
                  : status?.status === 'payment_review'
                  ? 'Payment needs review'
                  : 'Confirm the prompt on your phone'}
              </h2>
              <p>
                {status?.status === 'confirmed'
                  ? 'M-Pesa confirmed your donation. Thank you for supporting education access.'
                  : status?.status === 'payment_failed'
                  ? 'The payment was not completed. You can try again when ready.'
                  : status?.status === 'payment_review'
                  ? 'We received a payment response that needs review. Do not retry this donation; contact SomeshaKakuma support.'
                  : 'Enter your M-Pesa PIN only on the STK prompt. This page will update when the provider confirms the payment.'}
              </p>
              <div className="donate-reference">
                <span>Donation amount</span>
                <strong>{amountText(status?.amount || donation.amount)}</strong>
                {status?.receipt && <><span>M-Pesa receipt</span><strong>{status.receipt}</strong></>}
                {status?.paidAt && <small>Confirmed {new Date(status.paidAt).toLocaleString()}</small>}
                {!status?.receipt && <small>Request reference {donation.donationId}</small>}
              </div>
              {statusError && <div className="donate-alert" role="status">{statusError}</div>}
              {!isTerminal ? (
                <button type="button" className="donate-recheck" onClick={() => setRefresh((value) => value + 1)}>Check payment status</button>
              ) : (
                <button type="button" className="donate-recheck" onClick={startAnotherDonation}>Make another donation</button>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

const styles = `
  .donate-shell{min-height:100vh;background:#f4f7f4;color:#17241e;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
  .donate-header{height:76px;padding:0 clamp(20px,5vw,72px);display:flex;align-items:center;justify-content:space-between;background:#fff;border-bottom:1px solid #e4ebe5}
  .donate-header>a:first-child{display:inline-flex}.donate-back{display:inline-flex;align-items:center;gap:8px;color:#326149;font-size:.88rem;font-weight:700}
  .donate-layout{width:min(980px,calc(100% - 36px));margin:54px auto;display:grid;grid-template-columns:.9fr 1.1fr;gap:28px;align-items:start}
  .donate-intro,.donate-card{background:#fff;border:1px solid #e1e9e2;border-radius:22px;box-shadow:0 20px 55px rgba(13,45,32,.06)}
  .donate-intro{padding:34px;background:linear-gradient(150deg,#fff 20%,#f1f8f2)}.donate-icon{width:48px;height:48px;display:grid;place-items:center;border-radius:15px;color:#fff;background:#14734f;margin-bottom:26px}
  .donate-eyebrow{font-size:.68rem;font-weight:850;letter-spacing:.14em;color:#16845b}.donate-intro h1{font-size:clamp(2rem,4vw,2.7rem);line-height:1.13;letter-spacing:-.05em;margin:12px 0}
  .donate-intro>p,.donate-card-copy,.donate-progress>p{color:#65756b;line-height:1.7;font-size:.94rem}.donate-security{display:flex;gap:11px;align-items:flex-start;margin-top:24px;color:#386b4d;font-size:.8rem;line-height:1.6}.donate-security svg{flex:0 0 auto}
  .donate-card{padding:30px}.donate-card h2,.donate-progress h2{margin:0;font-size:1.38rem;letter-spacing:-.035em}.donate-card form{display:grid}.donate-card-copy{margin:7px 0 23px;font-size:.84rem}
  .donate-card label{margin:13px 0 6px;font-size:.78rem;font-weight:750;color:#35453a}.donate-card input{width:100%;height:44px;padding:0 12px;border:1px solid #d5e0d7;border-radius:10px;background:#fff;color:#17241e;font-size:.88rem}.donate-card input:focus{outline:3px solid rgba(32,163,111,.18);border-color:#16845b}
  .donate-submit{min-height:48px;margin-top:22px;border:0;border-radius:11px;background:#14734f;color:#fff;font-size:.9rem;font-weight:780;display:flex;align-items:center;justify-content:center;gap:9px}.donate-submit:disabled{opacity:.55;cursor:not-allowed}
  .donate-consent{margin-top:11px;text-align:center;color:#718077;font-size:.73rem}.donate-alert{margin-top:14px;padding:11px 13px;border:1px solid #f4c7bd;border-radius:10px;color:#9a3412;background:#fff7f4;font-size:.83rem}
  .donate-progress{text-align:center;padding:24px 2px}.donate-progress-icon{width:56px;height:56px;margin:0 auto 18px;display:grid;place-items:center;border-radius:18px;background:#e8f4eb;color:#14734f}.donate-progress>p{max-width:440px;margin:10px auto 23px}
  .donate-reference{display:grid;gap:6px;padding:16px;border:1px solid #e1e9e2;border-radius:13px;background:#f7faf7}.donate-reference span,.donate-reference small{font-size:.75rem;color:#718077}.donate-reference strong{font-size:.9rem;overflow-wrap:anywhere}
  .donate-recheck{margin-top:18px;padding:9px 13px;border:1px solid #d5e2d8;border-radius:9px;background:#fff;color:#326149;font-size:.8rem;font-weight:750}.donate-spin{animation:donate-spin 1s linear infinite}@keyframes donate-spin{to{transform:rotate(360deg)}}
  @media(max-width:780px){.donate-layout{grid-template-columns:1fr;margin:24px auto}.donate-intro{padding:26px}.donate-card{padding:23px}.donate-header{padding:0 18px}.donate-back{font-size:0}.donate-back svg{width:20px;height:20px}}
`;
