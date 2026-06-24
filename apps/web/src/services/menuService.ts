/**
 * menuService.ts
 *
 * Supabase-backed week/day/slot/item menu operations for MealyPAL.
 * Typed against the generated schema (Tables<'…'>) and the nested view types
 * in @/types/menu.
 */

import { supabase } from '@/services/supabase';
import { logAction } from '@/services/auditService';
import { classifyDietType } from '@/utils/dietClassifier';
import type { Tables } from '@/types/database';
import type { NestedMenu, DailyView } from '@/types/menu';
import type { MatchStatus } from '@/types/food';

type Menu = Tables<'menus'>;
type MenuDay = Tables<'menu_days'>;
type MenuSlot = Tables<'menu_slots'>;
type MenuItem = Tables<'menu_items'>;
type DayOfWeek = Tables<'menu_days'>['day_of_week'];
const DAY_KEYS: DayOfWeek[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

type RawNestedMenuSlot = MenuSlot & {
  meal_type_config?: Tables<'meal_type_configs'> | null;
  meal_type_configs?: Tables<'meal_type_configs'> | null;
  items?: MenuItem[] | null;
  menu_items?: MenuItem[] | null;
};

type RawNestedMenuDay = MenuDay & {
  slots?: RawNestedMenuSlot[] | null;
  menu_slots?: RawNestedMenuSlot[] | null;
};

type RawNestedMenu = Menu & {
  days?: RawNestedMenuDay[] | null;
  menu_days?: RawNestedMenuDay[] | null;
};

/* ------------------------------------------------------------------ */
/* Internal helpers                                                   */
/* ------------------------------------------------------------------ */

function check(error: { message: string } | null, ctx: string): void {
  if (error) throw new Error(`[menuService] ${ctx}: ${error.message}`);
}

/** Format a Date as `YYYY-MM-DD` in local time (for date columns). */
function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHuman(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function normalizeNestedMenu(menu: RawNestedMenu): NestedMenu {
  const days = menu.days ?? menu.menu_days ?? [];

  return {
    ...menu,
    days: days.map((day) => {
      const slots = day.slots ?? day.menu_slots ?? [];

      return {
        ...day,
        slots: slots.map((slot) => ({
          ...slot,
          meal_type_config: slot.meal_type_config ?? slot.meal_type_configs ?? null,
          items: slot.items ?? slot.menu_items ?? [],
        })),
      };
    }),
  } as NestedMenu;
}

/* ------------------------------------------------------------------ */
/* 1. Week boundaries                                                 */
/* ------------------------------------------------------------------ */

/** Returns midnight on the Monday of the week containing `date`. */
export function getWeekStartDate(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const dayOfWeek = d.getDay(); // 0 = Sunday … 6 = Saturday
  const daysSinceMonday = (dayOfWeek + 6) % 7; // Mon→0 … Sun→6
  d.setDate(d.getDate() - daysSinceMonday);
  console.log('[menuService] getWeekStartDate', {
    inputDate: date,
    returnedMondayDate: d,
    returnedMondayDateString: toDateString(d),
  });
  return d;
}

/* ------------------------------------------------------------------ */
/* 2. Get or create the week's menu                                   */
/* ------------------------------------------------------------------ */

export async function getOrCreateWeekMenu(
  orgId: string,
  weekStart: Date,
  createdBy: string,
): Promise<Menu> {
  const weekStartStr = toDateString(weekStart);

  const { data: created, error: insertError } = await supabase
    .from('menus')
    .upsert(
      {
        organization_id: orgId,
        week_start_date: weekStartStr,
        name: `Week of ${formatHuman(weekStart)}`,
        created_by: createdBy,
      },
      { onConflict: 'organization_id,week_start_date', ignoreDuplicates: true },
    )
    .select('*')
    .maybeSingle();
  check(insertError, 'getOrCreateWeekMenu/upsert');
  if (created) return created as Menu;

  const { data: existing, error: selectError } = await supabase
    .from('menus')
    .select('*')
    .eq('organization_id', orgId)
    .eq('week_start_date', weekStartStr)
    .single();
  check(selectError, 'getOrCreateWeekMenu/select-existing');
  return existing as Menu;
}

/* ------------------------------------------------------------------ */
/* 3. Fetch the full nested menu tree for a week                      */
/* ------------------------------------------------------------------ */

export async function getMenuForWeek(
  orgId: string,
  weekStart: Date,
): Promise<NestedMenu | null> {
  const weekStartStr = toDateString(weekStart);

  // Embedded resources are aliased to match NestedMenu:
  // days → menu_days, slots → menu_slots, meal_type_config → meal_type_configs,
  // items → menu_items.
  const { data, error } = await supabase
    .from('menus')
    .select(
      `
      *,
      days:menu_days (
        *,
        slots:menu_slots (
          *,
          meal_type_config_id,
          meal_type_config:meal_type_configs (
            id,
            name,
            display_order
          ),
          items:menu_items (
            id,
            food_name_raw,
            calories,
            protein,
            carbs,
            fats,
            match_status,
            display_order,
            global_food_id,
            org_food_id,
            diet_type
          )
        )
      )
    `,
    )
    .eq('organization_id', orgId)
    .eq('week_start_date', weekStartStr)
    .maybeSingle();
  console.log('[menuService] menus SELECT raw result', {
    orgId,
    weekStart,
    weekStartStr,
    data,
    error,
  });
  check(error, 'getMenuForWeek');
  if (!data) return null;

  return normalizeNestedMenu(data as unknown as RawNestedMenu);
}

/* ------------------------------------------------------------------ */
/* 4. Fetch today's day view                                          */
/* ------------------------------------------------------------------ */

export async function getMenuForToday(orgId: string): Promise<DailyView | null> {
  const today = new Date();
  const weekStart = getWeekStartDate(today);
  const weekStartStr = toDateString(weekStart);

  console.log('[menuService] getMenuForToday week lookup', {
    orgId,
    today,
    weekStart,
    weekStartStr,
  });

  const menu = await getMenuForWeek(orgId, weekStart);
  if (!menu) return null;

  const todayStr = toDateString(today);
  const todayDayOfWeek = DAY_KEYS[(today.getDay() + 6) % 7];
  const day = menu.days.find((d) => d.date === todayStr);
  console.log('[menuService] getMenuForToday day lookup', {
    todayStr,
    dayOfWeekUsed: todayDayOfWeek,
    menuDays: menu.days,
    foundDay: day ?? null,
  });
  if (!day) return null;

  return {
    date: day.date,
    day_of_week: day.day_of_week,
    menu,
    slots: day.slots,
  };
}

/* ------------------------------------------------------------------ */
/* 5 & 6. Menu days                                                   */
/* ------------------------------------------------------------------ */

export async function addMenuDay(
  menuId: string,
  dayOfWeek: DayOfWeek,
  date: Date,
): Promise<MenuDay> {
  const { data, error } = await supabase
    .from('menu_days')
    .insert({ menu_id: menuId, day_of_week: dayOfWeek, date: toDateString(date) })
    .select('*')
    .single();
  check(error, 'addMenuDay');
  return data as MenuDay;
}

/** Idempotent: returns the existing day for that date or creates it. */
export async function ensureMenuDay(
  menuId: string,
  dayOfWeek: DayOfWeek,
  date: Date,
): Promise<MenuDay> {
  const dateStr = toDateString(date);

  const { data: existing, error } = await supabase
    .from('menu_days')
    .select('*')
    .eq('menu_id', menuId)
    .eq('date', dateStr)
    .maybeSingle();
  check(error, 'ensureMenuDay/select');
  if (existing) return existing;

  return addMenuDay(menuId, dayOfWeek, date);
}

/* ------------------------------------------------------------------ */
/* 7. Menu slots                                                      */
/* ------------------------------------------------------------------ */

export async function addMenuSlot(
  menuDayId: string,
  mealTypeConfigId: string,
  displayOrder: number,
): Promise<MenuSlot> {
  const { data, error } = await supabase
    .from('menu_slots')
    .insert({
      menu_day_id: menuDayId,
      meal_type_config_id: mealTypeConfigId,
      display_order: displayOrder,
    })
    .select('*')
    .single();
  check(error, 'addMenuSlot');
  return data as MenuSlot;
}

/* ------------------------------------------------------------------ */
/* 8. Menu items                                                      */
/* ------------------------------------------------------------------ */

export async function addMenuItem(
  menuSlotId: string,
  params: {
    foodNameRaw: string;
    globalFoodId?: string;
    orgFoodId?: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    matchStatus: MatchStatus;
    displayOrder: number;
  },
): Promise<MenuItem> {
  const { data, error } = await supabase
    .from('menu_items')
    .insert({
      menu_slot_id: menuSlotId,
      food_name_raw: params.foodNameRaw,
      diet_type: classifyDietType(params.foodNameRaw),
      global_food_id: params.globalFoodId ?? null,
      org_food_id: params.orgFoodId ?? null,
      // Macros are snapshotted onto the item so historical menus stay accurate
      // even if the referenced food is later edited.
      calories: params.calories,
      protein: params.protein,
      carbs: params.carbs,
      fats: params.fats,
      match_status: params.matchStatus,
      display_order: params.displayOrder,
    })
    .select('*')
    .single();
  check(error, 'addMenuItem');
  return data as MenuItem;
}

export async function deleteMenuItem(
  menuItemId: string,
  actorUserId: string,
  orgId: string,
): Promise<void> {
  const { error } = await supabase.from('menu_items').delete().eq('id', menuItemId);
  check(error, 'deleteMenuItem');

  await logAction({
    action: 'menu_item.delete',
    orgId,
    actorUserId,
    targetId: menuItemId,
  });
}

export async function updateMenuItemMacros(
  menuItemId: string,
  macros: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    matchStatus: MatchStatus;
  },
  actorUserId: string,
  orgId: string,
): Promise<void> {
  const { error } = await supabase
    .from('menu_items')
    .update({
      calories: macros.calories,
      protein: macros.protein,
      carbs: macros.carbs,
      fats: macros.fats,
      match_status: macros.matchStatus,
    })
    .eq('id', menuItemId);
  check(error, 'updateMenuItemMacros');

  await logAction({
    action: 'menu_item.update',
    orgId,
    actorUserId,
    targetId: menuItemId,
    metadata: macros,
  });
}
