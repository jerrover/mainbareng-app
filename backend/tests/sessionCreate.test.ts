import app from '../src/index';
import { supabase } from '../src/db/supabase';
import { normalizeRequiredSkillLevel, normalizeSessionNotes } from '../src/types/sessions';

jest.mock('../src/db/supabase', () => ({
  supabase: {
    from: jest.fn(),
    rpc: jest.fn(),
    auth: {
      getUser: jest.fn()
    }
  }
}));

describe('Session Create & Edit Details (notes + multi-select skill level)', () => {
  const mockFrom = supabase.from as jest.Mock;
  const mockRpc = supabase.rpc as jest.Mock;
  const mockGetUser = supabase.auth.getUser as jest.Mock;
  const SESSION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const HOST_ID = '22222222-2222-4222-8222-222222222222';
  const OTHER_ID = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: HOST_ID, email: 'host@test.com' } },
      error: null
    });
  });

  it('normalizes single and multi-select required_skill_level into canonical order', () => {
    expect(normalizeRequiredSkillLevel(undefined)).toEqual({ value: null });
    expect(normalizeRequiredSkillLevel('All Levels')).toEqual({ value: 'All Levels' });
    expect(normalizeRequiredSkillLevel(['Intermediate', 'Beginner'])).toEqual({
      value: 'Beginner, Intermediate'
    });
    expect(normalizeRequiredSkillLevel('advanced, beginner')).toEqual({
      value: 'Beginner, Advanced'
    });
    expect(normalizeRequiredSkillLevel(['Beginner', 'Intermediate', 'Advanced'])).toEqual({
      value: 'All Levels'
    });
    expect(normalizeRequiredSkillLevel('Grandmaster').error).toBeDefined();
  });

  it('trims optional notes and rejects notes longer than 500 characters', () => {
    expect(normalizeSessionNotes('   ')).toEqual({ value: null });
    expect(normalizeSessionNotes('  Bawa shuttlecock cadangan  ')).toEqual({
      value: 'Bawa shuttlecock cadangan'
    });
    expect(normalizeSessionNotes('a'.repeat(501)).error).toBeDefined();
  });

  it('persists required_skill_level and notes on POST /api/sessions/create', async () => {
    mockRpc.mockReturnValue({
      single: async () => ({
        data: {
          id: SESSION_ID,
          host_id: HOST_ID,
          required_skill_level: 'Beginner, Intermediate',
          notes: 'Lapang 2, bawa sepatu non-marking'
        },
        error: null
      })
    });

    const res = await app.request('/api/sessions/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token'
      },
      body: JSON.stringify({
        host_id: HOST_ID,
        title: 'Badmin Malam',
        activity_type: 'Badminton',
        start_time: '2026-12-08T14:00:00.000Z',
        max_slots: 6,
        required_skill_level: 'Intermediate, Beginner',
        notes: '  Lapang 2, bawa sepatu non-marking  '
      })
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('create_session_with_host', {
      p_session: expect.objectContaining({
        host_id: HOST_ID,
        required_skill_level: 'Beginner, Intermediate',
        notes: 'Lapang 2, bawa sepatu non-marking'
      })
    });
  });

  it('rejects unsupported required_skill_level values with 400', async () => {
    const res = await app.request('/api/sessions/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token'
      },
      body: JSON.stringify({
        host_id: HOST_ID,
        title: 'Badmin Malam',
        activity_type: 'Badminton',
        start_time: '2026-12-08T14:00:00.000Z',
        max_slots: 6,
        required_skill_level: 'InvalidTier'
      })
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('allows host to update notes and required_skill_level via PATCH /api/sessions/:id', async () => {
    const maybeSingleMock = jest.fn().mockResolvedValue({
      data: { id: SESSION_ID, host_id: HOST_ID, status: 'OPEN' },
      error: null
    });
    const fetchBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: maybeSingleMock
    };

    const updatedPayloads: any[] = [];
    const singleMock = jest.fn().mockImplementation(async () => ({
      data: {
        id: SESSION_ID,
        host_id: HOST_ID,
        status: 'OPEN',
        ...updatedPayloads[0]
      },
      error: null
    }));
    const updateBuilder = {
      update: jest.fn().mockImplementation((payload: any) => {
        updatedPayloads.push(payload);
        return updateBuilder;
      }),
      eq: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      single: singleMock
    };

    mockFrom.mockReturnValueOnce(fetchBuilder).mockReturnValueOnce(updateBuilder);

    const res = await app.request(`/api/sessions/${SESSION_ID}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token'
      },
      body: JSON.stringify({
        notes: '  Pindah ke Lapang 3  ',
        required_skill_level: 'Beginner, Intermediate'
      })
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(updatedPayloads[0].notes).toBe('Pindah ke Lapang 3');
    expect(updatedPayloads[0].required_skill_level).toBe('Beginner, Intermediate');
  });

  it('rejects non-host trying to edit session details with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: OTHER_ID, email: 'other@test.com' } },
      error: null
    });
    const fetchBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: SESSION_ID, host_id: HOST_ID, status: 'OPEN' },
        error: null
      })
    };
    mockFrom.mockReturnValueOnce(fetchBuilder);

    const res = await app.request(`/api/sessions/${SESSION_ID}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token'
      },
      body: JSON.stringify({ notes: 'Bypass' })
    });

    expect(res.status).toBe(403);
  });

  it('rejects editing notes on COMPLETED session with 409', async () => {
    const fetchBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: SESSION_ID, host_id: HOST_ID, status: 'COMPLETED' },
        error: null
      })
    };
    mockFrom.mockReturnValueOnce(fetchBuilder);

    const res = await app.request(`/api/sessions/${SESSION_ID}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token'
      },
      body: JSON.stringify({ notes: 'Late edit' })
    });

    expect(res.status).toBe(409);
  });
});
