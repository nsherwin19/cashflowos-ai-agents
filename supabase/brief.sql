-- ============================================================
-- Yuan · the 9:00am daily Telegram brief.
-- Run once in Supabase → SQL Editor. Safe to run more than once
-- (everything is IF NOT EXISTS). Server-only tables: RLS on, no policies.
-- ============================================================

-- 1) One row per Malaysia calendar day. The cron claims the day here first, so the
--    brief goes out AT MOST ONCE even though two schedules call it (pg_cron 01:00 UTC
--    + the Vercel backup at 01:30 UTC). The test button never writes here.
create table if not exists brief_log (
  date        date primary key,               -- Malaysia (UTC+8) calendar day
  claimed_at  timestamptz not null default now(),
  sent_at     timestamptz,
  recipients  integer not null default 0,     -- how many chats got it
  ok          boolean not null default false, -- true = every recipient got it
  sweep_at    timestamptz,                    -- when the scheduled-agent sweep ran (once a day)
  detail      jsonb not null default '{}'::jsonb  -- {"delivered": [chat ids], "total": n}
);
alter table brief_log add column if not exists sweep_at timestamptz;
alter table brief_log add column if not exists detail jsonb not null default '{}'::jsonb;

-- 2) "💬 Who to message today" log — so the same customers aren't suggested again
--    within 7 days. customer_key = 'c:<customer record id>' or 'p:<phone digits>'.
create table if not exists brief_suggestions (
  suggested_on date not null,
  customer_key text not null,
  name         text,
  created_at   timestamptz not null default now(),
  primary key (suggested_on, customer_key)
);

-- 3) Per-person "gets the 9am brief" switch. The brief goes to app_users.telegram_user_id
--    (their numeric Telegram id = their private chat id, once they've pressed Start).
alter table app_users add column if not exists brief_opt_in boolean not null default false;

alter table brief_log         enable row level security;
alter table brief_suggestions enable row level security;


-- ============================================================
-- 4) THE 9:00am SCHEDULE (Supabase pg_cron + pg_net). Optional but recommended:
--    Vercel's Hobby cron can fire any time within its hour, so pg_cron gives the
--    exact 9:00am; vercel.json keeps a 01:30 UTC backup that does nothing if
--    today's brief already went.
--
--    a) Database → Extensions: enable "pg_cron" and "pg_net" (or run the two lines).
--    b) Replace <PASTE_CRON_SECRET_HERE> with the SAME value as CRON_SECRET in Vercel.
--    c) Remove the leading "-- " from the block and run it.
-- ============================================================
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
--
-- select cron.unschedule('yuan-9am-brief')
--  where exists (select 1 from cron.job where jobname = 'yuan-9am-brief');
--
-- select cron.schedule(
--   'yuan-9am-brief',
--   '0 1 * * *',                       -- 01:00 UTC = 9:00am Malaysia, every day
--   $$
--   select net.http_get(
--     url     := 'https://cashflowos-ai-agents-phi-self.vercel.app/api/cron-daily',
--     headers := jsonb_build_object('Authorization', 'Bearer <PASTE_CRON_SECRET_HERE>'),
--     timeout_milliseconds := 60000
--   );
--   $$
-- );
--
-- ---- Check it ----
-- select * from cron.job;                                                -- is it scheduled?
-- select * from cron.job_run_details order by start_time desc limit 5;   -- did it run?
-- select id, status_code, content, created from net._http_response order by created desc limit 5;  -- what the app answered
-- select * from brief_log order by date desc limit 7;                    -- did the brief go out?
--
-- ---- Stop it ----
-- select cron.unschedule('yuan-9am-brief');
