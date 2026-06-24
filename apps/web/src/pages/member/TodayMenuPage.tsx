import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import useMealStore from '@/stores/mealStore';
import useMenuStore from '@/stores/menuStore';
import { useOrgStore } from '@/stores/orgStore';
import { useGoals } from '@/hooks/useGoals';
import MealSlot from '@/components/menu/MealSlot';
import CustomFoodForm from '@/components/menu/CustomFoodForm';
import MacroRing from '@/components/charts/Macroring';
import ProteinSuggestionCard from '@/components/member/ProteinSuggestionCard';
import useAuthStore from '@/stores/authStore';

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
  const dietPreference = useAuthStore((s) => s.profile?.diet_preference ?? null);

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
  const { targets, tier, isLoading: goalsLoading } = useGoals();

  // Per-item spinner state lives here (the store only tracks a global flag).
  const [loadingItemIds, setLoadingItemIds] = useState<Set<string>>(new Set());
  // Which slot's "add custom" sheet is open (null = closed).
  const [customFormSlot, setCustomFormSlot] = useState<string | null>(null);
  const [vegetarianOnly, setVegetarianOnly] = useState(false);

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
    ? [...todaySlots.slots]
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
        .map((slot) => ({
          ...slot,
          items: vegetarianOnly
            ? slot.items.filter((item) => item.diet_type === 'veg')
            : slot.items,
        }))
    : [];
  console.log('RAW todaySlots.slots:', JSON.stringify(todaySlots?.slots?.map(s => ({ id: s.id, itemCount: s.items?.length, items: s.items }))))

  const error = menuError ?? mealError;
  const proteinGapG = targets ? Math.max(0, targets.targetProteinG - dailyTotals.protein) : 0;

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      {/* ---- Top: daily progress ---- */}
      <header className="mb-6">
        <p className="text-sm text-[#555555]">{formatToday()}</p>
        <h1 className="mt-0.5 text-xl font-semibold">Today&rsquo;s Progress</h1>
      </header>

      {goalsLoading ? (
        <div className="mb-8 grid grid-cols-4 gap-2" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-white" />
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

      {/* ---- Middle: org header + slots ---- */}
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
                emphasizeMacros={!goalsLoading && tier === 'basic'}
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
        <div key={i} className="rounded-xl border border-[#E8EDE8] bg-white p-4">
          <div className="mb-3 h-4 w-28 animate-pulse rounded bg-[#EAF4EC]" />
          <div className="space-y-2">
            <div className="h-11 animate-pulse rounded-lg bg-white" />
            <div className="h-11 animate-pulse rounded-lg bg-white" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white px-4 py-10 text-center">
      <p className="text-sm text-[#555555]">No menu available for today. Check back later.</p>
    </div>
  );
}
