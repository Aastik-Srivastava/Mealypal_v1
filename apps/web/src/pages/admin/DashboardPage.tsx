import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { getAllMetrics } from '@/services/analyticsService';
import type { OrgMetrics } from '@/services/analyticsService';
import { getOrgAuditLog } from '@/services/auditService';
import type { AuditLogEntry } from '@/services/auditService';
import { getMenuForWeek } from '@/services/menuService';
import { getLocalDateString, getWeekStartDate } from '@/utils/date';
import type { NestedMenu } from '@/types/menu';
import useCountUp from '@/hooks/useCountUp';
import Skeleton from '@/components/ui/Skeleton';

function countDaysSetUp(menu: NestedMenu | null): number {
  if (!menu) return 0;
  return menu.days.filter((d) => d.slots.some((s) => s.items.length > 0)).length;
}

function actionBadgeClass(action: string): string {
  if (action.startsWith('org_food')) return 'bg-purple-500/15 text-purple-300';
  if (action.startsWith('member')) return 'bg-amber-500/15 text-amber-300';
  if (action.startsWith('menu')) return 'bg-[#EAF4EC] text-[#3A7D52]';
  if (action.startsWith('org')) return 'bg-[#EAF4EC] text-[#3A7D52]';
  return 'bg-[#EAF4EC] text-[#555555]';
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatToday(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const firstName = useAuthStore((s) => s.profile?.full_name?.split(/\s+/)[0] ?? null);
  const weekStart = getWeekStartDate(new Date());
  const weekStartKey = getLocalDateString(weekStart);
  const { data: weekMenu } = useQuery({
    queryKey: ['adminMenu', orgId, weekStartKey],
    queryFn: () => {
      if (!orgId) throw new Error('Organization is unavailable.');
      return getMenuForWeek(orgId, weekStart);
    },
    enabled: Boolean(orgId),
  });

  const [metrics, setMetrics] = useState<OrgMetrics | null>(null);
  const [recent, setRecent] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    // Resilient: one failing section shouldn't blank the whole dashboard.
    const [m, audit] = await Promise.allSettled([
      getAllMetrics(orgId),
      getOrgAuditLog(orgId),
    ]);
    if (m.status === 'fulfilled') setMetrics(m.value);
    if (audit.status === 'fulfilled') setRecent(audit.value.slice(0, 5));
    setIsLoading(false);
  }, [orgId]);

  const daysSetUp = weekMenu === undefined ? null : countDaysSetUp(weekMenu);

  useEffect(() => {
    load();
  }, [load]);

  const proteinColor = (pct: number) =>
    pct >= 80 ? 'text-[#3A7D52]' : pct >= 50 ? 'text-amber-400' : 'text-red-400';

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      {/* Welcome */}
      <header className="mb-6">
        <h1 className="text-xl font-semibold">Welcome back{firstName ? `, ${firstName}` : ''}</h1>
        <p className="mt-0.5 text-sm text-[#555555]">{formatToday()}</p>
      </header>

      {/* Metric summary */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniCard label="Members" value={metrics?.totalMembers} loading={isLoading && !metrics} />
        <MiniCard label="Active (7d)" value={metrics?.activeMembers} loading={isLoading && !metrics} />
        <MiniCard label="Meals today" value={metrics?.mealsToday} loading={isLoading && !metrics} />
        <MiniCard
          label="Avg protein"
          value={metrics?.avgProteinPct}
          suffix="%"
          valueClassName={metrics ? proteinColor(metrics.avgProteinPct) : undefined}
          loading={isLoading && !metrics}
        />
      </div>

      {/* This week's menu status */}
      <div className="mb-6 rounded-xl border border-[#E8EDE8] bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#555555]">This Week&rsquo;s Menu</h2>
            <p className="mt-1 text-2xl font-semibold">
              <CountUpNumber value={daysSetUp} />
              <span className="text-base font-normal text-[#7A857A]"> / 7 days set up</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/menu')}
            className="shrink-0 rounded-lg border border-[#E8EDE8] px-3 py-2 text-sm font-medium text-[#1A1A1A] hover:bg-white"
          >
            View Menu Builder
          </button>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EAF4EC]">
          <div
            className="h-full rounded-full bg-[#4CAF6A]"
            style={{ width: `${((daysSetUp ?? 0) / 7) * 100}%`, transition: 'width 400ms ease' }}
          />
        </div>
      </div>

      {/* Quick actions */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <QuickAction label="Build This Week's Menu" onClick={() => navigate('/admin/menu')} />
        <QuickAction label="Manage Members" onClick={() => navigate('/admin/members')} />
        <QuickAction label="View Analytics" onClick={() => navigate('/admin/analytics')} />
      </div>

      {/* Recent activity */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-[#555555]">Recent activity</h2>
        <div className="rounded-xl border border-[#E8EDE8] bg-white">
          {isLoading && recent.length === 0 ? (
            <div className="space-y-2 p-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[#555555]">No admin activity recorded yet</p>
          ) : (
            <ul className="divide-y divide-[#E8EDE8]">
              {recent.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${actionBadgeClass(e.action)}`}>
                    {e.action}
                  </span>
                  <span className="truncate text-[#555555]">{e.actorName ?? '—'}</span>
                  <span className="ml-auto shrink-0 text-xs text-[#7A857A]">{shortTime(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function MiniCard({
  label,
  value,
  suffix = '',
  valueClassName,
  loading,
}: {
  label: string;
  value?: number | null;
  suffix?: string;
  valueClassName?: string;
  loading?: boolean;
}) {
  const count = useCountUp(value);

  return (
    <div className="rounded-xl border border-[#E8EDE8] bg-white p-3">
      <p className="text-[11px] uppercase tracking-wide text-[#7A857A]">{label}</p>
      {loading ? (
        <Skeleton className="mt-1.5 h-6 w-14" />
      ) : (
        <p className={`mt-1 text-xl font-semibold leading-none ${valueClassName ?? 'text-[#1A1A1A]'}`}>
          {value == null ? '—' : `${count.toLocaleString()}${suffix}`}
        </p>
      )}
    </div>
  );
}

function CountUpNumber({ value }: { value: number | null | undefined }) {
  const count = useCountUp(value);
  return <>{value == null ? '—' : count.toLocaleString()}</>;
}

function QuickAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-[#E8EDE8] bg-white px-4 py-3 text-left text-sm font-medium text-[#1A1A1A] transition hover:border-[#4CAF6A] hover:text-[#3A7D52]"
    >
      {label}
    </button>
  );
}
