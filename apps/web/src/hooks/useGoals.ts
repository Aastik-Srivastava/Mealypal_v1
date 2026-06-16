import useAuthStore from '@/stores/authStore';
import { calculateTargets } from '@/utils/bmrCalculator';
import type { GenderType, GoalType } from '@/utils/bmrCalculator';

export type MacroTargets = {
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
};

export function useGoals(): { targets: MacroTargets | null; isOnboardingComplete: boolean } {
  const profile = useAuthStore((s) => s.profile);

  const isOnboardingComplete = profile?.onboarding_status === 'completed';

  if (
    !profile ||
    !profile.height_cm ||
    !profile.weight_kg ||
    !profile.gender ||
    !profile.goal
  ) {
    return { targets: null, isOnboardingComplete };
  }

  const targets = calculateTargets(
    profile.gender as GenderType,
    profile.height_cm,
    profile.weight_kg,
    profile.goal as GoalType,
  );

  return { targets, isOnboardingComplete };
}
