import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import {
  addMenuItem,
  addMenuSlot,
  deleteMenuItem,
  ensureMenuDay,
  getMenuForWeek,
  getOrCreateWeekMenu,
} from '@/services/menuService';
import { getLocalDateString, getWeekStartDate } from '@/utils/date';
import {
  matchFood,
  type Food,
  type FoodSource,
  type MatchResult,
  type MatchStatus,
  type OrgFood,
} from '@/services/foodService';
import { downloadTemplate, parseMenuCSV, type CSVParseResult, type CSVRow } from '@/utils/csvParser';
import FoodSearch from '@/components/food/FoodSearch';
import FoodForm from '@/components/food/FoodForm';
import MatchCard from '@/components/food/MatchCard';
import type { Tables } from '@/types/database';

type MealType = Tables<'meal_type_configs'>;

const DAY_KEYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function formatWeekRange(weekStart: Date): string {
  const end = addDays(weekStart, 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  return `Week of ${fmt(weekStart)} – ${fmt(end)} ${end.getFullYear()}`;
}

function dateFromQuery(value: string | null): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : getWeekStartDate(date);
}

/** Inline pending "add food" session for a single meal slot. */
type Pending = {
  mealTypeId: string;
  dayIndex: number;
  rawName: string;
  result: MatchResult;
  mode: 'match' | 'fallback' | 'manual';
};

type CsvNeedsReview = {
  rowNumber: number;
  mealTypeId: string;
  mealTypeName: string;
  dayIndex: number;
  foodNameRaw: string;
  mode: 'fallback' | 'manual';
};

type CsvPreparedRow = {
  row: CSVRow;
  mealType: MealType;
  dayIndex: number;
  slotKey: string;
};

type CsvProcessResult = {
  rowNumber: number;
  message: string;
};

const csvSlotKey = (dayIndex: number, mealTypeId: string) => `${dayIndex}-${mealTypeId}`;

