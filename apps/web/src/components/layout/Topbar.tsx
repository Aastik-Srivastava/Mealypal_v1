import { useLocation } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';

interface TopbarProps {
  onMenuToggle: () => void;
}

// Longest-prefix match wins, so '/admin/menu' beats '/admin'.
const TITLES: Array<[string, string]> = [
  ['/member/today', "Today's Menu"],
  ['/member/progress', 'Progress'],
  ['/member/goals', 'Goals'],
  ['/admin/menu', 'Menu Builder'],
  ['/admin/meal-types', 'Meal Types'],
  ['/admin/members', 'Members'],
  ['/admin/analytics', 'Analytics'],
  ['/admin/audit-log', 'Audit Log'],
  ['/admin', 'Dashboard'],
  ['/superadmin/foods', 'Global Food Database'],
  ['/superadmin/aliases', 'Food Aliases'],
  ['/superadmin/organizations', 'Organizations'],
];

function titleForPath(pathname: string): string {
  const match = TITLES.filter(([prefix]) => pathname.startsWith(prefix)).sort(
    (a, b) => b[0].length - a[0].length,
  )[0];
  return match ? match[1] : 'MealyPAL';
}

function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + second).toUpperCase();
}

function formatToday(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export default function Topbar({ onMenuToggle }: TopbarProps) {
  const location = useLocation();
  const profile = useAuthStore((s) => s.profile);

  const title = titleForPath(location.pathname);

  return (
    <header className="flex items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3">
      <button
        type="button"
        onClick={onMenuToggle}
        aria-label="Open menu"
        className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 md:hidden"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M3 12h18M3 6h18M3 18h18" />
        </svg>
      </button>

      <h1 className="text-base font-semibold text-white">{title}</h1>

      <div className="ml-auto flex items-center gap-4">
        <span className="hidden text-sm text-slate-400 sm:inline">{formatToday()}</span>
        <div
          className="flex h-9 w-9 items-center justify-center rounded-full bg-green-500/20 text-sm font-semibold text-green-300"
          title={profile?.full_name ?? undefined}
          aria-label={profile?.full_name ?? 'User'}
        >
          {initials(profile?.full_name)}
        </div>
      </div>
    </header>
  );
}