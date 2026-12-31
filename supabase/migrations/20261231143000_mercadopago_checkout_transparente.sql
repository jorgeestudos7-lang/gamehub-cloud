alter table public.credit_orders
  add column if not exists idempotency_key text,
  add column if not exists payment_method text,
  add column if not exists status_detail text;

alter table public.credit_orders drop constraint if exists credit_orders_provider_check;
alter table public.credit_orders add constraint credit_orders_provider_check
  check (provider = any (array['abacatepay'::text, 'rivoopay'::text, 'mercadopago'::text]));

create unique index if not exists credit_orders_user_idempotency_key_uidx
  on public.credit_orders(user_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.create_mercadopago_credit_order(p_amount_cents integer, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid := auth.uid(); v_order_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_amount_cents not in (2000, 5000, 10000, 20000) then raise exception 'Invalid credit package'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 100 then raise exception 'Invalid idempotency key'; end if;
  insert into public.credit_orders(user_id, amount_cents, credits_cents, provider, idempotency_key)
  values (v_user_id, p_amount_cents, p_amount_cents, 'mercadopago', p_idempotency_key)
  on conflict (user_id, idempotency_key) where idempotency_key is not null
  do update set idempotency_key = excluded.idempotency_key
  returning id into v_order_id;
  return v_order_id;
end;
$function$;
revoke all on function public.create_mercadopago_credit_order(integer, text) from public, anon;
grant execute on function public.create_mercadopago_credit_order(integer, text) to authenticated;

create or replace function public.attach_mercadopago_payment(
  p_order_id uuid, p_provider_payment_id text, p_payment_method text,
  p_pix_br_code text default null, p_pix_qr_base64 text default null,
  p_expires_at timestamptz default null, p_status_detail text default null
) returns void language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_provider_payment_id is null or length(p_provider_payment_id) < 5 then raise exception 'Invalid payment identifier'; end if;
  if p_payment_method not in ('pix', 'credit_card') then raise exception 'Invalid payment method'; end if;
  update public.credit_orders set provider_payment_id=p_provider_payment_id, payment_method=p_payment_method,
    pix_br_code=p_pix_br_code, pix_qr_base64=p_pix_qr_base64, expires_at=p_expires_at,
    status_detail=p_status_detail, updated_at=now()
  where id=p_order_id and user_id=v_user_id and provider='mercadopago'
    and status='pending' and provider_payment_id is null;
  if not found then raise exception 'Credit order not found or already linked'; end if;
end;
$function$;
revoke all on function public.attach_mercadopago_payment(uuid, text, text, text, text, timestamptz, text) from public, anon;
grant execute on function public.attach_mercadopago_payment(uuid, text, text, text, text, timestamptz, text) to authenticated;

create or replace function public.process_mercadopago_payment(
  p_event_id text, p_provider_payment_id text, p_external_id uuid, p_amount_cents integer,
  p_status text, p_status_detail text, p_payment_method text
) returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_order public.credit_orders%rowtype; v_new_balance bigint; v_new_status text;
begin
  if p_event_id is null or length(p_event_id) < 1 or length(p_event_id) > 255 then raise exception 'Missing or invalid event id'; end if;
  if p_provider_payment_id is null or length(p_provider_payment_id) < 1 or p_external_id is null or p_amount_cents is null or p_amount_cents < 1 then raise exception 'Incomplete Mercado Pago payment'; end if;
  insert into public.payment_webhook_events(provider, event_id) values ('mercadopago', p_event_id) on conflict (provider,event_id) do nothing;
  if not found then return true; end if;
  select * into v_order from public.credit_orders
  where provider='mercadopago' and provider_payment_id=p_provider_payment_id and id=p_external_id for update;
  if not found then
    delete from public.payment_webhook_events where provider='mercadopago' and event_id=p_event_id;
    raise exception 'Mercado Pago credit order not found';
  end if;
  if v_order.amount_cents <> p_amount_cents then raise exception 'Mercado Pago payment amount mismatch'; end if;
  if v_order.status='paid' then return true; end if;
  v_new_status := case when p_status='approved' then 'paid'
    when p_status in ('rejected','cancelled','refunded','charged_back') then 'failed' else 'pending' end;
  update public.credit_orders set status=v_new_status, status_detail=left(coalesce(p_status_detail,''),160),
    payment_method=case when p_payment_method='pix' then 'pix' when p_payment_method <> '' then 'credit_card' else payment_method end,
    paid_at=case when v_new_status='paid' then coalesce(paid_at,now()) else paid_at end, updated_at=now()
  where id=v_order.id;
  if v_new_status='paid' then
    update public.profiles set wallet_balance_cents=wallet_balance_cents+v_order.credits_cents, updated_at=now()
    where id=v_order.user_id returning wallet_balance_cents into v_new_balance;
    if not found then raise exception 'Player profile not found'; end if;
    insert into public.credit_transactions(user_id,transaction_type,amount_cents,balance_after_cents,description,payment_order_id)
    values (v_order.user_id,'topup',v_order.credits_cents,v_new_balance,'Compra de créditos via Mercado Pago',v_order.id);
  end if;
  return true;
end;
$function$;
revoke all on function public.process_mercadopago_payment(text,text,uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.process_mercadopago_payment(text,text,uuid,integer,text,text,text) to service_role;
