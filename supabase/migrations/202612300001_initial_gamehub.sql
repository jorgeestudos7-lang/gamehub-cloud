-- GameHub Cloud initial schema

create extension if not exists pgcrypto;

create type public.host_status as enum ('offline', 'ready', 'busy', 'maintenance');
create type public.session_status as enum ('queued', 'provisioning', 'active', 'stopping', 'completed', 'failed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text,
  enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.hosts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status public.host_status not null default 'offline',
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  game_id uuid not null references public.games(id) on delete restrict,
  host_id uuid references public.hosts(id) on delete set null,
  status public.session_status not null default 'queued',
  queue_position bigint,
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  failure_reason text
);

-- Only one session may occupy the gaming host at a time.
create unique index one_occupied_game_session
  on public.game_sessions ((true))
  where status in ('provisioning', 'active', 'stopping');

create index game_sessions_user_requested_idx
  on public.game_sessions (user_id, requested_at desc);

create index game_sessions_queue_idx
  on public.game_sessions (requested_at)
  where status = 'queued';

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.hosts enable row level security;
alter table public.game_sessions enable row level security;

create policy "profile_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profile_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "games_read_enabled" on public.games
  for select to authenticated
  using (enabled = true);

create policy "sessions_read_own" on public.game_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- Host records and session state transitions remain server-controlled.
-- No browser-facing policy or arbitrary command interface is created here.
