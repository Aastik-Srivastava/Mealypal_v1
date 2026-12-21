import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';

import ProtectedRoute from '@/components/shared/ProtectedRoute';
import AppLayout from '@/components/layout/AppLayout';
import useAuthStore from '@/stores/authStore';
import { useFeatureFlagStore } from '@/stores/featureFlagStore';
import { useOrgStore } from '@/stores/orgStore';

/* ----------------------------------------------------------------------------
 * Role access. ProtectedRoute already handles auth + onboarding + loading, so
 * the only thing layered on here is role-based routing. These two reads are the
 * sole store assumptions — adjust if your orgStore/super-admin differ.
 * -------------------------------------------------------------------------- */
type Role = 'admin' | 'member';

function useRole(): Role | undefined {
  return useOrgStore((s) => s.activeRole) ?? undefined;
}

function useIsSuperAdmin(): boolean {
  return useAuthStore((s) => s.isSuperAdmin);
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
const MealTypeConfigPage = lazy(() => import('@/pages/admin/MealTypeConfigPage'));
const MembersPage = lazy(() => import('@/pages/admin/MembersPage'));
const AnalyticsPage = lazy(() => import('@/pages/admin/AnalyticsPage'));
const MessAnalyticsPage = lazy(() => import('@/pages/admin/MessAnalyticsPage'));
const AuditLogPage = lazy(() => import('@/pages/admin/AuditLogPage'));
const AdminHelpPage = lazy(() => import('@/pages/admin/HelpPage'));

const OverviewPage = lazy(() => import('@/pages/superadmin/OverviewPage'));
const GlobalFoodsPage = lazy(() => import('@/pages/superadmin/GlobalFoodsPage'));
const FoodAliasesPage = lazy(() => import('@/pages/superadmin/FoodAliasesPage'));
const OrganizationsPage = lazy(() => import('@/pages/superadmin/OrganizationsPage'));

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
  const isLoading = useAuthStore((s) => s.isLoading);
  const onboardingStatus = useAuthStore((s) => s.profile?.onboarding_status);
  if (isLoading) return <FullPageSpinner />;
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
  const isLoading = useAuthStore((s) => s.isLoading);

  if (isLoading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (profile?.onboarding_status === 'completed') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/** Sends /dashboard to the right home for the user's role. */
function RoleHome() {
  const role = useRole();
  const isSuper = useIsSuperAdmin();
  const isOrgLoading = useOrgStore((s) => s.isLoading);

  if (isOrgLoading) return <FullPageSpinner />;
  if (isSuper) return <Navigate to="/superadmin/overview" replace />;
  if (role === 'admin') return <Navigate to="/admin" replace />;
  if (role === 'member') return <Navigate to="/member/today" replace />;
  return <Navigate to="/onboarding" replace />;
}

/** Restricts a nested route group to a role; others go to their own home. */
function RoleGate({ allow }: { allow: Role | 'superadmin' }) {
  const role = useRole();
  const isSuper = useIsSuperAdmin();
  const isOrgLoading = useOrgStore((s) => s.isLoading);

  if (isOrgLoading) return <FullPageSpinner />;
  if (allow === 'superadmin') {
    return isSuper ? <Outlet /> : <Navigate to="/dashboard" replace />;
  }
  if (role !== allow) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

/* ---------------------------------- App ---------------------------------- */
function App() {
  const initialize = useAuthStore((state) => state.initialize);
  const user = useAuthStore((state) => state.user);
  const isAuthLoading = useAuthStore((state) => state.isLoading);
  const activeOrg = useOrgStore((state) => state.activeOrg);
  const isOrgLoading = useOrgStore((state) => state.isLoading);
  const loadFeatureFlags = useFeatureFlagStore((state) => state.loadFeatureFlags);
  const clearFeatureFlags = useFeatureFlagStore((state) => state.clearFeatureFlags);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (isAuthLoading || isOrgLoading) {
      return;
    }

    if (!user || !activeOrg) {
      clearFeatureFlags();
      return;
    }

    void loadFeatureFlags(user.id, activeOrg.id);
  }, [
    user?.id,
    activeOrg?.id,
    isAuthLoading,
    isOrgLoading,
    clearFeatureFlags,
    loadFeatureFlags,
  ]);

  return (
    <BrowserRouter>
      <Suspense fallback={<FullPageSpinner />}>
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
              <Route path="/admin/meal-types" element={<MealTypeConfigPage />} />
              <Route path="/admin/members" element={<MembersPage />} />
              <Route path="/admin/analytics" element={<AnalyticsPage />} />
              <Route path="/admin/mess-analytics" element={<MessAnalyticsPage />} />
              <Route path="/admin/audit-log" element={<AuditLogPage />} />
              <Route path="/admin/help" element={<AdminHelpPage />} />
            </Route>

            {/* Super admin */}
            <Route element={<RoleGate allow="superadmin" />}>
              <Route path="/superadmin" element={<Navigate to="/superadmin/overview" replace />} />
              <Route path="/superadmin/overview" element={<OverviewPage />} />
              <Route path="/superadmin/foods" element={<GlobalFoodsPage />} />
              <Route path="/superadmin/aliases" element={<FoodAliasesPage />} />
              <Route path="/superadmin/organizations" element={<OrganizationsPage />} />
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
