-- 2026-11-28 owner: "full control" over admin permissions (permissions v2).
-- Permission keys are now  <page>.<level>  (view / edit / delete; a higher level always includes the lower ones)
-- plus separate sensitive switches  x.<name>. The super admin holds everything. Old keys (listings_edit, …) are
-- translated by bk_perm_legacy_tr only as a safety net for any call that has no row in admin_perm_map.
-- Every bk_admin_* function names itself in bk_admin_need(…, '<function>', …); admin_perm_map says exactly which
-- keys that function needs, so one table decides every permission, and it can be changed without touching the
-- functions. Permissions are read live on every call, so a change made by the super admin applies at once.

-- 1. helpers ------------------------------------------------------------------------------------------------------
create or replace function public.bk_perm_expand(p text[]) returns text[] language sql immutable
set search_path to 'public' as $$
  select coalesce(array_agg(distinct k order by k), '{}') from (
    select x as k from unnest(coalesce(p,'{}')) x where x ~ '^[a-z_]+\.[a-z_]+$'
    union select split_part(x,'.',1)||'.view' from unnest(coalesce(p,'{}')) x where x ~ '\.(edit|delete|use)$' and x !~ '^x\.'
    union select split_part(x,'.',1)||'.edit' from unnest(coalesce(p,'{}')) x where x ~ '\.delete$' and x !~ '^x\.'
  ) s $$;

create or replace function public.bk_perm_legacy_tr(p text[]) returns text[] language sql immutable
set search_path to 'public' as $$
  select coalesce(array_agg(distinct m.n), '{}') from unnest(coalesce(p,'{}')) t(k) join (values
    ('listings_view','listings.view'),('listings_edit','listings.edit'),('listings_delete','listings.delete'),
    ('wanted','wanted.edit'),('intake','intake.edit'),('reports','reports.edit'),('reviews','reviews.edit'),
    ('users_view','users.view'),('users_edit','users.edit'),('users_delete','users.delete'),
    ('passwords','x.passwords'),('verify','x.verify'),('login_as','x.login_as'),('agencies','agencies.edit'),
    ('feedback','feedback.edit'),('tickets','tickets.edit'),('notify','msgs.edit'),('campaigns','campaigns.edit'),
    ('featured','featured.edit'),('social','social.edit'),('ads','ads.edit'),('engage','engage.edit'),
    ('projects','projects.edit'),('rewards','rewards.edit'),('homepage','homepage.edit'),('design','design.edit'),
    ('contact','contact.edit'),('geo','geo.edit'),('types','types.edit'),('stats','stats.view'),
    ('settings','settings.edit'),('bot_cfg','bot.edit'),('storage','storage.edit'),('audit','audit.view')
  ) m(o,n) on m.o = t.k $$;

create or replace function public.bk_admin_has(p_uid uuid, p_keys text[]) returns boolean language sql stable security definer
set search_path to 'public' as $$
  select coalesce((select coalesce(is_super_admin,false) or coalesce(permissions,'{}') && p_keys from users where id = p_uid and role = 'admin'), false) $$;

-- admins' keys are always stored expanded (edit ⇒ view, delete ⇒ edit + view), whoever writes them
create or replace function public.bk_trg_admin_perms_expand() returns trigger language plpgsql
set search_path to 'public' as $$
begin
  if new.permissions is not null then new.permissions := bk_perm_expand(new.permissions); end if;
  return new;
end $$;
drop trigger if exists trg_admin_perms_expand on public.users;
create trigger trg_admin_perms_expand before insert or update of permissions on public.users
  for each row when (new.role = 'admin') execute function public.bk_trg_admin_perms_expand();

-- 2. the map: function -> keys it needs (any one of them) ---------------------------------------------------------
create table if not exists public.admin_perm_map (action text primary key, need text[] not null, note text);
alter table public.admin_perm_map enable row level security;   -- read only by security-definer functions
revoke all on public.admin_perm_map from anon, authenticated;

