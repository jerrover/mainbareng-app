import app from '../src/index';
import { supabase } from '../src/db/supabase';
import {
  AUTO_CLOSE_GRACE_MINUTES,
  autoCloseExpiredSessions,
  computeSessionEndMs,
  isSessionExpiredForAutoClose
} from '../src/services/sessionLifecycle';

jest.mock('../src/db/supabase', () => {
  return {
    supabase: {
      from: jest.fn(),
      rpc: jest.fn(),
      auth: {
        getUser: jest.fn()
      }
    }
  };
});

function createQueryBuilder(result: any) {
  const builder: any = {
    select: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    neq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(result),
    maybeSingle: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject?: any) => Promise.resolve(result).then(resolve, reject)
  };
  return builder;
}

describe('Session Auto-Close (+15m Grace) & Pending Reviews Count', () => {
  const mockFrom = supabase.from as jest.Mock;
  const mockGetUser = supabase.auth.getUser as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: '33333333-3333-4333-8333-333333333333', email: 'player@test.com' } },
      error: null
    });
  });

  describe('Pure Lifecycle Grace Calculations', () => {
    const startIso = '2026-12-02T12:00:00.000Z';
    const startMs = new Date(startIso).getTime();

    it('computes end time from start_time + duration_minutes when end_time is null', () => {
      const endMs = computeSessionEndMs({
        start_time: startIso,
        duration_minutes: 120,
        end_time: null
      });
      expect(endMs).toBe(startMs + 120 * 60_000);
    });

    it('does NOT expire during the 15-minute grace window', () => {
      const justEndedMs = startMs + 60 * 60_000;
      expect(
        isSessionExpiredForAutoClose(
          { id: 's1', status: 'OPEN', start_time: startIso, duration_minutes: 60 },
          justEndedMs + 14 * 60_000
        )
      ).toBe(false);
    });

    it('expires right at end_time + 15 minutes grace', () => {
      const exactGraceEndMs = startMs + (60 + AUTO_CLOSE_GRACE_MINUTES) * 60_000;
      expect(
        isSessionExpiredForAutoClose(
          { id: 's1', status: 'LOCKED', start_time: startIso, duration_minutes: 60 },
          exactGraceEndMs
        )
      ).toBe(true);
    });

    it('ignores COMPLETED or CANCELLED sessions', () => {
      const wayLaterMs = startMs + 500 * 60_000;
      expect(
        isSessionExpiredForAutoClose(
          { id: 's2', status: 'COMPLETED', start_time: startIso, duration_minutes: 60 },
          wayLaterMs
        )
      ).toBe(false);
      expect(
        isSessionExpiredForAutoClose(
          { id: 's3', status: 'CANCELLED', start_time: startIso, duration_minutes: 60 },
          wayLaterMs
        )
      ).toBe(false);
    });
  });

  describe('autoCloseExpiredSessions sweep', () => {
    it('atomically completes expired sessions and invokes onSessionCompleted callback once', async () => {
      const nowMs = new Date('2026-12-02T15:00:00.000Z').getTime();
      const onCompleted = jest.fn().mockResolvedValue(undefined);
      let callIdx = 0;

      const fakeClient = {
        from: jest.fn(() => {
          callIdx += 1;
          if (callIdx === 1) {
            return createQueryBuilder({
              data: [
                {
                  id: 'expired-1',
                  status: 'OPEN',
                  start_time: '2026-12-02T12:00:00.000Z',
                  duration_minutes: 60,
                  end_time: null
                },
                {
                  id: 'active-2',
                  status: 'OPEN',
                  start_time: '2026-12-02T14:50:00.000Z',
                  duration_minutes: 60,
                  end_time: null
                }
              ],
              error: null
            });
          }
          return createQueryBuilder({ data: { id: 'expired-1' }, error: null });
        })
      };

      const closedIds = await autoCloseExpiredSessions(fakeClient, onCompleted, { nowMs });
      expect(closedIds).toEqual(['expired-1']);
      expect(onCompleted).toHaveBeenCalledTimes(1);
      expect(onCompleted).toHaveBeenCalledWith('expired-1');
    });
  });

  describe('GET /api/sessions/pending-reviews-count', () => {
    it('counts only COMPLETED sessions that still have unreviewed active peers', async () => {
      const USER_ID = '33333333-3333-4333-8333-333333333333';
      const PEER_A = '44444444-4444-4444-8444-444444444444';
      const PEER_B = '55555555-5555-4555-8555-555555555555';
      const SESS_DONE_REVIEWED = 'aaaa1111-1111-4111-8111-111111111111';
      const SESS_PENDING = 'bbbb2222-2222-4222-8222-222222222222';

      let sessCall = 0;
      let spCall = 0;

      mockFrom.mockImplementation((table: string) => {
        if (table === 'sessions') {
          sessCall += 1;
          if (sessCall === 1) {
            // autoCloseExpiredSessions candidate sweep
            return createQueryBuilder({ data: [], error: null });
          }
          return createQueryBuilder({
            data: [{ id: SESS_DONE_REVIEWED }, { id: SESS_PENDING }],
            error: null
          });
        }
        if (table === 'session_participants') {
          spCall += 1;
          if (spCall === 1) {
            return createQueryBuilder({
              data: [{ session_id: SESS_DONE_REVIEWED }, { session_id: SESS_PENDING }],
              error: null
            });
          }
          return createQueryBuilder({
            data: [
              { session_id: SESS_DONE_REVIEWED, user_id: USER_ID },
              { session_id: SESS_DONE_REVIEWED, user_id: PEER_A },
              { session_id: SESS_PENDING, user_id: USER_ID },
              { session_id: SESS_PENDING, user_id: PEER_B }
            ],
            error: null
          });
        }
        if (table === 'peer_reviews') {
          return createQueryBuilder({
            data: [{ session_id: SESS_DONE_REVIEWED, target_user_id: PEER_A }],
            error: null
          });
        }
        return createQueryBuilder({ data: [], error: null });
      });

      const res = await app.request('/api/sessions/pending-reviews-count', {
        headers: { Authorization: 'Bearer valid-token' }
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.count).toBe(1);
      expect(body.session_ids).toEqual([SESS_PENDING]);
    });
  });
});
