import { useOrgStore } from '@/stores/orgStore';

export function useOrganization() {
  const activeOrg = useOrgStore((state) => state.activeOrg);
  const activeRole = useOrgStore((state) => state.activeRole);
  const allOrgs = useOrgStore((state) => state.allOrgs);
  const mealTypes = useOrgStore((state) => state.mealTypes);
  const isLoading = useOrgStore((state) => state.isLoading);
  const setActiveOrg = useOrgStore((state) => state.setActiveOrg);
  const fetchMyOrgs = useOrgStore((state) => state.fetchMyOrgs);

  return {
    activeOrg,
    activeRole,
    allOrgs,
    mealTypes,
    isLoading,
    isAdmin: activeRole === 'admin',
    setActiveOrg,
    fetchMyOrgs,
  };
}
