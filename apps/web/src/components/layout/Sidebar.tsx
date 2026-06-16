import { Link, useLocation, useNavigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import OrgSwitcher from '@/components/layout/OrgSwitcher';

interface SidebarProps {
  /** Called after a nav item is tapped (used to close the mobile drawer). */
  onNavigate?: () => void;
}

type NavItem = { to: string; label: string };

const MEMBER_NAV: NavItem[] = [
  { to: '/member/today', label: "Today's Menu" },
  { to: '/member/progress', label: 'Progress' },
  { to: '/member/goals', label: 'Goals' },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard' },
  { to: '/admin/menu', label: 'Menu Builder' },
  { to: '/admin/meal-types', label: 'Meal Types' },
  { to: '/admin/members', label: 'Members' },
  { to: '/admin/analytics', label: 'Analytics' },
  { to: '/admin/audit-log', label: 'Audit Log' },
];

export default function Sidebar({ onNavigate }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const profile = useAuthStore((s) => s.profile);
  const role = useOrgStore((s) => s.activeRole);
  const isSuper = useAuthStore((s) => s.isSuperAdmin);

  const nav = role === 'admin' ? ADMIN_NAV : MEMBER_NAV;
  const roleLabel = isSuper ? 'Super Admin' : role === 'admin' ? 'Admin' : 'Member';

  function isActive(to: string): boolean {
    if (to === '/admin') return location.pathname === '/admin';
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  }

  async function handleSignOut() {
    await useAuthStore.getState().signOut();
    navigate('/login');
  }

  return (
    <aside className="flex h-full w-64 flex-col border-r border-slate-800 bg-slate-900">
      {/* Brand */}
      <div className="px-5 py-4">
        <span className="text-lg font-bold tracking-tight text-white">
          Mealy<span className="text-green-500">PAL</span>
        </span>
      </div>

      {/* Org switcher */}
      <div className="px-3">
        <OrgSwitcher />
      </div>

      {/* Nav */}
      <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
        {nav.map((item) => {
          const active = isActive(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                active
                  ? 'bg-slate-700 font-medium text-white'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-green-500' : 'bg-transparent'}`}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {isSuper ? (
        <div className="px-3 pb-3">
          <Link
            to="/superadmin/foods"
            onClick={onNavigate}
            className={`block rounded-md px-3 py-1.5 text-xs font-medium transition ${
              location.pathname.startsWith('/superadmin')
                ? 'bg-amber-500/10 text-amber-300'
                : 'text-slate-500 hover:bg-slate-800 hover:text-amber-300'
            }`}
          >
            Super Admin
          </Link>
        </div>
      ) : null}

      {/* User + sign out */}
      <div className="border-t border-slate-800 p-3">
        <div className="mb-2 px-2">
          <p className="truncate text-sm font-medium text-white">{profile?.full_name ?? 'User'}</p>
          <p className="text-xs text-slate-500">{roleLabel}</p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
        >
          Sign Out
        </button>
      </div>
    </aside>
  );
}
