-- 2026-12-16 (owner: «the listing with 2 or 3 numbers, they all show when you click show number / WhatsApp, and the
-- bot can list them»). A listing keeps its main number in contact_phone (+ accepts_whatsapp) as before and gets up to
-- TWO more in listings.extra_phones = [{"p":"+9639…","wa":true}, …].
--
-- * bk_clean_extra_phones() normalises whatever arrives (strings or {p,wa}; 09…, 00963…, +963…, Arabic digits):
--   country code from the listing's country, 9–15 digits, no duplicates, never the main number, at most 2.
--   wa defaults to true for a Syrian mobile (+9639…) and for foreign numbers, false for a Syrian landline.
-- * a BEFORE trigger runs it on every insert / change, so the post page, the edit pages and the bot all get the
--   same rules; nobody else has to clean anything.
-- * hidden numbers: like contact_phone, the public readers (v_listings, bk_by_user, bk_saved_full) show [] when the
--   owner hides their phone; the owner's own list (bk_my_listings) shows them so the edit page never wipes them.
--   anon / authenticated get NO column grant on listings.extra_phones (the raw table would skip the hide rule).
-- * the edit functions (member + admin) accept p_patch.extra_phones (an array; [] clears).
-- * the bot (bk_intake_publish): fields.extra_phones (array or "a, b" text, set from the panel) wins; otherwise the
--   phone numbers written in the message text are used. The main number is chosen exactly as before.
-- * the admin listings page returns extra_phones and its search finds a listing by any of its numbers.
-- Function bodies are patched in place (each anchor must appear exactly once, else the migration stops).

alter table public.listings add column if not exists extra_phones jsonb not null default '[]'::jsonb;

