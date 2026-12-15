-- 2026-12-14 — (1) facing: any of the four sides; (2) an agency's Facebook / Instagram page.
-- NOT APPLIED until the owner says yes. Order when he does: this file → bot deploy → site push.

-- ── 1. facing ────────────────────────────────────────────────────────────────────────────────────────────────
-- The code is the sides in north-south-east-west order: n, s, e, w, ns, ne, nw, se, sw, ew, nse, nsw, new, sew, nsew.
-- The eight old values are already such codes, so no row changes.
alter table public.listings drop constraint if exists listings_direction_check;
alter table public.listings add constraint listings_direction_check
  check (direction is null or (direction <> '' and direction ~ '^n?s?e?w?$'));

-- the bot's publish step kept a direction only when it was one of the eight: same rule as the table now
do $$
declare src text; old text := 'lower(f->>''direction'') in (''n'',''s'',''e'',''w'',''ne'',''nw'',''se'',''sw'')';
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'bk_intake_publish';
  if src is null then raise exception 'bk_intake_publish not found'; end if;
  if position(old in src) = 0 then raise exception 'bk_intake_publish: the direction line is not the one this migration expects'; end if;
  execute replace(src, old, '(nullif(lower(f->>''direction''),'''') ~ ''^n?s?e?w?$'')');
end $$;

-- ── 2. agency social pages ───────────────────────────────────────────────────────────────────────────────────
alter table public.agencies add column if not exists facebook_url text, add column if not exists instagram_url text;
alter table public.agencies drop constraint if exists agencies_facebook_url_check, drop constraint if exists agencies_instagram_url_check;
alter table public.agencies
  add constraint agencies_facebook_url_check  check (facebook_url  is null or (length(facebook_url)  <= 300 and facebook_url  ~* '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|fb\.me)/[^[:space:]<>"'']{2,}$')),
  add constraint agencies_instagram_url_check check (instagram_url is null or (length(instagram_url) <= 300 and instagram_url ~* '^https://([a-z0-9-]+\.)?(instagram\.com|instagr\.am)/[^[:space:]<>"'']{2,}$'));

-- save: two new parameters. NULL = leave as it is (a page cached before this change, the sign-up call); '' = remove the link.
drop function if exists public.bk_agency_save(text, text, text, text, text, text, text, text, text[], text[], text[], text, text);
create or replace function public.bk_agency_save(p_token text, p_name text, p_description text default null, p_phone text default null, p_whatsapp text default null, p_email text default null, p_website text default null, p_address text default null, p_govs text[] default '{}', p_areas text[] default '{}', p_specialties text[] default '{}', p_country text default null, p_contact_person text default null, p_facebook text default null, p_instagram text default null)
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare uid uuid; r agencies; cp text; existing boolean; fb text; ig text;
begin
  uid := bk_member_uid(p_token);
  if uid is null then raise exception 'not signed in'; end if; perform bk_require_verified(uid);
  if coalesce(trim(p_name),'')='' then raise exception 'name required'; end if;
  fb := nullif(trim(coalesce(p_facebook,'')),''); ig := nullif(trim(coalesce(p_instagram,'')),'');
  if fb is not null and (length(fb) > 300 or fb !~* '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|fb\.me)/[^[:space:]<>"'']{2,}$') then raise exception 'facebook link is not valid'; end if;
  if ig is not null and (length(ig) > 300 or ig !~* '^https://([a-z0-9-]+\.)?(instagram\.com|instagr\.am)/[^[:space:]<>"'']{2,}$') then raise exception 'instagram link is not valid'; end if;
  existing := exists (select 1 from agencies where user_id = uid);
  cp := nullif(trim(coalesce(p_contact_person,'')),'');
  if not existing and cp is null then select nullif(trim(coalesce(name,'') || ' ' || coalesce(family_name,'')), '') into cp from users where id = uid; end if;
  insert into agencies(user_id,name,description,phone,whatsapp,email,website,address,gov_names,area_names,specialties,country_code,contact_person,facebook_url,instagram_url)
    values (uid, trim(p_name), p_description, p_phone, p_whatsapp, p_email, p_website, p_address, coalesce(p_govs,'{}'), coalesce(p_areas,'{}'), coalesce(p_specialties,'{}'), coalesce(p_country,'SY'), cp, fb, ig)
  on conflict (user_id) do update set name=excluded.name, description=excluded.description, phone=excluded.phone, whatsapp=excluded.whatsapp, email=excluded.email,
    website=excluded.website, address=excluded.address, gov_names=excluded.gov_names, area_names=excluded.area_names, specialties=excluded.specialties, updated_at=now(),
    country_code=coalesce(p_country, agencies.country_code), contact_person=cp,
    facebook_url  = case when p_facebook  is null then agencies.facebook_url  else fb end,
    instagram_url = case when p_instagram is null then agencies.instagram_url else ig end,
    status = case when agencies.status in ('approved','hidden') then agencies.status else 'pending' end
  returning * into r;
  update users set account_type = 'agency' where id = uid and account_type <> 'agency';
  return row_to_json(r);
end $function$;
grant execute on function public.bk_agency_save(text, text, text, text, text, text, text, text, text[], text[], text[], text, text, text, text) to anon, authenticated, service_role;

-- the two public readers hand the links out with the rest of the agency's card
create or replace function public.bk_agency_get(p_id bigint)
 returns json language sql security definer set search_path to 'public', 'extensions'
as $function$
  select row_to_json(x) from (
    select a.id, a.user_id, a.name, a.description,
           case when coalesce(u.hide_phone,false) then null else a.phone end as phone,
           case when coalesce(u.hide_phone,false) then null else a.whatsapp end as whatsapp,
           a.email, a.website, a.facebook_url, a.instagram_url, a.address, a.gov_names, a.area_names, a.specialties, a.verified, a.created_at, a.contact_person, a.country_code,
           u.avatar_url as logo_url, u.created_at as member_since, coalesce(u.hide_phone,false) as hide_phone,
           (select count(*) from listings l where l.user_id=a.user_id and coalesce(l.country_code,'SY')=coalesce(a.country_code,'SY') and l.status='live') as live,
           (select count(*) from listings l where l.user_id=a.user_id and coalesce(l.country_code,'SY')=coalesce(a.country_code,'SY') and l.status in ('sold','rented')) as closed,
           (select bk_reviews_for(u.id)) as reviews
      from agencies a join users u on u.id=a.user_id
     where a.id=p_id and a.status='approved' and not u.blocked) x;
$function$;

create or replace function public.bk_public_agencies(p_country text default null)
 returns json language sql security definer set search_path to 'public', 'extensions'
as $function$
  select coalesce(json_agg(row_to_json(x) order by x.verified desc, x.live desc, x.name), '[]'::json) from (
    select a.id, a.user_id, a.name, a.description,
           case when coalesce(u.hide_phone,false) then null else a.phone end as phone,
           case when coalesce(u.hide_phone,false) then null else a.whatsapp end as whatsapp,
           a.email, a.website, a.facebook_url, a.instagram_url, a.address, a.gov_names, a.area_names, a.specialties, a.verified, a.created_at, a.country_code,
           u.avatar_url as logo_url, coalesce(u.hide_phone,false) as hide_phone,
           (select count(*) from listings l where l.user_id=a.user_id and coalesce(l.country_code,'SY')=coalesce(a.country_code,'SY') and l.status='live') as live
      from agencies a join users u on u.id=a.user_id
     where a.status='approved' and not u.blocked and (p_country is null or a.country_code = p_country)) x;
$function$;
