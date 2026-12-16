-- 2026-12-16 (b): extra numbers on the AGENCY profile + a «calls / WhatsApp / both» tick per extra number.
-- Owner: "add several numbers in the profile of the agency", "give a choice when creating a listing to choose 1 number
-- from the rest", "with a check mark of whatsapp or calls or both".
--   * every extra number is now {p, wa, call}; call defaults to true (older rows have no "call" key = callable);
--     a number with neither tick is dropped
--   * the main number is normalised before the duplicate check (agency phones are often typed "09…")
--   * agencies.extra_phones (max 2), cleaned by a trigger, masked when the agency hides its phone
--   * bk_agency_set_phones: the agency saves its own list; bk_admin_agency_save takes patch.extra_phones
--   * bot: when the message has no other number, an agency's listing takes the agency's extra numbers

-- 1. the cleaner: + call tick, main normalised
create or replace function public.bk_clean_extra_phones(p jsonb, main text, cc text)
returns jsonb language plpgsql stable set search_path = public as $f$
declare pc text; outp jsonb := '[]'::jsonb; seen text[] := array[]::text[]; e jsonb; raw text; d text; md text; wa boolean; cl boolean;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  select regexp_replace(coalesce(phone_code,''), '\D', '', 'g') into pc from countries where code = coalesce(nullif(cc,''),'SY');
  pc := coalesce(pc, '');
  md := regexp_replace(translate(coalesce(main,''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  md := regexp_replace(md, '^00', '');
  if md <> '' and (md ~ '^0' or length(md) <= 10) then
    md := regexp_replace(md, '^0+', '');
    if pc <> '' and md !~ ('^' || pc) then md := pc || md; end if;
  end if;
  for e in select x from jsonb_array_elements(p) x loop
    raw := case jsonb_typeof(e) when 'string' then e #>> '{}' when 'object' then e->>'p' when 'number' then e #>> '{}' else null end;
    d := regexp_replace(translate(coalesce(raw,''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
    d := regexp_replace(d, '^00', '');
    if d = '' then continue; end if;
    if d ~ '^0' or length(d) <= 10 then
      d := regexp_replace(d, '^0+', '');
      if pc <> '' and d !~ ('^' || pc) then d := pc || d; end if;
    end if;
    if length(d) < 9 or length(d) > 15 then continue; end if;
    if d = md or d = any(seen) then continue; end if;
    if jsonb_typeof(e) = 'object' and e ? 'wa' then
      wa := lower(coalesce(e->>'wa','')) in ('true','t','1','yes','on');
    else
      wa := (d !~ '^963') or (d ~ '^9639');
    end if;
    cl := not (jsonb_typeof(e) = 'object' and e ? 'call' and lower(coalesce(e->>'call','')) not in ('true','t','1','yes','on'));
    if not wa and not cl then continue; end if;
    seen := seen || d;
    outp := outp || jsonb_build_array(jsonb_build_object('p', '+' || d, 'wa', wa, 'call', cl));
    exit when jsonb_array_length(outp) >= 2;
  end loop;
  return outp;
end $f$;

-- 2. the agency column + its trigger
alter table public.agencies add column if not exists extra_phones jsonb not null default '[]'::jsonb;

create or replace function public.bk_trg_agency_xphones() returns trigger language plpgsql set search_path = public as $f$
begin
  new.extra_phones := public.bk_clean_extra_phones(new.extra_phones, new.phone, new.country_code);
  return new;
end $f$;
drop trigger if exists trg_agency_xphones on public.agencies;
create trigger trg_agency_xphones before insert or update of extra_phones, phone on public.agencies
  for each row execute function public.bk_trg_agency_xphones();
revoke all on function public.bk_trg_agency_xphones() from public, anon, authenticated;

-- 3. the agency saves its own numbers (separate call, so bk_agency_save keeps its signature for older app builds)
create or replace function public.bk_agency_set_phones(p_token text, p_list jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $f$
declare uid uuid; r jsonb;
begin
  uid := bk_member_uid(p_token);
  if uid is null then raise exception 'not signed in'; end if;
  perform bk_require_verified(uid);
  update agencies set extra_phones = case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end, updated_at = now()
   where user_id = uid returning extra_phones into r;
  if r is null then raise exception 'no agency'; end if;
  return r;
end $f$;
revoke all on function public.bk_agency_set_phones(text, jsonb) from public;
grant execute on function public.bk_agency_set_phones(text, jsonb) to anon, authenticated;

-- 4. patches of existing functions, each checked against the exact text it expects
do $mig$
declare d text; f text; a text; b text;
begin
  -- public agency page + agency list: masked like phone / whatsapp
  foreach f in array array['public.bk_agency_get(bigint)', 'public.bk_public_agencies(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    a := 'case when coalesce(u.hide_phone,false) then null else a.whatsapp end as whatsapp,';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('extra_phones' in d) > 0 then
      raise exception '%: not the definition this migration expects', f; end if;
    execute replace(d, a, a || E'\n           case when coalesce(u.hide_phone,false) then ''[]''::jsonb else a.extra_phones end as extra_phones,');
  end loop;

  -- admin save: patch.extra_phones (array) replaces the list; absent = unchanged
  f := 'public.bk_admin_agency_save(text,uuid,jsonb)';
  d := pg_get_functiondef(f::regprocedure);
  a := E'  update users set account_type = ''agency'' where id = u.id and account_type <> ''agency'';';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('extra_phones' in d) > 0 then
    raise exception '%: not the definition this migration expects', f; end if;
  execute replace(d, a, E'  if jsonb_typeof(p_patch->''extra_phones'') = ''array'' then\n    update agencies set extra_phones = p_patch->''extra_phones'' where id = r.id returning * into r;\n  end if;\n' || a);

  -- bot: no other number in the message → the agency's own extra numbers
  f := 'public.bk_intake_publish(bigint,text)';
  d := pg_get_functiondef(f::regprocedure);
  a := 'else bk_phones_in_text(d.raw_text) end)';
  b := 'else (select case when jsonb_array_length(public.bk_clean_extra_phones(t.x, phone, cc)) > 0 or a.id is null then t.x else coalesce(a.extra_phones, ''[]''::jsonb) end from (select bk_phones_in_text(d.raw_text) as x) t) end)';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('a.extra_phones' in d) > 0 then
    raise exception '%: not the definition this migration expects', f; end if;
  execute replace(d, a, b);
end $mig$;
