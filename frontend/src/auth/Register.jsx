import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { secureFetch, BACKEND_URL } from './authApi';

/* =========================================================
   ICONS
   ========================================================= */
const Icon = ({ children, size = 17, stroke = 2 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={stroke}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const EyeIcon = ({ hidden }) =>
  hidden ? (
    <Icon>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="m1 1 22 22" />
    </Icon>
  ) : (
    <Icon>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  );

/* =========================================================
   SOMESHAKAKUMA LOGO
   ========================================================= */
const SomeshaLogo = () => (
  <div className="auth-logo">
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 9.2 12 4l9 5.2-9 5.2L3 9.2Z" />
      <path d="M6.5 11.4v4.2c3.5 2.7 7.5 2.7 11 0v-4.2M21 9.4v6" />
    </svg>
  </div>
);

/* =========================================================
   GOOGLE ICON
   ========================================================= */
const GoogleIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M21.35 12.27c0-.79-.07-1.55-.23-2.27H12v4.3h5.22a4.46 4.46 0 0 1-1.94 2.93v2.43h3.14c1.84-1.69 2.93-4.18 2.93-7.39Z"
    />
    <path
      fill="#34A853"
      d="M12 21.96c2.63 0 4.84-.87 6.45-2.35l-3.14-2.43c-.87.58-1.98.93-3.31.93-2.54 0-4.69-1.72-5.46-4.03H3.29v2.5A9.74 9.74 0 0 0 12 21.96Z"
    />
    <path
      fill="#FBBC05"
      d="M6.54 14.08a5.86 5.86 0 0 1 0-3.76v-2.5H3.29a9.76 9.76 0 0 0 0 8.76l3.25-2.5Z"
    />
    <path
      fill="#EA4335"
      d="M12 6.29c1.43 0 2.72.49 3.73 1.46l2.8-2.8C16.83 3.38 14.62 2.5 12 2.5a9.74 9.74 0 0 0-8.71 5.32l3.25 2.5C7.31 8.01 9.46 6.29 12 6.29Z"
    />
  </svg>
);

/* =========================================================
   REGISTER
   ========================================================= */
export default function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const navigate = useNavigate();

  /* =======================================================
     OAUTH CALLBACK HANDLER
     ======================================================= */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    const err = params.get('error');
    if (err) {
      alert(
        `Sign-in failed: ${err
          .replace(/_/g, ' ')
          .replace('google not configured', 'Google sign-in is not configured')}. Please use email/password instead.`
      );
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    if (params.get('oauth') === 'success') {
      const token = params.get('token');
      const id = params.get('id');
      const oauthEmail = params.get('email');
      const name = params.get('name');
      const role = params.get('role');

      if (token && role) {
        localStorage.setItem('auth_token', token);
        localStorage.setItem(
          'user_data',
          JSON.stringify({ id, email: oauthEmail, name, role })
        );

        if (role === 'finance') navigate('/finance/dashboard', { replace: true });
        else if (role === 'instructor' || role === 'tutor') navigate('/instructor/dashboard', { replace: true });
        else if (role === 'sch-admin') navigate('/sch-admin/dashboard', { replace: true });
        else if (role === 'librarian') navigate('/library/dashboard', { replace: true });
        else if (role === 'org-admin' || role === 'admin') navigate('/admin/dashboard', { replace: true });
        else if (role === 'system-admin') navigate('/system-admin/dashboard', { replace: true });
        else if (role === 'academic') navigate('/academic/dashboard', { replace: true });
        else if (role === 'individual') navigate('/individual/dashboard', { replace: true });
        else navigate('/student/dashboard', { replace: true });
      }
    }
  }, [navigate]);

  /* =======================================================
     PASSWORD STRENGTH
     ======================================================= */
  const calculateStrength = (pass) => {
    let score = 0;
    if (!pass) return { label: '', color: 'transparent', width: '0%' };
    if (pass.length > 5) score += 1;
    if (pass.length > 8) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 2) return { label: 'Weak', color: '#EF4444', width: '33.33%' };
    if (score <= 4) return { label: 'Fair', color: '#F59E0B', width: '66.66%' };
    return { label: 'Strong', color: '#10B981', width: '100%' };
  };

  const strength = calculateStrength(password);

  /* =======================================================
     REGISTRATION SUBMIT
     ======================================================= */
  const handleRegister = async (e) => {
    e.preventDefault();
    setRegistrationError('');

    if (password !== confirmPassword) {
      setRegistrationError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await secureFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok || data.emailDeliveryFailed) {
        navigate('/otp-verification', {
          state: {
            email: email.trim().toLowerCase(),
            purpose: 'authentication',
            deliveryWarning: data.emailDeliveryFailed ? data.message : '',
          },
        });
      } else {
        const validationDetails = Array.isArray(data.errors)
          ? data.errors.map(({ field, message }) => `${field}: ${message}`).join(' ')
          : '';
        setRegistrationError(validationDetails || data.message || 'Registration failed. Please try again.');
      }
    } catch (error) {
      console.error('Failed to connect to server:', error);
      setRegistrationError('Could not connect to the server. Please check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <style>{styles}</style>

      <main className="auth-page">
        <div className="ambient ambient-one" />
        <div className="ambient ambient-two" />
        <div className="ambient ambient-three" />

        <section className="auth-card">
          <div className="auth-content">
            <SomeshaLogo />

            <div className="brand-name">
              Somesha<span>Kakuma</span>
            </div>

            <h1>Create your account</h1>

            <p className="auth-subtitle">
              Join SomeshaKakuma and start your learning journey.
            </p>

            <p className="registration-notice" role="note">
              Create an independent learner account to enroll in online courses, study course materials, submit assignments, and earn verified certificates.
            </p>

            {registrationError && <p className="auth-error" role="alert">{registrationError}</p>}

            <form onSubmit={handleRegister} className="auth-form">
              <div className="field">
                <label htmlFor="register-email">Email</label>
                <input
                  id="register-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="register-password">Secure password</label>
                <div className="password-wrapper">
                  <input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    <EyeIcon hidden={showPassword} />
                  </button>
                </div>

                {password && (
                  <div className="strength">
                    <div className="strength-label">
                      <span>Password strength</span>
                      <strong style={{ color: strength.color }}>{strength.label}</strong>
                    </div>
                    <div className="strength-track">
                      <div
                        className="strength-value"
                        style={{ width: strength.width, background: strength.color }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="field">
                <label htmlFor="confirm-password">Confirm password</label>
                <div className="password-wrapper">
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                  >
                    <EyeIcon hidden={showConfirmPassword} />
                  </button>
                </div>
              </div>

              <button type="submit" className="primary-button" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <span className="button-spinner" />
                    Creating account...
                  </>
                ) : (
                  'Create account'
                )}
              </button>
            </form>

            <div className="divider">
              <span />
              <b>or continue with</b>
              <span />
            </div>

            <div className="social-grid">
              <a
                href={`${BACKEND_URL}/auth/google`}
                className="social-button google-button"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </a>
            </div>

            <p className="switch-auth">
              Already have an account?
              <Link to="/login">Sign in</Link>
            </p>
          </div>
        </section>

        <div className="page-brand">
          SomeshaKakuma • Education &amp; Opportunity
        </div>
      </main>
    </>
  );
}

/* =========================================================
   STYLES
   ========================================================= */
const styles = `
* { box-sizing: border-box; }
html, body, #root { margin: 0; width: 100%; min-height: 100%; }
body {
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}

.auth-page {
  position: relative;
  min-height: 100vh;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 24px;
  background: radial-gradient(circle at 50% 50%, #171026 0%, #09070e 48%, #030304 100%);
  isolation: isolate;
}

.ambient {
  position: absolute;
  pointer-events: none;
  border-radius: 999px;
  filter: blur(55px);
  opacity: 0.72;
  z-index: -1;
}
.ambient-one {
  width: 300px; height: 300px;
  top: -110px; left: 50%;
  transform: translateX(-50%);
  background: radial-gradient(circle, rgba(100, 35, 255, 0.95), rgba(50, 20, 160, 0.45), transparent 70%);
}
.ambient-two {
  width: 360px; height: 260px;
  left: -170px; top: 35%;
  background: radial-gradient(circle, rgba(67, 25, 190, 0.75), transparent 70%);
}
.ambient-three {
  width: 300px; height: 300px;
  right: -160px; bottom: -100px;
  background: radial-gradient(circle, rgba(19, 87, 255, 0.72), transparent 70%);
}

.auth-card {
  position: relative;
  width: min(100%, 400px);
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  background: rgba(255, 255, 255, 0.975);
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: 13px;
  box-shadow: 0 0 0 3px rgba(255,255,255,0.08), 0 22px 70px rgba(0,0,0,0.55), 0 0 90px rgba(91,45,220,0.18);
  scrollbar-width: none;
}
.auth-card::-webkit-scrollbar { display: none; }

.auth-content { width: 100%; padding: 25px 31px 21px; text-align: center; }

.auth-logo {
  width: 28px; height: 28px;
  margin: 0 auto 6px;
  display: flex; align-items: center; justify-content: center;
  color: #050509;
}

.brand-name {
  font-size: 8px; line-height: 1; font-weight: 700;
  color: #0b0b0e; margin-bottom: 9px;
}
.brand-name span { color: #2563eb; }

.auth-content h1 {
  margin: 0 0 5px;
  color: #08080b;
  font-size: 17px; line-height: 1.2; font-weight: 750; letter-spacing: -0.45px;
}

.auth-subtitle {
  margin: 0 0 15px;
  color: #85858c;
  font-size: 8px; line-height: 1.45;
}

.registration-notice {
  margin: 0 0 14px;
  padding: 10px 11px;
  border: 1px solid #dfe8e1;
  border-radius: 9px;
  background: #f4f7f5;
  color: #52635a;
  font-size: 11px;
  line-height: 1.55;
  text-align: left;
}
.auth-error {
  margin: 0 0 14px;
  padding: 11px 12px;
  border: 1px solid #fecaca;
  border-radius: 9px;
  background: #fef2f2;
  color: #991b1b;
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
}

.auth-form { display: flex; flex-direction: column; gap: 10px; text-align: left; }
.field { width: 100%; }
.field label {
  display: block; margin-bottom: 4px;
  color: #4c4c53; font-size: 8px; font-weight: 650;
}
.field input {
  width: 100%; height: 29px; padding: 0 10px;
  border: 1px solid #dedee3; border-radius: 5px;
  outline: none; background: white; color: #18181b; font-size: 9px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.field input::placeholder { color: #b3b3ba; }
.field input:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,0.09); }

.password-wrapper { position: relative; }
.password-wrapper input { padding-right: 32px; }
.password-toggle {
  position: absolute; right: 7px; top: 50%;
  transform: translateY(-50%);
  width: 22px; height: 22px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 0; background: transparent; color: #a0a0a8; cursor: pointer;
}

.strength { margin-top: 5px; }
.strength-label {
  display: flex; justify-content: space-between;
  margin-bottom: 3px; color: #9999a0; font-size: 7px;
}
.strength-label strong { font-weight: 650; }
.strength-track {
  width: 100%; height: 3px; overflow: hidden;
  border-radius: 4px; background: #e9e9ed;
}
.strength-value { height: 100%; transition: width 0.25s ease, background 0.25s ease; }

.primary-button {
  width: 100%; height: 30px; margin-top: 1px;
  display: flex; align-items: center; justify-content: center; gap: 7px;
  border: 0; border-radius: 5px;
  background: linear-gradient(135deg, #2563eb, #1557d6);
  color: white; font-size: 9px; font-weight: 650; cursor: pointer;
  box-shadow: 0 5px 12px rgba(37,99,235,0.18);
  transition: transform 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease;
}
.primary-button:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 7px 16px rgba(37,99,235,0.26);
}
.primary-button:disabled { opacity: 0.62; cursor: not-allowed; }

.button-spinner {
  width: 11px; height: 11px;
  border: 1.5px solid rgba(255,255,255,0.45);
  border-top-color: white;
  border-radius: 50%;
  animation: authSpin 0.7s linear infinite;
}
@keyframes authSpin { to { transform: rotate(360deg); } }

.divider {
  display: flex; align-items: center; gap: 7px;
  margin: 13px 0 9px;
}
.divider span { flex: 1; height: 1px; background: #e9e9ed; }
.divider b { color: #a0a0a7; font-size: 7px; font-weight: 450; white-space: nowrap; }

.social-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
}
.social-button {
  min-width: 0; height: 34px;
  display: flex; align-items: center; justify-content: center; gap: 8px;
  border-radius: 5px;
  text-decoration: none;
  font-size: 9px; font-weight: 600;
  transition: transform 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}
.social-button:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(0,0,0,0.08);
}
.google-button {
  color: #404047;
  background: #ffffff;
  border: 1px solid #dedee3;
}
.google-button:hover {
  background: #fafafa;
  border-color: #c7c7ce;
}

.switch-auth { margin: 12px 0 0; color: #8c8c93; font-size: 7.5px; }
.switch-auth a {
  margin-left: 4px; color: #2563eb; font-weight: 650; text-decoration: none;
}
.switch-auth a:hover { text-decoration: underline; }

.page-brand {
  position: absolute; bottom: 11px; left: 50%;
  transform: translateX(-50%);
  color: rgba(255,255,255,0.34);
  font-size: 7px; white-space: nowrap;
}

@media (max-width: 480px) {
  .auth-page { padding: 14px; }
  .auth-card { width: min(100%, 390px); max-height: calc(100vh - 28px); border-radius: 11px; }
  .auth-content { padding: 22px 24px 19px; }
  .page-brand { display: none; }
}
@media (max-width: 350px) {
  .auth-page { padding: 9px; }
  .auth-content { padding: 19px 18px 17px; }
  .auth-content h1 { font-size: 16px; }
  .social-button { font-size: 8px; }
}
@media (max-height: 680px) {
  .auth-page { align-items: flex-start; padding-top: 10px; padding-bottom: 10px; }
  .auth-content { padding-top: 15px; padding-bottom: 14px; }
  .auth-subtitle { margin-bottom: 10px; }
  .divider { margin-top: 10px; margin-bottom: 7px; }
  .switch-auth { margin-top: 8px; }
}
`;