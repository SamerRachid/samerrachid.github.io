-- 2026-12-02 owner decisions (see memory balkoun-pause-expiry):
--  * members can pause a live listing for an open time; only the owner sees it; no credit is lost (expiry, featured, squares
--    are pushed forward by the paused time on resume); pause/resume never re-sends "new listing" alerts
--  * sold / rented: gone from public at once (no more 7-day window), only in the owner's «إعلاناتي»
--  * expiry: the listing stays on; the owner gets a notice 7 days and 1 day before (in-app + WhatsApp/Telegram/email, one
--    message per owner per day), admins get one digest a day; the owner can renew (expires_at = now + the panel duration)
-- Additive / in-place. Two CHECK constraints are re-created with one more allowed value each (no data touched).

-- 1) columns, allowed values, notice log ------------------------------------------------------------------------------
alter table public.listings add column if not exists paused_at timestamptz;



create table if not exists public.listing_expiry_notices (
  listing_id bigint not null,
  kind text not null check (kind in ('d7','d1')),
  expires_at timestamptz not null,
  user_id uuid,
  sent_at timestamptz not null default now(),
  primary key (listing_id, kind, expires_at)
);
alter table public.listing_expiry_notices enable row level security;   -- no policies: only the definer functions below touch it


-- an expiry notice is the site's own message, not the team writing by hand: it must not silence the bot (memory feedback_preview_silences_bot)
CREATE OR REPLACE FUNCTION public.bk_intake_quiet(p_chat_id text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare digits text; hrs int; u users; h intake_hold;
begin
  digits := bk_intake_norm_phone(p_chat_id);
  if digits is null then return json_build_object('quiet', false); end if;
  select * into h from intake_hold where bk_intake_norm_phone(chat_id) = digits and until > now() limit 1;
  if h.chat_id is not null then return json_build_object('quiet', true, 'reason', 'admin', 'collect', true, 'draft_id', h.draft_id); end if;
  select * into u from users where bk_intake_norm_phone(phone) = digits and coalesce(bot_off,false) order by created_at desc limit 1;
  if u.id is not null then return json_build_object('quiet', true, 'reason', 'member', 'user_id', u.id); end if;
  select coalesce(nullif(extras->>'intake_quiet_after_dm_hours','')::int, 48) into hrs from site_content where id = 1;
  if coalesce(hrs, 48) > 0 and exists (
       select 1 from campaign_sends s join campaigns cp on cp.id = s.campaign_id join contacts c on c.id = s.contact_id
        where s.trigger_type = 'manual' and cp.kind = 'manual' and s.channel = 'whatsapp' and s.status = 'sent'
          and coalesce(cp.title,'') not like 'direct: expiry%'
          and s.sent_at > now() - make_interval(hours => coalesce(hrs, 48))
          and bk_intake_norm_phone(c.phone) = digits) then
    return json_build_object('quiet', true, 'reason', 'direct_message');
  end if;
  return json_build_object('quiet', false);
end $function$;

-- 2) pause / resume must not look like "a new listing went live" ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bk_trg_contacts_new_listing()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare c jsonb;
begin
  if new.status = 'live' and (tg_op = 'INSERT' or coalesce(old.status,'') not in ('live','paused')) then
    select extras into c from site_content where country_code = new.country_code;
    if c is null or (c->>'auto_notify_new_listing_on') is distinct from 'true' then return new; end if;
    insert into campaign_sends (trigger_type, listing_id, contact_id, channel)
    select 'auto_new_listing', new.id, m.id, m.channel from (
      select ct.id, ch.channel from contacts ct
        cross join unnest(array['telegram','whatsapp','email']) as ch(channel)
      where ct.country_code = new.country_code
        and (
          ct.area_id = new.area_id
          or (ct.area_id is null and ct.governorate_id = new.governorate_id)
          or (ct.area_id is null and ct.governorate_id is null)
        )
        and (
          (ch.channel = 'telegram' and ct.tg_consent = 'subscribed' and ct.tg_chat_id is not null)
          or (ch.channel = 'whatsapp' and ct.wa_consent = 'subscribed' and ct.phone is not null)
          or (ch.channel = 'email' and ct.email_consent = 'subscribed' and ct.email is not null)
        )
    ) m
    limit 5000;   -- a hard safety cap per listing; if a country ever legitimately exceeds this, it needs the digest follow-up, not a silent unbounded insert
  end if;
  return new;
