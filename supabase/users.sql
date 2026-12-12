-- ============================================================
-- Yuan · personal logins, roles and the "who changed what" history.
-- Safe to run more than once (everything is IF NOT EXISTS).
-- Run it once in Supabase → SQL Editor.
-- ============================================================

-- One row per person who can log in to the app.
create table if not exists app_users (
  id               bigserial primary key,
  username         text not null unique,          -- what they type to log in (lowercase)
  display_name     text not null,                 -- what the app calls them
  role             text not null default 'staff' check (role in ('owner', 'staff')),
  extra_tabs       text[] not null default '{}',  -- per-person: tabs added on top of the role
  removed_tabs     text[] not null default '{}',  -- per-person: tabs taken away from the role
  password_hash    text,                          -- scrypt hash; NULL until they set it
  active           boolean not null default true, -- false = switched off (can't log in)
  setup_token_hash text,                          -- sha256 of the one-time set-password link
  setup_expires_at timestamptz,
  session_version  integer not null default 1,    -- bump to log someone out everywhere
  failed_logins    integer not null default 0,
  locked_until     timestamptz,
  telegram_user_id bigint,                        -- Stage 2: linked Telegram account
  last_seen_at     timestamptz,
  created_at       timestamptz not null default now()
);

-- Every change a person makes in the app, newest first in the Admin tab.
create table if not exists activity_log (
  id         bigserial primary key,
  user_id    bigint references app_users(id) on delete set null,
  username   text,                                -- kept even if the user is later removed
  action     text not null,                       -- e.g. 'customer.add', 'task.done', 'user.switch_off'
  summary    text not null,                       -- plain English, e.g. 'Added customer Jiha'
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists activity_log_created_idx on activity_log (created_at desc);
create index if not exists activity_log_user_idx on activity_log (user_id, created_at desc);

-- Locked to the server: only the service_role key (used by the app's server code)
-- can read or write these. The public/anon key gets nothing.
alter table app_users    enable row level security;
alter table activity_log enable row level security;
