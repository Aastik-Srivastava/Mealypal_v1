import { supabase } from '@/services/supabase';

const db = supabase as unknown as { from: (table: string) => any };

type FeatureScope = 'organization' | 'user';

export interface SuperadminOverview {
  totalOrganizations: number;
  totalStudents: number;
  dau: number;
  wau: number;
  newOrgsThisMonth: number;
  newStudentsThisMonth: number;
}

export interface FeatureAdoptionRow {
  featureKey: string;
  featureName: string;
  scope: FeatureScope;
  adoptionPercent: number;
  enabledCount: number;
  totalCount: number;
}

export interface WeeklyRetention {
  retentionPercent: number;
  retainedUsers: number;
  previousWeekActiveUsers: number;
  recentWeekActiveUsers: number;
  recentWeekStart: string;
  recentWeekEnd: string;
  previousWeekStart: string;
  previousWeekEnd: string;
}

interface FeatureFlagRow {
  feature_key: string;
  name?: string | null;
  description?: string | null;
  scope?: FeatureScope | null;
  default_enabled?: boolean | null;
}

interface OverrideRow {
  feature_key: string;
  enabled: boolean;
  expires_at?: string | null;
  organization_id?: string | null;
  org_id?: string | null;
  user_id?: string | null;
}

interface PlanRow {
  plan_key: string;
  organization_id?: string | null;
  org_id?: string | null;
  user_id?: string | null;
}