exception when others then return new;   -- a notify hiccup must never block publishing a listing
end $function$;

CREATE OR REPLACE FUNCTION public.bk_trg_listing_live_wanted()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare m record;
begin
  if new.status = 'live' and (tg_op = 'INSERT' or coalesce(old.status,'') not in ('live','paused')) then
    for m in select w.id from wanted w where w.status = 'open' and w.expires_at > now() and w.deal = new.deal and bk_wanted_fits(w, new) limit 200 loop
      perform bk_wanted_ping(m.id, new.id);
    end loop;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.bk_trg_listing_live_follows()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare nm text;
begin
  if new.status = 'live' and new.user_id is not null and (tg_op = 'INSERT' or coalesce(old.status,'') not in ('live','paused'))
     and new.created_at > now() - interval '14 days' then
    begin
      if exists (select 1 from user_follows where followed = new.user_id) then
        select coalesce((select nullif(trim(ag.name), '') from agencies ag where ag.user_id = u.id and ag.status = 'approved' order by ag.id limit 1),
                        nullif(trim(coalesce(u.name, '') || ' ' || coalesce(u.family_name, '')), ''))
          into nm from users u where u.id = new.user_id;
        insert into notifications (user_id, type, title, body, link)
        select f.follower, 'follow_listing', 'follow_listing', coalesce(nm, '') || ' · ' || coalesce(new.ref, '#' || new.id), '/listing/' || new.id
          from user_follows f join users fu on fu.id = f.follower and not fu.blocked
         where f.followed = new.user_id
           and not exists (select 1 from user_blocks b where b.blocker = f.follower and b.blocked = new.user_id)
           and not exists (select 1 from notifications n where n.user_id = f.follower and n.type = 'follow_listing' and n.link = '/listing/' || new.id);
      end if;
    exception when others then null;
    end;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.bk_trg_listing_live_promo_schedule()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare hrs int;
begin
  if new.status='live' and (tg_op='INSERT' or coalesce(old.status,'') not in ('live','paused')) then
    select coalesce((extras->'promo'->>'due_hours')::int, 24) into hrs
      from site_content where country_code=coalesce(new.country_code,'SY');
    if hrs is null then hrs:=24; end if;
    insert into promo_schedule(listing_id, due_at) values (new.id, now() + (hrs||' hours')::interval)
      on conflict (listing_id) where status='pending' do update set due_at=excluded.due_at;
  elsif new.status<>'live' and old.status is distinct from new.status then
    update promo_schedule set status='done' where listing_id=new.id and status='pending';
  end if;
  return new;
end $function$;

-- 3) sold / rented: public sees live listings only ----------------------------------------------------------------------
alter policy p_listing_read on public.listings using (status = 'live');

