export const AGE_DEFAULT = 21;
export const ACTIVITY_DEFAULT = 1.45;

export type GoalType = 'bulk' | 'maintain' | 'cut';
export type GenderType = 'male' | 'female' | 'other';

type NutritionTargets = {
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
};

const roundToOneDecimal = (value: number) => Math.round(value * 10) / 10;

/**
 * Calculates basal metabolic rate using the Mifflin-St Jeor equation.
 */
export function calculateBMR(
  gender: GenderType,
  heightCm: number,
  weightKg: number,
): number {
  const maleBmr = 10 * weightKg + 6.25 * heightCm - 5 * AGE_DEFAULT + 5;
  const femaleBmr = 10 * weightKg + 6.25 * heightCm - 5 * AGE_DEFAULT - 161;

  if (gender === 'male') {
    return roundToOneDecimal(maleBmr);
  }

  if (gender === 'female') {
    return roundToOneDecimal(femaleBmr);
  }

  return roundToOneDecimal((maleBmr + femaleBmr) / 2);
}

/**
 * Calculates total daily energy expenditure using the default activity multiplier.
 */
export function calculateTDEE(bmr: number): number {
  return Math.round(bmr * ACTIVITY_DEFAULT);
}

/**
 * Calculates calorie and macronutrient targets from gender, height, weight, and goal.
 */
export function calculateTargets(
  gender: GenderType,
  heightCm: number,
  weightKg: number,
  goal: GoalType,
): NutritionTargets {
  const tdee = calculateTDEE(calculateBMR(gender, heightCm, weightKg));
  const targetCalories =
    goal === 'cut' ? tdee - 400 : goal === 'bulk' ? tdee + 350 : tdee;
  const targetProteinG = roundToOneDecimal(1.8 * weightKg);
  const targetFatG = roundToOneDecimal((targetCalories * 0.25) / 9);
  const targetCarbsG = roundToOneDecimal(
    (targetCalories - targetProteinG * 4 - targetFatG * 9) / 4,
  );

  return {
    targetCalories,
    targetProteinG,
    targetCarbsG,
    targetFatG,
  };
}
