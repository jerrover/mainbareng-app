import { supabase } from './supabase';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://mainbareng-app.vercel.app';

const BASE_URL = API_BASE_URL;

export interface ApiProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  phone_number: string | null;
  credit_score: number;
  total_sessions_completed: number;
  show_up_rate: number;
  is_suspended: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiOvrRadarItem {
  key: string;
  label: string;
  name: string;
  value: number;
}

export interface ApiOvrProfile {
  ovr: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  is_calibrated: boolean;
  matches_played: number;
  total_reviews: number;
  radar: ApiOvrRadarItem[];
}

export interface ApiPublicPlayerActivity {
  activity_type: string;
  in_game_name?: string | null;
  game_id_tag?: string | null;
  preferred_role?: string | null;
  skill_rating_level: 'Beginner' | 'Intermediate' | 'Advanced' | string;
  skill_rating_points: number;
}

export interface ApiPublicPlayerProfile {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  credit_score: number;
  total_sessions_completed: number;
  show_up_rate: number;
  activities: ApiPublicPlayerActivity[];
  ovr_profile: ApiOvrProfile;
}

export type ReportReasonCategory = 'harassment' | 'no_show' | 'cheating' | 'hate_speech' | 'other';

export interface ApiCreditTransaction {
  id: string;
  user_id: string;
  session_id: string | null;
  delta: number;
  reason: string;
  balance_after: number | null;
  created_at: string;
}

export interface ApiAnonymousReview {
  id: string;
  session_id: string;
  attendance: ReviewAttendance;
  sportsmanship: ReviewSportsmanship;
  level_fit: ReviewLevelFit | null;
  notes: string | null;
  created_at: string;
}

export interface ApiActivityProfile {
  activity_type: string;
  in_game_name: string | null;
  game_id_tag: string | null;
  preferred_role: string | null;
  skill_rating_level: 'Beginner' | 'Intermediate' | 'Advanced';
  skill_rating_points: number;
}

