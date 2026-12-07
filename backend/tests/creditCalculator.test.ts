import {
  calculateCreditScoreAdjustment,
  calculatePassiveCreditRecovery,
  CreditScoreRuleType
} from '../src/services/creditCalculator';

describe('Credit Score Calculator Service (FR-10)', () => {
  it('should increase score when user attends on time', () => {
    const res = calculateCreditScoreAdjustment(90, 'ATTEND_ON_TIME');
    expect(res.delta).toBe(2);
    expect(res.newScore).toBe(92);
    expect(res.isLockedFromHosting).toBe(false);
  });

  it('should cap maximum Credit Score at 100', () => {
    const res = calculateCreditScoreAdjustment(99, 'COMMENDED_SPORTSMANSHIP');
    expect(res.newScore).toBe(100);
  });

  it('should deduct 20 points on NO_SHOW and trigger host lock if below 80', () => {
    const res = calculateCreditScoreAdjustment(85, 'NO_SHOW');
    expect(res.delta).toBe(-20);
    expect(res.newScore).toBe(65);
    expect(res.isLockedFromHosting).toBe(true);
    expect(res.statusLabel).toBe('WARNING');
  });

  it('should suspend user when score drops to 50 or below', () => {
    const res = calculateCreditScoreAdjustment(55, 'NO_SHOW');
    expect(res.newScore).toBe(35);
    expect(res.isSuspended).toBe(true);
    expect(res.statusLabel).toBe('SUSPENDED');
  });

  it('should throw error on invalid rule type', () => {
    expect(() =>
      calculateCreditScoreAdjustment(80, 'UNKNOWN_RULE' as CreditScoreRuleType)
    ).toThrow('Invalid Credit Score rule type');
  });

  describe('Passive Credit Score Recovery & Suspend Cooldown', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');

    it('does nothing when score is already >= 70 and not suspended', () => {
      const res = calculatePassiveCreditRecovery(85, false, '2026-12-01T12:00:00.000Z', now);
      expect(res.changed).toBe(false);
      expect(res.nextScore).toBe(85);
      expect(res.nextIsSuspended).toBe(false);
    });

    it('recovers +2 points per full day when score < 70, capped at 70', () => {
      const fourDaysAgo = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000).toISOString();
      const res = calculatePassiveCreditRecovery(64, false, fourDaysAgo, now);
      expect(res.changed).toBe(true);
      expect(res.nextScore).toBe(70);
      expect(res.recoveredPoints).toBe(6);
      expect(res.nextIsSuspended).toBe(false);
    });

    it('keeps user suspended before 7-day cooldown completes', () => {
      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString();
      const res = calculatePassiveCreditRecovery(40, true, fiveDaysAgo, now);
      expect(res.changed).toBe(false);
      expect(res.nextIsSuspended).toBe(true);
      expect(res.nextScore).toBe(40);
    });

    it('unsuspends user after 7 days to at least 55 and recovers +2/day afterwards', () => {
      const tenDaysAgo = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString();
      // 7 days cooldown -> unsuspend to 55, plus 3 extra days * 2 = 61
      const res = calculatePassiveCreditRecovery(35, true, tenDaysAgo, now);
      expect(res.changed).toBe(true);
      expect(res.unsuspended).toBe(true);
      expect(res.nextIsSuspended).toBe(false);
      expect(res.nextScore).toBe(61);
    });
  });
});
