import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';

import {
  getCurrentUser,
  getUserProfile,
  signIn as authSignIn,
  signOut as authSignOut,
  signUp as authSignUp,
} from '@/services/authService';
import { supabase } from '@/services/supabase';
import { useOrgStore } from '@/stores/orgStore';
import type { Tables } from '@/types/database';

type UserProfile = Tables<'user_profiles'>;

type AuthStore = {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isSuperAdmin: boolean;
  isLoading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

let unsubscribeAuthState: (() => void) | null = null;

const SUPER_ADMIN_EMAILS = (import.meta.env.VITE_SUPER_ADMIN_EMAILS ?? '')
  .split(',')
  .map((email: string) => email.trim().toLowerCase())
  .filter(Boolean);

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
};

const loadProfileWithRetry = async (userId: string): Promise<UserProfile | null> => {
  let profile = await getUserProfile(userId);

  if (!profile) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    profile = await getUserProfile(userId);
  }

  return profile;
};

const isSuperAdminEmail = (user: User | null): boolean => {
  const email = user?.email?.toLowerCase();
  return Boolean(email && SUPER_ADMIN_EMAILS.includes(email));
};

const clearAuthState = (set: (partial: Partial<AuthStore>) => void) => {
  useOrgStore.getState().clearOrgs();
  set({ user: null, session: null, profile: null, isSuperAdmin: false });
};

const loadUserState = async (
  session: Session,
  set: (partial: Partial<AuthStore>) => void,
): Promise<void> => {
  set({ session, user: session.user, isSuperAdmin: isSuperAdminEmail(session.user) });
  const profile = await loadProfileWithRetry(session.user.id);
  set({ profile });
  await useOrgStore.getState().fetchMyOrgs(session.user.id);
};

const subscribeToAuthChanges = (set: (partial: Partial<AuthStore>) => void): (() => void) => {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(async (_event, session) => {
    if (!session) {
      clearAuthState(set);
      return;
    }

    await loadUserState(session, set);
  });

  return () => subscription.unsubscribe();
};

const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  session: null,
  profile: null,
  isSuperAdmin: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    set({ isLoading: true, error: null });

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      unsubscribeAuthState?.();
      unsubscribeAuthState = subscribeToAuthChanges(set);

      if (!session) {
        clearAuthState(set);
        return;
      }

      await loadUserState(session, set);
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  signIn: async (email, password) => {
    set({ isLoading: true, error: null });

    try {
      await authSignIn(email, password);

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user ?? (await getCurrentUser());

      if (!session || !user) {
        clearAuthState(set);
        return;
      }

      await loadUserState(session, set);
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  signUp: async (email, password, fullName) => {
    set({ isLoading: true, error: null });

    try {
      const session = await authSignUp(email, password, fullName);

      if (!session) {
        clearAuthState(set);
        return false;
      }

      await loadUserState(session, set);
      return true;
    } catch (error) {
      set({ error: getErrorMessage(error) });
      return false;
    } finally {
      set({ isLoading: false });
    }
  },

  signOut: async () => {
    set({ isLoading: true, error: null });

    try {
      await authSignOut();
      clearAuthState(set);
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));

export default useAuthStore;
