import { useEffect, useMemo, useState } from 'react';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { useGoals } from '@/hooks/useGoals';
import { getWeeklyHistory } from '@/services/mealLogService';
import type { DailyTotals } from '@/services/mealLogService';
import WeeklyProgressChart from '@/components/charts/WeeklyProgressChart';

function isLogged(d: DailyTotals): boolean {
  return d.calories > 0 || d.protein > 0;
}

function dayLabel(logDate: string): string {
  const d = new Date(`${logDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return logDate;
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`;
}

export default function ProgressPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  // targets is null until the member has completed onboarding / set goals.
  const { targets } = useGoals();

  const [data, setData] = useState<DailyTotals[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !orgId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    (async () => {
      try {
        const history = await getWeeklyHistory(userId, orgId);
        if (!cancelled) setData(history);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load your progress.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, orgId]);

  // Oldest → newest, so the chart and the streak walk in date order.
  const days = useMemo(
    () => [...data].sort((a, b) => a.logDate.localeCompare(b.logDate)),
    [data],
  );

  const stats = useMemo(() => {
    const logged = days.filter(isLogged);

    // Streak: consecutive logged days counting back from the most recent.
    let streak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (isLogged(days[i])) streak++;
      else break;
    }

    const avgCalories = logged.length
      ? Math.round(logged.reduce((s, d) => s + d.calories, 0) / logged.length)
      : null;
    const avgProtein = logged.length
      ? Math.round(logged.reduce((s, d) => s + d.protein, 0) / logged.length)
      : null;

    const best = logged.reduce<DailyTotals | null>(
      (acc, d) => (acc === null || d.protein > acc.protein ? d : acc),
      null,
    );

    return { streak, avgCalories, avgProtein, best };
  }, [days]);

  // Targets may be null; only build chart data when we have them.
  const chartData = useMemo(
    () =>
      targets
        ? days.map((d) => ({
            date: d.logDate,
            calories: d.calories,
            protein: d.protein,
            calorieTarget: targets.targetCalories,
            proteinTarget: targets.targetProteinG,
          }))
        : [],
    [days, targets],
  );

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-16 pt-6 text-white">
      <h1 className="mb-5 text-xl font-semibold">My Progress</h1>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      {isLoading ? (
        <Skeleton />
      ) : (
        <>
          {!targets && (
            <div className="mb-6 rounded-xl border border-slate-700 bg-slate-800/50 px-4 py-3 text-sm text-slate-300">
              Set your nutrition goals to see targets, progress bars, and your weekly chart.
            </div>
          )}

          {/* ---- Summary stat cards (don't require targets) ---- */}
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard
              label="Logging streak"
              value={`${stats.streak}`}
              sub={stats.streak === 1 ? 'day' : 'days'}
            />
            <StatCard label="Avg calories" value={stats.avgCalories ?? '—'} sub="kcal / day" />
            <StatCard label="Avg protein" value={stats.avgProtein ?? '—'} sub="g / day" />
            <StatCard
              label="Best protein day"
              value={stats.best ? Math.round(stats.best.protein) : '—'}
              sub={stats.best ? `g · ${dayLabel(stats.best.logDate)}` : '—'}
            />
          </div>

          {/* ---- Weekly chart (needs targets to normalize) ---- */}
          {targets && (
            <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-300">Calories vs target</h2>
              <WeeklyProgressChart data={chartData} />
            </section>
          )}

          {/* ---- Per-day breakdown ---- */}
          <section>
            <h2 className="mb-3 text-sm font-semibold text-slate-300">Daily breakdown</h2>
            <div className="space-y-2">
              {days.map((d) => {
                const logged = isLogged(d);
                return (
                  <div
                    key={d.logDate}
                    className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2.5"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-200">{dayLabel(d.logDate)}</span>
                      {!logged && <span className="text-xs text-slate-500">No logs</span>}
                    </div>

                    <MetricRow
                      name="Calories"
                      value={Math.round(d.calories)}
                      target={targets ? Math.round(targets.targetCalories) : null}
                      unit="kcal"
                      color="#22c55e"
                    />
                    <MetricRow
                      name="Protein"
                      value={Math.round(d.protein)}
                      target={targets ? Math.round(targets.targetProteinG) : null}
                      unit="g"
                      color="#38bdf8"
                    />
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold leading-none text-white">{value}</p>
      <p className="mt-1 text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}

function MetricRow({
  name,
  value,
  target,
  unit,
  color,
}: {
  name: string;
  value: number;
  target: number | null;
  unit: string;
  color: string;
}) {
  const hasTarget = target != null && target > 0;
  const pct = hasTarget ? Math.min((value / target) * 100, 100) : 0;
  const over = hasTarget && value > target;

  return (
    <div className="mb-1.5 last:mb-0">
      <div className="mb-0.5 flex justify-between text-[11px] text-slate-400">
        <span>{name}</span>
        <span className={over ? 'text-amber-400' : ''}>
          {value}
          {hasTarget ? ` / ${target}` : ''} {unit}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700">
        {hasTarget && (
          <div
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              background: over ? '#f59e0b' : color,
              transition: 'width 400ms ease',
            }}
          />
        )}
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-800" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl bg-slate-800" />
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-800" />
        ))}
      </div>
    </div>
  );
}