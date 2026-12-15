import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { secureFetch } from './auth/authApi';
import SessionTimeoutSettings from './components/SessionTimeoutSettings';
import FeedbackWidget from './components/FeedbackWidget';
import DashboardTour from './components/DashboardTour';

const HEARTBEAT_INTERVAL_MS = 60 * 1000;
const ACTIVITY_STORAGE_KEY = 'someshakakuma_last_activity';
const ALLOWED_IDLE_TIMEOUTS = [10, 15, 30];
const IDLE_TIMEOUT_EXEMPT_ROLES = new Set(['student', 'individual']);

const getIdleTimeoutMs = () => {
  try {
    const user = JSON.parse(localStorage.getItem('user_data') || '{}');
    const minutes = Number(user.sessionIdleTimeoutMinutes);
    return (ALLOWED_IDLE_TIMEOUTS.includes(minutes) ? minutes : 30) * 60 * 1000;
  } catch {
    return 30 * 60 * 1000;
  }
};

const IdleSessionGuard = ({ children, role }) => {
  const idleTimeoutEnabled = !IDLE_TIMEOUT_EXEMPT_ROLES.has(role);
  const lastActivityAt = useRef(0);
  const lastHeartbeatAt = useRef(0);

  useEffect(() => {
    let expired = false;
    lastActivityAt.current = Date.now();
    localStorage.setItem(ACTIVITY_STORAGE_KEY, String(lastActivityAt.current));
    let lastPointerActivityAt = 0;
    const markActivity = () => {
      const now = Date.now();
      if (now - lastPointerActivityAt >= 1000) {
        lastActivityAt.current = now;
        lastPointerActivityAt = now;
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
      }
    };

    const expireSession = () => {
      if (expired) return;
      expired = true;
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user_data');
      localStorage.removeItem(ACTIVITY_STORAGE_KEY);
      window.location.replace('/login');
    };

    const sendHeartbeat = async () => {
      const now = Date.now();
      if (now - lastHeartbeatAt.current < HEARTBEAT_INTERVAL_MS) return;
      lastHeartbeatAt.current = now;
      try {
        const response = await secureFetch('/api/auth/activity/heartbeat', { method: 'POST' });
        if (response.status === 401) expireSession();
        else if (!response.ok) console.error('Session activity heartbeat failed.', response.status);
      } catch (error) {
        console.error('Session activity heartbeat failed.', error);
      }
    };

    const handleActivity = () => {
      if (expired) return;
      markActivity();
    };
    const handleStorage = (event) => {
      if (event.key === 'user_data') return;
      if (event.key !== ACTIVITY_STORAGE_KEY || !event.newValue) return;
      const timestamp = Number(event.newValue);
      if (Number.isFinite(timestamp) && timestamp > lastActivityAt.current) {
        lastActivityAt.current = timestamp;
      }
    };

    const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, handleActivity, { passive: true }));
    window.addEventListener('storage', handleStorage);
    sendHeartbeat();

    const timer = window.setInterval(() => {
      const now = Date.now();
      if (idleTimeoutEnabled && now - lastActivityAt.current >= getIdleTimeoutMs()) {
        expireSession();
        return;
      }
      if (now - lastActivityAt.current < HEARTBEAT_INTERVAL_MS) sendHeartbeat();
    }, 15000);

    return () => {
      window.clearInterval(timer);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, handleActivity));
      window.removeEventListener('storage', handleStorage);
    };
  }, [idleTimeoutEnabled]);

  return (
    <>
      {children}
      <FeedbackWidget />
      <DashboardTour />
      {idleTimeoutEnabled && <SessionTimeoutSettings />}
    </>
  );
};

// =========================================================
// PUBLIC PAGES
// =========================================================
import LandingPage from './pages/LandingPage';
import PurchasePlan from './pages/PurchasePlan';
import Donate from './pages/Donate';
import AcceptInvite from './pages/AcceptInvite';

// =========================================================
// AUTH PAGES
// =========================================================
import Login from './auth/Login';
import Register from './auth/Register';
import OtpVerification from './auth/OtpVerification';
import ForgotPassword from './auth/ForgotPassword';

