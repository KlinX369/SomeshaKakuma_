import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// =========================================================
// PUBLIC PAGES
// =========================================================
import LandingPage from './pages/LandingPage';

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

// =========================================================
// ROLE → DASHBOARD PATH MAP
// =========================================================
const ROLE_DASHBOARD_MAP = {
  'student':      '/student/dashboard',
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
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('user_data');
    const token = localStorage.getItem('auth_token');

    if (stored && token) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.role) setUser(parsed);
      } catch (_) {
        localStorage.removeItem('user_data');
        localStorage.removeItem('auth_token');
      }
    }
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  // Not logged in → login
  if (!user) return <Navigate to="/login" replace />;

  // Wrong role → send to their own dashboard
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback = ROLE_DASHBOARD_MAP[user.role] || '/login';
    return <Navigate to={fallback} replace />;
  }

  return children;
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
        <Route path="/otp-verification" element={<OtpVerification />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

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