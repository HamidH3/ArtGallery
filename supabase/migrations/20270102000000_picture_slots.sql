-- =============================================================================================
--  Several pictures in one frame
--  Run once: Supabase Dashboard → SQL Editor → paste this file → Run. Safe to re-run.
--
--  extra_images  more pictures that take turns with the main one in the same frame, in order
--  hover_image   the "show when hovered" picture, or null
--  Each picture holds its own files, size and colours (see ArtworkPicture in src/lib/types.ts).
-- =============================================================================================

alter table public.artworks add column if not exists extra_images jsonb not null default '[]'::jsonb;
alter table public.artworks add column if not exists hover_image jsonb;

alter table public.artworks drop constraint if exists artworks_extra_images_check;
alter table public.artworks add constraint artworks_extra_images_check check (jsonb_typeof(extra_images) = 'array');

alter table public.artworks drop constraint if exists artworks_hover_image_check;
alter table public.artworks add constraint artworks_hover_image_check check (hover_image is null or jsonb_typeof(hover_image) = 'object');

-- Let the website see the new columns straight away.
notify pgrst, 'reload schema';
