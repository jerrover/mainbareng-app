import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { api } from '../services/api';

const STORAGE_KEY = '@mabar_chat_last_read_v1';

interface ChatUnreadState {
  unreadBySession: Record<string, number>;
  totalUnread: number;
  lastReadBySession: Record<string, string>;
  hydrated: boolean;
  refreshChatUnread: (userId?: string | null) => Promise<void>;
  markSessionRead: (sessionId?: string | null) => Promise<void>;
  incrementSessionUnread: (sessionId?: string | null) => void;
  clearChatUnread: () => void;
}

function sumCounts(map: Record<string, number>): number {
  return Object.values(map).reduce((acc, n) => acc + (n > 0 ? n : 0), 0);
}

export const useChatUnreadStore = create<ChatUnreadState>((set, get) => ({
  unreadBySession: {},
  totalUnread: 0,
  lastReadBySession: {},
  hydrated: false,

  refreshChatUnread: async (userId?: string | null) => {
    if (!userId) {
      set({ unreadBySession: {}, totalUnread: 0 });
      return;
    }

    let lastRead = get().lastReadBySession;
    if (!get().hydrated) {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            lastRead = parsed;
          }
        }
      } catch {
        // Ignore corrupt storage
      }
      set({ lastReadBySession: lastRead, hydrated: true });
    }

    const rows = await api.getSessionMessagesSummary();
    const counts: Record<string, number> = {};

    for (const row of rows) {
      if (!row?.session_id || !row?.created_at) continue;
      const lastReadIso = lastRead[row.session_id];
      if (!lastReadIso || row.created_at > lastReadIso) {
        counts[row.session_id] = (counts[row.session_id] || 0) + 1;
      }
    }

    set({
      unreadBySession: counts,
      totalUnread: sumCounts(counts)
    });
  },

  markSessionRead: async (sessionId?: string | null) => {
    if (!sessionId) return;
    const nowIso = new Date().toISOString();
    const nextLastRead = { ...get().lastReadBySession, [sessionId]: nowIso };
    const nextUnread = { ...get().unreadBySession };
    delete nextUnread[sessionId];

    set({
      lastReadBySession: nextLastRead,
      unreadBySession: nextUnread,
      totalUnread: sumCounts(nextUnread)
    });

    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextLastRead));
    } catch {
      // Ignore storage write errors
    }
  },

  incrementSessionUnread: (sessionId?: string | null) => {
    if (!sessionId) return;
    const nextUnread = {
      ...get().unreadBySession,
      [sessionId]: (get().unreadBySession[sessionId] || 0) + 1
    };
    set({
      unreadBySession: nextUnread,
      totalUnread: sumCounts(nextUnread)
    });
  },

  clearChatUnread: () => set({ unreadBySession: {}, totalUnread: 0 })
}));
