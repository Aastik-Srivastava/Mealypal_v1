import type { FormEvent } from 'react';
import { useState } from 'react';

import { createOrgFood } from '@/services/foodService';
import type { OrgFood } from '@/services/foodService';
import useAuthStore from '@/stores/authStore';

type FoodFormProps = {
  orgId: string;
  initialName?: string;
  onSave: (food: OrgFood) => void;
  onCancel: () => void;
};

function FoodForm({ orgId, initialName = '', onSave, onCancel }: FoodFormProps) {
  const user = useAuthStore((state) => state.user);
  const [name, setName] = useState(initialName);
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fats, setFats] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!user) {
      setError('You must be signed in to create a food.');
      return;
    }

    setIsSubmitting(true);

    try {
      const food = await createOrgFood(
        orgId,
        {
          name: name.trim(),
          calories: Number(calories),
          protein: Number(protein),
          carbs: Number(carbs),
          fats: Number(fats),
          servingLabel: servingLabel.trim() || undefined,
        },
        user.id,
      );
      onSave(food);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to create food. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      className="rounded-lg border border-slate-700 bg-slate-800 p-5 text-white shadow-lg"
      onSubmit={handleSubmit}
    >
      <div className="mb-5">
        <h3 className="text-lg font-semibold">Add Food Manually</h3>
        <p className="mt-1 text-sm text-slate-400">
          Enter nutrition details for a new organization food.
        </p>
      </div>

      <div className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-slate-200">Food Name</span>
          <input
            className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Grilled chicken"
            required
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-200">Calories (kcal)</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              type="number"
              min="0"
              step="0.1"
              value={calories}
              onChange={(event) => setCalories(event.target.value)}
              placeholder="250"
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Protein (g)</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              type="number"
              min="0"
              step="0.1"
              value={protein}
              onChange={(event) => setProtein(event.target.value)}
              placeholder="25"
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Carbs (g)</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              type="number"
              min="0"
              step="0.1"
              value={carbs}
              onChange={(event) => setCarbs(event.target.value)}
              placeholder="30"
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Fat (g)</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              type="number"
              min="0"
              step="0.1"
              value={fats}
              onChange={(event) => setFats(event.target.value)}
              placeholder="8"
              required
            />
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-200">Serving Label (optional)</span>
          <input
            className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
            value={servingLabel}
            onChange={(event) => setServingLabel(event.target.value)}
            placeholder="1 plate"
          />
        </label>
      </div>

      {error ? (
        <div className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      <div className="mt-5 flex items-center justify-end gap-3">
        <button
          type="button"
          className="rounded-md border border-slate-700 px-4 py-2.5 font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="rounded-md bg-green-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-70"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Saving...' : 'Save Food'}
        </button>
      </div>
    </form>
  );
}

export default FoodForm;
