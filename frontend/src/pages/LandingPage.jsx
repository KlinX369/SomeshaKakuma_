import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { secureFetch } from '../auth/authApi';
import VerifiedDocumentCopy from '../components/VerifiedDocumentCopy';
import BrandLogo from '../components/BrandLogo';
import { Building2, Check, CheckCircle2, HeartHandshake, Layers3, Network } from 'lucide-react';

const fetchDocumentVerification = async (code) => {
  const response = await secureFetch(`/api/document-verification/public/${encodeURIComponent(String(code || '').trim().toUpperCase())}`);
  const result = await response.json().catch(() => ({}));
  return { ok: response.ok, result };
};

export default function LandingPage() {
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [modal, setModal] = useState({ isOpen: false, title: '', copy: '', interest: '' });
  const [verifyCode, setVerifyCode] = useState(
    () => new URLSearchParams(window.location.search).get('verify') || ''
  );
  const [verifyMessage, setVerifyMessage] = useState('');
  const [verificationResult, setVerificationResult] = useState(null);
  const [isVerifying, setIsVerifying] = useState(() => (
    /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/i.test(new URLSearchParams(window.location.search).get('verify') || '')
  ));
  const [formData, setFormData] = useState({ name: '', email: '', interest: 'School / institution' });
  const [platformPricing, setPlatformPricing] = useState(null);
  const [pricingError, setPricingError] = useState('');

  const formatLicensePrice = (amount) => (
    Number.isSafeInteger(amount)
      ? `${platformPricing?.currency || 'KES'} ${amount.toLocaleString('en-KE')}`
      : 'Price not set'
  );

  const showToast = (message) => {
    setToast({ visible: true, message });
    window.setTimeout(() => setToast({ visible: false, message: '' }), 4200);
  };

  const goToLogin = () => {
    setIsMenuOpen(false);
    navigate('/login');
  };

  const goToRegister = (plan) => {
    setIsMenuOpen(false);
    navigate(plan ? `/register?plan=${encodeURIComponent(plan)}` : '/register');
  };

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 900) setIsMenuOpen(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    let active = true;
    const loadPricing = async () => {
      try {
        const response = await secureFetch('/api/platform-billing/pricing');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Platform pricing is temporarily unavailable.');
        if (active) setPlatformPricing(data);
      } catch (error) {
        if (active) setPricingError(error.message || 'Platform pricing is temporarily unavailable.');
      }
    };
    void loadPricing();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.body.style.overflow = isMenuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isMenuOpen]);

  const verifyDocument = async (value) => {
    const code = String(value || '').trim().toUpperCase();
    try {
      const { ok, result } = await fetchDocumentVerification(code);
      setVerificationResult(result);
      setVerifyMessage(ok
        ? 'Authenticity confirmed. The read-only issued copy is shown below.'
        : result.message || 'No matching document was found.');
    } catch (error) {
      setVerificationResult(null);
      setVerifyMessage(error.message || 'Verification is temporarily unavailable.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerify = (event) => {
    event.preventDefault();
    if (!String(verifyCode || '').trim()) {
      setVerifyMessage('Enter a document reference to continue.');
      setVerificationResult(null);
      return;
    }
    setIsVerifying(true);
    setVerificationResult(null);
    setVerifyMessage('');
    void verifyDocument(verifyCode);
  };

  useEffect(() => {
    let active = true;
    const code = new URLSearchParams(window.location.search).get('verify');
    if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/i.test(code || '')) return () => { active = false; };
    fetchDocumentVerification(code)
      .then(({ ok, result }) => {
        if (!active) return;
        setVerificationResult(result);
        setVerifyMessage(ok
          ? 'Authenticity confirmed. The read-only issued copy is shown below.'
          : result.message || 'No matching document was found.');
      })
      .catch((error) => {
        if (!active) return;
        setVerificationResult(null);
        setVerifyMessage(error.message || 'Verification is temporarily unavailable.');
      })
      .finally(() => {
        if (active) setIsVerifying(false);
      });
    return () => { active = false; };
  }, []);

  const openModal = (title, copy, interest) => {
    setModal({ isOpen: true, title, copy, interest });
    if (interest) setFormData((prev) => ({ ...prev, interest }));
  };

  const closeModal = () => setModal({ isOpen: false, title: '', copy: '', interest: '' });

  const handleInterestSubmit = (e) => {
    e.preventDefault();
    closeModal();
    setFormData({ name: '', email: '', interest: 'School / institution' });
    showToast('Thanks for your interest. This demo form is not connected to a server, so no details were sent or stored.');
  };

  return (
    <>
      <style>{css}</style>

      {/* NAVIGATION */}
      <header className="site-nav">
        <div className="nav-inner">
          <a href="#home" className="brand" aria-label="SomeshaKakuma home">
            <BrandLogo />
          </a>

          <nav className="desktop-nav" aria-label="Primary navigation">
            <a href="#about">About</a>
            <a href="#platform">Platform</a>
            <a href="#verify">Verify</a>
            <a href="#pricing">Pricing</a>
            <a href="#donate">Donate</a>
          </nav>

          <div className="nav-actions">
            <button type="button" className="button button-quiet nav-login" onClick={goToLogin}>Sign in</button>
            <button type="button" className="button button-green nav-start" onClick={() => goToRegister()}>Get started <span aria-hidden="true">↗</span></button>
            <button
              type="button"
              className={`menu-toggle ${isMenuOpen ? 'is-open' : ''}`}
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMenuOpen}
            >
              <span /><span /><span />
            </button>
          </div>
        </div>

        <div className={`mobile-drawer ${isMenuOpen ? 'open' : ''}`}>
          <div className="drawer-label">Explore SomeshaKakuma</div>
          <a href="#about" onClick={() => setIsMenuOpen(false)}>About <span>01</span></a>
          <a href="#platform" onClick={() => setIsMenuOpen(false)}>Platform <span>02</span></a>
          <a href="#verify" onClick={() => setIsMenuOpen(false)}>Verify documents <span>03</span></a>
          <a href="#pricing" onClick={() => setIsMenuOpen(false)}>Pricing <span>04</span></a>
          <a href="#donate" onClick={() => setIsMenuOpen(false)}>Donate <span>05</span></a>
          <div className="drawer-actions">
            <button type="button" className="button button-outline" onClick={goToLogin}>Sign in</button>
            <button type="button" className="button button-green" onClick={() => goToRegister()}>Get started <span>↗</span></button>
          </div>
        </div>
        {isMenuOpen && <button type="button" className="drawer-backdrop" aria-label="Close navigation menu" onClick={() => setIsMenuOpen(false)} />}
      </header>

      <main>
        {/* HERO */}
        <section className="hero" id="home">
          <div className="hero-orb hero-orb-one" aria-hidden="true" />
          <div className="hero-orb hero-orb-two" aria-hidden="true" />
          <div className="hero-pattern" aria-hidden="true" />
          <div className="hero-inner">
            <div className="hero-copy">
              <div className="hero-kicker"><span className="kicker-dot" /> Built for Kakuma <span className="kicker-separator">/</span> Powered by Klinton Luka</div>
              <h1>Better-connected schools. <span>Stronger futures.</span></h1>
              <p className="hero-description">
                SomeshaKakuma brings school management, academic insight, funding oversight and
                document verification into one coordinated platform — so learners, educators and
                organizations can move forward together.
              </p>
              <div className="hero-actions">
                <button type="button" className="button button-lime button-large" onClick={() => goToRegister()}>
                  Start free trial <span aria-hidden="true">↗</span>
                </button>
                <a className="hero-text-link" href="#platform">Explore the platform <span aria-hidden="true">↓</span></a>
              </div>
              <div className="hero-footnote">
                <span className="hero-footnote-icon" aria-hidden="true"><CheckCircle2 size={15} /></span>
                A shared workspace for schools, learners and education partners
              </div>
            </div>

            <div className="hero-visual" aria-label="Illustrative SomeshaKakuma school dashboard preview">
              <div className="visual-glow" aria-hidden="true" />
              <div className="dashboard-card">
                <div className="dashboard-topbar">
                  <div className="dashboard-brand-mini"><span className="mini-mark">S</span><span>Somesha<span>Kakuma</span></span></div>
                  <div className="dashboard-top-right"><span className="dashboard-status"><i /> Overview</span><span className="dashboard-avatar">KL</span></div>
                </div>
                <div className="dashboard-content">
                  <div className="dashboard-heading"><div><span className="dashboard-overline">SCHOOL NETWORK</span><h3>Good morning, Admin</h3></div><span className="dashboard-period">This term⌄</span></div>
                  <div className="dashboard-metrics">
                    <div className="dashboard-metric"><span>Total schools</span><strong>24</strong><small className="metric-positive">↑ 4.2%</small><div className="metric-spark spark-one"><i /><i /><i /><i /><i /><i /><i /></div></div>
                    <div className="dashboard-metric"><span>Active learners</span><strong>12,847</strong><small className="metric-positive">↑ 8.4%</small><div className="metric-spark spark-two"><i /><i /><i /><i /><i /><i /><i /></div></div>
                    <div className="dashboard-metric"><span>Revenue</span><strong>KES 8.5M</strong><small className="metric-positive">↑ 12%</small><div className="metric-spark spark-three"><i /><i /><i /><i /><i /><i /><i /></div></div>
                  </div>
                  <div className="dashboard-activity">
                    <div className="activity-title"><div><strong>Learning activity</strong><span>Weekly overview</span></div><span className="activity-legend"><i /> Engagement</span></div>
                    <div className="activity-chart">
                      {[40, 65, 52, 78, 60, 85, 70].map((height, index) => (
                        <div className="activity-column" key={index}><span style={{ height: `${height}%` }} /><small>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</small></div>
                      ))}
                    </div>
                  </div>
                  <div className="dashboard-schools">
                    <div className="schools-heading"><strong>School snapshots</strong><span>View all →</span></div>
                    {['Nairobi · 92% avg', 'Kakuma · 88% avg', 'Mombasa · 81% avg'].map((row, index) => (
                      <div className="school-row" key={row}><span className={`school-row-icon school-row-${index + 1}`}>{['N', 'K', 'M'][index]}</span><span>{row}</span><b>Active</b></div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="visual-float visual-float-top"><span className="float-check"><CheckCircle2 size={16} /></span><span><strong>Verified</strong><small>Certificates</small></span></div>
              <div className="visual-float visual-float-bottom"><span className="float-stack"><Layers3 size={16} /></span><span><strong>Connected records</strong><small>One shared workspace</small></span></div>
            </div>
          </div>
          <div className="hero-bottom-line"><span>EDUCATION DATA, CONNECTED</span><span>01 — A MORE COORDINATED APPROACH</span></div>
        </section>

        {/* TRUST STRIP */}
        <section className="trust-strip">
          <div className="container trust-inner">
            <span className="trust-label">An ecosystem built around</span>
            <div className="trust-list"><span>Learners</span><span>Teachers</span><span>Schools</span><span>Organizations</span><span>Education partners</span></div>
          </div>
        </section>

        {/* ABOUT */}
        <section className="section about-section" id="about">
          <div className="container about-grid">
            <div className="about-copy">
              <span className="section-kicker">01 / THE INSPIRATION</span>
              <h2 className="section-title">Talent is everywhere.<br /><span>Access should follow.</span></h2>
              <p className="body-copy">
                Kakuma is home to learners with ambition, educators who keep showing up, and
                organizations that continue to invest in education. Yet school information,
                progress, resources and funding remain scattered across spreadsheets and inboxes.
              </p>
              <p className="body-copy">
                SomeshaKakuma was built to close that gap — connecting school operations with
                visibility for the people responsible for supporting education.
              </p>
              <ul className="feature-checks">
                <li><span><Check size={14} /></span> Essential school records in one clean workspace.</li>
                <li><span><Check size={14} /></span> Real-time progress visibility across supported schools.</li>
                <li><span><Check size={14} /></span> Evidence-informed planning from consistent data.</li>
              </ul>
            </div>
            <div className="insight-panel">
              <div className="insight-panel-top"><span className="panel-indicator" /> <span>THE OPPORTUNITY</span><span className="panel-index">SK / 001</span></div>
              <h3>From scattered records<br />to shared insight.</h3>
              <p>Not data for its own sake — useful information that helps people act.</p>
              <div className="insight-list">
                <div><strong>01</strong><span>Connected school records</span></div>
                <div><strong>02</strong><span>Visible learning progress</span></div>
                <div><strong>03</strong><span>Accountable resource support</span></div>
                <div><strong>04</strong><span>Evidence-informed decisions</span></div>
              </div>
              <div className="insight-disclaimer">A project vision — not a claim of measured impact or current deployment scale.</div>
              <div className="insight-watermark" aria-hidden="true">S</div>
            </div>
          </div>
        </section>

        {/* PLATFORM */}
        <section className="section platform-section" id="platform">
          <div className="container">
            <div className="section-heading-row">
              <div><span className="section-kicker">02 / THE PLATFORM</span><h2 className="section-title">The work of education,<br /><span>in one connected place.</span></h2></div>
              <p className="body-copy section-side-copy">From admissions to funding, SomeshaKakuma handles the operational weight — so your team can focus on learning.</p>
            </div>
            <div className="platform-grid">
              <article className="platform-card platform-card-large">
                <div className="platform-card-head"><span className="platform-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6M8 10h.01M12 10h.01M16 10h.01" /></svg></span><span className="card-number">01</span></div>
                <h3>School management</h3>
                <p>Admissions, learner records, classes, attendance, staffing and everyday school administration — unified and searchable.</p>
                <div className="school-grid-visual" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((item) => <span className={item === 2 ? 'selected' : ''} key={item}><i /></span>)}</div>
              </article>
              <article className="platform-card">
                <div className="platform-card-head"><span className="platform-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M4 19V5m0 14h17M8 16v-4m4 4V7m4 9V9m4 7V4" /></svg></span><span className="card-number">02</span></div>
                <h3>Academic monitoring</h3><p>Follow assessments, progression and learning trends across academic periods.</p>
              </article>
              <article className="platform-card">
                <div className="platform-card-head"><span className="platform-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M3 7h18v13H3zM7 7V4h10v3M7 12h10M7 16h6" /></svg></span><span className="card-number">03</span></div>
                <h3>Funding & grants</h3><p>Connect donor commitments, budgets and school-level reporting for clearer accountability.</p>
              </article>
              <article className="platform-card">
                <div className="platform-card-head"><span className="platform-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.8M18 14c2 .8 3 2.7 3 5" /></svg></span><span className="card-number">04</span></div>
                <h3>Student support</h3><p>Visibility into scholarships, special learning needs and approved welfare programmes.</p>
              </article>
              <article className="platform-card">
                <div className="platform-card-head"><span className="platform-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h8" /></svg></span><span className="card-number">05</span></div>
                <h3>Reports & verification</h3><p>Structured reports and a pathway to verify issued documents — instantly.</p>
              </article>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="section process-section">
          <div className="container">
            <div className="section-heading-centered"><span className="section-kicker">03 / HOW IT WORKS</span><h2 className="section-title">From school activity<br /><span>to informed action.</span></h2><p className="body-copy">A four-step flow that connects the people recording information with the people making education decisions.</p></div>
            <div className="process-grid">
              {[
                { n: '01', title: 'Schools record', text: 'Authorized school teams manage learners, attendance, results, staffing and operational data.' },
                { n: '02', title: 'Information connects', text: 'Approved records feed the relevant school workspace and organization-level views.' },
                { n: '03', title: 'Partners monitor', text: 'Organizations review performance, funding activity, programme progress and attention areas.' },
                { n: '04', title: 'Decisions improve', text: 'Leaders prioritize support, plan resources and track follow-up actions with confidence.' },
              ].map((step) => <article className="process-item" key={step.n}><span className="process-number">{step.n}</span><span className="process-line" /><h3>{step.title}</h3><p>{step.text}</p></article>)}
            </div>
          </div>
        </section>

        {/* AUDIENCE */}
        <section className="section audience-section">
          <div className="container">
            <div className="section-heading-centered"><span className="section-kicker">04 / ONE ECOSYSTEM</span><h2 className="section-title">Different roles.<br /><span>One connected platform.</span></h2><p className="body-copy">Whether you run a single school or oversee an entire network, the platform meets you where you work.</p></div>
            <div className="audience-grid">
              <article className="audience-card institution-card">
                <div className="audience-card-top"><span className="audience-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6" /></svg></span><span>FOR SCHOOLS</span></div>
                <h3>For institutions</h3><p>Give your school a structured workspace for managing learners, teachers, classes, attendance, exams, fees and essential records.</p>
                <button type="button" className="button button-dark-green" onClick={() => goToRegister('institution')}>Explore institution plan <span>↗</span></button>
                <div className="audience-decoration" aria-hidden="true">01</div>
              </article>
              <article className="audience-card organization-card">
                <div className="audience-card-top"><span className="audience-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg></span><span>FOR NETWORKS</span></div>
                <h3>For organizations</h3><p>Oversee multiple schools, coordinate donor funding, monitor programmes and compare performance across your network.</p>
                <button type="button" className="button button-dark-green" onClick={() => goToRegister('organization')}>Explore organization plan <span>↗</span></button>
                <div className="audience-decoration" aria-hidden="true">02</div>
              </article>
            </div>
          </div>
        </section>

        {/* VERIFY */}
        <section className="section verify-section" id="verify">
          <div className="container">
            <div className="verify-panel">
              <div className="verify-copy">
                <span className="section-kicker section-kicker-light">05 / DOCUMENT CONFIDENCE</span>
                <div className="verify-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6l8-3Z" /><path d="m8.5 12 2.2 2.2 4.8-5" /></svg></div>
                <h2>Verify an academic document.</h2>
                <p>Use the document reference to confirm the issuer and open its signed, read-only copy.</p>
                <div className="verify-tags"><span>Instant lookup</span><span>Tamper-evident</span><span>Issuer-signed</span></div>
              </div>
              <form className="verify-form" onSubmit={handleVerify}>
                <div className="form-overline">DOCUMENT LOOKUP</div>
                <h3>Check a document</h3>
                <p>Enter the unique reference printed on an issued school document.</p>
                <label htmlFor="document-code">Document reference / verification code</label>
                <div className="verify-input-wrap">
                  <input id="document-code" name="document-code" placeholder="8-character verification code" maxLength={8} required autoComplete="off" value={verifyCode} onChange={(e) => setVerifyCode(e.target.value.toUpperCase())} />
                  <button className="button button-green" type="submit" disabled={isVerifying}>{isVerifying ? 'Checking…' : 'Verify'} <span>→</span></button>
                </div>
                <span className="verify-help">Enter the code exactly as it appears on the document.</span>
                <div className="verify-message" role="status" aria-live="polite">{verifyMessage}</div>
                <VerifiedDocumentCopy result={verificationResult} />
              </form>
            </div>
            <p className="disclaimer">Each eight-character code can be checked against its signed record. Only an issued, active document can be viewed here.</p>
          </div>
        </section>

        {/* PRICING */}
        <section className="section pricing-section" id="pricing">
          <div className="container">
            <div className="section-heading-centered"><span className="section-kicker">06 / PREMIUM ACCESS</span><h2 className="section-title">Choose the workspace<br /><span>that fits your mission.</span></h2><p className="body-copy">Start where you work today. Expand as your institution or network grows.</p></div>
            <div className="pricing-grid">
              <article className="price-card">
                <div className="price-card-top"><span className="price-icon"><Building2 size={20} /></span><span className="price-type">INSTITUTION PREMIUM</span></div>
                <p className="price-description">For a school or learning institution managing its own operations.</p>
                <div className="price-amount"><strong>{formatLicensePrice(platformPricing?.institutionMonthlyPrice)}</strong><span>/ month</span></div>
                <p className="price-billing">Yearly {formatLicensePrice(platformPricing?.institutionYearlyPrice)} · Lifetime {formatLicensePrice(platformPricing?.institutionLifetimePrice)}</p>
                <div className="price-divider" />
                <ul className="price-features">
                  <li>Institution administration workspace</li><li>Student and staff records</li><li>Classes, attendance and assessments</li><li>Fees and institutional reports</li><li>Standard support and document tools</li>
                </ul>
                <button type="button" className="button button-outline button-full" onClick={() => navigate('/purchase?type=institution')}>Purchase Institution <span>↗</span></button>
              </article>
              <article className="price-card price-card-featured">
                <span className="network-badge">FOR SCHOOL NETWORKS</span>
                <div className="price-card-top"><span className="price-icon"><Network size={20} /></span><span className="price-type">ORGANIZATION PREMIUM</span></div>
                <p className="price-description">For NGOs, foundations and partners overseeing multiple institutions.</p>
                <div className="price-amount"><strong>{formatLicensePrice(platformPricing?.organizationMonthlyPrice)}</strong><span>/ month</span></div>
                <p className="price-billing">Yearly {formatLicensePrice(platformPricing?.organizationYearlyPrice)} · Lifetime {formatLicensePrice(platformPricing?.organizationLifetimePrice)}</p>
                <div className="price-divider" />
                <ul className="price-features">
                  <li>Organization portfolio dashboard</li><li>Multi-school and regional oversight</li><li>School comparison and analytics</li><li>Donor, grant and funding oversight</li><li>Programme monitoring and reports</li><li>Scoped organization and regional access</li>
                </ul>
                <button type="button" className="button button-green button-full" onClick={() => navigate('/purchase?type=organization')}>Purchase Organization <span>↗</span></button>
              </article>
            </div>
            <p className="disclaimer">{pricingError || 'Monthly, yearly, and lifetime prices are managed by the System Admin. Access is provisioned after payment confirmation and approval.'}</p>
            <button type="button" className="inline-link" onClick={() => openModal('Talk to the SomeshaKakuma team', 'Share your institution or organization details and our team can help you choose the right workspace plan.', 'School / institution')}>Questions about a plan? Contact us</button>
          </div>
        </section>

        {/* DONATE */}
        <section className="section support-section" id="donate">
          <div className="container">
            <div className="support-panel">
              <div className="support-mark" aria-hidden="true"><HeartHandshake size={26} /></div>
              <div className="support-copy"><span className="section-kicker">07 / SUPPORT THE MISSION</span><h2>Help make learning<br /><span>more connected.</span></h2><p>Your support advances digital access, educator capacity, learning resources and the tools that help schools and education partners coordinate their work.</p></div>
              <button type="button" className="button button-dark-green button-large" onClick={() => navigate('/donate')}>Donate with M-Pesa <span>↗</span></button>
            </div>
            <p className="disclaimer">Donations are processed through a secure M-Pesa prompt. A confirmed M-Pesa receipt is shown after successful payment.</p>
          </div>
        </section>

        {/* FAQ */}
        <section className="section faq-section">
          <div className="container faq-layout">
            <div className="faq-intro"><span className="section-kicker">08 / FAQ</span><h2 className="section-title">Good questions.<br /><span>Clear answers.</span></h2><p className="body-copy">A little more about the platform, the vision and what is currently available.</p><a href="#sign-in" className="faq-link">Ready to explore? <span>↗</span></a></div>
            <div className="faq-list">
              <details><summary>Is SomeshaKakuma only for schools in Kakuma?</summary><p>The project is inspired by education needs and opportunities in Kakuma. Its architecture is intended to support institutions and education partners in other locations as the platform grows.</p></details>
              <details><summary>Can an organization manage schools it does not own?</summary><p>Yes. The intended model supports different relationships, including ownership, operation, funding, sponsorship and oversight. Access should be limited to the responsibilities and permissions agreed with each institution.</p></details>
              <details><summary>Can several donors support the same programme?</summary><p>The proposed funding model supports multiple funding partners, grants and programme allocations, allowing contributions and reporting obligations to be tracked separately.</p></details>
              <details><summary>Does the document verification form work yet?</summary><p>The form on this concept page demonstrates the intended user experience only. A live document registry, issuer onboarding process and verification service must be integrated before it can confirm document authenticity.</p></details>
              <details><summary>Are the prices final?</summary><p>Current monthly, yearly, and lifetime prices are set by the SomeshaKakuma System Admin. Workspace access is created only after payment confirmation and account approval.</p></details>
            </div>
          </div>
        </section>

        {/* SIGN IN */}
        <section className="section signin-section" id="sign-in">
          <div className="container">
            <div className="signin-panel">
              <div><span className="section-kicker section-kicker-light">YOUR WORKSPACE AWAITS</span><h2>Already part of the<br /><span>learning network?</span></h2><p>Continue to your institution or organization workspace.</p></div>
              <div className="signin-actions"><button className="button button-lime button-large" type="button" onClick={goToLogin}>Sign in to SomeshaKakuma <span>↗</span></button><span>New to the platform? <button type="button" onClick={() => goToRegister()} className="inline-link">Create an account</button></span></div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand-block">
              <a href="#home" className="brand brand-footer" aria-label="SomeshaKakuma home"><BrandLogo /></a>
              <p>Connecting learning, strengthening school management and helping education partners make informed decisions.</p>
            </div>
            <div className="footer-column"><h4>Explore</h4><a href="#about">Our inspiration</a><a href="#platform">The platform</a><a href="#pricing">Premium plans</a><a href="#donate">Donate</a></div>
            <div className="footer-column"><h4>Services</h4><a href="#platform">For institutions</a><a href="#platform">For organizations</a><a href="#verify">Verify documents</a><button type="button" onClick={goToLogin}>Sign in</button></div>
            <div className="footer-column"><h4>Project</h4><a href="#about">Our mission</a><a href="#platform">How it works</a><a href="#donate">Support the vision</a><a href="#home">Back to top ↑</a></div>
          </div>
          <div className="footer-bottom"><span>© {new Date().getFullYear()} SomeshaKakuma. All rights reserved.</span><span>Designed &amp; developed by Klinton Luka.</span></div>
        </div>
      </footer>

      {/* TOAST */}
      <div className={`toast-message ${toast.visible ? 'visible' : ''}`} role="status" aria-live="polite">{toast.message}</div>

      {/* ENQUIRY MODAL */}
      <div className={`modal-overlay ${modal.isOpen ? 'open' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
        <div className="enquiry-modal">
          <button type="button" className="modal-close" onClick={closeModal} aria-label="Close dialog">×</button>
          <span className="modal-kicker">SOMESHAKAKUMA / ENQUIRY</span>
          <h3 id="modal-title">{modal.title}</h3>
          <p className="modal-description">{modal.copy}</p>
          <form onSubmit={handleInterestSubmit}>
            <label htmlFor="interest-name">Your name</label>
            <input id="interest-name" name="name" required placeholder="Full name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
            <label htmlFor="interest-email">Email address</label>
            <input id="interest-email" name="email" type="email" required placeholder="you@example.com" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
            <label htmlFor="interest-type">I am interested as</label>
            <select id="interest-type" name="interest" value={formData.interest} onChange={(e) => setFormData({ ...formData, interest: e.target.value })}>
              <option>School / institution</option><option>Organization / NGO</option><option>Donor / funding partner</option><option>Individual supporter</option>
            </select>
            <button className="button button-green button-full modal-submit" type="submit">Submit interest <span>↗</span></button>
          </form>
          <div className="modal-demo-note">Prototype form only: connect a secure backend or CRM before collecting real enquiries.</div>
        </div>
      </div>
    </>
  );
}

const css = `
  :root {
    --green-950: #082b22;
    --green-900: #0b382b;
    --green-800: #10523d;
    --green-700: #14734f;
    --green-600: #16845b;
    --green-500: #20a36f;
    --green-100: #e7f4ec;
    --green-50: #f2f8f3;
    --lime: #d7f17b;
    --ink: #17241e;
    --ink-soft: #405149;
    --muted: #708078;
    --line: #e4ebe5;
    --surface: #ffffff;
    --surface-soft: #f7faf7;
    --surface-sage: #eff5ef;
    --nav-height: 76px;
    --font: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --radius-sm: 12px;
    --radius-md: 18px;
    --radius-lg: 28px;
    --shadow-soft: 0 8px 28px rgba(13, 45, 32, .06);
    --shadow-card: 0 18px 55px rgba(13, 45, 32, .09);
    --shadow-deep: 0 30px 80px rgba(4, 28, 20, .2);
  }

  *, *::before, *::after { box-sizing: border-box; }
  html { scroll-behavior: smooth; scroll-padding-top: calc(var(--nav-height) + 14px); }
  body { margin: 0; color: var(--ink); background: #fff; font-family: var(--font); font-size: 16px; line-height: 1.6; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
  a { color: inherit; text-decoration: none; }
  button, input, select { font: inherit; }
  button { cursor: pointer; }
  button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 3px solid rgba(32,163,111,.35); outline-offset: 3px; }
  .container { width: min(1160px, calc(100% - 48px)); margin-inline: auto; }

  /* Navigation */
  .site-nav { height: var(--nav-height); position: sticky; top: 0; z-index: 100; background: rgba(255,255,255,.9); border-bottom: 1px solid rgba(222,232,224,.85); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); }
  .nav-inner { width: min(1240px, calc(100% - 48px)); height: 100%; margin: auto; display: flex; align-items: center; justify-content: space-between; gap: 26px; }
  .brand { display: inline-flex; align-items: center; gap: 10px; flex-shrink: 0; }
  .brand-mark { width: 39px; height: 39px; display: grid; place-items: center; color: #fff; background: linear-gradient(145deg, var(--green-600), var(--green-900)); border-radius: 13px; box-shadow: 0 7px 16px rgba(20,115,79,.2); }
  .brand-mark svg { width: 22px; height: 22px; }
  .brand-name { color: var(--green-950); font-size: 1.12rem; font-weight: 850; letter-spacing: -.055em; white-space: nowrap; }
  .brand-name span { color: var(--green-600); }
  .desktop-nav { display: flex; align-items: center; gap: 4px; }
  .desktop-nav a { color: #526158; padding: 9px 13px; border-radius: 9px; font-size: .88rem; font-weight: 620; transition: .18s ease; }
  .desktop-nav a:hover { color: var(--green-800); background: var(--green-50); }
  .nav-actions { display: flex; align-items: center; gap: 9px; }
  .button { min-height: 43px; display: inline-flex; align-items: center; justify-content: center; gap: 11px; border: 1px solid transparent; border-radius: 11px; padding: 0 18px; font-size: .9rem; font-weight: 700; letter-spacing: -.015em; white-space: nowrap; transition: transform .18s ease, background .18s ease, border-color .18s ease, box-shadow .18s ease; }
  .button span { font-size: 1.05em; line-height: 1; }
  .button-green { color: #fff; background: var(--green-700); box-shadow: 0 7px 17px rgba(20,115,79,.18); }
  .button-green:hover { background: var(--green-800); transform: translateY(-1px); box-shadow: 0 11px 22px rgba(20,115,79,.22); }
  .button-dark-green { color: #fff; background: var(--green-950); }
  .button-dark-green:hover { background: var(--green-700); transform: translateY(-1px); }
  .button-lime { color: var(--green-950); background: var(--lime); box-shadow: 0 8px 20px rgba(215,241,123,.15); }
  .button-lime:hover { background: #e3f99b; transform: translateY(-2px); box-shadow: 0 12px 24px rgba(215,241,123,.2); }
  .button-quiet { color: var(--ink-soft); background: transparent; }
  .button-quiet:hover { color: var(--green-800); background: var(--green-50); }
  .button-outline { color: var(--green-800); background: #fff; border-color: #d5e2d8; }
  .button-outline:hover { border-color: var(--green-500); background: var(--green-50); }
  .button-large { min-height: 52px; padding-inline: 23px; border-radius: 13px; font-size: .95rem; }
  .button-full { width: 100%; }
  .menu-toggle { display: none; width: 43px; height: 43px; position: relative; padding: 0; border: 1px solid var(--line); background: #fff; border-radius: 11px; }
  .menu-toggle span { position: absolute; left: 12px; width: 17px; height: 2px; background: var(--green-900); border-radius: 3px; transition: .22s ease; }
  .menu-toggle span:nth-child(1) { top: 14px; }.menu-toggle span:nth-child(2) { top: 20px; }.menu-toggle span:nth-child(3) { top: 26px; }
  .menu-toggle.is-open span:nth-child(1) { top: 20px; transform: rotate(45deg); }.menu-toggle.is-open span:nth-child(2) { opacity: 0; }.menu-toggle.is-open span:nth-child(3) { top: 20px; transform: rotate(-45deg); }
  .mobile-drawer { display: none; }
  .drawer-backdrop { display: none; }

  /* Hero */
  .hero { min-height: 690px; position: relative; display: flex; align-items: center; overflow: hidden; color: #fff; background: radial-gradient(ellipse at 78% 20%, rgba(43,126,86,.45), transparent 34%), linear-gradient(118deg, #08271f 0%, #0c3e2e 53%, #0b3026 100%); padding: 82px 0 88px; }
  .hero::after { content: ''; position: absolute; width: 650px; height: 650px; right: -250px; bottom: -410px; border: 1px solid rgba(224,246,222,.12); border-radius: 50%; box-shadow: 0 0 0 55px rgba(224,246,222,.025), 0 0 0 110px rgba(224,246,222,.02); pointer-events: none; }
  .hero-pattern { position: absolute; inset: 0; opacity: .14; pointer-events: none; background-image: linear-gradient(rgba(255,255,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.07) 1px, transparent 1px); background-size: 58px 58px; mask-image: linear-gradient(90deg, transparent, #000 35%, #000 90%, transparent); }
  .hero-orb { position: absolute; border-radius: 50%; filter: blur(2px); pointer-events: none; }
  .hero-orb-one { width: 380px; height: 380px; top: -250px; left: 24%; background: rgba(140,199,125,.09); }
  .hero-orb-two { width: 280px; height: 280px; bottom: -190px; left: 10%; background: rgba(215,241,123,.07); }
  .hero-inner { width: min(1240px, calc(100% - 48px)); margin: auto; display: grid; grid-template-columns: .95fr 1.05fr; align-items: center; gap: 66px; position: relative; z-index: 1; }
  .hero-copy { max-width: 570px; }
  .hero-kicker { display: inline-flex; align-items: center; gap: 10px; color: #c3d8cc; font-size: .76rem; font-weight: 700; letter-spacing: .045em; text-transform: uppercase; }
  .kicker-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--lime); box-shadow: 0 0 0 5px rgba(215,241,123,.12); }
  .kicker-separator { color: rgba(255,255,255,.35); }
  .hero h1 { margin: 25px 0 22px; color: #fff; font-size: clamp(2.8rem, 5.1vw, 4.65rem); line-height: 1.04; font-weight: 800; letter-spacing: -.065em; }
  .hero h1 span { color: var(--lime); }
  .hero-description { max-width: 530px; margin: 0; color: rgba(241,249,243,.76); font-size: 1.04rem; line-height: 1.78; }
  .hero-actions { display: flex; align-items: center; gap: 24px; margin-top: 34px; flex-wrap: wrap; }
  .hero-text-link { display: inline-flex; align-items: center; gap: 9px; color: #e2f0e6; font-size: .9rem; font-weight: 680; border-bottom: 1px solid rgba(226,240,230,.35); padding: 7px 0; transition: .2s; }
  .hero-text-link:hover { color: var(--lime); border-color: var(--lime); }
  .hero-footnote { display: flex; align-items: center; gap: 10px; margin-top: 44px; color: rgba(226,240,230,.58); font-size: .78rem; }
  .hero-footnote-icon { width: 21px; height: 21px; display: grid; place-items: center; border-radius: 50%; background: rgba(215,241,123,.15); color: var(--lime); font-size: .75rem; font-weight: 800; }
  .hero-visual { min-width: 0; position: relative; padding: 20px 10px; }
  .visual-glow { position: absolute; inset: 12% 4%; border-radius: 50%; background: rgba(182,231,157,.16); filter: blur(65px); }
  .dashboard-card { position: relative; overflow: hidden; max-width: 620px; margin: 0 auto; background: #f8fbf8; border: 1px solid rgba(255,255,255,.55); border-radius: 19px; box-shadow: 0 34px 90px rgba(0,0,0,.3); color: var(--ink); transform: perspective(1200px) rotateY(-3deg) rotateX(2deg); transition: transform .45s ease; }
  .dashboard-card:hover { transform: perspective(1200px) rotateY(0) rotateX(0); }
  .dashboard-topbar { height: 55px; padding: 0 18px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e7eee8; background: #fff; }
  .dashboard-brand-mini { display: flex; align-items: center; gap: 8px; color: #18382b; font-size: .74rem; font-weight: 850; letter-spacing: -.035em; }
  .dashboard-brand-mini > span:last-child > span { color: var(--green-600); }
  .mini-mark { width: 25px; height: 25px; display: grid; place-items: center; color: #fff; background: var(--green-700); border-radius: 8px; font-size: .7rem; }
  .dashboard-top-right { display: flex; gap: 12px; align-items: center; }
  .dashboard-status { color: #6e7c73; font-size: .62rem; display: inline-flex; align-items: center; gap: 6px; }
  .dashboard-status i { width: 6px; height: 6px; border-radius: 50%; background: #20a36f; }
  .dashboard-avatar { width: 27px; height: 27px; border-radius: 50%; background: #e5f1e7; color: var(--green-800); display: grid; place-items: center; font-size: .58rem; font-weight: 800; }
  .dashboard-content { padding: 19px; }
  .dashboard-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 15px; }
  .dashboard-overline { color: #88968d; font-size: .55rem; font-weight: 800; letter-spacing: .12em; }
  .dashboard-heading h3 { margin: 2px 0 0; color: #24392d; font-size: 1.05rem; letter-spacing: -.035em; }
  .dashboard-period { border: 1px solid #e2ebe3; border-radius: 7px; padding: 6px 8px; color: #67776d; font-size: .59rem; background: #fff; }
  .dashboard-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
  .dashboard-metric { min-width: 0; position: relative; overflow: hidden; padding: 12px 11px 10px; min-height: 104px; background: #fff; border: 1px solid #e8eee8; border-radius: 10px; }
  .dashboard-metric > span { display: block; color: #849188; font-size: .57rem; font-weight: 650; }
  .dashboard-metric strong { display: block; margin-top: 5px; color: #1d3428; font-size: clamp(.9rem, 1.7vw, 1.28rem); letter-spacing: -.04em; line-height: 1.1; }
  .dashboard-metric small { display: block; margin-top: 5px; font-size: .56rem; font-weight: 750; }
  .metric-positive { color: #189465; }
  .metric-spark { position: absolute; right: 10px; bottom: 12px; height: 19px; display: flex; align-items: end; gap: 2px; opacity: .75; }
  .metric-spark i { width: 3px; border-radius: 3px; background: #6dc49a; }
  .metric-spark i:nth-child(1) { height: 35%; }.metric-spark i:nth-child(2) { height: 54%; }.metric-spark i:nth-child(3) { height: 42%; }.metric-spark i:nth-child(4) { height: 75%; }.metric-spark i:nth-child(5) { height: 58%; }.metric-spark i:nth-child(6) { height: 88%; }.metric-spark i:nth-child(7) { height: 100%; }
  .spark-two i { background: #8bbf68; }.spark-three i { background: #a5bf77; }
  .dashboard-activity { margin-top: 10px; padding: 13px 14px 9px; background: #fff; border: 1px solid #e8eee8; border-radius: 10px; }
  .activity-title { display: flex; align-items: center; justify-content: space-between; }
  .activity-title strong { display: block; color: #33473a; font-size: .68rem; }.activity-title div span { display: block; color: #9aa59d; font-size: .55rem; }
  .activity-legend { color: #87948b; font-size: .55rem; }.activity-legend i { width: 6px; height: 6px; display: inline-block; margin-right: 4px; border-radius: 50%; background: #25a873; }
  .activity-chart { height: 87px; display: flex; align-items: end; justify-content: space-around; gap: 9px; padding: 9px 10px 0; }
  .activity-column { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: end; gap: 6px; }
  .activity-column span { display: block; width: min(24px, 65%); background: linear-gradient(180deg, #6bc58c, #16845b); border-radius: 5px 5px 2px 2px; }
  .activity-column:nth-child(2n) span { background: linear-gradient(180deg, #b6d67e, #69a45b); }
  .activity-column small { color: #9ba69d; font-size: .52rem; }
  .dashboard-schools { margin-top: 10px; padding: 12px 14px; background: #fff; border: 1px solid #e8eee8; border-radius: 10px; }
  .schools-heading { display: flex; justify-content: space-between; margin-bottom: 7px; }.schools-heading strong { color: #33473a; font-size: .66rem; }.schools-heading span { color: #19845b; font-size: .57rem; font-weight: 750; }
  .school-row { min-height: 29px; display: flex; align-items: center; gap: 8px; border-top: 1px solid #f0f4f0; color: #6f7c73; font-size: .59rem; }
  .school-row-icon { width: 19px; height: 19px; display: grid; place-items: center; border-radius: 6px; background: #eaf3eb; color: #26744c; font-size: .53rem; font-weight: 800; }
  .school-row-2 { background: #eff4e2; color: #66803d; }.school-row-3 { background: #e8f1f4; color: #4e7982; }
  .school-row > span:nth-child(2) { flex: 1; }.school-row b { color: #16845b; background: #eaf6ee; padding: 2px 7px; border-radius: 20px; font-size: .52rem; }
  .visual-float { position: absolute; display: flex; align-items: center; gap: 9px; z-index: 2; padding: 11px 14px; color: var(--ink); background: rgba(255,255,255,.97); border: 1px solid rgba(225,236,226,.9); border-radius: 12px; box-shadow: 0 15px 38px rgba(0,0,0,.18); animation: floatY 4.5s ease-in-out infinite; }
  .visual-float-top { top: -2px; right: -17px; }.visual-float-bottom { bottom: 8px; left: -27px; animation-delay: 1.5s; }
  .visual-float > span:last-child { display: flex; flex-direction: column; line-height: 1.25; }.visual-float strong { font-size: .72rem; }.visual-float small { color: #839087; font-size: .59rem; margin-top: 2px; }
  .float-check, .float-stack { width: 29px; height: 29px; display: grid; place-items: center; border-radius: 9px; background: #e7f5eb; color: #18875e; font-weight: 900; }
  .float-stack { background: #f0f4e3; color: #66823e; }
  @keyframes floatY { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
  .hero-bottom-line { width: min(1240px, calc(100% - 48px)); position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 1; display: flex; justify-content: space-between; color: rgba(220,239,226,.38); font-size: .58rem; font-weight: 750; letter-spacing: .14em; }

  /* Trust strip */
  .trust-strip { padding: 25px 0; background: #fbfdfb; border-bottom: 1px solid var(--line); }
  .trust-inner { display: flex; align-items: center; justify-content: center; gap: 25px; flex-wrap: wrap; }
  .trust-label { color: #87948b; font-size: .7rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
  .trust-list { display: flex; align-items: center; justify-content: center; gap: 9px; flex-wrap: wrap; }
  .trust-list span { padding: 7px 13px; border: 1px solid #e7eee7; border-radius: 100px; background: #fff; color: #617168; font-size: .77rem; font-weight: 650; }

  /* Shared section styles */
  .section { padding: 108px 0; }
  .section-kicker { display: inline-block; color: var(--green-700); font-size: .7rem; font-weight: 850; letter-spacing: .15em; text-transform: uppercase; margin-bottom: 17px; }
  .section-title { margin: 0 0 22px; color: #1a2d23; font-size: clamp(2rem, 3.55vw, 3.25rem); line-height: 1.1; letter-spacing: -.06em; font-weight: 800; }
  .section-title span { color: var(--green-600); }
  .body-copy { margin: 0 0 15px; color: #697970; font-size: .98rem; line-height: 1.8; }
  .section-heading-centered { max-width: 680px; margin: 0 auto 55px; text-align: center; }
  .section-heading-centered .body-copy { max-width: 610px; margin: 0 auto; }
  .section-heading-row { display: flex; align-items: end; justify-content: space-between; gap: 50px; margin-bottom: 48px; }
  .section-heading-row .section-title { margin-bottom: 0; }
  .section-side-copy { max-width: 390px; margin: 0 0 6px; }

  /* About */
  .about-section { background: #fff; }
  .about-grid { display: grid; grid-template-columns: 1fr .9fr; gap: 92px; align-items: center; }
  .about-copy { max-width: 570px; }
  .feature-checks { display: grid; gap: 13px; padding: 0; margin: 28px 0 0; list-style: none; }
  .feature-checks li { display: flex; align-items: flex-start; gap: 12px; color: #3c5145; font-size: .9rem; font-weight: 620; }
  .feature-checks li span { width: 22px; height: 22px; flex: 0 0 22px; display: grid; place-items: center; border-radius: 50%; background: #e7f4e9; color: #16845b; font-size: .72rem; font-weight: 900; }
  .insight-panel { position: relative; isolation: isolate; overflow: hidden; min-height: 490px; padding: 37px; border-radius: 25px; color: #fff; background: linear-gradient(145deg, #123f2f, #092b22 75%); box-shadow: var(--shadow-card); }
  .insight-panel::before { content: ''; position: absolute; z-index: -1; width: 390px; height: 390px; top: -210px; right: -160px; border-radius: 50%; background: rgba(182,226,139,.15); filter: blur(15px); }
  .insight-panel-top { display: flex; align-items: center; gap: 9px; color: #a9c7b4; font-size: .65rem; font-weight: 800; letter-spacing: .13em; }
  .panel-indicator { width: 7px; height: 7px; border-radius: 50%; background: var(--lime); box-shadow: 0 0 0 4px rgba(215,241,123,.12); }
  .panel-index { margin-left: auto; color: rgba(220,239,226,.35); font-size: .58rem; }
  .insight-panel h3 { margin: 35px 0 12px; font-size: clamp(1.6rem, 2.6vw, 2.25rem); line-height: 1.12; letter-spacing: -.05em; }
  .insight-panel > p { max-width: 360px; color: rgba(234,245,237,.66); font-size: .88rem; line-height: 1.65; }
  .insight-list { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 27px; }
  .insight-list div { min-height: 83px; padding: 13px; border: 1px solid rgba(227,245,230,.1); border-radius: 11px; background: rgba(255,255,255,.045); display: flex; flex-direction: column; gap: 5px; }
  .insight-list strong { color: var(--lime); font-size: 1.12rem; letter-spacing: -.04em; }.insight-list span { color: rgba(236,246,239,.67); font-size: .71rem; }
  .insight-disclaimer { margin-top: 23px; padding-top: 17px; border-top: 1px solid rgba(255,255,255,.12); color: rgba(226,240,230,.42); font-size: .68rem; line-height: 1.6; }
  .insight-watermark { position: absolute; right: 9px; bottom: -73px; color: rgba(255,255,255,.025); font-size: 19rem; font-weight: 900; line-height: 1; pointer-events: none; }

  /* Platform cards */
  .platform-section { background: #f5f8f4; }
  .platform-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; }
  .platform-card { min-height: 245px; position: relative; overflow: hidden; padding: 26px; background: #fff; border: 1px solid #e5ece5; border-radius: 17px; transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease; }
  .platform-card:hover { transform: translateY(-4px); border-color: #c8ddcc; box-shadow: var(--shadow-card); }
  .platform-card-large { grid-column: span 2; min-height: 245px; background: linear-gradient(120deg, #fff 20%, #f0f7ef); }
  .platform-card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 21px; }
  .platform-icon { width: 43px; height: 43px; display: grid; place-items: center; color: #17744f; background: #eaf5eb; border-radius: 12px; }
  .platform-icon svg { width: 22px; height: 22px; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .card-number { color: #aab7ae; font-size: .67rem; font-weight: 800; letter-spacing: .09em; }
  .platform-card h3 { margin: 0 0 8px; color: #22362a; font-size: 1.08rem; font-weight: 780; letter-spacing: -.025em; }
  .platform-card p { max-width: 430px; margin: 0; color: #718077; font-size: .85rem; line-height: 1.7; }
  .school-grid-visual { display: flex; gap: 8px; margin-top: 20px; }
  .school-grid-visual span { width: 38px; height: 34px; display: grid; place-items: center; border: 1px solid #dce9dc; border-radius: 8px; background: #eaf3e9; }
  .school-grid-visual span::before { content: ''; width: 15px; height: 11px; border: 1.5px solid #82a889; border-bottom: 0; clip-path: polygon(50% 0,100% 35%,100% 100%,0 100%,0 35%); background: #f7fbf5; }
  .school-grid-visual span i { position: absolute; width: 5px; height: 8px; background: #82a889; margin-top: 10px; }
  .school-grid-visual span.selected { background: #1a855c; border-color: #1a855c; box-shadow: 0 6px 14px rgba(26,133,92,.22); }
  .school-grid-visual span.selected::before { border-color: #d5efda; background: rgba(255,255,255,.9); }.school-grid-visual span.selected i { background: #1a855c; }

  /* Process */
  .process-section { background: #fff; }
  .process-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 22px; position: relative; }
  .process-item { position: relative; padding: 0 15px 0 0; }
  .process-number { width: 48px; height: 48px; display: grid; place-items: center; margin-bottom: 21px; border: 1px solid #cfe2d1; border-radius: 14px; background: #f0f7ef; color: var(--green-700); font-size: .78rem; font-weight: 850; }
  .process-line { position: absolute; top: 24px; left: 58px; right: 10px; height: 1px; background: linear-gradient(90deg, #c9dfcb, transparent); }
  .process-item h3 { margin: 0 0 9px; color: #263a2e; font-size: 1.02rem; letter-spacing: -.02em; }
  .process-item p { max-width: 245px; margin: 0; color: #748178; font-size: .84rem; line-height: 1.75; }

  /* Audience */
  .audience-section { background: #f5f8f4; }
  .audience-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .audience-card { min-height: 350px; position: relative; overflow: hidden; padding: 34px; border-radius: 21px; display: flex; flex-direction: column; align-items: flex-start; }
  .institution-card { background: linear-gradient(135deg, #eaf4e9, #dcecdf); }
  .organization-card { background: linear-gradient(135deg, #edf4e7, #e5efd6); }
  .audience-card-top { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #78917c; font-size: .65rem; font-weight: 850; letter-spacing: .13em; }
  .audience-icon { width: 48px; height: 48px; display: grid; place-items: center; background: rgba(255,255,255,.86); color: #217650; border-radius: 14px; box-shadow: 0 5px 16px rgba(21,81,50,.06); }
  .audience-icon svg { width: 24px; height: 24px; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .audience-card h3 { z-index: 1; margin: 27px 0 9px; color: #1b3627; font-size: 1.65rem; letter-spacing: -.045em; }
  .audience-card p { z-index: 1; max-width: 445px; margin: 0 0 25px; color: #536b59; font-size: .91rem; line-height: 1.75; }
  .audience-card .button { z-index: 1; margin-top: auto; }
  .audience-decoration { position: absolute; right: 12px; bottom: -70px; color: rgba(22,101,65,.07); font-size: 12rem; font-weight: 900; line-height: 1; letter-spacing: -.1em; }

  /* Verification */
  .verify-section { background: #fff; padding-top: 90px; }
  .verify-panel { display: grid; grid-template-columns: .92fr 1.08fr; gap: 60px; align-items: center; position: relative; overflow: hidden; padding: 55px; color: #fff; border-radius: 27px; background: radial-gradient(ellipse at 5% 100%, rgba(159,206,127,.17), transparent 42%), linear-gradient(125deg, #0d3d2d, #08271f); box-shadow: var(--shadow-deep); }
  .verify-copy { position: relative; z-index: 1; }
  .section-kicker-light { color: #b5d59e; }
  .verify-symbol { width: 49px; height: 49px; display: grid; place-items: center; margin: 5px 0 20px; border: 1px solid rgba(215,241,123,.24); border-radius: 15px; color: var(--lime); background: rgba(215,241,123,.09); }
  .verify-symbol svg { width: 26px; height: 26px; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .verify-copy h2 { max-width: 430px; margin: 0 0 15px; font-size: clamp(1.8rem, 3vw, 2.55rem); line-height: 1.08; letter-spacing: -.055em; }
  .verify-copy > p { max-width: 430px; margin: 0; color: rgba(238,248,240,.68); font-size: .92rem; line-height: 1.75; }
  .verify-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 25px; }
  .verify-tags span { padding: 6px 11px; border: 1px solid rgba(226,243,228,.16); border-radius: 100px; color: #d5e9d8; font-size: .68rem; font-weight: 650; background: rgba(255,255,255,.045); }
  .verify-form { position: relative; z-index: 1; padding: 29px; border: 1px solid rgba(227,245,230,.13); border-radius: 17px; background: rgba(255,255,255,.075); backdrop-filter: blur(10px); }
  .form-overline { color: #afd29b; font-size: .62rem; font-weight: 850; letter-spacing: .16em; }
  .verify-form h3 { margin: 7px 0 4px; color: #fff; font-size: 1.35rem; letter-spacing: -.035em; }
  .verify-form > p { margin: 0 0 23px; color: rgba(237,247,239,.58); font-size: .81rem; }
  .verify-form label { display: block; margin-bottom: 8px; color: #e1eee4; font-size: .76rem; font-weight: 700; }
  .verify-input-wrap { display: flex; gap: 8px; }
  .verify-input-wrap input { flex: 1; min-width: 0; height: 48px; padding: 0 14px; border: 1px solid #dbe6dc; border-radius: 9px; background: #fff; color: #21362a; font-size: .86rem; }
  .verify-input-wrap input:focus { outline: 3px solid rgba(215,241,123,.22); border-color: var(--lime); }
  .verify-help { display: block; margin-top: 9px; color: rgba(231,242,233,.49); font-size: .68rem; }
  .verify-message { min-height: 22px; margin-top: 13px; color: #d7f17b; font-size: .76rem; line-height: 1.5; }
  .disclaimer { max-width: 960px; margin: 19px auto 0; color: #8a968e; font-size: .72rem; line-height: 1.65; text-align: center; }

  /* Pricing */
  .pricing-section { background: #f7faf7; }
  .pricing-grid { max-width: 900px; display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin: 0 auto; align-items: stretch; }
  .price-card { position: relative; display: flex; flex-direction: column; min-height: 535px; padding: 31px; border: 1px solid #e0e9e1; border-radius: 19px; background: #fff; box-shadow: 0 8px 26px rgba(19,54,33,.035); transition: transform .2s ease, box-shadow .2s ease; }
  .price-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-card); }
  .price-card-featured { border: 1.5px solid #7fb995; box-shadow: 0 15px 36px rgba(23,116,79,.1); }
  .network-badge { position: absolute; top: -12px; right: 23px; padding: 5px 12px; border-radius: 30px; color: #fff; background: var(--green-700); font-size: .62rem; font-weight: 850; letter-spacing: .07em; }
  .price-card-top { display: flex; align-items: center; gap: 11px; margin-bottom: 15px; }
  .price-icon { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 11px; color: var(--green-700); background: #eaf5eb; font-size: 1.2rem; font-weight: 800; }
  .price-type { color: var(--green-700); font-size: .68rem; font-weight: 850; letter-spacing: .12em; }
  .price-description { min-height: 52px; margin: 0 0 18px; color: #718077; font-size: .84rem; line-height: 1.65; }
  .price-amount { display: flex; align-items: baseline; gap: 7px; }.price-amount strong { color: #1b3024; font-size: 2.25rem; line-height: 1; letter-spacing: -.06em; }.price-amount span { color: #87948b; font-size: .8rem; }
  .price-billing { margin: 7px 0 0; color: #909d94; font-size: .7rem; }
  .price-divider { height: 1px; margin: 22px 0 20px; background: #e9efea; }
  .price-features { display: grid; gap: 12px; flex: 1; padding: 0; margin: 0 0 25px; list-style: none; }
  .price-features li { position: relative; padding-left: 25px; color: #4f6256; font-size: .82rem; line-height: 1.5; }
  .price-features li::before { content: ''; position: absolute; top: 1px; left: 0; width: 16px; height: 16px; border-radius: 50%; background: #e8f5e9; }
  .price-features li::after { content: ''; position: absolute; top: 5px; left: 5px; width: 5px; height: 3px; border-left: 1.5px solid #19835a; border-bottom: 1.5px solid #19835a; transform: rotate(-45deg); }

  /* Support */
  .support-section { background: #fff; padding-top: 88px; }
  .support-panel { min-height: 270px; position: relative; overflow: hidden; display: grid; grid-template-columns: 65px 1fr auto; align-items: center; gap: 28px; padding: 46px; border-radius: 23px; background: linear-gradient(110deg, #eff6e9, #f7f8ed 70%, #edf4e8); border: 1px solid #e2eadb; }
  .support-mark { width: 57px; height: 57px; display: grid; place-items: center; border-radius: 17px; color: #fff; background: var(--green-700); font-size: 2rem; box-shadow: 0 10px 20px rgba(20,115,79,.16); }
  .support-copy { max-width: 570px; }.support-copy .section-kicker { margin-bottom: 10px; }.support-copy h2 { margin: 0 0 9px; color: #193426; font-size: clamp(1.8rem, 3vw, 2.55rem); line-height: 1.08; letter-spacing: -.055em; }.support-copy h2 span { color: var(--green-700); }.support-copy p { margin: 0; color: #68796e; font-size: .87rem; line-height: 1.7; }
  .support-panel > .button { position: relative; z-index: 1; }

  /* FAQ */
  .faq-section { background: #f7faf7; }
  .faq-layout { display: grid; grid-template-columns: .72fr 1.28fr; gap: 90px; align-items: start; }
  .faq-intro { position: sticky; top: 120px; }.faq-intro .section-title { font-size: clamp(2rem, 3vw, 2.7rem); }.faq-intro .body-copy { max-width: 330px; font-size: .9rem; }
  .faq-link { display: inline-flex; gap: 10px; align-items: center; margin-top: 18px; color: var(--green-700); font-size: .83rem; font-weight: 800; }
  .faq-list { display: grid; gap: 9px; }
  .faq-list details { padding: 19px 21px; border: 1px solid #e3ebe4; border-radius: 13px; background: #fff; transition: border-color .18s ease, box-shadow .18s ease; }
  .faq-list details[open] { border-color: #bdd7c1; box-shadow: var(--shadow-soft); }
  .faq-list summary { display: flex; align-items: center; justify-content: space-between; gap: 18px; cursor: pointer; list-style: none; color: #2c4134; font-size: .9rem; font-weight: 720; }
  .faq-list summary::-webkit-details-marker { display: none; }
  .faq-list summary::after { content: '+'; width: 25px; height: 25px; flex: 0 0 25px; display: grid; place-items: center; border-radius: 8px; color: var(--green-700); background: #edf6ed; font-size: 1.12rem; font-weight: 500; }
  .faq-list details[open] summary::after { content: '−'; }
  .faq-list details p { margin: 12px 35px 0 0; color: #708077; font-size: .82rem; line-height: 1.75; }

  /* Sign in panel */
  .signin-section { background: #fff; padding-top: 65px; padding-bottom: 90px; }
  .signin-panel { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 35px; padding: 43px 48px; border-radius: 22px; color: #fff; background: linear-gradient(115deg, #0b3025, #123f2e); }
  .signin-panel h2 { margin: 0 0 10px; color: #fff; font-size: clamp(1.8rem, 3vw, 2.55rem); line-height: 1.08; letter-spacing: -.055em; }.signin-panel h2 span { color: var(--lime); }
  .signin-panel p { margin: 0; color: rgba(237,247,239,.62); font-size: .88rem; }
  .signin-actions { display: flex; flex-direction: column; align-items: flex-start; gap: 13px; }.signin-actions > span { color: rgba(230,242,233,.55); font-size: .73rem; }.inline-link { padding: 0; border: 0; color: var(--lime); background: transparent; font-size: inherit; font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }

  /* Footer */
  .site-footer { padding: 65px 0 25px; color: rgba(232,242,235,.63); background: #081e17; }
  .footer-grid { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1fr; gap: 45px; padding-bottom: 45px; border-bottom: 1px solid rgba(235,246,237,.11); }
  .brand-footer .brand-name { color: #fff; }.brand-footer .brand-name span { color: #aad38c; }.brand-footer .brand-mark { background: #1a8058; box-shadow: none; }
  .footer-brand-block p { max-width: 320px; margin: 17px 0 0; color: rgba(226,240,230,.52); font-size: .81rem; line-height: 1.75; }
  .footer-column { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }.footer-column h4 { margin: 5px 0 8px; color: #e7f2e9; font-size: .7rem; font-weight: 850; letter-spacing: .13em; text-transform: uppercase; }.footer-column a, .footer-column button { padding: 0; border: 0; color: rgba(226,240,230,.55); background: transparent; font-family: inherit; font-size: .8rem; text-align: left; transition: color .18s ease; }.footer-column a:hover, .footer-column button:hover { color: #d7f17b; }
  .footer-bottom { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 14px; padding-top: 23px; color: rgba(226,240,230,.35); font-size: .7rem; }

  /* Toast + modal */
  .toast-message { position: fixed; z-index: 250; left: 50%; bottom: 25px; width: max-content; max-width: min(560px, calc(100% - 32px)); padding: 14px 18px; border: 1px solid rgba(255,255,255,.08); border-radius: 12px; color: #fff; background: #103d2d; box-shadow: 0 18px 50px rgba(0,0,0,.22); font-size: .82rem; line-height: 1.55; opacity: 0; pointer-events: none; transform: translate(-50%, 18px); transition: .25s ease; }.toast-message.visible { opacity: 1; transform: translate(-50%, 0); }
  .modal-overlay { position: fixed; inset: 0; z-index: 200; display: none; align-items: center; justify-content: center; overflow-y: auto; padding: 20px; background: rgba(5,22,16,.62); backdrop-filter: blur(7px); }.modal-overlay.open { display: flex; }
  .enquiry-modal { width: min(470px, 100%); position: relative; padding: 32px; border: 1px solid #e4ece5; border-radius: 20px; background: #fff; box-shadow: 0 35px 100px rgba(0,0,0,.28); animation: modalEnter .2s ease; }.modal-close { position: absolute; top: 17px; right: 17px; width: 34px; height: 34px; border: 1px solid #e6ece7; border-radius: 10px; color: #65756b; background: #fff; font-size: 1.3rem; line-height: 1; }.modal-close:hover { color: var(--green-800); background: #f5f8f5; }
  .modal-kicker { color: var(--green-700); font-size: .62rem; font-weight: 850; letter-spacing: .14em; }.enquiry-modal h3 { margin: 9px 30px 9px 0; color: #1c3225; font-size: 1.45rem; line-height: 1.2; letter-spacing: -.045em; }.modal-description { margin: 0 0 20px; color: #748177; font-size: .83rem; line-height: 1.65; }
  .enquiry-modal label { display: block; margin: 13px 0 6px; color: #43564a; font-size: .75rem; font-weight: 750; }.enquiry-modal input, .enquiry-modal select { width: 100%; height: 45px; padding: 0 13px; border: 1px solid #dfe8e0; border-radius: 9px; color: #293e31; background: #fff; font-size: .84rem; }.enquiry-modal input:focus, .enquiry-modal select:focus { border-color: #55a77c; outline: 3px solid rgba(32,163,111,.12); }.modal-submit { margin-top: 21px; }
  .modal-demo-note { margin-top: 14px; color: #97a29a; font-size: .67rem; line-height: 1.55; text-align: center; }
  @keyframes modalEnter { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }

  /* Responsive layout */
  @media (max-width: 1080px) {
    .desktop-nav { gap: 0; }.desktop-nav a { padding-inline: 9px; font-size: .82rem; }
    .hero-inner { gap: 35px; }.hero h1 { font-size: clamp(2.65rem, 5vw, 4rem); }
    .about-grid { gap: 55px; }.verify-panel { gap: 35px; padding: 43px; }
    .faq-layout { gap: 55px; }
  }
  @media (max-width: 900px) {
    html, body { overflow-x: clip; }
    :root { --nav-height: 70px; }
    .desktop-nav, .nav-login, .nav-start { display: none; }.menu-toggle { display: block; }
    .mobile-drawer { position: fixed; z-index: 102; top: var(--nav-height); right: 0; width: min(370px, 90vw); height: calc(100dvh - var(--nav-height)); display: flex; flex-direction: column; padding: 22px; border-left: 1px solid #e2eae3; background: #fff; box-shadow: -20px 20px 50px rgba(9,41,28,.12); transform: translateX(105%); transition: transform .28s cubic-bezier(.2,.8,.2,1); overflow-y: auto; }
    .mobile-drawer.open { transform: translateX(0); }.drawer-label { padding: 4px 12px 14px; color: #91a097; font-size: .64rem; font-weight: 850; letter-spacing: .13em; text-transform: uppercase; }
    .mobile-drawer > a { display: flex; justify-content: space-between; align-items: center; padding: 13px 12px; border-radius: 9px; color: #2d4336; font-size: .95rem; font-weight: 680; }.mobile-drawer > a:hover { background: #f1f7f1; }.mobile-drawer > a span { color: #a1b0a4; font-size: .65rem; }
    .drawer-actions { display: grid; gap: 9px; margin-top: auto; padding-top: 22px; }.drawer-actions .button { width: 100%; min-height: 47px; }
    .drawer-backdrop { position: fixed; z-index: 101; inset: var(--nav-height) 0 0; display: block; width: 100%; height: calc(100dvh - var(--nav-height)); padding: 0; border: 0; background: rgba(5,22,16,.42); }
    .hero { min-height: auto; padding: 75px 0 88px; }.hero-inner { grid-template-columns: 1fr; gap: 55px; }.hero-copy { max-width: 690px; }.hero-visual { width: min(680px, 100%); margin: 0 auto; }.dashboard-card { transform: none; }.dashboard-card:hover { transform: none; }
    .about-grid { grid-template-columns: 1fr; gap: 45px; }.about-copy { max-width: 720px; }.insight-panel { min-height: auto; }
    .section { padding: 82px 0; }.section-heading-row { align-items: flex-start; flex-direction: column; gap: 17px; }.section-side-copy { max-width: 620px; }
    .process-grid { grid-template-columns: repeat(2, 1fr); row-gap: 34px; }.process-line { display: none; }
    .verify-panel { grid-template-columns: 1fr; gap: 30px; }.verify-copy > p { max-width: 620px; }
    .support-panel { grid-template-columns: 55px 1fr; }.support-panel > .button { grid-column: 2; justify-self: start; }
    .faq-layout { grid-template-columns: 1fr; gap: 35px; }.faq-intro { position: static; }.faq-intro .body-copy { max-width: 560px; }
    .signin-panel { grid-template-columns: 1fr; }.signin-actions { align-items: flex-start; }
  }
  @media (max-width: 640px) {
    .container, .nav-inner, .hero-inner, .hero-bottom-line { width: min(100% - 36px, 560px); }
    .hero { padding: 58px 0 75px; }.hero h1 { margin-top: 20px; font-size: clamp(2.5rem, 11vw, 3.6rem); }.hero-description { font-size: .94rem; }.hero-actions { align-items: flex-start; flex-direction: column; gap: 15px; margin-top: 27px; }.hero-actions .button { width: 100%; }.hero-footnote { align-items: flex-start; margin-top: 30px; font-size: .7rem; }.hero-visual { padding: 5px 0 10px; }.visual-float { display: none; }.dashboard-content { padding: 12px; }.dashboard-topbar { height: 47px; padding-inline: 12px; }.dashboard-metrics { gap: 5px; }.dashboard-metric { min-height: 91px; padding: 9px 7px; }.dashboard-metric > span { font-size: .49rem; }.dashboard-metric strong { font-size: .91rem; }.metric-spark { display: none; }.dashboard-activity { padding: 10px; }.activity-chart { height: 72px; }.dashboard-schools { padding: 9px 10px; }.school-row { font-size: .53rem; }.hero-bottom-line { bottom: 15px; font-size: .48rem; letter-spacing: .09em; }
    .trust-inner { gap: 13px; }.trust-list { gap: 6px; }.trust-list span { padding: 6px 10px; font-size: .68rem; }
    .section { padding: 70px 0; }.section-title { font-size: clamp(1.9rem, 9vw, 2.7rem); }.section-heading-centered { margin-bottom: 35px; }.section-kicker { margin-bottom: 13px; }
    .insight-panel { padding: 27px 22px; border-radius: 19px; }.insight-list { gap: 8px; }.insight-list div { min-height: 78px; padding: 11px; }
    .platform-grid { grid-template-columns: 1fr; }.platform-card-large { grid-column: auto; }.platform-card { min-height: 215px; padding: 23px; }
    .process-grid { grid-template-columns: 1fr; gap: 28px; }.process-item { display: grid; grid-template-columns: 48px 1fr; column-gap: 15px; padding: 0; }.process-number { grid-row: span 2; margin: 0; }.process-item h3 { margin: 3px 0 5px; }.process-item p { max-width: 100%; }
    .audience-grid { grid-template-columns: 1fr; }.audience-card { min-height: 330px; padding: 27px; }.audience-card h3 { font-size: 1.45rem; }
    .verify-panel { padding: 29px 21px; border-radius: 20px; }.verify-form { padding: 20px; }.verify-input-wrap { flex-direction: column; }.verify-input-wrap .button { width: 100%; }.verify-copy h2 { font-size: 2rem; }
    .pricing-grid { grid-template-columns: 1fr; gap: 22px; }.price-card { min-height: 0; padding: 25px; }.price-amount strong { font-size: 2rem; }
    .support-panel { grid-template-columns: 1fr; gap: 17px; padding: 27px; }.support-mark { width: 48px; height: 48px; }.support-panel > .button { grid-column: auto; width: 100%; }.support-copy h2 { font-size: 2rem; }
    .faq-list details { padding: 16px; }.faq-list summary { font-size: .83rem; }.faq-list details p { margin-right: 4px; font-size: .78rem; }
    .signin-panel { padding: 30px 24px; border-radius: 19px; }.signin-actions .button { width: 100%; }.signin-actions { width: 100%; }.signin-actions > span { font-size: .69rem; }
    .footer-grid { grid-template-columns: 1fr 1fr; gap: 30px 20px; }.footer-brand-block { grid-column: 1 / -1; }.footer-bottom { flex-direction: column; gap: 7px; }
    .enquiry-modal { padding: 27px 22px; }
  }
  @media (max-width: 380px) {
    .brand-name { font-size: 1rem; }.brand-mark { width: 35px; height: 35px; }.dashboard-status { display: none; }.hero-kicker { font-size: .64rem; }.hero h1 { font-size: 2.35rem; }.dashboard-metric strong { font-size: .78rem; }.trust-list span { font-size: .62rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
  }
`;
