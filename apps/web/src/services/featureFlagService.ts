import { supabase } from '@/services/supabase';

export type FeatureFlag = {
  id: string;
  feature_key: string;
  default_enabled: boolean;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type UserPlan = {
  id: string;
  user_id: string;
  plan_key: string;
  created_at?: string;
  updated_at?: string;
};

export type OrgPlan = {
  id: string;
  org_id: string;
  plan_key: string;
  created_at?: string;
  updated_at?: string;
};

export type UserFeatureOverride = {
  id: string;
  user_id: string;
  feature_key: string;
  enabled: boolean;
  expires_at: string | null;
  created_at?: string;
  updated_at?: string;
};

export type OrgFeatureOverride = {
  id: string;
  org_id: string;
  feature_key: string;
  enabled: boolean;
  expires_at: string | null;
  created_at?: string;
  updated_at?: string;
};

type PlanFeatureMapRow = {
  feature_key: string;
};

const db = supabase as unknown as { from: (table: string) => any };

const throwIfError = (error: { message: string } | null, message: string) => {
  if (error) {
    throw new Error(`${message}: ${error.message}`);
  }
};

export async function getAllFeatureFlags(): Promise<FeatureFlag[]> {
  const { data, error } = await db.from('feature_flags').select('*');
  throwIfError(error, 'Failed to load feature flags');
  return (data ?? []) as FeatureFlag[];
}

export async function getUserPlan(userId: string): Promise<UserPlan | null> {
  const { data, error } = await db
    .from('user_plans')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  throwIfError(error, 'Failed to load user plan');
  return (data ?? null) as UserPlan | null;
}

export async function getOrgPlan(orgId: string): Promise<OrgPlan | null> {
  const { data, error } = await db
    .from('org_plans')
    .select('*')
    .eq('organization_id', orgId)
    .maybeSingle();

  throwIfError(error, 'Failed to load organization plan');
  return (data ?? null) as OrgPlan | null;
}

export async function getUserOverrides(userId: string): Promise<UserFeatureOverride[]> {
  const { data, error } = await db
    .from('user_feature_overrides')
    .select('*')
    .eq('user_id', userId);

  console.log('[flags] user overrides fetch:', {
    userId,
    data,
    error,
  });

  throwIfError(error, 'Failed to load user feature overrides');
  return (data ?? []) as UserFeatureOverride[];
}

export async function getOrgOverrides(orgId: string): Promise<OrgFeatureOverride[]> {
  const { data, error } = await db
    .from('org_feature_overrides')
    .select('*')
    .eq('organization_id', orgId);

  throwIfError(error, 'Failed to load organization feature overrides');
  return (data ?? []) as OrgFeatureOverride[];
}

export async function getPlanFeatures(planKey: string): Promise<string[]> {
  const { data, error } = await db
    .from('plan_feature_map')
    .select('feature_key')
    .eq('plan_key', planKey);

  throwIfError(error, 'Failed to load plan features');
  return ((data ?? []) as PlanFeatureMapRow[]).map((row) => row.feature_key);
}
