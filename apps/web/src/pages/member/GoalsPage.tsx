import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';

import { useGoals } from '@/hooks/useGoals';
import { updateUserProfile } from '@/services/authService';
import useAuthStore from '@/stores/authStore';
import { AGE_DEFAULT, calculateTargets } from '@/utils/bmrCalculator';
import type { GenderType, GoalType } from '@/utils/bmrCalculator';

const genderOptions: Array<{ label: string; value: GenderType }> = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
  { label: 'Other', value: 'other' },
];

const goalOptions: Array<{
  label: string;
  value: GoalType;
  description: string;
  calories: string;
}> = [
  { label: 'Bulk', value: 'bulk', description: 'Gain muscle mass', calories: '+350 kcal' },
  { label: 'Maintain', value: 'maintain', description: 'Stay the same', calories: 'TDEE' },
  { label: 'Cut', value: 'cut', description: 'Lose body fat', calories: '-400 kcal' },
];

const genderLabels: Record<GenderType, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
};

const goalLabels: Record<GoalType, string> = {
  bulk: 'Bulk',
  maintain: 'Maintain',
  cut: 'Cut',
};

function GoalsPage() {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const { targets, tier, needsProfileSetup, isLoading } = useGoals();

  const [isEditing, setIsEditing] = useState(false);
  const [gender, setGender] = useState<GenderType>(profile?.gender ?? 'other');
  const [age, setAge] = useState(profile?.age?.toString() ?? '');
  const [heightCm, setHeightCm] = useState(profile?.height_cm?.toString() ?? '');
  const [weightKg, setWeightKg] = useState(profile?.weight_kg?.toString() ?? '');
  const [goal, setGoal] = useState<GoalType>(profile?.goal ?? 'maintain');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewTargets = useMemo(() => {
    const height = Number(heightCm);
    const weight = Number(weightKg);
    const parsedAge = Number(age);

    if (!height || !weight || height <= 0 || weight <= 0) {
      return null;
    }

    return calculateTargets(gender, height, weight, parsedAge || AGE_DEFAULT, goal);
  }, [age, gender, goal, heightCm, weightKg]);

  const resetForm = () => {
    setGender(profile?.gender ?? 'other');
    setAge(profile?.age?.toString() ?? '');
    setHeightCm(profile?.height_cm?.toString() ?? '');
    setWeightKg(profile?.weight_kg?.toString() ?? '');
    setGoal(profile?.goal ?? 'maintain');
    setError(null);
  };

  const handleEdit = () => {
    resetForm();
    setIsEditing(true);
  };

  const handleCancel = () => {
    resetForm();
    setIsEditing(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!user) {
      setError('You must be signed in to update your goals.');
      return;
    }

    if (!previewTargets) {
      setError('Please enter valid height and weight values.');
      return;
    }

    setIsSubmitting(true);

    try {
      const nextProfile = {
        gender,
        age: Number(age) || AGE_DEFAULT,
        height_cm: Number(heightCm),
        weight_kg: Number(weightKg),
        goal,
        target_calories: previewTargets.targetCalories,
        target_protein_g: previewTargets.targetProteinG,
        target_carbs_g: previewTargets.targetCarbsG,
        target_fat_g: previewTargets.targetFatG,
      };

      await updateUserProfile(user.id, nextProfile);
      useAuthStore.setState((state) => ({
        profile: state.profile
          ? {
              ...state.profile,
              ...nextProfile,
            }
          : null,
      }));
      setIsEditing(false);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to update goals. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-white px-4 py-10 text-[#1A1A1A]">
      <section className="mx-auto w-full max-w-4xl">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#3A7D52]">MealyPAL</p>
          <h1 className="mt-2 text-3xl font-semibold">My Goals</h1>
        </div>

        {isLoading ? (
          <div className="flex min-h-48 items-center justify-center rounded-lg border border-[#E8EDE8] bg-white p-6 shadow-xl">
            <svg className="h-7 w-7 animate-spin text-[#4CAF6A]" viewBox="0 0 24 24" fill="none" aria-label="Loading goals">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
            </svg>
          </div>
        ) : tier === 'basic' ? (
          <section className="rounded-lg border border-[#E8EDE8] bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold">Personalized nutrition is a premium feature</h2>
            <p className="mt-2 text-sm text-[#555555]">
              Your menu and meal logging still work. Upgrade to unlock calculated calorie and macro targets.
            </p>
          </section>
        ) : isEditing || needsProfileSetup ? (
          <form
            className="grid gap-6 rounded-lg border border-[#E8EDE8] bg-white p-6 shadow-xl lg:grid-cols-[1fr_320px]"
            onSubmit={handleSubmit}
          >
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold">Edit Goals</h2>
                <p className="mt-2 text-sm text-[#555555]">
                  Update your profile and daily nutrition targets.
                </p>
              </div>

              <div>
                <span className="text-sm font-medium text-[#1A1A1A]">Gender</span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {genderOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`rounded-md border px-3 py-2 text-sm font-medium transition ${
                        gender === option.value
                          ? 'border-[#4CAF6A] bg-[#4CAF6A] text-[#1A1A1A]'
                          : 'border-[#E8EDE8] bg-white text-[#555555] hover:border-[#D0D9D0]'
                      }`}
                      onClick={() => setGender(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <label className="block">
                  <span className="text-sm font-medium text-[#1A1A1A]">Age</span>
                  <input
                    className="mt-2 w-full rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
                    type="number"
                    min="1"
                    step="1"
                    value={age}
                    onChange={(event) => setAge(event.target.value)}
                    placeholder="21"
                    required
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-[#1A1A1A]">Height (cm)</span>
                  <input
                    className="mt-2 w-full rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
                    type="number"
                    min="1"
                    step="0.1"
                    value={heightCm}
                    onChange={(event) => setHeightCm(event.target.value)}
                    placeholder="170"
                    required
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-[#1A1A1A]">Weight (kg)</span>
                  <input
                    className="mt-2 w-full rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
                    type="number"
                    min="1"
                    step="0.1"
                    value={weightKg}
                    onChange={(event) => setWeightKg(event.target.value)}
                    placeholder="65"
                    required
                  />
                </label>
              </div>

              <div>
                <span className="text-sm font-medium text-[#1A1A1A]">Goal</span>
                <div className="mt-2 grid gap-3 md:grid-cols-3">
                  {goalOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`rounded-md border p-4 text-left transition ${
                        goal === option.value
                          ? 'border-[#4CAF6A] bg-[#EAF4EC]'
                          : 'border-[#E8EDE8] bg-white hover:border-[#D0D9D0]'
                      }`}
                      onClick={() => setGoal(option.value)}
                    >
                      <span className="block font-semibold">{option.label}</span>
                      <span className="mt-1 block text-sm text-[#555555]">
                        {option.description}
                      </span>
                      <span className="mt-2 block text-sm font-medium text-[#3A7D52]">
                        {option.calories}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {error ? (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                  {error}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  className="rounded-md border border-[#E8EDE8] px-5 py-2.5 font-medium text-[#555555] transition hover:border-[#D0D9D0] hover:text-[#1A1A1A]"
                  onClick={handleCancel}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#4CAF6A] px-5 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-[#5BBF6E] disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>

            <aside className="rounded-lg border border-[#E8EDE8] bg-white p-5">
              <h3 className="text-lg font-semibold">Daily targets</h3>
              <p className="mt-2 text-sm text-[#555555]">Your estimated daily targets:</p>
              {previewTargets ? (
                <p className="mt-4 text-xl font-semibold leading-relaxed text-[#3A7D52]">
                  {previewTargets.targetCalories} kcal | {previewTargets.targetProteinG}g protein |{' '}
                  {previewTargets.targetCarbsG}g carbs | {previewTargets.targetFatG}g fat
                </p>
              ) : (
                <p className="mt-4 text-sm text-[#555555]">
                  Enter age, height, and weight to preview your targets.
                </p>
              )}
            </aside>
          </form>
        ) : targets ? (
          <div className="space-y-6">
            <section className="rounded-lg border border-[#E8EDE8] bg-white p-6 shadow-xl">
              <h2 className="text-xl font-semibold">Current stats</h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                  <dt className="text-sm text-[#555555]">Age</dt>
                  <dd className="mt-1 text-lg font-medium">
                    {profile?.age != null ? `${profile.age}` : '—'}
                  </dd>
                </div>
                <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                  <dt className="text-sm text-[#555555]">Height</dt>
                  <dd className="mt-1 text-lg font-medium">
                    {profile?.height_cm != null ? `${profile.height_cm} cm` : '—'}
                  </dd>
                </div>
                <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                  <dt className="text-sm text-[#555555]">Weight</dt>
                  <dd className="mt-1 text-lg font-medium">
                    {profile?.weight_kg != null ? `${profile.weight_kg} kg` : '—'}
                  </dd>
                </div>
                <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                  <dt className="text-sm text-[#555555]">Gender</dt>
                  <dd className="mt-1 text-lg font-medium">
                    {profile?.gender ? genderLabels[profile.gender] : '—'}
                  </dd>
                </div>
                <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                  <dt className="text-sm text-[#555555]">Goal</dt>
                  <dd className="mt-1 text-lg font-medium">
                    {profile?.goal ? goalLabels[profile.goal] : '—'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-lg border border-[#E8EDE8] bg-white p-6 shadow-xl">
              <h2 className="text-xl font-semibold">Computed targets</h2>
              <p className="mt-2 text-sm text-[#555555]">
                Daily nutrition targets calculated from your current stats.
              </p>
              {targets ? (
                <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-md border border-[#4CAF6A]/30 bg-[#EAF4EC] px-4 py-3">
                    <dt className="text-sm text-[#3A7D52]">Calories</dt>
                    <dd className="mt-1 text-2xl font-semibold text-[#3A7D52]">
                      {targets.targetCalories}
                      <span className="ml-1 text-sm font-normal text-[#3A7D52]">kcal</span>
                    </dd>
                  </div>
                  <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                    <dt className="text-sm text-[#555555]">Protein</dt>
                    <dd className="mt-1 text-2xl font-semibold">
                      {targets.targetProteinG}
                      <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
                    </dd>
                  </div>
                  <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                    <dt className="text-sm text-[#555555]">Carbs</dt>
                    <dd className="mt-1 text-2xl font-semibold">
                      {targets.targetCarbsG}
                      <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
                    </dd>
                  </div>
                  <div className="rounded-md border border-[#E8EDE8] bg-white px-4 py-3">
                    <dt className="text-sm text-[#555555]">Fat</dt>
                    <dd className="mt-1 text-2xl font-semibold">
                      {targets.targetFatG}
                      <span className="ml-1 text-sm font-normal text-[#555555]">g</span>
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-4 text-sm text-[#555555]">
                  Complete your profile to see computed targets.
                </p>
              )}
            </section>

            <div className="flex justify-end">
              <button
                type="button"
                className="rounded-md bg-[#4CAF6A] px-5 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-[#5BBF6E]"
                onClick={handleEdit}
              >
                Edit Goals
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}

export default GoalsPage;
