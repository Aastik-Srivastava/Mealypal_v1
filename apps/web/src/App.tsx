import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';

import ProtectedRoute from '@/components/shared/ProtectedRoute';
import AppLayout from '@/components/layout/AppLayout';
import useAuthStore from '@/stores/authStore';
import { useFeatureFlagStore } from '@/stores/featureFlagStore';
import { useOrgStore } from '@/stores/orgStore';

/* ----------------------------------------------------------------------------
 * Role access. ProtectedRoute already handles auth + onboarding + loading, so
 * the only thing layered on here is role-based routing.
 * -------------------------------------------------------------------------- */
type Role = 'admin' | 'member';

function useRole(): Role | undefined {
  return useOrgStore((s) => s.activeRole) ?? undefined;
}

/* ------------------------------- Lazy pages ------------------------------- */
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const SignupPage = lazy(() => import('@/pages/auth/SignupPage'));
const OnboardingPage = lazy(() => import('@/pages/auth/OnboardingPage'));
const CreateOrgPage = lazy(() => import('@/pages/auth/CreateOrgPage'));

const TodayMenuPage = lazy(() => import('@/pages/member/TodayMenuPage'));
const ProgressPage = lazy(() => import('@/pages/member/ProgressPage'));
const GoalsPage = lazy(() => import('@/pages/member/GoalsPage'));
const MemberHelpPage = lazy(() => import('@/pages/member/HelpPage'));

const DashboardPage = lazy(() => import('@/pages/admin/DashboardPage'));
const MenuBuilderPage = lazy(() => import('@/pages/admin/Menubuilderpage'));
const SmartMenuUploadPage = lazy(() => import('@/pages/admin/SmartMenuUploadPage'));
const MembersPage = lazy(() => import('@/pages/admin/MembersPage'));
const AnalyticsPage = lazy(() => import('@/pages/admin/AnalyticsPage'));
const MessAnalyticsPage = lazy(() => import('@/pages/admin/MessAnalyticsPage'));
const AuditLogPage = lazy(() => import('@/pages/admin/AuditLogPage'));
const AdminHelpPage = lazy(() => import('@/pages/admin/HelpPage'));

/* -------------------------------- Helpers -------------------------------- */
function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9F6]">
      <svg className="h-8 w-8 animate-spin text-[#4CAF6A]" viewBox="0 0 24 24" fill="none" aria-label="Loading">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
      </svg>
    </div>
  );
}

/** Auth pages bounce to /dashboard once logged in + onboarded. */
function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const initialized = useAuthStore((s) => s.initialized);
  const onboardingStatus = useAuthStore((s) => s.profile?.onboarding_status);
  if (!initialized) return <FullPageSpinner />;
  if (user) {
    return (
      <Navigate
        to={onboardingStatus === 'completed' ? '/dashboard' : '/onboarding'}
        replace
      />
    );
  }
  return <>{children}</>;
}

function OnboardingGate({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const initialized = useAuthStore((s) => s.initialized);

  if (!initialized) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (profile?.onboarding_status === 'completed') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/** Sends /dashboard to the right home for the user's role. */
function RoleHome() {
  const role = useRole();
  const isOrgLoading = useOrgStore((s) => s.isLoading);

  if (isOrgLoading) return null;
  if (role === 'admin') return <Navigate to="/admin" replace />;
  if (role === 'member') return <Navigate to="/member/today" replace />;
  return <Navigate to="/onboarding" replace />;
}

/** Restricts a nested route group to a role; others go to their own home. */
function RoleGate({ allow }: { allow: Role }) {
  const role = useRole();

  if (role !== allow) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

/* ---------------------------------- App ---------------------------------- */
function App() {
  const initialize = useAuthStore((state) => state.initialize);
  const dispose = useAuthStore((state) => state.dispose);
  const userId = useAuthStore((state) => state.user?.id);
  const isAuthInitialized = useAuthStore((state) => state.initialized);
  const activeOrgId = useOrgStore((state) => state.activeOrg?.id);
  const isOrgLoading = useOrgStore((state) => state.isLoading);
  const loadFeatureFlags = useFeatureFlagStore((state) => state.loadFeatureFlags);
  const clearFeatureFlags = useFeatureFlagStore((state) => state.clearFeatureFlags);

  useEffect(() => {
    void initialize();
    return dispose;
  }, [initialize, dispose]);

  useEffect(() => {
    if (!isAuthInitialized || isOrgLoading) {
      return;
    }

    if (!userId || !activeOrgId) {
      clearFeatureFlags();
      return;
    }

    void loadFeatureFlags(userId, activeOrgId);
  }, [
    userId,
    isAuthInitialized,
    activeOrgId,
    isOrgLoading,
    clearFeatureFlags,
    loadFeatureFlags,
  ]);

  return (
    <BrowserRouter>
      <Suspense fallback={<div className="p-6 text-center text-sm text-[#667066]">Loading page…</div>}>
        <Routes>
          {/* Public auth */}
          <Route path="/login" element={<RedirectIfAuthed><LoginPage /></RedirectIfAuthed>} />
          <Route path="/signup" element={<RedirectIfAuthed><SignupPage /></RedirectIfAuthed>} />

          {/* Logged in but pre-onboarding (left outside ProtectedRoute to avoid a
              redirect loop, since ProtectedRoute sends incomplete users here). */}
          <Route path="/onboarding" element={<OnboardingGate><OnboardingPage /></OnboardingGate>} />
          <Route path="/create-org" element={<OnboardingGate><CreateOrgPage /></OnboardingGate>} />

          {/* Root + dashboard */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<ProtectedRoute><RoleHome /></ProtectedRoute>} />

          {/* Authenticated app shell (ProtectedRoute = auth + onboarding gate) */}
          <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
            {/* Member */}
            <Route element={<RoleGate allow="member" />}>
              <Route path="/member/today" element={<TodayMenuPage />} />
              <Route path="/member/progress" element={<ProgressPage />} />
              <Route path="/member/goals" element={<GoalsPage />} />
              <Route path="/member/help" element={<MemberHelpPage />} />
            </Route>

            {/* Admin */}
            <Route element={<RoleGate allow="admin" />}>
              <Route path="/admin" element={<DashboardPage />} />
              <Route path="/admin/menu" element={<MenuBuilderPage />} />
              <Route path="/admin/smart-menu-upload" element={<SmartMenuUploadPage />} />
              <Route path="/admin/members" element={<MembersPage />} />
              <Route path="/admin/analytics" element={<AnalyticsPage />} />
              <Route path="/admin/mess-analytics" element={<MessAnalyticsPage />} />
              <Route path="/admin/audit-log" element={<AuditLogPage />} />
              <Route path="/admin/help" element={<AdminHelpPage />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
