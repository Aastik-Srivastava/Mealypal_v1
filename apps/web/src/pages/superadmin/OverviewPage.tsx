import { useEffect, useState } from 'react';

import {
  getFeatureAdoption,
  getSuperadminOverview,
  getWeeklyRetention,
  type FeatureAdoptionRow,
  type SuperadminOverview,
  type WeeklyRetention,
} from '@/services/superadminService';

const METRIC_LABELS: Array<[keyof SuperadminOverview, string]> = [
  ['totalOrganizations', 'Total Orgs'],
  ['totalStudents', 'Total Students'],
  ['dau', 'DAU'],
  ['wau', 'WAU'],
  ['newOrgsThisMonth', 'New Orgs This Month'],
  ['newStudentsThisMonth', 'New Students This Month'],
];

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatPercent(value: number): string {
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}%`;
}

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function OverviewPage() {
  const [overview, setOverview] = useState<SuperadminOverview | null>(null);
  const [features, setFeatures] = useState<FeatureAdoptionRow[]>([]);
  const [retention, setRetention] = useState<WeeklyRetention | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const [overviewData, featureData, retentionData] = await Promise.all([
          getSuperadminOverview(),
          getFeatureAdoption(),
          getWeeklyRetention(),
        ]);

        if (cancelled) return;
        setOverview(overviewData);
        setFeatures(featureData);
        setRetention(retentionData);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load overview.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Superadmin Overview</h1>
        <p className="mt-1 text-sm text-[#555555]">Global organization, student, activity, and feature health.</p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {METRIC_LABELS.map(([key, label]) => (
          <div key={key} className="rounded-lg border border-[#E8EDE8] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
            <p className="text-xs font-medium uppercase tracking-wide text-[#7A857A]">{label}</p>
            <p className="mt-3 text-3xl font-semibold text-[#1C3A2A]">
              {isLoading || !overview ? <span className="block h-9 w-24 animate-pulse rounded bg-[#F7F9F6]" /> : formatNumber(overview[key])}
            </p>
          </div>
        ))}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-base font-semibold text-[#1C3A2A]">Feature Adoption</h2>
        <div className="overflow-x-auto rounded-lg border border-[#E8EDE8] bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[#F7F9F6] text-xs uppercase tracking-wide text-[#7A857A]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Feature Name</th>
                <th className="px-3 py-2.5 font-medium">Scope</th>
                <th className="px-3 py-2.5 font-medium">% Adoption</th>
                <th className="px-3 py-2.5 font-medium">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8EDE8]">
              {isLoading ? (
                <SkeletonRows cols={4} />
              ) : features.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-10 text-center text-[#555555]">
                    No feature flags found.
                  </td>
                </tr>
              ) : (
                features.map((feature) => (
                  <tr key={feature.featureKey} className="hover:bg-[#F7F9F6]">
                    <td className="px-3 py-2.5 font-medium text-[#1A1A1A]">{feature.featureName}</td>
                    <td className="px-3 py-2.5 capitalize text-[#555555]">{feature.scope}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#1C3A2A]">
                      {formatPercent(feature.adoptionPercent)}
                    </td>
                    <td className="px-3 py-2.5 text-[#555555]">
                      {formatNumber(feature.enabledCount)} of {formatNumber(feature.totalCount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8 rounded-lg border border-[#E8EDE8] bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
        <h2 className="text-base font-semibold text-[#1C3A2A]">Weekly Retention</h2>
        {isLoading || !retention ? (
          <div className="mt-4 h-10 w-36 animate-pulse rounded bg-[#F7F9F6]" />
        ) : (
          <>
            <p className="mt-3 text-4xl font-semibold text-[#1C3A2A]">
              {formatPercent(retention.retentionPercent)}
            </p>
            <p className="mt-2 text-sm text-[#555555]">
              Users active from {formatDate(retention.recentWeekStart)} to {formatDate(retention.recentWeekEnd)} who were also active from{' '}
              {formatDate(retention.previousWeekStart)} to {formatDate(retention.previousWeekEnd)}.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function SkeletonRows({ cols }: { cols: number }) {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <tr key={i} aria-hidden="true">
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-[#F7F9F6]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
