import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';

import useAuthStore from '@/stores/authStore';

/**
 * Gates authenticated pages:
 *  - before the first auth bootstrap completes → spinner (prevents a flash of /login)
 *  - not logged in → /login
 *  - logged in but onboarding incomplete → /onboarding
 *
 */
export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const initialized = useAuthStore((s) => s.initialized);

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <svg className="h-8 w-8 animate-spin text-[#4CAF6A]" viewBox="0 0 24 24" fill="none" aria-label="Loading">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
        </svg>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (profile?.onboarding_status !== 'completed') return <Navigate to="/onboarding" replace />;

  return <>{children}</>;
}