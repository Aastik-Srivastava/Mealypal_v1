import { useCallback, useEffect, useMemo, useState } from 'react';

import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { useOrgStore } from '@/stores/orgStore';
import {
  getAvgMacrosLogged,
  getAvgMacrosServed,
  getInstitutionalInsights,
  getMealPopularity,
  getNutritionScoreBreakdown,
  getWasteInsights,
  getWeeklyTrend,
  type InstitutionalInsights,
  type MealPopularity,
  type NutritionScoreBreakdown,
  type WasteInsight,
  type WeeklyTrendDatum,
} from '@/services/messAnalyticsService';
import type { MacroTotals } from '@/services/mealLogService';

type DashboardData = {
  servedToday: MacroTotals;
  loggedToday: MacroTotals;
  weeklyTrend: WeeklyTrendDatum[];
  nutritionScore: NutritionScoreBreakdown;
  mealPopularity: MealPopularity[];
  wasteInsights: WasteInsight[];
  institutionalInsights: InstitutionalInsights;
};

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function rangeStart(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toDateString(date);
}

function formatPct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export default function MessAnalyticsPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const { enabled: hasAnalytics, isLoading: isFlagLoading } = useFeatureFlag('org.analytics_dashboard');

  const today = useMemo(() => toDateString(new Date()), []);
  const fromDate = useMemo(() => rangeStart(29), []);

  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!orgId || !hasAnalytics) return;

    setIsLoading(true);
    setError(null);
    try {
      const [
        servedToday,
        loggedToday,
        weeklyTrend,
        nutritionScore,
        mealPopularity,
        wasteInsights,
        institutionalInsights,
      ] = await Promise.all([
        getAvgMacrosServed(orgId, today),
        getAvgMacrosLogged(orgId, today),
        getWeeklyTrend(orgId),
        getNutritionScoreBreakdown(orgId, fromDate, today),
        getMealPopularity(orgId, fromDate, today),
        getWasteInsights(orgId, fromDate, today),
        getInstitutionalInsights(orgId, fromDate, today),
      ]);

      setData({
        servedToday,
        loggedToday,
        weeklyTrend,
        nutritionScore,
        mealPopularity,
        wasteInsights,
        institutionalInsights,
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load mess analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, hasAnalytics, orgId, today]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  if (isFlagLoading) {
    return (
      <div className="mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#1A1A1A]">
        <SkeletonBlock />
      </div>
    );
  }

  if (!hasAnalytics) {
    return (
      <div className="mx-auto min-h-screen max-w-3xl px-4 pb-16 pt-6 text-[#1A1A1A]">
        <Card>
          <p className="text-sm font-semibold uppercase tracking-wide text-[#7A857A]">Professional plan</p>
          <h1 className="mt-2 text-2xl font-semibold">Unlock detailed nutrition analytics with the Professional plan</h1>
          <p className="mt-3 text-sm text-[#555555]">
            Contact us to upgrade and enable mess-level nutrition trends, meal popularity, and institutional insights.
          </p>
        </Card>
      </div>
    );
  }

  const topMeals = data?.mealPopularity.slice(0, 5) ?? [];
  const bottomMeals = data ? [...data.mealPopularity].reverse().slice(0, 5) : [];

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-[#555555]">{fromDate} to {today}</p>
          <h1 className="mt-0.5 text-2xl font-semibold">Mess Analytics</h1>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={load} isLoading={isLoading}>
          Refresh
        </Button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-600">
          {error}
        </div>
      )}

      {isLoading && !data ? (
        <SkeletonBlock />
      ) : data ? (
        <div className="space-y-5">
          <section className="grid gap-4 lg:grid-cols-2">
            <MacroComparisonCard title="Macros Served vs Logged (Today)" served={data.servedToday} logged={data.loggedToday} />
            <NutritionScoreCard score={data.nutritionScore} />
          </section>

          <Card>
            <SectionTitle title="Weekly Trend" />
            <WeeklyTrendChart data={data.weeklyTrend} />
          </Card>

          <section className="grid gap-4 lg:grid-cols-2">
            <MealPopularityTable title="Top 5 Meals" meals={topMeals} />
            <MealPopularityTable title="Bottom 5 Meals" meals={bottomMeals} />
          </section>

          {data.wasteInsights.length > 0 && (
            <Card>
              <SectionTitle title="Waste Insights" />
              <div className="space-y-2">
                {data.wasteInsights.map((insight) => (
                  <div key={insight.foodName} className="rounded-lg bg-[#F7F9F6] px-3 py-2 text-sm text-[#555555]">
                    {insight.message}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <section>
            <SectionTitle title="Institutional Insights" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Avg Protein Per Day" value={`${data.institutionalInsights.avgProteinPerDay}g`} />
              <StatCard label="Students Under Protein Target" value={`${data.institutionalInsights.pctStudentsUnderProteinTarget}%`} />
              <StatCard label="Dinner Protein Contribution" value={`${data.institutionalInsights.dinnerProteinContributionPct}%`} />
              <StatCard
                label="Weekend vs Weekday Protein"
                value={`${data.institutionalInsights.weekendVsWeekdayProteinDelta}g`}
              />
            </div>
          </section>
        </div>
      ) : (
        <Card>
          <p className="text-sm text-[#555555]">No analytics data available.</p>
        </Card>
      )}
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h2 className="mb-3 text-base font-semibold text-[#1A1A1A]">{title}</h2>;
}

function MacroComparisonCard({
  title,
  served,
  logged,
}: {
  title: string;
  served: MacroTotals;
  logged: MacroTotals;
}) {
  const rows: Array<{ label: string; key: keyof MacroTotals; unit: string }> = [
    { label: 'Calories', key: 'calories', unit: 'kcal' },
    { label: 'Protein', key: 'protein', unit: 'g' },
    { label: 'Carbs', key: 'carbs', unit: 'g' },
    { label: 'Fat', key: 'fat', unit: 'g' },
  ];

  return (
    <Card>
      <SectionTitle title={title} />
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.key}>
            <div className="mb-1 flex justify-between text-xs font-medium text-[#555555]">
              <span>{row.label}</span>
              <span>
                {logged[row.key]} / {served[row.key]} {row.unit}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EAF4EC]">
              <div
                className="h-2 rounded-full bg-[#4CAF6A]"
                style={{ width: `${Math.min(served[row.key] > 0 ? (logged[row.key] / served[row.key]) * 100 : 0, 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function NutritionScoreCard({ score }: { score: NutritionScoreBreakdown }) {
  const components = [
    ['Protein', score.protein],
    ['Consistency', score.consistency],
    ['Diversity', score.diversity],
    ['Participation', score.participation],
  ] as const;

  return (
    <Card>
      <SectionTitle title="Nutrition Score" />
      <p className="text-6xl font-bold leading-none text-[#2D5A3D]">{score.score}</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {components.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-[#F7F9F6] px-3 py-2">
            <p className="text-xs text-[#555555]">{label}</p>
            <p className="text-lg font-semibold">{value}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function WeeklyTrendChart({ data }: { data: WeeklyTrendDatum[] }) {
  const maxProtein = Math.max(1, ...data.flatMap((day) => [day.served.protein, day.logged.protein]));

  return (
    <div className="space-y-3">
      {data.map((day) => (
        <div key={day.date} className="grid grid-cols-[5rem_1fr] items-center gap-3">
          <span className="text-xs font-medium text-[#555555]">
            {new Date(`${day.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' })}
          </span>
          <div className="space-y-1">
            <TrendBar label="Served" value={day.served.protein} max={maxProtein} className="bg-[#A7D8B5]" />
            <TrendBar label="Logged" value={day.logged.protein} max={maxProtein} className="bg-[#2D5A3D]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TrendBar({
  label,
  value,
  max,
  className,
}: {
  label: string;
  value: number;
  max: number;
  className: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-[11px] text-[#7A857A]">{label}</span>
      <div className="h-2 flex-1 rounded-full bg-[#EAF4EC]">
        <div className={`h-2 rounded-full ${className}`} style={{ width: `${Math.min((value / max) * 100, 100)}%` }} />
      </div>
      <span className="w-12 text-right text-[11px] text-[#555555]">{Math.round(value)}g</span>
    </div>
  );
}

function MealPopularityTable({ title, meals }: { title: string; meals: MealPopularity[] }) {
  return (
    <Card>
      <SectionTitle title={title} />
      <div className="overflow-hidden rounded-lg border border-[#E8EDE8]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F7F9F6] text-xs uppercase text-[#7A857A]">
            <tr>
              <th className="px-3 py-2">Meal</th>
              <th className="px-3 py-2 text-right">Served</th>
              <th className="px-3 py-2 text-right">Participation</th>
            </tr>
          </thead>
          <tbody>
            {meals.length > 0 ? (
              meals.map((meal) => (
                <tr key={meal.foodName} className="border-t border-[#E8EDE8]">
                  <td className="px-3 py-2 font-medium">{meal.foodName}</td>
                  <td className="px-3 py-2 text-right text-[#555555]">{meal.timesServed}</td>
                  <td className="px-3 py-2 text-right text-[#555555]">{formatPct(meal.avgParticipationRate)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-[#555555]">
                  No meal data available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card padding="sm">
      <p className="text-xs font-medium text-[#555555]">{label}</p>
      <p className="mt-2 text-2xl font-bold text-[#1A1A1A]">{value}</p>
    </Card>
  );
}

function SkeletonBlock() {
  return (
    <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="h-40 animate-pulse rounded-xl border border-[#E8EDE8] bg-white" />
      ))}
    </div>
  );
}
