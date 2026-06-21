import type { DietType } from '@/utils/dietClassifier';

const DIET_BADGE_CONFIG: Record<
  DietType,
  { label: string; marker: string; className: string }
> = {
  veg: {
    label: 'Veg',
    marker: '🟢',
    className: 'bg-green-500/15 text-green-300 ring-green-400/30',
  },
  egg: {
    label: 'Contains Egg',
    marker: '🟡',
    className: 'bg-yellow-500/15 text-yellow-200 ring-yellow-400/30',
  },
  non_veg: {
    label: 'Non-Veg',
    marker: '🔴',
    className: 'bg-red-500/15 text-red-300 ring-red-400/30',
  },
};

type DietBadgeProps = {
  dietType: DietType;
};

export default function DietBadge({ dietType }: DietBadgeProps) {
  const config = DIET_BADGE_CONFIG[dietType];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-4 ring-1 ${config.className}`}
    >
      <span aria-hidden="true">{config.marker}</span>
      {config.label}
    </span>
  );
}
