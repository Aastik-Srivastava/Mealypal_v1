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
    <aside className="flex h-full w-64 flex-col border-r border-[#E8EDE8] bg-white">
      {/* Brand */}
      <div className="px-5 py-4">
        <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[#1C3A2A]">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF4EC] text-sm text-[#3A7D52]">
            M
          </span>
          Mealy<span className="text-[#4CAF6A]">pal</span>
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
                  ? 'bg-[#EAF4EC] font-semibold text-[#1C3A2A]'
                  : 'text-[#555555] hover:bg-[#F7F9F6] hover:text-[#3A7D52]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-[#4CAF6A]' : 'bg-transparent'}`}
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
                ? 'bg-amber-100 text-amber-700'
                : 'text-[#555555] hover:bg-[#F7F9F6] hover:text-amber-700'
            }`}
          >
            Super Admin
          </Link>
        </div>
      ) : null}

      {/* User + sign out */}
      <div className="border-t border-[#E8EDE8] p-3">
        <div className="mb-2 px-2">
          <p className="truncate text-sm font-semibold text-[#1A1A1A]">{profile?.full_name ?? 'User'}</p>
          <p className="text-xs text-[#555555]">{roleLabel}</p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full rounded-full border border-[#1A1A1A] px-3 py-2 text-sm font-semibold text-[#1A1A1A] transition hover:border-[#2D5A3D] hover:text-[#2D5A3D]"
        >
          Sign Out
        </button>
      </div>
    </aside>
  );
}