interface PlanFeatureRow {
  plan_key: string;
  feature_key: string;
  enabled?: boolean | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfMonth(date: Date): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfCompleteWeek(date: Date): Date {
  const today = startOfUtcDay(date);
  const day = today.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  const currentWeekMonday = new Date(today.getTime() - daysSinceMonday * MS_PER_DAY);
  return new Date(currentWeekMonday.getTime() - 7 * MS_PER_DAY);
}

function assertNoError(error: { message: string } | null, message: string) {
  if (error) throw new Error(`${message}: ${error.message}`);
}

async function countRows(table: string, apply?: (query: any) => any): Promise<number> {
  let query = db.from(table).select('id', { count: 'exact', head: true });
  if (apply) query = apply(query);
  const { count, error } = await query;
  assertNoError(error, `Failed to count ${table}`);
  return count ?? 0;
}

function distinctCount(rows: Array<{ user_id: string | null | undefined }>): number {
  return new Set(rows.map((row) => row.user_id).filter(Boolean)).size;
}

async function getActiveUserIds(startDate: string, endDate: string): Promise<Set<string>> {
  const [mealLogs, customItems] = await Promise.all([
    db.from('meal_logs').select('user_id').gte('log_date', startDate).lte('log_date', endDate),
    db.from('meal_log_custom_items').select('user_id').gte('log_date', startDate).lte('log_date', endDate),
  ]);

  assertNoError(mealLogs.error, 'Failed to load meal log activity');
  assertNoError(customItems.error, 'Failed to load custom meal activity');

  return new Set(
    [...(mealLogs.data ?? []), ...(customItems.data ?? [])]
      .map((row) => row.user_id)
      .filter(Boolean),
  );
}

function isOverrideActive(row: OverrideRow): boolean {
  return !row.expires_at || new Date(row.expires_at).getTime() > Date.now();
}

function keyByEntity(row: OverrideRow | PlanRow): string | null {
  return row.organization_id ?? row.org_id ?? row.user_id ?? null;
}

function isFeatureEnabled(params: {
  entityId: string;
  feature: FeatureFlagRow;
  overridesByEntity: Map<string, Map<string, OverrideRow>>;
  planByEntity: Map<string, string>;
  featuresByPlan: Map<string, Set<string>>;
}): boolean {
  const override = params.overridesByEntity.get(params.entityId)?.get(params.feature.feature_key);
  if (override && isOverrideActive(override)) return override.enabled;

  const planKey = params.planByEntity.get(params.entityId);
  if (planKey && params.featuresByPlan.get(planKey)?.has(params.feature.feature_key)) return true;

  return Boolean(params.feature.default_enabled);
}

function formatFeatureName(feature: FeatureFlagRow): string {
  return feature.name ?? feature.description ?? feature.feature_key;
}

export async function getSuperadminOverview(): Promise<SuperadminOverview> {
  const now = new Date();
  const today = toDateString(now);
  const weekStart = toDateString(new Date(startOfUtcDay(now).getTime() - 6 * MS_PER_DAY));
  const monthStart = startOfMonth(now);

  const [
    totalOrganizations,
    totalStudents,
    newOrgsThisMonth,
    newStudentsThisMonth,
    todayLogs,
    todayCustomItems,
    weekLogs,
    weekCustomItems,
  ] = await Promise.all([
    countRows('organizations'),
    countRows('org_members', (query) => query.eq('role', 'member').eq('is_active', true)),
    countRows('organizations', (query) => query.gte('created_at', monthStart)),
    countRows('org_members', (query) => query.eq('role', 'member').gte('joined_at', monthStart)),
    db.from('meal_logs').select('user_id').eq('log_date', today),
    db.from('meal_log_custom_items').select('user_id').eq('log_date', today),
    db.from('meal_logs').select('user_id').gte('log_date', weekStart).lte('log_date', today),
    db.from('meal_log_custom_items').select('user_id').gte('log_date', weekStart).lte('log_date', today),
  ]);

  assertNoError(todayLogs.error, 'Failed to load daily meal activity');
  assertNoError(todayCustomItems.error, 'Failed to load daily custom meal activity');
  assertNoError(weekLogs.error, 'Failed to load weekly meal activity');
  assertNoError(weekCustomItems.error, 'Failed to load weekly custom meal activity');

  return {
    totalOrganizations,
    totalStudents,
    dau: distinctCount([...(todayLogs.data ?? []), ...(todayCustomItems.data ?? [])]),
    wau: distinctCount([...(weekLogs.data ?? []), ...(weekCustomItems.data ?? [])]),
    newOrgsThisMonth,
    newStudentsThisMonth,
  };
}

export async function getFeatureAdoption(): Promise<FeatureAdoptionRow[]> {
  const [
    flagsResult,
    orgsResult,
    membersResult,
    orgOverridesResult,
    userOverridesResult,
    orgPlansResult,
    userPlansResult,
    planFeaturesResult,
  ] = await Promise.all([
    db.from('feature_flags').select('*'),
    db.from('organizations').select('id'),
    db.from('org_members').select('user_id').eq('role', 'member').eq('is_active', true),
    db.from('org_feature_overrides').select('*'),
    db.from('user_feature_overrides').select('*'),
    db.from('org_plans').select('*'),
    db.from('user_plans').select('*'),
    db.from('plan_feature_map').select('*'),
  ]);

  assertNoError(flagsResult.error, 'Failed to load feature flags');
  assertNoError(orgsResult.error, 'Failed to load organizations');
  assertNoError(membersResult.error, 'Failed to load students');
  assertNoError(orgOverridesResult.error, 'Failed to load organization feature overrides');
  assertNoError(userOverridesResult.error, 'Failed to load user feature overrides');
  assertNoError(orgPlansResult.error, 'Failed to load organization plans');
  assertNoError(userPlansResult.error, 'Failed to load user plans');
  assertNoError(planFeaturesResult.error, 'Failed to load plan feature defaults');

  const orgIds = ((orgsResult.data ?? []) as Array<{ id: string }>).map((org) => org.id);
  const userIds = Array.from(
    new Set(((membersResult.data ?? []) as Array<{ user_id: string }>).map((member) => member.user_id)),
  );

  const buildOverrides = (rows: OverrideRow[]) => {
    const byEntity = new Map<string, Map<string, OverrideRow>>();
    for (const row of rows) {
      const entityId = keyByEntity(row);
      if (!entityId) continue;
      if (!byEntity.has(entityId)) byEntity.set(entityId, new Map());
      byEntity.get(entityId)?.set(row.feature_key, row);
    }
    return byEntity;
  };

  const buildPlans = (rows: PlanRow[]) => {
    const byEntity = new Map<string, string>();
    for (const row of rows) {
      const entityId = keyByEntity(row);
      if (entityId) byEntity.set(entityId, row.plan_key);
    }
    return byEntity;
  };

  const featuresByPlan = new Map<string, Set<string>>();
  for (const row of (planFeaturesResult.data ?? []) as PlanFeatureRow[]) {
    if (row.enabled === false) continue;
    if (!featuresByPlan.has(row.plan_key)) featuresByPlan.set(row.plan_key, new Set());
    featuresByPlan.get(row.plan_key)?.add(row.feature_key);
  }

  const orgOverrides = buildOverrides((orgOverridesResult.data ?? []) as OverrideRow[]);
  const userOverrides = buildOverrides((userOverridesResult.data ?? []) as OverrideRow[]);
  const orgPlans = buildPlans((orgPlansResult.data ?? []) as PlanRow[]);
  const userPlans = buildPlans((userPlansResult.data ?? []) as PlanRow[]);

  return ((flagsResult.data ?? []) as FeatureFlagRow[]).map((feature) => {
    const scope: FeatureScope = feature.scope === 'user' ? 'user' : 'organization';
    const entityIds = scope === 'user' ? userIds : orgIds;
    const enabledCount = entityIds.filter((entityId) =>
      isFeatureEnabled({
        entityId,
        feature,
        overridesByEntity: scope === 'user' ? userOverrides : orgOverrides,
        planByEntity: scope === 'user' ? userPlans : orgPlans,
        featuresByPlan,
      }),
    ).length;

    return {
      featureKey: feature.feature_key,
      featureName: formatFeatureName(feature),
      scope,
      adoptionPercent: entityIds.length === 0 ? 0 : Math.round((enabledCount / entityIds.length) * 1000) / 10,
      enabledCount,
      totalCount: entityIds.length,
    };
  });
}

export async function getWeeklyRetention(): Promise<WeeklyRetention> {
  const recentStartDate = startOfCompleteWeek(new Date());
  const recentEndDate = new Date(recentStartDate.getTime() + 6 * MS_PER_DAY);
  const previousStartDate = new Date(recentStartDate.getTime() - 7 * MS_PER_DAY);
  const previousEndDate = new Date(recentStartDate.getTime() - MS_PER_DAY);

  const [recentUsers, previousUsers] = await Promise.all([
    getActiveUserIds(toDateString(recentStartDate), toDateString(recentEndDate)),
    getActiveUserIds(toDateString(previousStartDate), toDateString(previousEndDate)),
  ]);

  const retainedUsers = Array.from(recentUsers).filter((userId) => previousUsers.has(userId)).length;
  const previousWeekActiveUsers = previousUsers.size;

  return {
    retentionPercent:
      previousWeekActiveUsers === 0 ? 0 : Math.round((retainedUsers / previousWeekActiveUsers) * 1000) / 10,
    retainedUsers,
    previousWeekActiveUsers,
    recentWeekActiveUsers: recentUsers.size,
    recentWeekStart: toDateString(recentStartDate),
    recentWeekEnd: toDateString(recentEndDate),
    previousWeekStart: toDateString(previousStartDate),
    previousWeekEnd: toDateString(previousEndDate),
  };
}
