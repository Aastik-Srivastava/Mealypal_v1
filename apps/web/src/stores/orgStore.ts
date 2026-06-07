import { create } from 'zustand';

import { getMyOrganizations } from '@/services/orgService';
import { supabase } from '@/services/supabase';
import type { Tables } from '@/types/database';

type Organization = Tables<'organizations'>;
type MealTypeConfig = Tables<'meal_type_configs'>;
type ActiveRole = 'admin' | 'member';
type OrganizationWithRole = Organization & { role: string };

type OrgStore = {
  allOrgs: OrganizationWithRole[];
  activeOrg: Organization | null;
  activeRole: ActiveRole | null;
  mealTypes: MealTypeConfig[];
  isLoading: boolean;
  fetchMyOrgs: (userId: string) => Promise<void>;
  setActiveOrg: (orgId: string) => Promise<void>;
  clearOrgs: () => void;
};

type MealTypeConfigsQuery = {
  select: (columns: '*') => {
    eq: (column: 'organization_id', value: string) => {
      order: (
        column: 'display_order',
        options: { ascending: boolean },
      ) => Promise<{ data: MealTypeConfig[] | null; error: Error | null }>;
    };
  };
};

const initialState = {
  allOrgs: [],
  activeOrg: null,
  activeRole: null,
  mealTypes: [],
  isLoading: false,
};

export const useOrgStore = create<OrgStore>((set, get) => ({
  ...initialState,

  fetchMyOrgs: async (userId) => {
    set({ isLoading: true });

    try {
      const allOrgs = await getMyOrganizations(userId);
      set({ allOrgs });

      if (allOrgs.length === 1) {
        await get().setActiveOrg(allOrgs[0].id);
      }
    } finally {
      set({ isLoading: false });
    }
  },

  setActiveOrg: async (orgId) => {
    set({ isLoading: true });

    try {
      const selectedOrg = get().allOrgs.find((org) => org.id === orgId);

      if (!selectedOrg) {
        set({ activeOrg: null, activeRole: null, mealTypes: [] });
        return;
      }

      const { role, ...organization } = selectedOrg;
      const { data, error } = await (
        supabase.from('meal_type_configs') as unknown as MealTypeConfigsQuery
      )
        .select('*')
        .eq('organization_id', orgId)
        .order('display_order', { ascending: true });

      if (error) {
        throw new Error(`Failed to load meal types: ${error.message}`);
      }

      set({
        activeOrg: organization,
        activeRole: role === 'admin' ? 'admin' : 'member',
        mealTypes: data ?? [],
      });
    } finally {
      set({ isLoading: false });
    }
  },

  clearOrgs: () => {
    set(initialState);
  },
}));
