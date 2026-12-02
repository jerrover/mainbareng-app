import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Preferensi lokal (bukan rahasia, tapi tetap disimpan di SecureStore
 * agar tidak perlu menambah dependency AsyncStorage baru di modul ini).
 */
export interface AppPreferences {
  remindersEnabled: boolean;
  reminderLeadHours: number;
  hapticFeedback: boolean;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  remindersEnabled: true,
  reminderLeadHours: 2,
  hapticFeedback: true
};

const KEY = 'mabar.preferences.v1';

function memoryFallback(): AppPreferences {
  return { ...DEFAULT_PREFERENCES };
}

let cache: AppPreferences | null = null;

function sanitize(raw: any): AppPreferences {
  const lead = Number(raw?.reminderLeadHours);
  return {
    remindersEnabled:
      typeof raw?.remindersEnabled === 'boolean'
        ? raw.remindersEnabled
        : DEFAULT_PREFERENCES.remindersEnabled,
    reminderLeadHours: Number.isFinite(lead) && lead > 0 ? lead : DEFAULT_PREFERENCES.reminderLeadHours,
    hapticFeedback:
      typeof raw?.hapticFeedback === 'boolean'
        ? raw.hapticFeedback
        : DEFAULT_PREFERENCES.hapticFeedback
  };
}

export async function loadPreferences(): Promise<AppPreferences> {
  if (cache) return cache;
  try {
    if (Platform.OS === 'web') {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(KEY) : null;
      cache = raw ? sanitize(JSON.parse(raw)) : memoryFallback();
      return cache;
    }
    const raw = await SecureStore.getItemAsync(KEY);
    cache = raw ? sanitize(JSON.parse(raw)) : memoryFallback();
    return cache;
  } catch {
    cache = memoryFallback();
    return cache;
  }
}

export async function savePreferences(next: AppPreferences): Promise<void> {
  const clean = sanitize(next);
  cache = clean;
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(KEY, JSON.stringify(clean));
      }
      return;
    }
    await SecureStore.setItemAsync(KEY, JSON.stringify(clean));
  } catch {
    // Biarkan cache memori jadi sumber kebenaran sesi ini.
  }
}
