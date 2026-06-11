import { useState } from 'react';

interface DayDatum {
  date: string;
  calories: number;
  protein: number;
  calorieTarget: number;
  proteinTarget: number;
}

interface WeeklyProgressChartProps {
  data: DayDatum[];
}

// Internal SVG coordinate space; the chart scales to its container via viewBox.
const W = 700;
const H = 260;
const PAD_TOP = 34; // headroom for the value label above a bar
const PAD_BOTTOM = 30; // room for day labels
const PLOT_H = H - PAD_TOP - PAD_BOTTOM;

function weekday(date: string): string {
  const d = new Date(`${date}T00:00:00`); // parse as local midnight, not UTC
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

export default function WeeklyProgressChart({ data }: WeeklyProgressChartProps) {
  const [active, setActive] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-10 text-center text-sm text-slate-400">
        No data for this week yet.
      </div>
    );
  }

  const n = data.length;
  const slot = W / n;
  const barW = slot * 0.5;

  // Each bar is normalized to its own calorie target, so the 100% line is the
  // same height for every day. Headroom of 1.1 keeps full bars off the ceiling.
  const ratios = data.map((d) => (d.calorieTarget > 0 ? d.calories / d.calorieTarget : 0));
  const maxRatio = Math.max(1.1, ...ratios);
  const yFor = (ratio: number) => PAD_TOP + PLOT_H * (1 - Math.min(ratio, maxRatio) / maxRatio);
  const targetY = yFor(1);
  const baseline = PAD_TOP + PLOT_H;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Weekly calories versus target"
      >
        {/* target line */}
        <line
          x1={0}
          x2={W}
          y1={targetY}
          y2={targetY}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          className="text-slate-600"
        />
        <text x={6} y={targetY - 6} fontSize={11} className="fill-slate-500">
          Target
        </text>

        {data.map((d, i) => {
          const ratio = ratios[i];
          const cx = i * slot + slot / 2;
          const x = cx - barW / 2;
          const y = yFor(ratio);
          const h = Math.max(baseline - y, 0);
          const over = ratio > 1;
          const isActive = active === i;
          const fill = over ? '#f59e0b' : '#22c55e';

          return (
            <g
              key={d.date}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive((a) => (a === i ? null : a))}
              onClick={() => setActive((a) => (a === i ? null : i))}
              style={{ cursor: 'pointer' }}
            >
              {/* full-column hit area for easier hover/tap */}
              <rect x={i * slot} y={PAD_TOP} width={slot} height={PLOT_H} fill="transparent" />

              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx={4}
                fill={fill}
                opacity={isActive ? 1 : 0.85}
                style={{ transition: 'y 350ms ease, height 350ms ease' }}
              >
                <title>{`${weekday(d.date)}: ${Math.round(d.calories)} / ${Math.round(
                  d.calorieTarget,
                )} kcal · ${Math.round(d.protein)}g protein`}</title>
              </rect>

              {isActive && (
                <text
                  x={cx}
                  y={y - 8}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={600}
                  className="fill-white"
                >
                  {Math.round(d.calories)}
                </text>
              )}

              <text
                x={cx}
                y={H - 10}
                textAnchor="middle"
                fontSize={12}
                className={isActive ? 'fill-slate-200' : 'fill-slate-400'}
              >
                {weekday(d.date)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}