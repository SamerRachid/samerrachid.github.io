-- 2026-12-16 (c): an agency's TikTok page, next to Facebook / Instagram. Owner: "i also want to add tiktok page" — "yes".
--   * agencies.tiktok_url: https on tiktok.com only (the site completes a bare «@name»), checked here too
--   * bk_agency_set_tiktok: the agency saves its own link (separate call: bk_agency_save keeps its signature)
--   * bk_agency_get / bk_public_agencies return it; bk_admin_agency_save takes patch.tiktok_url ('' clears it)

alter table public.agencies add column if not exists tiktok_url text;
alter table public.agencies drop constraint if exists agencies_tiktok_url_ok;
alter table public.agencies add constraint agencies_tiktok_url_ok check (
  tiktok_url is null or (length(tiktok_url) <= 300 and tiktok_url ~* '^https://([a-z0-9-]+\.)?tiktok\.com/[^[:space:]<>"'']{2,}$'));

create or replace function public.bk_agency_set_tiktok(p_token text, p_url text)
returns text language plpgsql security definer set search_path = public, extensions as $f$
declare uid uuid; v text; r text; n int;
begin
  uid := bk_member_uid(p_token);
  if uid is null then raise exception 'not signed in'; end if;
  perform bk_require_verified(uid);
  v := nullif(trim(coalesce(p_url,'')),'');
  if v is not null and (length(v) > 300 or v !~* '^https://([a-z0-9-]+\.)?tiktok\.com/[^[:space:]<>"'']{2,}$') then
    raise exception 'tiktok link is not valid'; end if;
  update agencies set tiktok_url = v, updated_at = now() where user_id = uid returning tiktok_url into r;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no agency'; end if;
  return r;
end $f$;
revoke all on function public.bk_agency_set_tiktok(text, text) from public;
grant execute on function public.bk_agency_set_tiktok(text, text) to anon, authenticated;

do $mig$
declare d text; f text; a text; b text;
begin
  foreach f in array array['public.bk_agency_get(bigint)', 'public.bk_public_agencies(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    a := 'a.instagram_url, ';
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or position('tiktok_url' in d) > 0 then
      raise exception '%: not the definition this migration expects', f; end if;
    execute replace(d, a, 'a.instagram_url, a.tiktok_url, ');
  end loop;

  f := 'public.bk_admin_agency_save(text,uuid,jsonb)';
  d := pg_get_functiondef(f::regprocedure);
  a := E'  if jsonb_typeof(p_patch->''extra_phones'') = ''array'' then';
  b := E'  if p_patch ? ''avatar_url'' then';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 or (length(d) - length(replace(d, b, ''))) / length(b) <> 1 or position('tiktok_url' in d) > 0 then
    raise exception '%: not the definition this migration expects', f; end if;
  -- checked before anything is written; saved after the agency row exists
  d := replace(d, b,
    E'  if nullif(trim(coalesce(p_patch->>''tiktok_url'','''')),'''') is not null and (length(trim(p_patch->>''tiktok_url'')) > 300 or trim(p_patch->>''tiktok_url'') !~* ''^https://([a-z0-9-]+\\.)?tiktok\\.com/[^[:space:]<>"'''']{2,}$'') then\n' ||
    E'    return json_build_object(''error'', ''badtt''); end if;\n' || b);
  execute replace(d, a,
    E'  if p_patch ? ''tiktok_url'' then\n' ||
    E'    update agencies set tiktok_url = nullif(trim(coalesce(p_patch->>''tiktok_url'','''')),'''') where id = r.id returning * into r;\n' ||
    E'  end if;\n' || a);
end $mig$;
