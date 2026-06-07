CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  height_cm DECIMAL(5,1),
  weight_kg DECIMAL(5,1),
  goal TEXT CHECK (goal IN ('bulk', 'maintain', 'cut')),
  target_calories INTEGER,
  target_protein_g DECIMAL(6,1),
  target_carbs_g DECIMAL(6,1),
  target_fat_g DECIMAL(6,1),
  onboarding_status TEXT NOT NULL DEFAULT 'not_started' CHECK (onboarding_status IN ('not_started', 'in_progress', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  org_code TEXT NOT NULL UNIQUE,
  org_type TEXT,
  description TEXT,
  logo_url TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.org_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (organization_id, user_id)
);

CREATE TABLE public.meal_type_configs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE public.foods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein DECIMAL(6,1) NOT NULL,
  carbs DECIMAL(6,1) NOT NULL,
  fats DECIMAL(6,1) NOT NULL,
  serving_label TEXT,
  source TEXT,
  verified BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX foods_lower_name_idx ON public.foods (lower(name));
CREATE INDEX foods_name_trgm_idx ON public.foods USING gin (name gin_trgm_ops);

CREATE TABLE public.org_foods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein DECIMAL(6,1) NOT NULL,
  carbs DECIMAL(6,1) NOT NULL,
  fats DECIMAL(6,1) NOT NULL,
  serving_label TEXT,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX org_foods_organization_id_idx ON public.org_foods (organization_id);
CREATE INDEX org_foods_lower_name_idx ON public.org_foods (organization_id, lower(name));

CREATE TABLE public.food_aliases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  alias TEXT NOT NULL,
  global_food_id UUID REFERENCES public.foods(id) ON DELETE CASCADE,
  org_food_id UUID REFERENCES public.org_foods(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (global_food_id IS NOT NULL AND org_food_id IS NULL)
    OR (global_food_id IS NULL AND org_food_id IS NOT NULL)
  )
);

CREATE INDEX food_aliases_lower_alias_idx ON public.food_aliases (lower(alias));
CREATE INDEX food_aliases_alias_trgm_idx ON public.food_aliases USING gin (alias gin_trgm_ops);
CREATE INDEX food_aliases_organization_id_idx ON public.food_aliases (organization_id);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  actor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id UUID,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_organization_id_created_at_idx ON public.audit_logs (organization_id, created_at DESC);

CREATE TABLE public.menus (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  week_start_date DATE NOT NULL,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, week_start_date)
);

CREATE TABLE public.menu_days (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_id UUID NOT NULL REFERENCES public.menus(id) ON DELETE CASCADE,
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')),
  date DATE NOT NULL
);

CREATE INDEX menu_days_menu_id_idx ON public.menu_days (menu_id);

CREATE TABLE public.menu_slots (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_day_id UUID NOT NULL REFERENCES public.menu_days(id) ON DELETE CASCADE,
  meal_type_config_id UUID NOT NULL REFERENCES public.meal_type_configs(id) ON DELETE RESTRICT,
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX menu_slots_menu_day_id_idx ON public.menu_slots (menu_day_id);

CREATE TABLE public.menu_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_slot_id UUID NOT NULL REFERENCES public.menu_slots(id) ON DELETE CASCADE,
  food_name_raw TEXT NOT NULL,
  global_food_id UUID REFERENCES public.foods(id) ON DELETE SET NULL,
  org_food_id UUID REFERENCES public.org_foods(id) ON DELETE SET NULL,
  calories INTEGER NOT NULL,
  protein DECIMAL(6,1) NOT NULL,
  carbs DECIMAL(6,1) NOT NULL,
  fats DECIMAL(6,1) NOT NULL,
  match_status TEXT NOT NULL CHECK (match_status IN ('matched_global', 'matched_local', 'manual', 'unmatched')),
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX menu_items_menu_slot_id_idx ON public.menu_items (menu_slot_id);

CREATE TABLE public.meal_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  meal_type_name TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein_g DECIMAL(6,1) NOT NULL,
  carbs_g DECIMAL(6,1) NOT NULL,
  fat_g DECIMAL(6,1) NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX meal_logs_organization_id_log_date_idx ON public.meal_logs (organization_id, log_date);
CREATE INDEX meal_logs_user_id_log_date_idx ON public.meal_logs (user_id, log_date);

CREATE TABLE public.meal_log_custom_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  meal_type_name TEXT NOT NULL,
  food_name TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein_g DECIMAL(6,1) NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX meal_log_custom_items_user_id_log_date_idx ON public.meal_log_custom_items (user_id, log_date);
