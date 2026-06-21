/**
 * foodService.ts
 *
 * Supabase-backed food matching + management, and the source of truth for the
 * Food / OrgFood / MatchStatus types the food UI imports from here.
 *
 * Matching runs server-side (lower()/ILIKE), so only `normalizeText` is pulled
 * from foodMatcher; the pure findExact/findContains helpers remain there for
 * any client-side filtering.
 */

import { supabase } from '@/services/supabase';
import { logAction } from '@/services/auditService';
import { classifyDietType } from '@/utils/dietClassifier';
import { normalizeText } from '@/utils/foodMatcher';
import type { Tables } from '@/types/database';
import type { MatchStatus } from '@/types/food';

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type FoodSource = 'global' | 'local';

// Re-exported so components can keep importing it from '@/services/foodService'.
export type { MatchStatus };

export type Food = Tables<'foods'>;
export type OrgFood = Tables<'org_foods'>;

/** A food row flattened with its source — what FoodSearch consumes directly. */
export type SearchResult = (Food | OrgFood) & { source: FoodSource };

export type MatchResult = {
  status: MatchStatus;
  food?: Food | OrgFood;
  /** Fuzzy suggestions when there's no exact match. */
  candidates?: SearchResult[];
  source?: FoodSource;
};

/* ------------------------------------------------------------------ */
/* Internal helpers                                                   */
/* ------------------------------------------------------------------ */

function check(error: { message: string } | null, ctx: string): void {
  if (error) throw new Error(`[foodService] ${ctx}: ${error.message}`);
}

const tag = (food: Food | OrgFood, source: FoodSource): SearchResult => ({
  ...food,
  source,
});

/* ------------------------------------------------------------------ */
/* matchFood                                                          */
/* ------------------------------------------------------------------ */

/**
 * Resolve a raw food name. Exact matches (global → local → alias) short-circuit
 * with a `matched_*` status. Otherwise returns `unmatched` with any fuzzy
 * `candidates` the caller can offer for confirmation or manual entry.
 */
export async function matchFood(
  rawName: string,
  orgId: string,
): Promise<MatchResult> {
  const normalized = normalizeText(rawName);
  if (!normalized) return { status: 'unmatched', candidates: [] };

  // Step 2 — exact global match (ILIKE w/o wildcards = case-insensitive equality).
  {
    const { data, error } = await supabase
      .from('foods')
      .select('*')
      .ilike('name', normalized)
      .limit(1)
      .maybeSingle();
    check(error, 'matchFood/global-exact');
    if (data) {
      return { status: 'matched_global', food: data as Food, source: 'global' };
    }
  }

  // Step 3 — exact local (org-scoped) match.
  {
    const { data, error } = await supabase
      .from('org_foods')
      .select('*')
      .eq('organization_id', orgId)
      .ilike('name', normalized)
      .limit(1)
      .maybeSingle();
    check(error, 'matchFood/local-exact');
    if (data) {
      return { status: 'matched_local', food: data as OrgFood, source: 'local' };
    }
  }

  // Step 4 — alias lookup, then resolve to the underlying food.
  {
    const { data: alias, error } = await supabase
      .from('food_aliases')
      .select('*')
      .ilike('alias', normalized)
      .limit(1)
      .maybeSingle();
    check(error, 'matchFood/alias');

    if (alias?.global_food_id) {
      const { data, error: e } = await supabase
        .from('foods')
        .select('*')
        .eq('id', alias.global_food_id)
        .maybeSingle();
      check(e, 'matchFood/alias-global');
      if (data) {
        return { status: 'matched_global', food: data as Food, source: 'global' };
      }
    }
    if (alias?.org_food_id) {
      const { data, error: e } = await supabase
        .from('org_foods')
        .select('*')
        .eq('id', alias.org_food_id)
        .maybeSingle();
      check(e, 'matchFood/alias-local');
      if (data) {
        return { status: 'matched_local', food: data as OrgFood, source: 'local' };
      }
    }
  }

  // Steps 5 & 6 — fuzzy "contains" candidates, global then org-scoped.
  const candidates: SearchResult[] = [];

  {
    const { data, error } = await supabase
      .from('foods')
      .select('*')
      .ilike('name', `%${normalized}%`)
      .limit(10);
    check(error, 'matchFood/global-contains');
    for (const food of data ?? []) candidates.push(tag(food as Food, 'global'));
  }

  {
    const { data, error } = await supabase
      .from('org_foods')
      .select('*')
      .eq('organization_id', orgId)
      .ilike('name', `%${normalized}%`)
      .limit(10);
    check(error, 'matchFood/local-contains');
    for (const food of data ?? []) candidates.push(tag(food as OrgFood, 'local'));
  }

  // No exact hit: status stays unmatched, candidates are just suggestions.
  return { status: 'unmatched', candidates };
}

