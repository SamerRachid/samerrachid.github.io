-- 2026-12-03 Team page v2 (owner approved: suspend, sign out all devices, force password change at next sign-in)
-- Nothing is deleted and nothing is sent; two columns on users and a few functions.

alter table public.users add column if not exists admin_suspended_at timestamptz;
alter table public.users add column if not exists must_change_pw boolean not null default false;

-- a suspended admin's sessions stop working at once, and a temporary password opens nothing else (every admin call goes through here)
CREATE OR REPLACE FUNCTION public.bk_admin_uid(p_token text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; mc boolean;
begin
  if current_setting('transaction_read_only') = 'off' then
    delete from admin_sessions where expires_at < now();
  end if;
  select s.user_id, coalesce(u.must_change_pw,false) into uid, mc from admin_sessions s
    join users u on u.id = s.user_id
   where s.token = p_token and s.expires_at > now() and u.role = 'admin' and u.admin_suspended_at is null;
  if uid is null then raise exception 'unauthorised'; end if;
  -- a temporary password opens nothing but «choose your own password» (bk_admin_me / change_own_password set bk.mc_ok for their one call)
  if mc and coalesce(current_setting('bk.mc_ok', true),'') <> '1' then raise exception 'must_change'; end if;
  return uid;
end $function$;

-- an admin who must choose a new password can only read their own account and change the password
CREATE OR REPLACE FUNCTION public.bk_admin_need(p_uid uuid, p_perms text[], p_action text, p_cc text, p_write boolean, p_target text, p_audit_cc text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare su boolean; pm text[]; nm text; nd text[]; mc boolean;
begin
  select coalesce(is_super_admin,false), coalesce(permissions,'{}'::text[]), trim(coalesce(name,'')||' '||coalesce(family_name,'')), coalesce(must_change_pw,false)
    into su, pm, nm, mc from users where id = p_uid;
  if mc and p_action not in ('bk_admin_me','bk_admin_change_own_password','bk_admin_logout') then raise exception 'must_change'; end if;
  if p_perms is not null and cardinality(p_perms) > 0 then
    if p_perms = array['__super__']::text[] then
      if not coalesce(su,false) then raise exception 'forbidden: super admin only'; end if;
    elsif not coalesce(su,false) then
      select need into nd from admin_perm_map where action = p_action;
      if nd is null then nd := bk_perm_legacy_tr(p_perms); end if;   -- safety net: unmapped function
      if not (pm && nd) then raise exception 'forbidden: missing permission %', array_to_string(nd,'|'); end if;
    end if;
  end if;
  if p_cc is not null and not bk_admin_country_ok(p_uid, p_cc) then raise exception 'forbidden: other country'; end if;
  if p_write then
    insert into admin_audit (admin_id, admin_name, action, target, country, ok) values (p_uid, nm, p_action, p_target, coalesce(p_cc, p_audit_cc), true);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.bk_admin_login(p_phone text, p_hash text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare u users; tok text;
begin
  if not bk_login_guard(p_phone) then return json_build_object('error','locked','retry_after',bk_login_retry(p_phone)); end if;
  select * into u from users where phone = p_phone;
  if u.id is null or u.role <> 'admin' then perform bk_login_fail(p_phone); return json_build_object('error','notadmin'); end if;
  if u.pass_hash is null or u.pass_hash <> crypt(p_hash, u.pass_hash) then perform bk_login_fail(p_phone); return json_build_object('error','badpass'); end if;
  delete from login_attempts where phone = p_phone;
  if u.admin_suspended_at is not null then return json_build_object('error','suspended'); end if;
  tok := encode(gen_random_bytes(24),'hex');
  insert into admin_sessions (token, user_id) values (tok, u.id);
  return json_build_object('token',tok,'name',u.name,'family_name',u.family_name,
    'username',u.username,'city',u.city,'country',u.country,'avatar_url',u.avatar_url,
    'bio',u.bio,'role',u.role,'permissions',coalesce(to_jsonb(u.permissions),'[]'::jsonb),
    'is_super_admin',u.is_super_admin,'must_change',coalesce(u.must_change_pw,false));
end $function$;

CREATE OR REPLACE FUNCTION public.bk_admin_me(p_token text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; u users; bot text;
begin
  perform set_config('bk.mc_ok','1',true); uid := bk_admin_uid(p_token); perform set_config('bk.mc_ok','',true);
  perform public.bk_admin_need(uid, null::text[], 'bk_admin_me', null, false, null, null);
  select * into u from users where id = uid;
  if u.tg_pair_code is null then update users set tg_pair_code = 'ADM-' || upper(substr(encode(gen_random_bytes(6),'hex'),1,8)) where id = uid returning * into u; end if;
  select extras->>'intake_bot' into bot from site_content where id = 1;
  return json_build_object('id', u.id, 'member_no', u.member_no, 'name', u.name, 'family_name', u.family_name, 'phone', u.phone,
    'is_super_admin', u.is_super_admin, 'permissions', coalesce(to_jsonb(u.permissions),'[]'::jsonb), 'admin_countries', coalesce(to_jsonb(u.admin_countries),'[]'::jsonb),
    'tg_paired', u.tg_chat_id is not null, 'tg_name', u.tg_name, 'tg_paired_at', u.tg_paired_at, 'tg_code', u.tg_pair_code, 'bot', bot,
    'notify_tg', u.notify_tg, 'recovery_left', coalesce(cardinality(u.recovery_codes), 0), 'recovery_at', u.recovery_codes_at, 'last_seen_at', u.last_seen_at,
    'must_change', coalesce(u.must_change_pw,false),
    'sessions', (select count(*) from admin_sessions s where s.user_id = u.id and s.expires_at > now()));
end $function$;

-- choosing your own password clears the flag
CREATE OR REPLACE FUNCTION public.bk_admin_change_own_password(p_token text, p_old text, p_new text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; u users; nm text;
begin
  perform set_config('bk.mc_ok','1',true); uid := bk_admin_uid(p_token); perform set_config('bk.mc_ok','',true);
  perform public.bk_admin_need(uid, null::text[], 'bk_admin_change_own_password', null, false, null, null);
  select * into u from users where id = uid;
  if u.pass_hash is null or u.pass_hash <> crypt(encode(digest('balkoun:'||coalesce(p_old,''),'sha256'),'hex'), u.pass_hash) then
    nm := trim(coalesce(u.name,'')||' '||coalesce(u.family_name,''));
    insert into admin_audit (admin_id, admin_name, action, target, country, ok, reason) values (uid, nm, 'bk_admin_change_own_password', null, null, false, 'badpass');
    return json_build_object('error','badpass');
  end if;
  if length(coalesce(p_new,'')) < 6 then return json_build_object('error','short'); end if;
  if p_new = p_old then return json_build_object('error','same'); end if;
  update users set pass_hash = crypt(encode(digest('balkoun:'||p_new,'sha256'),'hex'), gen_salt('bf')), must_change_pw = false where id = uid;
  delete from admin_sessions where user_id = uid and token <> p_token;
  perform public.bk_admin_need(uid, null::text[], 'bk_admin_change_own_password', null, true, null, null);
  return json_build_object('ok', true);
end $function$;

-- Telegram recovery: the admin chose the password themself
CREATE OR REPLACE FUNCTION public.bk_admin_set_password_by_ticket(p_ticket uuid, p_secret text, p_hash text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare t verify_tickets; u users;
begin
  t := bk_verify_ticket(p_ticket, p_secret);
  if t.purpose <> 'admin_reset' or t.status <> 'verified' then return json_build_object('error','notverified'); end if;
  if t.verified_at < now() - interval '30 minutes' then update verify_tickets set status = 'expired' where id = t.id; return json_build_object('error','expired'); end if;
  select * into u from users where phone = t.phone and role = 'admin';
  if u.id is null then return json_build_object('error','notadmin'); end if;
  if length(coalesce(p_hash,'')) < 32 then raise exception 'bad hash'; end if;
  update users set pass_hash = crypt(p_hash, gen_salt('bf')), must_change_pw = false where id = u.id;
  update verify_tickets set status = 'used', used_at = now() where id = t.id;
  delete from admin_sessions where user_id = u.id;
  delete from login_attempts where phone = u.phone;
  insert into intake_log (chat_id, event, detail) values (null, 'admin_password_reset', jsonb_build_object('admin', u.id, 'via', t.channel));
  return json_build_object('ok', true);
end $function$;

-- a new admin starts with the password you gave them, so they choose their own at the first sign-in
CREATE OR REPLACE FUNCTION public.bk_admin_create_admin(p_token text, p_phone text, p_name text, p_family text, p_pass text, p_permissions text[], p_countries text[] DEFAULT NULL::text[])
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; v_super boolean; new_id uuid;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_create_admin', null, true, left(coalesce(p_phone::text,''),300), null);
  select is_super_admin into v_super from users where id = uid;
  if not coalesce(v_super,false) then raise exception 'super admin only'; end if;
  if length(p_pass) < 6 then raise exception 'password too short'; end if;
  if exists (select 1 from users where phone = p_phone) then raise exception 'phone already registered'; end if;
  insert into users (phone, name, family_name, role, permissions, pass_hash, phone_verified, admin_countries, must_change_pw)
  values (p_phone, p_name, p_family, 'admin', coalesce(p_permissions,'{}'), crypt(encode(digest('balkoun:'||p_pass,'sha256'),'hex'), gen_salt('bf')), true,
          case when p_countries is null or cardinality(p_countries)=0 then null else (select array_agg(upper(c)) from unnest(p_countries) c) end, true)
  returning id into new_id;
  return json_build_object('ok', true, 'id', new_id);
end $function$;

-- super admin: ask an admin to choose a new password at the next sign-in (used after setting a temporary one)
CREATE OR REPLACE FUNCTION public.bk_admin_set_must_change(p_token text, p_admin uuid, p_on boolean)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_set_must_change', null, true, left(p_admin::text,300), null);
  if p_admin = uid then raise exception 'self'; end if;
  update users set must_change_pw = coalesce(p_on,false) where id = p_admin and role = 'admin' and not coalesce(is_super_admin,false);
  if not found then return json_build_object('error','notadmin'); end if;
  return json_build_object('ok', true);
end $function$;

-- super admin: suspend / restore an admin. Suspending ends their sessions; rights and countries are kept.
CREATE OR REPLACE FUNCTION public.bk_admin_set_suspended(p_token text, p_admin uuid, p_on boolean)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; n int := 0;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_set_suspended', null, true, left(p_admin::text,300)||case when p_on then ' on' else ' off' end, null);
  if p_admin = uid then raise exception 'self'; end if;
  update users set admin_suspended_at = case when p_on then now() else null end where id = p_admin and role = 'admin' and not coalesce(is_super_admin,false);
  if not found then return json_build_object('error','notadmin'); end if;
  if p_on then delete from admin_sessions where user_id = p_admin; get diagnostics n = row_count; end if;
  return json_build_object('ok', true, 'signed_out', n);
end $function$;

-- sign out of every panel session: a super admin for any admin, or anyone for their own other devices
CREATE OR REPLACE FUNCTION public.bk_admin_revoke_sessions(p_token text, p_admin uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; n int;
begin
  uid := bk_admin_uid(p_token);
  if p_admin is null or p_admin = uid then
    perform public.bk_admin_need(uid, null::text[], 'bk_admin_revoke_sessions', null, true, 'self', null);
    delete from admin_sessions where user_id = uid and token <> p_token;
  else
    perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_revoke_sessions', null, true, left(p_admin::text,300), null);
    if not exists (select 1 from users where id = p_admin and role = 'admin') then return json_build_object('error','notadmin'); end if;
    delete from admin_sessions where user_id = p_admin;
  end if;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'signed_out', n);
end $function$;

-- opening the panel of a suspended admin, or one who still has to choose a password, is refused
CREATE OR REPLACE FUNCTION public.bk_admin_login_as_admin(p_token text, p_admin uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; u users; tok text;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_login_as_admin', null, true, left(coalesce(p_admin::text,''),300), null);
  if not bk_admin_is_super(uid) then raise exception 'super admin only'; end if;
  select * into u from users where id = p_admin;
  if u.id is null or u.role <> 'admin' then return json_build_object('error','notadmin'); end if;
  if coalesce(u.is_super_admin,false) or u.id = uid then return json_build_object('error','super'); end if;
  if u.admin_suspended_at is not null then return json_build_object('error','suspended'); end if;
  if coalesce(u.must_change_pw,false) then return json_build_object('error','must_change'); end if;
  tok := encode(gen_random_bytes(24),'hex');
  insert into admin_sessions (token, user_id, expires_at) values (tok, u.id, now() + interval '2 hours');
  return json_build_object('token',tok,'name',u.name,'family_name',u.family_name);
end $function$;

CREATE OR REPLACE FUNCTION public.bk_admin_list_admins(p_token text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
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
           (select max(s.created_at) from admin_sessions s where s.user_id = u.id) as last_login,
           u.admin_suspended_at as suspended_at, coalesce(u.must_change_pw,false) as must_change
      from users u where u.role = 'admin' order by u.is_super_admin desc, u.created_at) x), '[]'::json);
end $function$;

grant execute on function public.bk_admin_set_must_change(text,uuid,boolean) to anon, authenticated;
grant execute on function public.bk_admin_set_suspended(text,uuid,boolean) to anon, authenticated;
grant execute on function public.bk_admin_revoke_sessions(text,uuid) to anon, authenticated;
