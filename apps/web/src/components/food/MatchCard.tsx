import type { Food, MatchStatus, OrgFood } from '@/services/foodService';

type MatchCardProps = {
  food: Food | OrgFood;
  source: 'global' | 'local';
  status: MatchStatus;
  onConfirm: () => void;
  onReject: () => void;
};

function SourceBadge({ source }: { source: 'global' | 'local' }) {
  if (source === 'global') {
    return (
      <span className="rounded-full border border-[#4CAF6A]/40 bg-[#EAF4EC] px-2.5 py-1 text-xs font-semibold text-[#3A7D52]">
        Global
      </span>
    );
  }

  return (
    <span className="rounded-full border border-[#4CAF6A]/40 bg-[#EAF4EC] px-2.5 py-1 text-xs font-semibold text-[#3A7D52]">
      Local
    </span>
  );
}

const statusLabels: Record<MatchStatus, string> = {
  matched_global: 'Global match',
  matched_local: 'Local match',
  manual: 'Manual entry',
  unmatched: 'Unmatched',
};

function MatchCard({ food, source, status, onConfirm, onReject }: MatchCardProps) {
  return (
    <div className="rounded-lg border border-[#E8EDE8] bg-white p-5 text-[#1A1A1A] shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{food.name}</h3>
          <p className="mt-1 text-sm text-[#555555]">{statusLabels[status]}</p>
        </div>
        <SourceBadge source={source} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5">
          <dt className="text-xs text-[#555555]">Calories</dt>
          <dd className="mt-1 text-lg font-semibold text-[#3A7D52]">
            {food.calories}
            <span className="ml-1 text-sm font-normal text-[#555555]">kcal</span>
          </dd>
        </div>
        <div className="rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5">
          <dt className="text-xs text-[#555555]">Protein</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.protein}
            <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
          </dd>
        </div>
        <div className="rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5">
          <dt className="text-xs text-[#555555]">Carbs</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.carbs}
            <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
          </dd>
        </div>
        <div className="rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5">
          <dt className="text-xs text-[#555555]">Fat</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.fats}
            <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
          </dd>
        </div>
      </dl>

      {food.serving_label ? (
        <p className="mt-3 text-sm text-[#555555]">Serving: {food.serving_label}</p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          className="rounded-md border border-[#E8EDE8] px-4 py-2.5 font-medium text-[#555555] transition hover:border-[#D0D9D0] hover:text-[#1A1A1A]"
          onClick={onReject}
        >
          Different Food
        </button>
        <button
          type="button"
          className="rounded-md bg-[#4CAF6A] px-4 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-[#5BBF6E]"
          onClick={onConfirm}
        >
          Use This
        </button>
      </div>
    </div>
  );
}

export default MatchCard;
