import { create } from 'zustand';
import { api } from '../services/api';

interface ReviewBadgeState {
  pendingCount: number;
  pendingSessionIds: string[];
  isLoading: boolean;
  refreshPendingReviews: (userId?: string | null) => Promise<void>;
  clearPendingReviews: () => void;
}

export const useReviewBadgeStore = create<ReviewBadgeState>((set) => ({
  pendingCount: 0,
  pendingSessionIds: [],
  isLoading: false,

  refreshPendingReviews: async (userId?: string | null) => {
    if (!userId) {
      set({ pendingCount: 0, pendingSessionIds: [], isLoading: false });
      return;
    }

    set({ isLoading: true });
    try {
      const res = await api.getPendingReviewsCount();
      set({
        pendingCount: res.count,
        pendingSessionIds: res.session_ids,
        isLoading: false
      });
    } catch {
      set({ isLoading: false });
    }
  },

  clearPendingReviews: () => set({ pendingCount: 0, pendingSessionIds: [], isLoading: false })
}));
