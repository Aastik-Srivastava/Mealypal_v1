import { useFeatureFlag } from '@/hooks/useFeatureFlag';
import useAuthStore from '@/stores/authStore';
import { AGE_DEFAULT, calculateTargets } from '@/utils/bmrCalculator';
import type { GenderType, GoalType } from '@/utils/bmrCalculator';

export type MacroTargets = {
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
};

export type GoalsTier = 'basic' | 'personalized';

export function useGoals(): {
  targets: MacroTargets | null;
  isOnboardingComplete: boolean;
  tier: GoalsTier;
  needsProfileSetup: boolean;
  isLoading: boolean;
} {
  const { enabled: hasPersonalized, isLoading } = useFeatureFlag('student.personalized_nutrition');
  const profile = useAuthStore((s) => s.profile);

  if (isLoading) {
    return {
      targets: null,
      isOnboardingComplete: false,
      tier: 'basic',
      needsProfileSetup: false,
      isLoading: true,
    };
  }

  if (!hasPersonalized) {
    return {
      targets: null,
      isOnboardingComplete: true,
      tier: 'basic',
      needsProfileSetup: false,
      isLoading: false,
    };
  }

  const isOnboardingComplete = profile?.onboarding_status === 'completed';

  if (
    !profile ||
    !profile.height_cm ||
    !profile.weight_kg ||
    !profile.gender ||
    !profile.goal ||
    !profile.age
  ) {
    return {
      targets: null,
      isOnboardingComplete,
      tier: 'personalized',
      needsProfileSetup: true,
      isLoading: false,
    };
  }

  const targets = calculateTargets(
    profile.gender as GenderType,
    profile.height_cm,
    profile.weight_kg,
    profile.age ?? AGE_DEFAULT,
    profile.goal as GoalType,
  );

  return {
    targets,
    isOnboardingComplete,
    tier: 'personalized',
    needsProfileSetup: false,
    isLoading: false,
  };
}
