import { useState } from 'react';

import FoodItem from '@/components/menu/FoodItem';
import type { Tables } from '@/types/database';

type MenuItem = Tables<'menu_items'>;
type MealLogCustomItem = Tables<'meal_log_custom_items'>;

interface MealSlotProps {
  slot: { id: string; mealTypeName: string; items: MenuItem[] };
  confirmedItemCounts: Map<string, number>;
  loadingItemIds: Set<string>;
  onItemLog: (menuItemId: string) => void;
  onRemoveLastServing: (menuItemId: string) => void;
  onAddCustom: () => void;
  canLog?: boolean;
  customItems?: MealLogCustomItem[];
  onRemoveCustom?: (id: string) => void;
  emphasizeMacros?: boolean;
}

export default function MealSlot({
  slot,
  confirmedItemCounts,
  loadingItemIds,
  onItemLog,
  onRemoveLastServing,
  onAddCustom,
  canLog = true,
  customItems = [],
  onRemoveCustom,
  emphasizeMacros = false,
}: MealSlotProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Logged calories in this slot: confirmed menu items + all custom items.
  const loggedCalories =
    slot.items
      .reduce((sum, item) => sum + item.calories * (confirmedItemCounts.get(item.id) ?? 0), 0) +
    customItems.reduce((sum, c) => sum + (c.calories ?? 0), 0);

  const itemCount = slot.items.length + customItems.length;

  return (
    <section className="overflow-hidden rounded-xl border border-[#E8EDE8] bg-white">
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#1A1A1A]">{slot.mealTypeName}</h2>
          <p className="text-xs text-[#555555]">
            {itemCount} item{itemCount === 1 ? '' : 's'} · {Math.round(loggedCalories)} kcal logged
          </p>
        </div>
        <ChevronIcon collapsed={collapsed} />
      </button>

      {!collapsed && (
        <div className="space-y-2 border-t border-[#E8EDE8] p-3">
          {slot.items.length === 0 && customItems.length === 0 && (
            <p className="px-1 py-2 text-sm text-[#7A857A]">No items in this meal yet.</p>
          )}

          {slot.items.map((item) => (
            <FoodItem
              key={item.id}
              item={item}
              count={confirmedItemCounts.get(item.id) ?? 0}
              isLoading={loadingItemIds.has(item.id)}
              emphasizeMacros={emphasizeMacros}
              canLog={canLog}
              onLog={() => onItemLog(item.id)}
              onRemoveLastServing={() => onRemoveLastServing(item.id)}
            />
          ))}

          {customItems.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-3 rounded-lg border border-dashed border-[#D0D9D0] bg-[#F7F9F6] px-3 py-2.5"
            >
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-400">
                Custom
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-[#1A1A1A]">{c.food_name}</span>
                <span className="block text-xs text-[#555555]">{c.protein_g}g protein</span>
              </span>
              <span className="shrink-0 text-sm font-semibold text-[#1A1A1A]">
                {Math.round(c.calories)}
                <span className="ml-1 text-xs font-normal text-[#555555]">kcal</span>
              </span>
              {onRemoveCustom && (
                <button
                  type="button"
                  onClick={() => onRemoveCustom(c.id)}
                  disabled={!canLog}
                  aria-label="Remove custom item"
                  className="shrink-0 rounded-md px-1.5 py-1 text-[#7A857A] hover:bg-[#EAF4EC] hover:text-red-400"
                >
                  ×
                </button>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={onAddCustom}
            disabled={!canLog}
            className="w-full rounded-lg border border-dashed border-[#D0D9D0] px-3 py-2.5 text-sm font-medium text-[#555555] transition hover:border-[#4CAF6A] hover:text-[#3A7D52]"
          >
            + Add My Own Item
          </button>
        </div>
      )}
    </section>
  );
}

function ChevronIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      className={`h-5 w-5 shrink-0 text-[#555555] transition-transform ${collapsed ? '' : 'rotate-180'}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
