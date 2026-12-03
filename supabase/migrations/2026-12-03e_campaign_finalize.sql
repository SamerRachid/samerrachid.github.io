-- 2026-12-03 panel phase 3b: campaigns stuck in «sending».
-- Cause: a campaign is only re-checked inside bk_campaign_sends_mark (after a send).
-- For a direct:/reward: message the Telegram copy is sent and marked first, while the WhatsApp copy
-- is still queued -> the campaign stays «sending». On the next run bk_campaign_sends_pending flips
-- that WhatsApp row to skipped_telegram, but nothing re-checks the campaign afterwards, so it never
-- moves on. The same happened to rows closed as «interrupted» by the 30-minute sweep.
-- Fix: one helper that recounts a campaign; called by mark (as before) and by pending for every
-- campaign whose rows it closed itself.

create or replace function public.bk_campaign_refresh(p_camp uuid)
 returns void
 language sql
 security definer
 set search_path to 'public', 'extensions'
as $$
  update campaigns set
    sent_count   = (select count(*) from campaign_sends where campaign_id = p_camp and status = 'sent'),
    failed_count = (select count(*) from campaign_sends where campaign_id = p_camp and status = 'failed'),
    status = case when not exists (select 1 from campaign_sends where campaign_id = p_camp and status = 'queued')
                  then (case when exists (select 1 from campaign_sends where campaign_id = p_camp and status = 'failed') then 'failed' else 'sent' end)
                  else status end
   where id = p_camp;
$$;
revoke all on function public.bk_campaign_refresh(uuid) from public, anon, authenticated;

create or replace function public.bk_campaign_sends_mark(p_ok_ids bigint[], p_failed jsonb default '[]'::jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare f jsonb; camp uuid;
begin
  update campaign_sends set status = 'sent', sent_at = now() where id = any(p_ok_ids);
  for f in select * from jsonb_array_elements(p_failed) loop
    update campaign_sends set status = 'failed', error = left(f->>'error', 300) where id = (f->>'id')::bigint;
  end loop;
  for camp in select distinct campaign_id from campaign_sends where campaign_id is not null and (id = any(p_ok_ids) or exists (select 1 from jsonb_array_elements(p_failed) e where (e->>'id')::bigint = campaign_sends.id)) loop
    perform bk_campaign_refresh(camp);
  end loop;
end $function$;

create or replace function public.bk_campaign_sends_pending(p_limit integer default 200)
 returns json
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare ids bigint[]; day0 timestamptz; owner_today int; owner_recent boolean; owner_next bigint;
        touched uuid[] := '{}'; more uuid[]; camp uuid;
begin
  with u as (
    update campaign_sends set status = 'failed', error = 'interrupted'
     where status = 'queued' and claimed_at is not null and claimed_at < now() - interval '30 minutes'
    returning campaign_id)
  select coalesce(array_agg(distinct campaign_id) filter (where campaign_id is not null), '{}') into more from u;
  touched := touched || more;

  with u as (
    update campaign_sends s set status = 'skipped_telegram', error = 'delivered on Telegram'
      from campaigns c
     where s.status = 'queued' and s.claimed_at is null and s.channel = 'whatsapp' and c.id = s.campaign_id
       and (c.title like 'direct: %' or c.title like 'reward: %')
       and exists (select 1 from campaign_sends t where t.campaign_id = s.campaign_id and t.contact_id = s.contact_id
                    and t.channel = 'telegram' and t.status = 'sent')
    returning s.campaign_id)
  select coalesce(array_agg(distinct campaign_id) filter (where campaign_id is not null), '{}') into more from u;
  touched := touched || more;

  for camp in select distinct x from unnest(touched) x loop
    perform bk_campaign_refresh(camp);
  end loop;

  day0 := date_trunc('day', now() at time zone 'Asia/Damascus') at time zone 'Asia/Damascus';
  select count(*) into owner_today from campaign_sends s join campaigns c on c.id = s.campaign_id
   where s.channel = 'whatsapp' and c.title like 'direct: wanted match (owner)%' and s.claimed_at >= day0;
  select exists (select 1 from campaign_sends s join campaigns c on c.id = s.campaign_id
                  where s.channel = 'whatsapp' and c.title like 'direct: wanted match (owner)%' and s.claimed_at > now() - interval '60 seconds')
    into owner_recent;
  owner_next := null;
  if owner_today < 15 and not owner_recent then
    select s.id into owner_next from campaign_sends s join campaigns c on c.id = s.campaign_id
     where s.status = 'queued' and s.claimed_at is null and s.channel = 'whatsapp' and c.title like 'direct: wanted match (owner)%'
       and s.created_at <= now()
       and not exists (select 1 from campaign_sends t where t.campaign_id = s.campaign_id and t.contact_id = s.contact_id
                        and t.channel = 'telegram' and t.status = 'queued')
     order by s.created_at limit 1;
  end if;

  with picked as (
    select s.id from campaign_sends s left join campaigns c on c.id = s.campaign_id
     where s.status = 'queued' and s.claimed_at is null
       and s.created_at <= now()
       and not (s.channel = 'whatsapp' and (c.title like 'direct: %' or c.title like 'reward: %')
                and exists (select 1 from campaign_sends t where t.campaign_id = s.campaign_id and t.contact_id = s.contact_id
                             and t.channel = 'telegram' and t.status = 'queued'))
       and (not (s.channel = 'whatsapp' and coalesce(c.title,'') like 'direct: wanted match (owner)%') or s.id = owner_next)
     order by s.created_at
     limit p_limit
     for update of s skip locked
  ), claimed as (
    update campaign_sends s set claimed_at = now() from picked where s.id = picked.id returning s.id
  )
  select coalesce(array_agg(id), '{}') into ids from claimed;

  if array_length(ids, 1) is null then return '[]'::json; end if;

  return coalesce((select json_agg(row_to_json(x)) from (
    select s.id, s.channel, s.trigger_type, c.id as contact_id, c.phone, c.email, c.tg_chat_id, c.tg_consent, c.unsub_token,
           c.name as contact_name, coalesce(u.lang, 'ar') as lang,
           camp.title, coalesce(camp.body_ar, '') as body_ar, coalesce(camp.body_en, '') as body_en, camp.subject,
           l.id as listing_id, l.ref as listing_ref, l.price_usd as listing_price, l.description as listing_description
      from campaign_sends s
      join contacts c on c.id = s.contact_id
      left join users u on u.id = c.user_id
      left join campaigns camp on camp.id = s.campaign_id
      left join listings l on l.id = s.listing_id
     where s.id = any(ids)
     order by s.created_at) x), '[]'::json);
end $function$;

-- close the campaigns that were already stuck (no message is sent: every row is already sent/skipped)
select bk_campaign_refresh(id) from campaigns where status = 'sending'
   and not exists (select 1 from campaign_sends s where s.campaign_id = campaigns.id and s.status = 'queued');
