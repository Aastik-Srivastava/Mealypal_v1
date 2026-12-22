-- Proposed by end-to-end audit. Not applied.

-- SEC-02: Global food and alias write restrictions need a super-admin design decision.
-- Proposed policy names cannot be chosen safely until super-admin ownership is defined.

-- SEC-03: Fix menu-items read policy to require active membership.
DROP POLICY IF EXISTS "menu_items_read" ON public.menu_items;
CREATE POLICY "menu_items_read_active_member" ON public.menu_items
FOR SELECT USING (
  EXISTS (
    SELECT 1
    FROM public.menu_slots ms
    JOIN public.menu_days md ON md.id = ms.menu_day_id
    JOIN public.menus m ON m.id = md.menu_id
    WHERE ms.id = menu_items.menu_slot_id
      AND public.is_org_member(m.organization_id)
  )
);

-- SEC-04: Prevent meal-log inserts outside the current user's active organization.
DROP POLICY IF EXISTS "meal_logs_insert_own" ON public.meal_logs;
CREATE POLICY "meal_logs_insert_own" ON public.meal_logs
FOR INSERT WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.is_org_member(organization_id)
);

DROP POLICY IF EXISTS "meal_log_custom_items_insert_own" ON public.meal_log_custom_items;
CREATE POLICY "meal_log_custom_items_insert_own" ON public.meal_log_custom_items
FOR INSERT WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.is_org_member(organization_id)
);

-- DI-01: Ingestion item constraints.
CREATE UNIQUE INDEX IF NOT EXISTS menu_days_menu_id_date_uidx
ON public.menu_days(menu_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS menu_slots_day_meal_uidx
ON public.menu_slots(menu_day_id, meal_type_config_id);
CREATE UNIQUE INDEX IF NOT EXISTS org_foods_org_lower_name_uidx
ON public.org_foods(organization_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS foods_lower_name_uidx
ON public.foods(lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS food_aliases_org_lower_alias_uidx
ON public.food_aliases(organization_id, lower(alias))
WHERE organization_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS food_aliases_global_lower_alias_uidx
ON public.food_aliases(lower(alias))
WHERE organization_id IS NULL AND org_food_id IS NULL;

-- DI-02: Include estimated and manual statuses in menu-item constraints.
DO $$
DECLARE constraint_name text;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.menu_items'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%match_status%';
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.menu_items DROP CONSTRAINT %I', constraint_name);
  END IF;
  ALTER TABLE public.menu_items
    ADD CONSTRAINT menu_items_match_status_check
    CHECK (match_status IN (
      'matched_global',
      'matched_local',
      'manual',
      'unmatched',
      'ai_estimated'
    ));
END $$;

-- PERF-01: Query indexes.
CREATE INDEX IF NOT EXISTS menus_org_week_idx
ON public.menus(organization_id, week_start_date);
CREATE INDEX IF NOT EXISTS meal_logs_org_user_date_idx
ON public.meal_logs(organization_id, user_id, log_date);
CREATE INDEX IF NOT EXISTS custom_logs_org_user_date_idx
ON public.meal_log_custom_items(organization_id, user_id, log_date);
