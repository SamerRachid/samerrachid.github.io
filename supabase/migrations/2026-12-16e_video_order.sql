-- 2026-12-16 (owner): several videos per listing + «the main video».
-- bk_photo_order_apply now also orders the videos: the ids given come first, in that order, as sort_order 1000, 1001, …
-- (photos keep 0, 1, 2, …). A call with photo ids only leaves the video order as it is, and the other way round,
-- so bk_photo_order / bk_admin_photo_order (which already check the member token / admin right) serve both.
create or replace function public.bk_photo_order_apply(p_listing bigint, p_ids bigint[])
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
begin
  update listing_photos p set sort_order = x.rn - 1 from (
     select id, row_number() over (order by coalesce(array_position(p_ids, id), 100000), sort_order, id) rn
       from listing_photos where listing_id = p_listing and coalesce(kind,'photo') <> 'video') x
   where p.id = x.id;
  update listing_photos p set sort_order = 999 + x.rn from (
     select id, row_number() over (order by coalesce(array_position(p_ids, id), 100000), sort_order, id) rn
       from listing_photos where listing_id = p_listing and kind = 'video') x
   where p.id = x.id;
end $function$;
revoke all on function public.bk_photo_order_apply(bigint, bigint[]) from public, anon, authenticated;
