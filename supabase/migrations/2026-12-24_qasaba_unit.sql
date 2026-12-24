-- «قصبة» as a third unit for a land's price (owner 2026-12-24): 1 قصبة = 23.75 m² (the Damascus measure).
-- The price_unit column takes 'qasaba'; the five functions that name the units are patched in place (their text is
-- re-created with the new unit added, nothing else changes).
begin;

alter table public.listings drop constraint if exists listings_price_unit_check;
alter table public.listings add constraint listings_price_unit_check
  check (price_unit is null or price_unit = any (array['whole'::text, 'm2'::text, 'dunam'::text, 'qasaba'::text]));

do $$
declare r record; d text; n int := 0;
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def
             from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'public'
              and p.proname in ('bk_edit','bk_admin_listing_to_lira','bk_intake_publish','bk_price_unit_guard','bk_admin_edit_listing')
  loop
    d := r.def;
    if position('qasaba' in d) > 0 then continue; end if;   -- already patched
    d := replace(d, $a$in ('whole','m2','dunam')$a$, $b$in ('whole','m2','dunam','qasaba')$b$);
    d := replace(d, $a$in ('m2','dunam')$a$, $b$in ('m2','dunam','qasaba')$b$);
    d := replace(d, $a$when 'm2' then l.area_m2 else l.area_m2 / 1000.0 end$a$,
                    $b$when 'm2' then l.area_m2 when 'qasaba' then l.area_m2 / 23.75 else l.area_m2 / 1000.0 end$b$);
    d := replace(d, $a$when 'dunam' then new.area_m2 / 1000.0 end$a$,
                    $b$when 'dunam' then new.area_m2 / 1000.0 when 'qasaba' then new.area_m2 / 23.75 end$b$);
    if d = r.def then raise exception 'qasaba: nothing to patch in %', r.proname; end if;
    execute d; n := n + 1;
  end loop;
  if n <> 5 then raise exception 'qasaba: patched % functions, expected 5', n; end if;
end $$;

commit;
