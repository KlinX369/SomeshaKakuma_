import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { secureFetch } from '../auth/authApi';
import useDashboardNavigationContainer from '../hooks/useDashboardNavigationContainer';

const navigationSelector = 'aside nav a, aside nav button, aside [data-tour-nav]';

const navigationDescriptions = {
  overview: 'Start here for a summary of activity and the main items available in your workspace.',
  dashboard: 'Start here for a summary of activity and the main items available in your workspace.',
  'networks & schools': 'View and manage the institutions and organizations available to your system administrator account.',
  'online courses': 'Create and manage the public online courses, lessons, and assignments on the platform.',
  'plans & payments': 'Review platform plans, payment activity, and administrator approvals.',
  'feedback reports': 'Review feedback submitted by users and track its resolution.',
  'tenant licenses': 'Review institution and organization license status and access periods.',
  'platform finance': 'Review platform transactions, donations, and withdrawals.',
  'user management': 'Find user accounts and manage the account actions available to your role.',
  'security audit': 'Review security-related account and session activity.',
  schools: 'View and manage schools linked to your organization.',
  performance: 'Review recorded exam performance across the schools linked to your organization.',
  finance: 'Review the financial summaries and transactions available to your workspace.',
  announcements: 'Read or publish updates for the audiences available to your role.',
  settings: 'Review and update settings available for your workspace or account.',
  'my classes': 'Open your assigned classes and their learning, assessment, and attendance information.',
  'grading & assessments': 'Review assessments and grade work submitted by your learners.',
  'assignments & grading': 'Create or review assignments and assess learner submissions.',
  attendance: 'Record or review attendance for the classes available to your account.',
  'learning materials': 'Organize and share learning resources with your classes.',
  communications: 'Open messages and discussions available to your account.',
  'communications & safeguarding': 'Open communications and the safeguarding tools enabled for your account.',
  'my profile': 'Review your account details and profile settings.',
  transactions: 'Review recorded income and payment transactions.',
  expenses: 'Record and review school expenses.',
  payroll: 'Review payroll records and their approval or payment status.',
  invoices: 'Create or review fee invoices and their payment status.',
  'exams & grading': 'Manage exams and review or enter learner results.',
  rankings: 'Review rankings calculated from recorded assessment results.',
  curriculum: 'Review and manage curriculum topics and learning plans.',
  'grading scale': 'Configure the grading scale used to interpret assessment results.',
  academics: 'Manage academic structures such as classes, streams, subjects, and staff assignments.',
  'exam matrix': 'Review exam results across the available classes, streams, and subjects.',
  'finance & fees': 'Manage fee structures, invoices, transactions, and related school finance records.',
  library: 'Browse the library tools available to your role, including the catalog and borrowing workflows.',
  templates: 'Manage reusable templates for school documents and reports.',
  reports: 'Generate or review reports based on the records available to your role.',
  'document verification': 'Issue and review signed school documents that can be checked using a verification code.',
  'session timer': 'Choose how long the account can stay inactive before signing out.',
  'safeguarding & chat': 'Open school communications and safeguarding workflows available to your account.',
  'school settings': 'Manage the school profile and school-wide configuration.',
  'course catalog': 'Browse available online courses and their published details.',
  'my learning': 'Continue enrolled courses and review your learning progress.',
  grading: 'Review grades and assessment results for your courses.',
  'ask ai': 'Open the AI study assistant for supported course questions.',
  certificates: 'Review certificates issued for completed courses.',
  catalog: 'Search and manage the library collection.',
  members: 'Review library members and their borrowing activity.',
  reservations: 'Review and manage book reservations.',
  analytics: 'Review library collection and borrowing activity summaries.',
  'new arrivals': 'Review recently added books in the library collection.',
  'overdue returns': 'Find borrowings that have passed their return date.',
  support: 'Open the support options available in the library workspace.',
  'discussions & messages': 'Read class discussions and messages available to your account.',
  'fees & payment': 'Review fee balances and available payment information.',
  grades: 'Review recorded grades and assessment results.',
  'ai assistant': 'Open the AI study assistant and its supported learning tools.',
  materials: 'Open learning materials shared with your classes.',
  assignments: 'Review assigned work, due dates, and submission status.',
  calendar: 'Review upcoming academic dates and scheduled activities.',
  'virtual labs': 'Open the interactive virtual lab activities available to you.',
  profile: 'Review your account information and profile settings.',
};

