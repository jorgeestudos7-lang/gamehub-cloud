create extension if not exists pgcrypto;

create table if not exists public.host_agent_credentials (
  host_id uuid primary key references public.hosts(id) on delete cascade,
  token_hash text not null unique,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create table if not exists public.host_agent_commands (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.hosts(id) on delete cascade,
  command text not null check (command in ('ping','stop_session')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','delivered','completed','failed')),
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  completed_at timestamptz,
  result text
);
create index if not exists host_agent_commands_pending_idx on public.host_agent_commands(host_id,created_at) where status='pending';
alter table public.host_agent_credentials enable row level security;
alter table public.host_agent_commands enable row level security;
revoke all on public.host_agent_credentials, public.host_agent_commands from anon, authenticated;
