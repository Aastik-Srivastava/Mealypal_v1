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
      <span className="rounded-full border border-green-500/40 bg-green-500/10 px-2.5 py-1 text-xs font-semibold text-green-300">
        Global
      </span>
    );
  }

  return (
    <span className="rounded-full border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-300">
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
    <div className="rounded-lg border border-slate-700 bg-slate-800 p-5 text-white shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{food.name}</h3>
          <p className="mt-1 text-sm text-slate-400">{statusLabels[status]}</p>
        </div>
        <SourceBadge source={source} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5">
          <dt className="text-xs text-slate-400">Calories</dt>
          <dd className="mt-1 text-lg font-semibold text-green-400">
            {food.calories}
            <span className="ml-1 text-sm font-normal text-slate-400">kcal</span>
          </dd>
        </div>
        <div className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5">
          <dt className="text-xs text-slate-400">Protein</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.protein}
            <span className="ml-1 text-sm font-normal text-slate-400">g</span>
          </dd>
        </div>
        <div className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5">
          <dt className="text-xs text-slate-400">Carbs</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.carbs}
            <span className="ml-1 text-sm font-normal text-slate-400">g</span>
          </dd>
        </div>
        <div className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5">
          <dt className="text-xs text-slate-400">Fat</dt>
          <dd className="mt-1 text-lg font-semibold">
            {food.fats}
            <span className="ml-1 text-sm font-normal text-slate-400">g</span>
          </dd>
        </div>
      </dl>

      {food.serving_label ? (
        <p className="mt-3 text-sm text-slate-400">Serving: {food.serving_label}</p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          className="rounded-md border border-slate-700 px-4 py-2.5 font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          onClick={onReject}
        >
          Different Food
        </button>
        <button
          type="button"
          className="rounded-md bg-green-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400"
          onClick={onConfirm}
        >
          Use This
        </button>
      </div>
    </div>
  );
}

export default MatchCard;
