import { useState } from 'react';

import { useOrgStore } from '@/stores/orgStore';
import { useMealTypes } from '@/hooks/useMealTypes';
import {
  createMealType,
  deleteMealType,
  reorderMealTypes,
  updateMealType,
} from '@/services/mealTypeService';
import type { MealType } from '@/services/mealTypeService';

export default function MealTypeConfigPage() {
  const orgId = useOrgStore((s) => s.activeOrg?.id);
  const { mealTypes, setMealTypes, isLoading, error, refetch } = useMealTypes(orgId);

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  function clearNotices() {
    setActionError(null);
    setWarning(null);
  }

  async function commitName(mt: MealType) {
    clearNotices();
    try {
      await updateMealType(mt.id, { name: mt.name });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to rename meal type.');
      refetch(); // revert local edit to DB truth
    }
  }

  function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= mealTypes.length) return;
    const next = [...mealTypes];
    [next[index], next[j]] = [next[j], next[index]];
    setMealTypes(next);
    setDirty(true);
    clearNotices();
  }

  async function saveOrder() {
    clearNotices();
    setSaving(true);
    try {
      await reorderMealTypes(mealTypes.map((m) => m.id));
      setDirty(false);
      await refetch();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd() {
    const name = newName.trim();
    if (!name || !orgId) return;
    clearNotices();
    setAdding(true);
    try {
      const nextOrder = mealTypes.length
        ? Math.max(...mealTypes.map((m) => m.display_order)) + 1
        : 0;
      const created = await createMealType(orgId, name, nextOrder);
      setMealTypes([...mealTypes, created]);
      setNewName('');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to add meal type.');
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(mt: MealType) {
    clearNotices();
    if (mealTypes.length <= 1) {
      setWarning('At least one meal type is required.');
      return;
    }
    try {
      await deleteMealType(mt.id);
      setMealTypes(mealTypes.filter((m) => m.id !== mt.id));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Failed to delete meal type.');
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 pb-16 pt-6 text-white">
      <h1 className="text-xl font-semibold">Meal Types</h1>
      <p className="mt-1 mb-5 text-sm text-slate-400">
        Define the meal slots for your organization (e.g. Breakfast, Lunch, Pre-Workout).
      </p>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {error}
        </div>
      )}
      {actionError && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
          {actionError}
        </div>
      )}
      {warning && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-300">
          {warning}
        </div>
      )}

      {/* List */}
      <div className="space-y-2">
        {isLoading ? (
          [0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-800" />
          ))
        ) : mealTypes.length === 0 ? (
          <p className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-6 text-center text-sm text-slate-400">
            No meal types yet. Add your first one below.
          </p>
        ) : (
          mealTypes.map((mt, i) => (
            <div
              key={mt.id}
              className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
            >
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label="Move up"
                  className="text-slate-500 hover:text-white disabled:opacity-30"
                >
                  ▲
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === mealTypes.length - 1}
                  aria-label="Move down"
                  className="text-slate-500 hover:text-white disabled:opacity-30"
                >
                  ▼
                </button>
              </div>

              <input
                value={mt.name}
                onChange={(e) =>
                  setMealTypes(
                    mealTypes.map((x) => (x.id === mt.id ? { ...x, name: e.target.value } : x)),
                  )
                }
                onBlur={() => commitName(mt)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="flex-1 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm text-white outline-none focus:border-slate-700 focus:bg-slate-950"
              />

              <button
                type="button"
                onClick={() => handleDelete(mt)}
                aria-label={`Delete ${mt.name}`}
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-800 hover:text-red-400"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>

      {dirty && (
        <div className="mt-3">
          <button
            type="button"
            onClick={saveOrder}
            disabled={saving}
            className="rounded-lg bg-green-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-green-400 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Order'}
          </button>
        </div>
      )}

      {/* Add */}
      <div className="mt-6 flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleAdd();
          }}
          placeholder="New meal type (e.g. Snack)"
          className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none focus:border-green-500"
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={adding || !newName.trim()}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
        >
          {adding ? 'Adding…' : 'Add Meal Type'}
        </button>
      </div>
    </div>
  );
}