// =========================================================
// DASHBOARDS
// =========================================================
import StudentDashboard from './pages/Students/Dashboard';
import InstructorDashboard from './pages/Instructors/Dashboard';
import LibraryDashboard from './pages/Library/Dashboard';
import FinanceDashboard from './pages/Finances/Dashboard';
import AcademicDashboard from './pages/Academics/Dashboard';
import SchAdminDashboard from './pages/Sch-admin/Dashboard';
import OrgAdminDashboard from './pages/Org-admin/Dashboard';
import SystemAdminDashboard from './pages/System-admin/Dashboard';
import IndividualDashboard from './pages/Individuals/IndividualDashboard';
import VerifyCertificate from './pages/Individuals/VerifyCertificate';

// =========================================================
// ROLE → DASHBOARD PATH MAP
// =========================================================
const ROLE_DASHBOARD_MAP = {
  'student':      '/student/dashboard',
  'individual':   '/individual/dashboard',
  'instructor':   '/instructor/dashboard',
  'tutor':        '/instructor/dashboard',      // legacy
  'librarian':    '/library/dashboard',
  'finance':      '/finance/dashboard',
  'academic':     '/academic/dashboard',
  'sch-admin':    '/sch-admin/dashboard',
  'org-admin':    '/admin/dashboard',
  'admin':        '/admin/dashboard',           // legacy
  'system-admin': '/system-admin/dashboard',
};

// =========================================================
// PROTECTED ROUTE
// =========================================================
const ProtectedRoute = ({ children, allowedRoles }) => {
  const [user] = useState(() => {
    const stored = localStorage.getItem('user_data');
    const token = localStorage.getItem('auth_token');

    if (!stored || !token) return null;
    try {
      const parsed = JSON.parse(stored);
      return parsed && parsed.role ? parsed : null;
    } catch {
      localStorage.removeItem('user_data');
      localStorage.removeItem('auth_token');
      return null;
    }
  });

  // Not logged in → login
  if (!user) return <Navigate to="/login" replace />;

  // Wrong role → send to their own dashboard
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback = ROLE_DASHBOARD_MAP[user.role] || '/login';
    return <Navigate to={fallback} replace />;
  }

  return <IdleSessionGuard role={user.role}>{children}</IdleSessionGuard>;
};

// =========================================================
// MAIN APP ROUTER
// =========================================================
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* ================= PUBLIC ================= */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/purchase" element={<PurchasePlan />} />
        <Route path="/donate" element={<Donate />} />
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/otp-verification" element={<OtpVerification />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify/:code" element={<VerifyCertificate />} />

        {/* ================= DASHBOARDS ================= */}

        {/* Student */}
        <Route
          path="/student/dashboard"
          element={
            <ProtectedRoute allowedRoles={['student']}>
              <StudentDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/individual/dashboard"
          element={
            <ProtectedRoute allowedRoles={['individual']}>
              <IndividualDashboard />
            </ProtectedRoute>
          }
        />

        {/* Instructor / Tutor */}
        <Route
          path="/instructor/dashboard"
          element={
            <ProtectedRoute allowedRoles={['instructor', 'tutor']}>
              <InstructorDashboard />
            </ProtectedRoute>
          }
        />

        {/* Librarian */}
        <Route
          path="/library/dashboard"
          element={
            <ProtectedRoute allowedRoles={['librarian', 'system-admin']}>
              <LibraryDashboard />
            </ProtectedRoute>
          }
        />

        {/* Finance */}
        <Route
          path="/finance/dashboard"
          element={
            <ProtectedRoute allowedRoles={['finance', 'system-admin']}>
              <FinanceDashboard />
            </ProtectedRoute>
          }
        />

        {/* Academic */}
        <Route
          path="/academic/dashboard"
          element={
            <ProtectedRoute allowedRoles={['academic', 'system-admin']}>
              <AcademicDashboard />
            </ProtectedRoute>
          }
        />

        {/* School Admin */}
        <Route
          path="/sch-admin/dashboard"
          element={
            <ProtectedRoute allowedRoles={['sch-admin', 'system-admin']}>
              <SchAdminDashboard />
            </ProtectedRoute>
          }
        />

        {/* Organization Admin (+ legacy admin) */}
        <Route
          path="/admin/dashboard"
          element={
            <ProtectedRoute allowedRoles={['org-admin', 'admin']}>
              <OrgAdminDashboard />
            </ProtectedRoute>
          }
        />

        {/* System Admin */}
        <Route
          path="/system-admin/dashboard"
          element={
            <ProtectedRoute allowedRoles={['system-admin']}>
              <SystemAdminDashboard />
            </ProtectedRoute>
          }
        />

        {/* Legacy Fallback — anything not matched goes to landing */}
        <Route path="/dashboard" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}