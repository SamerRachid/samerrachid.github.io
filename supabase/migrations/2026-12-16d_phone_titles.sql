-- 2026-12-16 (d): a name for each agency number. Owner: "each number can have a title, example administration, sales
--   or sometimes names … give them choices administration, sales and others he writes what he want".
--   * the site offers «الإدارة» (stored '@adm'), «المبيعات» ('@sales') or free text (max 30)
--   * bk_clean_title: trim, one space, no < > " ` \ , max 30, '' → null
--   * extra numbers: entries may carry {t}; bk_clean_extra_phones keeps it (agencies and listings share it)
--   * main numbers: agencies.phone_title / whatsapp_title; bk_agency_set_titles (own agency, bk_agency_save keeps its
--     signature); bk_admin_agency_save takes patch.phone_title / patch.whatsapp_title; get / list return them

create or replace function public.bk_clean_title(p text)
returns text language sql immutable set search_path = public as $f$
  select nullif(trim(left(regexp_replace(regexp_replace(trim(coalesce(p,'')), '[<>"`\\]', '', 'g'), '\s+', ' ', 'g'), 30)), '')
$f$;

alter table public.agencies add column if not exists phone_title text;
alter table public.agencies add column if not exists whatsapp_title text;
alter table public.agencies drop constraint if exists agencies_titles_ok;
alter table public.agencies add constraint agencies_titles_ok check (
  (phone_title is null or length(phone_title) <= 30) and (whatsapp_title is null or length(whatsapp_title) <= 30));

create or replace function public.bk_agency_set_titles(p_token text, p_phone text, p_wa text)
returns json language plpgsql security definer set search_path = public, extensions as $f$
declare uid uuid; r agencies;
begin
  uid := bk_member_uid(p_token);
  if uid is null then raise exception 'not signed in'; end if;
  perform bk_require_verified(uid);
  update agencies set phone_title = bk_clean_title(p_phone), whatsapp_title = bk_clean_title(p_wa), updated_at = now()
   where user_id = uid returning * into r;
  if r.id is null then raise exception 'no agency'; end if;
  return json_build_object('phone_title', r.phone_title, 'whatsapp_title', r.whatsapp_title);
end $f$;
revoke all on function public.bk_agency_set_titles(text, text, text) from public;
grant execute on function public.bk_agency_set_titles(text, text, text) to anon, authenticated;

do $mig$
declare d text; f text; a text;
begin
  f := 'public.bk_clean_extra_phones(jsonb,text,text)';
  d := pg_get_functiondef(f::regprocedure);
  a := E'jsonb_build_object(''p'', ''+'' || d, ''wa'', wa, ''call'', cl)';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('bk_clean_title' in d) > 0 then
    raise exception '%: not the definition this migration expects', f; end if;
  execute replace(d, a, a || E' || case when jsonb_typeof(e) = ''object'' and bk_clean_title(e->>''t'') is not null then jsonb_build_object(''t'', bk_clean_title(e->>''t'')) else ''{}''::jsonb end');

  foreach f in array array['public.bk_agency_get(bigint)', 'public.bk_public_agencies(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    a := 'a.tiktok_url, ';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('phone_title' in d) > 0 then
      raise exception '%: not the definition this migration expects', f; end if;
    execute replace(d, a, 'a.tiktok_url, a.phone_title, a.whatsapp_title, ');
  end loop;

  f := 'public.bk_admin_agency_save(text,uuid,jsonb)';
  d := pg_get_functiondef(f::regprocedure);
  a := E'  if jsonb_typeof(p_patch->''extra_phones'') = ''array'' then';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('phone_title' in d) > 0 then
    raise exception '%: not the definition this migration expects', f; end if;
  execute replace(d, a,
    E'  if p_patch ? ''phone_title'' then\n' ||
    E'    update agencies set phone_title = bk_clean_title(p_patch->>''phone_title'') where id = r.id returning * into r;\n' ||
    E'  end if;\n' ||
    E'  if p_patch ? ''whatsapp_title'' then\n' ||
    E'    update agencies set whatsapp_title = bk_clean_title(p_patch->>''whatsapp_title'') where id = r.id returning * into r;\n' ||
    E'  end if;\n' || a);
end $mig$;
