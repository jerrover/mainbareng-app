-- ==============================================================================
-- Migration: 006_venues_coordinates.sql
-- Add latitude & longitude to public.venues for distance sorting & nearby filter
-- ==============================================================================

ALTER TABLE public.venues
    ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

-- Backfill coordinates for seeded Tangerang / Tangsel venues
UPDATE public.venues SET latitude = -6.2636, longitude = 106.6634
WHERE name = 'GOR Candra Wijaya International Badminton Centre' AND latitude IS NULL;

UPDATE public.venues SET latitude = -6.2414, longitude = 106.6285
WHERE name = 'Lapangan Cakra Futsal Gading Serpong' AND latitude IS NULL;

UPDATE public.venues SET latitude = -6.3189, longitude = 106.6347
WHERE name = 'King Kong Arena Mini Soccer' AND latitude IS NULL;

UPDATE public.venues SET latitude = -6.2248, longitude = 106.6524
WHERE name = 'The Hawk Basketball Stadium' AND latitude IS NULL;

UPDATE public.venues SET latitude = -6.2485, longitude = 106.6520
WHERE name = 'Kick Off Futsal & Badminton Center' AND latitude IS NULL;
