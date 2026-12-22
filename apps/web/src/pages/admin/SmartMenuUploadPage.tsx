import { useEffect, useRef, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import Card from '@/components/ui/Card';
import type { AgentProposalItem } from '@/services/agentService';
import { getLocalDateString, getWeekStartDate } from '@/utils/date';
import useUploadJobStore from '@/stores/uploadJobStore';

type MacroField = 'calories' | 'protein' | 'carbs' | 'fats';
type TextField = 'day' | 'meal_type' | 'food';

const MACRO_FIELDS: Array<{ key: MacroField; label: string }> = [
  { key: 'calories', label: 'Calories' },
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fats', label: 'Fats' },
];

function mondayForDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return getLocalDateString(getWeekStartDate(date));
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

export default function SmartMenuUploadPage() {
  const navigate = useNavigate();
  const job = useUploadJobStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploading = job.status === 'uploading' && !job.uploadInterrupted;
  const saving = job.status === 'saving';

  useEffect(() => {
    if (job.status !== 'uploading' && job.status !== 'review') return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [job.status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await job.submitUpload();
  }

  function updateRow(rowId: string, field: MacroField, value: string) {
    const number = value === '' ? 0 : Number(value);
    job.updateProposal((current) =>
      current.map((item) => (item.rowId === rowId ? { ...item, [field]: number } : item)),
    );
  }

  function updateTextRow(rowId: string, field: TextField, value: string) {
    job.updateProposal((current) =>
      current.map((item) => (item.rowId === rowId ? { ...item, [field]: value } : item)),
    );
  }

  function handleDiscard() {
    job.reset();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#1A1A1A]">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-xl font-semibold">Smart Menu Upload</h1>
        {job.status !== 'idle' && (
          <button
            type="button"
            onClick={handleDiscard}
            disabled={uploading || saving}
            className="rounded-full border border-[#D0D9D0] px-4 py-2 text-sm font-medium text-[#555555] hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Discard
          </button>
        )}
      </div>
      <p className="mb-5 mt-1 text-sm text-[#555555]">
        Upload a weekly menu and review the AI&apos;s proposed food matches and nutrition.
      </p>

      {job.uploadInterrupted && (
        <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          Upload interrupted, please resubmit.
        </div>
      )}
      {job.error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {job.error}
        </div>
      )}
      {job.status === 'done' && job.result && (
        <div role="status" className="mb-4 rounded-lg border border-green-300 bg-green-50 px-3 py-2.5 text-sm text-green-800">
          <p>Saved {job.result.saved} items, {job.result.skipped} skipped</p>
          {job.result.skipped_items && job.result.skipped_items.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {job.result.skipped_items.map((item, index) => (
                <li key={`${item.food}-${index}`}>{item.food}: {item.reason}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => navigate(`/admin/menu?weekStart=${encodeURIComponent(job.weekStart)}`)}
            className="mt-3 rounded-full border border-green-800 px-3 py-1.5 text-sm font-semibold text-green-900 hover:bg-green-100"
          >
            View this week in menu builder
          </button>
        </div>
      )}

      <Card className="mb-6">
        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium">
            Week starting
            <input
              required
              type="date"
              value={job.weekStart}
              disabled={uploading || saving}
              onChange={(event) => {
                const value = event.target.value;
                job.setWeekStart(value ? mondayForDate(value) : '');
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
              value={job.text}
              disabled={uploading || saving}
              onChange={(event) => job.setText(event.target.value)}
              rows={6}
              placeholder="Paste the weekly menu here..."
              className="mt-1 block w-full rounded-lg border border-[#D0D9D0] bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block text-sm font-medium">
            Menu image <span className="font-normal text-[#777777]">(optional)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              disabled={uploading || saving}
              onChange={(event) => job.setImageFile(event.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-[#EAF4EC] file:px-4 file:py-2 file:font-semibold file:text-[#1C3A2A]"
            />
            {job.imageFileName && <span className="mt-1 block text-xs text-[#667066]">{job.imageFileName}</span>}
          </label>

          <button
            type="submit"
            disabled={
              uploading ||
              saving ||
              job.status === 'review' ||
              job.status === 'done' ||
              !job.weekStart
            }
            className="rounded-full bg-[#2D5A3D] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#234A31] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {uploading
              ? 'AI is reading the menu... up to 30 seconds'
              : job.uploadInterrupted
                ? 'Resubmit upload'
                : 'Submit'}
          </button>
        </form>
      </Card>

      {job.threadId && (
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
                {job.proposal.map((item) => {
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
                          disabled={saving}
                          onChange={(event) => updateTextRow(item.rowId, 'day', event.target.value)}
                          className="w-24 rounded border border-[#D0D9D0] px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="text"
                          aria-label={`Meal type for ${item.food}`}
                          value={item.meal_type}
                          disabled={saving}
                          onChange={(event) => updateTextRow(item.rowId, 'meal_type', event.target.value)}
                          className="w-28 rounded border border-[#D0D9D0] px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="text"
                          aria-label="Food"
                          value={item.food}
                          disabled={saving}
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
                            disabled={saving}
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
                          disabled={saving}
                          onClick={() =>
                            job.updateProposal((current) =>
                              current.filter((row) => row.rowId !== item.rowId),
                            )
                          }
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
          {job.proposal.length === 0 && (
            <p className="px-2 pt-4 text-sm text-[#667066]">No proposal items. You can still approve this menu.</p>
          )}
          <div className="flex justify-end pt-4">
            <button
              type="button"
              onClick={() => void job.approve()}
              disabled={saving || uploading || job.status === 'done'}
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
