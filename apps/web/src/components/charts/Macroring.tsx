interface MacroRingProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  /** A CSS color value (hex, rgb, or CSS var) — not a Tailwind class, since it's used as an SVG stroke. */
  color: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: { box: 56, stroke: 5, value: 'text-xs', unit: 'text-[9px]', caption: 'text-[10px]' },
  md: { box: 72, stroke: 6, value: 'text-sm', unit: 'text-[10px]', caption: 'text-[11px]' },
  lg: { box: 96, stroke: 8, value: 'text-lg', unit: 'text-xs', caption: 'text-sm' },
} as const;

export default function MacroRing({
  label,
  current,
  target,
  unit,
  color,
  size = 'md',
}: MacroRingProps) {
  const { box, stroke, value, unit: unitCls, caption } = SIZES[size];
  const r = (box - stroke) / 2;
  const circumference = 2 * Math.PI * r;

  const ratio = target > 0 ? current / target : 0;
  const over = ratio > 1;
  const pct = Math.min(Math.max(ratio, 0), 1);
  const offset = circumference * (1 - pct);

  const arcColor = over ? 'var(--ring-over, #ef4444)' : color;
  const overflow = over ? Math.round(current - target) : 0;

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: box, height: box }}>
        <svg
          width={box}
          height={box}
          className="-rotate-90"
          role="img"
          aria-label={`${label}: ${Math.round(current)} of ${Math.round(target)} ${unit}`}
        >
          {/* track */}
          <circle
            cx={box / 2}
            cy={box / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-[#E8EDE8]"
          />
          {/* progress arc */}
          <circle
            cx={box / 2}
            cy={box / 2}
            r={r}
            fill="none"
            stroke={arcColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 450ms ease, stroke 300ms ease' }}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className={`font-semibold ${value} ${over ? 'text-red-400' : 'text-[#1A1A1A]'}`}>
            {Math.round(current)}
          </span>
          <span className={`${unitCls} text-[#7A857A]`}>{unit}</span>
        </div>
      </div>

      <span className={`mt-1 font-medium text-[#555555] ${caption}`}>{label}</span>
      {over ? (
        <span className={`${caption} font-medium text-red-400`}>
          +{overflow} {unit} over
        </span>
      ) : (
        <span className={`${caption} text-[#7A857A]`}>
          / {Math.round(target)} {unit}
        </span>
      )}
    </div>
  );
}
