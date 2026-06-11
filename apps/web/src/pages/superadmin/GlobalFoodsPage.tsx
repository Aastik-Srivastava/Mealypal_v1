import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/services/supabase';

const db = supabase as unknown as { from: (table: string) => any };
const PAGE_SIZE = 20;

interface FoodRow {
  id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  serving_label: string | null;
  // NOTE: requires a `verified boolean` column on `foods` (see message). Undefined until added.
  verified?: boolean | null;
}

type FoodInput = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  serving_label: string | null;
};

export default function GlobalFoodsPage() {
  const [term, setTerm] = useState('');
  const [foods, setFoods] = useState<FoodRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<FoodRow | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      let q = db.from('foods').select('*', { count: 'exact' });
      if (term.trim()) q = q.ilike('name', `%${term.trim()}%`);
      q = q.order('name', { ascending: true }).range(from, to);
      const { data, error: err, count } = await q;
      if (err) throw new Error(err.message);
      setFoods((data ?? []) as FoodRow[]);
      setTotal(count ?? 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load foods.');
    } finally {
      setIsLoading(false);
    }
  }, [page, term]);

  // Reset to first page whenever the search term changes.
  useEffect(() => {
    setPage(0);
  }, [term]);

  // Debounced fetch on mount / page / term change.
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function handleSave(input: FoodInput) {
    setError(null);
    try {
      if (editTarget) {
        const { error: err } = await db.from('foods').update(input).eq('id', editTarget.id);
        if (err) throw new Error(err.message);
      } else {
        const { error: err } = await db.from('foods').insert(input);
        if (err) throw new Error(err.message);
      }
      setFormOpen(false);
      setEditTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save food.');
    }
  }

  async function toggleVerified(food: FoodRow) {
    setError(null);
    const next = !food.verified;
    // Optimistic flip.
    setFoods((fs) => fs.map((f) => (f.id === food.id ? { ...f, verified: next } : f)));
    try {
      const { error: err } = await db.from('foods').update({ verified: next }).eq('id', food.id);
      if (err) throw new Error(err.message);
    } catch (e) {
      // Roll back and surface (most likely the `verified` column doesn't exist yet).
      setFoods((fs) => fs.map((f) => (f.id === food.id ? { ...f, verified: food.verified } : f)));
      setError(e instanceof Error ? e.message : 'Failed to update verified status.');
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 pb-16 pt-6 text-white">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Global Food Database</h1>
        <button
          type="button"
          onClick={() => {
            setEditTarget(null);
            setFormOpen(true);
          }}
          className="rounded-lg bg-green-500 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-green-400"
        >
          + Add Food
        </button>
      </div>

      <div className="mb-4 max-w-sm">
        <input
          type="text"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search global foods…"
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none focus:border-green-500"
        />
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Cal</th>
              <th className="px-3 py-2.5 font-medium">Protein</th>
              <th className="px-3 py-2.5 font-medium">Carbs</th>
              <th className="px-3 py-2.5 font-medium">Fat</th>
              <th className="px-3 py-2.5 font-medium">Serving</th>
              <th className="px-3 py-2.5 font-medium">Source</th>
              <th className="px-3 py-2.5 font-medium">Verified</th>
              <th className="px-3 py-2.5 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading ? (
              <SkeletonRows cols={9} />
            ) : foods.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-12 text-center text-slate-400">
                  No foods found.
                </td>
              </tr>
            ) : (
              foods.map((f) => (
                <tr key={f.id} className="bg-slate-900/40 hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-medium text-slate-100">{f.name}</td>
                  <td className="px-3 py-2.5 text-slate-300">{Math.round(f.calories)}</td>
                  <td className="px-3 py-2.5 text-slate-300">{f.protein}g</td>
                  <td className="px-3 py-2.5 text-slate-300">{f.carbs}g</td>
                  <td className="px-3 py-2.5 text-slate-300">{f.fats}g</td>
                  <td className="px-3 py-2.5 text-slate-400">{f.serving_label ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-block rounded-full bg-green-500/15 px-2 py-0.5 text-xs font-medium text-green-300">
                      Global
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleVerified(f)}
                      className={`inline-flex h-5 w-9 items-center rounded-full transition ${
                        f.verified ? 'bg-green-500' : 'bg-slate-600'
                      }`}
                      aria-pressed={!!f.verified}
                      aria-label={f.verified ? 'Verified' : 'Not verified'}
                    >
                      <span
                        className={`h-4 w-4 rounded-full bg-white transition-transform ${
                          f.verified ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditTarget(f);
                        setFormOpen(true);
                      }}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
        <span>
          {total} food{total === 1 ? '' : 's'}
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-md border border-slate-700 px-3 py-1.5 disabled:opacity-40"
          >
            Prev
          </button>
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => (p + 1 < totalPages ? p + 1 : p))}
            disabled={page + 1 >= totalPages}
            className="rounded-md border border-slate-700 px-3 py-1.5 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {formOpen && (
        <GlobalFoodForm
          initial={editTarget}
          onSave={handleSave}
          onClose={() => {
            setFormOpen(false);
            setEditTarget(null);
          }}
        />
      )}
    </div>
  );
}

function GlobalFoodForm({
  initial,
  onSave,
  onClose,
}: {
  initial: FoodRow | null;
  onSave: (input: FoodInput) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [calories, setCalories] = useState(initial ? String(initial.calories) : '');
  const [protein, setProtein] = useState(initial ? String(initial.protein) : '');
  const [carbs, setCarbs] = useState(initial ? String(initial.carbs) : '');
  const [fats, setFats] = useState(initial ? String(initial.fats) : '');
  const [serving, setServing] = useState(initial?.serving_label ?? '');
  const [err, setErr] = useState<string | null>(null);

  function num(v: string): number | null {
    if (v.trim() === '') return null;
    const n = Number(v);
    return Number.isNaN(n) || n < 0 ? null : n;
  }

  function submit() {
    if (!name.trim()) return setErr('Name is required.');
    const cal = num(calories);
    const pro = num(protein);
    const carb = num(carbs);
    const fat = num(fats);
    if (cal === null || pro === null || carb === null || fat === null) {
      return setErr('Calories, protein, carbs, and fat must be valid numbers.');
    }
    onSave({
      name: name.trim(),
      calories: cal,
      protein: pro,
      carbs: carb,
      fats: fat,
      serving_label: serving.trim() || null,
    });
  }

  const inputCls =
    'w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none focus:border-green-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <h3 className="mb-4 text-lg font-semibold">{initial ? 'Edit food' : 'Add global food'}</h3>

        <div className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" autoFocus className={inputCls} />
          <div className="grid grid-cols-2 gap-3">
            <input value={calories} onChange={(e) => setCalories(e.target.value)} type="number" min="0" placeholder="Calories (kcal)" className={inputCls} />
            <input value={protein} onChange={(e) => setProtein(e.target.value)} type="number" min="0" placeholder="Protein (g)" className={inputCls} />
            <input value={carbs} onChange={(e) => setCarbs(e.target.value)} type="number" min="0" placeholder="Carbs (g)" className={inputCls} />
            <input value={fats} onChange={(e) => setFats(e.target.value)} type="number" min="0" placeholder="Fat (g)" className={inputCls} />
          </div>
          <input value={serving} onChange={(e) => setServing(e.target.value)} placeholder="Serving label (optional)" className={inputCls} />
        </div>

        {err && <p className="mt-2 text-xs text-red-400">{err}</p>}

        <div className="mt-4 flex gap-2">
          <button type="button" onClick={submit} className="flex-1 rounded-lg bg-green-500 px-3 py-2.5 font-semibold text-slate-950 hover:bg-green-400">
            {initial ? 'Save changes' : 'Add Food'}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2.5 font-medium text-slate-300 hover:bg-slate-800">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function SkeletonRows({ cols }: { cols: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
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