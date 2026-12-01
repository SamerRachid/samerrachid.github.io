-- 2026-12-01 · owner: two promoted listings (SY10969, SY10970) never showed in the home squares. Both carry only a video,
-- so l_photos came back empty and the client's «no photo» rule (extras.ad_allow_nophoto off) hid them.
-- A video-only listing now rides its square on the video's poster (thumb_url) when it has no photo.
-- Undo: run the same replace() the other way round.
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.bk_public_ad_slots'::regproc);
  if position('p.kind = ''video''' in d) = 0 then
    d := replace(d, $x$coalesce((select json_agg(p.url order by p.sort_order) from listing_photos p where p.listing_id = l.id and p.kind = 'photo'), '[]'::json) as l_photos$x$,
                    $x$coalesce((select json_agg(p.url order by p.sort_order) from listing_photos p where p.listing_id = l.id and p.kind = 'photo'),
                    (select json_agg(p.thumb_url order by p.sort_order) from listing_photos p where p.listing_id = l.id and p.kind = 'video' and coalesce(p.thumb_url,'') <> ''),
                    '[]'::json) as l_photos$x$);
    if position('p.kind = ''video''' in d) = 0 then raise exception 'bk_public_ad_slots: l_photos anchor not found'; end if;
    execute d;
  end if;
end $mig$;
-- Data, same day: the two squares moved to the front of the row: ad_slots 74 (SY10969) position 31, 73 (SY10970) 32.
