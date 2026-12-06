-- 2026-12-05 (owner's yes): the super admin may «ادخل بحسابه» into another admin's SITE account (their listings / member side).
-- Everyone else is still refused on admin accounts, and nobody can open a super admin's account this way.
-- Safe: the member token gives no panel access (bk_admin_uid reads only admin_sessions, which need the admin's own password).
CREATE OR REPLACE FUNCTION public.bk_admin_login_as(p_token text, p_user uuid, p_notify boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; u users; tok text;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, ARRAY['login_as']::text[], 'bk_admin_login_as', (select coalesce(country,'SY') from users where id=p_user), true, left(coalesce(p_user::text,''),300), (select coalesce(country,'SY') from users where id=p_user));
  select * into u from users where id = p_user;
  if u.id is null then return json_build_object('error', 'nouser'); end if;
  if u.role = 'admin' and (coalesce(u.is_super_admin, false) or not coalesce((select is_super_admin from users where id = uid), false)) then
    return json_build_object('error', 'isadmin');
  end if;
  perform bk_admin_guard(uid, u.country);
  tok := bk_issue_member_token(u.id);
  if p_notify then
    insert into notifications (user_id, type, title, body, link) values (u.id, 'system', 'دخلت إدارة بلكون إلى حسابك', 'دخل فريق بلكون إلى حسابك بطلبك لنشر أو تعديل إعلاناتك. إن لم تطلب ذلك راسلنا.', '/mine');
  end if;
  return json_build_object('id',u.id,'phone',u.phone,'name',u.name,'family_name',u.family_name,'username',u.username,'city',u.city,'country',u.country,
    'avatar_url',u.avatar_url,'bio',u.bio,'role',u.role,'preferred_currency',u.preferred_currency,'phone_verified',u.phone_verified,'member_no',u.member_no,
    'email',u.email,'email_verified',u.email_verified,'token',tok);
end $function$;
