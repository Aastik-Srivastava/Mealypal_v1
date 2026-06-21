export type DietType = 'veg' | 'egg' | 'non_veg';

const NON_VEG_KEYWORDS = [
  'chicken',
  'mutton',
  'fish',
  'shrimp',
  'prawn',
  'beef',
  'pork',
  'turkey',
  'meat',
  'lamb',
];

const EGG_KEYWORDS = ['egg', 'omelette', 'omelet'];

export function classifyDietType(foodName: string): DietType {
  const lower = foodName.toLowerCase();

  if (NON_VEG_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return 'non_veg';
  }

  if (EGG_KEYWORDS.some((keyword) => lower.includes(keyword))) {
    return 'egg';
  }

  return 'veg';
}
