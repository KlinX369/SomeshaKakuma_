import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function LandingPage() {
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [toast, setToast] = useState({ visible: false, message: '' });
  const [modal, setModal] = useState({ isOpen: false, title: '', copy: '', interest: '' });
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyMessage, setVerifyMessage] = useState('');
  const [formData, setFormData] = useState({ name: '', email: '', interest: 'School / institution' });

  const showToast = (message) => {
    setToast({ visible: true, message });
    setTimeout(() => setToast({ visible: false, message: '' }), 4200);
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
    const handleResize = () => { if (window.innerWidth > 900) setIsMenuOpen(false); };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    document.body.style.overflow = isMenuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isMenuOpen]);

  const handleVerify = (e) => {
    e.preventDefault();
    setVerifyMessage(
      verifyCode.trim()
        ? 'Demo only: the verification service is not connected yet. No authenticity result has been issued.'
        : 'Enter a document reference to continue.'
    );
  };

  const openModal = (title, copy, interest) => {
    setModal({ isOpen: true, title, copy, interest });
    if (interest) setFormData((prev) => ({ ...prev, interest }));
  };

  const closeModal = () => setModal({ isOpen: false, title: '', copy: '', interest: '' });

  const handleInterestSubmit = (e) => {
    e.preventDefault();
    closeModal();
    setFormData({ name: '', email: '', interest: 'School / institution' });
    showToast(
      'Thanks for your interest. This demo form is not connected to a server, so no details were sent or stored.'
    );
  };

  return (
    <>
      <style>{css}</style>

      {/* ================= NAVBAR ================= */}
      <header className="nav">
        <div className="nav-inner">
          <a href="#home" className="brand" aria-label="SomeshaKakuma home">
            <span className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M3 9.2 12 4l9 5.2-9 5.2L3 9.2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="M6.5 11.4v4.2c3.5 2.7 7.5 2.7 11 0v-4.2M21 9.4v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </span>
            <span className="brand-text">
              Somesha<em>Kakuma</em>
            </span>
          </a>

          <nav className="nav-links" aria-label="Primary">
            <a href="#about">About</a>
            <a href="#platform">Platform</a>
            <a href="#verify">Verify</a>
            <a href="#pricing">Pricing</a>
            <a href="#donate">Donate</a>
          </nav>

          <div className="nav-actions">
            <button type="button" className="btn btn-ghost" onClick={goToLogin}>
              Sign in
            </button>
            <button type="button" className="btn btn-primary" onClick={() => goToRegister()}>
              Get started
            </button>
            <button
              type="button"
              className="hamburger"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMenuOpen}
            >
              <span className={`hamburger-line ${isMenuOpen ? 'l1' : ''}`} />
              <span className={`hamburger-line ${isMenuOpen ? 'l2' : ''}`} />
              <span className={`hamburger-line ${isMenuOpen ? 'l3' : ''}`} />
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        <div className={`drawer ${isMenuOpen ? 'open' : ''}`}>
          <a href="#about" onClick={() => setIsMenuOpen(false)}>About</a>
          <a href="#platform" onClick={() => setIsMenuOpen(false)}>Platform</a>
          <a href="#verify" onClick={() => setIsMenuOpen(false)}>Verify Documents</a>
          <a href="#pricing" onClick={() => setIsMenuOpen(false)}>Pricing</a>
          <a href="#donate" onClick={() => setIsMenuOpen(false)}>Donate</a>
          <div className="drawer-actions">
            <button type="button" className="btn btn-ghost" onClick={goToLogin}>Sign in</button>
            <button type="button" className="btn btn-primary" onClick={() => goToRegister()}>Get started</button>
          </div>
        </div>
        {isMenuOpen && <div className="drawer-backdrop" onClick={() => setIsMenuOpen(false)} />}
      </header>

      <main>
        {/* ================= HERO ================= */}
        <section className="hero" id="home">
          <div className="hero-bg" aria-hidden="true">
            <div className="hero-grid-lines" />
            <div className="hero-glow glow-1" />
            <div className="hero-glow glow-2" />
            <div className="hero-glow glow-3" />
          </div>

          <div className="hero-inner">
            <div className="hero-copy">
              <div className="hero-eyebrow">
                <span className="pulse" />
                Built for Kakuma · Powered by Klinton Luka
              </div>

              <h1 className="hero-title">
                The connected operating system for <span className="gradient-text">schools that shape futures.</span>
              </h1>

              <p className="hero-sub">
                SomeshaKakuma brings school management, academic insight, funding oversight and
                document verification into one coordinated platform — so learners, educators and
                organizations can move forward together.
              </p>

              <div className="hero-cta">
                <button type="button" className="btn btn-primary btn-lg" onClick={() => goToRegister()}>
                  Start free trial
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </button>
                <button type="button" className="btn btn-outline btn-lg" onClick={goToLogin}>
                  Sign in
                </button>
              </div>

              <div className="hero-trust">
                <div className="avatars" aria-hidden="true">
                  <span>ST</span><span>ED</span><span>OR</span><span>+</span>
                </div>
                <span>Trusted by learners, schools and education partners</span>
              </div>
            </div>

            {/* Product preview card */}
            <div className="hero-preview">
              <div className="preview-window">
                <div className="preview-chrome">
                  <span className="dot dot-r" />
                  <span className="dot dot-y" />
                  <span className="dot dot-g" />
                  <div className="preview-url">app.someshakakuma.org/dashboard</div>
                </div>

                <div className="preview-body">
                  <div className="preview-row preview-row-top">
                    <div className="preview-kpi">
                      <span className="kpi-label">Total schools</span>
                      <strong className="kpi-value">24</strong>
                      <span className="kpi-trend up">↑ 4.2%</span>
                    </div>
                    <div className="preview-kpi">
                      <span className="kpi-label">Active learners</span>
                      <strong className="kpi-value">12,847</strong>
                      <span className="kpi-trend up">↑ 8.4%</span>
                    </div>
                    <div className="preview-kpi">
                      <span className="kpi-label">Revenue</span>
                      <strong className="kpi-value">KES 8.5M</strong>
                      <span className="kpi-trend up">↑ 12%</span>
                    </div>
                  </div>

                  <div className="preview-chart">
                    <div className="chart-labels">
                      <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                    </div>
                    <div className="chart-bars">
                      {[40, 65, 52, 78, 60, 85, 70].map((h, i) => (
                        <div key={i} className="chart-bar-wrap">
                          <div className="chart-bar" style={{ height: `${h}%` }} />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="preview-list">
                    {['Nairobi · 92% avg', 'Kakuma · 88% avg', 'Mombasa · 81% avg'].map((row, i) => (
                      <div key={i} className="preview-list-row">
                        <span className="dot-row" />
                        <span>{row}</span>
                        <span className="pill-mini">Active</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Floating badges */}
              <div className="float-badge float-a">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                <div>
                  <strong>Verified</strong>
                  <span>Certificates</span>
                </div>
              </div>

              <div className="float-badge float-b">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M12 3 3 8l9 5 9-5-9-5Z" />
                  <path d="M5 10v6c4 3 10 3 14 0v-6" />
                </svg>
                <div>
                  <strong>+18 schools</strong>
                  <span>This term</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= TRUST STRIP ================= */}
        <section className="trust-strip">
          <div className="container trust-inner">
            <span className="trust-label">Built with</span>
            <div className="trust-pills">
              <span>Learners</span>
              <span>Teachers</span>
              <span>Schools</span>
              <span>Organizations</span>
              <span>Education partners</span>
            </div>
          </div>
        </section>

        {/* ================= ABOUT ================= */}
        <section className="section" id="about">
          <div className="container">
            <div className="about-grid">
              <div>
                <span className="eyebrow">The inspiration</span>
                <h2 className="h2">
                  Talent is everywhere.<br />Access should follow.
                </h2>
                <p className="body-lg">
                  Kakuma is home to learners with ambition, educators who keep showing up, and
                  organizations that continue to invest in education. Yet school information,
                  progress, resources and funding remain scattered across spreadsheets and inboxes.
                </p>
                <p className="body-lg">
                  SomeshaKakuma was built to close that gap — connecting school operations with
                  visibility for the people responsible for supporting education.
                </p>

                <ul className="check-list">
                  <li><span className="check">✓</span>Essential school records in one clean workspace.</li>
                  <li><span className="check">✓</span>Real-time progress visibility across supported schools.</li>
                  <li><span className="check">✓</span>Evidence-informed planning from consistent data.</li>
                </ul>
              </div>

              <div className="insight-card">
                <div className="insight-head">
                  <span className="insight-dot" />
                  <span>From scattered records to shared insight</span>
                </div>
                <p className="insight-desc">
                  Not data for its own sake — useful information that helps people act.
                </p>
                <div className="insight-metrics">
                  <div className="metric"><strong>01</strong><span>Connected school records</span></div>
                  <div className="metric"><strong>02</strong><span>Visible learning progress</span></div>
                  <div className="metric"><strong>03</strong><span>Accountable resource support</span></div>
                  <div className="metric"><strong>04</strong><span>Evidence-informed decisions</span></div>
                </div>
                <div className="insight-foot">
                  A project vision — not a claim of measured impact or current deployment scale.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= PLATFORM ================= */}
        <section className="section section-soft" id="platform">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">The platform</span>
              <h2 className="h2">Everything your institution needs. In one place.</h2>
              <p className="body-lg">From admissions to funding, SomeshaKakuma handles the operational weight — so your team can focus on learning.</p>
            </div>

            <div className="bento">
              <article className="bento-card bento-large">
                <div className="bento-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6M8 10h.01M12 10h.01M16 10h.01" />
                  </svg>
                </div>
                <h3>School management</h3>
                <p>Admissions, learner records, classes, attendance, staffing and everyday school administration — unified and searchable.</p>
                <div className="bento-visual bento-visual-schools">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className={`school-tile ${i === 2 ? 'active' : ''}`} />
                  ))}
                </div>
              </article>

              <article className="bento-card">
                <div className="bento-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M4 19V5m0 14h17M8 16v-4m4 4V7m4 9V9m4 7V4" />
                  </svg>
                </div>
                <h3>Academic monitoring</h3>
                <p>Follow assessments, progression and learning trends across academic periods.</p>
              </article>

              <article className="bento-card">
                <div className="bento-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M3 7h18v13H3zM7 7V4h10v3M7 12h10M7 16h6" />
                  </svg>
                </div>
                <h3>Funding & grants</h3>
                <p>Connect donor commitments, budgets and school-level reporting for clearer accountability.</p>
              </article>

              <article className="bento-card">
                <div className="bento-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="9" cy="8" r="3" />
                    <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.8M18 14c2 .8 3 2.7 3 5" />
                  </svg>
                </div>
                <h3>Student support</h3>
                <p>Visibility into scholarships, special learning needs and approved welfare programmes.</p>
              </article>

              <article className="bento-card">
                <div className="bento-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h8" />
                  </svg>
                </div>
                <h3>Reports & verification</h3>
                <p>Structured reports and a pathway to verify issued documents — instantly.</p>
              </article>
            </div>
          </div>
        </section>

        {/* ================= HOW IT WORKS ================= */}
        <section className="section">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">How it works</span>
              <h2 className="h2">From school activity to informed action.</h2>
              <p className="body-lg">A four-step flow that connects the people recording information with the people making education decisions.</p>
            </div>

            <div className="steps">
              {[
                { n: '01', title: 'Schools record', text: 'Authorized school teams manage learners, attendance, results, staffing and operational data.' },
                { n: '02', title: 'Information connects', text: 'Approved records feed the relevant school workspace and organization-level views.' },
                { n: '03', title: 'Partners monitor', text: 'Organizations review performance, funding activity, programme progress and attention areas.' },
                { n: '04', title: 'Decisions improve', text: 'Leaders prioritize support, plan resources and track follow-up actions with confidence.' },
              ].map((s) => (
                <article key={s.n} className="step">
                  <span className="step-num">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ================= AUDIENCE ================= */}
        <section className="section section-soft">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">One ecosystem</span>
              <h2 className="h2">Different roles. One connected platform.</h2>
              <p className="body-lg">Whether you run a single school or oversee an entire network, the platform meets you where you work.</p>
            </div>

            <div className="audience">
              <article className="aud-card aud-school">
                <div className="aud-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6" />
                  </svg>
                </div>
                <h3>For institutions</h3>
                <p>Give your school a structured workspace for managing learners, teachers, classes, attendance, exams, fees and essential records.</p>
                <button type="button" className="btn btn-primary" onClick={() => goToRegister('institution')}>
                  Explore institution plan →
                </button>
              </article>

              <article className="aud-card aud-org">
                <div className="aud-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                  </svg>
                </div>
                <h3>For organizations</h3>
                <p>Oversee multiple schools, coordinate donor funding, monitor programmes and compare performance across your network.</p>
                <button type="button" className="btn btn-primary" onClick={() => goToRegister('organization')}>
                  Explore organization plan →
                </button>
              </article>
            </div>
          </div>
        </section>

        {/* ================= VERIFY ================= */}
        <section className="section" id="verify">
          <div className="container">
            <div className="verify-card">
              <div className="verify-left">
                <span className="eyebrow eyebrow-light">Document confidence</span>
                <h2>Verify an academic document.</h2>
                <p>Use a document reference or verification code to confirm a certificate or academic record issued through a participating institution.</p>
                <div className="verify-meta">
                  <span className="verify-chip">Instant lookup</span>
                  <span className="verify-chip">Tamper-evident</span>
                  <span className="verify-chip">Issuer-signed</span>
                </div>
              </div>

              <form className="verify-form" onSubmit={handleVerify}>
                <label htmlFor="document-code">Document reference / verification code</label>
                <div className="verify-input-row">
                  <input
                    id="document-code"
                    name="document-code"
                    placeholder="e.g. SK-2026-000123"
                    required
                    autoComplete="off"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                  />
                  <button className="btn btn-primary" type="submit">
                    Verify →
                  </button>
                </div>
                <span className="verify-help">Enter the code exactly as it appears on the document.</span>
                <div className="verify-msg" role="status" aria-live="polite">{verifyMessage}</div>
              </form>
            </div>
            <p className="footnote">
              Verification lookup is a front-end demonstration. A live issuer registry and verification API must be connected before public launch.
            </p>
          </div>
        </section>

        {/* ================= PRICING ================= */}
        <section className="section section-soft" id="pricing">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">Premium access</span>
              <h2 className="h2">Choose the workspace that fits your mission.</h2>
              <p className="body-lg">Start where you work today. Expand as your institution or network grows.</p>
            </div>

            <div className="pricing">
              <article className="price-card">
                <div className="price-head">
                  <span className="price-kicker">Institution Premium</span>
                  <p className="price-desc">For a school or learning institution managing its own operations.</p>
                </div>
                <div className="price-row">
                  <strong>KES 2,500</strong>
                  <span>/ month</span>
                </div>
                <p className="price-note">Billed per institution</p>
                <ul className="price-features">
                  <li>Institution administration workspace</li>
                  <li>Student and staff records</li>
                  <li>Classes, attendance and assessments</li>
                  <li>Fees and institutional reports</li>
                  <li>Standard support and document tools</li>
                </ul>
                <button
                  type="button"
                  className="btn btn-outline btn-block"
                  onClick={() => openModal(
                    'Enquire about Institution Premium',
                    'Share your details to register interest in the Institution Premium plan. The displayed price is a proposed starting price, not a live checkout.',
                    'School / institution'
                  )}
                >
                  Choose Institution
                </button>
              </article>

              <article className="price-card price-featured">
                <span className="price-badge">For networks</span>
                <div className="price-head">
                  <span className="price-kicker">Organization Premium</span>
                  <p className="price-desc">For NGOs, foundations and partners overseeing multiple institutions.</p>
                </div>
                <div className="price-row">
                  <strong>KES 12,000</strong>
                  <span>/ month</span>
                </div>
                <p className="price-note">Organization base plan</p>
                <ul className="price-features">
                  <li>Organization portfolio dashboard</li>
                  <li>Multi-school and regional oversight</li>
                  <li>School comparison and analytics</li>
                  <li>Donor, grant and funding oversight</li>
                  <li>Programme monitoring and reports</li>
                  <li>Scoped organization and regional access</li>
                </ul>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => openModal(
                    'Enquire about Organization Premium',
                    'Share your details to register interest in the Organization Premium plan. The displayed price is a proposed starting price, not a live checkout.',
                    'Organization / NGO'
                  )}
                >
                  Choose Organization
                </button>
              </article>
            </div>
            <p className="footnote">
              Proposed reference prices — not confirmed commercial offers. Final pricing, institution limits, storage, support levels, taxes and additional-school charges should be validated before publication.
            </p>
          </div>
        </section>

        {/* ================= DONATE ================= */}
        <section className="section" id="donate">
          <div className="container">
            <div className="donate-card">
              <div>
                <span className="eyebrow">Support the mission</span>
                <h2 className="h2 h2-sm">Help make learning more connected.</h2>
                <p className="body-lg">Your support advances digital access, educator capacity, learning resources and the tools that help schools and education partners coordinate their work.</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => openModal(
                  'Support the SomeshaKakuma mission',
                  'Register your interest in supporting education access and the development of this project. This prototype does not collect or process donations.',
                  'Individual supporter'
                )}
              >
                Support SomeshaKakuma →
              </button>
            </div>
            <p className="footnote">
              Donation collection is not enabled on this demonstration page. A verified payment channel, beneficiary details and transparent giving policy should be published before accepting contributions.
            </p>
          </div>
        </section>

        {/* ================= FAQ ================= */}
        <section className="section section-soft">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">FAQ</span>
              <h2 className="h2">Good questions, clear answers.</h2>
            </div>
            <div className="faq">
              <details>
                <summary>Is SomeshaKakuma only for schools in Kakuma?</summary>
                <p>The project is inspired by education needs and opportunities in Kakuma. Its architecture is intended to support institutions and education partners in other locations as the platform grows.</p>
              </details>
              <details>
                <summary>Can an organization manage schools it does not own?</summary>
                <p>Yes. The intended model supports different relationships, including ownership, operation, funding, sponsorship and oversight. Access should be limited to the responsibilities and permissions agreed with each institution.</p>
              </details>
              <details>
                <summary>Can several donors support the same programme?</summary>
                <p>The proposed funding model supports multiple funding partners, grants and programme allocations, allowing contributions and reporting obligations to be tracked separately.</p>
              </details>
              <details>
                <summary>Does the document verification form work yet?</summary>
                <p>The form on this concept page demonstrates the intended user experience only. A live document registry, issuer onboarding process and verification service must be integrated before it can confirm document authenticity.</p>
              </details>
              <details>
                <summary>Are the prices final?</summary>
                <p>No. The displayed KES amounts are proposed starting prices for discussion. Final plans and limits should be set after validating operating costs, service levels and the needs of participating institutions and organizations.</p>
              </details>
            </div>
          </div>
        </section>

        {/* ================= SIGN IN PANEL ================= */}
        <section className="section" id="sign-in">
          <div className="container">
            <div className="signin-card">
              <div>
                <h2 className="h2 h2-sm">Already part of the learning network?</h2>
                <p className="body-lg">Continue to your institution or organization workspace.</p>
              </div>
              <button className="btn btn-primary btn-lg" type="button" onClick={goToLogin}>
                Sign in to SomeshaKakuma →
              </button>
            </div>
            <p className="footnote">
              New here?{' '}
              <button type="button" onClick={() => goToRegister()} className="link-btn">
                Create an account
              </button>{' '}
              to get started.
            </p>
          </div>
        </section>
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand">
              <a href="#home" className="brand brand-inverse">
                <span className="brand-mark">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M3 9.2 12 4l9 5.2-9 5.2L3 9.2Z" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M6.5 11.4v4.2c3.5 2.7 7.5 2.7 11 0v-4.2M21 9.4v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="brand-text">Somesha<em>Kakuma</em></span>
              </a>
              <p>Connecting learning, strengthening school management and helping education partners make informed decisions.</p>
            </div>
            <div className="footer-col">
              <h4>Explore</h4>
              <a href="#about">Our inspiration</a>
              <a href="#platform">The platform</a>
              <a href="#pricing">Premium plans</a>
              <a href="#donate">Donate</a>
            </div>
            <div className="footer-col">
              <h4>Services</h4>
              <a href="#platform">For institutions</a>
              <a href="#platform">For organizations</a>
              <a href="#verify">Verify documents</a>
              <button type="button" className="footer-link-btn" onClick={goToLogin}>Sign in</button>
            </div>
            <div className="footer-col">
              <h4>Project</h4>
              <a href="#about">Our mission</a>
              <a href="#platform">How it works</a>
              <a href="#donate">Support the vision</a>
              <a href="#home">Back to top ↑</a>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} SomeshaKakuma. All rights reserved.</span>
            <span>Designed &amp; developed by Klinton Luka.</span>
          </div>
        </div>
      </footer>

      {/* ================= TOAST ================= */}
      <div className={`toast ${toast.visible ? 'show' : ''}`} role="status" aria-live="polite">
        {toast.message}
      </div>

      {/* ================= MODAL ================= */}
      <div
        className={`modal-backdrop ${modal.isOpen ? 'open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
      >
        <div className="modal">
          <button className="modal-close" onClick={closeModal} aria-label="Close dialog">×</button>
          <h3 id="modal-title">{modal.title}</h3>
          <p>{modal.copy}</p>
          <form onSubmit={handleInterestSubmit}>
            <label htmlFor="interest-name">Your name</label>
            <input
              id="interest-name"
              name="name"
              required
              placeholder="Full name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
            <label htmlFor="interest-email">Email address</label>
            <input
              id="interest-email"
              name="email"
              type="email"
              required
              placeholder="you@example.com"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
            <label htmlFor="interest-type">I am interested as</label>
            <select
              id="interest-type"
              name="interest"
              value={formData.interest}
              onChange={(e) => setFormData({ ...formData, interest: e.target.value })}
            >
              <option>School / institution</option>
              <option>Organization / NGO</option>
              <option>Donor / funding partner</option>
              <option>Individual supporter</option>
            </select>
            <button className="btn btn-primary btn-block" type="submit">Submit interest</button>
          </form>
          <div className="demo-note">Prototype form only: connect a secure backend or CRM before collecting real enquiries.</div>
        </div>
      </div>
    </>
  );
}

// =========================================================
// STYLES — Complete Redesign
// =========================================================
const css = `
  :root {
    --nav-h: 72px;
    --ink: #0a1628;
    --ink-2: #334155;
    --muted: #64748b;
    --line: #e2e8f0;
    --line-2: #f1f5f9;
    --bg: #ffffff;
    --bg-soft: #f8fafc;
    --bg-dark: #070d1a;
    --primary: #2563eb;
    --primary-lo: #1d4ed8;
    --primary-hi: #3b82f6;
    --accent: #06b6d4;
    --success: #10b981;
    --warning: #f59e0b;
    --danger: #ef4444;
    --radius-sm: 10px;
    --radius: 14px;
    --radius-lg: 22px;
    --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.04);
    --shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
    --shadow-lg: 0 24px 64px rgba(15, 23, 42, 0.12);
    --shadow-xl: 0 40px 100px rgba(15, 23, 42, 0.16);
    --font: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  }

  *, *::before, *::after { box-sizing: border-box; }
  html { scroll-behavior: smooth; scroll-padding-top: calc(var(--nav-h) + 12px); }
  body {
    margin: 0;
    color: var(--ink);
    background: var(--bg);
    font-family: var(--font);
    font-size: 16px;
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  a { color: inherit; text-decoration: none; }
  button, input, select, textarea { font: inherit; }
  button { cursor: pointer; }
  button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .container {
    width: min(1200px, calc(100% - 48px));
    margin-inline: auto;
  }

  /* =========================================================
     NAVBAR — fixed height, sticky, modern
     ========================================================= */
  .nav {
    position: sticky;
    top: 0;
    z-index: 100;
    height: var(--nav-h);
    background: rgba(255, 255, 255, 0.85);
    backdrop-filter: saturate(1.4) blur(20px);
    -webkit-backdrop-filter: saturate(1.4) blur(20px);
    border-bottom: 1px solid rgba(226, 232, 240, 0.7);
  }
  .nav-inner {
    width: min(1280px, calc(100% - 48px));
    height: 100%;
    margin-inline: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 1.1rem;
    letter-spacing: -0.02em;
    color: var(--ink);
    flex-shrink: 0;
  }
  .brand-mark {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    color: #fff;
    background: linear-gradient(135deg, var(--primary), var(--accent));
    box-shadow: 0 6px 16px rgba(37, 99, 235, 0.25);
    flex-shrink: 0;
  }
  .brand-mark svg { width: 20px; height: 20px; }
  .brand-text em {
    font-style: normal;
    color: var(--primary);
  }
  .brand-inverse { color: #fff; }
  .brand-inverse em { color: #93c5fd; }

  .nav-links {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .nav-links a {
    padding: 8px 14px;
    font-size: 0.9rem;
    font-weight: 550;
    color: var(--ink-2);
    border-radius: 8px;
    transition: background 0.15s ease, color 0.15s ease;
    white-space: nowrap;
  }
  .nav-links a:hover {
    background: var(--line-2);
    color: var(--ink);
  }

  .nav-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  /* ---- Buttons ---- */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 40px;
    padding: 0 18px;
    border-radius: 10px;
    border: 1px solid transparent;
    font-size: 0.9rem;
    font-weight: 650;
    letter-spacing: -0.01em;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 0.15s ease, background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .btn-ghost {
    background: transparent;
    color: var(--ink-2);
    border-color: transparent;
    padding: 0 14px;
  }
  .btn-ghost:hover { background: var(--line-2); color: var(--ink); }
  .btn-outline {
    background: #fff;
    color: var(--ink);
    border-color: var(--line);
    box-shadow: var(--shadow-sm);
  }
  .btn-outline:hover {
    border-color: var(--ink-2);
    box-shadow: var(--shadow);
  }
  .btn-primary {
    background: var(--primary);
    color: #fff;
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.24);
  }
  .btn-primary:hover {
    background: var(--primary-lo);
    transform: translateY(-1px);
    box-shadow: 0 10px 22px rgba(37, 99, 235, 0.32);
  }
  .btn-lg { height: 50px; padding: 0 24px; font-size: 0.98rem; border-radius: 12px; }
  .btn-block { width: 100%; }

  /* ---- Hamburger ---- */
  .hamburger {
    display: none;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: #fff;
    padding: 0;
    position: relative;
  }
  .hamburger-line {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: 18px;
    height: 2px;
    background: var(--ink);
    border-radius: 2px;
    transition: all 0.25s ease;
  }
  .hamburger-line:nth-child(1) { top: 12px; }
  .hamburger-line:nth-child(2) { top: 19px; }
  .hamburger-line:nth-child(3) { top: 26px; }
  .hamburger-line.l1 { top: 19px; transform: translateX(-50%) rotate(45deg); }
  .hamburger-line.l2 { opacity: 0; }
  .hamburger-line.l3 { top: 19px; transform: translateX(-50%) rotate(-45deg); }

  /* ---- Mobile drawer ---- */
  .drawer {
    position: fixed;
    top: var(--nav-h);
    right: 0;
    width: min(340px, 90vw);
    height: calc(100dvh - var(--nav-h));
    background: #fff;
    border-left: 1px solid var(--line);
    transform: translateX(100%);
    transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-y: auto;
    box-shadow: -20px 0 60px rgba(15, 23, 42, 0.08);
  }
  .drawer.open { transform: translateX(0); }
  .drawer a {
    padding: 14px 16px;
    font-size: 1rem;
    font-weight: 600;
    color: var(--ink);
    border-radius: 10px;
    transition: background 0.15s ease;
  }
  .drawer a:hover { background: var(--line-2); }
  .drawer-actions {
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .drawer-actions .btn { width: 100%; height: 46px; font-size: 0.95rem; }
  .drawer-backdrop {
    position: fixed;
    inset: var(--nav-h) 0 0 0;
    background: rgba(10, 22, 40, 0.4);
    backdrop-filter: blur(2px);
    z-index: -1;
    animation: fadeIn 0.2s ease;
  }
  @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

  /* Navbar responsive */
  @media (max-width: 1024px) {
    .nav-links { gap: 0; }
    .nav-links a { padding: 8px 10px; font-size: 0.85rem; }
  }
  @media (max-width: 900px) {
    .nav-links { display: none; }
    .nav-actions .btn-ghost,
    .nav-actions .btn-primary { display: none; }
    .hamburger { display: block; }
  }

  /* =========================================================
     HERO — full viewport on laptop
     ========================================================= */
  .hero {
    position: relative;
    min-height: calc(100dvh - var(--nav-h));
    display: flex;
    align-items: center;
    overflow: hidden;
    background: radial-gradient(ellipse 80% 60% at 50% 0%, #0b1a3a 0%, #070d1a 60%, #050a14 100%);
    color: #fff;
    padding: 60px 0;
  }

  .hero-bg {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 0;
  }
  .hero-grid-lines {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse 70% 60% at 50% 40%, #000 40%, transparent 100%);
    -webkit-mask-image: radial-gradient(ellipse 70% 60% at 50% 40%, #000 40%, transparent 100%);
  }
  .hero-glow {
    position: absolute;
    border-radius: 50%;
    filter: blur(80px);
    opacity: 0.55;
  }
  .glow-1 { width: 520px; height: 520px; top: -180px; left: 8%; background: rgba(37, 99, 235, 0.55); }
  .glow-2 { width: 420px; height: 420px; top: 10%; right: 5%; background: rgba(6, 182, 212, 0.4); }
  .glow-3 { width: 500px; height: 400px; bottom: -200px; left: 40%; background: rgba(29, 78, 216, 0.35); }

  .hero-inner {
    position: relative;
    z-index: 1;
    width: min(1280px, calc(100% - 48px));
    margin-inline: auto;
    display: grid;
    grid-template-columns: 1.05fr 1fr;
    gap: 60px;
    align-items: center;
  }

  .hero-eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 0.78rem;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    letter-spacing: 0.02em;
    backdrop-filter: blur(10px);
  }
  .pulse {
    width: 8px;
    height: 8px;
    background: var(--success);
    border-radius: 50%;
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.25);
    animation: pulse 2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.3); }
    50% { box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.15); }
  }

  .hero-title {
    font-size: clamp(2.4rem, 4.6vw, 4rem);
    line-height: 1.05;
    font-weight: 800;
    letter-spacing: -0.035em;
    margin: 22px 0 20px;
    color: #fff;
  }
  .gradient-text {
    background: linear-gradient(120deg, #60a5fa 0%, #22d3ee 50%, #93c5fd 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  .hero-sub {
    font-size: 1.08rem;
    line-height: 1.7;
    color: rgba(255, 255, 255, 0.72);
    max-width: 560px;
    margin-bottom: 32px;
  }

  .hero-cta {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 40px;
  }
  .hero-cta .btn-outline {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    border-color: rgba(255, 255, 255, 0.15);
    backdrop-filter: blur(10px);
  }
  .hero-cta .btn-outline:hover {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(255, 255, 255, 0.3);
  }

  .hero-trust {
    display: flex;
    align-items: center;
    gap: 12px;
    color: rgba(255, 255, 255, 0.6);
    font-size: 0.85rem;
  }
  .avatars {
    display: flex;
    padding-left: 8px;
  }
  .avatars span {
    width: 30px;
    height: 30px;
    margin-left: -8px;
    border-radius: 50%;
    border: 2px solid #0b1a3a;
    display: grid;
    place-items: center;
    color: #fff;
    font-size: 0.65rem;
    font-weight: 700;
    background: linear-gradient(135deg, #1d4ed8, #06b6d4);
  }

  /* Hero preview */
  .hero-preview {
    position: relative;
    perspective: 1400px;
  }
  .preview-window {
    background: rgba(255, 255, 255, 0.95);
    border-radius: 20px;
    box-shadow: 0 40px 100px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08);
    overflow: hidden;
    transform: rotateY(-4deg) rotateX(2deg);
    transition: transform 0.6s ease;
  }
  .preview-window:hover { transform: rotateY(0deg) rotateX(0deg); }
  .preview-chrome {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 16px;
    background: #f8fafc;
    border-bottom: 1px solid var(--line);
  }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .dot-r { background: #fca5a5; }
  .dot-y { background: #fcd34d; }
  .dot-g { background: #86efac; }
  .preview-url {
    margin-left: 8px;
    font-size: 0.72rem;
    color: var(--muted);
    background: #fff;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid var(--line);
    font-family: ui-monospace, monospace;
  }
  .preview-body {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    color: var(--ink);
  }
  .preview-row-top {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .preview-kpi {
    padding: 12px;
    background: #fff;
    border-radius: 10px;
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .kpi-label { font-size: 0.65rem; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
  .kpi-value { font-size: 1.1rem; font-weight: 800; color: var(--ink); letter-spacing: -0.02em; }
  .kpi-trend { font-size: 0.65rem; font-weight: 700; }
  .kpi-trend.up { color: var(--success); }

  .preview-chart {
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px;
  }
  .chart-labels {
    display: flex;
    justify-content: space-between;
    font-size: 0.6rem;
    color: var(--muted);
    margin-bottom: 8px;
  }
  .chart-bars {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 6px;
    height: 60px;
  }
  .chart-bar-wrap { flex: 1; height: 100%; display: flex; align-items: flex-end; }
  .chart-bar {
    width: 100%;
    background: linear-gradient(180deg, var(--primary-hi), var(--primary));
    border-radius: 4px 4px 2px 2px;
    transition: opacity 0.2s;
  }

  .preview-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .preview-list-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--ink-2);
  }
  .dot-row {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary);
    flex-shrink: 0;
  }
  .preview-list-row > span:nth-child(2) { flex: 1; }
  .pill-mini {
    font-size: 0.6rem;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.12);
    color: var(--success);
  }

  /* Floating badges */
  .float-badge {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.96);
    border-radius: 12px;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
    color: var(--ink);
    font-size: 0.72rem;
    border: 1px solid var(--line);
    animation: float 4s ease-in-out infinite;
  }
  .float-badge svg { color: var(--primary); flex-shrink: 0; }
  .float-badge div { display: flex; flex-direction: column; gap: 0; line-height: 1.25; }
  .float-badge strong { font-size: 0.82rem; font-weight: 800; color: var(--ink); }
  .float-badge span { font-size: 0.65rem; color: var(--muted); font-weight: 500; }
  .float-a { top: 24px; right: -20px; animation-delay: 0s; }
  .float-b { bottom: 40px; left: -30px; animation-delay: 2s; }
  @keyframes float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-8px); }
  }

  /* Hero responsive */
  @media (max-width: 1024px) {
    .hero-inner { grid-template-columns: 1fr; gap: 48px; }
    .hero-preview { order: 2; max-width: 560px; margin: 0 auto; }
    .preview-window { transform: none; }
    .preview-window:hover { transform: none; }
    .hero { min-height: auto; padding: 60px 0 80px; }
  }
  @media (max-width: 640px) {
    .hero-inner { gap: 36px; }
    .hero-cta { flex-direction: column; }
    .hero-cta .btn { width: 100%; }
    .preview-row-top { grid-template-columns: 1fr; }
    .float-a, .float-b { display: none; }
  }

  /* =========================================================
     TRUST STRIP
     ========================================================= */
  .trust-strip {
    padding: 28px 0;
    background: #fff;
    border-bottom: 1px solid var(--line);
  }
  .trust-inner {
    display: flex;
    align-items: center;
    gap: 24px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .trust-label {
    font-size: 0.8rem;
    color: var(--muted);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .trust-pills {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .trust-pills span {
    padding: 6px 14px;
    background: var(--bg-soft);
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink-2);
  }

  /* =========================================================
     SECTIONS
     ========================================================= */
  .section { padding: 120px 0; }
  .section-soft { background: var(--bg-soft); }

  .section-head {
    max-width: 720px;
    margin: 0 auto 64px;
    text-align: center;
  }

  .eyebrow {
    display: inline-block;
    font-size: 0.78rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: var(--primary);
    margin-bottom: 16px;
  }
  .eyebrow-light { color: #93c5fd; }

  .h2 {
    font-size: clamp(1.9rem, 3.4vw, 2.9rem);
    line-height: 1.12;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: var(--ink);
    margin: 0 0 18px;
  }
  .h2-sm { font-size: clamp(1.5rem, 2.4vw, 2rem); }

  .body-lg {
    font-size: 1.05rem;
    line-height: 1.7;
    color: var(--muted);
    margin: 0 0 16px;
  }

  /* =========================================================
     ABOUT
     ========================================================= */
  .about-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 80px;
    align-items: center;
  }

  .check-list {
    list-style: none;
    padding: 0;
    margin: 28px 0 0;
    display: grid;
    gap: 14px;
  }
  .check-list li {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    font-size: 0.95rem;
    color: var(--ink-2);
    font-weight: 550;
  }
  .check {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 50%;
    background: rgba(16, 185, 129, 0.12);
    color: var(--success);
    display: grid;
    place-items: center;
    font-size: 0.75rem;
    font-weight: 800;
    margin-top: 1px;
  }

  .insight-card {
    padding: 40px;
    border-radius: 24px;
    background: linear-gradient(145deg, #0b1a3a 0%, #050a14 100%);
    color: #fff;
    position: relative;
    overflow: hidden;
    box-shadow: var(--shadow-lg);
  }
  .insight-card::before {
    content: '';
    position: absolute;
    width: 400px;
    height: 400px;
    top: -180px;
    right: -180px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(37, 99, 235, 0.3), transparent 70%);
    filter: blur(40px);
  }
  .insight-head {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 1.05rem;
    font-weight: 700;
    margin-bottom: 12px;
    position: relative;
    z-index: 1;
  }
  .insight-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--success);
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.2);
  }
  .insight-desc {
    color: rgba(255, 255, 255, 0.65);
    font-size: 0.92rem;
    margin-bottom: 28px;
    position: relative;
    z-index: 1;
  }
  .insight-metrics {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    position: relative;
    z-index: 1;
  }
  .metric {
    padding: 16px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
  }
  .metric strong {
    display: block;
    font-size: 1.4rem;
    font-weight: 800;
    color: #93c5fd;
    margin-bottom: 4px;
    letter-spacing: -0.02em;
  }
  .metric span {
    font-size: 0.78rem;
    color: rgba(255, 255, 255, 0.6);
    line-height: 1.4;
  }
  .insight-foot {
    margin-top: 24px;
    padding-top: 20px;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 0.78rem;
    color: rgba(255, 255, 255, 0.45);
    position: relative;
    z-index: 1;
  }

  @media (max-width: 900px) {
    .about-grid { grid-template-columns: 1fr; gap: 48px; }
    .section { padding: 80px 0; }
    .section-head { margin-bottom: 48px; }
  }

  /* =========================================================
     BENTO / PLATFORM
     ========================================================= */
  .bento {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .bento-large {
    grid-column: span 2;
    grid-row: span 1;
  }
  .bento-card {
    padding: 28px;
    background: #fff;
    border-radius: 18px;
    border: 1px solid var(--line);
    transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
    display: flex;
    flex-direction: column;
    gap: 10px;
    position: relative;
    overflow: hidden;
  }
  .bento-card:hover {
    transform: translateY(-3px);
    box-shadow: var(--shadow-lg);
    border-color: rgba(37, 99, 235, 0.2);
  }
  .bento-icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: linear-gradient(135deg, rgba(37, 99, 235, 0.1), rgba(6, 182, 212, 0.1));
    color: var(--primary);
    display: grid;
    place-items: center;
    margin-bottom: 8px;
    flex-shrink: 0;
  }
  .bento-icon svg { width: 22px; height: 22px; }
  .bento-card h3 {
    font-size: 1.1rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--ink);
    margin: 0;
  }
  .bento-card p {
    font-size: 0.92rem;
    color: var(--muted);
    line-height: 1.6;
    margin: 0;
  }
  .bento-visual-schools {
    display: flex;
    gap: 8px;
    margin-top: 20px;
    flex-wrap: wrap;
  }
  .school-tile {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    background: linear-gradient(135deg, #e0e7ff, #c7d2fe);
    border: 1px solid rgba(37, 99, 235, 0.15);
    transition: transform 0.2s ease;
  }
  .school-tile.active {
    background: linear-gradient(135deg, var(--primary), var(--primary-hi));
    transform: scale(1.08);
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.35);
  }

  @media (max-width: 900px) {
    .bento { grid-template-columns: repeat(2, 1fr); }
    .bento-large { grid-column: span 2; }
  }
  @media (max-width: 600px) {
    .bento { grid-template-columns: 1fr; }
    .bento-large { grid-column: span 1; }
  }

  /* =========================================================
     STEPS
     ========================================================= */
  .steps {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 20px;
    position: relative;
  }
  .steps::before {
    content: '';
    position: absolute;
    top: 40px;
    left: 40px;
    right: 40px;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--line), transparent);
    z-index: 0;
  }
  .step {
    padding: 24px;
    background: #fff;
    border-radius: 16px;
    border: 1px solid var(--line);
    position: relative;
    z-index: 1;
  }
  .step-num {
    display: inline-block;
    font-size: 0.8rem;
    font-weight: 800;
    color: var(--primary);
    background: rgba(37, 99, 235, 0.08);
    padding: 4px 10px;
    border-radius: 6px;
    margin-bottom: 16px;
    letter-spacing: 0.05em;
  }
  .step h3 {
    font-size: 1.02rem;
    font-weight: 700;
    color: var(--ink);
    margin: 0 0 8px;
    letter-spacing: -0.01em;
  }
  .step p {
    font-size: 0.88rem;
    color: var(--muted);
    line-height: 1.6;
    margin: 0;
  }

  @media (max-width: 900px) {
    .steps { grid-template-columns: repeat(2, 1fr); }
    .steps::before { display: none; }
  }
  @media (max-width: 520px) {
    .steps { grid-template-columns: 1fr; }
  }

  /* =========================================================
     AUDIENCE
     ========================================================= */
  .audience {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
  }
  .aud-card {
    padding: 40px;
    border-radius: 20px;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .aud-school { background: linear-gradient(145deg, #eff6ff, #dbeafe); }
  .aud-org { background: linear-gradient(145deg, #ecfeff, #cffafe); }
  .aud-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: #fff;
    color: var(--primary);
    display: grid;
    place-items: center;
    box-shadow: var(--shadow-sm);
    margin-bottom: 6px;
  }
  .aud-icon svg { width: 24px; height: 24px; }
  .aud-card h3 {
    font-size: 1.5rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--ink);
    margin: 0;
  }
  .aud-card p {
    font-size: 0.95rem;
    color: var(--ink-2);
    line-height: 1.6;
    margin: 0;
    max-width: 420px;
  }
  .aud-card .btn { align-self: flex-start; margin-top: 8px; }

  @media (max-width: 800px) {
    .audience { grid-template-columns: 1fr; }
    .aud-card { padding: 32px; }
  }

  /* =========================================================
     VERIFY
     ========================================================= */
  .verify-card {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 48px;
    padding: 56px;
    background: linear-gradient(135deg, #0b1a3a 0%, #050a14 100%);
    border-radius: 26px;
    color: #fff;
    box-shadow: var(--shadow-xl);
    position: relative;
    overflow: hidden;
  }
  .verify-card::before {
    content: '';
    position: absolute;
    top: -60px;
    right: -60px;
    width: 300px;
    height: 300px;
    background: radial-gradient(circle, rgba(6, 182, 212, 0.25), transparent 70%);
    filter: blur(40px);
    border-radius: 50%;
  }
  .verify-left { position: relative; z-index: 1; }
  .verify-left h2 {
    font-size: clamp(1.7rem, 2.6vw, 2.2rem);
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.15;
    margin: 0 0 16px;
  }
  .verify-left p {
    font-size: 0.98rem;
    color: rgba(255, 255, 255, 0.7);
    line-height: 1.7;
    margin: 0 0 24px;
  }
  .verify-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .verify-chip {
    padding: 6px 12px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    font-size: 0.76rem;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
  }

  .verify-form {
    padding: 28px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 18px;
    backdrop-filter: blur(10px);
    position: relative;
    z-index: 1;
    align-self: center;
  }
  .verify-form label {
    display: block;
    font-size: 0.8rem;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.75);
    margin-bottom: 10px;
  }
  .verify-input-row {
    display: flex;
    gap: 8px;
  }
  .verify-input-row input {
    flex: 1;
    height: 48px;
    padding: 0 16px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: rgba(255, 255, 255, 0.96);
    font-size: 0.95rem;
    color: var(--ink);
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .verify-input-row input:focus {
    border-color: var(--primary-hi);
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
  }
  .verify-help {
    display: block;
    margin-top: 10px;
    font-size: 0.76rem;
    color: rgba(255, 255, 255, 0.5);
  }
  .verify-msg {
    margin-top: 14px;
    font-size: 0.85rem;
    color: #6ee7b7;
    min-height: 20px;
  }

  @media (max-width: 900px) {
    .verify-card { grid-template-columns: 1fr; padding: 40px; gap: 28px; }
    .verify-input-row { flex-direction: column; }
    .verify-input-row .btn { width: 100%; height: 46px; }
  }

  /* =========================================================
     PRICING
     ========================================================= */
  .pricing {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
    max-width: 920px;
    margin: 0 auto;
  }
  .price-card {
    padding: 36px;
    border-radius: 20px;
    background: #fff;
    border: 1px solid var(--line);
    box-shadow: var(--shadow-sm);
    display: flex;
    flex-direction: column;
    position: relative;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }
  .price-card:hover {
    transform: translateY(-3px);
    box-shadow: var(--shadow-lg);
  }
  .price-featured {
    border: 2px solid var(--primary);
    box-shadow: 0 20px 50px rgba(37, 99, 235, 0.12);
  }
  .price-badge {
    position: absolute;
    top: -14px;
    right: 24px;
    background: var(--primary);
    color: #fff;
    padding: 6px 14px;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .price-head { margin-bottom: 20px; }
  .price-kicker {
    font-size: 0.78rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--primary);
    display: block;
    margin-bottom: 12px;
  }
  .price-desc {
    font-size: 0.92rem;
    color: var(--muted);
    line-height: 1.6;
    margin: 0;
  }
  .price-row {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin-bottom: 6px;
  }
  .price-row strong {
    font-size: 2.4rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    color: var(--ink);
  }
  .price-row span {
    font-size: 0.9rem;
    color: var(--muted);
  }
  .price-note {
    font-size: 0.8rem;
    color: var(--muted);
    margin: 0 0 24px;
  }
  .price-features {
    list-style: none;
    padding: 0;
    margin: 0 0 28px;
    display: grid;
    gap: 10px;
    flex: 1;
  }
  .price-features li {
    padding-left: 26px;
    position: relative;
    font-size: 0.9rem;
    color: var(--ink-2);
    line-height: 1.5;
  }
  .price-features li::before {
    content: '✓';
    position: absolute;
    left: 0;
    top: 0;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: rgba(16, 185, 129, 0.12);
    color: var(--success);
    font-size: 0.7rem;
    font-weight: 800;
    display: grid;
    place-items: center;
    line-height: 1;
  }

  @media (max-width: 800px) {
    .pricing { grid-template-columns: 1fr; max-width: 480px; }
    .price-card { padding: 28px; }
  }

  /* =========================================================
     DONATE
     ========================================================= */
  .donate-card {
    display: grid;
    grid-template-columns: 1.5fr auto;
    gap: 40px;
    align-items: center;
    padding: 48px;
    border-radius: 24px;
    background: linear-gradient(135deg, #eff6ff 0%, #ecfeff 100%);
    border: 1px solid rgba(37, 99, 235, 0.1);
  }
  .donate-card .h2 { margin-bottom: 12px; }
  .donate-card .body-lg { margin: 0; max-width: 640px; }

  @media (max-width: 800px) {
    .donate-card { grid-template-columns: 1fr; padding: 32px; gap: 24px; }
    .donate-card .btn { width: 100%; }
  }

  /* =========================================================
     FAQ
     ========================================================= */
  .faq {
    max-width: 820px;
    margin: 0 auto;
    display: grid;
    gap: 10px;
  }
  .faq details {
    padding: 20px 24px;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 14px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .faq details[open] {
    border-color: rgba(37, 99, 235, 0.2);
    box-shadow: var(--shadow);
  }
  .faq summary {
    list-style: none;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    cursor: pointer;
    font-size: 1rem;
    font-weight: 650;
    color: var(--ink);
    letter-spacing: -0.01em;
  }
  .faq summary::-webkit-details-marker { display: none; }
  .faq summary::after {
    content: '+';
    font-size: 1.4rem;
    font-weight: 300;
    color: var(--primary);
    line-height: 1;
    transition: transform 0.2s ease;
  }
  .faq details[open] summary::after { content: '−'; }
  .faq details p {
    margin: 14px 28px 0 0;
    font-size: 0.92rem;
    color: var(--muted);
    line-height: 1.7;
  }

  /* =========================================================
     SIGN-IN PANEL
     ========================================================= */
  .signin-card {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 32px;
    align-items: center;
    padding: 44px 48px;
    border-radius: 22px;
    background: var(--ink);
    color: #fff;
    box-shadow: var(--shadow-xl);
  }
  .signin-card .h2 { color: #fff; margin-bottom: 8px; }
  .signin-card .body-lg { color: rgba(255, 255, 255, 0.7); margin: 0; }

  .footnote {
    text-align: center;
    font-size: 0.82rem;
    color: var(--muted);
    margin: 24px 0 0;
  }
  .link-btn {
    background: none;
    border: none;
    color: var(--primary);
    font-weight: 700;
    padding: 0;
    cursor: pointer;
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  @media (max-width: 800px) {
    .signin-card { grid-template-columns: 1fr; padding: 32px; }
    .signin-card .btn { width: 100%; }
  }

  /* =========================================================
     FOOTER
     ========================================================= */
  .footer {
    padding: 72px 0 32px;
    background: var(--bg-dark);
    color: rgba(255, 255, 255, 0.65);
  }
  .footer-grid {
    display: grid;
    grid-template-columns: 1.5fr 1fr 1fr 1fr;
    gap: 48px;
    padding-bottom: 48px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .footer-brand p {
    margin: 16px 0 0;
    font-size: 0.88rem;
    line-height: 1.7;
    max-width: 320px;
    color: rgba(255, 255, 255, 0.55);
  }
  .footer-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .footer-col h4 {
    font-size: 0.82rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: #fff;
    margin: 0 0 6px;
  }
  .footer-col a, .footer-link-btn {
    font-size: 0.9rem;
    color: rgba(255, 255, 255, 0.6);
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    transition: color 0.15s ease;
  }
  .footer-col a:hover, .footer-link-btn:hover { color: #fff; }
  .footer-bottom {
    padding-top: 28px;
    display: flex;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    font-size: 0.8rem;
    color: rgba(255, 255, 255, 0.4);
  }

  @media (max-width: 800px) {
    .footer-grid { grid-template-columns: 1fr 1fr; gap: 32px; }
    .footer-brand { grid-column: 1 / -1; }
    .footer-bottom { flex-direction: column; }
  }

  /* =========================================================
     TOAST & MODAL
     ========================================================= */
  .toast {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translate(-50%, 20px);
    opacity: 0;
    pointer-events: none;
    padding: 14px 20px;
    background: var(--ink);
    color: #fff;
    border-radius: 12px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
    font-size: 0.88rem;
    max-width: min(540px, calc(100% - 32px));
    z-index: 200;
    transition: all 0.25s ease;
  }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }

  .modal-backdrop {
    display: none;
    position: fixed;
    inset: 0;
    z-index: 150;
    padding: 20px;
    background: rgba(7, 13, 26, 0.6);
    backdrop-filter: blur(6px);
    align-items: center;
    justify-content: center;
  }
  .modal-backdrop.open { display: flex; }
  .modal {
    width: min(460px, 100%);
    padding: 28px;
    background: #fff;
    border-radius: 20px;
    box-shadow: 0 40px 100px rgba(0, 0, 0, 0.35);
    position: relative;
    animation: modalIn 0.2s ease;
  }
  @keyframes modalIn {
    from { opacity: 0; transform: scale(0.96); }
    to { opacity: 1; transform: scale(1); }
  }
  .modal h3 {
    font-size: 1.35rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--ink);
    margin: 0 30px 8px 0;
  }
  .modal > p {
    font-size: 0.9rem;
    color: var(--muted);
    line-height: 1.6;
    margin: 0 0 20px;
  }
  .modal-close {
    position: absolute;
    top: 16px;
    right: 16px;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: #fff;
    color: var(--ink);
    font-size: 1.2rem;
    line-height: 1;
    display: grid;
    place-items: center;
  }
  .modal-close:hover { background: var(--bg-soft); }
  .modal label {
    display: block;
    font-size: 0.8rem;
    font-weight: 650;
    color: var(--ink-2);
    margin: 14px 0 6px;
  }
  .modal input, .modal select {
    width: 100%;
    height: 44px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    font-size: 0.9rem;
    color: var(--ink);
    background: #fff;
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .modal input:focus, .modal select:focus {
    border-color: var(--primary-hi);
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  }
  .modal .btn-block { margin-top: 20px; }
  .demo-note {
    margin-top: 14px;
    font-size: 0.75rem;
    color: var(--muted);
    text-align: center;
  }

  /* =========================================================
     ACCESSIBILITY
     ========================================================= */
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      transition-duration: 0.01ms !important;
    }
  }
`;