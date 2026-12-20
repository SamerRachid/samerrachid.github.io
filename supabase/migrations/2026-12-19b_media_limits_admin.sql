-- 2026-12-19 · owner: photos 20 for members and 35 for admins; videos one number for members and one for admins.
--   extras.photo_max / extras.video_max              = members
--   extras.photo_max_admin / extras.video_max_admin  = admins (never below the members' number; empty = the same)
-- An admin is acting when the account itself is an admin, or when the session was opened from the panel with «ادخل بحسابه»
-- (bk_admin_login_as now marks that session in member_sessions.by_admin and tells the browser so).
alter table public.member_sessions add column if not exists by_admin uuid references public.users(id) on delete set null;

create or replace function public.bk_media_admin(p_token text, p_user uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'extensions'
as $function$
  select exists (select 1 from users u where u.id = p_user and u.role = 'admin' and u.admin_suspended_at is null)
      or exists (select 1 from member_sessions s join users a on a.id = s.by_admin
                  where s.token = p_token and s.user_id = p_user and s.expires_at > now()
                    and a.role = 'admin' and a.admin_suspended_at is null);
$function$;
revoke all on function public.bk_media_admin(text, uuid) from public, anon, authenticated;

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
  update member_sessions set by_admin = uid where token = tok;
  if p_notify then
    insert into notifications (user_id, type, title, body, link) values (u.id, 'system', 'دخلت إدارة بلكون إلى حسابك', 'دخل فريق بلكون إلى حسابك بطلبك لنشر أو تعديل إعلاناتك. إن لم تطلب ذلك راسلنا.', '/mine');
  end if;
  return json_build_object('id',u.id,'phone',u.phone,'name',u.name,'family_name',u.family_name,'username',u.username,'city',u.city,'country',u.country,
    'avatar_url',u.avatar_url,'bio',u.bio,'role',u.role,'preferred_currency',u.preferred_currency,'phone_verified',u.phone_verified,'member_no',u.member_no,
    'email',u.email,'email_verified',u.email_verified,'token',tok,'by_admin',true);
end $function$;

CREATE OR REPLACE FUNCTION public.bk_photo_add(p_user uuid, p_listing bigint, p_url text, p_thumb text, p_sort integer, p_token text DEFAULT NULL::text, p_kind text DEFAULT 'photo'::text, p_duration integer DEFAULT NULL::integer, p_size bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_max int; v_on boolean; p_max int; x jsonb; v_adm boolean;
begin
  perform bk_require_member(p_token, p_user);
  if not exists (select 1 from listings where id=p_listing and user_id=p_user) then
    return json_build_object('error','notyours');
  end if;
  select extras into x from site_content where id=1;
  v_adm := bk_media_admin(p_token, p_user);
  if coalesce(p_kind,'photo')='video' then
    v_on := coalesce((x->>'video_enabled')::boolean, true);
    v_max := coalesce(nullif(x->>'video_max','')::int, 1);
    if v_adm then v_max := greatest(v_max, coalesce(nullif(x->>'video_max_admin','')::int, 0)); end if;
    if not coalesce(v_on,true) then return json_build_object('error','video_off'); end if;
    if (select count(*) from listing_photos where listing_id=p_listing and kind='video') >= v_max then return json_build_object('error','video_limit'); end if;
  else
    p_max := coalesce(nullif(x->>'photo_max','')::int, 20);
    if v_adm then p_max := greatest(p_max, coalesce(nullif(x->>'photo_max_admin','')::int, 0)); end if;
    if (select count(*) from listing_photos where listing_id=p_listing and kind='photo') >= p_max then return json_build_object('error','photo_limit'); end if;
  end if;
  insert into listing_photos (listing_id,url,thumb_url,sort_order,kind,duration_s,size_bytes)
    values (p_listing,p_url,p_thumb,p_sort,coalesce(p_kind,'photo'),p_duration,p_size);
  return json_build_object('ok',true);
end $function$;

CREATE OR REPLACE FUNCTION public.bk_admin_photo_add(p_token text, p_listing bigint, p_url text, p_thumb text, p_sort integer DEFAULT 0, p_kind text DEFAULT 'photo'::text, p_duration integer DEFAULT NULL::integer, p_size bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; v_max int; x jsonb;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, ARRAY['listings_edit']::text[], 'bk_admin_photo_add', (select coalesce(country_code,'SY') from listings where id=p_listing), true, left(coalesce(p_listing::text,''),300), (select coalesce(country_code,'SY') from listings where id=p_listing));
  perform bk_admin_guard_opt(uid, (select country_code from listings where id = p_listing));
  if not exists (select 1 from listings where id = p_listing) then return json_build_object('error','nolisting'); end if;
  if coalesce(p_kind,'photo') = 'video' then
    select extras into x from site_content where id = 1;
    v_max := greatest(coalesce(nullif(x->>'video_max','')::int, 1), coalesce(nullif(x->>'video_max_admin','')::int, 0));   -- the admins' number
    if (select count(*) from listing_photos where listing_id = p_listing and kind = 'video') >= v_max then return json_build_object('error','video_limit'); end if;
  end if;
  insert into listing_photos (listing_id, url, thumb_url, sort_order, kind, duration_s, size_bytes)
    values (p_listing, p_url, p_thumb, coalesce(p_sort, (select coalesce(max(sort_order),-1)+1 from listing_photos where listing_id = p_listing)), coalesce(p_kind,'photo'), p_duration, p_size);
  return json_build_object('ok', true);
end $function$;

-- the admins' numbers are behind the same switch as the members' (x.media_limits): photo_max_admin joins; video_max_admin is already under ^video_
CREATE OR REPLACE FUNCTION public.bk_admin_key_perms(p_key text, p_extra boolean)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select case
    when p_extra and (p_key in ('photo_max','photo_max_admin') or p_key ~ '^video_' or p_key in ('intake_max_photos','intake_max_videos','intake_video_max_mb','intake_video_max_s')) then array['x.media_limits']
    when p_extra and p_key ~ '^reward_' then array['rewards.edit']
    when p_key ~ '^(ad_|ads_)' then array['ads.edit']
    when p_extra and p_key ~ '^(auto_notify_|camp)' then array['campaigns.edit']
    when p_extra and p_key ~ '^verify_' then array['settings.edit','x.verify']
    when p_extra and p_key ~ '^(maintenance_|legal_|notify_|video_)' then array['settings.edit']
    when p_extra and p_key ~ '^(intake_|bot_|ik_)' then array['bot.edit']
    when p_extra and p_key = 'property_types' then array['types.edit']
    when p_extra and p_key = 'listing_counts_on' then array['listings.edit']
    when p_key in ('plan_name','storage_limit_mb') then array['storage.edit']
    when p_key in ('country_chooser','syp_rate') then array['settings.edit']
    when p_extra and p_key = 'map_area_fallback_on' then array['geo.edit']
    when p_extra and p_key ~ '^(promo_|social_)' then array['social.edit']
    when p_key ~ '^(banner|banners_)' then array['homepage.edit']
    when p_key in ('phone_number','wa_number','email_address','fb_url','fb_name','ig_url','ig_name','yt_url','yt_name','tiktok_url','tiktok_name') or (p_extra and p_key ~ '^(contact_|social_link|whatsapp_|telegram_)') then array['contact.edit']
    when p_key ~ '^(card_|featured_|new_badge|nav_|results_|logo_|cursor_dot)' or p_key in ('search_page_size','similar_count') then array['design.edit']
    else array['homepage.edit']
  end $function$;
