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
    pix_br_code=coalesce(p_pix_br_code,pix_br_code), pix_qr_base64=coalesce(p_pix_qr_base64,pix_qr_base64),
    expires_at=coalesce(p_expires_at,expires_at), status_detail=p_status_detail, updated_at=now()
  where id=p_order_id and user_id=v_user_id and provider='mercadopago'
    and status in ('pending','paid') and (provider_payment_id is null or provider_payment_id=p_provider_payment_id);
  if not found then raise exception 'Credit order not found or already linked'; end if;
end;
$function$;