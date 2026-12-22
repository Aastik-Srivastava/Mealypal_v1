import type { Session, User } from '@supabase/supabase-js';
import { create } from 'zustand';

import {
  getCurrentUser,
  getUserProfile,
  signIn as authSignIn,
  signOut as authSignOut,
  signUp as authSignUp,
} from '@/services/authService';
import { queryClient } from '@/services/queryClient';
import { supabase } from '@/services/supabase';
import { useOrgStore } from '@/stores/orgStore';
import useUploadJobStore from '@/stores/uploadJobStore';
import type { Tables } from '@/types/database';

type UserProfile = Tables<'user_profiles'>;

type AuthStore = {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  initialized: boolean;
  isLoading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  dispose: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

let unsubscribeAuthState: (() => void) | null = null;
let initializationGeneration = 0;
let initializationInFlight = false;
let userStateGeneration = 0;
let pendingUserLoad: { userId: string; promise: Promise<void> } | null = null;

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

const clearAuthState = (
  set: (partial: Partial<AuthStore>) => void,
  nextUserId: string | null = null,
) => {
  userStateGeneration += 1;
  pendingUserLoad = null;
  queryClient.clear();
  useOrgStore.getState().clearOrgs();
  if (useUploadJobStore.getState().userId !== nextUserId) {
    useUploadJobStore.getState().reset();
  }
  set({ user: null, session: null, profile: null });
};

const loadUserState = async (
  session: Session,
  set: (partial: Partial<AuthStore>) => void,
  get: () => AuthStore,
): Promise<void> => {
  const userId = session.user.id;
  set({ session, user: session.user });
  if (pendingUserLoad?.userId === userId) return pendingUserLoad.promise;
  if (get().profile && get().user?.id === userId) return Promise.resolve();

  const generation = userStateGeneration;
  const promise = (async () => {
    const profile = await loadProfileWithRetry(userId);
    if (generation !== userStateGeneration || get().user?.id !== userId) return;
    set({ profile });
    await useOrgStore.getState().fetchMyOrgs(userId);
  })();
  pendingUserLoad = { userId, promise };

  try {
    await promise;
  } finally {
    if (pendingUserLoad?.promise === promise) pendingUserLoad = null;
  }
};

const subscribeToAuthChanges = (
  set: (partial: Partial<AuthStore>) => void,
  get: () => AuthStore,
): (() => void) => {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;

    if (!session) {
      if (get().user) clearAuthState(set);
      return;
    }

    if (get().user?.id === session.user.id) {
      set({ session, user: session.user });
      return;
    }

    clearAuthState(set, session.user.id);
    try {
      await loadUserState(session, set, get);
    } catch (error) {
      set({ error: getErrorMessage(error) });
    }
  });

  return () => subscription.unsubscribe();
};

const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  session: null,
  profile: null,
  initialized: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    if (unsubscribeAuthState === null) {
      unsubscribeAuthState = subscribeToAuthChanges(set, get);
    }
    if (get().initialized || initializationInFlight) return;

    initializationInFlight = true;
    const generation = ++initializationGeneration;
    set({ isLoading: true, error: null });

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (generation !== initializationGeneration) return;

      if (!session) {
        if (get().user) clearAuthState(set);
        return;
      }

      if (get().user?.id !== session.user.id) {
        clearAuthState(set, session.user.id);
        await loadUserState(session, set, get);
      } else {
        set({ session, user: session.user });
        if (pendingUserLoad?.userId === session.user.id) await pendingUserLoad.promise;
      }
    } catch (error) {
      if (generation === initializationGeneration) {
        set({ error: getErrorMessage(error) });
      }
    } finally {
      if (generation === initializationGeneration) {
        initializationInFlight = false;
        set({ initialized: true, isLoading: false });
      }
    }
  },

  dispose: () => {
    initializationGeneration += 1;
    initializationInFlight = false;
    userStateGeneration += 1;
    pendingUserLoad = null;
    unsubscribeAuthState?.();
    unsubscribeAuthState = null;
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
        if (get().user) clearAuthState(set);
        return;
      }

      if (get().user?.id !== session.user.id) {
        clearAuthState(set, session.user.id);
        await loadUserState(session, set, get);
      } else {
        set({ session, user: session.user });
        if (pendingUserLoad?.userId === session.user.id) await pendingUserLoad.promise;
      }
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
        if (get().user) clearAuthState(set);
        return false;
      }

      if (get().user?.id !== session.user.id) {
        clearAuthState(set, session.user.id);
        await loadUserState(session, set, get);
      } else {
        set({ session, user: session.user });
        if (pendingUserLoad?.userId === session.user.id) await pendingUserLoad.promise;
      }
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
      queryClient.clear();
      if (get().user) clearAuthState(set);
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
