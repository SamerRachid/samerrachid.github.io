-- 2026-12-15 — the admin panel's agency window can set the agency's Facebook / Instagram page (owner asked: «yes»).
-- p_patch keys facebook_url / instagram_url: absent = leave as it is, '' = remove, anything else must be a real link
-- (same rule as bk_agency_save and the table's checks). A wrong link returns {error:'badfb'|'badig'} instead of a raw check error.
-- Everything else in the function is unchanged.
create or replace function public.bk_admin_agency_save(p_token text, p_user uuid, p_patch jsonb)
 returns json language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare uid uuid; u users; r agencies; fb text; ig text;
begin
  uid := bk_admin_uid(p_token); perform public.bk_admin_need(uid, ARRAY['agencies']::text[], 'bk_admin_agency_save', (select coalesce(country,'SY') from users where id=p_user), true, left(coalesce(p_user::text,''),300), (select coalesce(country,'SY') from users where id=p_user));
  select * into u from users where id = p_user; if u.id is null then return json_build_object('error', 'nouser'); end if;
  perform bk_admin_guard(uid, u.country);
  if coalesce(trim(p_patch->>'name'), '') = '' then return json_build_object('error', 'noname'); end if;
  fb := nullif(trim(coalesce(p_patch->>'facebook_url','')),''); ig := nullif(trim(coalesce(p_patch->>'instagram_url','')),'');
  if fb is not null and (length(fb) > 300 or fb !~* '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|fb\.me)/[^[:space:]<>"'']{2,}$') then return json_build_object('error', 'badfb'); end if;
  if ig is not null and (length(ig) > 300 or ig !~* '^https://([a-z0-9-]+\.)?(instagram\.com|instagr\.am)/[^[:space:]<>"'']{2,}$') then return json_build_object('error', 'badig'); end if;
  if p_patch ? 'avatar_url' then update users set avatar_url = nullif(p_patch->>'avatar_url', '') where id = u.id; end if;
  insert into agencies (user_id, name, description, phone, whatsapp, email, website, address, gov_names, area_names, specialties, status, country_code, contact_person, facebook_url, instagram_url)
    values (u.id, left(trim(p_patch->>'name'), 120), nullif(p_patch->>'description',''), nullif(p_patch->>'phone',''), nullif(p_patch->>'whatsapp',''), nullif(p_patch->>'email',''), nullif(p_patch->>'website',''), nullif(p_patch->>'address',''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_patch->'gov_names','[]'::jsonb)) x), '{}'),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_patch->'area_names','[]'::jsonb)) x), '{}'),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_patch->'specialties','[]'::jsonb)) x), '{}'),
            coalesce(nullif(p_patch->>'status',''), 'approved'), coalesce(nullif(u.country,''), 'SY'), nullif(p_patch->>'contact_person',''), fb, ig)
  on conflict (user_id) do update set name = excluded.name, description = excluded.description, phone = excluded.phone, whatsapp = excluded.whatsapp, email = excluded.email,
    website = excluded.website, address = excluded.address, gov_names = excluded.gov_names, area_names = excluded.area_names, specialties = excluded.specialties,
    contact_person = excluded.contact_person, status = coalesce(nullif(p_patch->>'status',''), agencies.status), updated_at = now(),
    facebook_url  = case when p_patch ? 'facebook_url'  then fb else agencies.facebook_url  end,
    instagram_url = case when p_patch ? 'instagram_url' then ig else agencies.instagram_url end
  returning * into r;
  update users set account_type = 'agency' where id = u.id and account_type <> 'agency';
  return row_to_json(r);
end $function$;
