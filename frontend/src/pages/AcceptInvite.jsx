import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { secureFetch } from '../auth/authApi';

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await secureFetch('/api/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to activate this account.');
      setComplete(true);
      window.setTimeout(() => navigate('/login', { replace: true }), 1800);
    } catch (submitError) {
      setError(submitError.message || 'Unable to activate this account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="invite-shell">
      <style>{styles}</style>
      <header className="invite-header">
        <Link to="/" aria-label="SomeshaKakuma home"><BrandLogo /></Link>
        <Link to="/login" className="invite-back"><ArrowLeft size={16} /> Sign in</Link>
      </header>
      <section className="invite-card">
        <div className="invite-icon">{complete ? <CheckCircle2 size={22} /> : <KeyRound size={22} />}</div>
        {complete ? (
          <>
            <h1>Account activated</h1>
            <p>Your password is set. You can now sign in to your SomeshaKakuma workspace.</p>
            <Link className="invite-submit invite-link" to="/login">Continue to sign in</Link>
          </>
        ) : (
          <>
            <span className="invite-eyebrow">SECURE ACCOUNT SETUP</span>
            <h1>Set your administrator password</h1>
            <p>Use a unique password. This one-time invitation expires after 48 hours.</p>
            {!token && <div className="invite-error" role="alert">This invitation link is missing its setup token.</div>}
            <form onSubmit={submit}>
              <label htmlFor="new-password">New password</label>
              <input id="new-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
              <small>At least 12 characters with uppercase, lowercase, a number, and a symbol.</small>
              <label htmlFor="confirm-password">Confirm password</label>
              <input id="confirm-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              {error && <div className="invite-error" role="alert">{error}</div>}
              <button className="invite-submit" type="submit" disabled={!token || submitting}>
                {submitting ? 'Activating account…' : 'Set password and activate'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

const styles = `
  .invite-shell{min-height:100vh;background:#f4f7f4;color:#17241e;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
  .invite-header{height:76px;padding:0 clamp(20px,5vw,72px);display:flex;align-items:center;justify-content:space-between;background:#fff;border-bottom:1px solid #e4ebe5}
  .invite-header>a:first-child{display:inline-flex}
  .invite-back{display:inline-flex;align-items:center;gap:8px;color:#326149;font-size:.88rem;font-weight:700}
  .invite-card{width:min(480px,calc(100% - 36px));margin:70px auto;padding:34px;background:#fff;border:1px solid #e1e9e2;border-radius:22px;box-shadow:0 20px 55px rgba(13,45,32,.07)}
  .invite-icon{width:48px;height:48px;display:grid;place-items:center;margin-bottom:23px;border-radius:15px;background:#e8f4eb;color:#14734f}
  .invite-eyebrow{color:#16845b;font-size:.68rem;font-weight:850;letter-spacing:.14em}
  .invite-card h1{margin:10px 0;font-size:1.8rem;line-height:1.2;letter-spacing:-.045em}
  .invite-card p{color:#65756b;font-size:.9rem;line-height:1.7}
  .invite-card form{display:grid;margin-top:22px}
  .invite-card label{margin:14px 0 6px;font-size:.78rem;font-weight:750}
  .invite-card input{height:45px;padding:0 12px;border:1px solid #d5e0d7;border-radius:10px;color:#17241e}
  .invite-card small{margin-top:6px;color:#718077;font-size:.72rem}
  .invite-submit{min-height:47px;margin-top:20px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:11px;background:#14734f;color:#fff;font-size:.88rem;font-weight:780;text-decoration:none}
  .invite-submit:disabled{opacity:.55;cursor:not-allowed}
  .invite-error{margin-top:14px;padding:11px 13px;border:1px solid #f4c7bd;border-radius:10px;color:#9a3412;background:#fff7f4;font-size:.83rem}
  .invite-link{width:100%}
  @media(max-width:520px){.invite-card{margin:30px auto;padding:24px}.invite-header{padding:0 18px}}
`;
