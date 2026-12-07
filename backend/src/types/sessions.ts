import { z } from 'zod';

/**
 * ==============================================================================
 * Mabar Sessions & Team Splitter Schema & Type Definitions
 * Aligned with mabar-openapi.yaml (BalancedTeamResult, ParticipantRecord)
 * ==============================================================================
 */

// Zod Schema untuk validasi parameter path /api/sessions/:id/teams/split
export const splitTeamsParamsSchema = z.object({
  id: z.string().uuid({ message: 'Parameter session_id harus berupa format UUID yang valid.' })
});

export type SplitTeamsParams = z.infer<typeof splitTeamsParamsSchema>;

export const createSessionSchema = z.object({
  host_id: z.uuid(),
  title: z.string().trim().min(1).max(50),
  activity_type: z.string().trim().min(1).max(50),
  session_category: z.enum(['sports', 'esports']).default('sports'),
  session_mode: z.enum(['play_now', 'scheduled']).default('scheduled'),
  venue_id: z.uuid().nullable().optional(),
  custom_location: z.string().trim().max(255).nullable().optional(),
  start_time: z.iso.datetime({ offset: true }),
  duration_minutes: z.number().int().positive().max(2_147_483_647).default(60),
  max_slots: z.number().int().min(2).max(20),
  min_credit_score: z.number().int().min(0).max(100).default(70),
  required_skill_level: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  team_format: z.enum(['free_for_all', '2_teams']).default('2_teams'),
  estimated_cost_total: z.number().int().min(0).max(2_147_483_647).default(0),
  notes: z.string().nullable().optional()
});

export const joinSessionSchema = z.object({
  session_id: z.uuid(),
  user_id: z.uuid()
});

// Zod Schema untuk pembatalan / leave slot sesi (FR-05, FR-06)
export const leaveSessionSchema = joinSessionSchema.extend({
  reason: z.string().max(200, { message: 'Alasan maksimal 200 karakter.' }).nullable().optional()
});

export type LeaveSessionPayload = z.infer<typeof leaveSessionSchema>;

export const SKILL_LEVEL_OPTIONS = ['Beginner', 'Intermediate', 'Advanced'] as const;

const SKILL_LEVEL_CANONICAL_MAP: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  'all levels': 'All Levels',
  'semua level': 'All Levels'
};

/**
 * Normalizes single or comma-separated/array skill level input into a canonical string
 * (e.g. 'Beginner, Intermediate' or 'All Levels'). Returns an error for unknown values.
 */
export function normalizeRequiredSkillLevel(raw: unknown): { value: string | null; error?: string } {
  if (raw === undefined || raw === null) {
    return { value: null };
  }

  let tokens: string[];
  if (Array.isArray(raw)) {
    if (!raw.every((item) => typeof item === 'string')) {
      return { value: null, error: 'Format required_skill_level tidak valid.' };
    }
    tokens = raw.map((item) => item.trim()).filter(Boolean);
  } else if (typeof raw === 'string') {
    tokens = raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  } else {
    return { value: null, error: 'Format required_skill_level tidak valid.' };
  }

  if (tokens.length === 0) {
    return { value: null };
  }

  const selected = new Set<string>();
  for (const token of tokens) {
    const canonical = SKILL_LEVEL_CANONICAL_MAP[token.toLowerCase()];
    if (!canonical) {
      return {
        value: null,
        error: 'Level target hanya mendukung Beginner, Intermediate, Advanced, atau All Levels.'
      };
    }
    if (canonical === 'All Levels') {
      return { value: 'All Levels' };
    }
    selected.add(canonical);
  }

  const ordered = SKILL_LEVEL_OPTIONS.filter((lvl) => selected.has(lvl));
  if (ordered.length === SKILL_LEVEL_OPTIONS.length) {
    return { value: 'All Levels' };
  }

  return { value: ordered.join(', ') };
}

