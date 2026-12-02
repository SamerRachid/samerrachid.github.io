-- 2026-12-02 owner: the listing duration is a panel setting (1..12 months), applied to new listings only or to all.
-- Additive + in-place replaces (same signatures, no DROP). Replaces the never-applied 2026-12-02_listing_expiry_six_months.sql.

-- 1) the setting itself (default = 2 months = today's 60 days, so nothing changes until the owner picks a value)
alter table public.site_settings add column if not exists listing_expiry_months int not null default 2
  check (listing_expiry_months between 1 and 12);

create or replace function public.bk_listing_expiry_months() returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select listing_expiry_months from site_settings where id = 1), 2)
$$;

-- 2) every new listing (any path: site, bot, admin) takes its end date from the setting
alter table public.listings alter column expires_at set default (now() + make_interval(months => public.bk_listing_expiry_months()));

CREATE OR REPLACE FUNCTION public.bk_post_listing(p_token text, p_row jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid; l listings;
begin
  uid := bk_member_uid(p_token);
  if uid is null then raise exception 'unauthorised'; end if; perform bk_require_verified(uid);
  l := jsonb_populate_record(null::listings,
         p_row - 'id' - 'ref' - 'status' - 'user_id' - 'views' - 'saves' - 'is_featured'
               - 'featured_from' - 'featured_until' - 'created_at' - 'updated_at' - 'published_at'
               - 'expires_at' - 'closed_at' - 'closed_reason' - 'orig_price');
  l.id := nextval('listings_id_seq');
  l.user_id := uid;
  l.status := 'pending';
  l.views := 0; l.saves := 0; l.contacts := 0; l.is_featured := false;
  l.created_at := now();
  l.updated_at := now();
  l.expires_at := now() + make_interval(months => bk_listing_expiry_months());
  insert into listings select (l).* returning * into l;
  return row_to_json(l);
end $function$;

-- 3) changing only the end date is not an edit: keep updated_at (no "updated" stamp, no page rebuild for 880 listings)
CREATE OR REPLACE FUNCTION public.bk_touch_listing()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if (to_jsonb(new) - 'views' - 'saves' - 'contacts' - 'updated_at' - 'expires_at') = (to_jsonb(old) - 'views' - 'saves' - 'contacts' - 'updated_at' - 'expires_at')
    then new.updated_at := old.updated_at;
    else new.updated_at := now(); end if;
  return new;
end $function$;

-- 4) the panel reads it with the other settings
CREATE OR REPLACE FUNCTION public.bk_admin_get_settings(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, ARRAY['settings']::text[], 'bk_admin_get_settings', null, false, null, null);
  return (select json_build_object('require_approval', require_approval, 'agency_auto_approve', agency_auto_approve,
                                   'listing_expiry_months', listing_expiry_months) from site_settings where id = 1);
end $function$;

-- 5) the panel saves it. p_scope 'new' = only listings created from now on; 'all' = every open listing gets
--    created_at + N months. p_dry = count only (the panel shows the numbers before the owner confirms).
create or replace function public.bk_admin_set_listing_expiry(p_token text, p_months int, p_scope text, p_dry boolean default false)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid; n_aff int := 0; n_past int := 0;
begin
  uid := bk_admin_uid(p_token);
  perform public.bk_admin_need(uid, ARRAY['settings']::text[], 'bk_admin_set_listing_expiry', null, not coalesce(p_dry,false),
                               left(coalesce(p_months::text,'')||' '||coalesce(p_scope,''),300), null);
  if p_months is null or p_months < 1 or p_months > 12 then return json_build_object('error','badmonths'); end if;
  if p_scope not in ('new','all') then return json_build_object('error','badscope'); end if;
  if p_scope = 'all' then
    select count(*), count(*) filter (where created_at + make_interval(months => p_months) < now())
      into n_aff, n_past from listings where status not in ('sold','rented');
  end if;
  if coalesce(p_dry,false) then
    return json_build_object('ok', true, 'dry', true, 'months', p_months, 'scope', p_scope, 'affected', n_aff, 'past', n_past);
  end if;
  update site_settings set listing_expiry_months = p_months where id = 1;
  if p_scope = 'all' then
    update listings set expires_at = created_at + make_interval(months => p_months) where status not in ('sold','rented');
    get diagnostics n_aff = row_count;
  end if;
  return json_build_object('ok', true, 'months', p_months, 'scope', p_scope, 'affected', n_aff, 'past', n_past);
end $$;