create or replace function public.bk_clean_extra_phones(p jsonb, main text, cc text)
returns jsonb language plpgsql stable set search_path = public as $$
declare pc text; outp jsonb := '[]'::jsonb; seen text[] := array[]::text[]; e jsonb; raw text; d text; md text; wa boolean;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  select regexp_replace(coalesce(phone_code,''), '\D', '', 'g') into pc from countries where code = coalesce(nullif(cc,''),'SY');
  pc := coalesce(pc, '');
  md := regexp_replace(translate(coalesce(main,''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g');
  md := regexp_replace(md, '^00', '');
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
    seen := seen || d;
    outp := outp || jsonb_build_array(jsonb_build_object('p', '+' || d, 'wa', wa));
    exit when jsonb_array_length(outp) >= 2;
  end loop;
  return outp;
end $$;

-- the phone numbers written in a message (bot): runs of digit groups («0933 123 456 - 0944 123 456», «+963 11 2345678»)
-- are read group by group, so two numbers side by side are not glued together. Accepted: +963/00963/963 + 9 digits,
-- 09xxxxxxxx, Syrian landlines 0[1-5]x…, and numbers written with + or 00 (other countries). Prices (85 000 000) never
-- match: no leading 0/+, wrong length.
create or replace function public.bk_phone_ok(dd text, plus boolean)
returns text language plpgsql immutable set search_path = public as $$
begin
  if dd ~ '^00' then dd := substr(dd, 3); plus := true; end if;
  if dd ~ '^9639[0-9]{8}$' or dd ~ '^963[1-5][0-9]{7,8}$' then return '+' || dd; end if;
  if not plus and (dd ~ '^09[0-9]{8}$' or dd ~ '^0[1-5][0-9]{7,8}$') then return dd; end if;
  if plus and dd !~ '^963' and length(dd) between 10 and 15 then return '+' || dd; end if;
  return null;
end $$;

create or replace function public.bk_phones_in_text(t text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare s text; m text[]; g text[]; i int; n int; cur text; plus boolean; r text; nx text; outp jsonb := '[]'::jsonb;
begin
  s := translate(coalesce(t,''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  for m in select regexp_matches(s, '([+]?[0-9]+(?:[ -]{1,3}[0-9]+)*)', 'g') loop
    g := regexp_split_to_array(m[1], '[ -]+'); n := array_length(g, 1); cur := ''; plus := false;
    for i in 1 .. n loop
      if cur = '' then plus := g[i] ~ '^[+]'; end if;
      cur := cur || regexp_replace(g[i], '[^0-9]', '', 'g');
      r := bk_phone_ok(cur, plus);
      nx := case when i < n then cur || regexp_replace(g[i+1], '[^0-9]', '', 'g') end;
      if r is not null and (i = n or bk_phone_ok(nx, plus) is null) then
        outp := outp || to_jsonb(r); cur := '';
      elsif length(cur) > 15 then cur := '';
      end if;
    end loop;
  end loop;
  return outp;
end $$;

create or replace function public.bk_trg_listing_xphones()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.extra_phones is distinct from old.extra_phones or new.contact_phone is distinct from old.contact_phone then
    new.extra_phones := bk_clean_extra_phones(coalesce(new.extra_phones,'[]'::jsonb), coalesce(new.contact_phone, new.contact_phone_private), new.country_code);
  end if;
  return new;
end $$;

drop trigger if exists trg_listing_xphones on public.listings;
-- named after trg_listing_hide_phone / trg_listing_country so it sees the final contact_phone and country_code
create trigger trg_listing_xphones before insert or update of extra_phones, contact_phone on public.listings
  for each row execute function public.bk_trg_listing_xphones();

revoke all on function public.bk_clean_extra_phones(jsonb,text,text) from public, anon, authenticated;
revoke all on function public.bk_phones_in_text(text) from public, anon, authenticated;
revoke all on function public.bk_phone_ok(text,boolean) from public, anon, authenticated;
revoke all on function public.bk_trg_listing_xphones() from public, anon, authenticated;

do $mig$
declare
  d text; n int;
  pl constant text := 'contact_phone = coalesce(p_patch->>''contact_phone'', contact_phone)';
  px constant text := E',\n    extra_phones = case when jsonb_typeof(p_patch->''extra_phones'') = ''array'' then p_patch->''extra_phones'' else extra_phones end';
  rl constant text := 'case when coalesce(u.hide_phone,false) then null else l.contact_phone end as contact_phone,';
  f text;
begin
  -- 1) public view: append the column (masked like contact_phone)
  d := pg_get_viewdef('public.v_listings'::regclass);
  n := (length(d) - length(replace(d, E'l.activity\n   FROM', ''))) / length(E'l.activity\n   FROM');
  if n <> 1 or position('extra_phones' in d) > 0 then raise exception 'v_listings: not the definition this migration expects'; end if;
  execute 'create or replace view public.v_listings as ' ||
    replace(d, E'l.activity\n   FROM', E'l.activity,\n    CASE WHEN COALESCE(u.hide_phone, false) THEN ''[]''::jsonb ELSE l.extra_phones END AS extra_phones\n   FROM');

  -- 2) edit functions (member + admin)
  foreach f in array array['public.bk_edit(uuid,bigint,jsonb,text)', 'public.bk_admin_edit_listing(text,bigint,jsonb)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if (length(d) - length(replace(d, pl, ''))) / length(pl) <> 1 or position('extra_phones' in d) > 0 then
      raise exception '%: not the definition this migration expects', f; end if;
    execute replace(d, pl, pl || px);
  end loop;

  -- 3) readers: public ones masked, the owner's own list unmasked
  foreach f in array array['public.bk_by_user(uuid)', 'public.bk_saved_full(uuid,text)', 'public.bk_my_listings(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if (length(d) - length(replace(d, rl, ''))) / length(rl) <> 1 or position('extra_phones' in d) > 0 then
      raise exception '%: not the definition this migration expects', f; end if;
    execute replace(d, rl, rl || case when f like '%bk_my_listings%'
      then E'\n           l.extra_phones,'
      else E'\n           case when coalesce(u.hide_phone,false) then ''[]''::jsonb else l.extra_phones end as extra_phones,' end);
  end loop;

  -- 4) the bot's publish: panel-set numbers win, else the numbers in the message text
  d := pg_get_functiondef('public.bk_intake_publish(bigint,text)'::regprocedure);
  if position('extra_phones' in d) > 0
     or (length(d) - length(replace(d, E'price_unit, price_unit_value)\r\n  values (u.id', ''))) / length(E'price_unit, price_unit_value)\r\n  values (u.id') <> 1
     or (length(d) - length(replace(d, E'bk_intake_num(f->>''price_unit_value'') end)\r\n  returning * into l;', ''))) / length(E'bk_intake_num(f->>''price_unit_value'') end)\r\n  returning * into l;') <> 1 then
    raise exception 'bk_intake_publish: not the definition this migration expects'; end if;
  d := replace(d, E'price_unit, price_unit_value)\r\n  values (u.id', E'price_unit, price_unit_value, extra_phones)\r\n  values (u.id');
  d := replace(d, E'bk_intake_num(f->>''price_unit_value'') end)\r\n  returning * into l;',
    E'bk_intake_num(f->>''price_unit_value'') end,\n      case when jsonb_typeof(f->''extra_phones'') = ''array'' then f->''extra_phones''\n           when coalesce(f->>''extra_phones'','''') <> '''' then to_jsonb(regexp_split_to_array(f->>''extra_phones'', ''\\s*[,،;/]\\s*''))\n           else bk_phones_in_text(d.raw_text) end)\r\n  returning * into l;');
  execute d;

  -- 5) admin listings page: return the numbers, and find a listing by any of them
  d := pg_get_functiondef('public.bk_admin_listings_page(text,text,jsonb,integer,integer,integer)'::regprocedure);
  if position('extra_phones' in d) > 0
     or (length(d) - length(replace(d, 'l.contact_name, l.contact_phone,', ''))) / length('l.contact_name, l.contact_phone,') <> 1
     or (length(d) - length(replace(d, 'b.poster_phone, b.contact_phone,', ''))) / length('b.poster_phone, b.contact_phone,') <> 1
     or (length(d) - length(replace(d, '''contact_phone'',p.contact_phone,', ''))) / length('''contact_phone'',p.contact_phone,') <> 1 then
    raise exception 'bk_admin_listings_page: not the definition this migration expects'; end if;
  d := replace(d, 'l.contact_name, l.contact_phone,', 'l.contact_name, l.contact_phone, l.extra_phones,');
  d := replace(d, 'b.poster_phone, b.contact_phone,', 'b.poster_phone, b.contact_phone, b.extra_phones::text,');
  d := replace(d, '''contact_phone'',p.contact_phone,', '''contact_phone'',p.contact_phone,''extra_phones'',p.extra_phones,');
  execute d;
end
$mig$;
