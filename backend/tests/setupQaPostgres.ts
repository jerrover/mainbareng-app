import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const connection = new URL(process.env.MABAR_QA_PG_URL ?? 'http://missing');
if (!['postgres:', 'postgresql:'].includes(connection.protocol) ||
    !['127.0.0.1', 'localhost'].includes(connection.hostname) ||
    connection.pathname !== '/mabar_qa') {
  throw new Error('Set MABAR_QA_PG_URL to a fresh local database called mabar_qa.');
}

const psql = (args: string[], input?: string) => execFileSync(
  'psql', [connection.href, '-X', '-v', 'ON_ERROR_STOP=1', ...args],
  { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }
);

if (psql(['-Atc', `select (to_regclass('public.sessions') is null and to_regnamespace('auth') is null)::text`]).trim() !== 'true') {
  throw new Error('The QA database already has a schema. Create a fresh empty mabar_qa database.');
}

psql(['-q', '-1', '-f', '-'], `
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text NOT NULL, raw_user_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (bucket_id text, name text);
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1, '/') $$;
CREATE PUBLICATION supabase_realtime;
`);

const directory = resolve('src/db/migrations');
for (const migration of readdirSync(directory).filter((file) => file.endsWith('.sql')).sort()) {
  psql(['-q', '-1', '-f', resolve(directory, migration)]);
  console.info(`Applied ${migration}`);
}
