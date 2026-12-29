-- =============================================================================================
--  Watermarked close-ups
--  Run once: Supabase Dashboard → SQL Editor → paste this file → Run. Safe to re-run.
--
--  image_path    clean copy hung in the gallery (long edge 1400px)
--  closeup_path  the same painting with the "HH Fine Art" watermark (long edge 2560px), shown
--                after a visitor clicks a painting
-- =============================================================================================

alter table public.artworks add column if not exists closeup_path text;
