import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import useMenuStore from '@/stores/menuStore';
import {
  addMenuItem,
  addMenuSlot,
  deleteMenuItem,
  ensureMenuDay,
  getOrCreateWeekMenu,
  getWeekStartDate,
} from '@/services/menuService';
import {
  matchFood,
  type Food,
  type FoodSource,
  type MatchResult,
  type MatchStatus,
  type OrgFood,
} from '@/services/foodService';
import { downloadTemplate, parseMenuCSV, type CSVParseResult } from '@/utils/csvParser';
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

/** Inline pending "add food" session for a single meal slot. */
type Pending = {
  mealTypeId: string;
  dayIndex: number;
  rawName: string;
  result: MatchResult;
  mode: 'match' | 'fallback' | 'manual';
};

export default function MenuBuilderPage() {
  const user = useAuthStore((s) => s.user);
  const activeOrg = useOrgStore((s) => s.activeOrg);
  const mealTypes = useOrgStore((s) => s.mealTypes);

  const currentWeekMenu = useMenuStore((s) => s.currentWeekMenu);
  const menuLoading = useMenuStore((s) => s.isLoading);
  const menuError = useMenuStore((s) => s.error);
  const fetchWeekMenu = useMenuStore((s) => s.fetchWeekMenu);

  const orgId = activeOrg?.id;
  const userId = user?.id;

  const [weekStart, setWeekStart] = useState<Date>(() => getWeekStartDate(new Date()));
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---- Data loading: ensure + fetch the week menu on load / org / week change ----
  useEffect(() => {
    if (!orgId || !userId) return;
    let cancelled = false;

    (async () => {
      setBusy(true);
      setLocalError(null);
      try {
        await getOrCreateWeekMenu(orgId, weekStart, userId);
        if (!cancelled) await fetchWeekMenu(orgId, weekStart);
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
  }, [orgId, userId, weekStart, fetchWeekMenu]);

  const refresh = useCallback(async () => {
    if (orgId) await fetchWeekMenu(orgId, weekStart);
  }, [orgId, weekStart, fetchWeekMenu]);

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
    const result = await parseMenuCSV(file);
    setCsvResult(result);
  }, []);

  const handleProcessCsv = useCallback(async () => {
    if (!csvResult || !orgId) return;
    setCsvProcessing(true);
    const log: string[] = [];
    try {
      for (const row of csvResult.validRows) {
        const mealType = mealTypes.find(
          (m) => m.name.toLowerCase() === row.meal_type.toLowerCase(),
        );
        if (!mealType) {
          log.push(`Row ${row.rowNumber}: unknown meal type "${row.meal_type}" — skipped.`);
          continue;
        }
        const dayIndex = DAY_KEYS.indexOf(row.day_of_week as (typeof DAY_KEYS)[number]);
        if (dayIndex < 0) {
          log.push(`Row ${row.rowNumber}: invalid day "${row.day_of_week}" — skipped.`);
          continue;
        }

        const match = await matchFood(row.food_name, orgId);
        const matched =
          match.status === 'matched_global' || match.status === 'matched_local'
            ? match
            : null;

        const macros = {
          calories: row.calories ?? matched?.food?.calories ?? 0,
          protein: row.protein ?? matched?.food?.protein ?? 0,
          carbs: row.carbs ?? matched?.food?.carbs ?? 0,
          fats: row.fats ?? matched?.food?.fats ?? 0,
        };

        // Status: matched if resolved; manual if the CSV supplied macros; otherwise unmatched.
        const status: MatchStatus = matched
          ? matched.status
          : row.calories != null
            ? 'manual'
            : 'unmatched';

        await insertItem({
          mealType,
          dayIndex,
          foodNameRaw: row.food_name,
          food: matched?.food,
          source: matched?.source,
          status,
          macros,
        });
        log.push(`Row ${row.rowNumber}: added "${row.food_name}" (${status}).`);
      }
      await refresh();
      setCsvResult(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (e) {
      log.push(`Stopped: ${e instanceof Error ? e.message : 'processing failed'}`);
    } finally {
      setCsvLog(log);
      setCsvProcessing(false);
    }
  }, [csvResult, orgId, mealTypes, insertItem, refresh]);

  // ---- Guards ----
  if (!activeOrg) {
    return <div className="p-6 text-slate-300">Select an organization to build its menu.</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">Menu Builder</h1>
          <button
            type="button"
            onClick={() => downloadTemplate()}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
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
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50"
          >
            ← Previous
          </button>
          <span className="text-sm font-medium text-slate-200">{formatWeekRange(weekStart)}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50"
          >
            Next →
          </button>
        </div>

        {/* Section 2 — Day tabs */}
        <div className="flex gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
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
                  ? 'bg-green-600 text-white'
                  : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {menuLoading && <div className="text-sm text-slate-400">Loading menu…</div>}

        {/* Section 3 — Meal slot sections */}
        {mealTypes.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-6 text-sm text-slate-400">
            No meal types configured for this organization yet.
          </div>
        ) : (
          mealTypes.map((mealType) => {
            const items = slotFor(mealType)?.items ?? [];
            const isPendingHere = pending?.mealTypeId === mealType.id;
            return (
              <section
                key={mealType.id}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4"
              >
                <h2 className="mb-3 text-base font-semibold text-slate-100">{mealType.name}</h2>

                {/* Items */}
                <div className="space-y-2">
                  {items.length === 0 && (
                    <p className="text-sm text-slate-500">No items yet.</p>
                  )}
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-slate-800/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm text-slate-100">{item.food_name_raw}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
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
                        className="shrink-0 rounded-md px-2 py-1 text-slate-500 hover:bg-slate-700 hover:text-red-400 disabled:opacity-50"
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
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 outline-none focus:border-green-500"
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
                        <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-800/40 p-3">
                          <p className="text-xs text-slate-400">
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
                              className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-500"
                            >
                              Enter macros manually
                            </button>
                            <button
                              type="button"
                              onClick={() => clearAdd(mealType.id)}
                              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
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
        <section className="rounded-xl border border-slate-800 bg-slate-900">
          <button
            type="button"
            onClick={() => setCsvOpen((o) => !o)}
            className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-200"
          >
            <span>Bulk upload via CSV</span>
            <span className="text-slate-500">{csvOpen ? '▲' : '▼'}</span>
          </button>

          {csvOpen && (
            <div className="space-y-3 border-t border-slate-800 p-4">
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
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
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
                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-800/60 text-slate-400">
                          <tr>
                            <th className="px-2 py-1.5">Day</th>
                            <th className="px-2 py-1.5">Meal</th>
                            <th className="px-2 py-1.5">Food</th>
                            <th className="px-2 py-1.5">kcal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {csvResult.validRows.map((row) => (
                            <tr key={row.rowNumber} className="border-t border-slate-800">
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
                    className="rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-500 disabled:opacity-50"
                  >
                    {csvProcessing
                      ? 'Processing…'
                      : `Process CSV (${csvResult.validRows.length} rows)`}
                  </button>
                </div>
              )}

              {csvLog.length > 0 && (
                <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-400">
                  {csvLog.map((line, i) => (
                    <div key={i}>{line}</div>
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
    matched_global: 'bg-green-500/15 text-green-400',
    matched_local: 'bg-blue-500/15 text-blue-400',
    manual: 'bg-amber-500/15 text-amber-400',
    unmatched: 'bg-slate-600/30 text-slate-400',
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