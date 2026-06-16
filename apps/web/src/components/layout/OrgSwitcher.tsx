import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useOrgStore } from '@/stores/orgStore';

const roleBadgeClass = {
  admin: 'bg-green-500/15 text-green-300 ring-green-500/30',
  member: 'bg-blue-500/15 text-blue-300 ring-blue-500/30',
};

function OrgSwitcher() {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const allOrgs = useOrgStore((state) => state.allOrgs);
  const activeOrg = useOrgStore((state) => state.activeOrg);
  const activeRole = useOrgStore((state) => state.activeRole);
  const setActiveOrg = useOrgStore((state) => state.setActiveOrg);

  if (allOrgs.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-600 bg-slate-800 px-4 py-3 text-sm text-slate-400">
        Join or Create Organization
      </div>
    );
  }

  const currentRole = activeRole ?? 'member';

  const redirectForRole = (role: 'admin' | 'member') => {
    if (role === 'admin' && location.pathname.startsWith('/member')) {
      navigate('/admin', { replace: true });
    }
    if (role === 'member' && location.pathname.startsWith('/admin')) {
      navigate('/member/today', { replace: true });
    }
  };

  return (
    <div className="relative w-full max-w-xs">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 rounded-md border border-slate-700 bg-slate-800 px-4 py-3 text-left text-white shadow-lg transition hover:border-slate-600"
        onClick={() => setIsOpen((value) => !value)}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {activeOrg?.name ?? 'Select organization'}
          </span>
          {activeRole ? (
            <span
              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ${roleBadgeClass[currentRole]}`}
            >
              {activeRole}
            </span>
          ) : null}
        </span>
        <span className="text-slate-400">▾</span>
      </button>

      {isOpen ? (
        <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-md border border-slate-700 bg-slate-800 shadow-xl">
          {allOrgs.map((org) => {
            const role = org.role === 'admin' ? 'admin' : 'member';

            return (
              <button
                key={org.id}
                type="button"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-white transition hover:bg-slate-700"
                onClick={async () => {
                  await setActiveOrg(org.id);
                  redirectForRole(role);
                  setIsOpen(false);
                }}
              >
                <span className="truncate font-medium">{org.name}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ${roleBadgeClass[role]}`}
                >
                  {role}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export default OrgSwitcher;
