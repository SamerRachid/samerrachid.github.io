-- 2026-12-20  Currency display model (panel: «العملات وعرض الأسعار», the rate card on the first page).
-- Backward compatible: the site as it is today keeps working with or without this file.
--   1. the panel's cur_* settings (cur_model, cur_main, cur_show, cur_rate_log) need settings.edit, like syp_rate
--   2. wanted-budget matching knows the new lira (SYN = old / 100) and, for Syria, follows the panel's rate
--   3. when the panel's rate changes, the dollar figure of every lira-priced listing follows it
--      (price_usd drives the price filter, the sort and the wanted matching; the seller's own lira figure never moves).
--      No price-history row and no «price cut» badge for that, and updated_at stays as it was.

-- 1 ───────────────────────────────────────────────────────────────────────────
create or replace function public.bk_admin_key_perms(p_key text, p_extra boolean)
 returns text[]
 language sql
 immutable
 set search_path to 'public', 'extensions'
as $function$
  select case
    when p_extra and (p_key in ('photo_max','photo_max_admin') or p_key ~ '^video_' or p_key in ('intake_max_photos','intake_max_videos','intake_video_max_mb','intake_video_max_s')) then array['x.media_limits']
    when p_extra and p_key ~ '^cur_' then array['settings.edit']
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

-- 2 ───────────────────────────────────────────────────────────────────────────
create or replace function public.bk_wanted_rate(p_cc text, p_cur text)
 returns numeric
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case
    when coalesce(p_cur,'USD') = 'USD' then 1::numeric
    -- Syria: the panel's rate (old lira for one dollar) is the one the site shows; the new lira is that / 100
    when coalesce(p_cc,'SY') = 'SY' and p_cur in ('SYP','SYN') then
      coalesce(nullif((select s.syp_rate::numeric from site_content s where s.id = 1), 0),
               nullif((select (c.rates->>'SYP')::numeric from countries c where c.code = 'SY'), 0))
        / case when p_cur = 'SYN' then 100 else 1 end
    else
      coalesce(nullif((select (c.rates->>p_cur)::numeric from countries c where c.code = coalesce(p_cc,'SY')), 0),
               case when p_cur = 'SYP' then nullif((select s.syp_rate::numeric from site_content s where s.id = 1), 0) end)
  end
$function$;

-- 3 ───────────────────────────────────────────────────────────────────────────
create or replace function public.keep_price()
 returns trigger
 language plpgsql
 set search_path to 'public', 'extensions'
as $function$
begin
  if TG_OP = 'INSERT' then
    new.orig_price := new.price_usd;
  elsif new.price_usd is distinct from old.price_usd then
    if coalesce(current_setting('bk.rate_recalc', true), '') = '1' then
      -- the exchange rate moved, the seller's own figure did not: no history row, and the «was» price moves with it
      if old.orig_price is not null and coalesce(old.price_usd, 0) > 0 and new.price_usd is not null then
        new.orig_price := case when old.orig_price = old.price_usd then new.price_usd
                               else greatest(1, round(old.orig_price::numeric * new.price_usd / old.price_usd))::int end;
      end if;
    else
      insert into price_history (listing_id, old_price, new_price)
        values (old.id, old.price_usd, new.price_usd);
      new.orig_price := coalesce(old.orig_price, old.price_usd);
    end if;
  end if;
  return new;
end $function$;

create or replace function public.bk_touch_listing()
 returns trigger
 language plpgsql
as $function$
begin
  if coalesce(current_setting('bk.rate_recalc', true), '') = '1' then
    new.updated_at := old.updated_at;   -- a rate change is not an edit of the listing
    return new;
  end if;
  if (to_jsonb(new) - 'views' - 'saves' - 'contacts' - 'updated_at' - 'expires_at') = (to_jsonb(old) - 'views' - 'saves' - 'contacts' - 'updated_at' - 'expires_at')
    then new.updated_at := old.updated_at;
    else new.updated_at := now(); end if;
  return new;
end $function$;

-- every lira-priced listing in Syria: its dollar figure at the given rate (old lira for one dollar)
create or replace function public.bk_rate_recalc_run(p_rate numeric)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare n int := 0;
begin
  if coalesce(p_rate, 0) <= 0 then return 0; end if;
  perform set_config('bk.rate_recalc', '1', true);
  with calc as (
    select l.id, greatest(1, round(l.price_local / case when l.price_cur = 'SYN' then p_rate / 100 else p_rate end))::int as usd
      from listings l
     where coalesce(l.country_code, 'SY') = 'SY' and l.price_cur in ('SYP','SYN') and l.price_local > 0 and l.price_usd is not null)
  update listings l
     set price_usd = c.usd,
         deposit_usd = case when l.deposit_usd > 0 and l.price_usd > 0 then greatest(1, round(l.deposit_usd::numeric * c.usd / l.price_usd))::int else l.deposit_usd end
    from calc c
   where c.id = l.id and l.price_usd is distinct from c.usd;
  get diagnostics n = row_count;
  perform set_config('bk.rate_recalc', '', true);
  return n;
end $function$;

create or replace function public.bk_trg_rate_recalc()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
begin
  perform public.bk_rate_recalc_run(new.syp_rate::numeric);
  return new;
end $function$;

revoke all on function public.bk_rate_recalc_run(numeric) from public, anon, authenticated;
revoke all on function public.bk_trg_rate_recalc() from public, anon, authenticated;

drop trigger if exists trg_rate_recalc on public.site_content;
create trigger trg_rate_recalc after update of syp_rate on public.site_content
  for each row when (new.id = 1 and new.syp_rate is distinct from old.syp_rate and new.syp_rate > 0)
  execute function public.bk_trg_rate_recalc();

-- once: the lira listings still carry dollars from an older rate
select public.bk_rate_recalc_run((select syp_rate::numeric from public.site_content where id = 1));

-- 4 ───────────────────────────────────────────────────────────────────────────
-- 2026-12-21  The dollar-priced listings: they keep following the dollar until the team fixes each one in lira, after
-- talking to its owner. The panel lists them (الإعلانات ← العرض ← «مسعّرة بالدولار») and converts one at a time.
-- A conversion is not a price cut: no history row, no «was» price, no notification, updated_at as it was.
create or replace function public.bk_admin_usd_listings(p_token text, p_limit integer default 5000)
 returns json
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare uid uuid; res json;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, array['listings_view','listings_edit','listings_delete']::text[], 'bk_admin_usd_listings', 'SY', false, null, 'SY');
  select json_build_object(
    'rate', (select s.syp_rate from site_content s where s.id = 1),
    'usd',  (select count(*) from listings l where coalesce(l.country_code,'SY') = 'SY' and l.status in ('live','pending','hidden') and l.price_usd > 0 and l.price_cur is null),
    'lira', (select count(*) from listings l where coalesce(l.country_code,'SY') = 'SY' and l.status in ('live','pending','hidden') and l.price_cur is not null and l.price_local > 0),
    'rows', case when coalesce(p_limit, 0) <= 0 then '[]'::json else coalesce((select json_agg(row_to_json(x)) from (
        select l.id, l.ref, l.status, l.deal, l.property_type, l.price_usd, l.area_m2, l.price_unit, l.price_unit_value, l.created_at, l.contact_phone, l.country_code,
               g.name_ar as gov, a.name_ar as area,
               trim(coalesce(u.name,'')||' '||coalesce(u.family_name,'')) as poster_name, u.phone as poster_phone, u.id as poster_id,
               (select ag.name from agencies ag where ag.user_id = l.user_id and ag.status = 'approved' limit 1) as agency_name,
               (select coalesce(nullif(ph.thumb_url,''), ph.url) from listing_photos ph where ph.listing_id = l.id and coalesce(ph.kind,'photo') = 'photo' order by ph.sort_order, ph.id limit 1) as cover
          from listings l join governorates g on g.id = l.governorate_id left join areas a on a.id = l.area_id left join users u on u.id = l.user_id
         where coalesce(l.country_code,'SY') = 'SY' and l.status in ('live','pending','hidden') and l.price_usd > 0 and l.price_cur is null
         order by l.created_at desc, l.id desc
         limit least(p_limit, 5000)) x), '[]'::json) end
  ) into res;
  return res;
