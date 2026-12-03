-- 2026-12-03 Team page v2, fixes from the code review (same approved feature; nothing deleted, nothing sent)
-- 1. a suspended admin is no longer an admin for the bot, Telegram alerts, admin alerts or Telegram pairing
-- 2. removing an admin ends their panel sessions and clears suspend / must-change; promoting starts clean
-- 3. recovery with a code also clears «must change password»
-- 4. one super admin cannot sign another super admin out
-- Each patch replaces an exact piece of the live function text and stops if that piece is not there.
do $mig$
declare d text; fn text; pairs text[]; i int;
begin
  for fn, pairs in select v.f, v.p from (values
    ('public.bk_intake_sender(text,text)'::text, array[
      'exists (select 1 from users where role = ''admin'' and tg_chat_id = p_chat_id)',
      'exists (select 1 from users where role = ''admin'' and admin_suspended_at is null and tg_chat_id = p_chat_id)',
      'exists (select 1 from users where role = ''admin'' and bk_intake_norm_phone(phone) = digits)',
      'exists (select 1 from users where role = ''admin'' and admin_suspended_at is null and bk_intake_norm_phone(phone) = digits)',
      'is_admin := u.role = ''admin'';',
      'is_admin := u.role = ''admin'' and u.admin_suspended_at is null;']),
    ('public.bk_notify_pending()', array[
      'where u.role = ''admin'' and u.tg_chat_id is not null and u.notify_tg',
      'where u.role = ''admin'' and u.admin_suspended_at is null and u.tg_chat_id is not null and u.notify_tg']),
    ('public.bk_feedback(text,text,text,text,uuid,text,text)', array[
      'where role = ''admin'' and (coalesce(is_super_admin,false)',
      'where role = ''admin'' and admin_suspended_at is null and (coalesce(is_super_admin,false)']),
    ('public.bk_report(bigint,text,text,uuid,text)', array[
      'where role = ''admin'' and (coalesce(is_super_admin,false)',
      'where role = ''admin'' and admin_suspended_at is null and (coalesce(is_super_admin,false)']),
    ('public.bk_intake_pair(text,text,text,text)', array[
      'where role = ''admin'' and tg_pair_code is not null',
      'where role = ''admin'' and admin_suspended_at is null and tg_pair_code is not null']),
    ('public.bk_admin_remove_admin(text,uuid)', array[
      'update users set role = ''owner'', permissions = ''{}'' where id = p_admin;',
      'update users set role = ''owner'', permissions = ''{}'', admin_suspended_at = null, must_change_pw = false where id = p_admin; delete from admin_sessions where user_id = p_admin;']),
    ('public.bk_admin_promote_member(text,uuid,text[],text[])', array[
      'admin_countries = (select array_agg(distinct upper(c)) from unnest(p_countries) c)',
      'admin_countries = (select array_agg(distinct upper(c)) from unnest(p_countries) c), admin_suspended_at = null, must_change_pw = false',
      'where id = p_user and role <> ''admin'' and not coalesce(is_super_admin,false);',
      'where id = p_user and role <> ''admin'' and not coalesce(is_super_admin,false);
  delete from admin_sessions where user_id = p_user;']),
    ('public.bk_admin_recover(text,text,text)', array[
      'recovery_codes = left_codes where id = u.id',
      'recovery_codes = left_codes, must_change_pw = false where id = u.id'])
  ) v(f, p)
  loop
    d := pg_get_functiondef(fn::regprocedure);
    i := 1;
    while i < cardinality(pairs) loop
      if position(pairs[i] in d) = 0 then raise exception 'patch text not found in %: %', fn, pairs[i]; end if;
      d := replace(d, pairs[i], pairs[i+1]);
      i := i + 2;
    end loop;
    execute d;
  end loop;
end $mig$;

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
    if exists (select 1 from users where id = p_admin and coalesce(is_super_admin,false)) then return json_build_object('error','super'); end if;
    delete from admin_sessions where user_id = p_admin;
  end if;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'signed_out', n);
end $function$;
