-- 2026-12-03 «النشاط»: free text after the property type in every title, e.g. «محل تجاري (صيدلية)».
-- Owner asked for it (no ready list, free to write). Optional; old listings keep null and read as before.
alter table public.listings add column if not exists activity text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_activity_len') then
    alter table public.listings add constraint listings_activity_len check (activity is null or char_length(activity) <= 40);
  end if;
end $$;

-- v_listings: the column goes at the end (create or replace keeps grants)
do $$ declare d text; begin
  d := pg_get_viewdef('public.v_listings'::regclass);
  if position('l.activity' in d) = 0 then
    d := replace(d, E'    l.price_unit_value\n   FROM', E'    l.price_unit_value,\n    l.activity\n   FROM');
    if position('l.activity' in d) = 0 then raise exception 'v_listings anchor not found'; end if;
    execute 'create or replace view public.v_listings as ' || d;
  end if;
end $$;

-- edit RPCs (member + admin) take «activity» in the patch; the three json list RPCs return it.
-- bk_post_listing needs nothing: it fills the row with jsonb_populate_record.
do $$ declare f text; n text; begin
  foreach n in array array['bk_edit','bk_admin_edit_listing'] loop
    select pg_get_functiondef(p.oid) into f from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = n;
    if position('activity = case' in f) = 0 then
      f := replace(f, 'floors_total = case when p_patch ? ''floors_total'' then (p_patch->>''floors_total'')::int else floors_total end,',
                      'floors_total = case when p_patch ? ''floors_total'' then (p_patch->>''floors_total'')::int else floors_total end, activity = case when p_patch ? ''activity'' then nullif(left(btrim(p_patch->>''activity''),40),'''') else activity end,');
      if position('activity = case' in f) = 0 then raise exception 'edit anchor not found in %', n; end if;
      execute f;
    end if;
  end loop;
  foreach n in array array['bk_my_listings','bk_saved_full','bk_by_user'] loop
    select pg_get_functiondef(p.oid) into f from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = n;
    if position('l.activity' in f) = 0 then
      f := replace(f, 'l.floor, l.floors_total,', 'l.floor, l.floors_total, l.activity,');
      if position('l.activity' in f) = 0 then raise exception 'list anchor not found in %', n; end if;
      execute f;
    end if;
  end loop;
end $$;
