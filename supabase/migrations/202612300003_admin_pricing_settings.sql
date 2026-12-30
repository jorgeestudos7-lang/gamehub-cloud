create table if not exists public.platform_settings (
  id boolean primary key default true check (id = true),
  hourly_rate_cents integer null check (hourly_rate_cents is null or hourly_rate_cents >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null
);

alter table public.platform_settings enable row level security;

drop policy if exists platform_settings_admin_select on public.platform_settings;
create policy platform_settings_admin_select
  on public.platform_settings for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists platform_settings_admin_insert on public.platform_settings;
create policy platform_settings_admin_insert
  on public.platform_settings for insert to authenticated
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists platform_settings_admin_update on public.platform_settings;
create policy platform_settings_admin_update
  on public.platform_settings for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

grant select, insert, update on public.platform_settings to authenticated;

insert into public.platform_settings (id, hourly_rate_cents, currency)
values (true, null, 'BRL')
on conflict (id) do nothing;
