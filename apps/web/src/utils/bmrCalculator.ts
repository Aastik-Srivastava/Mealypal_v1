export const AGE_DEFAULT = 21;
export const ACTIVITY_MULTIPLIER = 1.45;

export type GoalType = 'bulk' | 'maintain' | 'cut';
export type GenderType = 'male' | 'female' | 'other';

type NutritionTargets = {
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
};

export function calculateBMR(
  gender: GenderType,
  heightCm: number,
  weightKg: number,
  age: number,
): number {
  const male = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
  const female = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  if (gender === 'male') return male;
  if (gender === 'female') return female;
  return (male + female) / 2;
}

export function calculateTDEE(bmr: number): number {
  return Math.round(bmr * ACTIVITY_MULTIPLIER);
}

export function calculateTargets(
  gender: GenderType,
  heightCm: number,
  weightKg: number,
  age: number,
  goal: GoalType,
): NutritionTargets {
  const bmr = calculateBMR(gender, heightCm, weightKg, age);
  const tdee = Math.round(bmr * ACTIVITY_MULTIPLIER);
  const targetCalories = goal === 'cut' ? tdee - 400 : goal === 'bulk' ? tdee + 350 : tdee;
  const targetProteinG = Math.round(1.8 * weightKg * 10) / 10;
  const targetFatG = Math.round(((targetCalories * 0.25) / 9) * 10) / 10;
  const targetCarbsG =
    Math.round(((targetCalories - targetProteinG * 4 - targetFatG * 9) / 4) * 10) / 10;

  return {
    targetCalories,
    targetProteinG,
    targetCarbsG,
    targetFatG,
  };
}
