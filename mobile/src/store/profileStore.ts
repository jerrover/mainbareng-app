import { create } from 'zustand';
import { User } from '@supabase/supabase-js';
import { api, ApiProfile } from '../services/api';
import { supabase } from '../services/supabase';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  phoneNumber: string;
  creditScore: number;
  totalSessions: number;
  showUpRate: number;
}

interface ProfileState {
  profile: UserProfile | null;
  isLoading: boolean;
  lastFetchedUserId: string | null;
  fetchProfile: (
    user: User | null | undefined,
    options?: { force?: boolean }
  ) => Promise<UserProfile | null>;
  syncFromApiProfile: (apiProfile: ApiProfile) => void;
  patchProfile: (partial: Partial<UserProfile>) => void;
  clearProfile: () => void;
}

let requestVersion = 0;
let inFlightFetch: {
  userId: string;
  version: number;
  promise: Promise<UserProfile | null>;
} | null = null;

function resolveFallbackName(user?: User | null, dbName?: string | null): string {
  return (
    dbName ||
    user?.user_metadata?.full_name ||
    user?.email?.split('@')[0] ||
    'Pemain Mabar'
  );
}

function mapApiProfile(apiProfile: ApiProfile, user?: User | null): UserProfile {
  return {
    id: apiProfile.id,
    fullName: resolveFallbackName(user, apiProfile.full_name),
    email: apiProfile.email || user?.email || '',
    avatarUrl: apiProfile.avatar_url ?? null,
    phoneNumber: apiProfile.phone_number ?? '',
    creditScore: apiProfile.credit_score ?? 100,
    totalSessions: apiProfile.total_sessions_completed ?? 0,
    showUpRate: apiProfile.show_up_rate ?? 100
  };
}

export const useProfileStore = create<ProfileState>((set, get) => ({
  profile: null,
  isLoading: false,
  lastFetchedUserId: null,

  fetchProfile: async (user, options) => {
    if (!user?.id) {
      requestVersion += 1;
      inFlightFetch = null;
      set({ profile: null, isLoading: false, lastFetchedUserId: null });
      return null;
    }

    const force = options?.force ?? false;
    if (!force && inFlightFetch && inFlightFetch.userId === user.id) {
      return inFlightFetch.promise;
    }

    const currentVersion = ++requestVersion;
    const isSwitchingUser = get().profile?.id !== user.id;

    set({
      isLoading: true,
      ...(isSwitchingUser ? { profile: null, lastFetchedUserId: null } : {})
    });

    const promise = (async (): Promise<UserProfile | null> => {
      try {
        const apiProf = await api.getMyProfile();
        if (currentVersion !== requestVersion) {
          return get().profile;
        }

        if (apiProf) {
          const mapped = mapApiProfile(apiProf, user);
          set({
            profile: mapped,
            isLoading: false,
            lastFetchedUserId: user.id
          });
          return mapped;
        }

        const { data, error } = await supabase
          .from('profiles')
          .select(
            'full_name, email, avatar_url, phone_number, credit_score, total_sessions_completed, show_up_rate'
          )
          .eq('id', user.id)
          .maybeSingle();

        if (currentVersion !== requestVersion) {
          return get().profile;
        }

        if (error) {
          console.warn('[ProfileStore] Fallback query error:', error.message);
        }

        const fallbackProfile: UserProfile = {
          id: user.id,
          fullName: resolveFallbackName(user, data?.full_name),
          email: data?.email || user.email || '',
          avatarUrl: data?.avatar_url ?? null,
          phoneNumber: data?.phone_number ?? '',
          creditScore: (!error && data?.credit_score) ?? 100,
          totalSessions: (!error && data?.total_sessions_completed) ?? 0,
          showUpRate: (!error && data?.show_up_rate) ?? 100
        };

        set({
          profile: fallbackProfile,
          isLoading: false,
          lastFetchedUserId: user.id
        });
        return fallbackProfile;
      } catch (err) {
        if (currentVersion === requestVersion) {
          console.warn('[ProfileStore] Unexpected fetch error:', err);
          set({ isLoading: false });
        }
        return get().profile;
      } finally {
        if (inFlightFetch?.userId === user.id && inFlightFetch.version === currentVersion) {
          inFlightFetch = null;
        }
      }
    })();

    inFlightFetch = { userId: user.id, version: currentVersion, promise };
    return promise;
  },

  syncFromApiProfile: (apiProfile) => {
    // Invalidate any older in-flight GET so stale data never overwrites a fresh mutation
    requestVersion += 1;
    inFlightFetch = null;
    const mapped = mapApiProfile(apiProfile);
    set({
      profile: mapped,
      isLoading: false,
      lastFetchedUserId: mapped.id
    });
  },

  patchProfile: (partial) => {
    const current = get().profile;
    if (!current) return;
    requestVersion += 1;
    inFlightFetch = null;
    set({
      profile: { ...current, ...partial }
    });
  },

  clearProfile: () => {
    requestVersion += 1;
    inFlightFetch = null;
    set({ profile: null, isLoading: false, lastFetchedUserId: null });
  }
}));
