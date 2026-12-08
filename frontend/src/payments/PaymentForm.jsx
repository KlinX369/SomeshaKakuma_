import {
  useState,
  useMemo,
  useEffect,
} from 'react';

import {
  secureFetch,
} from '../auth/authApi';


/* =========================================================
   ICONS
   ========================================================= */

const Icon = ({
  children,
  size = 18,
  stroke = 1.9,
}) => (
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

const PhoneIcon = () => (
  <Icon>
    <rect x="6" y="2" width="12" height="20" rx="2.5" />
    <path d="M11 18h2" />
  </Icon>
);

const CashIcon = () => (
  <Icon>
    <rect x="2" y="6" width="20" height="12" rx="2.5" />
    <circle cx="12" cy="12" r="2.6" />
    <path d="M6 10v.01M18 14v.01" />
  </Icon>
);

const ShieldIcon = () => (
  <Icon>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </Icon>
);

const LockIcon = () => (
  <Icon size={14} stroke={2}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);

const TagIcon = () => (
  <Icon>
    <path d="M20.59 13.41 13.42 20.59a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.83Z" />
    <circle cx="7" cy="7" r="1.4" />
  </Icon>
);

const Spinner = () => (
  <span
    className="mpesa-spinner"
    aria-hidden="true"
  />
);

const CheckIcon = () => (
  <Icon size={16} stroke={2.4}>
    <polyline points="20 6 9 17 4 12" />
  </Icon>
);

const AlertIcon = () => (
  <Icon size={16} stroke={2.4}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 8v4M12 16h.01" />
  </Icon>
);

const InfoIcon = () => (
  <Icon size={16} stroke={2.2}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4M12 8h.01" />
  </Icon>
);


/* =========================================================
   CONSTANTS
   ========================================================= */

const MAX_PHONE_DIGITS = 12;

const PURPOSE_OPTIONS = [
  { value: 'Fees', label: 'Fees' },
  { value: 'Remedials', label: 'Remedials' },
  { value: 'Others', label: 'Others' },
];


/* =========================================================
   HELPERS
   ========================================================= */

const onlyDigits = (v) =>
  String(v ?? '').replace(/\D/g, '');

const normalizeToKenyan = (raw) => {
  const digits = onlyDigits(raw);
  if (!digits) return '';

  if (digits.startsWith('254')) {
    return digits.slice(0, MAX_PHONE_DIGITS);
  }

  if (digits.startsWith('0')) {
    return `254${digits.slice(1)}`.slice(
      0,
      MAX_PHONE_DIGITS
    );
  }

  return `254${digits}`.slice(
    0,
    MAX_PHONE_DIGITS
  );
};

const isKenyanMobile = (v) =>
  /^254\d{9}$/.test(v);

const formatPreview = (normalized) => {
  if (!isKenyanMobile(normalized)) return '';

  const local = normalized.slice(3);
  return `+254 ${local.slice(
    0,
    3
  )} ${local.slice(3, 6)} ${local.slice(6, 9)}`;
};

const isAmountValid = (value) => {
  const n = Number(value);
  return (
    Number.isFinite(n) &&
    Number.isInteger(n) &&
    n >= 1 &&
    n <= 150000
  );
};


/* =========================================================
   COMPONENT
   ========================================================= */

const PaymentForm = ({ onPaymentComplete }) => {
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('1');

  const [purposeSelection, setPurposeSelection] =
    useState('Fees');
  const [customPurpose, setCustomPurpose] =
    useState('');

  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] =
    useState('idle');
  const [isSubmitting, setIsSubmitting] =
    useState(false);
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const [
    showPhoneError,
    setShowPhoneError,
  ] = useState(false);

  const normalizedPhone = useMemo(
    () => normalizeToKenyan(phone),
    [phone]
  );

  const phoneValid = useMemo(
    () => isKenyanMobile(normalizedPhone),
    [normalizedPhone]
  );

  const amountValid = useMemo(
    () => isAmountValid(amount),
    [amount]
  );

  /*
   * Compute the actual purpose string that will
   * be sent to the server. When "Others" is chosen,
   * the custom text (trimmed) becomes the purpose.
   * Falls back to "Other" so the server never
   * receives an empty value.
   */
  const finalPurpose = useMemo(() => {
    if (purposeSelection !== 'Others') {
      return purposeSelection;
    }

    const trimmed = customPurpose.trim();
    return trimmed || 'Other';
  }, [purposeSelection, customPurpose]);

  const customPurposeValid =
    purposeSelection !== 'Others' ||
    customPurpose.trim().length > 0;

  const canSubmit =
    phoneValid &&
    amountValid &&
    customPurposeValid &&
    !isSubmitting &&
    !checkoutRequestId;

  useEffect(() => {
    if (!checkoutRequestId) return undefined;
    let active = true;
    let timer;
    let attempts = 0;

    const pollStatus = async () => {
      attempts += 1;
      try {
        const response = await secureFetch(`/api/mpesa/status/${encodeURIComponent(checkoutRequestId)}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || data.message || 'Unable to check payment status.');
        if (!active) return;

        if (data.status === 'success') {
          setStatus(`Payment received${data.receipt ? ` · M-Pesa receipt ${data.receipt}` : ''}.`);
          setStatusKind('success');
          setCheckoutRequestId('');
          onPaymentComplete?.();
          return;
        }
        if (data.status === 'failed' || data.status === 'cancelled') {
          setStatus(data.resultDesc || (data.status === 'cancelled' ? 'Payment was cancelled.' : 'Payment failed.'));
          setStatusKind('error');
          setCheckoutRequestId('');
          return;
        }
        if (data.status === 'review') {
          setStatus('Payment received, but its details need manual verification. Contact your school finance office.');
          setStatusKind('error');
          setCheckoutRequestId('');
          return;
        }
      } catch (error) {
        if (active && attempts === 1) {
          setStatus(error.message || 'Waiting for payment status from M-Pesa.');
          setStatusKind('pending');
        }
      }

      if (active) timer = window.setTimeout(pollStatus, attempts < 40 ? 3000 : 15000);
    };

    timer = window.setTimeout(pollStatus, 2500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [checkoutRequestId, onPaymentComplete]);

  const previewText = useMemo(
    () => formatPreview(normalizedPhone),
    [normalizedPhone]
  );

  const handlePhoneChange = (event) => {
    const digits = onlyDigits(
      event.target.value
    ).slice(0, MAX_PHONE_DIGITS);

    setPhone(digits);
    setShowPhoneError(false);

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handleAmountChange = (event) => {
    const digits = onlyDigits(
      event.target.value
    ).slice(0, 6);

    setAmount(digits);

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handlePurposeChange = (event) => {
    const value = event.target.value;
    setPurposeSelection(value);

    if (value !== 'Others') {
      setCustomPurpose('');
    }

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handleCustomPurposeChange = (event) => {
    setCustomPurpose(
      event.target.value.slice(0, 120)
    );

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handlePhoneBlur = () => {
    if (phone && !phoneValid) {
      setShowPhoneError(true);
    }
  };

  const handlePayment = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    if (!phoneValid) {
      setShowPhoneError(true);
      setStatus(
        'Enter a valid Safaricom number (e.g. 0712 345 678 or 254 712 345 678).'
      );
      setStatusKind('error');
      return;
    }

    if (!amountValid) {
      setStatus(
        'Enter an amount between KES 1 and KES 150,000.'
      );
      setStatusKind('error');
      return;
    }

    if (!customPurposeValid) {
      setStatus(
        'Please describe what this payment is for.'
      );
      setStatusKind('error');
      return;
    }

    setStatusKind('pending');
    setStatus(
      'Sending STK push to your phone…'
    );
    setIsSubmitting(true);

    try {
      const response = await secureFetch(
        '/api/mpesa/stkpush',
        {
          method: 'POST',

          headers: {
            'Content-Type':
              'application/json',
          },

          body: JSON.stringify({
            phone: normalizedPhone,
            amount: Number(amount),
            purpose: finalPurpose,
          }),
        }
      );

      const data = await response
        .json()
        .catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error ||
            data.message ||
            'Failed to initiate payment.'
        );
      }

      const requestId = data?.data?.CheckoutRequestID;
      if (typeof requestId !== 'string' || !requestId) {
        throw new Error('M-Pesa did not return a payment request ID.');
      }
      setCheckoutRequestId(requestId);
      setStatus(`${data.message || 'STK push sent.'} Waiting for payment confirmation…`);
      setStatusKind('pending');
    } catch (error) {
      console.error(error);

      setStatus(
        error.message ||
          'Failed to initiate payment. Please try again.'
      );
      setStatusKind('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mpesa-shell">
      <style>{styles}</style>

      <div
        className="mpesa-card"
        role="region"
        aria-label="M-Pesa payment form"
      >
        <header className="mpesa-header">
          <div className="mpesa-brand">
            <div
              className="mpesa-mark"
              aria-hidden="true"
            >
              <ShieldIcon />
            </div>

            <div className="mpesa-brand-text">
              <strong>M-Pesa Payment</strong>
              <span>
                Secure STK Push · awaiting M-Pesa confirmation
              </span>
            </div>
          </div>

          <div className="mpesa-secure-pill">
            <LockIcon />
            <span>Encrypted</span>
          </div>
        </header>

        <p className="mpesa-intro">
          Enter your Safaricom number and the
          amount. You will receive a prompt on
          your phone to authorise the payment.
        </p>

        <form
          className="mpesa-form"
          onSubmit={handlePayment}
          noValidate
        >
          {/* ---- PHONE ---- */}

          <label className="mpesa-field">
            <span className="mpesa-label">
              Phone number
            </span>

            <div
              className={
                'mpesa-input-wrap' +
                (showPhoneError && !phoneValid
                  ? ' invalid'
                  : '') +
                (phoneValid ? ' valid' : '')
              }
            >
              <span
                className="mpesa-prefix"
                aria-hidden="true"
              >
                <PhoneIcon />
              </span>

              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="254 712 345 678"
                value={phone}
                onChange={handlePhoneChange}
                onBlur={handlePhoneBlur}
                disabled={isSubmitting}
                aria-label="Safaricom phone number"
                aria-invalid={
                  showPhoneError && !phoneValid
                }
                spellCheck="false"
              />
            </div>

            {previewText ? (
              <span className="mpesa-hint mpesa-hint-ok">
                Will send to:{' '}
                <b>{previewText}</b>
              </span>
            ) : (
              <span className="mpesa-hint">
                Accepts 07XX XXX XXX or 254 7XX
                XXX XXX.
              </span>
            )}
          </label>

          {/* ---- AMOUNT ---- */}

          <label className="mpesa-field">
            <span className="mpesa-label">
              Amount
            </span>

            <div
              className={
                'mpesa-input-wrap' +
                (amount && !amountValid
                  ? ' invalid'
                  : '') +
                (amountValid ? ' valid' : '')
              }
            >
              <span
                className="mpesa-prefix"
                aria-hidden="true"
              >
                <CashIcon />
                <em>KES</em>
              </span>

              <input
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={amount}
                onChange={handleAmountChange}
                disabled={isSubmitting}
                aria-label="Amount in Kenyan shillings"
                spellCheck="false"
              />
            </div>

            <span className="mpesa-hint">
              Between KES 1 and KES 150,000
            </span>
          </label>

          {/* ---- PURPOSE (dropdown) ---- */}

          <label className="mpesa-field">
            <span className="mpesa-label">
              Purpose
            </span>

            <div className="mpesa-input-wrap mpesa-input-wrap-select">
              <span
                className="mpesa-prefix"
                aria-hidden="true"
              >
                <TagIcon />
              </span>

              <select
                value={purposeSelection}
                onChange={handlePurposeChange}
                disabled={isSubmitting}
                aria-label="Payment purpose"
              >
                {PURPOSE_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <span className="mpesa-hint">
              What this payment covers —
              appears on your receipt.
            </span>
          </label>

          {/* ---- CUSTOM PURPOSE (when "Others") ---- */}

          {purposeSelection === 'Others' && (
            <label className="mpesa-field mpesa-field-appear">
              <span className="mpesa-label">
                Specify purpose
              </span>

              <div
                className={
                  'mpesa-input-wrap' +
                  (customPurpose.trim()
                    ? ' valid'
                    : customPurpose
                    ? ' invalid'
                    : '')
                }
              >
                <span
                  className="mpesa-prefix"
                  aria-hidden="true"
                >
                  <TagIcon />
                </span>

                <input
                  type="text"
                  placeholder="e.g. Library fine, Exam re-take…"
                  value={customPurpose}
                  onChange={
                    handleCustomPurposeChange
                  }
                  disabled={isSubmitting}
                  maxLength={120}
                  aria-label="Custom payment purpose"
                  spellCheck="false"
                  autoFocus
                />
              </div>

              <span className="mpesa-hint">
                Up to 120 characters. Be specific
                so it appears correctly on the
                receipt.
              </span>
            </label>
          )}

          {/* ---- SUBMIT ---- */}

          <button
            type="submit"
            className="mpesa-pay"
            disabled={!canSubmit}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Spinner />
                <span>Sending STK push…</span>
              </>
            ) : (
              <>
                <CashIcon />
                <span>
                  Pay KES{' '}
                  {amountValid ? amount : '—'} now
                </span>
              </>
            )}
          </button>
        </form>

        {status && (
          <div
            className={`mpesa-status mpesa-status-${statusKind}`}
            role={
              statusKind === 'error'
                ? 'alert'
                : 'status'
            }
          >
            <span className="mpesa-status-icon">
              {statusKind === 'success' && (
                <CheckIcon />
              )}
              {statusKind === 'error' && (
                <AlertIcon />
              )}
              {statusKind === 'pending' && (
                <Spinner />
              )}
              {statusKind === 'idle' && (
                <InfoIcon />
              )}
            </span>

            <span className="mpesa-status-text">
              {status}
            </span>
          </div>
        )}

        <footer className="mpesa-footer">
          <LockIcon />
          <span>
            Payments are processed by Safaricom.
            You will never be asked for your
            M-Pesa PIN on this page.
          </span>
        </footer>
      </div>
    </div>
  );
};

export default PaymentForm;


/* =========================================================
   STYLES
   ========================================================= */

const styles = `
  .mpesa-shell {
    --mpesa-green: #16a34a;
    --mpesa-green-dark: #15803d;
    --mpesa-green-soft: #ecfdf5;
    --mpesa-green-ring: rgba(22, 163, 74, 0.18);
    --mpesa-ink: #0f172a;
    --mpesa-ink-soft: #475569;
    --mpesa-ink-muted: #94a3b8;
    --mpesa-line: #e2e8f0;
    --mpesa-line-strong: #cbd5e1;
    --mpesa-red: #dc2626;
    --mpesa-red-soft: #fef2f2;
    --mpesa-amber: #d97706;
    --mpesa-amber-soft: #fffbeb;
    display: flex;
    justify-content: center;
    padding: 8px 0 4px;
    font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: var(--mpesa-ink);
    box-sizing: border-box;
    width: 100%;
  }
  .mpesa-shell *,
  .mpesa-shell *::before,
  .mpesa-shell *::after { box-sizing: border-box; }
  .mpesa-card {
    width: 100%;
    max-width: 520px;
    background: #ffffff;
    border: 1px solid var(--mpesa-line);
    border-radius: 20px;
    padding: clamp(16px, 4vw, 24px);
    box-shadow: 0 20px 40px rgba(15, 23, 42, 0.06), 0 2px 6px rgba(15, 23, 42, 0.04);
  }
  .mpesa-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--mpesa-line);
    margin-bottom: 16px;
  }
  .mpesa-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .mpesa-mark {
    width: clamp(34px, 8vw, 40px);
    height: clamp(34px, 8vw, 40px);
    border-radius: 12px;
    display: grid;
    place-items: center;
    color: #ffffff;
    background: linear-gradient(135deg, #22c55e, #15803d);
    box-shadow: 0 8px 18px rgba(22, 163, 74, 0.28);
    flex-shrink: 0;
  }
  .mpesa-brand-text { min-width: 0; }
  .mpesa-brand-text strong {
    display: block;
    font-size: clamp(13.5px, 3.6vw, 15px);
    font-weight: 800;
    letter-spacing: -0.01em;
    color: var(--mpesa-ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mpesa-brand-text span {
    display: block;
    font-size: clamp(10px, 2.7vw, 11px);
    color: var(--mpesa-ink-muted);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mpesa-secure-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--mpesa-green-soft);
    border: 1px solid #bbf7d0;
    color: var(--mpesa-green-dark);
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    flex-shrink: 0;
  }
  .mpesa-intro {
    margin: 0 0 18px;
    font-size: clamp(11.5px, 3vw, 12.5px);
    line-height: 1.6;
    color: var(--mpesa-ink-soft);
  }
  .mpesa-form { display: grid; gap: clamp(12px, 3vw, 16px); }
  .mpesa-field { display: grid; gap: 6px; }
  .mpesa-field-appear {
    animation: mpesa-field-in 0.22s ease;
  }
  @keyframes mpesa-field-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .mpesa-label {
    font-size: clamp(11px, 2.9vw, 11.5px);
    font-weight: 700;
    color: var(--mpesa-ink-soft);
    letter-spacing: 0.01em;
  }
  .mpesa-input-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    height: clamp(46px, 11vw, 50px);
    padding: 0 clamp(12px, 3.4vw, 14px);
    border: 1.5px solid var(--mpesa-line);
    border-radius: 12px;
    background: #ffffff;
    transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
  }
  .mpesa-input-wrap:hover { border-color: var(--mpesa-line-strong); }
  .mpesa-input-wrap:focus-within {
    border-color: var(--mpesa-green);
    box-shadow: 0 0 0 4px var(--mpesa-green-ring);
    background: #ffffff;
  }
  .mpesa-input-wrap.valid { border-color: #86efac; }
  .mpesa-input-wrap.valid:focus-within { border-color: var(--mpesa-green); }
  .mpesa-input-wrap.invalid { border-color: #fecaca; }
  .mpesa-input-wrap.invalid:focus-within {
    border-color: var(--mpesa-red);
    box-shadow: 0 0 0 4px rgba(220, 38, 38, 0.14);
  }
  .mpesa-prefix {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--mpesa-ink-muted);
    flex-shrink: 0;
    padding-right: 10px;
    border-right: 1px solid var(--mpesa-line);
    height: 22px;
  }
  .mpesa-prefix em {
    font-style: normal;
    font-size: 12px;
    font-weight: 800;
    color: var(--mpesa-ink-soft);
    letter-spacing: 0.01em;
  }
  .mpesa-input-wrap input,
  .mpesa-input-wrap select {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: clamp(14px, 3.8vw, 15px);
    font-weight: 600;
    color: var(--mpesa-ink);
    font-family: inherit;
    letter-spacing: 0.01em;
  }
  .mpesa-input-wrap input::placeholder { color: #cbd5e1; font-weight: 500; }
  .mpesa-input-wrap input:disabled,
  .mpesa-input-wrap select:disabled { cursor: not-allowed; color: var(--mpesa-ink-muted); }

  /* Select styling */
  .mpesa-input-wrap-select select {
    cursor: pointer;
    padding-right: 24px;
    appearance: none;
    -webkit-appearance: none;
    -moz-appearance: none;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>");
    background-repeat: no-repeat;
    background-position: right 0 center;
    background-size: 12px;
  }
  .mpesa-input-wrap-select select:focus {
    outline: none;
  }

  .mpesa-hint {
    font-size: clamp(10px, 2.7vw, 10.5px);
    color: var(--mpesa-ink-muted);
    line-height: 1.45;
  }
  .mpesa-hint-ok { color: var(--mpesa-green-dark); }
  .mpesa-hint-ok b { font-weight: 800; letter-spacing: 0.01em; }
  .mpesa-pay {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: clamp(46px, 12vw, 52px);
    margin-top: 4px;
    border: 0;
    border-radius: 12px;
    color: #ffffff;
    font-size: clamp(13px, 3.5vw, 14px);
    font-weight: 800;
    letter-spacing: 0.01em;
    cursor: pointer;
    background: linear-gradient(135deg, #22c55e, #15803d);
    box-shadow: 0 10px 22px rgba(22, 163, 74, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.22);
    transition: transform 0.12s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }
  .mpesa-pay:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 14px 26px rgba(22, 163, 74, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  }
  .mpesa-pay:active:not(:disabled) {
    transform: translateY(0);
    box-shadow: 0 6px 14px rgba(22, 163, 74, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  }
  .mpesa-pay:focus-visible {
    outline: 0;
    box-shadow: 0 0 0 4px var(--mpesa-green-ring), 0 10px 22px rgba(22, 163, 74, 0.28);
  }
  .mpesa-pay:disabled { cursor: not-allowed; opacity: 0.55; box-shadow: none; transform: none; }
  .mpesa-spinner {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.5);
    border-top-color: #ffffff;
    animation: mpesa-spin 0.7s linear infinite;
    flex-shrink: 0;
  }
  .mpesa-status .mpesa-spinner {
    border-color: rgba(217, 119, 6, 0.35);
    border-top-color: var(--mpesa-amber);
  }
  @keyframes mpesa-spin { to { transform: rotate(360deg); } }
  .mpesa-status {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-top: 16px;
    padding: 12px 14px;
    border-radius: 12px;
    font-size: clamp(11.5px, 3vw, 12px);
    line-height: 1.55;
    border: 1px solid transparent;
    animation: mpesa-fade-in 0.2s ease;
  }
  @keyframes mpesa-fade-in {
    from { opacity: 0; transform: translateY(-2px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .mpesa-status-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 8px;
    flex-shrink: 0;
  }
  .mpesa-status-text { flex: 1; min-width: 0; }
  .mpesa-status-success { background: var(--mpesa-green-soft); border-color: #bbf7d0; color: #065f46; }
  .mpesa-status-success .mpesa-status-icon { background: #d1fae5; color: var(--mpesa-green-dark); }
  .mpesa-status-error { background: var(--mpesa-red-soft); border-color: #fecaca; color: #991b1b; }
  .mpesa-status-error .mpesa-status-icon { background: #fee2e2; color: var(--mpesa-red); }
  .mpesa-status-pending { background: var(--mpesa-amber-soft); border-color: #fde68a; color: #92400e; }
  .mpesa-status-pending .mpesa-status-icon { background: #fef3c7; color: var(--mpesa-amber); }
  .mpesa-status-idle { background: #f8fafc; border-color: var(--mpesa-line); color: var(--mpesa-ink-soft); }
  .mpesa-status-idle .mpesa-status-icon { background: #e2e8f0; color: var(--mpesa-ink-soft); }
  .mpesa-footer {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid var(--mpesa-line);
    font-size: clamp(10px, 2.7vw, 10.5px);
    line-height: 1.55;
    color: var(--mpesa-ink-muted);
  }
  .mpesa-footer svg { flex-shrink: 0; margin-top: 1px; color: var(--mpesa-ink-muted); }
  @media (max-width: 768px) {
    .mpesa-shell { padding: 4px 0; }
    .mpesa-header { padding-bottom: 14px; margin-bottom: 14px; }
    .mpesa-intro { margin-bottom: 14px; }
  }
  @media (max-width: 540px) {
    .mpesa-card { border-radius: 16px; padding: 18px; }
    .mpesa-header { align-items: flex-start; gap: 10px; }
    .mpesa-secure-pill { padding: 5px 8px; font-size: 10px; }
    .mpesa-secure-pill span { display: none; }
    .mpesa-form { gap: 14px; }
  }
  @media (max-width: 420px) {
    .mpesa-card { padding: 16px; border-radius: 14px; }
    .mpesa-brand { gap: 10px; }
    .mpesa-secure-pill { padding: 5px 7px; }
    .mpesa-input-wrap { padding: 0 12px; border-radius: 11px; }
    .mpesa-prefix { padding-right: 8px; height: 20px; }
    .mpesa-prefix em { font-size: 11px; }
    .mpesa-pay { border-radius: 11px; gap: 7px; }
    .mpesa-status { padding: 10px 12px; gap: 8px; }
  }
  @media (max-width: 360px) {
    .mpesa-card { padding: 14px; border-radius: 12px; }
    .mpesa-mark { border-radius: 10px; }
    .mpesa-brand-text strong { font-size: 13px; }
    .mpesa-brand-text span { font-size: 9.5px; }
    .mpesa-input-wrap { height: 44px; padding: 0 10px; gap: 8px; }
    .mpesa-prefix em { display: none; }
    .mpesa-prefix { padding-right: 8px; }
    .mpesa-pay { height: 46px; font-size: 12.5px; }
    .mpesa-footer { font-size: 10px; }
  }
  @media (max-height: 500px) and (orientation: landscape) {
    .mpesa-shell { padding: 0; }
    .mpesa-card { max-width: 640px; padding: 14px 18px; }
    .mpesa-header { padding-bottom: 10px; margin-bottom: 10px; }
    .mpesa-intro { margin-bottom: 10px; }
    .mpesa-form { gap: 10px; }
  }
  @media (hover: none) and (pointer: coarse) {
    .mpesa-pay { min-height: 50px; }
    .mpesa-input-wrap { min-height: 48px; }
  }
`;