export interface ApiVenue {
  id: string;
  name: string;
  address: string;
  city: string;
  category: 'sports' | 'esports';
  supported_activities: string[];
  rate_hourly_min: number;
  rate_hourly_max: number;
  contact_whatsapp: string;
  maps_url: string | null;
  latitude?: number | null;
  longitude?: number | null;
  source?: 'mabar' | 'osm';
  is_verified?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiSession {
  id: string;
  host_id: string;
  title: string;
  activity_type: string;
  session_category: 'sports' | 'esports';
  session_mode: 'play_now' | 'scheduled';
  status: 'OPEN' | 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  venue_id: string | null;
  custom_location: string | null;
  start_time: string;
  duration_minutes: number;
  end_time: string | null;
  max_slots: number;
  min_credit_score: number;
  required_skill_level: string | null;
  team_format: '2_teams' | 'free_for_all';
  estimated_cost_total: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  profiles?: {
    full_name?: string;
    credit_score?: number;
  } | null;
  venues?: {
    name?: string;
    address?: string;
    maps_url?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
}

export interface CreateSessionPayload {
  host_id: string;
  title: string;
  activity_type: string;
  session_category?: 'sports' | 'esports';
  session_mode?: 'play_now' | 'scheduled';
  venue_id?: string | null;
  custom_location?: string | null;
  start_time: string;
  duration_minutes?: number;
  max_slots: number;
  min_credit_score?: number;
  required_skill_level?: string | null;
  team_format?: '2_teams' | 'free_for_all';
  estimated_cost_total?: number;
  notes?: string | null;
}

// --- Peer review (Wave 4) ---

export interface ApiReviewTarget {
  participant_id: string;
  display_name: string;
  is_guest: boolean;
  assigned_team: 'Team A' | 'Team B' | null;
}

export type ReviewAttendance = 'on_time' | 'late' | 'no_show';
export type ReviewSportsmanship = 'good' | 'okay' | 'poor';
export type ReviewLevelFit = 'lower' | 'accurate' | 'higher';

export interface SubmitReviewItem {
  target_participant_id: string;
  attendance: ReviewAttendance;
  sportsmanship: ReviewSportsmanship;
  level_fit: ReviewLevelFit;
  notes?: string | null;
  is_guest?: boolean;
}

export interface SubmitReviewsResult {
  session_id: string;
  reviewer_id: string;
  submitted_count: number;
  skipped_guests: string[];
  results: Array<{
    review_id: string;
    target_participant_id: string;
    target_user_id: string;
    delta_applied: number;
    credit_score_after: number;
    is_suspended: boolean;
    attendance_status: string;
    total_sessions_completed: number;
    show_up_rate: number;
  }>;
}

export type PaymentReceiptStatus = 'UNPAID' | 'PENDING_HOST' | 'VERIFIED' | 'REJECTED';

export interface ReceiptOcrSummary {
  isValid: boolean;
  confidence: number;
  detectedCategory: string;
  bankDetected?: string;
  detectedAmount: number | null;
  amountMatched: boolean | null;
  reasons: string[];
}

export interface SessionReceiptRecord {
  id?: string;
  session_id: string;
  user_id: string;
  receipt_path: string | null;
  signed_url?: string | null;
  payment_status: PaymentReceiptStatus;
  ocr_valid: boolean;
  ocr_confidence: number;
  bank_detected?: string | null;
  detected_amount: number | null;
  expected_amount: number | null;
  reasons?: string[];
  verified_by?: string | null;
  verified_at?: string | null;
  updated_at?: string;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export class ReceiptUploadError extends Error {
  status?: number;
  isReceiptRejected: boolean;

  constructor(message: string, options?: { status?: number; isReceiptRejected?: boolean }) {
    super(message);
    this.name = 'ReceiptUploadError';
    this.status = options?.status;
    this.isReceiptRejected = Boolean(options?.isReceiptRejected);
  }
}

export const api = {
  baseUrl: BASE_URL,

  async getSessions(params?: { category?: string; mode?: string }): Promise<ApiSession[]> {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.mode) query.append('mode', params.mode);

    const qs = query.toString() ? `?${query.toString()}` : '';
    const res = await fetch(`${BASE_URL}/api/sessions${qs}`);
    if (!res.ok) {
      throw new Error(`Gagal mengambil sesi mabar: HTTP ${res.status}`);
    }
    const json = await res.json();
    return json.data || [];
  },

  async getVenues(params?: { category?: string }): Promise<ApiVenue[]> {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);

    const qs = query.toString() ? `?${query.toString()}` : '';
    const res = await fetch(`${BASE_URL}/api/venues${qs}`);
    if (!res.ok) {
      throw new Error(`Gagal mengambil data venue: HTTP ${res.status}`);
    }
    const json = await res.json();
    return json.data || [];
  },

  async getNearbyVenues(lat: number, lng: number, radius = 5000): Promise<ApiVenue[]> {
    try {
      const qs = `?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&radius=${encodeURIComponent(radius)}`;
      const res = await fetch(`${BASE_URL}/api/venues/nearby${qs}`);
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json.data) ? json.data : [];
      }
      if (res.status !== 404) {
        return [];
      }
    } catch {
      return [];
    }

