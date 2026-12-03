-- 2026-12-03 admin panel phase 1: passwords + lockout
-- * change own password compared the PLAIN old password with the stored crypt(sha256('balkoun:'+pw)) → always "badpass"
-- * a password reset now also lifts the login lock and signs the person out everywhere else
-- * the lock answer carries retry_after (seconds); Telegram recovery is no longer blocked by the lock
-- * bk_admin_unlock; bk_admin_list_admins returns has_password / locked_secs / sessions

create or replace function public.bk_login_retry(p_phone text) returns int
language sql stable security definer set search_path to 'public','extensions' as $$
  select coalesce((select greatest(0, ceil(extract(epoch from (last_at + interval '15 minutes' - now()))))::int
                     from login_attempts where phone = p_phone and n >= 5 and last_at > now() - interval '15 minutes'), 0)
$$;
revoke all on function public.bk_login_retry(text) from public, anon, authenticated;

create or replace function public.bk_admin_change_own_password(p_token text, p_old text, p_new text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare uid uuid; u users; nm text;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, null::text[], 'bk_admin_change_own_password', null, false, null, null);
  select * into u from users where id = uid;
  if u.pass_hash is null or u.pass_hash <> crypt(encode(digest('balkoun:'||coalesce(p_old,''),'sha256'),'hex'), u.pass_hash) then
    nm := trim(coalesce(u.name,'')||' '||coalesce(u.family_name,''));
    insert into admin_audit (admin_id, admin_name, action, target, country, ok, reason) values (uid, nm, 'bk_admin_change_own_password', null, null, false, 'badpass');
    return json_build_object('error','badpass');
  end if;
  if length(coalesce(p_new,'')) < 6 then return json_build_object('error','short'); end if;
  if p_new = p_old then return json_build_object('error','same'); end if;
  update users set pass_hash = crypt(encode(digest('balkoun:'||p_new,'sha256'),'hex'), gen_salt('bf')) where id = uid;
  delete from admin_sessions where user_id = uid and token <> p_token;     -- other devices are signed out
  perform public.bk_admin_need(uid, null::text[], 'bk_admin_change_own_password', null, true, null, null);
  return json_build_object('ok', true);
end $function$;

