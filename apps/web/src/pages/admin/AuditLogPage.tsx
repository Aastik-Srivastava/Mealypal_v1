import { useCallback, useEffect, useState } from 'react';

import { useOrgStore } from '@/stores/orgStore';
import { getOrgAuditLog } from '@/services/auditService';
import type { AuditLogEntry } from '@/services/auditService';

function actionBadgeClass(action: string): string {
  // Order matters: org_food must be checked before org.
  if (action.startsWith('org_food')) return 'bg-purple-500/15 text-purple-300';
  if (action.startsWith('member')) return 'bg-amber-500/15 text-amber-300';
  if (action.startsWith('menu')) return 'bg-sky-500/15 text-sky-300';
  if (action.startsWith('org')) return 'bg-green-500/15 text-green-300';
  return 'bg-slate-600/40 text-slate-300';
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function shortId(id: string | null): string {
  if (!id) return '';
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

function detailsText(metadata: unknown): string {
  if (metadata == null) return '—';
  if (typeof metadata === 'string') return metadata;
  try {
    const s = JSON.stringify(metadata);
    return s.length > 60 ? `${s.slice(0, 60)}…` : s;
  } catch {
    return '—';
  }
}

export default function AuditLogPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('');

  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    setError(null);
    try {
      const rows = await getOrgAuditLog(orgId, {
        from: from || undefined,
        to: to || undefined,
        action: action.trim() || undefined,
      });
      setEntries(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the audit log.');
    } finally {
      setIsLoading(false);
    }
  }, [orgId, from, to, action]);

  // Fetch on mount + whenever filters change (debounced so typing the action
  // filter doesn't fire a request per keystroke).
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 text-white">
      <h1 className="mb-5 text-xl font-semibold">Audit Log</h1>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-400">From</span>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-green-500"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-400">To</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-green-500"
          />
        </label>
        <label className="block min-w-[10rem] flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-400">Action</span>
          <input
            type="text"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. menu, member.remove"
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none focus:border-green-500"
          />
        </label>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">Time</th>
              <th className="px-3 py-2.5 font-medium">Actor</th>
              <th className="px-3 py-2.5 font-medium">Action</th>
              <th className="px-3 py-2.5 font-medium">Target</th>
              <th className="px-3 py-2.5 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading ? (
              <SkeletonRows />
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-12 text-center text-slate-400">
                  No admin activity recorded yet
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="bg-slate-900/40 hover:bg-slate-800/40">
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                    {formatTime(e.created_at)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-200">{e.actorName ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${actionBadgeClass(
                        e.action,
                      )}`}
                    >
                      {e.action}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-400">
                    {e.target_table ? (
                      <span>
                        {e.target_table}
                        {e.target_id && (
                          <span className="ml-1 text-slate-500">· {shortId(e.target_id)}</span>
                        )}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="max-w-[16rem] truncate px-3 py-2.5 font-mono text-xs text-slate-400">
                    {detailsText(e.metadata)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <tr key={i} aria-hidden="true" className="bg-slate-900/40">
          {[0, 1, 2, 3, 4].map((j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-slate-800" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}