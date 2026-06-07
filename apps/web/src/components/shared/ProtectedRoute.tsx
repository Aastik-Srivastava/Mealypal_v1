import { Navigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';

type ProtectedRouteProps = {
  children: React.ReactNode;
};

function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { session, profile, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-900 text-white">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-green-500" />
      </main>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (profile?.onboarding_status !== 'completed') {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export default ProtectedRoute;
