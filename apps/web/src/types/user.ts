import type { Tables } from './database';

export type UserGoals = NonNullable<Tables<'user_profiles'>['goal']>;

export type MacroTotals = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export type OnboardingStatus = Tables<'user_profiles'>['onboarding_status'];
