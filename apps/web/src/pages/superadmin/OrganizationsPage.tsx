import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/services/supabase';

// Matches the direct-table access pattern used in orgService.
const db = supabase as unknown as { from: (table: string) => any };

interface OrgRow {
  id: string;
  name: string;
  org_code: string;
  org_type: string | null;
  description: string | null;
  created_at: string;
  memberCount: number;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function OrganizationsPage() {
  const [search, setSearch] = useState('');
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      let q = db.from('organizations').select('*').order('created_at', { ascending: false });
      if (search.trim()) q = q.ilike('name', `%${search.trim()}%`);
      const { data: orgRows, error: orgErr } = await q;
      if (orgErr) throw new Error(orgErr.message);

      const rows = (orgRows ?? []) as Array<Omit<OrgRow, 'memberCount'>>;
      const orgIds = rows.map((o) => o.id);

      // Tally active members per org in a single query.
      const countByOrg = new Map<string, number>();
      if (orgIds.length > 0) {
        const { data: members, error: memErr } = await db
          .from('org_members')
          .select('organization_id')
          .eq('is_active', true)
          .in('organization_id', orgIds);
        if (memErr) throw new Error(memErr.message);
        for (const m of members ?? []) {
          countByOrg.set(m.organization_id, (countByOrg.get(m.organization_id) ?? 0) + 1);
        }
      }

      setOrgs(rows.map((o) => ({ ...o, memberCount: countByOrg.get(o.id) ?? 0 })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load organizations.');
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <h1 className="mb-5 text-xl font-semibold">Organizations</h1>

      <div className="mb-4 max-w-sm">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name…"
          className="w-full rounded-md border border-[#E8EDE8] bg-[#F7F9F6] px-3 py-2 text-sm text-[#1A1A1A] placeholder:text-[#8A948A] outline-none focus:border-[#4CAF6A]"
        />
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#E8EDE8]">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-white text-xs uppercase tracking-wide text-[#7A857A]">
            <tr>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Org Code</th>
              <th className="px-3 py-2.5 font-medium">Type</th>
              <th className="px-3 py-2.5 font-medium">Description</th>
              <th className="px-3 py-2.5 font-medium">Members</th>
              <th className="px-3 py-2.5 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8EDE8]">
            {isLoading ? (
              <SkeletonRows cols={6} />
            ) : orgs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-12 text-center text-[#555555]">
                  No organizations found.
                </td>
              </tr>
            ) : (
              orgs.map((o) => (
                <tr key={o.id} className="bg-white/40 hover:bg-[#F7F9F6]">
                  <td className="px-3 py-2.5 font-medium text-[#1A1A1A]">{o.name}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#3A7D52]">
                    {o.org_code}
                  </td>
                  <td className="px-3 py-2.5 text-[#555555]">{o.org_type ?? '—'}</td>
                  <td className="max-w-[20rem] truncate px-3 py-2.5 text-[#555555]">
                    {o.description ?? '—'}
                  </td>
                  <td className="px-3 py-2.5 text-[#1A1A1A]">{o.memberCount}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#555555]">
                    {formatDate(o.created_at)}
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

function SkeletonRows({ cols }: { cols: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <tr key={i} aria-hidden="true" className="bg-white/40">
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-white" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}