insert into public.admin_perm_map (action, need) values
 ('bk_admin_ad_country','{ads.edit}'),('bk_admin_ad_layout','{ads.edit}'),('bk_admin_save_ad','{ads.edit}'),
 ('bk_admin_move_ad','{ads.edit}'),('bk_admin_delete_ad','{ads.delete}'),('bk_admin_placement_ad_save','{ads.edit}'),
 ('bk_admin_list_ads','{ads.view,homepage.view}'),
 ('bk_admin_agencies','{agencies.view}'),('bk_admin_agency_get','{agencies.view}'),('bk_admin_agency_save','{agencies.edit}'),
 ('bk_admin_agency_set','{agencies.edit}'),('bk_admin_set_agency_auto','{agencies.edit}'),
 ('bk_admin_services','{services.view}'),('bk_admin_service_save','{services.edit}'),('bk_admin_service_cat_save','{services.edit}'),
 ('bk_admin_service_review_hide','{services.edit}'),
 ('bk_admin_analytics','{stats.view}'),('bk_admin_visitors_now','{stats.view}'),('bk_admin_user_activity','{stats.view}'),
 ('bk_admin_storage_usage','{storage.view,stats.view}'),
 ('bk_admin_listing_perf','{lperf.view}'),('bk_admin_listing_stats','{lperf.view}'),
 ('bk_admin_area_delete','{geo.delete}'),('bk_admin_area_save','{geo.edit}'),('bk_admin_area_set_coords','{geo.edit}'),
 ('bk_admin_area_suggest_apply','{geo.edit}'),('bk_admin_area_suggestions','{geo.view}'),('bk_admin_areas_map','{geo.view}'),
 ('bk_admin_listings_map_status','{geo.view}'),('bk_admin_gov_add','{geo.edit}'),('bk_admin_gov_save','{geo.edit}'),
 ('bk_admin_merge_gov','{geo.delete}'),('bk_admin_map_fallback_set','{geo.edit}'),
 ('bk_admin_audit','{audit.view}'),
 ('bk_admin_block_user','{x.block}'),
 ('bk_admin_booking_dates','{engage.view}'),('bk_admin_booking_report','{engage.view}'),('bk_admin_booking_save','{engage.edit}'),
 ('bk_admin_booking_stop','{engage.edit}'),('bk_admin_engage','{engage.edit}'),('bk_admin_engage_end','{engage.edit}'),
 ('bk_admin_engagement_update','{engage.edit}'),('bk_admin_engagements','{engage.view}'),('bk_admin_placements','{engage.view}'),
 ('bk_admin_wait_add','{engage.edit}'),
 ('bk_admin_campaigns','{campaigns.view}'),('bk_admin_campaign_stats','{campaigns.view}'),('bk_admin_campaign_audience_count','{campaigns.view}'),
 ('bk_admin_campaign_save','{campaigns.edit}'),('bk_admin_campaign_delete','{campaigns.delete}'),('bk_admin_campaign_send','{x.broadcast}'),
 ('bk_admin_contacts','{campaigns.view}'),('bk_admin_contact_channels','{campaigns.view}'),('bk_admin_contact_save','{campaigns.edit}'),
 ('bk_admin_contacts_import','{campaigns.edit}'),('bk_admin_contact_delete','{campaigns.delete}'),
 ('bk_admin_outreach_list','{outreach.view}'),('bk_admin_outreach_save','{outreach.edit}'),('bk_admin_outreach_delete','{outreach.delete}'),
 ('bk_admin_card_logos','{users.view}'),('bk_admin_get_user','{users.view}'),('bk_admin_deleted_users','{users.view}'),
 ('bk_admin_create_member','{users.edit}'),('bk_admin_edit_user','{users.edit}'),('bk_admin_clear_avatar','{users.edit}'),
 ('bk_admin_clear_bio','{users.edit}'),('bk_admin_set_account_type','{users.edit}'),('bk_admin_set_bot_off','{users.edit}'),
 ('bk_admin_set_card_logo','{users.edit}'),('bk_admin_set_level','{users.edit}'),('bk_admin_set_skip_review','{users.edit}'),
 ('bk_admin_delete_user','{users.delete}'),
 ('bk_admin_reset_password','{x.passwords}'),('bk_admin_login_as','{x.login_as}'),
 ('bk_admin_verify_list','{x.verify}'),('bk_admin_verify_set','{x.verify}'),
 ('bk_admin_house_accounts','{house.view}'),
 ('bk_admin_direct_messages','{msgs.view}'),('bk_admin_message_contact','{msgs.edit}'),('bk_admin_send_notification','{msgs.edit}'),
 ('bk_admin_deed_save','{types.edit}'),
 ('bk_admin_draft_get','{homepage.view,design.view,contact.view,ads.view}'),('bk_admin_version_get','{homepage.view,design.view,contact.view,ads.view}'),
 ('bk_admin_versions','{homepage.view,design.view,contact.view,ads.view}'),
 ('bk_admin_draft_put','{homepage.edit,design.edit,contact.edit,ads.edit}'),('bk_admin_publish','{homepage.edit,design.edit,contact.edit,ads.edit}'),
 ('bk_admin_set_content','{homepage.edit,design.edit,contact.edit,settings.edit,bot.edit,types.edit,social.edit,x.verify,campaigns.edit,listings.edit,storage.edit,ads.edit,rewards.edit,geo.edit}'),
 ('bk_admin_listing','{listings.view}'),('bk_admin_listings_page','{listings.view}'),('bk_admin_deleted_listings','{listings.view}'),
 ('bk_admin_duplicate_listings','{listings.view}'),('bk_admin_edit_listing','{listings.edit}'),('bk_admin_set_status','{listings.edit}'),
 ('bk_admin_delete_listing','{listings.delete}'),
 ('bk_admin_photos','{photos.view}'),('bk_admin_media_used','{photos.view}'),('bk_admin_video_list','{photos.view}'),
 ('bk_admin_photo_add','{photos.edit}'),('bk_admin_photo_order','{photos.edit}'),('bk_admin_photo_set_poster','{photos.edit}'),
 ('bk_admin_photo_del','{photos.delete}'),
 ('bk_admin_feature_listing','{featured.edit}'),('bk_admin_unfeature_listing','{featured.edit}'),('bk_admin_promote','{featured.edit}'),
 ('bk_admin_promote_end','{featured.edit}'),('bk_admin_list_featured','{featured.view}'),('bk_admin_promo_info','{featured.view,social.view}'),
 ('bk_admin_list_promos','{social.view}'),('bk_admin_promo_due','{social.view}'),('bk_admin_promo_settings_get','{social.view}'),
 ('bk_admin_promo_mark_done','{social.edit}'),('bk_admin_promo_settings_set','{social.edit}'),
 ('bk_admin_get_settings','{settings.view}'),('bk_admin_set_approval_mode','{settings.edit}'),('bk_admin_notify_test','{settings.edit}'),
 ('bk_admin_inquiries','{inquiries.view}'),
 ('bk_admin_intake','{intake.view}'),('bk_admin_intake_can','{intake.view}'),('bk_admin_intake_holds','{intake.view}'),
 ('bk_admin_intake_hold','{intake.edit}'),('bk_admin_intake_set','{intake.edit}'),('bk_admin_intake_delete','{intake.delete}'),
 ('bk_admin_projects','{projects.view}'),('bk_admin_project_leads','{projects.view}'),('bk_admin_project_save','{projects.edit}'),
 ('bk_admin_project_lead_set','{projects.edit}'),('bk_admin_project_delete','{projects.delete}'),
 ('bk_admin_reply','{feedback.edit,reports.edit}'),('bk_admin_set_solved','{feedback.edit,reports.edit}'),
 ('bk_admin_set_priority','{feedback.edit,reports.edit,tickets.edit}'),
 ('bk_admin_delete_feedback','{feedback.delete}'),('bk_admin_delete_report','{reports.delete}'),
 ('bk_admin_reviews','{reviews.view}'),('bk_admin_review_set','{reviews.edit}'),('bk_admin_delete_review','{reviews.delete}'),
 ('bk_admin_rewards','{rewards.view}'),('bk_admin_reward_adjust','{rewards.edit}'),
 ('bk_admin_storage_report','{storage.view}'),
 ('bk_admin_tickets','{tickets.view}'),('bk_admin_ticket_add','{tickets.edit}'),('bk_admin_ticket_from','{tickets.edit}'),
 ('bk_admin_ticket_set','{tickets.edit}'),('bk_admin_ticket_delete','{tickets.delete}'),
 ('bk_admin_wanted','{wanted.view}'),('bk_admin_wanted_edit','{wanted.edit}'),('bk_admin_wanted_send','{wanted.edit}'),
 ('bk_admin_wanted_set','{wanted.edit}'),('bk_admin_wanted_delete','{wanted.delete}')
