// @ts-expect-error auditService will be added in a later step.
import { logAction } from '@/services/auditService';
import { supabase } from '@/services/supabase';
import type { Tables } from '@/types/database';
import {
  findContainsMatches,
  findExactMatch,
  normalizeText,
} from '@/utils/foodMatcher';

export type Food = Tables<'foods'>;
export type OrgFood = Tables<'org_foods'>;
export type MatchStatus = Tables<'menu_items'>['match_status'];

export type MatchResult = {
  status: MatchStatus;
  food?: Food | OrgFood;
  candidates?: Array<Food | OrgFood>;
  source?: 'global' | 'local';
};

const db = supabase as unknown as { from: (table: string) => any };

const pickRowsByIds = <T extends { id: string }>(rows: T[], ids: string[]): T[] => {
  const idSet = new Set(ids);
  return rows.filter((row) => idSet.has(row.id));
};

async function fetchGlobalFoodById(foodId: string): Promise<Food | null> {
  const { data, error } = await db.from('foods').select('*').eq('id', foodId).maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch global food: ${error.message}`);
  }

  return data;
}

async function fetchOrgFoodById(foodId: string, orgId: string): Promise<OrgFood | null> {
  const { data, error } = await db
    .from('org_foods')
    .select('*')
    .eq('id', foodId)
    .eq('organization_id', orgId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch organization food: ${error.message}`);
  }

  return data;
}

export async function matchFood(rawName: string, orgId: string): Promise<MatchResult> {
  const normalized = normalizeText(rawName);

  if (!normalized) {
    return { status: 'unmatched', candidates: [] };
  }

  const { data: globalExactRows, error: globalExactError } = await db
    .from('foods')
    .select('*')
    .ilike('name', normalized);

  if (globalExactError) {
    throw new Error(`Failed to search global foods: ${globalExactError.message}`);
  }

  const globalExactId = findExactMatch(
    normalized,
    (globalExactRows ?? []).map((food: Food) => ({ id: food.id, name: food.name })),
  );

  if (globalExactId) {
    const food = (globalExactRows ?? []).find((row: Food) => row.id === globalExactId);

    if (food) {
      return { status: 'matched_global', food, source: 'global' };
    }
  }

  const { data: localExactRows, error: localExactError } = await db
    .from('org_foods')
    .select('*')
    .eq('organization_id', orgId)
    .ilike('name', normalized);

  if (localExactError) {
    throw new Error(`Failed to search organization foods: ${localExactError.message}`);
  }

  const localExactId = findExactMatch(
    normalized,
    (localExactRows ?? []).map((food: OrgFood) => ({ id: food.id, name: food.name })),
  );

  if (localExactId) {
    const food = (localExactRows ?? []).find((row: OrgFood) => row.id === localExactId);

    if (food) {
      return { status: 'matched_local', food, source: 'local' };
    }
  }

  const { data: aliasRows, error: aliasError } = await db
    .from('food_aliases')
    .select('*')
    .ilike('alias', normalized)
    .or(`organization_id.is.null,organization_id.eq.${orgId}`)
    .limit(1);

  if (aliasError) {
    throw new Error(`Failed to search food aliases: ${aliasError.message}`);
  }

  const alias = aliasRows?.[0];

  if (alias?.global_food_id) {
    const food = await fetchGlobalFoodById(alias.global_food_id);

    if (food) {
      return { status: 'matched_global', food, source: 'global' };
    }
  }

  if (alias?.org_food_id) {
    const food = await fetchOrgFoodById(alias.org_food_id, orgId);

    if (food) {
      return { status: 'matched_local', food, source: 'local' };
    }
  }

  const [{ data: globalContainsRows, error: globalContainsError }, { data: localContainsRows, error: localContainsError }] =
    await Promise.all([
      db.from('foods').select('*').ilike('name', `%${normalized}%`).limit(10),
      db
        .from('org_foods')
        .select('*')
        .eq('organization_id', orgId)
        .ilike('name', `%${normalized}%`)
        .limit(10),
    ]);

  if (globalContainsError) {
    throw new Error(`Failed to search global foods: ${globalContainsError.message}`);
  }

  if (localContainsError) {
    throw new Error(`Failed to search organization foods: ${localContainsError.message}`);
  }

  const globalIds = findContainsMatches(
    normalized,
    (globalContainsRows ?? []).map((food: Food) => ({ id: food.id, name: food.name })),
  );
  const localIds = findContainsMatches(
    normalized,
    (localContainsRows ?? []).map((food: OrgFood) => ({ id: food.id, name: food.name })),
  );

  const candidates = [
    ...pickRowsByIds(globalContainsRows ?? [], globalIds),
    ...pickRowsByIds(localContainsRows ?? [], localIds),
  ];

  if (candidates.length > 0) {
    return { status: 'unmatched', candidates };
  }

  return { status: 'unmatched', candidates: [] };
}

export async function searchFoods(
  term: string,
  orgId: string,
): Promise<Array<(Food | OrgFood) & { source: 'global' | 'local' }>> {
  const pattern = `%${term.trim()}%`;

  const [{ data: globalFoods, error: globalError }, { data: localFoods, error: localError }] =
    await Promise.all([
      db.from('foods').select('*').ilike('name', pattern).limit(10),
      db
        .from('org_foods')
        .select('*')
        .eq('organization_id', orgId)
        .ilike('name', pattern)
        .limit(10),
    ]);

  if (globalError) {
    throw new Error(`Failed to search global foods: ${globalError.message}`);
  }

  if (localError) {
    throw new Error(`Failed to search organization foods: ${localError.message}`);
  }

  return [
    ...(globalFoods ?? []).map((food: Food) => ({ ...food, source: 'global' as const })),
    ...(localFoods ?? []).map((food: OrgFood) => ({ ...food, source: 'local' as const })),
  ];
}

export async function createOrgFood(
  orgId: string,
  data: {
    name: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    servingLabel?: string;
  },
  createdBy: string,
): Promise<OrgFood> {
  const { data: created, error } = await db
    .from('org_foods')
    .insert({
      organization_id: orgId,
      name: data.name,
      calories: data.calories,
      protein: data.protein,
      carbs: data.carbs,
      fats: data.fats,
      serving_label: data.servingLabel ?? null,
      created_by: createdBy,
    })
    .select('*')
    .single();

  if (error) {
    throw new Error(`Failed to create organization food: ${error.message}`);
  }

  await logAction({
    orgId,
    action: 'org_food.create',
    actorUserId: createdBy,
    metadata: {
      orgFoodId: created.id,
      name: created.name,
    },
  });

  return created;
}

export async function addAlias(
  target: { globalFoodId?: string; orgFoodId?: string },
  alias: string,
  orgId?: string,
  createdBy?: string,
): Promise<void> {
  if (!target.globalFoodId && !target.orgFoodId) {
    throw new Error('Either globalFoodId or orgFoodId must be provided.');
  }

  const { error } = await db.from('food_aliases').insert({
    alias: normalizeText(alias),
    global_food_id: target.globalFoodId ?? null,
    org_food_id: target.orgFoodId ?? null,
    organization_id: orgId ?? null,
    created_by: createdBy ?? null,
  });

  if (error) {
    throw new Error(`Failed to add food alias: ${error.message}`);
  }
}
