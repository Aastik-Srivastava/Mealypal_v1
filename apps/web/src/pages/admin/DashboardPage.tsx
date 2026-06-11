import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { getAllMetrics } from '@/services/analyticsService';
import type { OrgMetrics } from '@/services/analyticsService';
import { getOrgAuditLog } from '@/services/auditService';
import type { AuditLogEntry } from '@/services/auditService';
import { getMenuForWeek, getWeekStartDate } from '@/services/menuService';
import type { NestedMenu } from '@/types/menu';

function countDaysSetUp(menu: NestedMenu | null): number {
  if (!menu) return 0;
  return menu.days.filter((d) => d.slots.some((s) => s.items.length > 0)).length;
}

function actionBadgeClass(action: string): string {
  if (action.startsWith('org_food')) return 'bg-purple-500/15 text-purple-300';
  if (action.startsWith('member')) return 'bg-amber-500/15 text-amber-300';
  if (action.startsWith('menu')) return 'bg-sky-500/15 text-sky-300';
  if (action.startsWith('org')) return 'bg-green-500/15 text-green-300';
  return 'bg-slate-600/40 text-slate-300';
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

  const [metrics, setMetrics] = useState<OrgMetrics | null>(null);
  const [daysSetUp, setDaysSetUp] = useState<number | null>(null);
  const [recent, setRecent] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    const weekStart = getWeekStartDate(new Date());
    // Resilient: one failing section shouldn't blank the whole dashboard.
    const [m, wk, audit] = await Promise.allSettled([
      getAllMetrics(orgId),
      getMenuForWeek(orgId, weekStart),
      getOrgAuditLog(orgId),
    ]);
    if (m.status === 'fulfilled') setMetrics(m.value);
    if (wk.status === 'fulfilled') setDaysSetUp(countDaysSetUp(wk.value));
    if (audit.status === 'fulfilled') setRecent(audit.value.slice(0, 5));
    setIsLoading(false);
  }, [orgId]);

  useEffect(() => {
    load();
  }, [load]);

  const proteinColor = (pct: number) =>
    pct >= 80 ? 'text-green-400' : pct >= 50 ? 'text-amber-400' : 'text-red-400';

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 text-white">
      {/* Welcome */}
      <header className="mb-6">
        <h1 className="text-xl font-semibold">Welcome back{firstName ? `, ${firstName}` : ''}</h1>
        <p className="mt-0.5 text-sm text-slate-400">{formatToday()}</p>
      </header>

      {/* Metric summary */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniCard label="Members" value={metrics ? metrics.totalMembers.toLocaleString() : '—'} loading={isLoading && !metrics} />
        <MiniCard label="Active (7d)" value={metrics ? metrics.activeMembers.toLocaleString() : '—'} loading={isLoading && !metrics} />
        <MiniCard label="Meals today" value={metrics ? metrics.mealsToday.toLocaleString() : '—'} loading={isLoading && !metrics} />
        <MiniCard
          label="Avg protein"
          value={metrics ? `${metrics.avgProteinPct}%` : '—'}
          valueClassName={metrics ? proteinColor(metrics.avgProteinPct) : undefined}
          loading={isLoading && !metrics}
        />
      </div>

      {/* This week's menu status */}
      <div className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-300">This Week&rsquo;s Menu</h2>
            <p className="mt-1 text-2xl font-semibold">
              {daysSetUp ?? '—'}
              <span className="text-base font-normal text-slate-500"> / 7 days set up</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/menu')}
            className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            View Menu Builder
          </button>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-700">
          <div
            className="h-full rounded-full bg-green-500"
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
        <h2 className="mb-3 text-sm font-semibold text-slate-300">Recent activity</h2>
        <div className="rounded-xl border border-slate-800 bg-slate-900">
          {isLoading && recent.length === 0 ? (
            <div className="space-y-2 p-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-slate-800" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-400">No admin activity recorded yet</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {recent.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${actionBadgeClass(e.action)}`}>
                    {e.action}
                  </span>
                  <span className="truncate text-slate-300">{e.actorName ?? '—'}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-500">{shortTime(e.created_at)}</span>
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
  valueClassName,
  loading,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  loading?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      {loading ? (
        <div className="mt-1.5 h-6 w-12 animate-pulse rounded bg-slate-800" />
      ) : (
        <p className={`mt-1 text-xl font-semibold leading-none ${valueClassName ?? 'text-white'}`}>{value}</p>
      )}
    </div>
  );
}

function QuickAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-left text-sm font-medium text-slate-200 transition hover:border-green-500 hover:text-green-300"
    >
      {label}
    </button>
  );
}