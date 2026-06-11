import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/services/supabase';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { addAlias } from '@/services/foodService';
import FoodSearch from '@/components/food/FoodSearch';

const db = supabase as unknown as { from: (table: string) => any };

type ScopeFilter = 'all' | 'global' | 'org';

interface AliasRow {
  id: string;
  alias: string;
  global_food_id: string | null;
  org_food_id: string | null;
  organization_id: string | null;
  created_by: string | null;
  created_at: string;
}

interface EnrichedAlias extends AliasRow {
  targetFoodName: string | null;
  createdByName: string | null;
}

interface SelectedFood {
  id: string;
  name: string;
  source: 'global' | 'local';
}

async function nameMap(table: string, ids: string[], field = 'name'): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  const uniq = [...new Set(ids.filter(Boolean))];
  if (uniq.length === 0) return m;
  const { data } = await db.from(table).select(`id, ${field}`).in('id', uniq);
  for (const r of data ?? []) m.set(r.id, r[field]);
  return m;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function FoodAliasesPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const createdBy = useAuthStore((s) => s.user?.id);

  const [filter, setFilter] = useState<ScopeFilter>('all');
  const [aliases, setAliases] = useState<EnrichedAlias[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add-alias form
  const [aliasText, setAliasText] = useState('');
  const [selectedFood, setSelectedFood] = useState<SelectedFood | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      let q = db.from('food_aliases').select('*').order('created_at', { ascending: false });
      if (filter === 'global') q = q.is('organization_id', null);
      if (filter === 'org') q = q.not('organization_id', 'is', null);
      const { data, error: err } = await q;
      if (err) throw new Error(err.message);

      const rows = (data ?? []) as AliasRow[];

      const [globalNames, orgFoodNames, creatorNames] = await Promise.all([
        nameMap('foods', rows.map((r) => r.global_food_id).filter(Boolean) as string[]),
        nameMap('org_foods', rows.map((r) => r.org_food_id).filter(Boolean) as string[]),
        nameMap('user_profiles', rows.map((r) => r.created_by).filter(Boolean) as string[], 'full_name'),
      ]);

      setAliases(
        rows.map((r) => ({
          ...r,
          targetFoodName: r.global_food_id
            ? globalNames.get(r.global_food_id) ?? null
            : r.org_food_id
              ? orgFoodNames.get(r.org_food_id) ?? null
              : null,
          createdByName: r.created_by ? creatorNames.get(r.created_by) ?? null : null,
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load aliases.');
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit() {
    if (!aliasText.trim() || !selectedFood) return;
    setSubmitting(true);
    setError(null);
    try {
      const target =
        selectedFood.source === 'global'
          ? { globalFoodId: selectedFood.id }
          : { orgFoodId: selectedFood.id };
      // Org-scoped aliases need the org id; global aliases pass undefined.
      await addAlias(target, aliasText.trim(), selectedFood.source === 'local' ? orgId : undefined, createdBy);
      setAliasText('');
      setSelectedFood(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add alias.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 text-white">
      <h1 className="mb-5 text-xl font-semibold">Food Aliases</h1>

      {/* Add alias form */}
      <div className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">Add alias</h2>
        {!orgId ? (
          <p className="text-sm text-slate-400">
            The food picker is org-scoped — select an active organization to add aliases.
          </p>
        ) : (
          <div className="space-y-3">
            <input
              type="text"
              value={aliasText}
              onChange={(e) => setAliasText(e.target.value)}
              placeholder="Alias text (e.g. “aloo” → Potato)"
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none focus:border-green-500"
            />

            {selectedFood ? (
              <div className="flex items-center justify-between rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                <span>
                  Target: <span className="font-medium text-white">{selectedFood.name}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    ({selectedFood.source === 'global' ? 'Global' : 'Org'})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedFood(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Change
                </button>
              </div>
            ) : (
              <FoodSearch
                orgId={orgId}
                placeholder="Search for the target food…"
                onSelect={(food, source) =>
                  setSelectedFood({ id: food.id, name: food.name, source })
                }
              />
            )}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !aliasText.trim() || !selectedFood}
              className="rounded-lg bg-green-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-green-400 disabled:opacity-50"
            >
              {submitting ? 'Adding…' : 'Add Alias'}
            </button>
          </div>
        )}
      </div>

      {/* Scope filter */}
      <div className="mb-3 flex gap-2">
        {(['all', 'global', 'org'] as ScopeFilter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f
                ? 'bg-green-500/15 text-green-300'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f === 'all' ? 'All' : f === 'global' ? 'Global only' : 'Org-scoped only'}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Aliases table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">Alias</th>
              <th className="px-3 py-2.5 font-medium">Target Food</th>
              <th className="px-3 py-2.5 font-medium">Scope</th>
              <th className="px-3 py-2.5 font-medium">Created By</th>
              <th className="px-3 py-2.5 font-medium">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading ? (
              <SkeletonRows cols={5} />
            ) : aliases.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-12 text-center text-slate-400">
                  No aliases yet.
                </td>
              </tr>
            ) : (
              aliases.map((a) => {
                const isGlobal = a.organization_id == null;
                return (
                  <tr key={a.id} className="bg-slate-900/40 hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-medium text-slate-100">{a.alias}</td>
                    <td className="px-3 py-2.5 text-slate-300">{a.targetFoodName ?? '—'}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                          isGlobal
                            ? 'bg-green-500/15 text-green-300'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {isGlobal ? 'Global' : 'Org'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-400">{a.createdByName ?? '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-400">
                      {formatDate(a.created_at)}
                    </td>
                  </tr>
                );
              })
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
      {[0, 1, 2, 3].map((i) => (
        <tr key={i} aria-hidden="true" className="bg-slate-900/40">
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-slate-800" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}