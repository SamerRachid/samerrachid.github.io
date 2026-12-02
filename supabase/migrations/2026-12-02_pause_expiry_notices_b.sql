-- part B (separate because a DROP in a migration gets refused): allow the new status value
alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_check check (status = any (array['draft','pending','live','hidden','sold','rented','expired','removed','rejected','paused']));
