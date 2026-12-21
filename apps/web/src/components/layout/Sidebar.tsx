import { Link, useLocation, useNavigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import OrgSwitcher from '@/components/layout/OrgSwitcher';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';

interface SidebarProps {
  /** Called after a nav item is tapped (used to close the mobile drawer). */
  onNavigate?: () => void;
}

type NavItem = { to: string; label: string; icon?: string };
type AdminNavItem = NavItem & { requiresFlag?: string };

const MEMBER_NAV: NavItem[] = [
  { to: '/member/today', label: "Today's Menu" },
  { to: '/member/progress', label: 'Progress' },
  { to: '/member/goals', label: 'Goals' },
  { to: '/member/help', label: 'Help', icon: '?' },
];

const ADMIN_NAV: AdminNavItem[] = [
  { to: '/admin', label: 'Dashboard' },
  { to: '/admin/menu', label: 'Menu Builder' },
  { to: '/admin/smart-menu-upload', label: 'Smart Menu Upload' },
  { to: '/admin/meal-types', label: 'Meal Types' },
  { to: '/admin/members', label: 'Members' },
  { to: '/admin/analytics', label: 'Analytics' },
  { to: '/admin/mess-analytics', label: 'Mess Analytics', requiresFlag: 'org.analytics_dashboard' },
  { to: '/admin/audit-log', label: 'Audit Log' },
  { to: '/admin/help', label: 'Help', icon: '?' },
];

const SUPERADMIN_NAV: NavItem[] = [
  { to: '/superadmin/overview', label: 'Overview' },
  { to: '/superadmin/foods', label: 'Global Foods' },
  { to: '/superadmin/aliases', label: 'Food Aliases' },
  { to: '/superadmin/organizations', label: 'Organizations' },
];

export default function Sidebar({ onNavigate }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const profile = useAuthStore((s) => s.profile);
  const role = useOrgStore((s) => s.activeRole);
  const isSuper = useAuthStore((s) => s.isSuperAdmin);
  const { enabled: hasAnalytics } = useFeatureFlag('org.analytics_dashboard');

  const nav: AdminNavItem[] = role === 'admin' ? ADMIN_NAV : MEMBER_NAV;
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
          const locked = item.requiresFlag === 'org.analytics_dashboard' && !hasAnalytics;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                active
                  ? 'bg-[#EAF4EC] font-semibold text-[#1C3A2A]'
                  : locked
                    ? 'text-[#9AA39A] hover:bg-[#F7F9F6]'
                  : 'text-[#555555] hover:bg-[#F7F9F6] hover:text-[#3A7D52]'
              }`}
              title={locked ? 'Contact us to upgrade' : undefined}
            >
              {item.icon ? (
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    active ? 'bg-[#4CAF6A] text-white' : 'border border-[#D0D9D0] text-[#7A857A]'
                  }`}
                >
                  {item.icon}
                </span>
              ) : (
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-[#4CAF6A]' : 'bg-transparent'}`}
                />
              )}
              {item.label}
              {locked && <LockIcon />}
            </Link>
          );
        })}
      </nav>

      {isSuper ? (
        <div className="border-t border-[#E8EDE8] px-3 py-3">
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-[#7A857A]">
            Super Admin
          </p>
          <div className="space-y-1">
            {SUPERADMIN_NAV.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                    active
                      ? 'bg-amber-100 font-semibold text-amber-700'
                      : 'text-[#555555] hover:bg-[#F7F9F6] hover:text-amber-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-amber-500' : 'bg-transparent'}`}
                  />
                  {item.label}
                </Link>
              );
            })}
          </div>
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

function LockIcon() {
  return (
    <svg className="ml-auto h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
