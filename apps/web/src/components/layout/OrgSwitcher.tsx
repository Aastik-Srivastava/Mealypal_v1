import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useOrgStore } from '@/stores/orgStore';

const roleBadgeClass = {
  admin: 'bg-[#EAF4EC] text-[#3A7D52] ring-[#4CAF6A]/30',
  member: 'bg-[#F7F9F6] text-[#2D5A3D] ring-[#D0D9D0]',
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
      <div className="rounded-xl border border-dashed border-[#D0D9D0] bg-[#F7F9F6] px-4 py-3 text-sm text-[#555555]">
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
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E8EDE8] bg-white px-4 py-3 text-left text-[#1A1A1A] shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition hover:border-[#D0D9D0]"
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
        <span className="text-[#3A7D52]">▾</span>
      </button>

      {isOpen ? (
        <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-[#E8EDE8] bg-white shadow-xl">
          {allOrgs.map((org) => {
            const role = org.role === 'admin' ? 'admin' : 'member';

            return (
              <button
                key={org.id}
                type="button"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-[#1A1A1A] transition hover:bg-[#F7F9F6]"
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
