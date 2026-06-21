import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

import { supabase } from '@/services/supabase';
import type { Tables, TablesInsert } from '@/types/database';

export type UserProfile = Tables<'user_profiles'>;

type UserProfilesQuery = {
  insert: (values: TablesInsert<'user_profiles'>) => Promise<{ error: Error | null }>;
  update: (values: Partial<UserProfile>) => {
    eq: (column: 'id', value: string) => Promise<{ error: Error | null }>;
  };
};

export async function signUp(
  email: string,
  password: string,
  fullName: string,
): Promise<Session | null> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    throw new Error(`Sign up failed: ${error.message}`);
  }

  return data.session;
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw new Error(`Sign in failed: ${error.message}`);
  }
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(`Sign out failed: ${error.message}`);
  }
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(`Failed to get session: ${error.message}`);
  }

  return data.session;
}

export async function getCurrentUser(): Promise<User | null> {
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    if (error.message.includes('Auth session missing')) {
      return null;
    }

    throw new Error(`Failed to get current user: ${error.message}`);
  }

  return data.user;
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to get user profile: ${error.message}`);
  }

  return data;
}

export async function ensureUserProfile(userId: string): Promise<UserProfile> {
  const existingProfile = await getUserProfile(userId);

  if (existingProfile) {
    return existingProfile;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    throw new Error(`Failed to get current user: ${userError.message}`);
  }

  if (!user || user.id !== userId) {
    throw new Error('Unable to create profile for the current user.');
  }

  const fullName =
    typeof user.user_metadata.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : (user.email?.split('@')[0] ?? 'MealyPAL User');

  const { error } = await (supabase.from('user_profiles') as unknown as UserProfilesQuery)
    .insert({
      id: user.id,
      full_name: fullName,
      gender: 'other',
      onboarding_status: 'in_progress',
    });

  if (error) {
    throw new Error(`Failed to create user profile: ${error.message}`);
  }

  const createdProfile = await getUserProfile(userId);

  if (!createdProfile) {
    throw new Error('Failed to load user profile after creating it.');
  }

  return createdProfile;
}

export async function updateUserProfile(
  userId: string,
  data: Partial<UserProfile>,
): Promise<void> {
  const { error } = await (supabase.from('user_profiles') as unknown as UserProfilesQuery)
    .update(data)
    .eq('id', userId);

  if (error) {
    throw new Error(`Failed to update user profile: ${error.message}`);
  }
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, user: User | null) => void,
): () => void {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session?.user ?? null);
  });

  return () => subscription.unsubscribe();
}