export default function MenuBuilderPage() {
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const activeOrg = useOrgStore((s) => s.activeOrg);
  const mealTypes = useOrgStore((s) => s.mealTypes);
  const queryClient = useQueryClient();

  const orgId = activeOrg?.id;
  const userId = user?.id;

  const [weekStart, setWeekStart] = useState<Date>(
    () => dateFromQuery(searchParams.get('weekStart')) ?? getWeekStartDate(new Date()),
  );
  const [activeDayIndex, setActiveDayIndex] = useState<number>(() => {
    const today = (new Date().getDay() + 6) % 7; // Mon=0 … Sun=6
    return today;
  });

  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // CSV panel
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvResult, setCsvResult] = useState<CSVParseResult | null>(null);
  const [csvProcessing, setCsvProcessing] = useState(false);
  const [csvLog, setCsvLog] = useState<string[]>([]);
  const [csvNeedsReview, setCsvNeedsReview] = useState<CsvNeedsReview[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const weekStartKey = getLocalDateString(weekStart);
  const menuQuery = useQuery({
    queryKey: ['adminMenu', orgId, weekStartKey],
    queryFn: () => {
      if (!orgId) throw new Error('Organization is unavailable.');
      return getMenuForWeek(orgId, weekStart);
    },
    enabled: Boolean(orgId),
  });
  const currentWeekMenu = menuQuery.data ?? null;
  const menuLoading = menuQuery.isLoading && !menuQuery.data;
  const menuError = menuQuery.error instanceof Error ? menuQuery.error.message : null;

  const invalidateMenus = useCallback(async () => {
    if (!orgId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['menu', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['adminMenu', orgId] }),
    ]);
  }, [orgId, queryClient]);

  // Ensure the selected week exists before the editor can add days and slots.
  useEffect(() => {
    if (!orgId || !userId) return;
    let cancelled = false;

    (async () => {
      setBusy(true);
      setLocalError(null);
      try {
        await getOrCreateWeekMenu(orgId, weekStart, userId);
        if (!cancelled) await invalidateMenus();
      } catch (e) {
        if (!cancelled) {
          setLocalError(e instanceof Error ? e.message : 'Failed to load the menu.');
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orgId, userId, weekStart, invalidateMenus]);

  const refresh = useCallback(async () => {
    await invalidateMenus();
  }, [invalidateMenus]);

  // ---- Derived: the day node + per-meal-type slot lookups ----
  const dayNode = useMemo(
    () => currentWeekMenu?.days.find((d) => d.day_of_week === DAY_KEYS[activeDayIndex]) ?? null,
    [currentWeekMenu, activeDayIndex],
  );

  const slotFor = useCallback(
    (mealType: MealType) =>
      dayNode?.slots.find((s) => s.meal_type_config_id === mealType.id) ?? null,
    [dayNode],
  );

  // ---- Slot resolution (creates day/slot lazily) ----
  const ensureSlotId = useCallback(
    async (mealType: MealType, dayIndex: number): Promise<string> => {
      if (!currentWeekMenu) throw new Error('Menu not loaded yet.');
      const day = await ensureMenuDay(
        currentWeekMenu.id,
        DAY_KEYS[dayIndex],
        addDays(weekStart, dayIndex),
      );
      const existing = currentWeekMenu.days
        .find((d) => d.id === day.id)
        ?.slots.find((s) => s.meal_type_config_id === mealType.id);
      if (existing) return existing.id;
      const slot = await addMenuSlot(day.id, mealType.id, mealType.display_order ?? 0);
      return slot.id;
    },
    [currentWeekMenu, weekStart],
  );

  const insertItem = useCallback(
    async (opts: {
      mealType: MealType;
      dayIndex: number;
      foodNameRaw: string;
      food?: Food | OrgFood | null;
      source?: FoodSource;
      status: MatchStatus;
      macros?: { calories: number; protein: number; carbs: number; fats: number };
    }) => {
      const slotId = await ensureSlotId(opts.mealType, opts.dayIndex);
      const macros = opts.macros ?? {
        calories: opts.food?.calories ?? 0,
        protein: opts.food?.protein ?? 0,
        carbs: opts.food?.carbs ?? 0,
        fats: opts.food?.fats ?? 0,
      };
      const existingCount = slotFor(opts.mealType)?.items.length ?? 0;
      await addMenuItem(slotId, {
        foodNameRaw: opts.foodNameRaw,
        globalFoodId: opts.source === 'global' ? opts.food?.id : undefined,
        orgFoodId: opts.source && opts.source !== 'global' ? opts.food?.id : undefined,
        calories: macros.calories,
        protein: macros.protein,
        carbs: macros.carbs,
        fats: macros.fats,
        matchStatus: opts.status,
        displayOrder: existingCount,
      });
    },
    [ensureSlotId, slotFor],
  );

  const clearAdd = useCallback((mealTypeId: string) => {
    setInputs((prev) => ({ ...prev, [mealTypeId]: '' }));
    setPending((prev) => (prev?.mealTypeId === mealTypeId ? null : prev));
  }, []);

  // ---- Manual add: submit a typed food name ----
  const handleSubmitFood = useCallback(
    async (mealType: MealType) => {
      const rawName = (inputs[mealType.id] ?? '').trim();
      if (!rawName || !orgId) return;
      setBusy(true);
      setLocalError(null);
      try {
        const result = await matchFood(rawName, orgId);
        setPending({
          mealTypeId: mealType.id,
          dayIndex: activeDayIndex,
          rawName,
          result,
          mode:
            result.status === 'matched_global' || result.status === 'matched_local'
              ? 'match'
              : 'fallback',
        });
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Lookup failed.');
      } finally {
        setBusy(false);
      }
    },
    [inputs, orgId, activeDayIndex],
  );

  const confirmMatch = useCallback(async () => {
    if (!pending) return;
    const mealType = mealTypes.find((m) => m.id === pending.mealTypeId);
    if (!mealType) return;
    setBusy(true);
    try {
      await insertItem({
        mealType,
        dayIndex: pending.dayIndex,
        foodNameRaw: pending.rawName,
        food: pending.result.food,
        source: pending.result.source,
        status: pending.result.status,
      });
      clearAdd(mealType.id);
      await refresh();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Failed to add item.');
    } finally {
      setBusy(false);
    }
  }, [pending, mealTypes, insertItem, clearAdd, refresh]);

  const handlePick = useCallback(
    async (mealType: MealType, dayIndex: number, rawName: string, food: Food | OrgFood, source: FoodSource) => {
      setBusy(true);
      try {
        await insertItem({
          mealType,
          dayIndex,
          foodNameRaw: rawName || food.name,
          food,
          source,
          status: source === 'global' ? 'matched_global' : 'matched_local',
        });
        clearAdd(mealType.id);
        await refresh();
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Failed to add item.');
      } finally {
        setBusy(false);
      }
    },
    [insertItem, clearAdd, refresh],
  );

  const handleManualSave = useCallback(
    async (mealType: MealType, dayIndex: number, rawName: string, orgFood: OrgFood) => {
      setBusy(true);
      try {
        await insertItem({
          mealType,
          dayIndex,
          foodNameRaw: rawName || orgFood.name,
          food: orgFood,
          source: 'local',
          status: 'manual',
        });
        clearAdd(mealType.id);
        await refresh();
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Failed to add item.');
      } finally {
        setBusy(false);
      }
    },
    [insertItem, clearAdd, refresh],
  );

  const handleDeleteItem = useCallback(
    async (itemId: string) => {
      if (!orgId || !userId) return;
      setBusy(true);
      try {
        await deleteMenuItem(itemId, userId, orgId);
        await refresh();
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Failed to delete item.');
      } finally {
        setBusy(false);
      }
    },
    [orgId, userId, refresh],
  );

  // ---- CSV ----
  const handleFileSelected = useCallback(async (file: File) => {
    setCsvLog([]);
    setCsvNeedsReview([]);
    const result = await parseMenuCSV(file);
    setCsvResult(result);
  }, []);

  const handleProcessCsv = useCallback(async () => {
    if (!csvResult || !orgId) return;
    const mealTypesSnapshot = [...mealTypes];
    setCsvProcessing(true);
    setCsvNeedsReview([]);
    const logEntries: Array<{ rowNumber: number; message: string }> = [];
    const needsReview: CsvNeedsReview[] = [];
    let menuChanged = false;
    try {
      const preparedRows: CsvPreparedRow[] = [];

      for (const row of csvResult.validRows) {
        const mealType = mealTypesSnapshot.find(
          (m) => m.name.toLowerCase() === row.meal_type.toLowerCase(),
        );
        if (!mealType) {
          logEntries.push({
            rowNumber: row.rowNumber,
            message: `Row ${row.rowNumber}: unknown meal type "${row.meal_type}" — skipped.`,
          });
          continue;
        }

        const dayIndex = DAY_KEYS.indexOf(row.day_of_week as (typeof DAY_KEYS)[number]);
        if (dayIndex < 0) {
          logEntries.push({
            rowNumber: row.rowNumber,
            message: `Row ${row.rowNumber}: invalid day "${row.day_of_week}" — skipped.`,
          });
          continue;
        }

        preparedRows.push({
          row,
          mealType,
          dayIndex,
          slotKey: csvSlotKey(dayIndex, mealType.id),
        });
      }

      const slotIdsByKey = new Map<string, string>();
      const uniqueSlots = new Map<string, { mealType: MealType; dayIndex: number }>();

      for (const prepared of preparedRows) {
        if (!uniqueSlots.has(prepared.slotKey)) {
          uniqueSlots.set(prepared.slotKey, {
            mealType: prepared.mealType,
            dayIndex: prepared.dayIndex,
          });
        }
      }

      for (const [slotKey, { mealType, dayIndex }] of uniqueSlots) {
        const slotId = await ensureSlotId(mealType, dayIndex);
        menuChanged = true;
        slotIdsByKey.set(slotKey, slotId);
      }

      const displayOrderBySlotId = new Map<string, number>();
      for (const [slotKey, slotId] of slotIdsByKey) {
        const prepared = preparedRows.find((row) => row.slotKey === slotKey);
        const existingCount =
          currentWeekMenu?.days
            .find((day) => day.day_of_week === DAY_KEYS[prepared?.dayIndex ?? 0])
            ?.slots.find((slot) => slot.meal_type_config_id === prepared?.mealType.id)
            ?.items.length ?? 0;
        displayOrderBySlotId.set(slotId, existingCount);
      }

      const processRow = async (prepared: CsvPreparedRow): Promise<CsvProcessResult> => {
        const { row, mealType, dayIndex, slotKey } = prepared;
        const slotId = slotIdsByKey.get(slotKey);

        if (!slotId) {
          throw new Error(`Row ${row.rowNumber}: missing slot for "${row.meal_type}".`);
        }

        const csvMacros =
          row.calories != null && row.protein != null && row.carbs != null && row.fats != null
            ? {
                calories: row.calories,
                protein: row.protein,
                carbs: row.carbs,
                fats: row.fats,
              }
            : null;
        const match = await matchFood(row.food_name, orgId);
        const matched =
          match.status === 'matched_global' || match.status === 'matched_local'
            ? match
            : null;

        if (!csvMacros && !matched) {
          needsReview.push({
            rowNumber: row.rowNumber,
            mealTypeId: mealType.id,
            mealTypeName: mealType.name,
            dayIndex,
            foodNameRaw: row.food_name,
            mode: 'fallback',
          });
          return {
            rowNumber: row.rowNumber,
            message: `Row ${row.rowNumber}: "${row.food_name}" needs review before adding.`,
          };
        }

        const macros = csvMacros
          ? csvMacros
          : {
              calories: matched!.food!.calories,
              protein: matched!.food!.protein,
              carbs: matched!.food!.carbs,
              fats: matched!.food!.fats,
            };
        const status: MatchStatus = csvMacros ? 'manual' : matched!.status;

        const displayOrder = displayOrderBySlotId.get(slotId) ?? 0;
        displayOrderBySlotId.set(slotId, displayOrder + 1);

        await addMenuItem(slotId, {
          foodNameRaw: row.food_name,
          globalFoodId: !csvMacros && matched!.source === 'global' ? matched!.food?.id : undefined,
          orgFoodId: !csvMacros && matched!.source && matched!.source !== 'global'
            ? matched!.food?.id
            : undefined,
          calories: macros.calories,
          protein: macros.protein,
          carbs: macros.carbs,
          fats: macros.fats,
          matchStatus: status,
          displayOrder,
        });
        menuChanged = true;

        return {
          rowNumber: row.rowNumber,
          message: `Row ${row.rowNumber}: added "${row.food_name}" (${status}).`,
        };
      };

      for (let start = 0; start < preparedRows.length; start += 5) {
        const batch = preparedRows.slice(start, start + 5);
        const batchResults = await Promise.allSettled(batch.map((row) => processRow(row)));

        batchResults.forEach((result, index) => {
          const rowNumber = batch[index].row.rowNumber;

          if (result.status === 'fulfilled') {
            logEntries.push(result.value);
            return;
          }

          const errorMessage =
            result.reason instanceof Error ? result.reason.message : String(result.reason);
          logEntries.push({
            rowNumber,
            message: `Row ${rowNumber}: failed — ${errorMessage}`,
          });
        });
      }

      await refresh();
      menuChanged = false;
      setCsvResult(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (e) {
      if (menuChanged) {
        await refresh();
        menuChanged = false;
      }
      logEntries.push({
        rowNumber: Number.MAX_SAFE_INTEGER,
        message: `Stopped: ${e instanceof Error ? e.message : 'processing failed'}`,
      });
    } finally {
      setCsvLog(
        logEntries
          .sort((a, b) => a.rowNumber - b.rowNumber)
          .map((entry) => entry.message),
      );
      setCsvNeedsReview(needsReview.sort((a, b) => a.rowNumber - b.rowNumber));
      setCsvProcessing(false);
    }
  }, [csvResult, orgId, mealTypes, ensureSlotId, currentWeekMenu, refresh]);

  const removeCsvReviewRow = useCallback((rowNumber: number) => {
    setCsvNeedsReview((prev) => prev.filter((item) => item.rowNumber !== rowNumber));
  }, []);

  const setCsvReviewMode = useCallback((rowNumber: number, mode: CsvNeedsReview['mode']) => {
    setCsvNeedsReview((prev) =>
      prev.map((item) => (item.rowNumber === rowNumber ? { ...item, mode } : item)),
    );
  }, []);

  const handleCsvReviewPick = useCallback(
    async (review: CsvNeedsReview, food: Food | OrgFood, source: FoodSource) => {
      const mealType = mealTypes.find((m) => m.id === review.mealTypeId);
      if (!mealType) {
        setLocalError(`Meal type "${review.mealTypeName}" is no longer available.`);
        return;
      }
      setBusy(true);
      try {
        await insertItem({
          mealType,
          dayIndex: review.dayIndex,
          foodNameRaw: review.foodNameRaw || food.name,
          food,
          source,
          status: source === 'global' ? 'matched_global' : 'matched_local',
        });
        removeCsvReviewRow(review.rowNumber);
        setCsvLog((prev) => [
          ...prev,
          `Row ${review.rowNumber}: added "${review.foodNameRaw}" after review (${
            source === 'global' ? 'matched_global' : 'matched_local'
          }).`,
        ]);
        await refresh();
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Failed to add reviewed CSV item.');
      } finally {
        setBusy(false);
      }
    },
    [mealTypes, insertItem, removeCsvReviewRow, refresh],
  );

  const handleCsvReviewManualSave = useCallback(
    async (review: CsvNeedsReview, orgFood: OrgFood) => {
      const mealType = mealTypes.find((m) => m.id === review.mealTypeId);
      if (!mealType) {
        setLocalError(`Meal type "${review.mealTypeName}" is no longer available.`);
        return;
      }
      setBusy(true);
      try {
        await insertItem({
          mealType,
          dayIndex: review.dayIndex,
          foodNameRaw: review.foodNameRaw || orgFood.name,
          food: orgFood,
          source: 'local',
          status: 'manual',
        });
        removeCsvReviewRow(review.rowNumber);
        setCsvLog((prev) => [
          ...prev,
          `Row ${review.rowNumber}: added "${review.foodNameRaw}" after manual macro entry.`,
        ]);
        await refresh();
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : 'Failed to add reviewed CSV item.');
      } finally {
        setBusy(false);
      }
    },
    [mealTypes, insertItem, removeCsvReviewRow, refresh],
  );

  // ---- Guards ----
  if (!activeOrg) {
    return <div className="p-6 text-[#555555]">Select an organization to build its menu.</div>;
  }

  return (
    <div className="min-h-screen bg-[#F7F9F6] p-6 text-[#1A1A1A]">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">Menu Builder</h1>
          <button
            type="button"
            onClick={() => downloadTemplate()}
            className="rounded-lg border border-[#E8EDE8] px-3 py-2 text-sm font-medium text-[#555555] hover:bg-white"
          >
            Download CSV Template
          </button>
        </div>

        {(localError || menuError) && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {localError ?? menuError}
          </div>
        )}

        {/* Section 1 — Week selector */}
        <div className="flex items-center justify-between rounded-xl border border-[#E8EDE8] bg-white px-4 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            className="rounded-lg border border-[#E8EDE8] px-3 py-1.5 text-sm hover:bg-white disabled:opacity-50"
          >
            ← Previous
          </button>
          <span className="text-sm font-medium text-[#1A1A1A]">{formatWeekRange(weekStart)}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            className="rounded-lg border border-[#E8EDE8] px-3 py-1.5 text-sm hover:bg-white disabled:opacity-50"
          >
            Next →
          </button>
        </div>

        {/* Section 2 — Day tabs */}
        <div className="flex gap-1 rounded-xl border border-[#E8EDE8] bg-white p-1">
          {DAY_LABELS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setActiveDayIndex(idx);
                setPending(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                idx === activeDayIndex
                  ? 'bg-[#2D5A3D] text-white'
                  : 'text-[#555555] hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {menuLoading && <div className="text-sm text-[#555555]">Loading menu…</div>}

        {/* Section 3 — Meal slot sections */}
        {mealTypes.length === 0 ? (
          <div className="rounded-xl border border-[#E8EDE8] bg-white px-4 py-6 text-sm text-[#555555]">
            No meal types configured for this organization yet.
          </div>
        ) : (
          mealTypes.map((mealType) => {
            const items = slotFor(mealType)?.items ?? [];
            const isPendingHere = pending?.mealTypeId === mealType.id;
            return (
              <section
                key={mealType.id}
                className="rounded-xl border border-[#E8EDE8] bg-white p-4"
              >
                <h2 className="mb-3 text-base font-semibold text-[#1A1A1A]">{mealType.name}</h2>

                {/* Items */}
                <div className="space-y-2">
                  {items.length === 0 && (
                    <p className="text-sm text-[#7A857A]">No items yet.</p>
                  )}
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-white/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm text-[#1A1A1A]">{item.food_name_raw}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-[#555555]">
                          <span>{Math.round(item.calories)} kcal</span>
                          <span>·</span>
                          <span>{item.protein}g protein</span>
                          <StatusBadge status={item.match_status} />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label="Remove item"
                        className="shrink-0 rounded-md px-2 py-1 text-[#7A857A] hover:bg-[#EAF4EC] hover:text-red-400 disabled:opacity-50"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add food row */}
                <div className="mt-3">
                  <input
                    type="text"
                    value={inputs[mealType.id] ?? ''}
                    placeholder="Type a food name…"
                    disabled={busy}
                    onChange={(e) =>
                      setInputs((prev) => ({ ...prev, [mealType.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSubmitFood(mealType);
                      }
                    }}
                    onBlur={() => {
                      if ((inputs[mealType.id] ?? '').trim() && !isPendingHere) {
                        void handleSubmitFood(mealType);
                      }
                    }}
                    className="w-full rounded-[10px] border border-[#D0D9D0] bg-white px-3 py-2 text-sm text-[#1A1A1A] placeholder:text-[#8A948A] outline-none focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
                  />

                  {/* Pending match / fallback / manual */}
                  {isPendingHere && pending && (
                    <div className="mt-3 space-y-3">
                      {pending.mode === 'match' && pending.result.food && pending.result.source && (
                        <MatchCard
                          food={pending.result.food}
                          source={pending.result.source}
                          status={pending.result.status}
                          onConfirm={() => void confirmMatch()}
                          onReject={() => setPending({ ...pending, mode: 'fallback' })}
                        />
                      )}

                      {pending.mode === 'fallback' && (
                        <div className="space-y-2 rounded-lg border border-[#E8EDE8] bg-[#F7F9F6] p-3">
                          <p className="text-xs text-[#555555]">
                            No exact match. Search for the right food, or enter it manually.
                          </p>
                          <FoodSearch
                            orgId={orgId!}
                            autoFocus
                            placeholder="Search foods…"
                            onSelect={(food, source) =>
                              void handlePick(mealType, pending.dayIndex, pending.rawName, food, source)
                            }
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setPending({ ...pending, mode: 'manual' })}
                              className="rounded-lg bg-[#2D5A3D] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#4CAF6A]"
                            >
                              Enter macros manually
                            </button>
                            <button
                              type="button"
                              onClick={() => clearAdd(mealType.id)}
                              className="rounded-lg border border-[#E8EDE8] px-3 py-1.5 text-sm text-[#555555] hover:bg-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {pending.mode === 'manual' && (
                        <FoodForm
                          orgId={orgId!}
                          initialName={pending.rawName}
                          onSave={(orgFood) =>
                            void handleManualSave(mealType, pending.dayIndex, pending.rawName, orgFood)
                          }
                          onCancel={() => setPending({ ...pending, mode: 'fallback' })}
                        />
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })
        )}

        {/* Section 4 — CSV upload (collapsible) */}
        <section className="rounded-xl border border-[#E8EDE8] bg-white">
          <button
            type="button"
            onClick={() => setCsvOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-[#1A1A1A]"
          >
            <span>Bulk upload via CSV</span>
            <span className="text-[#7A857A]">{csvOpen ? '▲' : '▼'}</span>
          </button>

          {csvOpen && (
            <div className="space-y-3 border-t border-[#E8EDE8] p-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-[#E8EDE8] px-3 py-2 text-sm text-[#555555] hover:bg-white"
              >
                Upload CSV
              </button>

              {csvResult && (
                <div className="space-y-3">
                  {csvResult.errors.length > 0 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                      <p className="mb-1 font-medium">{csvResult.errors.length} row(s) with issues:</p>
                      <ul className="space-y-0.5">
                        {csvResult.errors.map((err, i) => (
                          <li key={i}>
                            Row {err.rowNumber}: {err.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {csvResult.validRows.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-[#E8EDE8]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-white/60 text-[#555555]">
                          <tr>
                            <th className="px-2 py-1.5">Day</th>
                            <th className="px-2 py-1.5">Meal</th>
                            <th className="px-2 py-1.5">Food</th>
                            <th className="px-2 py-1.5">kcal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {csvResult.validRows.map((row) => (
                            <tr key={row.rowNumber} className="border-t border-[#E8EDE8]">
                              <td className="px-2 py-1.5 capitalize">{row.day_of_week}</td>
                              <td className="px-2 py-1.5">{row.meal_type}</td>
                              <td className="px-2 py-1.5">{row.food_name}</td>
                              <td className="px-2 py-1.5">{row.calories ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={csvProcessing || csvResult.validRows.length === 0}
                    onClick={() => void handleProcessCsv()}
                    className="rounded-lg bg-[#2D5A3D] px-3 py-2 text-sm font-medium text-white hover:bg-[#4CAF6A] disabled:opacity-50"
                  >
                    {csvProcessing
                      ? 'Processing…'
                      : `Process CSV (${csvResult.validRows.length} rows)`}
                  </button>
                </div>
              )}

              {csvLog.length > 0 && (
                <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg bg-[#F7F9F6] p-3 text-xs text-[#555555]">
                  {csvLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}

              {csvNeedsReview.length > 0 && (
                <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <div>
                    <h3 className="text-sm font-semibold text-amber-200">
                      Needs review ({csvNeedsReview.length})
                    </h3>
                    <p className="mt-1 text-xs text-amber-100/70">
                      These CSV rows were not inserted because no macros were provided and no food
                      match was found.
                    </p>
                  </div>

                  {csvNeedsReview.map((review) => (
                    <div
                      key={review.rowNumber}
                      className="space-y-3 rounded-lg border border-[#E8EDE8] bg-white p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium text-[#1A1A1A]">
                            Row {review.rowNumber}: {review.foodNameRaw}
                          </div>
                          <div className="mt-0.5 text-xs text-[#555555]">
                            {DAY_LABELS[review.dayIndex]} · {review.mealTypeName}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCsvReviewMode(
                              review.rowNumber,
                              review.mode === 'manual' ? 'fallback' : 'manual',
                            )
                          }
                          className="rounded-lg border border-[#E8EDE8] px-3 py-1.5 text-xs text-[#555555] hover:bg-white"
                        >
                          {review.mode === 'manual' ? 'Search foods' : 'Enter macros'}
                        </button>
                      </div>

                      {review.mode === 'fallback' ? (
                        <FoodSearch
                          orgId={orgId!}
                          placeholder="Search foods..."
                          onSelect={(food, source) =>
                            void handleCsvReviewPick(review, food, source)
                          }
                        />
                      ) : (
                        <FoodForm
                          orgId={orgId!}
                          initialName={review.foodNameRaw}
                          onSave={(orgFood) =>
                            void handleCsvReviewManualSave(review, orgFood)
                          }
                          onCancel={() => setCsvReviewMode(review.rowNumber, 'fallback')}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: MatchStatus }) {
  const styles: Record<MatchStatus, string> = {
    matched_global: 'bg-[#EAF4EC] text-[#3A7D52]',
    matched_local: 'bg-[#EAF4EC] text-[#3A7D52]',
    manual: 'bg-amber-500/15 text-amber-400',
    unmatched: 'bg-[#EAF4EC]/30 text-[#555555]',
  };
  const labels: Record<MatchStatus, string> = {
    matched_global: 'Global',
    matched_local: 'Local',
    manual: 'Manual',
    unmatched: 'Unmatched',
  };
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}