on conflict (action) do update set need = excluded.need;

-- 3. the one check every admin function goes through ---------------------------------------------------------------
create or replace function public.bk_admin_need(p_uid uuid, p_perms text[], p_action text, p_cc text, p_write boolean, p_target text, p_audit_cc text)
returns void language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare su boolean; pm text[]; nm text; nd text[];
begin
  select coalesce(is_super_admin,false), coalesce(permissions,'{}'::text[]), trim(coalesce(name,'')||' '||coalesce(family_name,''))
    into su, pm, nm from users where id = p_uid;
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

-- 4. functions that check permissions on their own ---------------------------------------------------------------
create or replace function public.bk_admin_can(p_token text, p_perms text[]) returns boolean language plpgsql security definer
set search_path to 'public', 'extensions' as $function$
declare uid uuid;
begin
  begin uid := bk_admin_uid(p_token); exception when others then return false; end;
  return bk_admin_has(uid, p_perms || bk_perm_legacy_tr(p_perms));
end $function$;

-- files: deleting or moving to the trash. Listing photos need «مكتبة الوسائط: حذف» (no longer «تعديل الإعلانات»).
create or replace function public.bk_admin_can_path(p_token text, p_path text) returns boolean language plpgsql security definer
set search_path to 'public', 'extensions' as $function$
declare uid uuid; f1 text; f2 text; f3 text; folder text; lid text; cc text; own boolean := false; need text[];
begin
  begin uid := bk_admin_uid(p_token); exception when others then return false; end;
  f1 := split_part(p_path,'/',1); f2 := split_part(p_path,'/',2); f3 := split_part(p_path,'/',3);
  folder := case when f1 in ('photos','videos') then f2 else f1 end;
  if f1 = 'trash' then need := array['storage.delete'];
  elsif f1 ~ '^[0-9]+$' or (f1 in ('photos','videos') and f2 = 'listings') then
    lid := case when f1 ~ '^[0-9]+$' then f1 else f3 end;
    need := array['photos.delete','storage.delete'];
    select coalesce(country_code,'SY'), (user_id = uid) into cc, own from listings where id::text = lid;
    if coalesce(own,false) then return true; end if;   -- the admin's own listing, posted from the site
  elsif folder = 'ads' then need := array['ads.delete','storage.delete'];
  elsif folder in ('banners','banner','background','hero') then need := array['homepage.edit','design.edit','storage.delete'];
  elsif folder = 'avatars' then
    if p_path like 'avatars/' || uid::text || '-%' then return true; end if;   -- the admin's own photo
    need := array['users.edit','storage.delete'];
  elsif folder = 'projects' then need := array['projects.delete','storage.delete'];
  else need := array['storage.delete','photos.delete'];   -- the media library's other folders
  end if;
  return bk_admin_has(uid, need) and (cc is null or bk_admin_country_ok(uid, cc));
