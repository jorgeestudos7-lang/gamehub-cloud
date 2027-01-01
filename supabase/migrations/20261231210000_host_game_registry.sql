-- A host can only expose a game to players after the executable has been linked and validated locally.
create table if not exists public.host_games (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.hosts(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  enabled boolean not null default false,
  executable_name text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (host_id, game_id),
  constraint host_games_executable_name_safe_check
    check (executable_name is null or (length(executable_name) between 1 and 200 and executable_name !~ '[/\\\\]'))
);

alter table public.host_games enable row level security;
revoke all on public.host_games from public, anon, authenticated;
grant all on public.host_games to service_role;
create index if not exists host_games_game_enabled_idx
  on public.host_games (game_id, enabled);