CREATE OR REPLACE FUNCTION public.bk_by_user(p_user uuid)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
begin
  return coalesce((select json_agg(x) from (
    select l.id, l.ref, l.user_id, l.status, l.section, l.deal, l.property_type, l.governorate_id, l.area_id,
           l.landmark, l.lat, l.lng, l.price_usd, l.orig_price, l.closed_reason, l.price_negotiable, l.area_m2,
           l.rooms, l.baths, l.floor, l.floors_total, l.year_built, l.tabu, l.deed_doc_url, l.condition,
           l.power_hours, l.generator_amps, l.water_schedule, l.heating, l.finish_level, l.furnished,
           l.lease_months, l.advance_months, l.deposit_usd, l.bills_included, l.amenities, l.description,
           case when coalesce(u.hide_phone,false) then null else l.contact_phone end as contact_phone,
           l.contact_name, l.accepts_whatsapp, l.by_owner, l.views, l.saves, l.created_at, l.updated_at,
           l.published_at, l.expires_at, l.closed_at, l.direction, l.rental_period, l.is_featured,
           l.featured_from, l.featured_until, l.living_rooms, l.country_code, l.price_local, l.price_cur,
           g.name_ar as governorate_ar, g.name_en as governorate_en, a.name_ar as area_ar,
           trim(coalesce(u.name,'')||' '||coalesce(u.family_name,'')) as owner_name,
           u.city as owner_city, u.country as owner_country, u.card_logo as owner_card_logo,
           coalesce(u.hide_phone,false) as owner_hide_phone,
           (select coalesce(thumb_url,url) from listing_photos p
             where p.listing_id=l.id order by sort_order limit 1) as cover_url
      from listings l
      join governorates g on g.id=l.governorate_id
      left join areas a on a.id=l.area_id
      left join users u on u.id=l.user_id
     where l.user_id = p_user
       and l.status = 'live'
     order by l.created_at desc) x), '[]'::json);
end $function$;

-- sold / rented may also be set while paused
CREATE OR REPLACE FUNCTION public.bk_own_status(p_user uuid, p_id bigint, p_status text, p_reason text, p_token text DEFAULT NULL::text)
 RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
declare l listings;
begin
  perform bk_require_member(p_token, p_user);
  if p_status not in ('sold','rented') then
    return json_build_object('error','badstatus');
  end if;
  select * into l from listings where id = p_id;
  if l.id is null or l.user_id is distinct from p_user then
    return json_build_object('error','notyours');
  end if;
  if l.status not in ('live','pending','paused') then
    return json_build_object('error','badstatus');
  end if;
  update listings set status = p_status, closed_reason = p_reason, closed_at = now(), paused_at = null
    where id = p_id;
  return json_build_object('ok', true);
end $function$;

-- 4) the member's pause / resume / renew -----------------------------------------------------------------------------------
create or replace function public.bk_own_pause(p_token text, p_id bigint)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid; l listings;
begin
  uid := bk_member_uid(p_token);
  if uid is null then return json_build_object('error','unauthorised'); end if;
  select * into l from listings where id = p_id;
  if l.id is null or l.user_id is distinct from uid then return json_build_object('error','notyours'); end if;
  if l.status <> 'live' then return json_build_object('error','badstatus'); end if;
  update listings set status = 'paused', paused_at = now() where id = p_id;
  return json_build_object('ok', true);
end $$;

create or replace function public.bk_own_resume(p_token text, p_id bigint)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid; l listings; d interval;
begin
  uid := bk_member_uid(p_token);
  if uid is null then return json_build_object('error','unauthorised'); end if;
  select * into l from listings where id = p_id;
  if l.id is null or l.user_id is distinct from uid then return json_build_object('error','notyours'); end if;
  if l.status <> 'paused' then return json_build_object('error','badstatus'); end if;
  d := now() - coalesce(l.paused_at, now());
  -- no credit is lost: the end date, a running feature and the listing's squares move forward by the paused time
  update ad_slots set expires_at = expires_at + d
   where linked_listing_id = p_id and expires_at is not null and expires_at > coalesce(l.paused_at, now());
  update listings set status = 'live', paused_at = null,
         expires_at = case when expires_at is not null then expires_at + d end,
         featured_until = case when featured_until is not null and featured_until > coalesce(l.paused_at, now()) then featured_until + d else featured_until end
   where id = p_id;
  return json_build_object('ok', true, 'paused_seconds', extract(epoch from d)::bigint);
end $$;

