begin;

alter table public.credit_orders
  drop constraint if exists credit_orders_provider_check,
  add constraint credit_orders_provider_check check (provider in ('abacatepay','rivoopay')),
  alter column provider set default 'rivoopay';

alter table public.payment_webhook_events
  add column if not exists provider text not null default 'abacatepay';

alter table public.payment_webhook_events
  drop constraint if exists payment_webhook_events_pkey,
  add constraint payment_webhook_events_pkey primary key (provider, event_id);

create table if not exists private.rivoopay_webhook_config (
  id boolean primary key default true check (id = true),
  secret_hash text not null,
  updated_at timestamptz not null default now()
);

revoke all on table private.rivoopay_webhook_config from public, anon, authenticated;

create or replace function public.process_rivoopay_webhook(
  p_webhook_secret text,
  p_event_id text,
  p_event_type text,
  p_provider_payment_id text,
  p_amount_cents integer,
  p_external_id uuid,
  p_is_test boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.credit_orders%rowtype;
  v_new_balance bigint;
  v_expected_hash text;
begin
  if coalesce(p_is_test, false) then
    raise exception 'Test-mode payments cannot credit player wallets';
  end if;

  select secret_hash into v_expected_hash
  from private.rivoopay_webhook_config where id = true;

  if v_expected_hash is null
     or encode(extensions.digest(coalesce(p_webhook_secret, ''), 'sha256'), 'hex') <> v_expected_hash then
    raise exception 'Invalid RivooPay webhook secret';
  end if;

  if p_event_id is null or length(p_event_id) < 1 then
    raise exception 'Missing webhook event id';
  end if;

  if p_event_type <> 'charge.paid' then
    return true;
  end if;

  if p_provider_payment_id is null or length(p_provider_payment_id) < 1
     or p_amount_cents is null or p_external_id is null then
    raise exception 'Incomplete RivooPay payment event';
  end if;

  insert into public.payment_webhook_events(provider, event_id)
  values ('rivoopay', p_event_id)
  on conflict (provider, event_id) do nothing;

  if not found then
    return true;
  end if;

  select * into v_order
  from public.credit_orders
  where provider = 'rivoopay'
    and provider_payment_id = p_provider_payment_id
    and id = p_external_id
  for update;

  if not found then
    raise exception 'RivooPay credit order not found';
  end if;

  if v_order.amount_cents <> p_amount_cents then
    raise exception 'RivooPay payment amount mismatch';
  end if;

  if v_order.status = 'paid' then
    return true;
  end if;

  if v_order.status <> 'pending' then
    raise exception 'Credit order is not pending';
  end if;

  update public.credit_orders
  set status = 'paid', paid_at = now(), updated_at = now()
  where id = v_order.id;

  update public.profiles
  set wallet_balance_cents = wallet_balance_cents + v_order.credits_cents,
      updated_at = now()
  where id = v_order.user_id
  returning wallet_balance_cents into v_new_balance;

  if not found then
    raise exception 'Player profile not found';
  end if;

  insert into public.credit_transactions(
    user_id, transaction_type, amount_cents, balance_after_cents,
    description, payment_order_id
  )
  values (
    v_order.user_id, 'topup', v_order.credits_cents, v_new_balance,
    'Compra de créditos via RivooPay', v_order.id
  );

  return true;
end;
$function$;

revoke execute on function public.process_rivoopay_webhook(text,text,text,text,integer,uuid,boolean) from public, authenticated;
grant execute on function public.process_rivoopay_webhook(text,text,text,text,integer,uuid,boolean) to anon;

commit;
