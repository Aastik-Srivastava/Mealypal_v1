import { create } from 'zustand';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import useMenuStore from '@/stores/menuStore';
import {
  addCustomItem as addCustomItemService,
  getLogsForDate,
  getTodayString,
  logItem as logItemService,
  removeCustomItem as removeCustomItemService,
  removeItemLog as removeItemLogService,
} from '@/services/mealLogService';
import type { MacroTotals, MealLogCustomItem } from '@/services/mealLogService';
import type { NestedMenuItem } from '@/types/menu';

type MealState = {
  confirmedItemCounts: Map<string, number>;
  logIdsByMenuItemId: Map<string, string[]>;
  customItems: MealLogCustomItem[];
  dailyTotals: MacroTotals;
  isLoading: boolean;
  error: string | null;

  fetchToday: (orgId: string, date?: Date) => Promise<void>;
  fetchForDate: (orgId: string, date?: Date) => Promise<void>;
  logItem: (menuItemId: string, orgId: string) => Promise<void>;
  removeLastServing: (menuItemId: string) => Promise<void>;
  addCustomItem: (data: {
    mealTypeName: string;
    foodName: string;
    calories: number;
    proteinG: number;
  }) => Promise<void>;
  removeCustomItem: (id: string) => Promise<void>;
};

const EMPTY_TOTALS: MacroTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getConfirmedMenuItems(confirmedCounts: Map<string, number>): NestedMenuItem[] {
  const todaySlots = useMenuStore.getState().todaySlots;
  if (!todaySlots) return [];

  return todaySlots.slots.flatMap((slot) => slot.items.filter((item) => confirmedCounts.has(item.id)));
}

function recalculateTotals(
  confirmedItems: NestedMenuItem[],
  confirmedCounts: Map<string, number>,
  customItems: MealLogCustomItem[],
): MacroTotals {
  const fromMenu = confirmedItems.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories * (confirmedCounts.get(item.id) ?? 0),
      protein: acc.protein + item.protein * (confirmedCounts.get(item.id) ?? 0),
      carbs: acc.carbs + item.carbs * (confirmedCounts.get(item.id) ?? 0),
      fat: acc.fat + item.fats * (confirmedCounts.get(item.id) ?? 0),
    }),
    { ...EMPTY_TOTALS },
  );

  const fromCustom = customItems.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein_g,
      carbs: 0,
      fat: 0,
    }),
    { ...EMPTY_TOTALS },
  );

  return {
    calories: fromMenu.calories + fromCustom.calories,
    protein: fromMenu.protein + fromCustom.protein,
    carbs: fromMenu.carbs + fromCustom.carbs,
    fat: fromMenu.fat + fromCustom.fat,
  };
}

function recalculateDailyTotals(
  confirmedCounts: Map<string, number>,
  customItems: MealLogCustomItem[],
): MacroTotals {
  return recalculateTotals(getConfirmedMenuItems(confirmedCounts), confirmedCounts, customItems);
}

