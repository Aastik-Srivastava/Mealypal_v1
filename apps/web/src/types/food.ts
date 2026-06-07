import type { Tables } from './database';

export type MatchStatus = Tables<'menu_items'>['match_status'];

export type FoodSource = 'global' | 'organization' | 'manual';

export type MatchResult = {
  status: MatchStatus;
  source: FoodSource;
  food: Tables<'foods'> | Tables<'org_foods'> | null;
  confidence: number;
  alias?: Tables<'food_aliases'> | null;
};