function getNavigationSteps() {
  return [...document.querySelectorAll(navigationSelector)]
    .filter((element, index, elements) => elements.indexOf(element) === index)
    .filter((element) => !element.disabled && !element.hasAttribute('data-tour-ignore') && element.textContent.trim())
    .map((element) => {
      const label = element.textContent.replace(/\s+/g, ' ').trim();
      const key = label.toLowerCase();
      return {
        element,
        label,
        description: navigationDescriptions[key]
          || `Open ${label} to review and use the records and tools available to your account.`,
      };
    });
}

function isSidebarVisible(element) {
  const sidebar = element?.closest('aside');
  if (!sidebar) return true;
  const rect = sidebar.getBoundingClientRect();
  const style = window.getComputedStyle(sidebar);
  return style.display !== 'none'
    && style.visibility !== 'hidden'
    && rect.right > 0
    && rect.left < window.innerWidth;
}

async function readJson(response) {
  return response.json().catch(() => ({}));
}

export default function DashboardTour() {
  const navigationContainer = useDashboardNavigationContainer();
  const [steps, setSteps] = useState([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [highlight, setHighlight] = useState(null);
  const [message, setMessage] = useState('');
  const tourCardRef = useRef(null);
  const launcherRef = useRef(null);
  const automaticStartRequestedRef = useRef(false);

  const startTour = useCallback(async (options = {}) => {
    const navigationSteps = getNavigationSteps();
    if (!navigationSteps.length) {
      setMessage('The dashboard navigation is still loading. Try Show me around again in a moment.');
      return;
    }

    if (options.automatic) {
      try {
        const response = await secureFetch('/api/auth/dashboard-tour/start', { method: 'POST' });
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.message || 'Could not save your tour preference.');
        if (!data.started) return;
      } catch (error) {
        console.error('[DASHBOARD TOUR START ERROR]', error);
        setMessage(error.message || 'Could not save your tour preference. You can start the tour manually.');
        return;
      }
    }

    if (!isSidebarVisible(navigationSteps[0].element)) {
      document.querySelector('[data-tour-menu-toggle]')?.click();
    }

    setHighlight(null);
    window.requestAnimationFrame(() => {
      const refreshedSteps = getNavigationSteps();
      setSteps(refreshedSteps.length ? refreshedSteps : navigationSteps);
      setStepIndex(0);
      setIsOpen(true);
      setMessage('');
    });
  }, []);

  const finishTour = useCallback(async (skipped = false) => {
    setIsOpen(false);
    setHighlight(null);
    try {
      const response = await secureFetch('/api/auth/dashboard-tour/complete', { method: 'POST' });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.message || 'Could not save your tour preference.');
      setMessage(skipped
        ? 'Tour skipped. You can replay it any time with Show me around.'
        : 'Tour completed. You can replay it any time with Show me around.');
    } catch {
      setMessage('Your tour preference could not be saved, so the tour may appear again next time you sign in.');
    } finally {
      launcherRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    let active = true;
    let observer;
    let navigationTimeout;

    const waitForNavigation = (userId) => {
      if (!active) return;
      if (getNavigationSteps().length) {
        void startTour({ automatic: true, userId });
        return;
      }

      observer = new MutationObserver(() => {
        if (!getNavigationSteps().length) return;
        observer.disconnect();
        window.clearTimeout(navigationTimeout);
        void startTour({ automatic: true, userId });
      });
      observer.observe(document.body, { childList: true, subtree: true });
      navigationTimeout = window.setTimeout(() => {
        observer?.disconnect();
        if (active) setMessage('Your tour is ready from Show me around.');
      }, 15000);
    };

    const loadTourStatus = async () => {
      try {
        const response = await secureFetch('/api/auth/me');
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.message || 'Could not load your tour status.');
        if (
          !active
          || data.user?.dashboardTourSeenAt
          || data.user?.dashboardTourCompletedAt
          || automaticStartRequestedRef.current
        ) return;
        automaticStartRequestedRef.current = true;
        waitForNavigation(data.user?.id);
      } catch (error) {
        if (active) {
          setMessage(error.message || 'Could not check your tour status. You can start the tour manually.');
        }
      }
    };

    void loadTourStatus();
    return () => {
      active = false;
      observer?.disconnect();
      window.clearTimeout(navigationTimeout);
    };
  }, [startTour]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const target = steps[stepIndex]?.element;
    if (!target?.isConnected) return undefined;

    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const updateHighlight = () => {
      const rect = target.getBoundingClientRect();
      setHighlight({
        top: Math.max(4, rect.top - 5),
        left: Math.max(4, rect.left - 5),
        width: Math.min(window.innerWidth - 8, rect.width + 10),
        height: Math.min(window.innerHeight - 8, rect.height + 10),
      });
    };
    updateHighlight();
    const animationFrame = window.requestAnimationFrame(updateHighlight);
    const transitionTimer = window.setTimeout(updateHighlight, 350);
    window.addEventListener('resize', updateHighlight);
    window.addEventListener('scroll', updateHighlight, true);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.clearTimeout(transitionTimer);
      window.removeEventListener('resize', updateHighlight);
      window.removeEventListener('scroll', updateHighlight, true);
    };
  }, [isOpen, stepIndex, steps]);

  useEffect(() => {
    if (!isOpen) return undefined;
    tourCardRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') void finishTour(true);
      if (event.key === 'ArrowRight' && stepIndex < steps.length - 1) {
        setHighlight(null);
        setStepIndex((current) => current + 1);
      }
      if (event.key === 'ArrowLeft' && stepIndex > 0) {
        setHighlight(null);
        setStepIndex((current) => current - 1);
      }
      if (event.key === 'Tab') {
        const focusable = tourCardRef.current?.querySelectorAll('button:not(:disabled)') || [];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === tourCardRef.current)) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [finishTour, isOpen, stepIndex, steps.length]);

  const currentStep = steps[stepIndex];

  return (
    <>
      {navigationContainer && createPortal(
        <div className="dashboard-tour-nav-tools">
          <button
            ref={launcherRef}
            type="button"
            className="dashboard-tour-launcher"
            onClick={startTour}
            aria-label="Show me around the dashboard"
            data-tour-ignore
          >
            <span aria-hidden="true">?</span> Show me around
          </button>
          {message && !isOpen && <div className="dashboard-tour-status" role="status">{message}</div>}
        </div>,
        navigationContainer
      )}
      {isOpen && currentStep && (
        <div className="dashboard-tour-layer">
          {highlight && <div className="dashboard-tour-highlight" style={highlight} aria-hidden="true" />}
          <section
            ref={tourCardRef}
            className="dashboard-tour-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-tour-title"
            tabIndex={-1}
          >
            <div className="dashboard-tour-card-top">
              <span>SHOW ME AROUND</span>
              <button type="button" onClick={() => void finishTour(true)} aria-label="Close tour">×</button>
            </div>
            <div className="dashboard-tour-progress" aria-live="polite">
              Step {stepIndex + 1} of {steps.length}
            </div>
            <h2 id="dashboard-tour-title">{currentStep.label}</h2>
            <p>{currentStep.description}</p>
            <p className="dashboard-tour-hint">This tour introduces your dashboard sections. Use the highlighted navigation item to find each area again later.</p>
            <div className="dashboard-tour-actions">
              <button type="button" className="dashboard-tour-skip" onClick={() => void finishTour(true)}>
                Skip tour
              </button>
              <div>
                <button
                  type="button"
                  className="dashboard-tour-secondary"
                  onClick={() => {
                    setHighlight(null);
                    setStepIndex((current) => Math.max(0, current - 1));
                  }}
                  disabled={stepIndex === 0}
                >
                  Previous
                </button>
                {stepIndex === steps.length - 1 ? (
                  <button type="button" className="dashboard-tour-primary" onClick={() => void finishTour()}>
                    Finish
                  </button>
                ) : (
                  <button
                    type="button"
                    className="dashboard-tour-primary"
                    onClick={() => {
                      setHighlight(null);
                      setStepIndex((current) => Math.min(steps.length - 1, current + 1));
                    }}
                  >
                    Next
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      <style>{`
        .dashboard-tour-launcher {
          position: static; z-index: auto; width: 100%; min-height: 40px;
          display: flex; align-items: center; justify-content: flex-start; gap: 10px;
          padding: 0 12px; border: 0; border-radius: 10px; color: inherit;
          background: transparent; box-shadow: none; font: 700 13px/1 system-ui, sans-serif;
          text-align: left; cursor: pointer;
        }
        .dashboard-tour-nav-tools { width: 100%; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgb(148 163 184 / 22%); box-sizing: border-box; }
        .dashboard-tour-launcher:hover { background: rgb(148 163 184 / 14%); }
        .dashboard-tour-launcher span {
          display: grid; width: 20px; height: 20px; place-items: center;
          flex: 0 0 20px; border-radius: 50%; color: #145b43; background: #d7f17b; font-size: 14px;
        }
        .dashboard-tour-status {
          max-width: 100%; margin-top: 8px; padding: 9px 10px;
          border: 1px solid #cfe0d3; border-radius: 9px; color: #173a2d;
          background: #fff; font-size: 12px; line-height: 1.4;
        }
        .dashboard-tour-layer { position: fixed; z-index: 10000; inset: 0; }
        .dashboard-tour-highlight {
          position: fixed; z-index: 1; pointer-events: none; border: 3px solid #d7f17b;
          border-radius: 10px; box-shadow: 0 0 0 100vmax rgb(4 13 9 / 74%);
          transition: top .2s ease, left .2s ease, width .2s ease, height .2s ease;
        }
        .dashboard-tour-card {
          position: fixed; z-index: 2; left: 50%; bottom: max(18px, env(safe-area-inset-bottom));
          width: min(470px, calc(100vw - 28px)); padding: 20px;
          transform: translateX(-50%); border: 1px solid #dfe9e2; border-radius: 16px;
          color: #17231e; background: #fff; box-shadow: 0 18px 60px #0005;
          font-family: system-ui, sans-serif; outline: none;
        }
        .dashboard-tour-card-top, .dashboard-tour-actions, .dashboard-tour-actions > div {
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
        }
        .dashboard-tour-card-top > span { color: #47715e; font-size: 11px; font-weight: 800; letter-spacing: .12em; }
        .dashboard-tour-card-top button {
          width: 32px; height: 32px; border: 0; border-radius: 8px; color: #42584d;
          background: #f0f5f1; font-size: 22px; line-height: 1; cursor: pointer;
        }
        .dashboard-tour-progress { margin-top: 12px; color: #617369; font-size: 12px; font-weight: 700; }
        .dashboard-tour-card h2 { margin: 4px 0 7px; color: #143d2f; font-size: 21px; line-height: 1.25; }
        .dashboard-tour-card p { margin: 0; font-size: 14px; line-height: 1.5; }
        .dashboard-tour-card .dashboard-tour-hint { margin-top: 9px; color: #607066; font-size: 12px; }
        .dashboard-tour-actions { margin-top: 18px; }
        .dashboard-tour-actions button {
          min-height: 38px; padding: 0 12px; border-radius: 9px;
          font: 700 13px/1 system-ui, sans-serif; cursor: pointer;
        }
        .dashboard-tour-skip, .dashboard-tour-secondary { border: 1px solid #d4dfd7; color: #284638; background: #fff; }
        .dashboard-tour-primary { border: 1px solid #145b43; color: #fff; background: #145b43; }
        .dashboard-tour-actions button:disabled { opacity: .48; cursor: not-allowed; }
        .dashboard-tour-actions button:focus-visible, .dashboard-tour-card-top button:focus-visible,
        .dashboard-tour-launcher:focus-visible { outline: 3px solid #d7a33b; outline-offset: 2px; }
        @media (max-width: 520px) {
          .dashboard-tour-card { padding: 16px; }
          .dashboard-tour-card h2 { font-size: 18px; }
          .dashboard-tour-card p { font-size: 13px; }
        }
      `}</style>
    </>
  );
}