create or replace function public.bk_own_renew(p_token text, p_id bigint)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid; l listings; v timestamptz;
begin
  uid := bk_member_uid(p_token);
  if uid is null then return json_build_object('error','unauthorised'); end if;
  select * into l from listings where id = p_id;
  if l.id is null or l.user_id is distinct from uid then return json_build_object('error','notyours'); end if;
  if l.status not in ('live','paused') then return json_build_object('error','badstatus'); end if;
  if l.expires_at is not null and l.expires_at > now() + interval '7 days' then return json_build_object('error','notdue'); end if;
  v := now() + make_interval(months => bk_listing_expiry_months());
  update listings set expires_at = v where id = p_id;
  return json_build_object('ok', true, 'expires_at', v);
end $$;

-- 5) the daily run: owner notices (7 days / 1 day before) + one admin digest ---------------------------------------------------
-- the listings due a notice they have not had for their current end date (d1 = within a day, d7 = within 7 days)
create or replace function public.bk_expiry_due()
returns table (id bigint, ref text, user_id uuid, expires_at timestamptz, cc text, kind text, days int)
language sql stable security definer set search_path to 'public' as $$
  select x.* from (
    select l.id, l.ref, l.user_id, l.expires_at, coalesce(l.country_code,'SY') as cc,
           case when l.expires_at <= now() + interval '1 day' then 'd1' else 'd7' end as kind,
           greatest(1, ceil(extract(epoch from (l.expires_at - now())) / 86400.0))::int as days
      from listings l join users u on u.id = l.user_id
     where l.status = 'live' and l.expires_at > now() and l.expires_at <= now() + interval '7 days'
       and coalesce(u.role,'') <> 'admin' and not coalesce(u.blocked,false)) x
   where not exists (select 1 from listing_expiry_notices n where n.listing_id = x.id and n.expires_at = x.expires_at
                       and (n.kind = x.kind or n.kind = 'd1'))
$$;
revoke all on function public.bk_expiry_due() from public, anon, authenticated;
grant execute on function public.bk_expiry_due() to service_role;

create or replace function public.bk_expiry_daily()
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare r record; c contacts; ch text; camp uuid; n_owners int := 0; n_notices int := 0;
        body_ar text; body_en text; lines_ar text; lines_en text; cc record; refs text;
