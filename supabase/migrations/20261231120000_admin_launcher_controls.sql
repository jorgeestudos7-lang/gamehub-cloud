create or replace function public.admin_adjust_wallet(
  p_user_id uuid, p_amount_cents bigint, p_description text
) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_balance bigint; v_new_balance bigint;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then raise exception 'admin_required' using errcode = '42501'; end if;
  if p_user_id is null or p_amount_cents is null or p_amount_cents = 0 or abs(p_amount_cents) > 100000000 then raise exception 'invalid_adjustment'; end if;
  if length(trim(coalesce(p_description, ''))) < 3 or length(p_description) > 240 then raise exception 'description_required'; end if;
  select wallet_balance_cents into v_balance from public.profiles where id = p_user_id for update;
  if not found then raise exception 'user_not_found'; end if;
  v_new_balance := v_balance + p_amount_cents;
  if v_new_balance < 0 then raise exception 'insufficient_wallet_balance'; end if;
  update public.profiles set wallet_balance_cents = v_new_balance, updated_at = now() where id = p_user_id;
  insert into public.credit_transactions(user_id, transaction_type, amount_cents, balance_after_cents, description)
  values (p_user_id, 'admin_adjustment', p_amount_cents, v_new_balance, trim(p_description));
  return v_new_balance;
end; $$;

create or replace function public.admin_stop_game_session(
  p_session_id uuid, p_reason text default 'Encerrada pelo administrador'
) returns public.game_sessions language plpgsql security definer set search_path = '' as $$
declare v_session public.game_sessions;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then raise exception 'admin_required' using errcode = '42501'; end if;
  if p_session_id is null then raise exception 'session_id_required'; end if;
  update public.game_sessions
  set status = case when status = 'queued' then 'cancelled'::public.session_status else 'stopping'::public.session_status end,
      ended_at = case when status = 'queued' then now() else ended_at end,
      failure_reason = left(coalesce(nullif(trim(p_reason), ''), 'Encerrada pelo administrador'), 240)
  where id = p_session_id and status in ('queued','provisioning','active')
  returning * into v_session;
  if not found then raise exception 'session_not_stoppable'; end if;
  return v_session;
end; $$;

revoke all on function public.admin_adjust_wallet(uuid,bigint,text) from public, anon;
grant execute on function public.admin_adjust_wallet(uuid,bigint,text) to authenticated;
revoke all on function public.admin_stop_game_session(uuid,text) from public, anon;
grant execute on function public.admin_stop_game_session(uuid,text) to authenticated;
drop policy if exists "admin_read_all_profiles" on public.profiles;
create policy "admin_read_all_profiles" on public.profiles for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admin_read_all_sessions" on public.game_sessions;
create policy "admin_read_all_sessions" on public.game_sessions for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admin_read_all_credit_transactions" on public.credit_transactions;
create policy "admin_read_all_credit_transactions" on public.credit_transactions for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admin_read_all_hosts" on public.hosts;
create policy "admin_read_all_hosts" on public.hosts for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');