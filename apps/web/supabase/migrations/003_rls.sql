CREATE OR REPLACE FUNCTION public.is_org_member(org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members om
    WHERE om.organization_id = org_id
      AND om.user_id = auth.uid()
      AND om.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin(org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members om
    WHERE om.organization_id = org_id
      AND om.user_id = auth.uid()
      AND om.role = 'admin'
      AND om.is_active = true
  );
$$;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_type_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_log_custom_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_profiles_select_own" ON public.user_profiles
FOR SELECT
USING (id = auth.uid());

CREATE POLICY "user_profiles_update_own" ON public.user_profiles
FOR UPDATE
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

CREATE POLICY "organizations_read_member" ON public.organizations
FOR SELECT
USING (public.is_org_member(id));

CREATE POLICY "organizations_update_creator" ON public.organizations
FOR UPDATE
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

CREATE POLICY "organizations_insert_authenticated" ON public.organizations
FOR INSERT
WITH CHECK (auth.uid() = created_by);

CREATE POLICY "org_members_select_own" ON public.org_members
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "org_members_admin_select" ON public.org_members
FOR SELECT
USING (public.is_org_admin(organization_id));

CREATE POLICY "org_members_admin_insert" ON public.org_members
FOR INSERT
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "org_members_admin_update" ON public.org_members
FOR UPDATE
USING (public.is_org_admin(organization_id))
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "meal_type_configs_read_member" ON public.meal_type_configs
FOR SELECT
USING (public.is_org_member(organization_id));

CREATE POLICY "meal_type_configs_admin_insert" ON public.meal_type_configs
FOR INSERT
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "meal_type_configs_admin_update" ON public.meal_type_configs
FOR UPDATE
USING (public.is_org_admin(organization_id))
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "meal_type_configs_admin_delete" ON public.meal_type_configs
FOR DELETE
USING (public.is_org_admin(organization_id));

CREATE POLICY "foods_read_authenticated" ON public.foods
FOR SELECT
USING (auth.role() = 'authenticated');

CREATE POLICY "foods_insert_authenticated" ON public.foods
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "foods_update_authenticated" ON public.foods
FOR UPDATE
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "org_foods_read_member" ON public.org_foods
FOR SELECT
USING (public.is_org_member(organization_id));

CREATE POLICY "org_foods_admin_insert" ON public.org_foods
FOR INSERT
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "org_foods_admin_update" ON public.org_foods
FOR UPDATE
USING (public.is_org_admin(organization_id))
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "food_aliases_read_authenticated" ON public.food_aliases
FOR SELECT
USING (auth.role() = 'authenticated');

CREATE POLICY "food_aliases_insert_authenticated" ON public.food_aliases
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "audit_logs_admin_read" ON public.audit_logs
FOR SELECT
USING (
  organization_id IS NOT NULL
  AND public.is_org_admin(organization_id)
);

CREATE POLICY "audit_logs_insert_authenticated" ON public.audit_logs
FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated'
  AND actor_user_id = auth.uid()
);

CREATE POLICY "menus_read_member" ON public.menus
FOR SELECT
USING (public.is_org_member(organization_id));

CREATE POLICY "menus_admin_insert" ON public.menus
FOR INSERT
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "menus_admin_update" ON public.menus
FOR UPDATE
USING (public.is_org_admin(organization_id))
WITH CHECK (public.is_org_admin(organization_id));

CREATE POLICY "menu_days_read_member" ON public.menu_days
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.menus m
    WHERE m.id = menu_days.menu_id
      AND public.is_org_member(m.organization_id)
  )
);

CREATE POLICY "menu_days_admin_insert" ON public.menu_days
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menus m
    WHERE m.id = menu_days.menu_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "menu_days_admin_update" ON public.menu_days
FOR UPDATE
USING (
  EXISTS (
    SELECT 1
    FROM public.menus m
    WHERE m.id = menu_days.menu_id
      AND public.is_org_admin(m.organization_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menus m
    WHERE m.id = menu_days.menu_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "menu_slots_read_member" ON public.menu_slots
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.menu_days md
    JOIN public.menus m ON m.id = md.menu_id
    WHERE md.id = menu_slots.menu_day_id
      AND public.is_org_member(m.organization_id)
  )
);

CREATE POLICY "menu_slots_admin_insert" ON public.menu_slots
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menu_days md
    JOIN public.menus m ON m.id = md.menu_id
    WHERE md.id = menu_slots.menu_day_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "menu_slots_admin_update" ON public.menu_slots
FOR UPDATE
USING (
  EXISTS (
    SELECT 1
    FROM public.menu_days md
    JOIN public.menus m ON m.id = md.menu_id
    WHERE md.id = menu_slots.menu_day_id
      AND public.is_org_admin(m.organization_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menu_days md
    JOIN public.menus m ON m.id = md.menu_id
    WHERE md.id = menu_slots.menu_day_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "menu_items_read" ON menu_items FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM menu_slots ms
    JOIN menu_days md ON md.id = ms.menu_day_id
    JOIN menus m ON m.id = md.menu_id
    JOIN org_members om ON om.organization_id = m.organization_id
    WHERE ms.id = menu_items.menu_slot_id AND om.user_id = auth.uid()
  )
);

CREATE POLICY "menu_items_admin_insert" ON public.menu_items
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menu_slots ms
    JOIN public.menu_days md ON md.id = ms.menu_day_id
    JOIN public.menus m ON m.id = md.menu_id
    WHERE ms.id = menu_items.menu_slot_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "menu_items_admin_update" ON public.menu_items
FOR UPDATE
USING (
  EXISTS (
    SELECT 1
    FROM public.menu_slots ms
    JOIN public.menu_days md ON md.id = ms.menu_day_id
    JOIN public.menus m ON m.id = md.menu_id
    WHERE ms.id = menu_items.menu_slot_id
      AND public.is_org_admin(m.organization_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.menu_slots ms
    JOIN public.menu_days md ON md.id = ms.menu_day_id
    JOIN public.menus m ON m.id = md.menu_id
    WHERE ms.id = menu_items.menu_slot_id
      AND public.is_org_admin(m.organization_id)
  )
);

CREATE POLICY "meal_logs_select_own" ON public.meal_logs
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "meal_logs_admin_select" ON public.meal_logs
FOR SELECT
USING (public.is_org_admin(organization_id));

CREATE POLICY "meal_logs_insert_own" ON public.meal_logs
FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "meal_logs_delete_own" ON public.meal_logs
FOR DELETE
USING (user_id = auth.uid());

CREATE POLICY "meal_log_custom_items_select_own" ON public.meal_log_custom_items
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "meal_log_custom_items_insert_own" ON public.meal_log_custom_items
FOR INSERT
WITH CHECK (user_id = auth.uid());

CREATE POLICY "meal_log_custom_items_delete_own" ON public.meal_log_custom_items
FOR DELETE
USING (user_id = auth.uid());
