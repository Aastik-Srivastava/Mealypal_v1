import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { useOrgStore } from '@/stores/orgStore';
import { useGoals } from '@/hooks/useGoals';
import { getMenuForDate } from '@/services/menuService';
import { getLocalDateString } from '@/utils/date';
import {
  addCustomItem,
  getLogsForDate,
  logItem,
  removeCustomItem,
  removeItemLog,
} from '@/services/mealLogService';
import type { MacroTotals, MealLog, MealLogCustomItem } from '@/services/mealLogService';
import type { DailyView } from '@/types/menu';
import MealSlot from '@/components/menu/MealSlot';
import CustomFoodForm from '@/components/menu/CustomFoodForm';
import MacroRing from '@/components/charts/Macroring';
import Skeleton from '@/components/ui/Skeleton';
import ProteinSuggestionCard from '@/components/member/ProteinSuggestionCard';
import CoachChat from '@/components/member/CoachChat';
import useAuthStore from '@/stores/authStore';

function formatDisplayDate(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function calculateDailyTotals(
  menuLogs: MealLog[],
  customLogs: MealLogCustomItem[],
): MacroTotals {
  return {
    calories:
      menuLogs.reduce((total, log) => total + (log.calories ?? 0), 0) +
      customLogs.reduce((total, log) => total + (log.calories ?? 0), 0),
    protein:
      menuLogs.reduce((total, log) => total + (log.protein_g ?? 0), 0) +
      customLogs.reduce((total, log) => total + (log.protein_g ?? 0), 0),
    carbs: menuLogs.reduce((total, log) => total + (log.carbs_g ?? 0), 0),
    fat: menuLogs.reduce((total, log) => total + (log.fat_g ?? 0), 0),
  };
}

export default function TodayMenuPage() {
  const queryClient = useQueryClient();
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const orgName = useOrgStore((s) => s.activeOrg?.name);
  const userId = useAuthStore((s) => s.user?.id);
  const dietPreference = useAuthStore((s) => s.profile?.diet_preference ?? null);

  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [loadingItemIds, setLoadingItemIds] = useState<Set<string>>(new Set());
  const [customFormSlot, setCustomFormSlot] = useState<string | null>(null);
  const [vegetarianOnly, setVegetarianOnly] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const todayDateString = getLocalDateString();
  const selectedDateString = getLocalDateString(selectedDate);
  const isViewingToday = selectedDateString === todayDateString;
  const menuQuery = useQuery<DailyView | null>({
    queryKey: ['menu', orgId, selectedDateString],
    queryFn: () => {
      if (!orgId) throw new Error('Organization is unavailable.');
      return getMenuForDate(orgId, selectedDate);
    },
    enabled: Boolean(orgId),
    refetchInterval: isViewingToday ? 60_000 : false,
  });
  const logsQuery = useQuery({
    queryKey: ['logs', userId, orgId, selectedDateString],
    queryFn: () => {
      if (!userId || !orgId) throw new Error('User or organization is unavailable.');
      return getLogsForDate(userId, orgId, selectedDateString);
    },
    enabled: Boolean(userId && orgId),
  });
  const todaySlots = menuQuery.data ?? null;
  const noMenuPublished = Boolean(orgId && menuQuery.data === null);
  const menuLogs = logsQuery.data?.menuLogs ?? [];
  const customItems = logsQuery.data?.customLogs ?? [];
  const confirmedItemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of menuLogs) {
      counts.set(log.menu_item_id, (counts.get(log.menu_item_id) ?? 0) + 1);
    }
    return counts;
  }, [menuLogs]);
  const dailyTotals = useMemo(
    () => calculateDailyTotals(menuLogs, customItems),
    [menuLogs, customItems],
  );
  const menuLoading = menuQuery.isLoading && menuQuery.data === undefined;

  // targets is null until the member has set goals / finished onboarding.
  const { targets, tier, isLoading: goalsLoading } = useGoals();

  const dayOptions = [
    { label: 'Yesterday', date: addDays(new Date(), -1) },
    { label: 'Today', date: new Date() },
    { label: 'Tomorrow', date: addDays(new Date(), 1) },
  ];

  async function handleLogItem(menuItemId: string) {
    if (!userId || !orgId || !isViewingToday) return;

    setLoadingItemIds((s) => new Set(s).add(menuItemId));
    setActionError(null);
    try {
      await logItem(userId, menuItemId, orgId, selectedDateString);
      await queryClient.invalidateQueries({
        queryKey: ['logs', userId, orgId, selectedDateString],
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to log item.');
    } finally {
      setLoadingItemIds((s) => {
        const next = new Set(s);
        next.delete(menuItemId);
        return next;
      });
    }
  }

  async function handleRemoveLastServing(menuItemId: string) {
    if (!isViewingToday || !userId || !orgId) return;
    const lastLog = [...menuLogs].reverse().find((log) => log.menu_item_id === menuItemId);
    if (!lastLog) return;

    setLoadingItemIds((s) => new Set(s).add(menuItemId));
    setActionError(null);
    try {
      await removeItemLog(lastLog.id);
      await queryClient.invalidateQueries({
        queryKey: ['logs', userId, orgId, selectedDateString],
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to remove log.');
    } finally {
      setLoadingItemIds((s) => {
        const next = new Set(s);
        next.delete(menuItemId);
        return next;
      });
    }
  }

  async function handleSaveCustom(data: {
    foodName: string;
    calories: number;
    proteinG: number;
  }) {
    if (!customFormSlot || !isViewingToday || !userId || !orgId) return;
    setActionError(null);
    try {
      await addCustomItem(userId, orgId, {
        mealTypeName: customFormSlot,
        foodName: data.foodName,
        calories: data.calories,
        proteinG: data.proteinG,
        logDate: selectedDateString,
      });
      await queryClient.invalidateQueries({
        queryKey: ['logs', userId, orgId, selectedDateString],
      });
      setCustomFormSlot(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to add custom item.');
    }
  }

  async function handleRemoveCustomItem(id: string) {
    if (!userId || !orgId) return;
    setActionError(null);
    try {
      await removeCustomItem(id);
      await queryClient.invalidateQueries({
        queryKey: ['logs', userId, orgId, selectedDateString],
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to remove custom item.');
    }
  }

  const slots = todaySlots
    ? [...todaySlots.slots]
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
        .map((slot) => ({
          ...slot,
          items: vegetarianOnly
            ? slot.items.filter((item) => item.diet_type === 'veg')
            : slot.items,
          customItems: customItems.filter(
            (item) => item.meal_type_name === (slot.meal_type_config?.name ?? 'Meal'),
          ),
        }))
        .filter((slot) => slot.items.length > 0 || slot.customItems.length > 0)
    : [];
  const error =
    actionError ??
    (menuQuery.error instanceof Error ? menuQuery.error.message : null) ??
    (logsQuery.error instanceof Error ? logsQuery.error.message : null);
  const proteinGapG = targets ? Math.max(0, targets.targetProteinG - dailyTotals.protein) : 0;

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      {/* ---- Top: daily progress ---- */}
      <header className="mb-6">
        <p className="text-sm text-[#555555]">{formatDisplayDate(selectedDate)}</p>
        <h1 className="mt-0.5 text-xl font-semibold">Today&rsquo;s Progress</h1>
      </header>

      {goalsLoading ? (
        <div className="mb-8 grid grid-cols-4 gap-2" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : tier !== 'basic' && targets ? (
        <>
          <div className="mb-4 grid grid-cols-4 gap-2">
            <MacroRing label="Calories" current={dailyTotals.calories} target={targets.targetCalories} unit="kcal" color="var(--ring-cal, #22c55e)" />
            <MacroRing label="Protein" current={dailyTotals.protein} target={targets.targetProteinG} unit="g" color="var(--ring-pro, #38bdf8)" />
            <MacroRing label="Carbs" current={dailyTotals.carbs} target={targets.targetCarbsG} unit="g" color="var(--ring-carb, #f59e0b)" />
            <MacroRing label="Fat" current={dailyTotals.fat} target={targets.targetFatG} unit="g" color="var(--ring-fat, #c084fc)" />
          </div>
          <ProteinSuggestionCard proteinGapG={proteinGapG} dietPreference={dietPreference} />
        </>
      ) : tier !== 'basic' ? (
        <div className="mb-8 rounded-xl border border-[#E8EDE8] bg-[#F7F9F6] px-4 py-3 text-sm text-[#555555]">
          Complete your profile to see macro targets.{' '}
          <Link className="font-medium text-[#3A7D52] hover:text-[#3A7D52]" to="/member/goals">
            Go to goals
          </Link>
        </div>
      ) : null}

      {userId && orgId && (
        <CoachChat
          key={`${userId}-${orgId}`}
          userId={userId}
          orgId={orgId}
          localDate={selectedDate}
        />
      )}

      {/* ---- Middle: org header + slots ---- */}
      <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-[#E8EDE8] bg-white p-2">
        {dayOptions.map((option) => {
          const selected = getLocalDateString(option.date) === selectedDateString;
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => setSelectedDate(option.date)}
              className={`rounded-full px-3 py-2 text-sm font-semibold transition ${
                selected
                  ? 'bg-[#4CAF6A] text-[#1A1A1A]'
                  : 'text-[#555555] hover:bg-[#EAF4EC] hover:text-[#3A7D52]'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {!isViewingToday ? (
        <div className="mb-4 rounded-xl border border-[#E8EDE8] bg-[#F7F9F6] px-4 py-3 text-sm text-[#555555]">
          Viewing {formatDisplayDate(selectedDate)} — logging is only available for today.
        </div>
      ) : null}

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[#1A1A1A]">{orgName ?? "Today's Menu"}</h2>
        <label className="inline-flex shrink-0 items-center gap-2 text-xs font-medium text-[#555555]">
          <span>Vegetarian Only</span>
          <input
            type="checkbox"
            checked={vegetarianOnly}
            onChange={(event) => setVegetarianOnly(event.target.checked)}
            className="peer sr-only"
          />
          <span className="relative h-5 w-9 rounded-full bg-[#EAF4EC] transition peer-checked:bg-[#4CAF6A]">
            <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition peer-checked:translate-x-4" />
          </span>
        </label>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      {menuLoading && !todaySlots ? (
        <SkeletonSlots />
      ) : noMenuPublished && orgId ? (
        <EmptyState isToday={isViewingToday} orgId={orgId} date={selectedDateString} />
      ) : slots.length === 0 ? (
        <EmptySlotsState />
      ) : (
        <div className="space-y-3">
          {slots.map((slot) => {
            const mealTypeName = slot.meal_type_config?.name ?? 'Meal';
            return (
              <MealSlot
                key={slot.id}
                slot={{ id: slot.id, mealTypeName, items: slot.items }}
                confirmedItemCounts={confirmedItemCounts}
                loadingItemIds={loadingItemIds}
                onItemLog={handleLogItem}
                onRemoveLastServing={handleRemoveLastServing}
                onAddCustom={() => setCustomFormSlot(mealTypeName)}
                customItems={slot.customItems}
                onRemoveCustom={handleRemoveCustomItem}
                canLog={isViewingToday}
                emphasizeMacros={!goalsLoading && tier === 'basic'}
              />
            );
          })}
        </div>
      )}

      {customFormSlot && isViewingToday && (
        <CustomFoodForm
          slotName={customFormSlot}
          onSave={handleSaveCustom}
          onClose={() => setCustomFormSlot(null)}
        />
      )}
    </div>
  );
}

function SkeletonSlots() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-xl border border-[#E8EDE8] bg-white p-4">
          <Skeleton className="mb-3 h-4 w-28" />
          <div className="space-y-2">
            <Skeleton className="h-11 rounded-lg" />
            <Skeleton className="h-11 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  isToday,
  orgId,
  date,
}: {
  isToday: boolean;
  orgId: string;
  date: string;
}) {
  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white px-4 py-10 text-center">
      <p className="text-sm text-[#555555]">
        {isToday ? 'No menu published for today' : 'No menu published for this date'}
      </p>
      {import.meta.env.DEV && isToday && (
        <p className="mt-2 text-xs text-[#888888]">
          Debug: orgId={orgId}, date={date}
        </p>
      )}
    </div>
  );
}

function EmptySlotsState() {
  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white px-4 py-10 text-center">
      <p className="text-sm text-[#555555]">No menu items available for this date</p>
    </div>
  );
}
