-- 2026-11-28 owner: "like the users, a button to log into an admin's account without a password".
-- The super admin gets a short panel session (2 hours) AS that admin, so the panel shows exactly what that admin sees
-- (same permissions, same countries, enforced by the database). Super admin only; never into another super admin or
-- yourself; every use is written to the activity log under the super admin's name. Actions taken inside are logged
-- under the other admin's name, like any of their own actions.
create or replace function public.bk_admin_login_as_admin(p_token text, p_admin uuid)
returns json language plpgsql security definer
set search_path to 'public', 'extensions' as $$
declare uid uuid; u users; tok text;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_login_as_admin', null, true, left(coalesce(p_admin::text,''),300), null);
  if not bk_admin_is_super(uid) then raise exception 'super admin only'; end if;
  select * into u from users where id = p_admin;
  if u.id is null or u.role <> 'admin' then return json_build_object('error','notadmin'); end if;
  if coalesce(u.is_super_admin,false) or u.id = uid then return json_build_object('error','super'); end if;
  tok := encode(gen_random_bytes(24),'hex');
  insert into admin_sessions (token, user_id, expires_at) values (tok, u.id, now() + interval '2 hours');
  return json_build_object('token',tok,'name',u.name,'family_name',u.family_name);
end $$;

revoke all on function public.bk_admin_login_as_admin(text, uuid) from public;
grant execute on function public.bk_admin_login_as_admin(text, uuid) to anon, authenticated;
