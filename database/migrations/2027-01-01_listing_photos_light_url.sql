-- a smaller (360) copy of a video, kept beside the original; null = play the original
alter table public.listing_photos add column if not exists light_url text;
comment on column public.listing_photos.light_url is 'Smaller 360 copy of a video (same storage path + -s.mp4). Null = only the original exists.';
grant select (light_url) on public.listing_photos to anon, authenticated;
-- filled on 2027-01-01 for the 196 videos whose copy was uploaded and checked (tool/video_light.py):
--   update listing_photos set light_url = regexp_replace(url, '\.[A-Za-z0-9]+$', '-s.mp4') where id in (…)
