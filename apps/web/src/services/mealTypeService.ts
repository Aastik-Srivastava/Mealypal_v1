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

export async function createMealType(
  orgId: string,
  name: string,
  order: number,
): Promise<MealType> {
  const { data, error } = await supabase
    .from('meal_type_configs')
    .insert({ organization_id: orgId, name, display_order: order })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(`[mealTypeService] createMealType: ${error?.message ?? 'no row returned'}`);
  }
  return data;
}

export async function updateMealType(
  id: string,
  data: { name?: string; displayOrder?: number },
): Promise<void> {
  const patch: { name?: string; display_order?: number } = {};
  if (data.name !== undefined) patch.name = data.name;
  if (data.displayOrder !== undefined) patch.display_order = data.displayOrder;

  const { error } = await supabase.from('meal_type_configs').update(patch).eq('id', id);
  if (error) throw new Error(`[mealTypeService] updateMealType: ${error.message}`);
}

/** Writes display_order = array index for each id (batch). */
export async function reorderMealTypes(orderedIds: string[]): Promise<void> {
  const results = await Promise.allSettled(
    orderedIds.map((id, i) =>
      supabase.from('meal_type_configs').update({ display_order: i }).eq('id', id),
    ),
  );

  const failed = results.flatMap((result, index) => {
    const mealTypeId = orderedIds[index];

    if (result.status === 'rejected') {
      return [{ mealTypeId, error: result.reason instanceof Error ? result.reason.message : String(result.reason) }];
    }

    if (result.value.error) {
      return [{ mealTypeId, error: result.value.error.message }];
    }

    return [];
  });

  if (failed.length > 0) {
    throw new Error(
      `Failed to reorder ${failed.length} of ${orderedIds.length} meal types: [` +
        failed.map(({ mealTypeId, error }) => `${mealTypeId}: ${error}`).join(', ') +
        ']',
    );
  }
}

/**
 * Hard-deletes a meal type. NOTE: menu_slots reference meal_type_configs, so
 * deleting a type that's already used in a menu may fail on a FK constraint —
 * the error is surfaced to the caller.
 */
export async function deleteMealType(id: string): Promise<void> {
  const { error } = await supabase.from('meal_type_configs').delete().eq('id', id);
  if (error) throw new Error(`[mealTypeService] deleteMealType: ${error.message}`);
}
