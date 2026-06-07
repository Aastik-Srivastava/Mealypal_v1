import { useMemo } from 'react';

import useAuthStore from '@/stores/authStore';
import { calculateTargets } from '@/utils/bmrCalculator';
import type { GenderType, GoalType } from '@/utils/bmrCalculator';

export function useGoals() {
  const profile = useAuthStore((state) => state.profile);

  const isOnboardingComplete = profile?.onboarding_status === 'completed';

  const targets = useMemo(() => {
    if (!profile?.height_cm || !profile?.weight_kg || !profile?.goal) {
      return null;
    }

    return calculateTargets(
      profile.gender as GenderType,
      profile.height_cm,
      profile.weight_kg,
      profile.goal as GoalType,
    );
  }, [profile]);

  return { targets, isOnboardingComplete };
}
