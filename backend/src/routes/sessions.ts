import { Hono } from 'hono';
import { supabase } from '../db/supabase';
import { authMiddleware, AuthVariables } from '../middleware/auth';
import { syncPassiveCreditRecoveryForUser } from '../services/creditCalculator';
import { splitTeams, PlayerInput } from '../services/teamSplitter';
import {
  buildReviewRuleEntries,
  computeReputationSessionMetrics,
  SessionParticipationMetricRow
} from '../services/peerReviewCalculator';
import {
  ALLOWED_SESSION_STATUS_TRANSITIONS,
  BalancedTeamResult,
  ParticipantRecord,
  ReviewTargetItem,
  SessionLifecycleStatus,
  createSessionSchema,
  joinSessionSchema,
  leaveSessionSchema,
  normalizeRequiredSkillLevel,
  normalizeSessionNotes,
  reviewTargetsQuerySchema,
  sessionUuidParamSchema,
  submitPeerReviewsSchema,
  updateSessionStatusSchema
} from '../types/sessions';
import { autoCloseExpiredSessions } from '../services/sessionLifecycle';

export const sessionRouter = new Hono<{ Variables: AuthVariables }>();

// GET /api/sessions - Feed Play Now & Scheduled (FR-04) + Lazy Auto-Close (+15m grace)
sessionRouter.get('/', async (c) => {
  const category = c.req.query('category');
  const mode = c.req.query('mode'); // 'play_now' | 'scheduled'

  try {
    await autoCloseExpiredSessions(supabase, recalculateParticipantsMetricsForSession);

    let query = supabase
      .from('sessions')
      .select('*, profiles:host_id(full_name, credit_score), venues(name, address, latitude, longitude)')
      .order('start_time', { ascending: true });

    if (category) query = query.eq('session_category', category);
    if (mode) query = query.eq('session_mode', mode);

    const { data, error } = await query;
    if (error) throw error;

    return c.json({ success: true, data });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// POST /api/sessions/auto-close - Trigger sweep sesi kadaluarsa (+15 menit setelah jam selesai)
sessionRouter.post('/auto-close', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({} as any));
    const sessionId = typeof body?.session_id === 'string' ? body.session_id : undefined;
    const closedIds = await autoCloseExpiredSessions(
      supabase,
      recalculateParticipantsMetricsForSession,
      sessionId ? { sessionIds: [sessionId] } : undefined
    );
    return c.json({ success: true, closed_count: closedIds.length, closed_ids: closedIds }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// GET /api/sessions/pending-reviews-count - Hitung jumlah sesi COMPLETED yang masih perlu dirating user
sessionRouter.get('/pending-reviews-count', authMiddleware, async (c) => {
  const authUser = c.get('user');

  try {
    await autoCloseExpiredSessions(supabase, recalculateParticipantsMetricsForSession);

    const { data: myParts, error: partErr } = await supabase
      .from('session_participants')
      .select('session_id')
      .eq('user_id', authUser.id)
      .neq('attendance_status', 'CANCELLED');

    if (partErr) {
      return c.json({ success: false, error: partErr.message }, 500);
    }

    const joinedSessionIds = Array.from(
      new Set((myParts || []).map((p: any) => p.session_id).filter(Boolean))
    ) as string[];

    if (joinedSessionIds.length === 0) {
      return c.json({ success: true, count: 0, session_ids: [] }, 200);
    }

    const { data: completedSessions, error: sessErr } = await supabase
      .from('sessions')
      .select('id')
      .in('id', joinedSessionIds)
      .eq('status', 'COMPLETED');

    if (sessErr) {
      return c.json({ success: false, error: sessErr.message }, 500);
    }

    const completedIds = (completedSessions || []).map((s: any) => s.id).filter(Boolean);
    if (completedIds.length === 0) {
      return c.json({ success: true, count: 0, session_ids: [] }, 200);
    }

    const [{ data: allParts, error: allPartsErr }, { data: myReviews, error: revErr }] = await Promise.all([
      supabase
        .from('session_participants')
        .select('session_id, user_id')
        .in('session_id', completedIds)
        .neq('attendance_status', 'CANCELLED'),
      supabase
        .from('peer_reviews')
        .select('session_id, target_user_id')
        .in('session_id', completedIds)
        .eq('reviewer_id', authUser.id)
    ]);

    if (allPartsErr) return c.json({ success: false, error: allPartsErr.message }, 500);
    if (revErr) return c.json({ success: false, error: revErr.message }, 500);

    const peersBySession = new Map<string, Set<string>>();
    for (const row of allParts || []) {
      if (!row.user_id || row.user_id === authUser.id) continue;
      if (!peersBySession.has(row.session_id)) {
        peersBySession.set(row.session_id, new Set());
      }
      peersBySession.get(row.session_id)!.add(row.user_id);
    }

    const reviewedBySession = new Map<string, Set<string>>();
    for (const rev of myReviews || []) {
      if (!rev.target_user_id) continue;
      if (!reviewedBySession.has(rev.session_id)) {
        reviewedBySession.set(rev.session_id, new Set());
      }
      reviewedBySession.get(rev.session_id)!.add(rev.target_user_id);
    }

    const pendingSessionIds: string[] = [];
    for (const sid of completedIds) {
      const peers = peersBySession.get(sid);
      if (!peers || peers.size === 0) continue;
      const reviewed = reviewedBySession.get(sid) || new Set<string>();
      const hasUnreviewedPeer = Array.from(peers).some((uid) => !reviewed.has(uid));
      if (hasUnreviewedPeer) {
        pendingSessionIds.push(sid);
      }
    }

    return c.json(
      {
        success: true,
        count: pendingSessionIds.length,
        session_ids: pendingSessionIds
      },
      200
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// POST /api/sessions/create - Create Session (FR-03)
sessionRouter.post('/create', authMiddleware, async (c) => {
  const parsed = createSessionSchema.safeParse(await c.req.json<unknown>().catch(() => null));
  if (!parsed.success) {
    return c.json({ success: false, message: 'Data pembuatan sesi tidak valid.' }, 400);
  }

  const userId = c.get('user').id;
  if (parsed.data.host_id !== userId) {
    return c.json({ success: false, message: 'Host harus menggunakan akun yang sedang masuk.' }, 403);
  }

  const skillLevelResult = normalizeRequiredSkillLevel(parsed.data.required_skill_level);
  if (skillLevelResult.error) {
    return c.json({ success: false, message: skillLevelResult.error }, 400);
  }

  const notesResult = normalizeSessionNotes(parsed.data.notes);
  if (notesResult.error) {
    return c.json({ success: false, message: notesResult.error }, 400);
  }

  try {
    const { data, error } = await supabase
      .rpc('create_session_with_host', {
        p_session: {
          ...parsed.data,
          host_id: userId,
          required_skill_level: skillLevelResult.value,
          notes: notesResult.value
        }
      })
      .single();
    if (error) throw error;

    return c.json({ success: true, data });
  } catch {
    console.error('[sessions] Pembuatan sesi gagal.');
    return c.json({ success: false, message: 'Gagal membuat sesi. Coba lagi.' }, 500);
  }
});

// POST /api/sessions/join - Atomic Lock Join (FR-05, FR-06)
sessionRouter.post('/join', authMiddleware, async (c) => {
  const parsed = joinSessionSchema.safeParse(await c.req.json<unknown>().catch(() => null));
  if (!parsed.success) {
    return c.json({ success: false, message: 'Data gabung sesi tidak valid.' }, 400);
  }

  const userId = c.get('user').id;
  const { session_id, user_id } = parsed.data;
  if (user_id !== userId) {
    return c.json({ success: false, message: 'Gunakan akun sendiri untuk bergabung.' }, 403);
  }

  try {
    await syncPassiveCreditRecoveryForUser(supabase, userId);

    // Panggil PostgreSQL Stored Function join_session_atomic di Supabase
    const { data, error } = await supabase.rpc('join_session_atomic', {
      p_session_id: session_id,
      p_user_id: userId
    });

    if (error) throw error;

    const status = data?.success ? 200 : 400;
    return c.json(data, status);
  } catch {
    console.error('[sessions] Gagal bergabung ke sesi.');
    return c.json({ success: false, message: 'Gagal bergabung ke sesi. Coba lagi.' }, 500);
  }
});

// POST /api/sessions/leave - Atomic Slot Cancellation (FR-05, FR-06)
sessionRouter.post('/leave', authMiddleware, async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Payload JSON tidak valid.' }, 400);
  }

  const parseResult = leaveSessionSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        message: parseResult.error.issues[0]?.message || 'Data pembatalan slot tidak valid.'
      },
      400
    );
  }

  const { session_id, user_id, reason } = parseResult.data;
  const userId = c.get('user').id;
  if (user_id !== userId) {
    return c.json({ success: false, message: 'Gunakan akun sendiri untuk keluar.' }, 403);
  }

  try {
    // Panggil PostgreSQL Stored Function leave_session_atomic di Supabase
    const { data, error } = await supabase.rpc('leave_session_atomic', {
      p_session_id: session_id,
      p_user_id: userId,
      p_reason: reason || null
    });

    if (error) throw error;

    const status = data?.success ? 200 : 400;
    return c.json(data, status);
  } catch {
    console.error('[sessions] Gagal keluar dari sesi.');
    return c.json({ success: false, message: 'Gagal keluar dari sesi. Coba lagi.' }, 500);
  }
});

// POST /api/sessions/:id/teams/split - Balanced Team Splitter (FR-07, Host-Only)
sessionRouter.post('/:id/teams/split', authMiddleware, async (c) => {
  const sessionId = c.req.param('id');
  const authUser = c.get('user');

  if (!sessionId) {
    return c.json({ success: false, error: 'Parameter session_id wajib disertakan.' }, 400);
  }

  try {
    // 1. Validasi keberadaan sesi, kepemilikan host, & status sesi
    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .select('id, host_id, activity_type, status')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionErr) {
      return c.json({ success: false, error: sessionErr.message }, 500);
    }

    if (!session) {
      return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    }

    if (session.host_id !== authUser.id) {
      return c.json(
        {
          success: false,
          error: 'Hanya host pemilik sesi yang berhak menjalankan pembagian tim.'
        },
        403
      );
    }

    if (session.status === 'COMPLETED' || session.status === 'CANCELLED') {
      return c.json(
        {
          success: false,
          error: `Tidak dapat membagi tim pada sesi yang berstatus ${session.status}.`
        },
        400
      );
    }

    // 2. Ambil daftar peserta sesi aktif
    const { data: participants, error: partErr } = await supabase
      .from('session_participants')
      .select('id, session_id, user_id, slot_number, assigned_team, attendance_status, profiles:user_id(id, full_name, credit_score)')
      .eq('session_id', sessionId)
      .neq('attendance_status', 'CANCELLED')
      .order('slot_number', { ascending: true });

    if (partErr) {
      return c.json({ success: false, error: partErr.message }, 500);
    }

    if (!participants || participants.length < 2) {
      return c.json(
        {
          success: false,
          error: 'Jumlah peserta minimal 2 orang untuk melakukan pembagian tim.'
        },
        400
      );
    }

    // 3. Ambil data skill rating dari user_activity_profiles untuk aktivitas sesi
    const userIds = participants.map((p: any) => p.user_id).filter(Boolean);
    const skillMap = new Map<string, number>();

    if (userIds.length > 0 && session.activity_type) {
      const trimmedActivity = session.activity_type.trim();
      const activityCandidates = Array.from(
        new Set([trimmedActivity, trimmedActivity.toLowerCase()])
      );
      const { data: activityProfiles } = await supabase
        .from('user_activity_profiles')
        .select('user_id, skill_rating_points')
        .in('user_id', userIds)
        .in('activity_type', activityCandidates);

      if (activityProfiles) {
        for (const act of activityProfiles) {
          skillMap.set(act.user_id, act.skill_rating_points);
        }
      }
    }

    // 4. Siapkan input pemain untuk service teamSplitter
    const playersForSplit: (PlayerInput & { participantId: string; slotNumber: number })[] = participants.map(
      (p: any) => {
        const profile = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
        const creditScore = profile?.credit_score ?? 100;
        const skillRating = profile?.skill_rating ?? skillMap.get(p.user_id) ?? 1200;

        return {
          id: p.user_id,
          name: profile?.full_name || `Player ${p.slot_number}`,
          skillRating,
          creditScore,
          participantId: p.id,
          slotNumber: p.slot_number
        };
      }
    );

    // 5. Jalankan algoritma Balanced Team Splitter
    const splitResult = splitTeams(playersForSplit);

    // 6. Simpan hasil assigned_team ('Team A' / 'Team B') ke database
    const updatePromises = [
      ...splitResult.teamA.map((p: any) =>
        supabase
          .from('session_participants')
          .update({ assigned_team: 'Team A' })
          .eq('id', p.participantId)
      ),
      ...splitResult.teamB.map((p: any) =>
        supabase
          .from('session_participants')
          .update({ assigned_team: 'Team B' })
          .eq('id', p.participantId)
      )
    ];

    const updateResults = await Promise.all(updatePromises);
    for (const res of updateResults) {
      if (res.error) {
        return c.json({ success: false, error: res.error.message }, 500);
      }
    }

    // 7. Format output sesuai spesifikasi BalancedTeamResult
    const mapMember = (p: any, assignedTeam: 'Team A' | 'Team B'): ParticipantRecord => ({
      id: p.participantId,
      session_id: sessionId,
      user_id: p.id,
      is_guest: false,
      guest_name: null,
      invited_by_user_id: null,
      lock_as_duo: false,
      slot_number: p.slotNumber,
      assigned_team: assignedTeam,
      skill_rating_points: Number(p.skillRating || 1200),
      full_name: p.name,
      credit_score: p.creditScore
    });

    const membersA: ParticipantRecord[] = splitResult.teamA.map((p: any) => mapMember(p, 'Team A'));
    const membersB: ParticipantRecord[] = splitResult.teamB.map((p: any) => mapMember(p, 'Team B'));

    const totalSkillA = membersA.reduce((sum, m) => sum + m.skill_rating_points, 0);
    const totalSkillB = membersB.reduce((sum, m) => sum + m.skill_rating_points, 0);
    const avgSkillA = membersA.length > 0 ? Number((totalSkillA / membersA.length).toFixed(1)) : 0;
    const avgSkillB = membersB.length > 0 ? Number((totalSkillB / membersB.length).toFixed(1)) : 0;

    const maxAvg = Math.max(avgSkillA, avgSkillB);
    const diffPercent = maxAvg > 0 ? Number(((Math.abs(avgSkillA - avgSkillB) / maxAvg) * 100).toFixed(2)) : 0;

    const data: BalancedTeamResult = {
      session_id: sessionId,
      team_a: {
        name: 'Team A',
        total_skill: totalSkillA,
        average_skill: avgSkillA,
        members: membersA
      },
      team_b: {
        name: 'Team B',
        total_skill: totalSkillB,
        average_skill: avgSkillB,
        members: membersB
      },
      skill_difference_percent: diffPercent
    };

    return c.json({ success: true, data }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

function mapPeerReviewRpcErrorStatus(code?: string): 400 | 403 | 404 | 409 {
  switch (code) {
    case 'SESSION_NOT_FOUND':
      return 404;
    case 'NOT_PARTICIPANT':
      return 403;
    case 'DUPLICATE_REVIEW':
      return 409;
    default:
      return 400;
  }
}

async function recalculateParticipantsMetricsForSession(sessionId: string): Promise<void> {
  // Default: peserta yang masih CONFIRMED saat sesi COMPLETED dianggap hadir (ATTENDED), bukan mangkir.
  await supabase
    .from('session_participants')
    .update({ attendance_status: 'ATTENDED' })
    .eq('session_id', sessionId)
    .eq('attendance_status', 'CONFIRMED');

  const { data: sessionParticipants, error: spErr } = await supabase
    .from('session_participants')
    .select('user_id')
    .eq('session_id', sessionId)
    .neq('attendance_status', 'CANCELLED');

  if (spErr) throw spErr;

  const userIds = Array.from(
    new Set((sessionParticipants || []).map((row: any) => row.user_id).filter(Boolean))
  ) as string[];

  if (userIds.length === 0) return;

  const { data: completedParticipations, error: metricsErr } = await supabase
    .from('session_participants')
    .select('user_id, session_id, attendance_status, sessions!inner(status)')
    .in('user_id', userIds)
    .neq('attendance_status', 'CANCELLED')
    .eq('sessions.status', 'COMPLETED');

  if (metricsErr) throw metricsErr;

  const rowsByUser = new Map<string, SessionParticipationMetricRow[]>();
  for (const uid of userIds) {
    rowsByUser.set(uid, []);
  }
  for (const row of completedParticipations || []) {
    const bucket = rowsByUser.get((row as any).user_id);
    if (bucket) {
      bucket.push({
        session_id: (row as any).session_id,
        attendance_status: (row as any).attendance_status
      });
    }
  }

  const groupedByMetrics = new Map<
    string,
    { total: number; showUpRate: number; userIds: string[] }
  >();

  for (const [uid, rows] of rowsByUser.entries()) {
    const metrics = computeReputationSessionMetrics(rows);
    const key = `${metrics.total_sessions_completed}:${metrics.show_up_rate}`;
    const existing = groupedByMetrics.get(key);
    if (existing) {
      existing.userIds.push(uid);
    } else {
      groupedByMetrics.set(key, {
        total: metrics.total_sessions_completed,
        showUpRate: metrics.show_up_rate,
        userIds: [uid]
      });
    }
  }

  const nowIso = new Date().toISOString();
  for (const group of groupedByMetrics.values()) {
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({
        total_sessions_completed: group.total,
        show_up_rate: group.showUpRate,
        updated_at: nowIso
      })
      .in('id', group.userIds);

    if (updateErr) throw updateErr;
  }
}

// GET /api/sessions/:id/review-targets?reviewer_id=... - Daftar target review pasca-sesi (FR-09)
sessionRouter.get('/:id/review-targets', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionUuidParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message || 'Invalid session id' }, 400);
  }

  const queryReviewerId = c.req.query('reviewer_id');
  if (queryReviewerId !== undefined) {
    const queryParse = reviewTargetsQuerySchema.safeParse({ reviewer_id: queryReviewerId });
    if (!queryParse.success) {
      return c.json({ success: false, error: queryParse.error.issues[0]?.message || 'Query reviewer_id wajib valid UUID' }, 400);
    }
    if (queryParse.data.reviewer_id !== authUser.id) {
      return c.json({ success: false, error: 'Akses ditolak: reviewer_id tidak sesuai dengan akun login.' }, 403);
    }
  }

  const sessionId = paramParse.data.id;
  const reviewerId = authUser.id;

  try {
    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .select('id, status')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionErr) {
      return c.json({ success: false, error: sessionErr.message }, 500);
    }

    if (!session) {
      return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    }

    if (session.status !== 'COMPLETED') {
      return c.json(
        {
          success: false,
          error: 'Daftar target review hanya tersedia untuk sesi berstatus COMPLETED.'
        },
        400
      );
    }

    const { data: participants, error: partErr } = await supabase
      .from('session_participants')
      .select('id, user_id, assigned_team, attendance_status, profiles:user_id(id, full_name)')
      .eq('session_id', sessionId)
      .neq('attendance_status', 'CANCELLED')
      .order('slot_number', { ascending: true });

    if (partErr) {
      return c.json({ success: false, error: partErr.message }, 500);
    }

    const activeParticipants = participants || [];
    const isReviewerParticipant = activeParticipants.some((p: any) => p.user_id === reviewerId);

    if (!isReviewerParticipant) {
      return c.json(
        {
          success: false,
          error: 'Reviewer bukan peserta aktif pada sesi ini.'
        },
        403
      );
    }

    const { data: existingReviews } = await supabase
      .from('peer_reviews')
      .select('target_user_id')
      .eq('session_id', sessionId)
      .eq('reviewer_id', reviewerId);

    const reviewedUserIds = new Set(
      (existingReviews || []).map((r: any) => r.target_user_id).filter(Boolean)
    );

    const targets: ReviewTargetItem[] = activeParticipants
      .filter((p: any) => p.user_id !== reviewerId && !reviewedUserIds.has(p.user_id))
      .map((p: any) => {
        const profile = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
        return {
          participant_id: p.id,
          display_name: profile?.full_name || 'Peserta Mabar',
          is_guest: false,
          assigned_team: p.assigned_team ?? null
        };
      });

    return c.json({ success: true, data: targets }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// POST /api/sessions/:id/reviews - Submit batch peer reviews & mutasi Credit Score atomik (FR-09, FR-10)
sessionRouter.post('/:id/reviews', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionUuidParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message || 'Invalid session id' }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Payload JSON tidak valid.' }, 400);
  }

  const bodyParse = submitPeerReviewsSchema.safeParse(rawBody);
  if (!bodyParse.success) {
    return c.json(
      {
        success: false,
        error: bodyParse.error.issues[0]?.message || 'Payload peer review tidak valid.'
      },
      400
    );
  }

  const sessionId = paramParse.data.id;
  const { reviewer_id, reviews } = bodyParse.data;
  if (reviewer_id !== authUser.id) {
    return c.json(
      {
        success: false,
        error: 'Akses ditolak: reviewer_id tidak sesuai dengan akun yang sedang login.'
      },
      403
    );
  }

  // Pastikan setiap item non-guest sesuai rule mapping CREDIT_SCORE_RULES
  for (const item of reviews) {
    if (!item.is_guest) {
      buildReviewRuleEntries(item.attendance, item.sportsmanship);
    }
  }

  try {
    const { data, error } = await supabase.rpc('submit_peer_reviews_atomic', {
      p_session_id: sessionId,
      p_reviewer_id: reviewer_id,
      p_reviews: reviews
    });

    if (error) {
      if ((error as any).code === '23505') {
        return c.json(
          {
            success: false,
            error: 'Review duplikat: Anda sudah pernah menilai peserta ini pada sesi yang sama.'
          },
          409
        );
      }
      return c.json({ success: false, error: error.message }, 500);
    }

    if (!data || data.ok === false) {
      const status = mapPeerReviewRpcErrorStatus(data?.code);
      return c.json(
        {
          success: false,
          error: data?.message || 'Gagal menyimpan peer review.'
        },
        status
      );
    }

    return c.json(
      {
        success: true,
        data: {
          session_id: data.session_id,
          reviewer_id: data.reviewer_id,
          submitted_count: data.submitted_count,
          skipped_guests: data.skipped_guests ?? [],
          results: data.results ?? []
        }
      },
      201
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// PATCH /api/sessions/:id/status - Update status sesi oleh host + hitung ulang metrik saat COMPLETED
sessionRouter.patch('/:id/status', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionUuidParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message || 'Invalid session id' }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Payload JSON tidak valid.' }, 400);
  }

  const bodyParse = updateSessionStatusSchema.safeParse(rawBody);
  if (!bodyParse.success) {
    return c.json(
      {
        success: false,
        error: bodyParse.error.issues[0]?.message || 'Payload status sesi tidak valid.'
      },
      400
    );
  }

  const sessionId = paramParse.data.id;
  const { host_id, status: nextStatus } = bodyParse.data;

  if (host_id !== authUser.id) {
    return c.json(
      {
        success: false,
        error: 'Akses ditolak: host_id tidak sesuai dengan akun yang sedang login.'
      },
      403
    );
  }

  try {
    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .select('id, host_id, status, start_time')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionErr) {
      return c.json({ success: false, error: sessionErr.message }, 500);
    }

    if (!session) {
      return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    }

    if (session.host_id !== host_id) {
      return c.json(
        {
          success: false,
          error: 'Hanya host pemilik sesi yang berhak mengubah status sesi.'
        },
        403
      );
    }

    const currentStatus = session.status as SessionLifecycleStatus;
    const allowedNext = ALLOWED_SESSION_STATUS_TRANSITIONS[currentStatus] || [];

    if (!allowedNext.includes(nextStatus)) {
      return c.json(
        {
          success: false,
          error: `Transisi status dari ${currentStatus} ke ${nextStatus} tidak diizinkan.`
        },
        400
      );
    }

    if (
      nextStatus === 'COMPLETED' &&
      session.start_time &&
      new Date(session.start_time).getTime() > Date.now()
    ) {
      return c.json(
        {
          success: false,
          error: 'Sesi belum dimulai. Hanya sesi yang sudah melewati waktu kickoff yang dapat diselesaikan.'
        },
        400
      );
    }

    const { data: updatedSession, error: updateErr } = await supabase
      .from('sessions')
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString()
      })
      .eq('id', sessionId)
      .eq('status', currentStatus)
      .select()
      .maybeSingle();

    if (updateErr) {
      return c.json({ success: false, error: updateErr.message }, 500);
    }

    if (!updatedSession) {
      return c.json(
        {
          success: false,
          error: 'Status sesi berubah secara bersamaan. Silakan muat ulang dan coba lagi.'
        },
        409
      );
    }

    if (nextStatus === 'COMPLETED') {
      await recalculateParticipantsMetricsForSession(sessionId);
    }

    if (nextStatus === 'CANCELLED') {
      await supabase
        .from('session_participants')
        .update({
          attendance_status: 'CANCELLED',
          cancelled_at: new Date().toISOString()
        })
        .eq('session_id', sessionId)
        .neq('attendance_status', 'CANCELLED');
    }

    return c.json({ success: true, data: updatedSession }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// PATCH /api/sessions/:id - Host memperbarui catatan / target level sesi aktif
sessionRouter.patch('/:id', authMiddleware, async (c) => {
  const authUser = c.get('user');
  const paramParse = sessionUuidParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message || 'Invalid session id' }, 400);
  }

  let rawBody: any;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Payload JSON tidak valid.' }, 400);
  }

  const hasNotes = rawBody && typeof rawBody === 'object' && 'notes' in rawBody;
  const hasSkillLevel = rawBody && typeof rawBody === 'object' && 'required_skill_level' in rawBody;

  if (!hasNotes && !hasSkillLevel) {
    return c.json(
      { success: false, error: 'Minimal sertakan notes atau required_skill_level untuk diperbarui.' },
      400
    );
  }

  const updateFields: Record<string, any> = {
    updated_at: new Date().toISOString()
  };

  if (hasNotes) {
    const notesResult = normalizeSessionNotes(rawBody.notes);
    if (notesResult.error) {
      return c.json({ success: false, error: notesResult.error }, 400);
    }
    updateFields.notes = notesResult.value;
  }

  if (hasSkillLevel) {
    const skillResult = normalizeRequiredSkillLevel(rawBody.required_skill_level);
    if (skillResult.error) {
      return c.json({ success: false, error: skillResult.error }, 400);
    }
    updateFields.required_skill_level = skillResult.value;
  }

  const sessionId = paramParse.data.id;

  try {
    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .select('id, host_id, status')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionErr) {
      return c.json({ success: false, error: sessionErr.message }, 500);
    }
    if (!session) {
      return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    }
    if (session.host_id !== authUser.id) {
      return c.json({ success: false, error: 'Hanya Host yang dapat mengedit informasi sesi.' }, 403);
    }
    if (session.status === 'COMPLETED' || session.status === 'CANCELLED') {
      return c.json(
        { success: false, error: `Sesi berstatus ${session.status} tidak dapat diubah lagi.` },
        409
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from('sessions')
      .update(updateFields)
      .eq('id', sessionId)
      .select('*, profiles:host_id(full_name, credit_score, avatar_url), venues(*)')
      .single();

    if (updateErr) {
      return c.json({ success: false, error: updateErr.message }, 500);
    }

    return c.json({ success: true, data: updated }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// GET /api/sessions/:id - Detail sesi tunggal + auto-close sweep (+15m grace)
sessionRouter.get('/:id', async (c) => {
  const paramParse = sessionUuidParamSchema.safeParse({ id: c.req.param('id') });
  if (!paramParse.success) {
    return c.json({ success: false, error: paramParse.error.issues[0]?.message || 'Invalid session id' }, 400);
  }

  const sessionId = paramParse.data.id;
  try {
    await autoCloseExpiredSessions(supabase, recalculateParticipantsMetricsForSession, {
      sessionIds: [sessionId]
    });

    const { data, error } = await supabase
      .from('sessions')
      .select('*, profiles:host_id(full_name, credit_score, avatar_url), venues(*)')
      .eq('id', sessionId)
      .maybeSingle();

    if (error) {
      return c.json({ success: false, error: error.message }, 500);
    }
    if (!data) {
      return c.json({ success: false, error: 'Sesi tidak ditemukan.' }, 404);
    }

    return c.json({ success: true, data }, 200);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