/** Validates and trims optional host notes for session creation (max 500 chars). */
export function normalizeSessionNotes(raw: unknown): { value: string | null; error?: string } {
  if (raw === undefined || raw === null) {
    return { value: null };
  }
  if (typeof raw !== 'string') {
    return { value: null, error: 'Catatan host harus berupa teks.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null };
  }
  if (trimmed.length > 500) {
    return { value: null, error: 'Catatan host maksimal 500 karakter.' };
  }
  return { value: trimmed };
}

// Participant Record sesuai spesifikasi OpenAPI ParticipantRecord
export interface ParticipantRecord {
  id: string;
  session_id: string;
  user_id: string | null;
  is_guest: boolean;
  guest_name: string | null;
  invited_by_user_id: string | null;
  lock_as_duo: boolean;
  slot_number: number;
  assigned_team: 'Team A' | 'Team B' | null;
  skill_rating_points: number;
  full_name?: string;
  credit_score?: number;
}

// Detail Tim A / Tim B
export interface TeamDetail {
  name: 'Team A' | 'Team B';
  total_skill: number;
  average_skill: number;
  members: ParticipantRecord[];
}

// Hasil Algoritma Balanced Team Splitter (BalancedTeamResult)
export interface BalancedTeamResult {
  session_id: string;
  team_a: TeamDetail;
  team_b: TeamDetail;
  skill_difference_percent: number;
}

// Generic API Envelope Response
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// ==============================================================================
// Peer Reviews & Session Status Schemas (Wave 4: FR-09, FR-10, FR-11)
// ==============================================================================

export const sessionUuidParamSchema = z.object({
  id: z.string().uuid({ message: 'Parameter session id harus berupa UUID yang valid.' })
});

export const reviewTargetsQuerySchema = z.object({
  reviewer_id: z.string().uuid({ message: 'Query reviewer_id harus berupa UUID yang valid.' })
});

export const peerReviewItemSchema = z.object({
  target_participant_id: z
    .string()
    .uuid({ message: 'target_participant_id harus berupa UUID yang valid.' }),
  attendance: z.enum(['on_time', 'late', 'no_show']),
  sportsmanship: z.enum(['good', 'okay', 'poor']),
  level_fit: z.enum(['lower', 'accurate', 'higher']),
  notes: z.string().max(500).nullable().optional(),
  is_guest: z.boolean().optional().default(false)
});

export const submitPeerReviewsSchema = z.object({
  reviewer_id: z.string().uuid({ message: 'reviewer_id harus berupa UUID yang valid.' }),
  reviews: z
    .array(peerReviewItemSchema)
    .min(1, { message: 'Daftar reviews minimal berisi 1 item.' })
});

export type SessionLifecycleStatus = 'OPEN' | 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type TargetSessionStatus = 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export const ALLOWED_SESSION_STATUS_TRANSITIONS: Record<SessionLifecycleStatus, TargetSessionStatus[]> = {
  OPEN: ['LOCKED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  LOCKED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: []
};

export const updateSessionStatusSchema = z.object({
  host_id: z.string().uuid({ message: 'host_id harus berupa UUID yang valid.' }),
  status: z.enum(['LOCKED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
});

export interface ReviewTargetItem {
  participant_id: string;
  display_name: string;
  is_guest: boolean;
  assigned_team: 'Team A' | 'Team B' | null;
}

export interface SkippedGuestItem {
  target_participant_id: string;
  reason: string;
}

export interface PeerReviewResultItem {
  review_id: string;
  target_participant_id: string;
  target_user_id: string;
  delta_applied: number;
  credit_score_after: number;
  is_suspended: boolean;
  attendance_status: 'ATTENDED' | 'NO_SHOW';
  total_sessions_completed: number;
  show_up_rate: number;
}

export interface SubmitPeerReviewsData {
  session_id: string;
  reviewer_id: string;
  submitted_count: number;
  skipped_guests: SkippedGuestItem[];
  results: PeerReviewResultItem[];
}

