import { useState, type FormEvent } from 'react';

import Card from '@/components/ui/Card';
import {
  AgentServiceError,
  approveIngestedMenu,
  ingestMenu,
  type AgentProposalItem,
} from '@/services/agentService';
import { getWeekStartDate } from '@/services/menuService';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';

type EditableProposalItem = AgentProposalItem & { rowId: string };
type MacroField = 'calories' | 'protein' | 'carbs' | 'fats';
type TextField = 'day' | 'meal_type' | 'food';

const MACRO_FIELDS: Array<{ key: MacroField; label: string }> = [
  { key: 'calories', label: 'Calories' },
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fats', label: 'Fats' },
];

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mondayForDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return toDateInputValue(getWeekStartDate(date));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof AgentServiceError && error.status === 429) {
    return 'AI is busy, try again in a minute';
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function sourceBadge(item: AgentProposalItem): { label: string; className: string } {
  if (item.source === 'global') {
    return { label: 'Matched', className: 'bg-green-100 text-green-800' };
  }
  if (item.source === 'local') {
    return { label: 'Local', className: 'bg-blue-100 text-blue-800' };
  }
  const confidence =
    item.confidence === null ? '' : ` · ${Math.round(item.confidence * 100)}%`;
  return {
    label: `AI estimated${confidence}`,
    className: 'bg-amber-100 text-amber-800',
  };
}

function toProposalItem(row: EditableProposalItem): AgentProposalItem {
  return {
    day: row.day,
    meal_type: row.meal_type,
    food: row.food,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fats: row.fats,
    serving_label: row.serving_label,
    diet_type: row.diet_type,
    source: row.source,
    food_id: row.food_id,
    confidence: row.confidence,
    issue: row.issue,
  };
}

export default function SmartMenuUploadPage() {
  const orgId = useOrgStore((state) => state.activeOrg?.id);
  const userId = useAuthStore((state) => state.user?.id);

  const [weekStart, setWeekStart] = useState(() => toDateInputValue(getWeekStartDate(new Date())));
  const [text, setText] = useState('');
  const [image, setImage] = useState<File | undefined>();
  const [threadId, setThreadId] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableProposalItem[]>([]);
  const [loadingProposal, setLoadingProposal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [approved, setApproved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orgId || !userId) {
      setError('Your organization or user session is unavailable.');
      return;
    }
    if (!text.trim() && !image) {
      setError('Paste menu text or upload an image.');
      return;
    }

    setError(null);
    setSuccess(null);
    setThreadId(null);
    setRows([]);
    setApproved(false);
    setLoadingProposal(true);
    try {
      const result = await ingestMenu({
        orgId,
        userId,
        weekStart,
        text,
        image,
      });
      setThreadId(result.thread_id);
      setRows(result.proposal.map((item, index) => ({ ...item, rowId: `${index}-${item.food}` })));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoadingProposal(false);
    }
  }

  function updateRow(rowId: string, field: MacroField, value: string) {
    const number = value === '' ? 0 : Number(value);
    setRows((current) =>
      current.map((item) => (item.rowId === rowId ? { ...item, [field]: number } : item)),
    );
  }

  function updateTextRow(rowId: string, field: TextField, value: string) {
    setRows((current) =>
      current.map((item) => (item.rowId === rowId ? { ...item, [field]: value } : item)),
    );
  }

  async function handleApprove() {
    if (!threadId) return;
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const result = await approveIngestedMenu(
        threadId,
        rows.map(toProposalItem),
      );
      setSuccess(`Saved ${result.saved} items (${result.skipped} skipped)`);
      setApproved(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <h1 className="text-xl font-semibold">Smart Menu Upload</h1>
      <p className="mb-5 mt-1 text-sm text-[#555555]">
        Upload a weekly menu and review the AI&apos;s proposed food matches and nutrition.
      </p>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="mb-4 rounded-lg border border-green-300 bg-green-50 px-3 py-2.5 text-sm text-green-800">
          {success}
        </div>
      )}

      <Card className="mb-6">
        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium">
            Week starting
            <input
              required
              type="date"
              value={weekStart}
              onChange={(event) => {
                const value = event.target.value;
                setWeekStart(value ? mondayForDate(value) : '');
              }}
              className="mt-1 block w-full rounded-lg border border-[#D0D9D0] bg-white px-3 py-2 text-sm"
            />
            <span className="mt-1 block text-xs font-normal text-[#777777]">
              Dates are set to the Monday of that week.
            </span>
          </label>

          <label className="block text-sm font-medium">
            Menu text
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={6}
              placeholder="Paste the weekly menu here..."
              className="mt-1 block w-full rounded-lg border border-[#D0D9D0] bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block text-sm font-medium">
            Menu image <span className="font-normal text-[#777777]">(optional)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => setImage(event.target.files?.[0])}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-[#EAF4EC] file:px-4 file:py-2 file:font-semibold file:text-[#1C3A2A]"
            />
          </label>

          <button
            type="submit"
            disabled={loadingProposal || saving || !weekStart}
            className="rounded-full bg-[#2D5A3D] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#234A31] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingProposal ? 'AI is reading the menu... up to 30 seconds' : 'Submit'}
          </button>
        </form>
      </Card>

      {threadId && (
        <Card className="overflow-hidden" padding="sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E8EDE8] text-xs uppercase tracking-wide text-[#667066]">
                  <th className="px-2 py-3">Day</th>
                  <th className="px-2 py-3">Meal type</th>
                  <th className="px-2 py-3">Food</th>
                  {MACRO_FIELDS.map((field) => (
                    <th key={field.key} className="px-2 py-3">{field.label}</th>
                  ))}
                  <th className="px-2 py-3">Match</th>
                  <th className="px-2 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const badge = sourceBadge(item);
                  return (
                    <tr
                      key={item.rowId}
                      title={item.issue || undefined}
                      className={`border-b border-[#E8EDE8] last:border-0 ${
                        item.issue ? 'bg-red-50 outline outline-1 outline-red-300' : ''
                      }`}
                    >
                      <td className="px-2 py-3">
                        <input
                          type="text"
                          aria-label={`Day for ${item.food}`}
                          value={item.day}
                          onChange={(event) => updateTextRow(item.rowId, 'day', event.target.value)}
                          className="w-24 rounded border border-[#D0D9D0] px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="text"
                          aria-label={`Meal type for ${item.food}`}
                          value={item.meal_type}
                          onChange={(event) => updateTextRow(item.rowId, 'meal_type', event.target.value)}
                          className="w-28 rounded border border-[#D0D9D0] px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="text"
                          aria-label="Food"
                          value={item.food}
                          onChange={(event) => updateTextRow(item.rowId, 'food', event.target.value)}
                          className={`w-40 rounded border px-2 py-1 ${
                            item.issue ? 'border-red-300 text-red-800' : 'border-[#D0D9D0]'
                          }`}
                        />
                        {item.issue && (
                          <span className="ml-2 cursor-help text-xs font-semibold text-red-700" title={item.issue}>
                            Issue
                          </span>
                        )}
                      </td>
                      {MACRO_FIELDS.map((field) => (
                        <td key={field.key} className="px-2 py-3">
                          <input
                            type="number"
                            min="0"
                            step={field.key === 'calories' ? '1' : '0.1'}
                            aria-label={`${field.label} for ${item.food}`}
                            value={item[field.key]}
                            onChange={(event) => updateRow(item.rowId, field.key, event.target.value)}
                            className="w-20 rounded border border-[#D0D9D0] px-2 py-1"
                          />
                        </td>
                      ))}
                      <td className="px-2 py-3">
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-2 py-3">
                        <button
                          type="button"
                          aria-label={`Delete ${item.food}`}
                          onClick={() => setRows((current) => current.filter((row) => row.rowId !== item.rowId))}
                          className="rounded px-2 py-1 font-semibold text-red-700 hover:bg-red-100"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <p className="px-2 pt-4 text-sm text-[#667066]">No proposal items. You can still approve this menu.</p>
          )}
          <div className="flex justify-end pt-4">
            <button
              type="button"
              onClick={handleApprove}
              disabled={saving || loadingProposal || approved}
              className="rounded-full bg-[#2D5A3D] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#234A31] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Approve & save'}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
