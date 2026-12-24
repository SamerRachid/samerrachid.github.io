-- 2026-12-23 (owner: «جرس الموقع والتطبيق»): two bell alerts, no WhatsApp, no cost.
--   1. saved-search alert: new live listings that match a member's saved search → one bell notice per search (with the count).
--   2. «لسا متاح؟»: every N days the owner of a live listing is asked on the bell whether it is still available. BUILT BUT OFF.
-- The price-change alert to people who saved a listing already exists (bk_edit / bk_admin_edit_listing → type 'price').
-- Panel switches (site_content.extras of the listing's country): search_alerts_on (default on), search_alert_gap_h (default 6),
--   avail_check_on (default OFF), avail_check_days (default 30).
-- NOT APPLIED YET: goes in with the site release, on the owner's «انشر». The cron line at the bottom starts the alerts.

-- the bell table only takes the kinds it knows: add the two new ones (found by the rolled-back dry run, 2026-12-24)
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type = any (array['reply','price','admin_msg','admin_alert','system','wanted_match','wanted_listing','search_alert','avail_check']));

-- ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.bk_extra(p_country text, p_key text)
 returns text language sql stable security definer set search_path to 'public'
as $function$
  select nullif(s.extras->>p_key, '') from site_content s
   where (coalesce(nullif(p_country,''),'SY') = 'SY' and s.id = 1) or s.country_code = p_country
   order by (s.id = 1) desc limit 1
$function$;
revoke all on function public.bk_extra(text, text) from public, anon, authenticated;

-- ── 1. saved-search alerts ───────────────────────────────────────────────────────────────────────────────────────────
-- A saved search holds the page's filter object as it was (govs, types, deal, pmin …). The site adds «_srv»: the country,
-- the land / commercial type lists and each ticked feature as its words; older rows have none and fall back to what the
-- database knows.
create or replace function public.bk_saved_search_alerts()
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare s record; f jsonb; sv jsonb; cc text; land text[]; comm text[]; d_land text[]; d_comm text[];
        p public.bk_srch_p; since timestamptz; n int; gap int; n_searches int := 0; n_sent int := 0; n_err int := 0; last_err text;
begin
  d_land := array(select distinct property_type from listings where section = 'land' and property_type is not null);
  d_comm := array(select distinct property_type from listings where section = 'commercial' and property_type is not null);
  for s in select ss.*, u.lang from saved_searches ss join users u on u.id = ss.user_id and not u.blocked
            where ss.alerts and jsonb_typeof(ss.filters) = 'object'
              -- the same search saved several times by one member: one notice (the oldest copy), not one per copy
              and not exists (select 1 from saved_searches d where d.user_id = ss.user_id and d.alerts and d.id < ss.id
                               and (d.filters - '_srv' - 'page' - 'sort') = (ss.filters - '_srv' - 'page' - 'sort'))
            order by ss.id loop
    begin
      f := s.filters; sv := case when jsonb_typeof(f->'_srv') = 'object' then f->'_srv' else '{}'::jsonb end;
      cc := coalesce(nullif(sv->>'cc',''),
                     (select g.country_code from governorates g
                       where g.name_ar = nullif(f->>'g','') or (jsonb_typeof(f->'govs') = 'array' and f->'govs' ? g.name_ar) limit 1), 'SY');
      if coalesce(bk_extra(cc, 'search_alerts_on'), 'true') in ('false','0') then continue; end if;
      gap := greatest(1, least(168, coalesce(nullif(bk_extra(cc, 'search_alert_gap_h'), '')::numeric::int, 6)));
      if s.last_sent_at is not null and s.last_sent_at > now() - make_interval(hours => gap) then continue; end if;
      n_searches := n_searches + 1;
      land := case when jsonb_typeof(sv->'land') = 'array' then array(select jsonb_array_elements_text(sv->'land')) else d_land end;
      comm := case when jsonb_typeof(sv->'comm') = 'array' then array(select jsonb_array_elements_text(sv->'comm')) else d_comm end;
      -- the page keeps ticked features as keys (h0, l3); the server reads word groups, which «_srv.am» carries
      f := (f - 'am' - '_srv') || case when jsonb_typeof(sv->'am') = 'array' and jsonb_array_length(sv->'am') > 0 then jsonb_build_object('am', sv->'am') else '{}'::jsonb end;
      -- a search saved with ticked features but without their words cannot be matched: no alert rather than a wrong one
      if jsonb_typeof(s.filters->'am') = 'array' and jsonb_array_length(s.filters->'am') > 0 and not (f ? 'am') then continue; end if;
      p := bk_srch_parse(f, land, comm, coalesce(nullif(sv->>'rm','')::int, 7));
      -- listings that went live since the last notice (never further back than 7 days), not the member's own
      since := greatest(coalesce(s.last_sent_at, s.created_at), now() - interval '7 days');
      select count(*) into n from v_listings v
       where v.country_code = cc and v.status = 'live' and coalesce(v.published_at, v.created_at) > since
         and v.user_id is distinct from s.user_id
         and not exists (select 1 from user_blocks b where b.blocker = s.user_id and b.blocked = v.user_id)
         and bk_srch_ok(v, p);
      if n > 0 then
        delete from notifications where user_id = s.user_id and type = 'search_alert' and link like '/searches?run=' || s.id || '&%' and not is_read;   -- one live notice per search
        -- the title is a real line (an older copy of the page shows it as it is); the page rewrites it in the viewer's language from the count in the link
        insert into notifications (user_id, type, title, body, link)
          values (s.user_id, 'search_alert',
                  case when s.lang = 'en' then case when n = 1 then '1 new listing matches your saved search' else n || ' new listings match your saved search' end
                       when s.lang = 'de' then case when n = 1 then '1 neue Anzeige passt zu Ihrer gespeicherten Suche' else n || ' neue Anzeigen passen zu Ihrer gespeicherten Suche' end
                       else case when n = 1 then 'إعلان جديد يطابق بحثك المحفوظ' when n = 2 then 'إعلانان جديدان يطابقان بحثك المحفوظ'
                                 when n <= 10 then n || ' إعلانات جديدة تطابق بحثك المحفوظ' else n || ' إعلاناً جديداً يطابق بحثك المحفوظ' end end,
                  coalesce(s.label, ''), '/searches?run=' || s.id || '&n=' || n);
        update saved_searches set last_sent_at = now() where id = s.id;
        n_sent := n_sent + 1;
      end if;
    exception when others then n_err := n_err + 1; last_err := s.id || ': ' || sqlerrm;   -- one odd saved search never stops the rest, but it is counted
    end;
  end loop;
  return json_build_object('ok', n_err = 0, 'checked', n_searches, 'sent', n_sent, 'errors', n_err, 'last_error', last_err);
