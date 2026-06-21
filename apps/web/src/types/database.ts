export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      user_profiles: {
        Row: {
          id: string;
          full_name: string;
          gender: 'male' | 'female' | 'other';
          age: number | null;
          height_cm: number | null;
          weight_kg: number | null;
          diet_preference: 'veg' | 'eggitarian' | 'non_veg' | null;
          goal: 'bulk' | 'maintain' | 'cut' | null;
          target_calories: number | null;
          target_protein_g: number | null;
          target_carbs_g: number | null;
          target_fat_g: number | null;
          onboarding_status: 'not_started' | 'in_progress' | 'completed';
          approved_to_create_org: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          gender: 'male' | 'female' | 'other';
          age?: number | null;
          height_cm?: number | null;
          weight_kg?: number | null;
          diet_preference?: 'veg' | 'eggitarian' | 'non_veg' | null;
          goal?: 'bulk' | 'maintain' | 'cut' | null;
          target_calories?: number | null;
          target_protein_g?: number | null;
          target_carbs_g?: number | null;
          target_fat_g?: number | null;
          onboarding_status?: 'not_started' | 'in_progress' | 'completed';
          approved_to_create_org?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          gender?: 'male' | 'female' | 'other';
          age?: number | null;
          height_cm?: number | null;
          weight_kg?: number | null;
          diet_preference?: 'veg' | 'eggitarian' | 'non_veg' | null;
          goal?: 'bulk' | 'maintain' | 'cut' | null;
          target_calories?: number | null;
          target_protein_g?: number | null;
          target_carbs_g?: number | null;
          target_fat_g?: number | null;
          onboarding_status?: 'not_started' | 'in_progress' | 'completed';
          approved_to_create_org?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          org_code: string;
          org_type: string | null;
          description: string | null;
          logo_url: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          org_code: string;
          org_type?: string | null;
          description?: string | null;
          logo_url?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          org_code?: string;
          org_type?: string | null;
          description?: string | null;
          logo_url?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      org_members: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          role: 'admin' | 'member';
          joined_at: string;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id: string;
          role: 'admin' | 'member';
          joined_at?: string;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string;
          role?: 'admin' | 'member';
          joined_at?: string;
          is_active?: boolean;
        };
        Relationships: [];
      };
      meal_type_configs: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          display_order: number;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          display_order: number;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          display_order?: number;
        };
        Relationships: [];
      };
      foods: {
        Row: {
          id: string;
          name: string;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          serving_label: string | null;
          source: string | null;
          verified: boolean;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          serving_label?: string | null;
          source?: string | null;
          verified?: boolean;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          calories?: number;
          protein?: number;
          carbs?: number;
          fats?: number;
          serving_label?: string | null;
          source?: string | null;
          verified?: boolean;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      org_foods: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          serving_label: string | null;
          diet_type: 'veg' | 'egg' | 'non_veg';
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          serving_label?: string | null;
          diet_type?: 'veg' | 'egg' | 'non_veg';
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          calories?: number;
          protein?: number;
          carbs?: number;
          fats?: number;
          serving_label?: string | null;
          diet_type?: 'veg' | 'egg' | 'non_veg';
          created_by?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      food_aliases: {
        Row: {
          id: string;
          alias: string;
          global_food_id: string | null;
          org_food_id: string | null;
          organization_id: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          alias: string;
          global_food_id?: string | null;
          org_food_id?: string | null;
          organization_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          alias?: string;
          global_food_id?: string | null;
          org_food_id?: string | null;
          organization_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          organization_id: string | null;
          actor_user_id: string;
          action: string;
          target_table: string | null;
          target_id: string | null;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id?: string | null;
          actor_user_id: string;
          action: string;
          target_table?: string | null;
          target_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          actor_user_id?: string;
          action?: string;
          target_table?: string | null;
          target_id?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      menus: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          week_start_date: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          week_start_date: string;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          week_start_date?: string;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      menu_days: {
        Row: {
          id: string;
          menu_id: string;
          day_of_week:
            | 'monday'
            | 'tuesday'
            | 'wednesday'
            | 'thursday'
            | 'friday'
            | 'saturday'
            | 'sunday';
          date: string;
        };
        Insert: {
          id?: string;
          menu_id: string;
          day_of_week:
            | 'monday'
            | 'tuesday'
            | 'wednesday'
            | 'thursday'
            | 'friday'
            | 'saturday'
            | 'sunday';
          date: string;
        };
        Update: {
          id?: string;
          menu_id?: string;
          day_of_week?:
            | 'monday'
            | 'tuesday'
            | 'wednesday'
            | 'thursday'
            | 'friday'
            | 'saturday'
            | 'sunday';
          date?: string;
        };
        Relationships: [];
      };
      menu_slots: {
        Row: {
          id: string;
          menu_day_id: string;
          meal_type_config_id: string;
          display_order: number;
        };
        Insert: {
          id?: string;
          menu_day_id: string;
          meal_type_config_id: string;
          display_order: number;
        };
        Update: {
          id?: string;
          menu_day_id?: string;
          meal_type_config_id?: string;
          display_order?: number;
        };
        Relationships: [];
      };
      menu_items: {
        Row: {
          id: string;
          menu_slot_id: string;
          food_name_raw: string;
          global_food_id: string | null;
          org_food_id: string | null;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          match_status: 'matched_global' | 'matched_local' | 'manual' | 'unmatched';
          diet_type: 'veg' | 'egg' | 'non_veg';
          display_order: number;
        };
        Insert: {
          id?: string;
          menu_slot_id: string;
          food_name_raw: string;
          global_food_id?: string | null;
          org_food_id?: string | null;
          calories: number;
          protein: number;
          carbs: number;
          fats: number;
          match_status: 'matched_global' | 'matched_local' | 'manual' | 'unmatched';
          diet_type?: 'veg' | 'egg' | 'non_veg';
          display_order: number;
        };
        Update: {
          id?: string;
          menu_slot_id?: string;
          food_name_raw?: string;
          global_food_id?: string | null;
          org_food_id?: string | null;
          calories?: number;
          protein?: number;
          carbs?: number;
          fats?: number;
          match_status?: 'matched_global' | 'matched_local' | 'manual' | 'unmatched';
          diet_type?: 'veg' | 'egg' | 'non_veg';
          display_order?: number;
        };
        Relationships: [];
      };
      meal_logs: {
        Row: {
          id: string;
          user_id: string;
          menu_item_id: string;
          organization_id: string;
          log_date: string;
          meal_type_name: string;
          calories: number;
          protein_g: number;
          carbs_g: number;
          fat_g: number;
          logged_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          menu_item_id: string;
          organization_id: string;
          log_date: string;
          meal_type_name: string;
          calories: number;
          protein_g: number;
          carbs_g: number;
          fat_g: number;
          logged_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          menu_item_id?: string;
          organization_id?: string;
          log_date?: string;
          meal_type_name?: string;
          calories?: number;
          protein_g?: number;
          carbs_g?: number;
          fat_g?: number;
          logged_at?: string;
        };
        Relationships: [];
      };
      meal_log_custom_items: {
        Row: {
          id: string;
          user_id: string;
          organization_id: string;
          log_date: string;
          meal_type_name: string;
          food_name: string;
          calories: number;
          protein_g: number;
          logged_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          organization_id: string;
          log_date: string;
          meal_type_name: string;
          food_name: string;
          calories: number;
          protein_g: number;
          logged_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          organization_id?: string;
          log_date?: string;
          meal_type_name?: string;
          food_name?: string;
          calories?: number;
          protein_g?: number;
          logged_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<TableName extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][TableName]['Row'];

export type TablesInsert<TableName extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][TableName]['Insert'];

export type TablesUpdate<TableName extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][TableName]['Update'];
