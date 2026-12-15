-- ============================================================
-- YUAN SHOP — "notify me when the gate opens" sign-ups from the off-season page.
-- Run once in Supabase (SQL editor). Safe to re-run.
-- Only the server (service_role) touches this table; RLS on, no policies.
-- ============================================================
create table if not exists shop_notify (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  name         text not null,
  phone        text,                 -- +60… (optional if wa_id given)
  wa_id        text,                 -- WhatsApp username / ID (optional if phone given)
  notified_at  timestamptz,          -- set when the owner has messaged them
  constraint shop_notify_contact check (phone is not null or wa_id is not null)
);
create unique index if not exists shop_notify_phone on shop_notify (phone) where phone is not null;
create unique index if not exists shop_notify_wa on shop_notify (lower(wa_id)) where wa_id is not null;
alter table shop_notify enable row level security;
revoke all on shop_notify from anon, authenticated;

-- Optional email (added later)
alter table shop_notify add column if not exists email text;
create unique index if not exists shop_notify_email on shop_notify (lower(email)) where email is not null;
