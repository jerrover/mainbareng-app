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
    insert: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    neq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(result),
    maybeSingle: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject?: any) => Promise.resolve(result).then(resolve, reject)
  };
  return builder;
}

describe('Session Chat Room Routes (/api/sessions/:id/messages)', () => {
  const mockFrom = supabase.from as jest.Mock;
  const mockGetUser = supabase.auth.getUser as jest.Mock;

  const SESSION_ID = '11111111-1111-4111-8111-111111111111';
  const HOST_ID = '22222222-2222-4222-8222-222222222222';
  const PLAYER_ID = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: PLAYER_ID, email: 'player@test.com' } },
      error: null
    });
  });

  it('rejects unauthenticated GET /messages with 401', async () => {
    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`);
    expect(res.status).toBe(401);
  });

  it('rejects non-participant with 403', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: { id: SESSION_ID, host_id: HOST_ID, status: 'OPEN' },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: null, error: null });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    expect(res.status).toBe(403);
  });

  it('returns chronological messages with sender info for joined participant', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: { id: SESSION_ID, host_id: HOST_ID, status: 'OPEN' },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: { id: 'part-1' }, error: null });
      }
      if (table === 'session_messages') {
        // Returned DESC from DB, reversed by route to ASC
        return createQueryBuilder({
          data: [
            {
              id: 'm2',
              session_id: SESSION_ID,
              user_id: PLAYER_ID,
              message: 'OTW lapangan bro',
              created_at: '2026-12-05T07:05:00.000Z',
              profiles: { full_name: 'Jeremy', avatar_url: null }
            },
            {
              id: 'm1',
              session_id: SESSION_ID,
              user_id: HOST_ID,
              message: 'Lapangan 2 ya guys',
              created_at: '2026-12-05T07:00:00.000Z',
              profiles: { full_name: 'Ucok', avatar_url: null }
            }
          ],
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`, {
      headers: { Authorization: 'Bearer valid-token' }
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.can_send).toBe(true);
    expect(json.messages).toHaveLength(2);
    expect(json.messages[0].id).toBe('m1');
    expect(json.messages[0].is_host).toBe(true);
    expect(json.messages[1].id).toBe('m2');
    expect(json.messages[1].is_host).toBe(false);
  });

  it('allows sending message to COMPLETED session within 7-day grace window', async () => {
    const twoDaysAgoIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const insertBuilder = createQueryBuilder({
      data: {
        id: 'm-grace',
        session_id: SESSION_ID,
        user_id: PLAYER_ID,
        message: 'Patungan udah aman ya',
        created_at: new Date().toISOString(),
        profiles: { full_name: 'Jeremy', avatar_url: null }
      },
      error: null
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: {
            id: SESSION_ID,
            host_id: HOST_ID,
            status: 'COMPLETED',
            updated_at: twoDaysAgoIso
          },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: { id: 'part-1' }, error: null });
      }
      if (table === 'session_messages') {
        return insertBuilder;
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ message: 'Patungan udah aman ya' })
    });
    expect(res.status).toBe(201);
  });

  it('blocks sending message to COMPLETED session after 7 days with 400', async () => {
    const eightDaysAgoIso = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: {
            id: SESSION_ID,
            host_id: HOST_ID,
            status: 'COMPLETED',
            updated_at: eightDaysAgoIso
          },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: { id: 'part-1' }, error: null });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ message: 'Masih bisa chat?' })
    });
    expect(res.status).toBe(400);
  });

  it('sends trimmed message cleanly with 201', async () => {
    const insertBuilder = createQueryBuilder({
      data: {
        id: 'm3',
        session_id: SESSION_ID,
        user_id: PLAYER_ID,
        message: 'Sudah transfer ya',
        created_at: '2026-12-05T07:10:00.000Z',
        profiles: { full_name: 'Jeremy', avatar_url: null }
      },
      error: null
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({
          data: { id: SESSION_ID, host_id: HOST_ID, status: 'OPEN' },
          error: null
        });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: { id: 'part-1' }, error: null });
      }
      if (table === 'session_messages') {
        return insertBuilder;
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request(`/api/sessions/${SESSION_ID}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token'
      },
      body: JSON.stringify({ message: '   Sudah transfer ya   ' })
    });
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.message.message).toBe('Sudah transfer ya');
    expect(insertBuilder.insert).toHaveBeenCalledWith({
      session_id: SESSION_ID,
      user_id: PLAYER_ID,
      message: 'Sudah transfer ya'
    });
  });

  it('returns active session message timestamps for unread summary', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'sessions') {
        return createQueryBuilder({ data: [], error: null });
      }
      if (table === 'session_participants') {
        return createQueryBuilder({ data: [{ session_id: SESSION_ID }], error: null });
      }
      if (table === 'session_messages') {
        return createQueryBuilder({
          data: [
            { session_id: SESSION_ID, created_at: '2026-12-05T07:10:00.000Z' },
            { session_id: SESSION_ID, created_at: '2026-12-05T07:05:00.000Z' }
          ],
          error: null
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const res = await app.request('/api/sessions/messages/summary', {
      headers: { Authorization: 'Bearer valid-token' }
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.recent_messages).toHaveLength(2);
  });
});
