import app from '../src/index';
import { supabase } from '../src/db/supabase';

jest.mock('../src/db/supabase', () => ({
  supabase: { auth: { getUser: jest.fn() }, rpc: jest.fn() }
}));

const hostId = '00000000-0000-4000-8000-000000000011';
const sessionId = '00000000-0000-4000-8000-000000000012';
const valid = {
  host_id: hostId,
  title: '  Badminton Rabu 🏸  ',
  activity_type: 'Badminton',
  start_time: '2030-06-12T12:00:00.000Z',
  max_slots: 4,
  min_credit_score: 0,
  estimated_cost_total: 0
};

function create(body: unknown) {
  return app.request('/api/sessions/create', {
    method: 'POST',
    headers: { Authorization: 'Bearer qa-token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(supabase.auth.getUser).mockResolvedValue({
    data: { user: { id: hostId, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' } },
    error: null
  });
});

it.each(['create', 'join', 'leave'])('%s requires authentication', async (route) => {
  const response = await app.request(`/api/sessions/${route}`, { method: 'POST' });
  expect(response.status).toBe(401);
  expect(supabase.rpc).not.toHaveBeenCalled();
});

it.each([
  { title: '   ' }, { title: 'a'.repeat(51) }, { start_time: 'tomorrow' },
  { max_slots: 0 }, { max_slots: 21 }, { max_slots: 2.5 }, { duration_minutes: -15 },
  { estimated_cost_total: -1 }, { min_credit_score: 101 }
])('rejects invalid session data %j before the RPC call', async (invalid) => {
  const response = await create({ ...valid, ...invalid });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ success: false });
  expect(supabase.rpc).not.toHaveBeenCalled();
});

it('trims the title, preserves zero values, and uses the transactional create RPC', async () => {
  const data = { id: sessionId, host_id: hostId };
  const mockRpc = supabase.rpc as jest.Mock;
  mockRpc.mockReturnValue({ single: async () => ({ data, error: null }) });

  const response = await create(valid);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, data });
  expect(supabase.rpc).toHaveBeenCalledWith('create_session_with_host', {
    p_session: expect.objectContaining({ host_id: hostId, title: 'Badminton Rabu 🏸', min_credit_score: 0, estimated_cost_total: 0 })
  });
});
