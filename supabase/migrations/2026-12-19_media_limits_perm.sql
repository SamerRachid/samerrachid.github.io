-- 2026-12-19 · owner: the photo / video limits are changed by the main admin only, unless he gives an admin the new
-- sensitive switch x.media_limits («تغيير حدود الصور والفيديو»).
--   site and app:  extras.photo_max (new panel field), extras.video_enabled / video_max / video_max_mb / video_max_s
--   bot:           extras.intake_max_photos / intake_max_videos / intake_video_max_mb / intake_video_max_s
-- Before: video_* needed settings.edit, the intake_* ones bot.edit, photo_max fell to homepage.edit.
-- The switch is also added to the first gate of bk_admin_set_content so an admin who holds only it can save.
CREATE OR REPLACE FUNCTION public.bk_admin_key_perms(p_key text, p_extra boolean)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  select case
    when p_extra and (p_key = 'photo_max' or p_key ~ '^video_' or p_key in ('intake_max_photos','intake_max_videos','intake_video_max_mb','intake_video_max_s')) then array['x.media_limits']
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

update public.admin_perm_map set need = need || array['x.media_limits']::text[]
 where action = 'bk_admin_set_content' and not ('x.media_limits' = any(need));
