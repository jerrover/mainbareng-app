-- ==============================================================================
-- Migration: 010_sessions_multi_skill_level.sql
-- 1. Relax required_skill_level single-value CHECK constraint for multi-select.
-- 2. Extend create_session_with_host(jsonb) to persist required_skill_level & notes
--    while keeping PR #61 security guards (search_path + service_role grant).
-- ==============================================================================

DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    FOR constraint_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'sessions'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%required_skill_level%'
    LOOP
        EXECUTE format('ALTER TABLE public.sessions DROP CONSTRAINT %I', constraint_name);
    END LOOP;
END $$;

ALTER TABLE public.sessions
    ADD CONSTRAINT sessions_required_skill_level_check
    CHECK (
        required_skill_level IS NULL
        OR (
            char_length(trim(required_skill_level)) > 0
            AND char_length(required_skill_level) <= 80
        )
    );

CREATE OR REPLACE FUNCTION public.create_session_with_host(p_session jsonb)
RETURNS public.sessions
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    created_session public.sessions;
BEGIN
    INSERT INTO public.sessions (
        host_id, title, activity_type, session_category, session_mode, venue_id,
        custom_location, start_time, duration_minutes, max_slots,
        min_credit_score, required_skill_level, team_format, estimated_cost_total, notes
    )
    SELECT host_id, title, activity_type, session_category, session_mode, venue_id,
           custom_location, start_time, duration_minutes, max_slots,
           min_credit_score, required_skill_level, team_format, estimated_cost_total, notes
    FROM jsonb_populate_record(NULL::public.sessions, p_session)
    RETURNING * INTO created_session;

    INSERT INTO public.session_participants (session_id, user_id, slot_number)
    VALUES (created_session.id, created_session.host_id, 1);

    RETURN created_session;
END;
$$;

REVOKE ALL ON FUNCTION public.create_session_with_host(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_session_with_host(jsonb) TO service_role;
