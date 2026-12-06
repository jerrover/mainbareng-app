import { execFileSync } from 'node:child_process';

const connection = new URL(process.env.MABAR_QA_PG_URL ?? 'http://missing');
if (!['postgres:', 'postgresql:'].includes(connection.protocol) ||
    !['127.0.0.1', 'localhost'].includes(connection.hostname) ||
    connection.pathname !== '/mabar_qa') {
  throw new Error('Set MABAR_QA_PG_URL to an isolated local database called mabar_qa.');
}

const host = '20000000-0000-4000-8000-000000000001';
const player = '20000000-0000-4000-8000-000000000002';
const observer = '20000000-0000-4000-8000-000000000003';
const venue = '20000000-0000-4000-8000-000000000010';
const open = '20000000-0000-4000-8000-000000000011';
const completed = '20000000-0000-4000-8000-000000000012';

execFileSync('psql', [connection.href, '-X', '-v', 'ON_ERROR_STOP=1', '-1', '-f', '-'], {
  stdio: ['pipe', 'inherit', 'inherit'],
  input: `
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('${host}', 'rani.demo@example.test', '{"full_name":"Rani Pratama"}'),
  ('${player}', 'dimas.demo@example.test', '{"full_name":"Dimas Wijaya"}'),
  ('${observer}', 'naya.demo@example.test', '{"full_name":"Naya Putri"}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.venues (id, name, address, city, category, supported_activities, rate_hourly_min, rate_hourly_max)
VALUES ('${venue}', 'Arena Kampus Serpong', 'Gedung Olahraga Kampus, Lapangan B', 'Tangerang Selatan', 'sports', ARRAY['Badminton','Futsal'], 60000, 180000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sessions (id, host_id, title, activity_type, session_category, session_mode, status, venue_id,
                             start_time, duration_minutes, max_slots, estimated_cost_total)
VALUES
  ('${open}', '${host}', 'Badminton Pulang Kuliah', 'Badminton', 'sports', 'scheduled', 'OPEN', '${venue}', now() + interval '1 day', 60, 2, 60000),
  ('${completed}', '${host}', 'Futsal Liga Kampus', 'Futsal', 'sports', 'scheduled', 'COMPLETED', '${venue}', now() - interval '1 day', 60, 10, 180000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.session_participants (session_id, user_id, slot_number, attendance_status) VALUES
  ('${open}', '${host}', 1, 'CONFIRMED'),
  ('${completed}', '${host}', 1, 'ATTENDED'),
  ('${completed}', '${player}', 2, 'ATTENDED')
ON CONFLICT DO NOTHING;
`
});
