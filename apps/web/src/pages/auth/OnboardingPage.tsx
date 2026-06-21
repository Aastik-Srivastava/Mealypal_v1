import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import JoinOrgForm from '@/components/org/JoinOrgForm';
import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import { getUserProfile, updateUserProfile } from '@/services/authService';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';
import { AGE_DEFAULT, calculateTargets } from '@/utils/bmrCalculator';
import type { GenderType, GoalType } from '@/utils/bmrCalculator';

type DietPreference = 'veg' | 'eggitarian' | 'non_veg';

const genderOptions: Array<{ label: string; value: GenderType }> = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
  { label: 'Other', value: 'other' },
];

const dietPreferenceOptions: Array<{ label: string; value: DietPreference }> = [
  { label: 'Vegetarian', value: 'veg' },
  { label: 'Eggitarian', value: 'eggitarian' },
  { label: 'Non-Vegetarian', value: 'non_veg' },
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

function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const isSuperAdmin = useAuthStore((state) => state.isSuperAdmin);
  const allOrgs = useOrgStore((state) => state.allOrgs);
  const activeRole = useOrgStore((state) => state.activeRole);
  const isOrgLoading = useOrgStore((state) => state.isLoading);
  const fetchMyOrgs = useOrgStore((state) => state.fetchMyOrgs);
  const { enabled: hasPersonalized, isLoading: isFeatureFlagLoading } = useFeatureFlag(
    'student.personalized_nutrition',
  );
  const initialStep = (location.state as { step?: 1 | 2 } | null)?.step ?? 1;
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [gender, setGender] = useState<GenderType>(profile?.gender ?? 'other');
  const [age, setAge] = useState(profile?.age?.toString() ?? '');
  const [heightCm, setHeightCm] = useState(profile?.height_cm?.toString() ?? '');
  const [weightKg, setWeightKg] = useState(profile?.weight_kg?.toString() ?? '');
  const [dietPreference, setDietPreference] = useState<DietPreference>(
    profile?.diet_preference ?? 'veg',
  );
  const [goal, setGoal] = useState<GoalType>(profile?.goal ?? 'maintain');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canCreateOrg = profile?.approved_to_create_org === true;

  const targets = useMemo(() => {
    const height = Number(heightCm);
    const weight = Number(weightKg);
    const parsedAge = Number(age);

    if (!height || !weight || !parsedAge || height <= 0 || weight <= 0 || parsedAge <= 0) {
      return null;
    }

    return calculateTargets(gender, height, weight, parsedAge || AGE_DEFAULT, goal);
  }, [age, gender, goal, heightCm, weightKg]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!user) {
      setError('You must be signed in to finish onboarding.');
      return;
    }

    if (hasPersonalized && !targets) {
      setError('Please enter valid age, height, and weight values.');
      return;
    }

    if (!isSuperAdmin && allOrgs.length === 0) {
      setError('Join or create an organization before finishing onboarding.');
      setStep(1);
      return;
    }

    setIsSubmitting(true);

    try {
      const nextProfile = hasPersonalized && targets
        ? {
            gender,
            age: Number(age),
            height_cm: Number(heightCm),
            weight_kg: Number(weightKg),
            diet_preference: dietPreference,
            goal,
            target_calories: targets.targetCalories,
            target_protein_g: targets.targetProteinG,
            target_carbs_g: targets.targetCarbsG,
            target_fat_g: targets.targetFatG,
            onboarding_status: 'completed' as const,
          }
        : {
            diet_preference: dietPreference,
            onboarding_status: 'completed' as const,
          };

      await updateUserProfile(user.id, nextProfile);
      const refreshedProfile = await getUserProfile(user.id);
      useAuthStore.setState((state) => ({
        profile: refreshedProfile ?? (state.profile ? { ...state.profile, ...nextProfile } : null),
      }));
      await fetchMyOrgs(user.id);

      const nextRole = useOrgStore.getState().activeRole ?? activeRole;
      const destination = isSuperAdmin
        ? '/superadmin/foods'
        : nextRole === 'admin'
          ? '/admin'
          : '/member/today';
      navigate(destination, { replace: true });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to complete onboarding. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-900 px-4 py-10 text-white">
      <section className="mx-auto w-full max-w-4xl">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-green-400">MealyPAL setup</p>
            <h1 className="mt-2 text-3xl font-semibold">Complete onboarding</h1>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-sm text-slate-300">
            Step {step} of 2
          </span>
        </div>

        {step === 1 ? (
          <div className="rounded-lg border border-slate-700 bg-slate-800 p-6 shadow-xl">
            <div className="mb-6">
              <h2 className="text-xl font-semibold">Organization Setup</h2>
              <p className="mt-2 text-sm text-slate-400">
                Join your institution or create a new workspace for your team.
              </p>
            </div>

            {isOrgLoading ? (
              <SetupSpinner />
            ) : allOrgs.length > 0 ? (
              <div className="rounded-lg border border-green-500/30 bg-green-500/10 p-5">
                <h3 className="text-lg font-semibold">
                  You&apos;re in {allOrgs[0].name}
                </h3>
                <p className="mt-2 text-sm text-slate-300">
                  Continue to complete your nutrition profile.
                </p>
                <button
                  type="button"
                  className="mt-5 rounded-md bg-green-500 px-5 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400"
                  onClick={() => setStep(2)}
                >
                  Continue
                </button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <button
                    type="button"
                    className="rounded-lg border border-slate-700 bg-slate-900 p-5 text-left transition hover:border-green-500 hover:bg-slate-900/80"
                    onClick={() => setShowJoinForm((value) => !value)}
                  >
                    <h3 className="text-lg font-semibold">Join Existing Organization</h3>
                    <p className="mt-2 text-sm text-slate-400">
                      Use a join code shared by your hostel or university admin.
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`rounded-lg border p-5 text-left transition ${
                      canCreateOrg
                        ? 'border-slate-700 bg-slate-900 hover:border-green-500 hover:bg-slate-900/80'
                        : 'cursor-not-allowed border-slate-800 bg-slate-900/50 opacity-60'
                    }`}
                    onClick={() => navigate('/create-org')}
                    disabled={!canCreateOrg}
                  >
                    <h3 className="text-lg font-semibold text-white">
                      Create New Organization
                    </h3>
                    <p className="mt-2 text-sm text-slate-400">
                      Start a new institution workspace and become its admin.
                    </p>
                    {!canCreateOrg ? (
                      <p className="mt-3 text-xs text-slate-500">
                        Organization creation requires approval. Contact support to get access.
                      </p>
                    ) : null}
                  </button>
                </div>

                {showJoinForm ? (
                  <div className="mt-5">
                    <JoinOrgForm
                      onSuccess={() => {
                        setShowJoinForm(false);
                        setStep(2);
                      }}
                    />
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <form
            className="grid gap-6 rounded-lg border border-slate-700 bg-slate-800 p-6 shadow-xl lg:grid-cols-[1fr_320px]"
            onSubmit={handleSubmit}
          >
            <div className="space-y-6">
              {isFeatureFlagLoading ? (
                <SetupSpinner />
              ) : (
              <div>
                <h2 className="text-xl font-semibold">
                  {hasPersonalized ? 'Profile & Goals' : 'Diet Preference'}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {hasPersonalized
                    ? 'Set your starting targets. You can update these later.'
                    : 'Choose the menu preference that best fits you.'}
                </p>
              </div>
              )}

              {isFeatureFlagLoading ? null : hasPersonalized ? (
                <>
                  <div>
                    <span className="text-sm font-medium text-slate-200">Gender</span>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {genderOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={`rounded-md border px-3 py-2 text-sm font-medium transition ${
                            gender === option.value
                              ? 'border-green-500 bg-green-500 text-slate-950'
                              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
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
                      <span className="text-sm font-medium text-slate-200">Age</span>
                      <input
                        className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
                        type="number"
                        min="1"
                        step="1"
                        value={age}
                        onChange={(event) => setAge(event.target.value)}
                        placeholder="21"
                        required={hasPersonalized}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-slate-200">Height (cm)</span>
                      <input
                        className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
                        type="number"
                        min="1"
                        step="0.1"
                        value={heightCm}
                        onChange={(event) => setHeightCm(event.target.value)}
                        placeholder="170"
                        required={hasPersonalized}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-slate-200">Weight (kg)</span>
                      <input
                        className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
                        type="number"
                        min="1"
                        step="0.1"
                        value={weightKg}
                        onChange={(event) => setWeightKg(event.target.value)}
                        placeholder="65"
                        required={hasPersonalized}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                  Personalized nutrition tracking is available as a premium feature.
                </div>
              )}

              {!isFeatureFlagLoading ? (
              <div>
                <span className="text-sm font-medium text-slate-200">Diet Preference</span>
                <div className="mt-2 grid gap-3 md:grid-cols-3">
                  {dietPreferenceOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`rounded-md border px-3 py-2 text-sm font-medium transition ${
                        dietPreference === option.value
                          ? 'border-green-500 bg-green-500 text-slate-950'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      }`}
                      onClick={() => setDietPreference(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              ) : null}

              {hasPersonalized ? (
                <div>
                  <span className="text-sm font-medium text-slate-200">Goal</span>
                  <div className="mt-2 grid gap-3 md:grid-cols-3">
                    {goalOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`rounded-md border p-4 text-left transition ${
                          goal === option.value
                            ? 'border-green-500 bg-green-500/10'
                            : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                        }`}
                        onClick={() => setGoal(option.value)}
                      >
                        <span className="block font-semibold">{option.label}</span>
                        <span className="mt-1 block text-sm text-slate-400">
                          {option.description}
                        </span>
                        <span className="mt-2 block text-sm font-medium text-green-400">
                          {option.calories}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {error ? (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                  {error}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  className="rounded-md border border-slate-700 px-5 py-2.5 font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
                  onClick={() => setStep(1)}
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-green-500 px-5 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={isSubmitting || isFeatureFlagLoading}
                >
                  {isSubmitting ? 'Starting...' : 'Start Tracking'}
                </button>
              </div>
            </div>

            {hasPersonalized ? (
              <aside className="rounded-lg border border-slate-700 bg-slate-900 p-5">
                <h3 className="text-lg font-semibold">Daily targets</h3>
                <p className="mt-2 text-sm text-slate-400">Your estimated daily targets:</p>
                {targets ? (
                  <p className="mt-4 text-xl font-semibold leading-relaxed text-green-300">
                    {targets.targetCalories} kcal | {targets.targetProteinG}g protein |{' '}
                    {targets.targetCarbsG}g carbs | {targets.targetFatG}g fat
                  </p>
                ) : (
                  <p className="mt-4 text-sm text-slate-400">
                    Enter age, height, and weight to preview your targets.
                  </p>
                )}
              </aside>
            ) : null}
          </form>
        )}
      </section>
    </main>
  );
}

function SetupSpinner() {
  return (
    <div className="flex min-h-40 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/60">
      <svg className="h-6 w-6 animate-spin text-green-500" viewBox="0 0 24 24" fill="none" aria-label="Loading">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
      </svg>
    </div>
  );
}

export default OnboardingPage;