const useMealStore = create<MealState>((set, get) => ({
  confirmedItemCounts: new Map<string, number>(),
  logIdsByMenuItemId: new Map<string, string[]>(),
  customItems: [],
  dailyTotals: { ...EMPTY_TOTALS },
  isLoading: false,
  error: null,

  fetchToday: async (orgId, date) => {
    await get().fetchForDate(orgId, date);
  },

  fetchForDate: async (orgId, date) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;

    set({ isLoading: true, error: null });
    try {
      const logDate = date ? toDateString(date) : getTodayString();
      const { menuLogs, customLogs } = await getLogsForDate(userId, orgId, logDate);

      const confirmedItemCounts = new Map<string, number>();
      const logIdsByMenuItemId = new Map<string, string[]>();
      for (const log of menuLogs) {
        const existingLogIds = logIdsByMenuItemId.get(log.menu_item_id) ?? [];
        logIdsByMenuItemId.set(log.menu_item_id, [...existingLogIds, log.id]);
        confirmedItemCounts.set(log.menu_item_id, (confirmedItemCounts.get(log.menu_item_id) ?? 0) + 1);
      }

      set({
        confirmedItemCounts,
        logIdsByMenuItemId,
        customItems: customLogs,
        dailyTotals: recalculateDailyTotals(confirmedItemCounts, customLogs),
        isLoading: false,
      });
    } catch (e) {
      set({
        error: e instanceof Error ? e.message : 'Failed to load logs.',
        isLoading: false,
      });
    }
  },

  logItem: async (menuItemId, orgId) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;

    // Snapshot for rollback.
    const prev = {
      confirmedItemCounts: get().confirmedItemCounts,
      logIdsByMenuItemId: get().logIdsByMenuItemId,
      dailyTotals: get().dailyTotals,
    };

    const nextCounts = new Map(prev.confirmedItemCounts);
    nextCounts.set(menuItemId, (nextCounts.get(menuItemId) ?? 0) + 1);
    set({
      confirmedItemCounts: nextCounts,
      dailyTotals: recalculateDailyTotals(nextCounts, get().customItems),
      error: null,
    });

    try {
      const log = await logItemService(userId, menuItemId, orgId);
      const nextMap = new Map(get().logIdsByMenuItemId);
      nextMap.set(menuItemId, [...(nextMap.get(menuItemId) ?? []), log.id]);
      set({ logIdsByMenuItemId: nextMap });
    } catch (e) {
      set({
        confirmedItemCounts: prev.confirmedItemCounts,
        logIdsByMenuItemId: prev.logIdsByMenuItemId,
        dailyTotals: prev.dailyTotals,
        error: e instanceof Error ? e.message : 'Failed to log item.',
      });
    }
  },

  removeLastServing: async (menuItemId) => {
    const logIds = get().logIdsByMenuItemId.get(menuItemId) ?? [];
    const logId = logIds.at(-1);
    if (!logId) return;

    const prev = {
      confirmedItemCounts: get().confirmedItemCounts,
      logIdsByMenuItemId: get().logIdsByMenuItemId,
      dailyTotals: get().dailyTotals,
    };

    const nextCounts = new Map(prev.confirmedItemCounts);
    const nextCount = Math.max(0, (nextCounts.get(menuItemId) ?? 0) - 1);
    if (nextCount === 0) nextCounts.delete(menuItemId);
    else nextCounts.set(menuItemId, nextCount);

    const nextMap = new Map(prev.logIdsByMenuItemId);
    const remainingLogIds = logIds.slice(0, -1);
    if (remainingLogIds.length === 0) nextMap.delete(menuItemId);
    else nextMap.set(menuItemId, remainingLogIds);

    set({
      confirmedItemCounts: nextCounts,
      logIdsByMenuItemId: nextMap,
      dailyTotals: recalculateDailyTotals(nextCounts, get().customItems),
      error: null,
    });

    try {
      await removeItemLogService(logId);
    } catch (e) {
      set({
        confirmedItemCounts: prev.confirmedItemCounts,
        logIdsByMenuItemId: prev.logIdsByMenuItemId,
        dailyTotals: prev.dailyTotals,
        error: e instanceof Error ? e.message : 'Failed to remove log.',
      });
    }
  },

  addCustomItem: async (data) => {
    const userId = useAuthStore.getState().user?.id;
    const orgId = useOrgStore.getState().activeOrg?.id;
    if (!userId || !orgId) return;

    set({ error: null });
    try {
      const row = await addCustomItemService(userId, orgId, data);
      const customItems = [...get().customItems, row];
      set({
        customItems,
        dailyTotals: recalculateDailyTotals(get().confirmedItemCounts, customItems),
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to add custom item.' });
    }
  },

  removeCustomItem: async (id) => {
    set({ error: null });
    try {
      await removeCustomItemService(id);
      const customItems = get().customItems.filter((c) => c.id !== id);
      set({
        customItems,
        dailyTotals: recalculateDailyTotals(get().confirmedItemCounts, customItems),
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to remove custom item.' });
    }
  },
}));

export default useMealStore;
