import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import useMealStore from '@/stores/mealStore';
import useMenuStore from '@/stores/menuStore';
import { useOrgStore } from '@/stores/orgStore';
import { useGoals } from '@/hooks/useGoals';
import MealSlot from '@/components/menu/MealSlot';
import CustomFoodForm from '@/components/menu/CustomFoodForm';
import MacroRing from '@/components/charts/Macroring';

function formatToday(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export default function TodayMenuPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const orgName = useOrgStore((s) => s.activeOrg?.name);

  const todaySlots = useMenuStore((s) => s.todaySlots);
  const menuLoading = useMenuStore((s) => s.isLoading);
  const menuError = useMenuStore((s) => s.error);
  const fetchTodayMenu = useMenuStore((s) => s.fetchTodayMenu);

  const confirmedItemIds = useMealStore((s) => s.confirmedItemIds);
  const customItems = useMealStore((s) => s.customItems);
  const dailyTotals = useMealStore((s) => s.dailyTotals);
  const mealError = useMealStore((s) => s.error);
  const fetchToday = useMealStore((s) => s.fetchToday);
  const logItem = useMealStore((s) => s.logItem);
  const removeItemLog = useMealStore((s) => s.removeItemLog);
  const addCustomItem = useMealStore((s) => s.addCustomItem);
  const removeCustomItem = useMealStore((s) => s.removeCustomItem);

  // targets is null until the member has set goals / finished onboarding.
  const { targets } = useGoals();

  // Per-item spinner state lives here (the store only tracks a global flag).
  const [loadingItemIds, setLoadingItemIds] = useState<Set<string>>(new Set());
  // Which slot's "add custom" sheet is open (null = closed).
  const [customFormSlot, setCustomFormSlot] = useState<string | null>(null);

  // Load menu first, then logs — logged-item macros are derived from the
  // menu in todaySlots. Re-runs whenever the active org changes.
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      await fetchTodayMenu(orgId);
      if (!cancelled) await fetchToday(orgId);
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId, fetchTodayMenu, fetchToday]);

  async function handleToggle(menuItemId: string) {
    if (!orgId) return;
    const wasConfirmed = confirmedItemIds.has(menuItemId);

    setLoadingItemIds((s) => new Set(s).add(menuItemId));
    try {
      if (wasConfirmed) {
        await removeItemLog(menuItemId);
      } else {
        await logItem(menuItemId, orgId);
      }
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
    if (!customFormSlot) return;
    await addCustomItem({
      mealTypeName: customFormSlot,
      foodName: data.foodName,
      calories: data.calories,
      proteinG: data.proteinG,
    });
    setCustomFormSlot(null);
  }

  const slots = todaySlots
    ? [...todaySlots.slots].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
    : [];

  const error = menuError ?? mealError;

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-16 pt-6 text-white">
      {/* ---- Top: daily progress ---- */}
      <header className="mb-6">
        <p className="text-sm text-slate-400">{formatToday()}</p>
        <h1 className="mt-0.5 text-xl font-semibold">Today&rsquo;s Progress</h1>
      </header>

      {targets ? (
        <div className="mb-8 grid grid-cols-4 gap-2">
          <MacroRing label="Calories" current={dailyTotals.calories} target={targets.targetCalories} unit="kcal" color="var(--ring-cal, #22c55e)" />
          <MacroRing label="Protein" current={dailyTotals.protein} target={targets.targetProteinG} unit="g" color="var(--ring-pro, #38bdf8)" />
          <MacroRing label="Carbs" current={dailyTotals.carbs} target={targets.targetCarbsG} unit="g" color="var(--ring-carb, #f59e0b)" />
          <MacroRing label="Fat" current={dailyTotals.fat} target={targets.targetFatG} unit="g" color="var(--ring-fat, #c084fc)" />
        </div>
      ) : (
        <div className="mb-8 rounded-xl border border-slate-700 bg-slate-800/50 px-4 py-3 text-sm text-slate-300">
          Complete your profile to see macro targets.{' '}
          <Link className="font-medium text-green-400 hover:text-green-300" to="/member/goals">
            Go to goals
          </Link>
        </div>
      )}

      {/* ---- Middle: org header + slots ---- */}
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-200">{orgName ?? "Today's Menu"}</h2>
        {/* Drop in your <OrgSwitcher /> here when ready. */}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      {menuLoading && !todaySlots ? (
        <SkeletonSlots />
      ) : slots.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-3">
          {slots.map((slot) => {
            const mealTypeName = slot.meal_type_config?.name ?? 'Meal';
            return (
              <MealSlot
                key={slot.id}
                slot={{ id: slot.id, mealTypeName, items: slot.items }}
                confirmedItemIds={confirmedItemIds}
                loadingItemIds={loadingItemIds}
                onItemToggle={handleToggle}
                onAddCustom={() => setCustomFormSlot(mealTypeName)}
                customItems={customItems.filter((c) => c.meal_type_name === mealTypeName)}
                onRemoveCustom={removeCustomItem}
              />
            );
          })}
        </div>
      )}

      {customFormSlot && (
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
        <div key={i} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-3 h-4 w-28 animate-pulse rounded bg-slate-700" />
          <div className="space-y-2">
            <div className="h-11 animate-pulse rounded-lg bg-slate-800" />
            <div className="h-11 animate-pulse rounded-lg bg-slate-800" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-10 text-center">
      <p className="text-sm text-slate-400">No menu available for today. Check back later.</p>
    </div>
  );
}
