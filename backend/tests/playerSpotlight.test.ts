import app from '../src/index';
import { supabase } from '../src/db/supabase';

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
    insert: jest.fn().mockResolvedValue(result),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject?: any) => Promise.resolve(result).then(resolve, reject)
  };
  return builder;
}

describe('Public Player Spotlight & Report Routes', () => {
  const mockFrom = supabase.from as jest.Mock;
  const mockGetUser = supabase.auth.getUser as jest.Mock;

  const CALLER_ID = '11111111-1111-4111-8111-111111111111';
  const TARGET_ID = '22222222-2222-4222-8222-222222222222';
  const SESSION_ID = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: CALLER_ID, email: 'caller@test.com' } },
      error: null
    });
  });

  it('returns public player profile + OVR radar without exposing email or phone', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return createQueryBuilder({
          data: {
            id: TARGET_ID,
            full_name: 'Jeremy Marvel',
            avatar_url: 'https://cdn.test/avatar.webp',
            credit_score: 87,
            total_sessions_completed: 14,
            show_up_rate: 100
          },
          error: null
        });
      }
      if (table === 'peer_reviews') {
        return createQueryBuilder({
          data: [{ attendance: 'on_time', sportsmanship: 'good', level_fit: 'accurate', notes: null }],
          error: null
        });
      }
      if (table === 'user_activity_profiles') {
        return createQueryBuilder({
          data: [
            {
              activity_type: 'badminton',
              in_game_name: null,
              game_id_tag: null,
              preferred_role: 'Ganda Putra',
              skill_rating_level: 'Intermediate',
              skill_rating_points: 1200
            }
          ],
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/profile/${TARGET_ID}/public`, {
      headers: { Authorization: 'Bearer valid-token' }
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.player.full_name).toBe('Jeremy Marvel');
    expect(json.player.credit_score).toBe(87);
    expect(json.player.activities).toHaveLength(1);
    expect(json.player.ovr_profile.radar).toHaveLength(5);
    expect(json.player.email).toBeUndefined();
    expect(json.player.phone_number).toBeUndefined();
  });

  it('rejects self-reporting on /api/profile/:id/report with 400', async () => {
    const res = await app.request(`/api/profile/${CALLER_ID}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        reason_category: 'no_show',
        description: 'Self test'
      })
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('submits player report successfully with 201', async () => {
    const insertBuilder = createQueryBuilder({ data: null, error: null });
    mockFrom.mockReturnValue(insertBuilder);

    const res = await app.request(`/api/profile/${TARGET_ID}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({
        session_id: SESSION_ID,
        reason_category: 'no_show',
        description: 'Tidak hadir tanpa kabar.'
      })
    });

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(insertBuilder.insert).toHaveBeenCalledWith({
      reporter_id: CALLER_ID,
      reported_user_id: TARGET_ID,
      session_id: SESSION_ID,
      reason_category: 'no_show',
      description: 'Tidak hadir tanpa kabar.'
    });
  });
});
