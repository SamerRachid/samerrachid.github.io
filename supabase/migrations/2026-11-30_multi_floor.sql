-- 2026-11-30 · «متعدد» floors (owner's request) + «مول تجاري» type.
-- Data (already applied 2026-11-30): site_content(1).extras.property_types gained
--   {"code":"mall","ar":"مول تجاري","en":"Shopping mall","de":"Einkaufszentrum","fr":"Centre commercial","sec":"commercial","order":165,"on":true}
-- A multi-floor property is stored as floor = null + floors_total = N (the column already existed; the bot fills it).
-- bk_post_listing needs nothing (jsonb_populate_record takes floors_total). The two edit RPCs learn the key, and the
-- admin edit picks the section of a type the owner added in «أنواع العقارات» (mall, basement, facility…) instead of
-- falling back to «homes».
do $mig$
declare d text;
begin
  d := pg_get_functiondef('public.bk_edit'::regproc);
  if position('floors_total' in d) = 0 then
    d := replace(d, $x$    floor       = case when p_patch ? 'floor'       then (p_patch->>'floor')::int       else floor end,$x$,
                    $x$    floor       = case when p_patch ? 'floor'       then (p_patch->>'floor')::int       else floor end,
    floors_total = case when p_patch ? 'floors_total' then (p_patch->>'floors_total')::int else floors_total end,$x$);
    if position('floors_total' in d) = 0 then raise exception 'bk_edit: floor anchor not found'; end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.bk_admin_edit_listing'::regproc);
  if position('floors_total' in d) = 0 then
    d := replace(d, $x$floor = case when p_patch ? 'floor' then (p_patch->>'floor')::int else floor end,$x$,
                    $x$floor = case when p_patch ? 'floor' then (p_patch->>'floor')::int else floor end, floors_total = case when p_patch ? 'floors_total' then (p_patch->>'floors_total')::int else floors_total end,$x$);
    if position('floors_total' in d) = 0 then raise exception 'bk_admin_edit_listing: floor anchor not found'; end if;
    d := replace(d, $x$when p_patch->>'property_type' in ('plot','resid','agri','comm','indust','tourist') then 'land'$x$,
                    $x$when p_patch->>'property_type' in ('plot','resid','agri','comm','indust','tourist') or exists (select 1 from json_array_elements_text(bk_intake_taxonomy('SY')->'land_types') lt where lt = p_patch->>'property_type') then 'land'$x$);
    d := replace(d, $x$when p_patch->>'property_type' in ('shop','office','factory','warehouse','clinic','hotel','hall','showroom','station','workshop') then 'commercial'$x$,
                    $x$when p_patch->>'property_type' in ('shop','office','factory','warehouse','clinic','hotel','hall','showroom','station','workshop') or exists (select 1 from json_array_elements_text(bk_intake_taxonomy('SY')->'commercial_types') ct where ct = p_patch->>'property_type') then 'commercial'$x$);
    if position('commercial_types' in d) = 0 then raise exception 'bk_admin_edit_listing: section anchor not found'; end if;
    execute d;
  end if;
end $mig$;
