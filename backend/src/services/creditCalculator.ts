/**
 * Credit Score Calculator (FR-10)
 * Logika penyesuaian skor reputasi (0 - 100).
 * Threshold: 80 = Warning/Lock Host, 50 = Suspended.
 *
 * Penamaan mengikuti PRD resmi (Wave 1). Aturan, delta, dan threshold
 * tidak berubah, hanya penamaan. Kolom database sudah memakai credit_score.
 */

export const CREDIT_SCORE_RULES = {
  ATTEND_ON_TIME: 2, // Hadir tepat waktu di lapangan
  COMMENDED_SPORTSMANSHIP: 5, // Mendapat bintang 5 & commend rekan tim
  LATE_ARRIVAL: -5, // Datang terlambat > 15 menit
  NO_SHOW: -20, // Mangkir tanpa pembatalan h-2 jam
  TOXIC_REPORT_VERIFIED: -25 // Laporan perilaku toxic diverifikasi admin
} as const;

export type CreditScoreRuleType = keyof typeof CREDIT_SCORE_RULES;

export interface CreditScoreAdjustmentResult {
  previousScore: number;
  delta: number;
  newScore: number;
  isLockedFromHosting: boolean;
  isSuspended: boolean;
  statusLabel: 'EXCELLENT' | 'WARNING' | 'SUSPENDED';
}

export function calculateCreditScoreAdjustment(
  currentScore: number | string,
  ruleType: CreditScoreRuleType
): CreditScoreAdjustmentResult {
  const current = Number(currentScore);
  const delta = CREDIT_SCORE_RULES[ruleType];

  if (delta === undefined) {
    throw new Error(`Invalid Credit Score rule type: ${ruleType}`);
  }

  // Bound within 0 to 100
  const nextScore = Math.min(100, Math.max(0, current + delta));

  return {
    previousScore: current,
    delta,
    newScore: nextScore,
    isLockedFromHosting: nextScore < 80,
    isSuspended: nextScore <= 50,
    statusLabel: nextScore > 80 ? 'EXCELLENT' : nextScore > 50 ? 'WARNING' : 'SUSPENDED'
  };
}

export const CREDIT_RECOVERY_TARGET = 70;
export const CREDIT_RECOVERY_POINTS_PER_DAY = 2;
export const SUSPEND_COOLDOWN_DAYS = 7;
export const UNSUSPEND_BASE_SCORE = 55;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface PassiveRecoveryResult {
  changed: boolean;
  previousScore: number;
  nextScore: number;
  previousSuspended: boolean;
  nextIsSuspended: boolean;
  recoveredPoints: number;
  unsuspended: boolean;
}

/**
 * Passive Credit Score Recovery & Suspend Cooldown:
 * - Skor < 70 (tidak suspended) pulih +2 poin/hari penuh hingga mentok di 70.
 * - Akun suspended (<= 50) otomatis bebas suspend setelah 7 hari cooldown ke minimal skor 55,
 *   lalu terus pulih +2 poin/hari hingga 70 agar pemain tidak terkunci permanen.
 */
export function calculatePassiveCreditRecovery(
  currentScore: number | string,
  isSuspended: boolean,
  updatedAtIso: string | null | undefined,
  now: Date = new Date()
): PassiveRecoveryResult {
  const score = Math.min(100, Math.max(0, Number(currentScore) || 0));

  if (!isSuspended && score >= CREDIT_RECOVERY_TARGET) {
    return {
      changed: false,
      previousScore: score,
      nextScore: score,
      previousSuspended: false,
      nextIsSuspended: false,
      recoveredPoints: 0,
      unsuspended: false
    };
  }

  const updatedMs = updatedAtIso ? new Date(updatedAtIso).getTime() : Number.NaN;
  if (!Number.isFinite(updatedMs)) {
    return {
      changed: false,
      previousScore: score,
      nextScore: score,
      previousSuspended: isSuspended,
      nextIsSuspended: isSuspended,
      recoveredPoints: 0,
      unsuspended: false
    };
  }

  const daysElapsed = Math.floor((now.getTime() - updatedMs) / MS_PER_DAY);
  if (daysElapsed < 1) {
    return {
      changed: false,
      previousScore: score,
      nextScore: score,
      previousSuspended: isSuspended,
      nextIsSuspended: isSuspended,
      recoveredPoints: 0,
      unsuspended: false
    };
  }

  if (isSuspended) {
    if (daysElapsed < SUSPEND_COOLDOWN_DAYS) {
      return {
        changed: false,
        previousScore: score,
        nextScore: score,
        previousSuspended: true,
        nextIsSuspended: true,
        recoveredPoints: 0,
        unsuspended: false
      };
    }

    const extraDays = daysElapsed - SUSPEND_COOLDOWN_DAYS;
    const baseAfterUnsuspend = Math.max(score, UNSUSPEND_BASE_SCORE);
    const nextScore = Math.min(
      CREDIT_RECOVERY_TARGET,
      baseAfterUnsuspend + extraDays * CREDIT_RECOVERY_POINTS_PER_DAY
    );

    return {
      changed: true,
      previousScore: score,
      nextScore,
      previousSuspended: true,
      nextIsSuspended: false,
      recoveredPoints: Math.max(0, nextScore - score),
      unsuspended: true
    };
  }

  const nextScore = Math.min(
    CREDIT_RECOVERY_TARGET,
    score + daysElapsed * CREDIT_RECOVERY_POINTS_PER_DAY
  );

  return {
    changed: nextScore > score,
    previousScore: score,
    nextScore,
    previousSuspended: false,
    nextIsSuspended: false,
    recoveredPoints: Math.max(0, nextScore - score),
    unsuspended: false
  };
}

/**
 * Best-effort sinkronisasi passive recovery ke tabel `profiles` sebelum cek join/profile.
 */
export async function syncPassiveCreditRecoveryForUser(
  supabaseClient: any,
  userId: string,
  now: Date = new Date()
): Promise<PassiveRecoveryResult | null> {
  try {
    const { data: profile, error } = await supabaseClient
      .from('profiles')
      .select('id, credit_score, is_suspended, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (error || !profile) return null;

    const recovery = calculatePassiveCreditRecovery(
      profile.credit_score,
      Boolean(profile.is_suspended),
      profile.updated_at,
      now
    );

    if (!recovery.changed) return recovery;

    const { error: updateErr } = await supabaseClient
      .from('profiles')
      .update({
        credit_score: recovery.nextScore,
        is_suspended: recovery.nextIsSuspended,
        updated_at: now.toISOString()
      })
      .eq('id', userId);

    if (updateErr) return null;

    return recovery;
  } catch {
    return null;
  }
}