create or replace function public.bk_admin_reset_password(p_token text, p_user uuid, p_new_pass text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare v_admin uuid; v_phone text; n_adm int; n_mem int;
begin
  v_admin := bk_admin_uid(p_token);
  perform public.bk_admin_need(v_admin, ARRAY['passwords']::text[], 'bk_admin_reset_password', (select coalesce(country,'SY') from users where id=p_user), true, left(coalesce(p_user::text,''),300), (select coalesce(country,'SY') from users where id=p_user));
  perform bk_admin_guard(v_admin, (select country from users where id = p_user));
  if exists (select 1 from users where id = p_user and role = 'admin') and not bk_admin_is_super(v_admin) then raise exception 'super admin only'; end if;
  if length(coalesce(p_new_pass,'')) < 6 then raise exception 'password too short'; end if;
  update users set pass_hash = crypt(encode(digest('balkoun:'||p_new_pass,'sha256'),'hex'), gen_salt('bf')) where id = p_user returning phone into v_phone;
  if v_phone is null then raise exception 'nouser'; end if;
  delete from login_attempts where phone = v_phone;                                   -- the lock goes with the old password
  delete from admin_sessions where user_id = p_user and token <> p_token;             -- old sign-ins end (never the caller's own)
  get diagnostics n_adm = row_count;
  delete from member_sessions where user_id = p_user and p_user <> v_admin;
  get diagnostics n_mem = row_count;
  return json_build_object('ok', true, 'signed_out', n_adm + n_mem);
end $function$;

create or replace function public.bk_admin_unlock(p_token text, p_user uuid)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare v_admin uuid; v_phone text; v_cc text;
begin
  v_admin := bk_admin_uid(p_token);
  select phone, coalesce(country,'SY') into v_phone, v_cc from users where id = p_user;
  if v_phone is null then raise exception 'nouser'; end if;
  perform public.bk_admin_need(v_admin, ARRAY['passwords']::text[], 'bk_admin_unlock', v_cc, true, p_user::text, v_cc);
  if exists (select 1 from users where id = p_user and role = 'admin') and not bk_admin_is_super(v_admin) then raise exception 'super admin only'; end if;
  delete from login_attempts where phone = v_phone;
  return json_build_object('ok', true);
end $function$;
grant execute on function public.bk_admin_unlock(text, uuid) to anon, authenticated;
insert into admin_perm_map (action, need, note) values ('bk_admin_unlock', array['x.passwords'], 'lift the 15-minute login lock')
  on conflict (action) do update set need = excluded.need;

create or replace function public.bk_admin_list_admins(p_token text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, null::text[], 'bk_admin_list_admins', null, false, null, null);
  if not bk_admin_is_super(uid) then raise exception 'super admin only'; end if;
  return coalesce((select json_agg(x) from (
    select u.id, u.member_no, u.phone, u.name, u.family_name, u.permissions, u.is_super_admin, u.created_at, u.admin_countries, u.last_seen_at,
           u.tg_chat_id is not null as tg_paired, u.tg_name, u.tg_paired_at, u.notify_tg, u.phone_verified,
           coalesce(cardinality(u.recovery_codes),0) as recovery_left, u.recovery_codes_at,
           u.pass_hash is not null as has_password,
           bk_login_retry(u.phone) as locked_secs,
           (select count(*) from admin_sessions s where s.user_id = u.id and s.expires_at > now()) as sessions,
           (select max(s.created_at) from admin_sessions s where s.user_id = u.id) as last_login
      from users u where u.role = 'admin' order by u.is_super_admin desc, u.created_at) x), '[]'::json);
end $function$;

-- the lock answer says how long is left
create or replace function public.bk_admin_login(p_phone text, p_hash text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare u users; tok text;
begin
  if not bk_login_guard(p_phone) then return json_build_object('error','locked','retry_after',bk_login_retry(p_phone)); end if;
  select * into u from users where phone = p_phone;
  if u.id is null or u.role <> 'admin' then perform bk_login_fail(p_phone); return json_build_object('error','notadmin'); end if;
  if u.pass_hash is null or u.pass_hash <> crypt(p_hash, u.pass_hash) then perform bk_login_fail(p_phone); return json_build_object('error','badpass'); end if;
  delete from login_attempts where phone = p_phone;
  tok := encode(gen_random_bytes(24),'hex');
  insert into admin_sessions (token, user_id) values (tok, u.id);
  return json_build_object('token',tok,'name',u.name,'family_name',u.family_name,
    'username',u.username,'city',u.city,'country',u.country,'avatar_url',u.avatar_url,
    'bio',u.bio,'role',u.role,'permissions',coalesce(to_jsonb(u.permissions),'[]'::jsonb),
    'is_super_admin',u.is_super_admin);
end $function$;

create or replace function public.bk_login(p_phone text, p_hash text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare u users; tok text;
begin
  if not bk_login_guard(p_phone) then return json_build_object('error','locked','retry_after',bk_login_retry(p_phone)); end if;
  select * into u from users where phone = p_phone;
  if u.id is null then perform bk_login_fail(p_phone); return json_build_object('error','nouser'); end if;
  if u.pass_hash is null or u.pass_hash <> crypt(p_hash, u.pass_hash) then perform bk_login_fail(p_phone); return json_build_object('error','badpass'); end if;
  if u.blocked then return json_build_object('error','blocked'); end if;
  delete from login_attempts where phone = p_phone;
  update users set last_seen_at = now() where id = u.id;
  tok := bk_issue_member_token(u.id);
  return json_build_object('id',u.id,'phone',u.phone,'name',u.name,'family_name',u.family_name,
    'username',u.username,'city',u.city,'country',u.country,'avatar_url',u.avatar_url,'bio',u.bio,
    'role',u.role,'preferred_currency',u.preferred_currency,'phone_verified',u.phone_verified,'member_no',u.member_no,
    'email',u.email,'email_verified',u.email_verified,'token',tok);
end $function$;

-- Telegram recovery proves who you are, so the password lock no longer blocks it (recovery CODES stay behind the lock)
create or replace function public.bk_admin_verify_start(p_phone text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare u users; sec text; code text; v_otp text; t verify_tickets; c jsonb;
begin
  if p_phone !~ '^\+[0-9]{8,15}$' then return json_build_object('error','badphone'); end if;
  select * into u from users where phone = p_phone and role = 'admin';
  if u.id is null then
    if not bk_login_guard(p_phone) then return json_build_object('error','locked','retry_after',bk_login_retry(p_phone)); end if;
    perform bk_login_fail(p_phone); return json_build_object('error','notadmin');
  end if;
  if (select count(*) from verify_tickets where phone = p_phone and purpose = 'admin_reset' and created_at > now() - interval '1 hour') >= 5 then return json_build_object('error','throttled'); end if;
  c := bk_verify_cfg();
  update verify_tickets set status = 'expired' where phone = p_phone and purpose = 'admin_reset' and status = 'pending';
  sec := encode(gen_random_bytes(24), 'hex');
  code := lpad(((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int) % 1000000)::text, 6, '0');
  v_otp := lpad(((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int) % 1000000)::text, 6, '0');
  insert into verify_tickets (secret_hash, phone, purpose, code, otp, country_code, expires_at, user_id)
    values (encode(digest(sec, 'sha256'), 'hex'), p_phone, 'admin_reset', code, v_otp, coalesce(u.admin_countries[1], 'SY'), now() + interval '2 hours', u.id)
    returning * into t;
  return json_build_object('ticket', t.id, 'secret', sec, 'expires_at', t.expires_at,
    'telegram', nullif(c->>'intake_bot','') is not null, 'whatsapp', false, 'bot', c->>'intake_bot');
end $function$;

create or replace function public.bk_admin_recover(p_phone text, p_code text, p_hash text)
returns json language plpgsql security definer set search_path to 'public','extensions' as $function$
declare u users; h text; left_codes text[];
begin
  if not bk_login_guard(p_phone) then return json_build_object('error','locked','retry_after',bk_login_retry(p_phone)); end if;
  select * into u from users where phone = p_phone and role = 'admin';
  if u.id is null then perform bk_login_fail(p_phone); return json_build_object('error','notadmin'); end if;
  h := encode(digest(regexp_replace(upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g')), '^(.{4})(.{4})$', '\1-\2'), 'sha256'), 'hex');
  if u.recovery_codes is null or not (h = any(u.recovery_codes)) then perform bk_login_fail(p_phone); return json_build_object('error','badcode'); end if;
  if length(coalesce(p_hash,'')) < 32 then raise exception 'bad hash'; end if;
  left_codes := array_remove(u.recovery_codes, h);
  update users set pass_hash = crypt(p_hash, gen_salt('bf')), recovery_codes = left_codes where id = u.id;
  delete from admin_sessions where user_id = u.id;
  delete from login_attempts where phone = p_phone;
  insert into intake_log (chat_id, event, detail) values (null, 'admin_password_reset', jsonb_build_object('admin', u.id, 'via', 'recovery_code'));
  return json_build_object('ok', true, 'left', cardinality(left_codes));
end $function$;

-- permission map: the Settings switch for agency auto-approve is a settings action; the bot-config page reads the intake queue
update admin_perm_map set need = array['agencies.edit','settings.edit'] where action='bk_admin_set_agency_auto';
update admin_perm_map set need = array['intake.view','bot.view'] where action in ('bk_admin_intake','bk_admin_intake_holds');
