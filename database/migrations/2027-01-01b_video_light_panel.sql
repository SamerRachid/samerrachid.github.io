-- the panel's «تحويل الفيديوهات» button (applied 2027-01-01 as migration video_light_panel)
alter table public.listing_photos add column if not exists light_checked_at timestamptz;
comment on column public.listing_photos.light_checked_at is 'When this video was looked at for a smaller copy (with or without one made). Null = still waiting.';
update public.listing_photos set light_checked_at = now() where kind = 'video' and light_checked_at is null;
-- functions bk_admin_video_light_todo(p_token) and bk_admin_video_light_set(p_token, p_photo, p_has):
-- see the database (pg_get_functiondef); permission listings_edit, the copy's address is worked out on the server.
