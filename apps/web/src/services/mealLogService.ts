/**
 * mealLogService.ts
 *
 * Logging of eaten menu items + custom (off-menu) items, and macro rollups.
 *
 * Macro column naming note: menu_items snapshots macros as
 * calories/protein/carbs/fats, while meal_logs stores calories/protein_g/
 * carbs_g/fat_g — this service maps between the two. meal_log_custom_items
 * only tracks calories + protein_g.
 */

import { supabase } from '@/services/supabase';
import type { Tables } from '@/types/database';

export type MealLog = Tables<'meal_logs'>;
export type MealLogCustomItem = Tables<'meal_log_custom_items'>;

export type MacroTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type DailyTotals = MacroTotals & { logDate: string };

function check(error: { message: string } | null, ctx: string): void {
  if (error) throw new Error(`[mealLogService] ${ctx}: ${error.message}`);
}

/** Format a Date as `YYYY-MM-DD` in local time. */
function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayString(): string {
  return toDateString(new Date());
}

/* ------------------------------------------------------------------ */
/* 1. Log a menu item                                                 */
/* ------------------------------------------------------------------ */

export async function logItem(
  userId: string,
  menuItemId: string,
  orgId: string,
  logDate = getTodayString(),
): Promise<MealLog> {
  // Pull the item's macro snapshot + its meal type name (via slot → config).
  const { data: itemData, error: itemError } = await supabase
    .from('menu_items')
    .select('*, menu_slots(meal_type_configs(name))')
    .eq('id', menuItemId)
    .single();
  check(itemError, 'logItem/menu-item');

  const menuItem = itemData as unknown as Tables<'menu_items'> & {
    menu_slots: { meal_type_configs: { name: string } | null } | null;
  };
  const mealTypeName = menuItem.menu_slots?.meal_type_configs?.name ?? 'Meal';

  const { data, error } = await supabase
    .from('meal_logs')
    .insert({
      user_id: userId,
      menu_item_id: menuItemId,
      organization_id: orgId,
      log_date: logDate,
      meal_type_name: mealTypeName,
      calories: menuItem.calories,
      protein_g: menuItem.protein,
      carbs_g: menuItem.carbs,
      fat_g: menuItem.fats,
      logged_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  check(error, 'logItem/insert');
  return data as MealLog;
}

/* ------------------------------------------------------------------ */
/* 2. Remove a logged menu item                                       */
/* ------------------------------------------------------------------ */

export async function removeItemLog(logId: string): Promise<void> {
  // RLS ensures a user can only delete their own log rows.
  const { error } = await supabase.from('meal_logs').delete().eq('id', logId);
  check(error, 'removeItemLog');
}

/* ------------------------------------------------------------------ */
/* 3. Add a custom (off-menu) item                                    */
/* ------------------------------------------------------------------ */

export async function addCustomItem(
  userId: string,
  orgId: string,
  data: {
    mealTypeName: string;
    foodName: string;
    calories: number;
    proteinG: number;
    logDate?: string;
  },
): Promise<MealLogCustomItem> {
  const { data: row, error } = await supabase
    .from('meal_log_custom_items')
    .insert({
      user_id: userId,
      organization_id: orgId,
      log_date: data.logDate ?? getTodayString(),
      meal_type_name: data.mealTypeName,
      food_name: data.foodName,
      calories: data.calories,
      protein_g: data.proteinG,
      logged_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  check(error, 'addCustomItem');
  return row as MealLogCustomItem;
}

/* ------------------------------------------------------------------ */
/* 4. Remove a custom item                                            */
/* ------------------------------------------------------------------ */

export async function removeCustomItem(id: string): Promise<void> {
  const { error } = await supabase.from('meal_log_custom_items').delete().eq('id', id);
  check(error, 'removeCustomItem');
}

/* ------------------------------------------------------------------ */
/* 5. Today's logs (both kinds)                                       */
/* ------------------------------------------------------------------ */

export async function getTodayLogs(
  userId: string,
  orgId: string,
): Promise<{ menuLogs: MealLog[]; customLogs: MealLogCustomItem[] }> {
  return getLogsForDate(userId, orgId, getTodayString());
}

export async function getLogsForDate(
  userId: string,
  orgId: string,
  logDate: string,
): Promise<{ menuLogs: MealLog[]; customLogs: MealLogCustomItem[] }> {
  const menuRes = await supabase
    .from('meal_logs')
    .select('*')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .eq('log_date', logDate)
    .order('logged_at', { ascending: true });
  check(menuRes.error, 'getLogsForDate/menu');

  const customRes = await supabase
    .from('meal_log_custom_items')
    .select('*')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .eq('log_date', logDate)
    .order('logged_at', { ascending: true });
  check(customRes.error, 'getLogsForDate/custom');

  return {
    menuLogs: (menuRes.data ?? []) as MealLog[],
    customLogs: (customRes.data ?? []) as MealLogCustomItem[],
  };
}

/* ------------------------------------------------------------------ */
/* 6. Daily macro totals                                              */
/* ------------------------------------------------------------------ */

export async function getDailyTotals(
  userId: string,
  logDate: string,
  orgId: string,
): Promise<MacroTotals> {
  const menuRes = await supabase
    .from('meal_logs')
    .select('calories, protein_g, carbs_g, fat_g')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .eq('log_date', logDate);
  check(menuRes.error, 'getDailyTotals/menu');

  const customRes = await supabase
    .from('meal_log_custom_items')
    .select('calories, protein_g')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .eq('log_date', logDate);
  check(customRes.error, 'getDailyTotals/custom');

  const totals: MacroTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

  for (const r of menuRes.data ?? []) {
    totals.calories += r.calories ?? 0;
    totals.protein += r.protein_g ?? 0;
    totals.carbs += r.carbs_g ?? 0;
    totals.fat += r.fat_g ?? 0;
  }
  for (const r of customRes.data ?? []) {
    totals.calories += r.calories ?? 0;
    totals.protein += r.protein_g ?? 0;
  }

  return totals;
}

/* ------------------------------------------------------------------ */
/* 7. Weekly history (last 7 days, zero-filled)                       */
/* ------------------------------------------------------------------ */

export async function getWeeklyHistory(
  userId: string,
  orgId: string,
): Promise<DailyTotals[]> {
  const start = new Date();
  start.setDate(start.getDate() - 6); // 7 days inclusive of today
  const startStr = toDateString(start);
  const endStr = getTodayString();

  const menuRes = await supabase
    .from('meal_logs')
    .select('log_date, calories, protein_g, carbs_g, fat_g')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .gte('log_date', startStr)
    .lte('log_date', endStr);
  check(menuRes.error, 'getWeeklyHistory/menu');

  const customRes = await supabase
    .from('meal_log_custom_items')
    .select('log_date, calories, protein_g')
    .eq('user_id', userId)
    .eq('organization_id', orgId)
    .gte('log_date', startStr)
    .lte('log_date', endStr);
  check(customRes.error, 'getWeeklyHistory/custom');

  // Seed every day in the window with zeros so gaps render as 0.
  const byDate = new Map<string, MacroTotals>();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    byDate.set(toDateString(d), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  }

  for (const r of menuRes.data ?? []) {
    const t = byDate.get(r.log_date);
    if (!t) continue;
    t.calories += r.calories ?? 0;
    t.protein += r.protein_g ?? 0;
    t.carbs += r.carbs_g ?? 0;
    t.fat += r.fat_g ?? 0;
  }
  for (const r of customRes.data ?? []) {
    const t = byDate.get(r.log_date);
    if (!t) continue;
    t.calories += r.calories ?? 0;
    t.protein += r.protein_g ?? 0;
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([logDate, totals]) => ({ logDate, ...totals }));
}
