-- Migration 007: Private 'receipts' Storage Bucket & Session Payment Receipts Table
-- Aman dijalankan berulang (idempoten).

-- 1. Private Storage Bucket for payment transfer receipts
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  FALSE,
  5242880, -- 5 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path format: <session_id>/<user_id>/receipt_*.jpg
DROP POLICY IF EXISTS "Receipts Owner Or Host Select" ON storage.objects;
CREATE POLICY "Receipts Owner Or Host Select"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (
    (storage.foldername(name))[2] = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id::text = (storage.foldername(name))[1]
        AND s.host_id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "Receipts Owner Insert" ON storage.objects;
CREATE POLICY "Receipts Owner Insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

DROP POLICY IF EXISTS "Receipts Owner Update" ON storage.objects;
CREATE POLICY "Receipts Owner Update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[2] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

DROP POLICY IF EXISTS "Receipts Owner Delete" ON storage.objects;
CREATE POLICY "Receipts Owner Delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

-- 2. Payment receipts & OCR verification metadata table
CREATE TABLE IF NOT EXISTS public.session_payment_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receipt_path TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDING_HOST'
    CHECK (payment_status IN ('UNPAID', 'PENDING_HOST', 'VERIFIED', 'REJECTED')),
  ocr_valid BOOLEAN NOT NULL DEFAULT FALSE,
  ocr_confidence NUMERIC(4, 2) NOT NULL DEFAULT 0,
  bank_detected TEXT,
  detected_amount INTEGER,
  expected_amount INTEGER,
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_session_payment_receipts_session_id
  ON public.session_payment_receipts(session_id);

ALTER TABLE public.session_payment_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session participants can read session payment statuses" ON public.session_payment_receipts;
CREATE POLICY "Session participants can read session payment statuses"
ON public.session_payment_receipts FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_payment_receipts.session_id
      AND s.host_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = session_payment_receipts.session_id
      AND sp.user_id = auth.uid()
      AND sp.attendance_status != 'CANCELLED'
  )
);

DROP POLICY IF EXISTS "Participants can upsert own receipt" ON public.session_payment_receipts;
CREATE POLICY "Participants can upsert own receipt"
ON public.session_payment_receipts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner or host can update receipt" ON public.session_payment_receipts;
CREATE POLICY "Owner or host can update receipt"
ON public.session_payment_receipts FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_payment_receipts.session_id
      AND s.host_id = auth.uid()
  )
);
