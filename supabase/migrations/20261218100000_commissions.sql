-- =============================================================================================
--  Commission requests
--  Visitors send these from the Purchase page. The website's server writes them using the
--  Supabase secret key (SUPABASE_SECRET_KEY), so there is deliberately no insert policy:
--  nobody can add, read or change requests with the public key. Admins read and update them
--  from the dashboard. Safe to run more than once.
-- =============================================================================================

create table if not exists public.commissions (
  id           uuid primary key default gen_random_uuid(),
  ref          text not null unique,
  name         text not null check (char_length(name) between 1 and 100),
  email        text not null check (char_length(email) between 3 and 200),
  message      text not null check (char_length(message) between 1 and 4000),
  photo_paths  text[] not null default '{}',
  status       text not null default 'new'
                 check (status in ('new', 'replied', 'in-progress', 'done', 'declined')),
  notes        text,
  email_sent   boolean not null default false,
  ip_hash      text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists commissions_created_at_idx on public.commissions (created_at desc);
create index if not exists commissions_ip_hash_idx on public.commissions (ip_hash, created_at desc);

alter table public.commissions enable row level security;

drop policy if exists "Admins read commissions" on public.commissions;
create policy "Admins read commissions" on public.commissions
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins update commissions" on public.commissions;
create policy "Admins update commissions" on public.commissions
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins delete commissions" on public.commissions;
create policy "Admins delete commissions" on public.commissions
  for delete to authenticated
  using ((select public.is_admin()));

create or replace function public.touch_commission() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists commissions_touch on public.commissions;
create trigger commissions_touch before update on public.commissions
  for each row execute function public.touch_commission();

-- Reference photos sent with a request: private, admins only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('commission-photos', 'commission-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins read commission photos" on storage.objects;
create policy "Admins read commission photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'commission-photos' and (select public.is_admin()));

drop policy if exists "Admins delete commission photos" on storage.objects;
create policy "Admins delete commission photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'commission-photos' and (select public.is_admin()));
