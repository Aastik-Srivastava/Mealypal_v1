import { supabase } from '@/services/supabase';
import type { MacroTotals } from '@/services/mealLogService';

// Tunable nutrition score weights. Keep these summing to 1.0.
export const WEIGHTS = {
  protein: 0.35,
  consistency: 0.2,
  diversity: 0.2,
  participation: 0.25,
};

const ZERO_MACROS: MacroTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

export type WeeklyTrendDatum = {
  date: string;
  served: MacroTotals;
  logged: MacroTotals;
};

export type MealPopularity = {
  foodName: string;
  timesServed: number;
  avgParticipationRate: number;
};

export type WasteInsight = MealPopularity & {
  message: string;
};

export type NutritionScoreBreakdown = {
  score: number;
  protein: number;
  consistency: number;
  diversity: number;
  participation: number;
};

export type InstitutionalInsights = {
  avgProteinPerDay: number;
  pctStudentsUnderProteinTarget: number;
  dinnerProteinContributionPct: number;
  weekendVsWeekdayProteinDelta: number;
};

type QueryError = { message: string } | null;

type MenuItemRow = {
  id: string;
  food_name_raw: string;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
};

type MenuSlotRow = {
  items?: MenuItemRow[] | null;
};

type MenuDayRow = {
  date: string;
  slots?: MenuSlotRow[] | null;
};

type MenuRow = {
  days?: MenuDayRow[] | null;
};

type MealLogMacroRow = {
  user_id: string;
  log_date: string;
  meal_type_name: string;
  menu_item_id: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
};

type CustomLogMacroRow = {
  user_id: string;
  log_date: string;
  meal_type_name: string;
  calories: number | null;
  protein_g: number | null;
};

type MemberTargetRow = {
  user_id: string;
  user_profiles: { target_protein_g: number | null } | null;
};