end $function$;
revoke all on function public.bk_saved_search_alerts() from public, anon, authenticated;

-- the member's bell switch per saved search
create or replace function public.bk_search_alerts_set(p_user uuid, p_id bigint, p_on boolean, p_token text default null)
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
begin
  perform bk_require_member(p_token, p_user);
  update saved_searches set alerts = coalesce(p_on, true),
         last_sent_at = case when coalesce(p_on, true) and not alerts then now() else last_sent_at end   -- switched back on: count from now
   where id = p_id and user_id = p_user;
  return json_build_object('ok', found);
end $function$;

-- ── 2. «لسا متاح؟» (off until the panel switch avail_check_on is turned on) ──────────────────────────────────────────
-- its own small table: asking and answering never touch the listings row (no triggers fire, updated_at stays)
create table if not exists public.listing_avail (
  listing_id   bigint primary key references public.listings(id) on delete cascade,
  asked_at     timestamptz,
  confirmed_at timestamptz
);
alter table public.listing_avail enable row level security;   -- no policies: only the functions below read and write it
revoke all on table public.listing_avail from public, anon, authenticated;

create or replace function public.bk_avail_daily()
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare r record; days int; n int := 0;
begin
  for r in select l.id, l.ref, l.user_id, u.lang, coalesce(l.country_code, 'SY') cc,
                  greatest(coalesce(a.confirmed_at, l.published_at, l.created_at), coalesce(a.asked_at, '-infinity')) last_at
             from listings l join users u on u.id = l.user_id and not u.blocked
             left join listing_avail a on a.listing_id = l.id
            where l.status = 'live' and l.user_id is not null loop
    if coalesce(bk_extra(r.cc, 'avail_check_on'), 'false') not in ('true','1') then continue; end if;
    days := greatest(7, least(180, coalesce(nullif(bk_extra(r.cc, 'avail_check_days'), '')::numeric::int, 30)));
    if r.last_at > now() - make_interval(days => days) then continue; end if;
    delete from notifications where user_id = r.user_id and type = 'avail_check' and link = '/listing/' || r.id and not is_read;
    insert into notifications (user_id, type, title, body, link)
      values (r.user_id, 'avail_check',
              case when r.lang = 'en' then 'Is your listing still available?' when r.lang = 'de' then 'Ist Ihre Anzeige noch verfügbar?' else 'هل ما زال إعلانك متاحاً؟' end,
              coalesce(r.ref, '#' || r.id), '/listing/' || r.id);
    insert into listing_avail (listing_id, asked_at) values (r.id, now()) on conflict (listing_id) do update set asked_at = excluded.asked_at;
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'asked', n);
end $function$;
revoke all on function public.bk_avail_daily() from public, anon, authenticated;

-- the owner's answer «ما زال متاحاً»
create or replace function public.bk_own_confirm(p_token text, p_id bigint)
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare uid uuid; l listings;
begin
  uid := bk_member_uid(p_token);
  if uid is null then return json_build_object('error','unauthorised'); end if;
  select * into l from listings where id = p_id;
  if l.id is null or l.user_id is distinct from uid then return json_build_object('error','notyours'); end if;
  if l.status <> 'live' then return json_build_object('error','badstatus'); end if;
  insert into listing_avail (listing_id, confirmed_at) values (p_id, now()) on conflict (listing_id) do update set confirmed_at = excluded.confirmed_at;
  update notifications set is_read = true where user_id = uid and type = 'avail_check' and link = '/listing/' || p_id;
  return json_build_object('ok', true);
end $function$;

-- ── cron (run at release) ────────────────────────────────────────────────────────────────────────────────────────────
-- select cron.schedule('bk-search-alerts', '7,37 * * * *', $$select public.bk_saved_search_alerts()$$);
-- select cron.schedule('bk-avail-daily',   '15 7 * * *',   $$select public.bk_avail_daily()$$);