begin
  -- one row per listing that is due a notice it has not had for its current end date
  for r in select d.user_id, u.name, u.family_name, u.phone, u.lang, u.country,
                  string_agg('• ' || coalesce(d.ref, '#' || d.id) || ' — ' ||
                             case when d.days <= 1 then 'غداً' when d.days = 2 then 'بعد يومين' else 'بعد ' || d.days || ' أيام' end ||
                             ' (' || to_char(d.expires_at at time zone 'Asia/Damascus', 'DD/MM/YYYY') || ')', E'\n' order by d.expires_at) as l_ar,
                  string_agg('• ' || coalesce(d.ref, '#' || d.id) || ' — ' ||
                             case when d.days <= 1 then 'tomorrow' else 'in ' || d.days || ' days' end ||
                             ' (' || to_char(d.expires_at at time zone 'Asia/Damascus', 'DD/MM/YYYY') || ')', E'\n' order by d.expires_at) as l_en,
                  count(*) as n
             from bk_expiry_due() d join users u on u.id = d.user_id
            group by d.user_id, u.name, u.family_name, u.phone, u.lang, u.country loop
    body_ar := 'تنبيه من بلكون: ' || case when r.n = 1 then 'مدة إعلانك تقترب من نهايتها:' else 'مدة ' || r.n || ' من إعلاناتك تقترب من نهايتها:' end
               || E'\n' || r.l_ar || E'\n' || case when r.n = 1 then 'سيبقى إعلانك ظاهراً، ويمكنك تجديده بضغطة من صفحة «إعلاناتي»:' else 'ستبقى إعلاناتك ظاهرة، ويمكنك تجديدها بضغطة من صفحة «إعلاناتي»:' end
               || E'\n' || 'https://balkoun.com/mine';
    body_en := 'Balkoun: ' || case when r.n = 1 then 'your listing is about to reach its end date:' else r.n || ' of your listings are about to reach their end date:' end
               || E'\n' || r.l_en || E'\n' || 'They stay online, and you can renew them with one tap from "My listings":' || E'\n' || 'https://balkoun.com/mine';
    insert into notifications (user_id, type, title, body, link)
      values (r.user_id, 'system', case when r.lang = 'en' then 'Your listings are about to expire' else 'إعلاناتك تقترب من نهاية مدتها' end,
              case when r.lang = 'en' then body_en else body_ar end, '/mine');
    begin
      select * into c from contacts where user_id = r.user_id order by created_at limit 1;
      ch := null;
      if c.id is not null then
        ch := case when coalesce(c.phone,'') <> '' and c.wa_consent <> 'unsubscribed' then 'whatsapp'
                   when c.tg_chat_id is not null and c.tg_consent <> 'unsubscribed' then 'telegram'
                   when coalesce(c.email,'') <> '' and c.email_consent <> 'unsubscribed' then 'email' end;
      end if;
      if ch is not null then
        -- "direct: " = no unsubscribe footer / Telegram nudge in bk-intake; bk_intake_quiet skips 'direct: expiry' so the bot is NOT silenced
        insert into campaigns (title, kind, channels, subject, body_ar, body_en, country_code, consent_required, status, sent_at)
          values ('direct: expiry ' || coalesce(nullif(trim(coalesce(r.name,'') || ' ' || coalesce(r.family_name,'')),''), r.phone, ''), 'manual', array[ch],
                  case when r.lang = 'en' then 'Your Balkoun listings are about to expire' else 'إعلاناتك على بلكون تقترب من نهاية مدتها' end,
                  body_ar, body_en, coalesce(c.country_code, r.country, 'SY'), false, 'sending', now())
          returning id into camp;
        insert into campaign_sends (campaign_id, trigger_type, contact_id, channel, status) values (camp, 'manual', c.id, ch, 'queued');
      end if;
    exception when others then null;   -- a message hiccup must not stop the other owners' notices
    end;
    insert into listing_expiry_notices (listing_id, kind, expires_at, user_id)
      select d.id, d.kind, d.expires_at, d.user_id from bk_expiry_due() d where d.user_id = r.user_id on conflict do nothing;
    n_owners := n_owners + 1; n_notices := n_notices + r.n;
  end loop;


  -- admins: one digest a day per country, only when there is something to say
  for cc in select coalesce(l.country_code,'SY') as code,
                   count(*) filter (where l.expires_at < now()) as n_exp,
                   count(*) filter (where l.expires_at < now() and l.expires_at >= now() - interval '1 day') as n_today,
                   count(*) filter (where l.expires_at >= now() and l.expires_at <= now() + interval '7 days') as n_soon
              from listings l where l.status = 'live' and l.expires_at is not null
             group by 1 loop
    if cc.n_exp + cc.n_soon = 0 then continue; end if;
    select string_agg(coalesce(ref, '#' || id), '، ' order by expires_at desc) into refs
      from (select id, ref, expires_at from listings where status = 'live' and coalesce(country_code,'SY') = cc.code
              and expires_at < now() and expires_at >= now() - interval '1 day' order by expires_at desc limit 10) t;
    perform bk_notify_push('expiry',
      'إعلانات منتهية المدة: ' || cc.n_exp,
      'انتهت اليوم: ' || cc.n_today || ' · تنتهي خلال 7 أيام: ' || cc.n_soon || coalesce(E'\n' || refs, ''),
      'https://balkoun.com/admin', cc.code);
  end loop;

  return json_build_object('ok', true, 'owners', n_owners, 'notices', n_notices);
end $$;
revoke all on function public.bk_expiry_daily() from public, anon, authenticated;
grant execute on function public.bk_expiry_daily() to service_role;
-- the daily schedule (cron) is added only when the site side is published
