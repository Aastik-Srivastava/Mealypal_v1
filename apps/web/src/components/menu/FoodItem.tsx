import DietBadge from '@/components/menu/DietBadge';
import type { Tables } from '@/types/database';

type MenuItem = Tables<'menu_items'>;

interface FoodItemProps {
  item: MenuItem;
  isConfirmed: boolean;
  onToggle: () => void;
  isLoading?: boolean;
  emphasizeMacros?: boolean;
}

export default function FoodItem({
  item,
  isConfirmed,
  onToggle,
  isLoading = false,
  emphasizeMacros = false,
}: FoodItemProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={isLoading}
      className={`relative flex w-full items-center gap-3 rounded-lg border-l-4 px-3 py-2.5 text-left transition-all duration-150 ${
        isConfirmed
          ? 'border-[#4CAF6A] bg-[#EAF4EC] text-[#1A1A1A]'
          : 'border-transparent bg-[#EAF4EC] text-[#555555]'
      } ${isLoading ? 'cursor-wait' : 'hover:brightness-110'}`}
    >
      <span className="shrink-0">{isConfirmed ? <CheckIcon /> : <EmptyCircleIcon />}</span>

      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-medium">{item.food_name_raw}</span>
          <DietBadge dietType={item.diet_type} />
        </span>
        {emphasizeMacros ? (
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-base font-semibold text-[#3A7D52]">
              {Math.round(item.calories)} kcal
            </span>
            <span className="text-sm font-semibold text-[#3A7D52]">{item.protein}g protein</span>
            <span className={`text-xs ${isConfirmed ? 'text-[#555555]' : 'text-[#555555]'}`}>
              {item.carbs}g C · {item.fats}g F
            </span>
          </span>
        ) : (
          <span className={`block text-xs ${isConfirmed ? 'text-[#555555]' : 'text-[#555555]'}`}>
            {item.protein}g P · {item.carbs}g C · {item.fats}g F
          </span>
        )}
      </span>

      <span className={`shrink-0 font-semibold ${emphasizeMacros ? 'hidden' : 'text-sm'}`}>
        {Math.round(item.calories)}
        <span className="ml-1 text-xs font-normal text-[#555555]">kcal</span>
      </span>

      {isLoading && (
        <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/50">
          <Spinner />
        </span>
      )}
    </button>
  );
}

function CheckIcon() {
  return (
    <svg
      className="h-5 w-5 text-[#3A7D52]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </svg>
  );
}

function EmptyCircleIcon() {
  return (
    <svg
      className="h-5 w-5 text-[#7A857A]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="h-5 w-5 animate-spin text-[#3A7D52]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}
