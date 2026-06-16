import { create } from 'zustand';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import useMenuStore from '@/stores/menuStore';
import {
  addCustomItem as addCustomItemService,
  getTodayLogs,
  logItem as logItemService,
  removeCustomItem as removeCustomItemService,
  removeItemLog as removeItemLogService,
} from '@/services/mealLogService';
import type { MacroTotals, MealLogCustomItem } from '@/services/mealLogService';
import type { NestedMenuItem } from '@/types/menu';

type MealState = {
  confirmedItemIds: Set<string>;
  logIdByMenuItemId: Map<string, string>;
  customItems: MealLogCustomItem[];
  dailyTotals: MacroTotals;
  isLoading: boolean;
  error: string | null;

  fetchToday: (orgId: string) => Promise<void>;
  logItem: (menuItemId: string, orgId: string) => Promise<void>;
  removeItemLog: (menuItemId: string) => Promise<void>;
  addCustomItem: (data: {
    mealTypeName: string;
    foodName: string;
    calories: number;
    proteinG: number;
  }) => Promise<void>;
  removeCustomItem: (id: string) => Promise<void>;
};

const EMPTY_TOTALS: MacroTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

function getConfirmedMenuItems(confirmedIds: Set<string>): NestedMenuItem[] {
  const todaySlots = useMenuStore.getState().todaySlots;
  if (!todaySlots) return [];

  return todaySlots.slots.flatMap((slot) =>
    slot.items.filter((item) => confirmedIds.has(item.id)),
  );
}

function recalculateTotals(
  confirmedItems: NestedMenuItem[],
  customItems: MealLogCustomItem[],
): MacroTotals {
  const fromMenu = confirmedItems.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fats,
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
  confirmedIds: Set<string>,
  customItems: MealLogCustomItem[],
): MacroTotals {
  return recalculateTotals(getConfirmedMenuItems(confirmedIds), customItems);
}

const useMealStore = create<MealState>((set, get) => ({
  confirmedItemIds: new Set<string>(),
  logIdByMenuItemId: new Map<string, string>(),
  customItems: [],
  dailyTotals: { ...EMPTY_TOTALS },
  isLoading: false,
  error: null,

  fetchToday: async (orgId) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;

    set({ isLoading: true, error: null });
    try {
      const { menuLogs, customLogs } = await getTodayLogs(userId, orgId);

      const confirmedItemIds = new Set<string>();
      const logIdByMenuItemId = new Map<string, string>();
      for (const log of menuLogs) {
        confirmedItemIds.add(log.menu_item_id);
        logIdByMenuItemId.set(log.menu_item_id, log.id);
      }

      set({
        confirmedItemIds,
        logIdByMenuItemId,
        customItems: customLogs,
        dailyTotals: recalculateDailyTotals(confirmedItemIds, customLogs),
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
      confirmedItemIds: get().confirmedItemIds,
      logIdByMenuItemId: get().logIdByMenuItemId,
      dailyTotals: get().dailyTotals,
    };

    // Optimistic: mark logged + recompute totals immediately.
    const nextIds = new Set(prev.confirmedItemIds);
    nextIds.add(menuItemId);
    set({
      confirmedItemIds: nextIds,
      dailyTotals: recalculateDailyTotals(nextIds, get().customItems),
      error: null,
    });

    try {
      const log = await logItemService(userId, menuItemId, orgId);
      const nextMap = new Map(get().logIdByMenuItemId);
      nextMap.set(menuItemId, log.id);
      set({ logIdByMenuItemId: nextMap });
    } catch (e) {
      set({
        confirmedItemIds: prev.confirmedItemIds,
        logIdByMenuItemId: prev.logIdByMenuItemId,
        dailyTotals: prev.dailyTotals,
        error: e instanceof Error ? e.message : 'Failed to log item.',
      });
    }
  },

  removeItemLog: async (menuItemId) => {
    const logId = get().logIdByMenuItemId.get(menuItemId);
    if (!logId) return;

    const prev = {
      confirmedItemIds: get().confirmedItemIds,
      logIdByMenuItemId: get().logIdByMenuItemId,
      dailyTotals: get().dailyTotals,
    };

    // Optimistic removal.
    const nextIds = new Set(prev.confirmedItemIds);
    nextIds.delete(menuItemId);
    const nextMap = new Map(prev.logIdByMenuItemId);
    nextMap.delete(menuItemId);
    set({
      confirmedItemIds: nextIds,
      logIdByMenuItemId: nextMap,
      dailyTotals: recalculateDailyTotals(nextIds, get().customItems),
      error: null,
    });

    try {
      await removeItemLogService(logId);
    } catch (e) {
      set({
        confirmedItemIds: prev.confirmedItemIds,
        logIdByMenuItemId: prev.logIdByMenuItemId,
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
        dailyTotals: recalculateDailyTotals(get().confirmedItemIds, customItems),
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
        dailyTotals: recalculateDailyTotals(get().confirmedItemIds, customItems),
      });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to remove custom item.' });
    }
  },
}));

export default useMealStore;
