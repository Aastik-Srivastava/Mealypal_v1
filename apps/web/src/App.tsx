import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import ProtectedRoute from '@/components/shared/ProtectedRoute';
import LoginPage from '@/pages/auth/LoginPage';
import SignupPage from '@/pages/auth/SignupPage';
import useAuthStore from '@/stores/authStore';

const PlaceholderPage = ({ title }: { title: string }) => (
  <main className="flex min-h-screen items-center justify-center bg-slate-900 p-6 text-white">
    <div className="rounded-lg border border-slate-700 bg-slate-800 px-8 py-6 text-xl font-semibold">
      {title}
    </div>
  </main>
);

function App() {
  const initialize = useAuthStore((state) => state.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/onboarding" element={<PlaceholderPage title="Onboarding coming soon" />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <PlaceholderPage title="Dashboard" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/*"
          element={
            <ProtectedRoute>
              <PlaceholderPage title="Admin area" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/member/*"
          element={
            <ProtectedRoute>
              <PlaceholderPage title="Member area" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/superadmin/*"
          element={
            <ProtectedRoute>
              <PlaceholderPage title="Superadmin area" />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
