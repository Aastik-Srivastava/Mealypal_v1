import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';

import {
  getCurrentUser,
  getSession,
  getUserProfile,
  onAuthStateChange,
  signIn as authSignIn,
  signOut as authSignOut,
  signUp as authSignUp,
} from '@/services/authService';
import type { Tables } from '@/types/database';

type UserProfile = Tables<'user_profiles'>;

type AuthStore = {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

let unsubscribeAuthState: (() => void) | null = null;

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
};

const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  session: null,
  profile: null,
  isLoading: false,
  error: null,

  initialize: async () => {
    set({ isLoading: true, error: null });

    try {
      const session = await getSession();
      const user = session?.user ?? (await getCurrentUser());
      const profile = user ? await getUserProfile(user.id) : null;

      set({ user, session, profile });

      unsubscribeAuthState?.();
      unsubscribeAuthState = onAuthStateChange(async (authUser) => {
        const authSession = await getSession();
        const authProfile = authUser ? await getUserProfile(authUser.id) : null;

        set({
          user: authUser,
          session: authSession,
          profile: authProfile,
        });
      });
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

      const session = await getSession();
      const user = session?.user ?? (await getCurrentUser());
      const profile = user ? await getUserProfile(user.id) : null;

      set({ user, session, profile });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  signUp: async (email, password, fullName) => {
    set({ isLoading: true, error: null });

    try {
      await authSignUp(email, password, fullName);

      const session = await getSession();
      const user = session?.user ?? (await getCurrentUser());
      const profile = user ? await getUserProfile(user.id) : null;

      set({ user, session, profile });
    } catch (error) {
      set({ error: getErrorMessage(error) });
    } finally {
      set({ isLoading: false });
    }
  },

  signOut: async () => {
    set({ isLoading: true, error: null });

    try {
      await authSignOut();
      set({ user: null, session: null, profile: null });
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