    // Fallback when backend route is not yet deployed on BASE_URL (e.g. pre-merge Expo Go testing)
    try {
      const query = `[out:json][timeout:10];(node["leisure"~"^(sports_centre|pitch|stadium)$"]["name"](around:${radius},${lat},${lng});way["leisure"~"^(sports_centre|pitch|stadium)$"]["name"](around:${radius},${lat},${lng});node["sport"~"^(futsal|soccer|badminton|basketball)$"]["name"](around:${radius},${lat},${lng});way["sport"~"^(futsal|soccer|badminton|basketball)$"]["name"](around:${radius},${lat},${lng}););out center 25;`;
      const osmRes = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`
      });
      if (!osmRes.ok) return [];
      const osmJson = await osmRes.json();
      const elements = Array.isArray(osmJson?.elements) ? osmJson.elements : [];
      const seen = new Set<string>();
      const results: ApiVenue[] = [];
      for (const el of elements) {
        const name = el?.tags?.name?.trim();
        const elLat = el?.lat ?? el?.center?.lat;
        const elLng = el?.lon ?? el?.center?.lon;
        if (!name || typeof elLat !== 'number' || typeof elLng !== 'number') continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const rawSport = String(el.tags?.sport || '').toLowerCase();
        const acts = rawSport
          ? rawSport.split(/[;,]/).map((s: string) => s.trim()).filter(Boolean)
          : ['sports'];
        results.push({
          id: `osm-${el.type}-${el.id}`,
          name,
          address: el.tags?.['addr:street'] || el.tags?.['addr:suburb'] || 'Lokasi dari OpenStreetMap',
          city: el.tags?.['addr:city'] || el.tags?.['addr:suburb'] || 'Sekitar Anda',
          category: 'sports',
          supported_activities: acts,
          rate_hourly_min: 0,
          rate_hourly_max: 0,
          contact_whatsapp: '',
          maps_url: `https://www.google.com/maps/search/?api=1&query=${elLat},${elLng}`,
          latitude: elLat,
          longitude: elLng,
          source: 'osm',
          is_verified: false,
          created_at: '',
          updated_at: ''
        });
      }
      return results;
    } catch {
      return [];
    }
  },

  async createSession(payload: CreateSessionPayload): Promise<ApiSession> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal membuat sesi');
    }

    const created: ApiSession = json.data;
    const syncPatch: Record<string, any> = {};
    if (
      payload.notes !== undefined &&
      (created.notes ?? null) !== (payload.notes ?? null)
    ) {
      syncPatch.notes = payload.notes ?? null;
    }
    if (
      payload.required_skill_level !== undefined &&
      (created.required_skill_level ?? null) !== (payload.required_skill_level ?? null)
    ) {
      syncPatch.required_skill_level = payload.required_skill_level ?? null;
    }

    // Jika server produksi belum deploy field notes/required_skill_level, sinkronkan via RLS host
    if (Object.keys(syncPatch).length > 0 && created?.id && payload.host_id) {
      const { data: synced } = await supabase
        .from('sessions')
        .update({ ...syncPatch, updated_at: new Date().toISOString() })
        .match({ id: created.id, host_id: payload.host_id })
        .select('notes, required_skill_level')
        .maybeSingle();
      if (synced) {
        return {
          ...created,
          notes: synced.notes ?? created.notes,
          required_skill_level: synced.required_skill_level ?? created.required_skill_level
        };
      }
    }

    return created;
  },

  async joinSession(sessionId: string, userId: string): Promise<{ slot_number: number; session_locked: boolean }> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({ session_id: sessionId, user_id: userId })
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal bergabung ke sesi');
    }
    return json;
  },

  async leaveSession(
    sessionId: string,
    userId: string,
    reason?: string
  ): Promise<{ released_slot: number; session_reopened: boolean; remaining_participants: number }> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/leave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({ session_id: sessionId, user_id: userId, reason })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      throw new Error(json?.message || json?.error || `Gagal membatalkan slot: HTTP ${res.status}`);
    }
    return json;
  },

  async updateSessionStatus(
    sessionId: string,
    hostId: string,
    status: 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
  ): Promise<ApiSession> {
    try {
      const authHeaders = await getAuthHeader();
      const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        },
        body: JSON.stringify({ host_id: hostId, status })
      });

      let json: any = null;
      try {
        const text = await res.text();
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }

      if (res.ok && json?.success) {
        return json.data;
      }

      if (res.status === 404 || !res.ok) {
        console.warn(`[api.updateSessionStatus] Server status ${res.status}, executing direct Supabase fallback...`);
        const { data: updatedSession, error: updateErr } = await supabase
          .from('sessions')
          .update({
            status,
            updated_at: new Date().toISOString()
          })
          .match({ id: sessionId, host_id: hostId })
          .select()
          .single();

        if (updateErr) throw new Error(updateErr.message || 'Gagal mengubah status sesi di database.');

        if (status === 'CANCELLED') {
          await supabase
            .from('session_participants')
            .update({
              attendance_status: 'CANCELLED',
              cancelled_at: new Date().toISOString()
            })
            .eq('session_id', sessionId)
            .neq('attendance_status', 'CANCELLED');
        }

        return updatedSession as any;
      }

      throw new Error(json?.error || json?.message || `Gagal memperbarui status sesi (${res.status})`);
    } catch (err: any) {
      throw new Error(err.message || 'Gagal memperbarui status sesi');
    }
  },

  async updateSessionDetails(
    sessionId: string,
    hostId: string,
    payload: { notes?: string | null; required_skill_level?: string | null }
  ): Promise<ApiSession> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });

    let json: any = null;
    try {
      const text = await res.text();
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (res.ok && json?.success) {
      return json.data;
    }

    // Fallback ke direct Supabase RLS host update bila deployment Vercel belum mencakup PATCH /api/sessions/:id
    if (res.status === 404) {
      const updateFields: Record<string, any> = {
        updated_at: new Date().toISOString()
      };
      if (payload.notes !== undefined) {
        updateFields.notes = payload.notes?.trim() ? payload.notes.trim() : null;
      }
      if (payload.required_skill_level !== undefined) {
        updateFields.required_skill_level = payload.required_skill_level;
      }

      const { data: updated, error: updateErr } = await supabase
        .from('sessions')
        .update(updateFields)
        .match({ id: sessionId, host_id: hostId })
        .select('*, profiles:host_id(full_name, credit_score, avatar_url), venues(*)')
        .single();

      if (updateErr) {
        throw new Error(updateErr.message || 'Gagal menyimpan perubahan sesi.');
      }
      return updated as any;
    }

    throw new Error(json?.error || json?.message || `Gagal memperbarui sesi (${res.status})`);
  },

  async getMyProfile(): Promise<ApiProfile | null> {
    try {
      const authHeaders = await getAuthHeader();
      if (!authHeaders.Authorization) return null;
      const res = await fetch(`${BASE_URL}/api/profile/me`, {
        headers: authHeaders
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.profile || null;
    } catch {
      return null;
    }
  },

  async updateMyProfile(payload: {
    full_name?: string;
    phone_number?: string | null;
    avatar_url?: string | null;
  }): Promise<ApiProfile> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
    }

    const res = await fetch(`${BASE_URL}/api/profile/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal memperbarui profil.');
    }
    return json.profile;
  },

  async getSession(id: string): Promise<ApiSession> {
    const res = await fetch(`${BASE_URL}/api/sessions/${id}`);
    if (!res.ok) {
      throw new Error(`Gagal mengambil detail sesi: HTTP ${res.status}`);
    }
    const json = await res.json();
    return json.data;
  },

  async splitTeams(sessionId: string): Promise<any> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}/teams/split`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      }
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal membagi tim');
    }
    return json.data;
  },

  async getReviewTargets(sessionId: string, reviewerId: string): Promise<ApiReviewTarget[]> {
    const authHeaders = await getAuthHeader();
    const query = new URLSearchParams({ reviewer_id: reviewerId });
    const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}/review-targets?${query.toString()}`, {
      headers: {
        ...authHeaders
      }
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal memuat daftar peserta yang bisa dinilai');
    }
    return json.data || [];
  },

  async submitReviews(
    sessionId: string,
    reviewerId: string,
    reviews: SubmitReviewItem[]
  ): Promise<SubmitReviewsResult> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({ reviewer_id: reviewerId, reviews })
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal mengirim penilaian');
    }
    return json.data;
  },

  async getMyOvr(): Promise<ApiOvrProfile | null> {
    try {
      const authHeaders = await getAuthHeader();
      const res = await fetch(`${BASE_URL}/api/profile/me/ovr`, {
        headers: authHeaders
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.ovr_profile || null;
    } catch {
      return null;
    }
  },

  async getPlayerOvr(userId: string): Promise<ApiOvrProfile | null> {
    try {
      const authHeaders = await getAuthHeader();
      const res = await fetch(`${BASE_URL}/api/profile/${userId}/ovr`, {
        headers: authHeaders
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.ovr_profile || null;
    } catch {
      return null;
    }
  },

  async getPlayerPublicProfile(userId: string): Promise<ApiPublicPlayerProfile> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/profile/${userId}/public`, {
      headers: authHeaders
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success || !json.player) {
      throw new Error(json?.message || 'Gagal memuat profil pemain.');
    }
    return json.player;
  },

  async reportPlayer(
    targetUserId: string,
    payload: {
      session_id?: string;
      reason_category: ReportReasonCategory;
      description?: string;
    }
  ): Promise<{ message: string }> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new Error('Silakan masuk akun terlebih dahulu untuk mengirim laporan.');
    }
    const res = await fetch(`${BASE_URL}/api/profile/${targetUserId}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json?.message || 'Gagal mengirim laporan pemain.');
    }
    return { message: json.message || 'Laporan berhasil dikirim.' };
  },

  async getCreditHistory(): Promise<ApiCreditTransaction[]> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/profile/me/credit-history`, {
      headers: authHeaders
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal memuat riwayat Credit Score');
    }
    return json.transactions || [];
  },

  async getMyReviews(): Promise<ApiAnonymousReview[]> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/profile/me/reviews`, {
      headers: authHeaders
    });
    if (res.status === 404) {
      const {
        data: { user }
      } = await supabase.auth.getUser();
      if (!user) return [];
      const { data, error } = await supabase
        .from('peer_reviews')
        .select('id, session_id, attendance, sportsmanship, level_fit, notes, created_at')
        .eq('target_user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return (data as ApiAnonymousReview[]) || [];
    }
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal memuat ulasan teman');
    }
    return json.reviews || [];
  },

  async upsertActivityProfile(payload: {
    activity_type: string;
    preferred_role?: string | null;
    skill_rating_level: 'Beginner' | 'Intermediate' | 'Advanced';
    in_game_name?: string | null;
    game_id_tag?: string | null;
  }): Promise<ApiActivityProfile> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`${BASE_URL}/api/profile/activities`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal menyimpan profil cabang olahraga');
    }
    return json.activity;
  },

  async deleteActivityProfile(activityType: string): Promise<void> {
    const normalized = activityType.toLowerCase().trim();
    const authHeaders = await getAuthHeader();
    const res = await fetch(
      `${BASE_URL}/api/profile/activities/${encodeURIComponent(normalized)}`,
      {
        method: 'DELETE',
        headers: authHeaders
      }
    );
    if (res.status === 404) {
      const {
        data: { user }
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Sesi login tidak ditemukan');
      const { data: deletedRows, error } = await supabase
        .from('user_activity_profiles')
        .delete()
        .match({ user_id: user.id, activity_type: normalized })
        .select('id');
      if (error) throw new Error(error.message);
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'Hapus cabor butuh policy DELETE di Supabase atau deploy endpoint backend DELETE /api/profile/activities.'
        );
      }
      return;
    }
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || 'Gagal menghapus profil cabang olahraga');
    }
  },

  async triggerAutoClose(sessionId?: string): Promise<{ closed_count: number; closed_ids: string[] }> {
    try {
      const res = await fetch(`${BASE_URL}/api/sessions/auto-close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sessionId ? { session_id: sessionId } : {})
      });
      if (!res.ok) return { closed_count: 0, closed_ids: [] };
      const json = await res.json();
      return {
        closed_count: json.closed_count ?? 0,
        closed_ids: Array.isArray(json.closed_ids) ? json.closed_ids : []
      };
    } catch {
      return { closed_count: 0, closed_ids: [] };
    }
  },

  async getPendingReviewsCount(): Promise<{ count: number; session_ids: string[] }> {
    try {
      const authHeaders = await getAuthHeader();
      if (!authHeaders.Authorization) {
        return { count: 0, session_ids: [] };
      }

      const res = await fetch(`${BASE_URL}/api/sessions/pending-reviews-count`, {
        headers: authHeaders
      });

      if (res.ok) {
        const json = await res.json();
        const ids = Array.isArray(json.session_ids) ? json.session_ids : [];
        return { count: typeof json.count === 'number' ? json.count : ids.length, session_ids: ids };
      }

      if (res.status !== 404) {
        return { count: 0, session_ids: [] };
      }
    } catch {
      // Fallback to Supabase below
    }

    // Fallback when endpoint is not yet deployed on live Vercel
    try {
      const {
        data: { user }
      } = await supabase.auth.getUser();
      if (!user) return { count: 0, session_ids: [] };

      const { data: myParts } = await supabase
        .from('session_participants')
        .select('session_id')
        .eq('user_id', user.id)
        .neq('attendance_status', 'CANCELLED');

      const joinedIds = Array.from(
        new Set((myParts || []).map((p: any) => p.session_id).filter(Boolean))
      ) as string[];
      if (joinedIds.length === 0) return { count: 0, session_ids: [] };

      const { data: completed } = await supabase
        .from('sessions')
        .select('id')
        .in('id', joinedIds)
        .eq('status', 'COMPLETED');

      const completedIds = (completed || []).map((s: any) => s.id).filter(Boolean);
      if (completedIds.length === 0) return { count: 0, session_ids: [] };

      const [{ data: allParts }, { data: myReviews }] = await Promise.all([
        supabase
          .from('session_participants')
          .select('session_id, user_id')
          .in('session_id', completedIds)
          .neq('attendance_status', 'CANCELLED'),
        supabase
          .from('peer_reviews')
          .select('session_id, target_user_id')
          .in('session_id', completedIds)
          .eq('reviewer_id', user.id)
      ]);

      const peersBySession = new Map<string, Set<string>>();
      for (const row of allParts || []) {
        if (!row.user_id || row.user_id === user.id) continue;
        if (!peersBySession.has(row.session_id)) peersBySession.set(row.session_id, new Set());
        peersBySession.get(row.session_id)!.add(row.user_id);
      }

      const reviewedBySession = new Map<string, Set<string>>();
      for (const rev of myReviews || []) {
        if (!rev.target_user_id) continue;
        if (!reviewedBySession.has(rev.session_id)) reviewedBySession.set(rev.session_id, new Set());
        reviewedBySession.get(rev.session_id)!.add(rev.target_user_id);
      }

      const pendingIds: string[] = [];
      for (const sid of completedIds) {
        const peers = peersBySession.get(sid);
        if (!peers || peers.size === 0) continue;
        const reviewed = reviewedBySession.get(sid) || new Set<string>();
        if (Array.from(peers).some((uid) => !reviewed.has(uid))) {
          pendingIds.push(sid);
        }
      }

      return { count: pendingIds.length, session_ids: pendingIds };
    } catch {
      return { count: 0, session_ids: [] };
    }
  },

  async getSessionReceipts(
    sessionId: string
  ): Promise<{ receipts: SessionReceiptRecord[]; storageReady: boolean }> {
    try {
      const authHeaders = await getAuthHeader();
      if (!authHeaders.Authorization) return { receipts: [], storageReady: true };

      const res = await fetch(`${BASE_URL}/api/receipts/sessions/${sessionId}`, {
        headers: authHeaders
      });

      if (res.ok) {
        const json = await res.json();
        return {
          receipts: Array.isArray(json.data) ? json.data : [],
          storageReady: json.storage_ready !== false
        };
      }

      if (res.status !== 404) {
        return { receipts: [], storageReady: true };
      }
    } catch {
      // Fallback below
    }

    try {
      const { data, error } = await supabase
        .from('session_payment_receipts')
        .select('*')
        .eq('session_id', sessionId);
      if (error) return { receipts: [], storageReady: false };
      return { receipts: (data as SessionReceiptRecord[]) || [], storageReady: true };
    } catch {
      return { receipts: [], storageReady: false };
    }
  },

  async uploadSessionReceipt(
    sessionId: string,
    base64DataUri: string,
    onDeviceOcr?: ReceiptOcrSummary & { engine?: string; processingTimeMs?: number }
  ): Promise<{ receipt?: SessionReceiptRecord; ocr: ReceiptOcrSummary; message: string }> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new ReceiptUploadError(
        'Silakan masuk akun terlebih dahulu untuk upload bukti transfer.',
        { status: 401 }
      );
    }

    const res = await fetch(`${BASE_URL}/api/receipts/sessions/${sessionId}/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({
        image: base64DataUri,
        ...(onDeviceOcr ? { on_device_ocr: onDeviceOcr } : {})
      })
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      const isReceiptRejected = res.status === 422 || json?.error === 'INVALID_RECEIPT';
      const baseMsg = isReceiptRejected
        ? 'Bukti bayar invalid. Coba kirim ulang fotomu ya—bisa jadi gambarnya kurang jelas, kepotong, atau nominal transfernya nggak terbaca.'
        : json?.message || json?.error || 'Bukti bayar gagal dikirim ke server. Coba lagi ya.';
      throw new ReceiptUploadError(baseMsg, {
        status: res.status,
        isReceiptRejected
      });
    }

    return {
      receipt: json.data?.receipt,
      ocr: json.data?.ocr || onDeviceOcr || {
        isValid: true,
        confidence: 0.8,
        detectedCategory: 'bank_transfer_receipt',
        detectedAmount: null,
        amountMatched: null,
        reasons: []
      },
      message: json.message || 'Bukti transfer berhasil diunggah.'
    };
  },

  async verifyParticipantReceipt(
    sessionId: string,
    targetUserId: string,
    paymentStatus: 'VERIFIED' | 'REJECTED'
  ): Promise<SessionReceiptRecord | null> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new Error('Sesi login tidak ditemukan.');
    }

    const res = await fetch(
      `${BASE_URL}/api/receipts/sessions/${sessionId}/participants/${targetUserId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        },
        body: JSON.stringify({ payment_status: paymentStatus })
      }
    );

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json?.error || json?.message || 'Gagal memperbarui status pembayaran.');
    }
    return json.data || null;
  },

  async getSessionMessages(
    sessionId: string,
    limit = 50
  ): Promise<{
    messages: ApiSessionMessage[];
    can_send: boolean;
    chat_closes_at?: string | null;
    close_reason?: 'expired' | 'cancelled' | null;
  }> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new Error('Silakan masuk akun terlebih dahulu.');
    }

    const res = await fetch(
      `${BASE_URL}/api/sessions/${sessionId}/messages?limit=${limit}`,
      { headers: authHeaders }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json?.message || 'Gagal memuat obrolan sesi.');
    }
    return {
      messages: Array.isArray(json.messages) ? json.messages : [],
      can_send: json.can_send !== false,
      chat_closes_at: json.chat_closes_at ?? null,
      close_reason: json.close_reason ?? null
    };
  },

  async sendSessionMessage(sessionId: string, message: string): Promise<ApiSessionMessage> {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) {
      throw new Error('Silakan masuk akun terlebih dahulu.');
    }

    const res = await fetch(`${BASE_URL}/api/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify({ message })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success || !json.message) {
      throw new Error(json?.message || 'Gagal mengirim pesan.');
    }
    return json.message;
  },

  async getSessionMessagesSummary(): Promise<Array<{ session_id: string; created_at: string }>> {
    try {
      const authHeaders = await getAuthHeader();
      if (!authHeaders.Authorization) return [];
      const res = await fetch(`${BASE_URL}/api/sessions/messages/summary`, {
        headers: authHeaders
      });
      if (!res.ok) return [];
      const json = await res.json().catch(() => ({}));
      return Array.isArray(json.recent_messages) ? json.recent_messages : [];
    } catch {
      return [];
    }
  }
};

export interface ApiSessionMessage {
  id: string;
  session_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar_url?: string | null;
  is_host: boolean;
  message: string;
  created_at: string;
}
