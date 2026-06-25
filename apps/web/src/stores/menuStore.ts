import { create } from 'zustand';

import { getMenuForDate, getMenuForToday, getMenuForWeek } from '@/services/menuService';
import type { NestedMenu, DailyView } from '@/types/menu';

type MenuState = {
  currentWeekMenu: NestedMenu | null;
  todaySlots: DailyView | null;
  isLoading: boolean;
  error: string | null;

  fetchTodayMenu: (orgId: string) => Promise<void>;
  fetchMenuForDate: (orgId: string, date: Date) => Promise<void>;
  fetchWeekMenu: (orgId: string, weekStart: Date) => Promise<void>;
  clearMenu: () => void;
};

const useMenuStore = create<MenuState>((set) => ({
  currentWeekMenu: null,
  todaySlots: null,
  isLoading: false,
  error: null,

  fetchTodayMenu: async (orgId) => {
    set({ isLoading: true, error: null });
    try {
      const todaySlots = await getMenuForToday(orgId);
      set({ todaySlots, isLoading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to load today's menu.",
        isLoading: false,
      });
    }
  },

  fetchMenuForDate: async (orgId, date) => {
    set({ isLoading: true, error: null });
    try {
      const todaySlots = await getMenuForDate(orgId, date);
      set({ todaySlots, isLoading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to load menu for this date.',
        isLoading: false,
      });
    }
  },

  fetchWeekMenu: async (orgId, weekStart) => {
    set({ isLoading: true, error: null });
    try {
      const currentWeekMenu = await getMenuForWeek(orgId, weekStart);
      set({ currentWeekMenu, isLoading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to load the week menu.',
        isLoading: false,
      });
    }
  },

  clearMenu: () => {
    set({
      currentWeekMenu: null,
      todaySlots: null,
      isLoading: false,
      error: null,
    });
  },
}));

export default useMenuStore;
