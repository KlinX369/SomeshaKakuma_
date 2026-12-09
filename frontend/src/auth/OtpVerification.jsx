import { useState, useEffect } from 'react';
import {
  useNavigate,
  useLocation,
  Link
} from 'react-router-dom';
import { secureFetch } from './authApi';

export default function OtpVerification() {
  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [trustDevice, setTrustDevice] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const email = location.state?.email;
  const purpose = location.state?.purpose || 'authentication';
  const isPasswordReset = purpose === 'password-reset';
  const deliveryWarning = location.state?.deliveryWarning;

  useEffect(() => {
    if (!email) {
      navigate('/login', { replace: true });
    }
  }, [email, navigate]);

  const handleResendOTP = async () => {
    setIsResending(true);
    setResendMessage('');
    try {
      const response = await secureFetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          purpose,
        }),
      });
      const data = await response.json().catch(() => ({}));
      setResendMessage(
        response.ok
          ? 'If this account exists and email delivery is available, a new code will be sent. Check your inbox and spam folder.'
          : data.message || 'A new code could not be requested. Please try again later.'
      );
    } catch (error) {
      console.error('OTP resend error:', error);
      setResendMessage('Could not connect to the server. Please try again.');
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    if (otp.length !== 6) {
      alert('Please enter the 6-digit verification code.');
      return;
    }

    setIsLoading(true);
    try {
      const endpoint = isPasswordReset
        ? '/api/auth/verify-reset-otp'
        : '/api/auth/verify-otp';

      const response = await secureFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          ...(isPasswordReset ? {} : { trustDevice }),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        alert(
          `Verification failed: ${
            data.message || data.error || 'Invalid or expired code'
          }`
        );
        return;
      }

      // =====================================================
      // PASSWORD RESET
      // ⬇⬇⬇ ONLY THIS BLOCK IS CHANGED ⬇⬇⬇
      // =====================================================
      if (isPasswordReset) {
        // Accept EITHER the resetReady flag OR presence of a real
        // resetToken. The token is the true security proof; the
        // flag is a backward-compatible convenience.
        const hasResetToken =
          typeof data.resetToken === 'string' && data.resetToken.length > 20;
        const resetReady = Boolean(data.resetReady) || hasResetToken;

        if (!resetReady || !hasResetToken) {
          alert(
            'Verification succeeded, but the secure reset session could not be created. ' +
            'Please request a new password reset code.'
          );
          return;
        }

        // Persist BEFORE navigating — survives navigation failures
        sessionStorage.setItem(
          'edusphere_password_reset_email',
          email.trim().toLowerCase()
        );
        sessionStorage.setItem(
          'edusphere_password_reset_token',
          data.resetToken
        );

        navigate('/forgot-password', {
          replace: true,
          state: {
            email: email.trim().toLowerCase(),
            step: 3,
            resetReady: true,
            resetExpiresIn: Number(data.resetExpiresIn) || 900,
          },
        });
        return;
      }

      // =====================================================
      // NORMAL AUTHENTICATION
      // =====================================================
      if (!data.user) {
        alert(
          'Authentication succeeded, but no user profile was returned.'
        );
        return;
      }

      // ── Persist JWT (required for all authenticated API calls) ──
      if (data.token) {
        localStorage.setItem('auth_token', data.token);
      }

      localStorage.setItem('user_data', JSON.stringify(data.user));

      const userRole = data.user?.role;

      if (userRole === 'system-admin') {
        navigate('/system-admin/dashboard', { replace: true });
      } else if (userRole === 'finance') {
        navigate('/finance/dashboard', { replace: true });
      } else if (userRole === 'instructor' || userRole === 'tutor') {
        navigate('/instructor/dashboard', { replace: true });
      } else if (userRole === 'sch-admin') {
        navigate('/sch-admin/dashboard', { replace: true });
      } else if (userRole === 'librarian') {
        navigate('/library/dashboard', { replace: true });
      } else if (userRole === 'org-admin' || userRole === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else if (userRole === 'academic') {
        navigate('/academic/dashboard', { replace: true });
      } else if (userRole === 'student') {
        navigate('/student/dashboard', { replace: true });
      } else if (userRole === 'individual') {
        navigate('/individual/dashboard', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (error) {
      console.error('OTP verification error:', error);
      alert('Could not connect to the server.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!email) return null;

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F9FAFB',
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        padding: '20px',
      }}
    >
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '24px',
          padding: '40px',
          width: '100%',
          maxWidth: '440px',
          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.05)',
          border: '1px solid #F3F4F6',
          textAlign: 'center',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '48px',
            height: '48px',
            backgroundColor: '#EFF6FF',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px auto',
            color: '#2563EB',
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>

        <h2
          style={{
            fontSize: '28px',
            fontWeight: '700',
            color: '#111827',
            margin: '0 0 8px 0',
          }}
        >
          {isPasswordReset ? 'Reset Password' : 'Enter 2FA Code'}
        </h2>

        <p
          style={{
            fontSize: '15px',
            color: '#6B7280',
            margin: '0 0 28px 0',
          }}
        >
          {isPasswordReset ? (
            <>
              If an active account uses this address, a 6-digit reset code was requested for
              <br />
              <strong>{email}</strong>
              <br />
              Check your inbox and spam folder, or request another code below.
            </>
          ) : (
            <>
              We sent a 6-digit code to
              <br />
              <strong>{email}</strong>
            </>
          )}
        </p>

        {deliveryWarning && (
          <p role="status" style={{ margin: '0 0 18px', padding: '12px', borderRadius: '10px', background: '#fff7ed', color: '#9a3412', fontSize: '13px', lineHeight: 1.5 }}>
            {deliveryWarning}
          </p>
        )}

        <form
          onSubmit={handleVerifyOTP}
          style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
        >
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={otp}
            onChange={(e) =>
              setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
            }
            maxLength="6"
            required
            disabled={isLoading}
            style={{
              width: '100%',
              height: '46px',
              textAlign: 'center',
              letterSpacing: '4px',
              borderRadius: '10px',
              border: '1px solid #D1D5DB',
              fontSize: '18px',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />

          {!isPasswordReset && (
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', textAlign: 'left', color: '#52635a', fontSize: '13px', lineHeight: 1.5 }}>
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(event) => setTrustDevice(event.target.checked)}
                disabled={isLoading}
                style={{ marginTop: '3px', accentColor: '#145b43' }}
              />
              <span>Trust this device for 30 days. Only select this on a private device.</span>
            </label>
          )}

          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              height: '48px',
              backgroundColor: '#145b43',
              color: '#FFFFFF',
              fontSize: '16px',
              fontWeight: '600',
              border: 'none',
              borderRadius: '10px',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              opacity: isLoading ? 0.7 : 1,
            }}
          >
            {isLoading ? 'Verifying...' : 'Verify Code'}
          </button>
        </form>

        <div style={{ marginTop: '18px' }}>
          <button
            type="button"
            onClick={handleResendOTP}
            disabled={isResending}
            style={{ border: 0, background: 'transparent', color: '#145b43', fontSize: '14px', fontWeight: '600', cursor: isResending ? 'wait' : 'pointer' }}
          >
            {isResending ? 'Requesting a new code…' : `Resend ${isPasswordReset ? 'reset' : 'verification'} code`}
          </button>
          {resendMessage && <p role="status" style={{ margin: '8px 0 0', color: '#52635a', fontSize: '12px', lineHeight: 1.5 }}>{resendMessage}</p>}
        </div>

        <p
          style={{
            marginTop: '24px',
            marginBottom: '0',
            fontSize: '14px',
            color: '#6B7280',
          }}
        >
          Didn't receive it or want to use a different account?{' '}
          <Link
            to="/login"
            style={{
              color: '#145b43',
              fontWeight: '600',
              textDecoration: 'none',
            }}
          >
            Back to Login
          </Link>
        </p>
      </div>
    </div>
  );
}