end $function$;

-- site settings keys -> the page that owns them (edit level)
create or replace function public.bk_admin_key_perms(p_key text, p_extra boolean) returns text[] language sql immutable
set search_path to 'public', 'extensions' as $function$
  select case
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

-- in-place edits of longer functions: swap the old keys for the new ones (fails loudly if a pattern is not found)
do $do$
declare d text; f text[];
begin
  foreach f slice 1 in array array[
    array[$q$public.bk_admin_data(text,text)$q$,$q$array['listings_view','listings_edit','listings_delete']$q$,$q$array['listings.view']$q$],
    array[$q$public.bk_admin_data(text,text)$q$,$q$array['users_view','users_edit','users_delete']$q$,$q$array['users.view']$q$],
    array[$q$public.bk_admin_data(text,text)$q$,$q$pm && array['reports'] then$q$,$q$pm && array['reports.view'] then$q$],
    array[$q$public.bk_admin_data(text,text)$q$,$q$pm && array['feedback'] then$q$,$q$pm && array['feedback.view'] then$q$],
    array[$q$public.bk_admin_search(text,text,text)$q$,$q$array['listings_view','listings_edit','listings_delete']$q$,$q$array['listings.view']$q$],
    array[$q$public.bk_admin_search(text,text,text)$q$,$q$array['users_view','users_edit','users_delete']$q$,$q$array['users.view']$q$],
    array[$q$public.bk_admin_search(text,text,text)$q$,$q$pm && array['agencies'] then$q$,$q$pm && array['agencies.view'] then$q$],
    array[$q$public.bk_admin_search(text,text,text)$q$,$q$pm && array['wanted'] then$q$,$q$pm && array['wanted.view'] then$q$],
    array[$q$public.bk_admin_search(text,text,text)$q$,$q$pm && array['intake'] then$q$,$q$pm && array['intake.view'] then$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$pm && array['listings_view','listings_edit','listings_delete']$q$,$q$pm && array['listings.view']$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'agencies' = any(pm)$q$,$q$'agencies.view' = any(pm)$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'wanted' = any(pm)$q$,$q$'wanted.view' = any(pm)$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'intake' = any(pm)$q$,$q$'intake.view' = any(pm)$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'verify' = any(pm)$q$,$q$'x.verify' = any(pm)$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'reports' = any(pm)$q$,$q$'reports.view' = any(pm)$q$],
    array[$q$public.bk_admin_todo(text,text)$q$,$q$'feedback' = any(pm)$q$,$q$'feedback.view' = any(pm)$q$],
    array[$q$public.bk_feedback(text,text,text,text,uuid,text,text)$q$,$q$'feedback' = any($q$,$q$'feedback.view' = any($q$],
    array[$q$public.bk_report(bigint,text,text,uuid,text)$q$,$q$'reports' = any($q$,$q$'reports.view' = any($q$],
    array[$q$public.bk_admin_send_notification(text,uuid,boolean,text,text,text)$q$,$q$if length(trim(coalesce(p_title,'')))<1 then raise exception 'title required'; end if;$q$,$q$if coalesce(p_all,false) and not bk_admin_has(uid, array['x.broadcast']) then raise exception 'forbidden: missing permission x.broadcast'; end if; if length(trim(coalesce(p_title,'')))<1 then raise exception 'title required'; end if;$q$],
    array[$q$public.bk_notify_pending()$q$,$q$where u.role = 'admin' and u.tg_chat_id is not null and u.notify_tg$q$,$q$where u.role = 'admin' and u.tg_chat_id is not null and u.notify_tg and (coalesce(u.is_super_admin,false) or coalesce(u.permissions,'{}') && (case n.event when 'feedback' then array['feedback.view'] when 'report' then array['reports.view'] when 'verify' then array['x.verify'] when 'intake' then array['intake.view'] when 'wanted' then array['wanted.view'] when 'agency' then array['agencies.view'] when 'listing' then array['listings.view'] else array['__none__'] end))$q$]
  ] loop
    d := pg_get_functiondef(f[1]::regprocedure);
    if position(f[2] in d) = 0 then raise exception 'pattern not found in %: %', f[1], f[2]; end if;
    execute replace(d, f[2], f[3]);
  end loop;
end $do$;

-- 5. move today's admins to the new keys with the smallest set (owner reviews and adds from the panel)
update public.users set permissions = array['listings.edit','wanted.edit','reviews.edit','users.edit','agencies.edit','services.edit']
 where role = 'admin' and not coalesce(is_super_admin,false) and name = 'zeinab' and family_name = 'Mohammad';
update public.users set permissions = bk_perm_legacy_tr(permissions)
 where role = 'admin' and not coalesce(is_super_admin,false) and exists (select 1 from unnest(coalesce(permissions,'{}')) k where k !~ '\.');
