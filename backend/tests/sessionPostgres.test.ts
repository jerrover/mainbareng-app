import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import app from '../src/index';

const qaDatabase = process.env.MABAR_QA_PG_URL;
const exec = promisify(execFile);
const sqlLiteral = (value: string) => `'${value.replaceAll("'", "''")}'`;

async function sql(statement: string) {
  const { stdout } = await exec('psql', [qaDatabase!, '-X', '-Atq', '-v', 'ON_ERROR_STOP=1', '-c', statement]);
  return stdout.trim();
}

jest.mock('../src/db/supabase', () => ({
  supabase: {
    auth: {
      getUser: async (id: string) => ({ data: { user: { id } }, error: null })
    },
    rpc: (name: string, params: Record<string, string>) => {
      if (name === 'create_session_with_host') {
        return {
          single: async () => ({
            data: JSON.parse(await sql(`select to_jsonb(public.create_session_with_host(${sqlLiteral(JSON.stringify(params.p_session))}::jsonb))`)),
            error: null
          })
        };
      }
      const sessionId = sqlLiteral(params.p_session_id);
      const userId = sqlLiteral(params.p_user_id);
      const statement = name === 'join_session_atomic'
        ? `select public.join_session_atomic(${sessionId}::uuid, ${userId}::uuid)`
        : `select public.leave_session_atomic(${sessionId}::uuid, ${userId}::uuid)`;
      return sql(statement).then((data) => ({ data: JSON.parse(data), error: null }));
    }
  }
}));

function post(route: 'create' | 'join' | 'leave', userId: string, body: object) {
  return app.request(`/api/sessions/${route}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userId}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

(qaDatabase ? describe : describe.skip)('session HTTP routes with real PostgreSQL functions', () => {
  beforeAll(() => {
    const target = new URL(qaDatabase!);
    if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.pathname !== '/mabar_qa') {
      throw new Error('MABAR_QA_PG_URL must point to a disposable local database called mabar_qa.');
    }
  });

  it('creates the host slot, serializes 20 simultaneous joins, and reopens on leave', async () => {
    const hostId = randomUUID();
    const players = Array.from({ length: 20 }, () => randomUUID());
    const values = [hostId, ...players].map((id) => `('${id}', '${id}@example.test')`).join(', ');
    await sql(`insert into auth.users (id, email) values ${values}`);

    const created = await post('create', hostId, {
      host_id: hostId, title: 'Badminton Liga Kampus', activity_type: 'Badminton',
      start_time: '2030-06-12T19:00:00+07:00', max_slots: 2, min_credit_score: 0
    });
    expect(created.status).toBe(200);
    const { data: session } = await created.json() as { data: { id: string; min_credit_score: number } };
    const id = sqlLiteral(session.id);
    expect(session.min_credit_score).toBe(0);
    expect(await sql(`select user_id from public.session_participants where session_id = ${id} and slot_number = 1`)).toBe(hostId);

    const responses = await Promise.all(players.map((user_id) => post('join', user_id, { session_id: session.id, user_id })));
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 400)).toHaveLength(19);
    const winner = players[responses.findIndex((response) => response.ok)];
    expect(await sql(`select status from public.sessions where id = ${id}`)).toBe('LOCKED');
    expect(await sql(`select count(*) from public.session_participants where session_id = ${id} and attendance_status = 'CONFIRMED'`)).toBe('2');

    const left = await post('leave', winner, { session_id: session.id, user_id: winner });
    expect(await left.json()).toMatchObject({ success: true, released_slot: 2, session_reopened: true, remaining_participants: 1 });
    expect(await sql(`select status from public.sessions where id = ${id}`)).toBe('OPEN');

    const rejoined = await post('join', winner, { session_id: session.id, user_id: winner });
    expect(await rejoined.json()).toMatchObject({ success: true, slot_number: 2, session_locked: true });
    expect(await sql(`select count(*) from public.session_participants where session_id = ${id}`)).toBe('2');
  }, 30_000);

  it('reserves the session RPCs for the backend role', async () => {
    expect(await sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('create_session_with_host','join_session_atomic','leave_session_atomic')
      and has_function_privilege('service_role', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')`)).toBe('3');
  });
});