/* ------------------------------------------------------------------ */
/* searchFoods                                                        */
/* ------------------------------------------------------------------ */

/**
 * Free-text search across global + org foods. Each row is returned flattened
 * with a `source` tag, ready to drop straight into FoodSearch.
 */
export async function searchFoods(
  term: string,
  orgId: string,
): Promise<SearchResult[]> {
  const normalized = normalizeText(term);
  if (!normalized) return [];

  const results: SearchResult[] = [];

  const globalRes = await supabase
    .from('foods')
    .select('*')
    .ilike('name', `%${normalized}%`)
    .limit(10);
  check(globalRes.error, 'searchFoods/global');
  for (const food of globalRes.data ?? []) results.push(tag(food as Food, 'global'));

  const localRes = await supabase
    .from('org_foods')
    .select('*')
    .eq('organization_id', orgId)
    .ilike('name', `%${normalized}%`)
    .limit(10);
  check(localRes.error, 'searchFoods/local');
  for (const food of localRes.data ?? []) results.push(tag(food as OrgFood, 'local'));

  return results;
}

/* ------------------------------------------------------------------ */
/* createOrgFood                                                      */
/* ------------------------------------------------------------------ */

/** Insert a new org-scoped food, audit-log it, and return the created row. */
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
  const { data: row, error } = await supabase
    .from('org_foods')
    .insert({
      organization_id: orgId,
      name: data.name.trim(),
      diet_type: classifyDietType(data.name),
      calories: data.calories,
      protein: data.protein,
      carbs: data.carbs,
      fats: data.fats,
      serving_label: data.servingLabel ?? null,
      created_by: createdBy,
    })
    .select('*')
    .single();
  check(error, 'createOrgFood');

  await logAction({
    action: 'org_food.create',
    orgId,
    actorUserId: createdBy,
    targetId: (row as OrgFood).id,
    metadata: { name: (row as OrgFood).name },
  });

  return row as OrgFood;
}

/* ------------------------------------------------------------------ */
/* addAlias                                                           */
/* ------------------------------------------------------------------ */

/**
 * Add an alias pointing at either a global food or an org food. Exactly one of
 * `globalFoodId` / `orgFoodId` must be provided. Aliases are stored normalized
 * so matchFood's lookup stays consistent.
 */
export async function addAlias(
  target: { globalFoodId?: string; orgFoodId?: string },
  alias: string,
  orgId?: string,
  createdBy?: string,
): Promise<void> {
  if (!target.globalFoodId && !target.orgFoodId) {
    throw new Error('[foodService] addAlias: supply either globalFoodId or orgFoodId');
  }
  if (target.globalFoodId && target.orgFoodId) {
    throw new Error('[foodService] addAlias: supply only one of globalFoodId / orgFoodId');
  }

  const normalizedAlias = normalizeText(alias);
  if (!normalizedAlias) {
    throw new Error('[foodService] addAlias: alias is empty after normalization');
  }

  const { error } = await supabase.from('food_aliases').insert({
    alias: normalizedAlias,
    global_food_id: target.globalFoodId ?? null,
    org_food_id: target.orgFoodId ?? null,
    organization_id: orgId ?? null,
    created_by: createdBy ?? null,
  });
  check(error, 'addAlias');

  if (orgId && createdBy) {
    await logAction({
      action: 'food_alias.create',
      orgId,
      actorUserId: createdBy,
      metadata: { alias: normalizedAlias, ...target },
    });
  }
}
