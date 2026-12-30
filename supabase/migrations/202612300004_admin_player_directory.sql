-- Admin visibility for player accounts. Privileged roles remain controlled by Supabase Auth app_metadata.
alter table public.profiles
  add column if not exists email text,
  add column if not exists is_admin boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists profiles_created_at_idx on public.profiles (created_at desc);
create index if not exists profiles_email_idx on public.profiles (lower(email));

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
create or replace function private.sync_gamehub_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.pg_trigger_depth() < 1 then
    raise exception 'Profile synchronization must run from the auth.users trigger.';
  end if;

  insert into public.profiles (id, email, display_name, is_admin, created_at, updated_at)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', '')),
    coalesce(new.raw_app_meta_data ->> 'role' = 'admin', false),
    coalesce(new.created_at, now()),
    now()
  )
  on conflict (id) do update set
    email = excluded.email,
    display_name = coalesce(excluded.display_name, public.profiles.display_name),
    is_admin = excluded.is_admin,
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_gamehub_profile on auth.users;
create trigger on_auth_user_gamehub_profile
  after insert or update of email, raw_user_meta_data, raw_app_meta_data
  on auth.users
  for each row execute function private.sync_gamehub_profile();

revoke all on function private.sync_gamehub_profile() from public, anon, authenticated;
grant execute on function private.sync_gamehub_profile() to supabase_auth_admin;

insert into public.profiles (id, email, display_name, is_admin, created_at, updated_at)
select
  u.id,
  u.email,
  coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), nullif(u.raw_user_meta_data ->> 'name', '')),
  coalesce(u.raw_app_meta_data ->> 'role' = 'admin', false),
  u.created_at,
  now()
from auth.users u
on conflict (id) do update set
  email = excluded.email,
  display_name = coalesce(excluded.display_name, public.profiles.display_name),
  is_admin = excluded.is_admin,
  updated_at = now();

drop policy if exists profiles_admin_select on public.profiles;
create policy profiles_admin_select on public.profiles
  for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

grant select on public.profiles to authenticated;
