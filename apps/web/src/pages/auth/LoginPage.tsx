import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const successMessage = (location.state as { message?: string } | null)?.message;
  const { session, signIn, isLoading, error, clearError } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (session) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();
    await signIn(email, password);

    if (!useAuthStore.getState().error) {
      navigate('/dashboard', { replace: true });
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F9F6] px-4 py-10 text-[#1A1A1A]">
      <section className="w-full max-w-[440px] rounded-[20px] border border-[#E8EDE8] bg-white p-10 shadow-[0_24px_70px_rgba(28,58,42,0.12)]">
        <div className="mb-8 text-center">
          <p className="mx-auto inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[#1C3A2A]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EAF4EC] text-sm text-[#3A7D52]">
              M
            </span>
            Mealy<span className="text-[#4CAF6A]">pal</span>
          </p>
          <h1 className="mt-6 text-3xl font-bold text-[#1C3A2A]">Sign in</h1>
          <p className="mt-2 text-sm leading-6 text-[#555555]">
            Access your institution nutrition dashboard.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          {successMessage ? (
            <div className="rounded-[10px] border border-[#4CAF6A]/30 bg-[#EAF4EC] px-3 py-2 text-sm text-[#3A7D52]">
              {successMessage}
            </div>
          ) : null}

          <label className="block">
            <span className="text-sm font-semibold text-[#1C3A2A]">Email</span>
            <input
              className="mt-2 w-full rounded-[10px] border border-[#D0D9D0] bg-white px-4 py-3 text-[15px] text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-[#1C3A2A]">Password</span>
            <input
              className="mt-2 w-full rounded-[10px] border border-[#D0D9D0] bg-white px-4 py-3 text-[15px] text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>

          {error ? (
            <div className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}

          <button
            className="w-full rounded-full bg-[#2D5A3D] px-7 py-3 text-[15px] font-semibold text-white transition hover:bg-[#376A49] disabled:cursor-not-allowed disabled:opacity-70"
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#555555]">
          New to MealyPAL?{' '}
          <Link className="font-semibold text-[#3A7D52] hover:text-[#2D5A3D]" to="/signup">
            Create an account
          </Link>
        </p>
      </section>
    </main>
  );
}

export default LoginPage;
