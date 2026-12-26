-- =============================================================================================
--  Print orders and invoices
--  The website's server writes orders with the Supabase secret key (SUPABASE_SECRET_KEY), so
--  there is deliberately no insert policy: nobody can add or read orders with the public key.
--  Admins read them (and download invoices) from the dashboard. Safe to run more than once.
-- =============================================================================================

create table if not exists public.orders (
  id                      uuid primary key default gen_random_uuid(),
  status                  text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),

  customer_name           text not null check (char_length(customer_name) between 1 and 100),
  email                   text not null check (char_length(email) between 3 and 200),
  phone                   text check (phone is null or char_length(phone) <= 30),
  address_line1           text not null check (char_length(address_line1) <= 120),
  address_line2           text check (address_line2 is null or char_length(address_line2) <= 120),
  city                    text not null check (char_length(city) <= 80),
  postcode                text not null check (char_length(postcode) <= 12),
  country                 text not null default 'GB',

  -- [{ artwork_id, slug, title, size_id, size_label, paper_name, paper_mm, quantity, unit_price, amount }]
  items                   jsonb not null,
  subtotal                integer not null check (subtotal >= 0),
  delivery                integer not null check (delivery >= 0),
  total                   integer not null check (total >= 0),
  currency                text not null default 'gbp',

  stripe_session_id       text unique,
  stripe_payment_intent   text,
  invoice_number          text unique,
  paid_at                 timestamptz,
  invoice_path            text,
  -- Sending the invoice email: claimed by one request at a time, then marked sent.
  email_claimed_at        timestamptz,
  email_sent_at           timestamptz,
  email_error             text,

  -- 'shop' for website orders; 'manual' for orders recorded by hand in the dashboard
  source                  text not null default 'shop' check (source in ('shop', 'manual')),
  payment_method          text,
  notes                   text,

  ip_hash                 text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);
create index if not exists orders_ip_hash_idx on public.orders (ip_hash, created_at desc);
create index if not exists orders_email_idx on public.orders (lower(email));

-- Columns added after the first version of this file (no-ops on a fresh install).
alter table public.orders add column if not exists source text not null default 'shop';
alter table public.orders add column if not exists payment_method text;
alter table public.orders add column if not exists notes text;
-- Past orders recorded by hand may have no address (the website itself always asks for one).
alter table public.orders drop constraint if exists orders_address_line1_check;
alter table public.orders add constraint orders_address_line1_check check (char_length(address_line1) <= 120);
alter table public.orders drop constraint if exists orders_city_check;
alter table public.orders add constraint orders_city_check check (char_length(city) <= 80);
alter table public.orders drop constraint if exists orders_postcode_check;
alter table public.orders add constraint orders_postcode_check check (char_length(postcode) <= 12);

alter table public.orders enable row level security;

drop policy if exists "Admins read orders" on public.orders;
create policy "Admins read orders" on public.orders
  for select to authenticated
  using ((select public.is_admin()));

create or replace function public.touch_order() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_order();

-- Invoice numbers: HH-YYYYMMDD-0013, HH-YYYYMMDD-0014, … one running sequence that never
-- repeats or resets. It starts at 13 (earlier invoices were numbered by hand).
create sequence if not exists public.invoice_number_seq start 13;
select setval('public.invoice_number_seq', 12, true)
  where (select case when is_called then last_value + 1 else last_value end from public.invoice_number_seq) < 13;

-- Marks an order paid and gives it the next invoice number, exactly once. Calling it again
-- (for example when Stripe retries its webhook) returns the same order unchanged.
create or replace function public.mark_order_paid(p_order uuid, p_session text, p_payment_intent text)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'order % not found', p_order;
  end if;
  if o.invoice_number is null then
    update public.orders
       set status = 'paid',
           paid_at = coalesce(paid_at, now()),
           stripe_session_id = coalesce(stripe_session_id, p_session),
           stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent),
           invoice_number = 'HH-' || to_char(now() at time zone 'Europe/London', 'YYYYMMDD') || '-'
                            || lpad(nextval('public.invoice_number_seq')::text, 4, '0')
     where id = p_order
     returning * into o;
  end if;
  return o;
end;
$$;

revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;

-- Claims the job of emailing an order's invoice. Only one caller gets the row back: the
-- update locks the row, so a second caller at the same moment finds it already claimed.
-- A claim older than p_stale_minutes is treated as abandoned (that attempt crashed) and can
-- be taken over. p_resend allows sending again after a successful send (dashboard only).
create or replace function public.claim_invoice_email(p_order uuid, p_resend boolean default false, p_stale_minutes integer default 5)
returns setof public.orders
language sql
security definer
set search_path = public
as $$
  update public.orders
     set email_claimed_at = now(),
         email_error = null
   where id = p_order
     and status = 'paid'
     and invoice_number is not null
     and (email_claimed_at is null or email_claimed_at < now() - make_interval(mins => p_stale_minutes))
     and (p_resend or email_sent_at is null)
  returning *;
$$;

revoke all on function public.claim_invoice_email(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.claim_invoice_email(uuid, boolean, integer) to service_role;

-- Invoice PDFs: private, admins can download.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins read invoices" on storage.objects;
create policy "Admins read invoices" on storage.objects
  for select to authenticated
  using (bucket_id = 'invoices' and (select public.is_admin()));
