-- Player wallet, credit purchases and auditable payment ledger.
alter table public.profiles
  add column if not exists wallet_balance_cents bigint not null default 0 check (wallet_balance_cents >= 0);

update public.profiles p
set display_name = coalesce(
  nullif(p.display_name, ''),
  nullif(u.raw_user_meta_data ->> 'display_name', ''),
  nullif(u.raw_user_meta_data ->> 'full_name', ''),
  nullif(u.raw_user_meta_data ->> 'name', '')
)
from auth.users u
where u.id = p.id and (p.display_name is null or p.display_name = '');

create table if not exists public.credit_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  amount_cents integer not null check (amount_cents in (2000, 5000, 10000, 20000)),
  credits_cents integer not null check (credits_cents = amount_cents),
  provider text not null default 'abacatepay' check (provider = 'abacatepay'),
  provider_payment_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','expired','failed')),
  pix_br_code text,
  pix_qr_base64 text,
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists credit_orders_user_created_idx on public.credit_orders(user_id, created_at desc);
create index if not exists credit_orders_status_idx on public.credit_orders(status, created_at desc);

create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  transaction_type text not null check (transaction_type in ('topup','session_charge','refund','admin_adjustment')),
  amount_cents bigint not null check (amount_cents <> 0),
  balance_after_cents bigint not null check (balance_after_cents >= 0),
  description text not null,
  payment_order_id uuid unique references public.credit_orders(id) on delete restrict,
  game_session_id uuid references public.game_sessions(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists credit_transactions_user_created_idx on public.credit_transactions(user_id, created_at desc);

alter table public.credit_orders enable row level security;
alter table public.credit_transactions enable row level security;
drop policy if exists credit_orders_read_own on public.credit_orders;
create policy credit_orders_read_own on public.credit_orders for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists credit_transactions_read_own on public.credit_transactions;
create policy credit_transactions_read_own on public.credit_transactions for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.credit_orders, public.credit_transactions to authenticated;

-- A player's browser may edit the display name, but never the wallet, role or e-mail.
revoke update on public.profiles from authenticated;
grant update (display_name, updated_at) on public.profiles to authenticated;

create or replace function public.create_credit_order(p_amount_cents integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_amount_cents not in (2000, 5000, 10000, 20000) then raise exception 'Invalid credit package'; end if;
  insert into public.credit_orders(user_id, amount_cents, credits_cents)
  values (v_user_id, p_amount_cents, p_amount_cents)
  returning id into v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.create_credit_order(integer) from public, anon;
grant execute on function public.create_credit_order(integer) to authenticated;

create or replace function public.attach_credit_order_payment(
  p_order_id uuid,
  p_provider_payment_id text,
  p_pix_br_code text,
  p_pix_qr_base64 text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_provider_payment_id is null or length(p_provider_payment_id) < 5 then raise exception 'Invalid payment identifier'; end if;
  if p_pix_br_code is null or length(p_pix_br_code) < 10 then raise exception 'Invalid Pix payload'; end if;
  update public.credit_orders
    set provider_payment_id = p_provider_payment_id,
        pix_br_code = p_pix_br_code,
        pix_qr_base64 = p_pix_qr_base64,
        expires_at = p_expires_at,
        updated_at = now()
  where id = p_order_id and user_id = v_user_id and status = 'pending'
    and provider_payment_id is null;
  if not found then raise exception 'Credit order not found or already linked'; end if;
end;
$$;
revoke all on function public.attach_credit_order_payment(uuid,text,text,text,timestamptz) from public, anon;
grant execute on function public.attach_credit_order_payment(uuid,text,text,text,timestamptz) to authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.payment_webhook_config (
  id boolean primary key default true check (id = true),
  secret_hash text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.payment_webhook_config from public, anon, authenticated;
insert into private.payment_webhook_config(id, secret_hash)
values (true, '189269a80f6e3ed3e8d35e4e9b455d0131c1c89a01e61a38f88845b24ac1b838')
on conflict (id) do update set secret_hash = excluded.secret_hash, updated_at = now();

create table if not exists public.payment_webhook_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);
alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_webhook_events from public, anon, authenticated;

create or replace function public.process_abacatepay_webhook(
  p_webhook_secret text,
  p_event_id text,
  p_event_type text,
  p_provider_payment_id text,
  p_amount_cents integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.credit_orders%rowtype;
  v_new_balance bigint;
  v_expected_hash text;
begin
  select secret_hash into v_expected_hash from private.payment_webhook_config where id = true;
  if v_expected_hash is null or encode(extensions.digest(coalesce(p_webhook_secret, ''), 'sha256'), 'hex') <> v_expected_hash then
    raise exception 'Invalid webhook secret';
  end if;
  if p_event_id is null or p_event_id = '' then raise exception 'Missing webhook event id'; end if;
  if p_event_type <> 'transparent.completed' then return true; end if;
  if p_provider_payment_id is null or p_amount_cents is null then raise exception 'Incomplete payment event'; end if;

  insert into public.payment_webhook_events(event_id) values (p_event_id)
  on conflict (event_id) do nothing;
  if not found then return true; end if;

  select * into v_order from public.credit_orders
  where provider_payment_id = p_provider_payment_id
  for update;
  if not found then raise exception 'Credit order not found for provider payment'; end if;
  if v_order.amount_cents <> p_amount_cents then raise exception 'Payment amount mismatch'; end if;
  if v_order.status = 'paid' then return true; end if;
  if v_order.status <> 'pending' then raise exception 'Credit order is not pending'; end if;

  update public.credit_orders set status = 'paid', paid_at = now(), updated_at = now()
  where id = v_order.id;
  update public.profiles
    set wallet_balance_cents = wallet_balance_cents + v_order.credits_cents,
        updated_at = now()
  where id = v_order.user_id
  returning wallet_balance_cents into v_new_balance;
  if not found then raise exception 'Player profile not found'; end if;
  insert into public.credit_transactions(user_id, transaction_type, amount_cents, balance_after_cents, description, payment_order_id)
  values (v_order.user_id, 'topup', v_order.credits_cents, v_new_balance, 'Compra de créditos via AbacatePay', v_order.id);
  return true;
end;
$$;

revoke all on function public.process_abacatepay_webhook(text,text,text,text,integer) from public, authenticated;
grant execute on function public.process_abacatepay_webhook(text,text,text,text,integer) to anon;
