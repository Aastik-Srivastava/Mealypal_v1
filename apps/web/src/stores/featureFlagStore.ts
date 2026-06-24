import { create } from 'zustand';

import {
  getAllFeatureFlags,
  getOrgOverrides,
  getOrgPlan,
  getPlanFeatures,
  getUserOverrides,
  getUserPlan,
  type FeatureFlag,
  type OrgFeatureOverride,
  type OrgPlan,
  type UserFeatureOverride,
  type UserPlan,
} from '@/services/featureFlagService';

export type FeatureFlagState = {
  flags: FeatureFlag[];
  userPlan: UserPlan | null;
  orgPlan: OrgPlan | null;
  userOverrides: UserFeatureOverride[];
  orgOverrides: OrgFeatureOverride[];
  planFeatures: Record<string, string[]>;
  isLoading: boolean;
  isLoaded: boolean;
  loadFeatureFlags: (userId: string, orgId: string) => Promise<void>;
  clearFeatureFlags: () => void;
};

const initialState = {
  flags: [],
  userPlan: null,
  orgPlan: null,
  userOverrides: [],
  orgOverrides: [],
  planFeatures: {},
  isLoading: false,
  isLoaded: false,
};

const isExpired = (expiresAt: string | null): boolean => {
  if (!expiresAt) {
    return false;
  }

  return new Date(expiresAt).getTime() <= Date.now();
};

const uniquePlanKeys = (plans: Array<UserPlan | OrgPlan | null>): string[] =>
  Array.from(
    new Set(
      plans
        .map((plan) => plan?.plan_key)
        .filter((planKey): planKey is string => Boolean(planKey)),
      ),
  );

const DEBUG_FEATURE_KEY = 'student.personalized_nutrition';

export function resolveFeature(featureKey: string, state: FeatureFlagState): boolean {
  const userOverride = state.userOverrides.find(
    (override) => override.feature_key === featureKey && !isExpired(override.expires_at),
  );
  let finalValue: boolean;

  if (userOverride) {
    finalValue = userOverride.enabled;
  } else {
    const orgOverride = state.orgOverrides.find(
      (override) => override.feature_key === featureKey && !isExpired(override.expires_at),
    );

    if (orgOverride) {
      finalValue = orgOverride.enabled;
    } else {
      const userPlanKey = state.userPlan?.plan_key;
      if (userPlanKey && state.planFeatures[userPlanKey]?.includes(featureKey)) {
        finalValue = true;
      } else {
        const orgPlanKey = state.orgPlan?.plan_key;
        if (orgPlanKey && state.planFeatures[orgPlanKey]?.includes(featureKey)) {
          finalValue = true;
        } else {
          const flag = state.flags.find((featureFlag) => featureFlag.feature_key === featureKey);
          finalValue = flag?.default_enabled ?? false;
        }
      }
    }
  }

  if (featureKey === DEBUG_FEATURE_KEY) {
    console.log('[featureFlagStore] resolve student.personalized_nutrition', {
      userOverrides: state.userOverrides,
      foundUserOverride: userOverride ?? null,
      finalValue,
    });
  }

  return finalValue;
}

export const useFeatureFlagStore = create<FeatureFlagState>((set) => ({
  ...initialState,

  loadFeatureFlags: async (userId, orgId) => {
    set({ isLoading: true, isLoaded: false });

    try {
      const [flags, userPlan, orgPlan, userOverrides, orgOverrides] = await Promise.all([
        getAllFeatureFlags(),
        getUserPlan(userId),
        getOrgPlan(orgId),
        getUserOverrides(userId),
        getOrgOverrides(orgId),
      ]);

      console.log('[featureFlagStore] raw user_feature_overrides', {
        userId,
        userOverrides,
      });

      const planFeatureEntries = await Promise.all(
        uniquePlanKeys([userPlan, orgPlan]).map(async (planKey) => [
          planKey,
          await getPlanFeatures(planKey),
        ] as const),
      );

      set({
        flags,
        userPlan,
        orgPlan,
        userOverrides,
        orgOverrides,
        planFeatures: Object.fromEntries(planFeatureEntries),
        isLoading: false,
        isLoaded: true,
      });
    } catch (error) {
      set({ ...initialState, isLoaded: true });
      throw error;
    }
  },

  clearFeatureFlags: () => {
    set(initialState);
  },
}));