end $function$;

-- p_amount is what the panel shows in the box: the whole price, or the price of one metre / dunam for a per-unit listing
create or replace function public.bk_admin_listing_to_lira(p_token text, p_id bigint, p_amount numeric, p_cur text default 'SYN')
 returns json
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare uid uuid; l listings; rate numeric; mult numeric; per numeric; tot numeric; usd int; cc text;
begin
  uid := bk_admin_uid(p_token);
  select * into l from listings where id = p_id;
  cc := coalesce(l.country_code, 'SY');
  perform public.bk_admin_need(uid, array['listings_edit']::text[], 'bk_admin_listing_to_lira', cc, false, null, cc);
  if l.id is null then return json_build_object('error','nolisting'); end if;
  if cc <> 'SY' then return json_build_object('error','country'); end if;
  if l.price_cur is not null then return json_build_object('error','already'); end if;
  if coalesce(l.price_usd, 0) <= 0 then return json_build_object('error','noprice'); end if;
  if p_cur is null or p_cur not in ('SYN','SYP') then return json_build_object('error','cur'); end if;
  if coalesce(p_amount, 0) <= 0 then return json_build_object('error','amount'); end if;
  select s.syp_rate::numeric into rate from site_content s where s.id = 1;
  if coalesce(rate, 0) <= 0 then return json_build_object('error','norate'); end if;
  mult := case when p_cur = 'SYN' then rate / 100 else rate end;
  if l.price_unit in ('m2','dunam') and l.price_unit_value > 0 and l.area_m2 > 0 and l.deal is distinct from 'rent' then
    per := p_amount; tot := round(per * case l.price_unit when 'm2' then l.area_m2 else l.area_m2 / 1000.0 end);
  else
    per := null; tot := round(p_amount);
  end if;
  usd := greatest(1, round(tot / mult))::int;
  -- a figure five times away from the dollar price is a slip (old lira typed as new, a missing zero), not an agreed price
  if usd > l.price_usd * 5 or usd * 5 < l.price_usd then return json_build_object('error','far','price_usd',usd,'was',l.price_usd); end if;
  perform public.bk_admin_need(uid, array['listings_edit']::text[], 'bk_admin_listing_to_lira', cc, true,
          left(p_id::text||' '||coalesce(l.ref,'')||': $'||l.price_usd||' -> '||tot||' '||p_cur, 300), cc);
  perform set_config('bk.rate_recalc', '1', true);
  update listings set price_local = tot, price_cur = p_cur, price_usd = usd,
         price_unit_value = case when per is not null then per else price_unit_value end
   where id = p_id;
  perform set_config('bk.rate_recalc', '', true);
  return json_build_object('ok', true, 'price_usd', usd, 'price_local', tot, 'price_cur', p_cur);
end $function$;

revoke all on function public.bk_admin_usd_listings(text, integer) from public;
revoke all on function public.bk_admin_listing_to_lira(text, bigint, numeric, text) from public;
grant execute on function public.bk_admin_usd_listings(text, integer) to anon, authenticated, service_role;
grant execute on function public.bk_admin_listing_to_lira(text, bigint, numeric, text) to anon, authenticated, service_role;
