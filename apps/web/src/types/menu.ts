import type { Tables } from './database';

export type NestedMenuItem = Tables<'menu_items'>;

export type NestedMenuSlot = Tables<'menu_slots'> & {
  meal_type_config: Tables<'meal_type_configs'> | null;
  items: NestedMenuItem[];
};

export type NestedMenuDay = Tables<'menu_days'> & {
  slots: NestedMenuSlot[];
};

export type NestedMenu = Tables<'menus'> & {
  days: NestedMenuDay[];
};

export type DailyView = {
  date: string;
  day_of_week: Tables<'menu_days'>['day_of_week'];
  menu: Tables<'menus'>;
  slots: NestedMenuSlot[];
};
