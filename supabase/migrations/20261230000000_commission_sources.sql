-- =============================================================================================
--  Commissions you add yourself (people who message on TikTok, in person, …)
--  Run once: Supabase Dashboard → SQL Editor → paste this file → Run. Safe to re-run.
-- =============================================================================================

-- Where the request came from: 'website' for the Purchase page form, otherwise what you pick.
alter table public.commissions add column if not exists source text not null default 'website';
-- How to reach them when it isn't email, e.g. a TikTok @handle or a phone number.
alter table public.commissions add column if not exists contact text;

-- People who message on TikTok may not give an email address.
alter table public.commissions alter column email drop not null;
alter table public.commissions drop constraint if exists commissions_email_check;
alter table public.commissions add constraint commissions_email_check
  check (email is null or char_length(email) between 3 and 200);
