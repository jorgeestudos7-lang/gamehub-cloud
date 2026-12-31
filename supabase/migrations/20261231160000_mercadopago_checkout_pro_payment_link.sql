-- Checkout Pro creates a preference before a provider payment ID exists.
-- Allow the first verified payment/webhook to attach that ID atomically to its order.
create or replace function public.process_mercadopago_payment(
  p_event_id text, p_provider_payment_id text, p_external_id uuid, p_amount_cents integer,
  p_status text, p_status_detail text, p_payment_method text
) returns boolean
language plpgsql security definer set search_path = ''
as $function$
declare
  v_order public.credit_orders%rowtype;
  v_new_balance bigint;
  v_new_status text;
begin
  if p_event_id is null or length(p_event_id) < 1 or length(p_event_id) > 255 then
    raise exception 'Missing or invalid event id';
  end if;
  if p_provider_payment_id is null or length(p_provider_payment_id) < 1 or p_external_id is null
     or p_amount_cents is null or p_amount_cents < 1 then
    raise exception 'Incomplete Mercado Pago payment';
  end if;

  insert into public.payment_webhook_events(provider, event_id)
  values ('mercadopago', p_event_id)
  on conflict (provider,event_id) do nothing;
  if not found then return true; end if;

  select * into v_order
  from public.credit_orders
  where provider = 'mercadopago'
    and id = p_external_id
    and (provider_payment_id is null or provider_payment_id = p_provider_payment_id)
  for update;

  if not found then
    delete from public.payment_webhook_events
    where provider = 'mercadopago' and event_id = p_event_id;
    raise exception 'Mercado Pago credit order not found or payment already linked';
  end if;

  if v_order.amount_cents <> p_amount_cents then
    delete from public.payment_webhook_events
    where provider = 'mercadopago' and event_id = p_event_id;
    raise exception 'Mercado Pago payment amount mismatch';
  end if;

  if v_order.status = 'paid' then
    update public.credit_orders
      set provider_payment_id = coalesce(provider_payment_id, p_provider_payment_id),
          updated_at = now()
    where id = v_order.id;
    return true;
  end if;

  v_new_status := case
    when p_status = 'approved' then 'paid'
    when p_status in ('rejected','cancelled','refunded','charged_back') then 'failed'
    else 'pending'
  end;

  update public.credit_orders
  set provider_payment_id = coalesce(provider_payment_id, p_provider_payment_id),
      status = v_new_status,
      status_detail = left(coalesce(p_status_detail,''),160),
      payment_method = case
        when p_payment_method = 'pix' then 'pix'
        when p_payment_method <> '' then 'credit_card'
        else payment_method
      end,
      paid_at = case when v_new_status = 'paid' then coalesce(paid_at,now()) else paid_at end,
      updated_at = now()
  where id = v_order.id;

  if v_new_status = 'paid' then
    update public.profiles
    set wallet_balance_cents = wallet_balance_cents + v_order.credits_cents,
        updated_at = now()
    where id = v_order.user_id
    returning wallet_balance_cents into v_new_balance;
    if not found then raise exception 'Player profile not found'; end if;

    insert into public.credit_transactions(user_id,transaction_type,amount_cents,balance_after_cents,description,payment_order_id)
    values (v_order.user_id,'topup',v_order.credits_cents,v_new_balance,'Compra de créditos via Mercado Pago',v_order.id);
  end if;
  return true;
end;
$function$;

revoke all on function public.process_mercadopago_payment(text,text,uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.process_mercadopago_payment(text,text,uuid,integer,text,text,text) to service_role;