function check(error: QueryError, ctx: string): void {
  if (error) throw new Error(`[messAnalyticsService] ${ctx}: ${error.message}`);
}

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function dateRange(fromDate: string, toDate: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);

  while (cursor <= end) {
    dates.push(toDateString(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function emptyMacros(): MacroTotals {
  return { ...ZERO_MACROS };
}

function addMacros(target: MacroTotals, source: MacroTotals): void {
  target.calories += source.calories;
  target.protein += source.protein;
  target.carbs += source.carbs;
  target.fat += source.fat;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function averageMacros(total: MacroTotals, count: number): MacroTotals {
  if (count <= 0) return emptyMacros();
  return {
    calories: round(total.calories / count),
    protein: round(total.protein / count),
    carbs: round(total.carbs / count),
    fat: round(total.fat / count),
  };
}

function itemToMacros(item: MenuItemRow): MacroTotals {
  return {
    calories: item.calories ?? 0,
    protein: item.protein ?? 0,
    carbs: item.carbs ?? 0,
    fat: item.fats ?? 0,
  };
}

function menuRowsToDayItems(rows: MenuRow[]): Array<{ date: string; item: MenuItemRow }> {
  const items: Array<{ date: string; item: MenuItemRow }> = [];

  for (const menu of rows) {
    for (const day of menu.days ?? []) {
      for (const slot of day.slots ?? []) {
        for (const item of slot.items ?? []) {
          items.push({ date: day.date, item });
        }
      }
    }
  }

  return items;
}

async function getMenuItemsForDateRange(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<Array<{ date: string; item: MenuItemRow }>> {
  const { data, error } = await supabase
    .from('menus')
    .select(
      `
      days:menu_days!inner (
        date,
        slots:menu_slots!inner (
          items:menu_items!inner (
            id,
            food_name_raw,
            calories,
            protein,
            carbs,
            fats
          )
        )
      )
    `,
    )
    .eq('organization_id', orgId)
    .gte('menu_days.date', fromDate)
    .lte('menu_days.date', toDate);
  check(error, 'getMenuItemsForDateRange');

  return menuRowsToDayItems((data ?? []) as unknown as MenuRow[]);
}

async function getMenuLogsForDateRange(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<MealLogMacroRow[]> {
  const { data, error } = await supabase
    .from('meal_logs')
    .select('user_id, log_date, meal_type_name, menu_item_id, calories, protein_g, carbs_g, fat_g')
    .eq('organization_id', orgId)
    .gte('log_date', fromDate)
    .lte('log_date', toDate);
  check(error, 'getMenuLogsForDateRange');
  return (data ?? []) as MealLogMacroRow[];
}

async function getCustomLogsForDateRange(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<CustomLogMacroRow[]> {
  const { data, error } = await supabase
    .from('meal_log_custom_items')
    .select('user_id, log_date, meal_type_name, calories, protein_g')
    .eq('organization_id', orgId)
    .gte('log_date', fromDate)
    .lte('log_date', toDate);
  check(error, 'getCustomLogsForDateRange');
  return (data ?? []) as CustomLogMacroRow[];
}

async function getTotalMembers(orgId: string): Promise<number> {
  const { count, error } = await supabase
    .from('org_members')
    .select('*', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .eq('is_active', true);
  check(error, 'getTotalMembers');
  return count ?? 0;
}

async function getMemberProteinTargets(orgId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from('org_members')
    .select('user_id, user_profiles(target_protein_g)')
    .eq('organization_id', orgId)
    .eq('is_active', true);
  check(error, 'getMemberProteinTargets');

  const targets = new Map<string, number>();
  for (const row of (data ?? []) as unknown as MemberTargetRow[]) {
    const target = row.user_profiles?.target_protein_g;
    if (target && target > 0) targets.set(row.user_id, target);
  }
  return targets;
}

export async function getActiveUserIds(orgId: string, date: string): Promise<string[]> {
  const [menuLogs, customLogs] = await Promise.all([
    getMenuLogsForDateRange(orgId, date, date),
    getCustomLogsForDateRange(orgId, date, date),
  ]);

  return [...new Set([...menuLogs, ...customLogs].map((row) => row.user_id))];
}

export async function getAvgMacrosServed(orgId: string, date: string): Promise<MacroTotals> {
  const rows = await getMenuItemsForDateRange(orgId, date, date);
  const totals = emptyMacros();

  for (const row of rows) {
    addMacros(totals, itemToMacros(row.item));
  }

  return averageMacros(totals, rows.length);
}

export async function getAvgMacrosLogged(orgId: string, date: string): Promise<MacroTotals> {
  const [activeUserIds, menuLogs, customLogs] = await Promise.all([
    getActiveUserIds(orgId, date),
    getMenuLogsForDateRange(orgId, date, date),
    getCustomLogsForDateRange(orgId, date, date),
  ]);

  if (activeUserIds.length === 0) return emptyMacros();

  const totals = emptyMacros();
  for (const row of menuLogs) {
    totals.calories += row.calories ?? 0;
    totals.protein += row.protein_g ?? 0;
    totals.carbs += row.carbs_g ?? 0;
    totals.fat += row.fat_g ?? 0;
  }
  for (const row of customLogs) {
    totals.calories += row.calories ?? 0;
    totals.protein += row.protein_g ?? 0;
  }

  return averageMacros(totals, activeUserIds.length);
}

export async function getWeeklyTrend(orgId: string): Promise<WeeklyTrendDatum[]> {
  const today = new Date();
  const dates = Array.from({ length: 7 }, (_, index) => toDateString(addDays(today, index - 6)));

  return Promise.all(
    dates.map(async (date) => ({
      date,
      served: await getAvgMacrosServed(orgId, date),
      logged: await getAvgMacrosLogged(orgId, date),
    })),
  );
}

export async function getMealPopularity(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<MealPopularity[]> {
  const [servedItems, menuLogs] = await Promise.all([
    getMenuItemsForDateRange(orgId, fromDate, toDate),
    getMenuLogsForDateRange(orgId, fromDate, toDate),
  ]);

  const activeUsersByDate = new Map<string, number>();
  await Promise.all(
    dateRange(fromDate, toDate).map(async (date) => {
      activeUsersByDate.set(date, (await getActiveUserIds(orgId, date)).length);
    }),
  );

  const logsByMenuItem = new Map<string, number>();
  for (const log of menuLogs) {
    logsByMenuItem.set(log.menu_item_id, (logsByMenuItem.get(log.menu_item_id) ?? 0) + 1);
  }

  const byFood = new Map<string, { served: number; participationTotal: number }>();
  for (const { date, item } of servedItems) {
    const foodName = item.food_name_raw.trim() || 'Unnamed item';
    const activeUsers = activeUsersByDate.get(date) ?? 0;
    const participationRate = activeUsers > 0 ? (logsByMenuItem.get(item.id) ?? 0) / activeUsers : 0;
    const current = byFood.get(foodName) ?? { served: 0, participationTotal: 0 };
    current.served += 1;
    current.participationTotal += participationRate;
    byFood.set(foodName, current);
  }

  return [...byFood.entries()]
    .map(([foodName, stats]) => ({
      foodName,
      timesServed: stats.served,
      avgParticipationRate: round(stats.participationTotal / stats.served, 3),
    }))
    .sort((a, b) => b.avgParticipationRate - a.avgParticipationRate || b.timesServed - a.timesServed);
}

export async function getWasteInsights(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<WasteInsight[]> {
  const popularity = await getMealPopularity(orgId, fromDate, toDate);
  if (popularity.length === 0) return [];

  const baseline =
    popularity.reduce((sum, meal) => sum + meal.avgParticipationRate, 0) / popularity.length;

  return popularity
    .filter((meal) => meal.timesServed >= 5 && baseline - meal.avgParticipationRate >= 0.25)
    .map((meal) => ({
      ...meal,
      message: `Lower logging participation detected for ${meal.foodName} - may indicate reduced consumption`,
    }));
}

export async function getNutritionScoreBreakdown(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<NutritionScoreBreakdown> {
  const [trend, servedItems, totalMembers, targets] = await Promise.all([
    Promise.all(
      dateRange(fromDate, toDate).map(async (date) => ({
        date,
        logged: await getAvgMacrosLogged(orgId, date),
      })),
    ),
    getMenuItemsForDateRange(orgId, fromDate, toDate),
    getTotalMembers(orgId),
    getMemberProteinTargets(orgId),
  ]);

  const loggedDays = trend.filter((day) => day.logged.calories > 0 || day.logged.protein > 0);
  const avgLoggedProtein =
    loggedDays.length > 0
      ? loggedDays.reduce((sum, day) => sum + day.logged.protein, 0) / loggedDays.length
      : 0;
  const avgTargetProtein =
    targets.size > 0 ? [...targets.values()].reduce((sum, target) => sum + target, 0) / targets.size : 0;
  const protein = avgTargetProtein > 0 ? Math.min((avgLoggedProtein / avgTargetProtein) * 100, 100) : 0;

  const calories = loggedDays.map((day) => day.logged.calories).filter((value) => value > 0);
  const avgCalories =
    calories.length > 0 ? calories.reduce((sum, value) => sum + value, 0) / calories.length : 0;
  const variancePct =
    avgCalories > 0
      ? (calories.reduce((sum, value) => sum + Math.abs(value - avgCalories), 0) / calories.length /
          avgCalories) *
        100
      : 100;
  const consistency = Math.max(100 - variancePct, 0);

  const diversity = Math.min((new Set(servedItems.map(({ item }) => item.food_name_raw)).size / 21) * 100, 100);

  const activeUsers = new Set<string>();
  for (const date of dateRange(fromDate, toDate)) {
    for (const userId of await getActiveUserIds(orgId, date)) {
      activeUsers.add(userId);
    }
  }
  const participation = totalMembers > 0 ? Math.min((activeUsers.size / totalMembers) * 100, 100) : 0;

  const score =
    protein * WEIGHTS.protein +
    consistency * WEIGHTS.consistency +
    diversity * WEIGHTS.diversity +
    participation * WEIGHTS.participation;

  return {
    score: Math.round(score),
    protein: Math.round(protein),
    consistency: Math.round(consistency),
    diversity: Math.round(diversity),
    participation: Math.round(participation),
  };
}

export async function getNutritionScore(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<number> {
  return (await getNutritionScoreBreakdown(orgId, fromDate, toDate)).score;
}

export async function getInstitutionalInsights(
  orgId: string,
  fromDate: string,
  toDate: string,
): Promise<InstitutionalInsights> {
  const [menuLogs, customLogs, targets] = await Promise.all([
    getMenuLogsForDateRange(orgId, fromDate, toDate),
    getCustomLogsForDateRange(orgId, fromDate, toDate),
    getMemberProteinTargets(orgId),
  ]);
  const allLogs = [...menuLogs, ...customLogs];
  const dates = dateRange(fromDate, toDate);

  const proteinByDate = new Map<string, number>();
  const proteinByUser = new Map<string, number>();
  let dinnerProtein = 0;
  let totalProtein = 0;

  for (const log of allLogs) {
    const protein = log.protein_g ?? 0;
    totalProtein += protein;
    proteinByDate.set(log.log_date, (proteinByDate.get(log.log_date) ?? 0) + protein);
    proteinByUser.set(log.user_id, (proteinByUser.get(log.user_id) ?? 0) + protein);
    if (log.meal_type_name.toLowerCase().includes('dinner')) {
      dinnerProtein += protein;
    }
  }

  const avgProteinPerDay =
    dates.length > 0
      ? dates.reduce((sum, date) => sum + (proteinByDate.get(date) ?? 0), 0) / dates.length
      : 0;

  const targetEntries = [...targets.entries()];
  const daysInRange = Math.max(dates.length, 1);
  const underTargetCount = targetEntries.filter(([userId, dailyTarget]) => {
    const averageProtein = (proteinByUser.get(userId) ?? 0) / daysInRange;
    return averageProtein < dailyTarget;
  }).length;

  const weekdayProtein: number[] = [];
  const weekendProtein: number[] = [];
  for (const date of dates) {
    const day = new Date(`${date}T00:00:00`).getDay();
    const bucket = day === 0 || day === 6 ? weekendProtein : weekdayProtein;
    bucket.push(proteinByDate.get(date) ?? 0);
  }
  const avg = (values: number[]) =>
    values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

  return {
    avgProteinPerDay: round(avgProteinPerDay),
    pctStudentsUnderProteinTarget:
      targetEntries.length > 0 ? Math.round((underTargetCount / targetEntries.length) * 100) : 0,
    dinnerProteinContributionPct: totalProtein > 0 ? Math.round((dinnerProtein / totalProtein) * 100) : 0,
    weekendVsWeekdayProteinDelta: round(avg(weekendProtein) - avg(weekdayProtein)),
  };
}
