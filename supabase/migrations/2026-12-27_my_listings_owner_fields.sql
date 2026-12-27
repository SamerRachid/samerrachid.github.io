-- 2026-12-27 — bk_my_listings (the member's own listings, by session token) now returns
--   * price_unit, price_unit_value: without them the SITE's edit page turned a per-metre price into a whole price
--   * the listing's own number even when the member hides it (trg_listing_hide_phone keeps it in
--     contact_phone_private): the row goes only to its owner, and the null made the site's edit page
--     save the ACCOUNT number over the listing's number
-- Applied in place (the rest of the function is unchanged):
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.bk_my_listings(text)'::regprocedure) into d;
  n := replace(d, 'case when coalesce(u.hide_phone,false) then null else l.contact_phone end as contact_phone', 'coalesce(l.contact_phone, l.contact_phone_private) as contact_phone');
  n := replace(n, 'l.price_local, l.price_cur, l.paused_at', 'l.price_local, l.price_cur, l.paused_at, l.price_unit, l.price_unit_value');
  if n <> d then execute n; end if;
end $$;
