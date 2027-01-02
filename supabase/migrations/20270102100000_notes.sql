-- =============================================================================================
--  Notes: the private notebook in the dashboard
--  Run once: Supabase Dashboard → SQL Editor → paste this file → Run. Safe to re-run.
--
--  body      the note's contents, as saved by the editor (null while it is empty)
--  revision  changes with every save, so edits made on two devices never overwrite each other
--  Only admins can read or write notes. Visitors to the website can't see them at all.
-- =============================================================================================

create table if not exists public.notes (
  id          uuid primary key,
  title       text not null default '' check (char_length(title) <= 200),
  body        jsonb check (body is null or (jsonb_typeof(body) = 'object' and length(body::text) <= 1000000)),
  pinned      boolean not null default false,
  revision    uuid not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.notes enable row level security;
revoke all on public.notes from anon;
grant select, insert, update, delete on public.notes to authenticated;

drop policy if exists "Admins manage notes" on public.notes;
create policy "Admins manage notes" on public.notes
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Let the website see the new table straight away.
notify pgrst, 'reload schema';
