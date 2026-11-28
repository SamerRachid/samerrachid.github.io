-- 2026-11-28 «المشرفون» tab: find an existing member and make them an admin (owner asked for it in the panel).
-- Only the super admin can search or promote. Promoting changes role owner -> admin and sets permissions/countries;
-- account_type (member/agency/broker), listings, password and phone stay as they were. «إزالة المشرف»
-- (bk_admin_remove_admin) already sets role back to 'owner', so a promoted member returns exactly as before.

create or replace function public.bk_admin_find_member_for_admin(p_token text, p_q text)
returns json language plpgsql volatile security definer   -- not STABLE: the token check may write (read-only RPC trap)
set search_path to 'public', 'extensions' as $$
declare uid uuid; q text := btrim(coalesce(p_q,'')); d text;
begin
  uid := bk_admin_uid(p_token);
  if not bk_admin_is_super(uid) then raise exception 'super admin only'; end if;
  if length(q) < 2 then return '[]'::json; end if;
  d := regexp_replace(q, '\D', '', 'g');
  return coalesce((select json_agg(x) from (
    select id, member_no, phone, name, family_name, account_type, (pass_hash is not null) as has_password, created_at
      from users
     where role <> 'admin'
       and ( (length(d) >= 4 and regexp_replace(coalesce(phone,''), '\D', '', 'g') like '%'||d||'%')
          or coalesce(member_no::text,'') ilike q
          or translate(lower(coalesce(name,'')||' '||coalesce(family_name,'')), 'أإآىة', 'ااايه') like '%'||translate(lower(q), 'أإآىة', 'ااايه')||'%'
          or coalesce(username,'') ilike '%'||q||'%' )
     order by created_at desc
     limit 12) x), '[]'::json);   -- names: أ/إ/آ = ا, ى = ي, ة = ه (2026-11-28 owner: suggestions while typing)
end $$;

create or replace function public.bk_admin_promote_member(p_token text, p_user uuid, p_permissions text[], p_countries text[] default null)
returns json language plpgsql security definer
set search_path to 'public', 'extensions' as $$
declare uid uuid; v_role text; v_pass boolean;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['__super__']::text[], 'bk_admin_promote_member', null, true, left(coalesce(p_user::text,''),300), null);
  if not bk_admin_is_super(uid) then raise exception 'super admin only'; end if;
  select role, pass_hash is not null into v_role, v_pass from users where id = p_user;
  if v_role is null then raise exception 'member not found'; end if;
  if v_role = 'admin' then raise exception 'already an admin'; end if;
  -- owner: every promoted admin is tied to the countries chosen for them (none chosen = refused, never "all countries")
  if p_countries is null or cardinality(p_countries) = 0 then raise exception 'choose at least one country'; end if;
  update users set role = 'admin',
                   permissions = coalesce(p_permissions, '{}'),
                   admin_countries = (select array_agg(distinct upper(c)) from unnest(p_countries) c)
   where id = p_user and role <> 'admin' and not coalesce(is_super_admin,false);
  return json_build_object('ok', true, 'id', p_user, 'has_password', v_pass);
end $$;

revoke all on function public.bk_admin_find_member_for_admin(text, text) from public;
revoke all on function public.bk_admin_promote_member(text, uuid, text[], text[]) from public;
grant execute on function public.bk_admin_find_member_for_admin(text, text) to anon, authenticated;
grant execute on function public.bk_admin_promote_member(text, uuid, text[], text[]) to anon, authenticated;
