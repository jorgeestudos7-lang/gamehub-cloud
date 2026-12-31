create or replace function public.configure_rivoopay_webhook(p_webhook_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') <> 'admin' then
    raise exception 'Administrator role required';
  end if;
  if p_webhook_secret is null or length(p_webhook_secret) < 20 then
    raise exception 'Invalid RivooPay webhook secret';
  end if;
  insert into private.rivoopay_webhook_config(id, secret_hash, updated_at)
  values (true, encode(extensions.digest(p_webhook_secret, 'sha256'), 'hex'), now())
  on conflict (id) do update
    set secret_hash = excluded.secret_hash, updated_at = now();
end;
$function$;

revoke all on function public.configure_rivoopay_webhook(text) from public, anon;
grant execute on function public.configure_rivoopay_webhook(text) to authenticated;
