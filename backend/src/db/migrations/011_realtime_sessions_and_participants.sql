-- ==============================================================================
-- Migration: 010_realtime_sessions_and_participants.sql
-- Enable Supabase Realtime postgres_changes on sessions & session_participants
-- so Explore / MySessions / Lobby reflect joins, leaves, and edits immediately.
-- ==============================================================================

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sessions;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_participants;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
