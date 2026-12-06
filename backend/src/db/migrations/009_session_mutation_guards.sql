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
        min_credit_score, team_format, estimated_cost_total
    )
    SELECT host_id, title, activity_type, session_category, session_mode, venue_id,
           custom_location, start_time, duration_minutes, max_slots,
           min_credit_score, team_format, estimated_cost_total
    FROM jsonb_populate_record(NULL::public.sessions, p_session)
    RETURNING * INTO created_session;

    INSERT INTO public.session_participants (session_id, user_id, slot_number)
    VALUES (created_session.id, created_session.host_id, 1);

    RETURN created_session;
END;
$$;

REVOKE ALL ON FUNCTION public.create_session_with_host(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_session_with_host(jsonb) TO service_role;

ALTER FUNCTION public.join_session_atomic(uuid, uuid) SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION public.join_session_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_session_atomic(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.leave_session_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_session_atomic(uuid, uuid, text) TO service_role;
