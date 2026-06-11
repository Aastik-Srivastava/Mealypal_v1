import { supabase } from '@/services/supabase';

export interface OrgMetrics {
  totalMembers: number;
  activeMembers: number;
  mealsToday: number;
  avgProteinPct: number;
}

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayStr(): string {
  return toDateStr(new Date());
}

function daysAgoStr(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toDateStr(d);
}

function check(error: { message: string } | null, ctx: string): void {
  if (error) throw new Error(`[analyticsService] ${ctx}: ${error.message}`);
}

/** Active members of the org (org_members.is_active = true). */
export async function getTotalMembers(orgId: string): Promise<number> {
  const { count, error } = await supabase
    .from('org_members')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .eq('is_active', true);
  check(error, 'getTotalMembers');
  return count ?? 0;
}

/** Distinct members who logged anything in the last 7 days. */
export async function getActiveMembers(orgId: string): Promise<number> {
  const { data, error } = await supabase
    .from('meal_logs')
    .select('user_id')
    .eq('organization_id', orgId)
    .gte('log_date', daysAgoStr(7));
  check(error, 'getActiveMembers');
  // PostgREST has no COUNT(DISTINCT); dedupe client-side.
  return new Set((data ?? []).map((r) => r.user_id)).size;
}

/** Number of meal_log rows recorded today across the org. */
export async function getMealsLoggedToday(orgId: string): Promise<number> {
  const { count, error } = await supabase
    .from('meal_logs')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .eq('log_date', todayStr());
  check(error, 'getMealsLoggedToday');
  return count ?? 0;
}

/**
 * Average protein-goal achievement (%) across members who logged today.
 * For each such member: (today's protein_g sum / target_protein_g) * 100,
 * then averaged. Members without a positive target are excluded.
 * Returns 0 when there's no usable data. Rounded to 1 decimal.
 */
export async function getAvgProteinGoalAchievement(orgId: string): Promise<number> {
  const today = todayStr();

  const { data: logs, error: logsErr } = await supabase
    .from('meal_logs')
    .select('user_id, protein_g')
    .eq('organization_id', orgId)
    .eq('log_date', today);
  check(logsErr, 'getAvgProteinGoalAchievement/logs');

  const rows = logs ?? [];
  if (rows.length === 0) return 0;

  // Sum today's protein per user.
  const proteinByUser = new Map<string, number>();
  for (const r of rows) {
    proteinByUser.set(r.user_id, (proteinByUser.get(r.user_id) ?? 0) + (r.protein_g ?? 0));
  }

  const userIds = [...proteinByUser.keys()];
  const { data: profiles, error: profErr } = await supabase
    .from('user_profiles')
    .select('id, target_protein_g')
    .in('id', userIds);
  check(profErr, 'getAvgProteinGoalAchievement/profiles');

  const targetByUser = new Map<string, number>();
  for (const p of profiles ?? []) {
    if (p.target_protein_g && p.target_protein_g > 0) {
      targetByUser.set(p.id, p.target_protein_g);
    }
  }

  const pcts: number[] = [];
  for (const [userId, sum] of proteinByUser) {
    const target = targetByUser.get(userId);
    if (target) pcts.push((sum / target) * 100);
  }

  if (pcts.length === 0) return 0;
  const avg = pcts.reduce((a, b) => a + b, 0) / pcts.length;
  return Math.round(avg * 10) / 10;
}

/** Runs all four metric queries in parallel. */
export async function getAllMetrics(orgId: string): Promise<OrgMetrics> {
  const [totalMembers, activeMembers, mealsToday, avgProteinPct] = await Promise.all([
    getTotalMembers(orgId),
    getActiveMembers(orgId),
    getMealsLoggedToday(orgId),
    getAvgProteinGoalAchievement(orgId),
  ]);
  return { totalMembers, activeMembers, mealsToday, avgProteinPct };
}