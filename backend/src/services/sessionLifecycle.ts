import type { SupabaseClient } from '@supabase/supabase-js';

export const AUTO_CLOSE_GRACE_MINUTES = 15;
const AUTO_CLOSE_ELIGIBLE_STATUSES = ['OPEN', 'LOCKED', 'IN_PROGRESS'] as const;

export interface AutoCloseCandidate {
  id: string;
  status: string;
  start_time?: string | null;
  duration_minutes?: number | null;
  end_time?: string | null;
}

/**
 * Computes the effective end timestamp (ms) of a session.
 * Prefers explicit `end_time`, otherwise `start_time + duration_minutes` (default 60m).
 */
export function computeSessionEndMs(session: Pick<AutoCloseCandidate, 'start_time' | 'duration_minutes' | 'end_time'>): number | null {
  if (session.end_time) {
    const endMs = new Date(session.end_time).getTime();
    if (!Number.isNaN(endMs)) {
      return endMs;
    }
  }

  if (!session.start_time) return null;
  const startMs = new Date(session.start_time).getTime();
  if (Number.isNaN(startMs)) return null;

  const durationMinutes =
    typeof session.duration_minutes === 'number' && session.duration_minutes > 0
      ? session.duration_minutes
      : 60;

  return startMs + durationMinutes * 60_000;
}

/**
 * Returns true if an active session has passed its scheduled end time plus the grace period.
 */
export function isSessionExpiredForAutoClose(
  session: AutoCloseCandidate,
  nowMs: number = Date.now(),
  graceMinutes: number = AUTO_CLOSE_GRACE_MINUTES
): boolean {
  if (!AUTO_CLOSE_ELIGIBLE_STATUSES.includes(session.status as any)) {
    return false;
  }
  const endMs = computeSessionEndMs(session);
  if (endMs === null) return false;
  return nowMs >= endMs + graceMinutes * 60_000;
}

/**
 * Atomically transitions all expired active sessions to COMPLETED and runs metric recalculation
 * exactly once for each session that transitioned.
 */
export async function autoCloseExpiredSessions(
  client: SupabaseClient | any,
  onSessionCompleted?: (sessionId: string) => Promise<void>,
  options?: {
    sessionIds?: string[];
    nowMs?: number;
    graceMinutes?: number;
  }
): Promise<string[]> {
  try {
    const nowMs = options?.nowMs ?? Date.now();
    const graceMinutes = options?.graceMinutes ?? AUTO_CLOSE_GRACE_MINUTES;

    let query = client
      .from('sessions')
      .select('id, status, start_time, duration_minutes, end_time')
      .in('status', [...AUTO_CLOSE_ELIGIBLE_STATUSES]);

    if (options?.sessionIds && options.sessionIds.length > 0) {
      query = query.in('id', options.sessionIds);
    }

    const { data: candidates, error } = await query;
    if (error || !Array.isArray(candidates) || candidates.length === 0) {
      return [];
    }

    const expired = (candidates as AutoCloseCandidate[]).filter((s) =>
      isSessionExpiredForAutoClose(s, nowMs, graceMinutes)
    );
    if (expired.length === 0) {
      return [];
    }

    const closedIds: string[] = [];
    const nowIso = new Date(nowMs).toISOString();

    for (const s of expired) {
      const { data: updated, error: updateErr } = await client
        .from('sessions')
        .update({
          status: 'COMPLETED',
          updated_at: nowIso
        })
        .eq('id', s.id)
        .in('status', [...AUTO_CLOSE_ELIGIBLE_STATUSES])
        .select('id')
        .maybeSingle();

      if (!updateErr && updated?.id) {
        closedIds.push(updated.id);
        if (onSessionCompleted) {
          await onSessionCompleted(updated.id);
        }
      }
    }

    return closedIds;
  } catch (err) {
    console.warn('[SessionLifecycle] Non-fatal auto-close sweep error:', err);
    return [];
  }
}
