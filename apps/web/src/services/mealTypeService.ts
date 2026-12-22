import { supabase } from '@/services/supabase';
import type { Tables } from '@/types/database';

export type MealType = Tables<'meal_type_configs'>;

export async function getMealTypes(orgId: string): Promise<MealType[]> {
  const { data, error } = await supabase
    .from('meal_type_configs')
    .select('*')
    .eq('organization_id', orgId)
    .order('display_order', { ascending: true });
  if (error) throw new Error(`[mealTypeService] getMealTypes: ${error.message}`);
  return data ?? [];
}
