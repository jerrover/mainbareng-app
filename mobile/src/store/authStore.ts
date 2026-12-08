import { create } from 'zustand';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../services/supabase';
import { useProfileStore } from './profileStore';

interface AuthState {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  setSession: (session: Session | null) => void;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  isLoading: true,
  setSession: (session) => {
    const prevUserId = get().user?.id;
    const nextUserId = session?.user?.id;
    if (!nextUserId || (prevUserId && prevUserId !== nextUserId)) {
      useProfileStore.getState().clearProfile();
    }
    set({
      session,
      user: session?.user ?? null,
      isLoading: false
    });
  },
  signOut: async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[AuthStore] Error signing out:', err);
    } finally {
      useProfileStore.getState().clearProfile();
      set({ session: null, user: null, isLoading: false });
    }
  }
}));
