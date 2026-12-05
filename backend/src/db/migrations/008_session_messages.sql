-- ==============================================================================
-- Migration: 008_session_messages.sql
-- Session Chat Room (scoped per active session, Realtime-enabled)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.session_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    message TEXT NOT NULL CHECK (char_length(trim(message)) > 0 AND char_length(message) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_messages_session_created
    ON public.session_messages(session_id, created_at DESC);

ALTER TABLE public.session_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session participants can view session messages" ON public.session_messages;
CREATE POLICY "Session participants can view session messages"
    ON public.session_messages FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.sessions s
            WHERE s.id = session_messages.session_id
              AND s.host_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.session_participants sp
            WHERE sp.session_id = session_messages.session_id
              AND sp.user_id = auth.uid()
              AND sp.attendance_status != 'CANCELLED'
        )
    );

DROP POLICY IF EXISTS "Active participants can send session messages" ON public.session_messages;
CREATE POLICY "Active participants can send session messages"
    ON public.session_messages FOR INSERT
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.sessions s
            WHERE s.id = session_messages.session_id
              AND s.status NOT IN ('COMPLETED', 'CANCELLED')
              AND (
                  s.host_id = auth.uid()
                  OR EXISTS (
                      SELECT 1 FROM public.session_participants sp
                      WHERE sp.session_id = s.id
                        AND sp.user_id = auth.uid()
                        AND sp.attendance_status != 'CANCELLED'
                  )
              )
        )
    );

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_messages;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
