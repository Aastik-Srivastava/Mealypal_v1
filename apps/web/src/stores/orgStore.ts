import { create } from 'zustand';

import { getMyOrganizations } from '@/services/orgService';
import { queryClient } from '@/services/queryClient';
import { supabase } from '@/services/supabase';
import { useFeatureFlagStore } from '@/stores/featureFlagStore';
import type { Tables } from '@/types/database';

type Organization = Tables<'organizations'>;
type MealTypeConfig = Tables<'meal_type_configs'>;
type ActiveRole = 'admin' | 'member';
type OrganizationWithRole = Organization & { role: ActiveRole };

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

      const currentOrgId = get().activeOrg?.id;
      const nextActiveOrg =
        allOrgs.find((org) => org.id === currentOrgId) ??
        (allOrgs.length >= 1 ? allOrgs[0] : null);

      if (nextActiveOrg) {
        await get().setActiveOrg(nextActiveOrg.id);
      } else {
        set({ activeOrg: null, activeRole: null, mealTypes: [] });
      }
    } finally {
      set({ isLoading: false });
    }
  },

  setActiveOrg: async (orgId) => {
    if (get().activeOrg?.id !== orgId) {
      queryClient.clear();
    }
    set({ isLoading: true });

    try {
      const selectedOrg = get().allOrgs.find((org) => org.id === orgId);

      if (!selectedOrg) {
        useFeatureFlagStore.getState().clearFeatureFlags();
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
        activeRole: role,
        mealTypes: data ?? [],
      });
    } finally {
      set({ isLoading: false });
    }
  },

  clearOrgs: () => {
    useFeatureFlagStore.getState().clearFeatureFlags();
    set(initialState);
  },
}));
