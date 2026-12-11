-- Owner-only listing counts card on the panel dashboard (Samer asked 2026-12-11: "only for me to see it").
-- Only a super admin gets an answer; everyone else gets 'forbidden'. Read-only, volatile (bk_admin_uid may clean sessions).
create or replace function public.bk_admin_listing_counts(p_token text, p_country text default null)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid; r json;
begin
  uid := bk_admin_uid(p_token);
  if not exists (select 1 from users where id = uid and is_super_admin) then raise exception 'forbidden'; end if;
  select json_build_object(
    'live',   count(*) filter (where status = 'live'),
    'sale',   count(*) filter (where status = 'live' and deal = 'sale'),
    'rent',   count(*) filter (where status = 'live' and deal = 'rent'),
    'hidden', count(*) filter (where status = 'hidden'),
    'sold',   count(*) filter (where status = 'sold'),
    'paused', count(*) filter (where status = 'paused'),
    'total',  count(*),
    'new7',   count(*) filter (where status = 'live' and created_at > now() - interval '7 days'))
  into r from listings where p_country is null or country_code = upper(p_country);
  return r;
end $$;
revoke all on function public.bk_admin_listing_counts(text, text) from public;
grant execute on function public.bk_admin_listing_counts(text, text) to anon, authenticated;
