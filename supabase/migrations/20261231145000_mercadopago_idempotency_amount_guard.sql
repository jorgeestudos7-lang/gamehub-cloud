create or replace function public.create_mercadopago_credit_order(p_amount_cents integer, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_existing_amount integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_amount_cents not in (2000, 5000, 10000, 20000) then raise exception 'Invalid credit package'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 100 then raise exception 'Invalid idempotency key'; end if;

  insert into public.credit_orders(user_id, amount_cents, credits_cents, provider, idempotency_key)
  values (v_user_id, p_amount_cents, p_amount_cents, 'mercadopago', p_idempotency_key)
  on conflict (user_id, idempotency_key) where idempotency_key is not null
  do update set idempotency_key = excluded.idempotency_key
  returning id into v_order_id;

  select amount_cents into v_existing_amount from public.credit_orders where id = v_order_id;
  if v_existing_amount <> p_amount_cents then
    raise exception 'Idempotency key was already used for a different amount';
  end if;
  return v_order_id;
end;
$function$;