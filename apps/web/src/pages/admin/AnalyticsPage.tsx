import { useCallback, useEffect, useState } from 'react';

import { useOrgStore } from '@/stores/orgStore';
import { getAllMetrics } from '@/services/analyticsService';
import type { OrgMetrics } from '@/services/analyticsService';
import useCountUp from '@/hooks/useCountUp';
import Skeleton from '@/components/ui/Skeleton';

export default function AnalyticsPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);

  const [metrics, setMetrics] = useState<OrgMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    setError(null);
    try {
      const m = await getAllMetrics(orgId);
      setMetrics(m);
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    load();
  }, [load]);

  const proteinColor = (pct: number) =>
    pct >= 80 ? 'text-[#3A7D52]' : pct >= 50 ? 'text-amber-400' : 'text-red-400';

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <div className="mb-1 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Analytics</h1>
        <button
          type="button"
          onClick={load}
          disabled={isLoading}
          className="flex items-center gap-2 rounded-lg border border-[#E8EDE8] px-3 py-2 text-sm font-medium text-[#1A1A1A] transition hover:bg-white disabled:opacity-60"
        >
          {isLoading && <Spinner />}
          Refresh
        </button>
      </div>

      <p className="mb-5 h-4 text-xs text-[#7A857A]">
        {lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : ''}
      </p>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={load}
            className="shrink-0 rounded-md border border-red-500/40 px-2.5 py-1 text-xs font-medium text-red-200 hover:bg-red-500/20"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {isLoading && !metrics ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : metrics ? (
          <>
            <MetricCard
              icon={<PeopleIcon />}
              label="Total Members"
              value={metrics.totalMembers}
            />
            <MetricCard
              icon={<ActivityIcon />}
              label="Active Members (7d)"
              value={metrics.activeMembers}
              subtitle="logged in last 7 days"
            />
            <MetricCard
              icon={<MealIcon />}
              label="Meals Logged Today"
              value={metrics.mealsToday}
            />
            <MetricCard
              icon={<TargetIcon />}
              label="Avg Protein Goal"
              value={metrics.avgProteinPct}
              suffix="%"
              valueClassName={proteinColor(metrics.avgProteinPct)}
            />
          </>
        ) : (
          !error && (
            <div className="col-span-full rounded-xl border border-[#E8EDE8] bg-white px-4 py-10 text-center text-sm text-[#555555]">
              No analytics available.
            </div>
          )
        )}
      </div>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  suffix = '',
  subtitle,
  valueClassName,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
  subtitle?: string;
  valueClassName?: string;
}) {
  const count = useCountUp(value);

  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white p-4">
      <div className="mb-3 flex items-center gap-2 text-[#555555]">
        <span className="text-[#7A857A]">{icon}</span>
        <span className="text-sm font-medium">{label}</span>
      </div>
      <p className={`text-3xl font-bold leading-none ${valueClassName ?? 'text-[#1A1A1A]'}`}>
        {count.toLocaleString()}
        {suffix}
      </p>
      {subtitle && <p className="mt-1.5 text-xs text-[#7A857A]">{subtitle}</p>}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white p-4" aria-hidden="true">
      <Skeleton className="mb-3 h-4 w-32" />
      <Skeleton className="h-8 w-20" />
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}

const ICON_PROPS = {
  className: 'h-5 w-5',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function PeopleIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ActivityIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function MealIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M3 2v7c0 1.1.9 2 2 2h0a2 2 0 0 0 2-2V2M5 2v20M21 15V2a5 5 0 0 0-3 5v6c0 1.1.9 2 2 2h1Zm0 0v7" />
    </svg>
  );
}

function TargetIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </svg>
  );
}
