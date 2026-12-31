-- WebRTC signaling for the Windows 10 host-to-browser streaming MVP.
alter table public.host_agent_commands drop constraint if exists host_agent_commands_command_check;
alter table public.host_agent_commands
  add constraint host_agent_commands_command_check
  check (command in ('ping','stop_session','start_stream'));

create table if not exists public.game_session_signals (
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  sender text not null check (sender in ('player','host')),
  signal_type text not null check (signal_type in ('offer','answer')),
  sdp text not null check (length(sdp) between 1 and 250000),
  created_at timestamptz not null default now(),
  primary key (session_id,sender)
);
alter table public.game_session_signals enable row level security;
revoke all on public.game_session_signals from anon, authenticated;
