const PROTEIN_SUGGESTIONS = {
  veg: ['Paneer', 'Soy Chunks', 'Tofu', 'Whey Protein (veg-certified)', 'Greek Yogurt', 'Lentils'],
  eggitarian: ['Eggs', 'Paneer', 'Soy Chunks', 'Whey Protein', 'Greek Yogurt'],
  non_veg: ['Chicken Breast', 'Fish', 'Eggs', 'Whey Protein', 'Greek Yogurt'],
};

export type DietPreference = keyof typeof PROTEIN_SUGGESTIONS;

export function getProteinSuggestions(
  proteinGapG: number,
  dietPreference: DietPreference | null,
): string[] {
  if (proteinGapG <= 0 || !dietPreference) return [];

  return PROTEIN_SUGGESTIONS[dietPreference].slice(0, 3);
}
