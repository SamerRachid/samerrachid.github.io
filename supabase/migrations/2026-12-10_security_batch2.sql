-- Security batch 2 (2026-12-10, owner said "do it" after reading the «أمان بلكون» list).
--  6  OTP send abuse: each phone gets at most 4 WhatsApp codes an hour / 8 a day, the bot number at most 150 an hour,
--     and one address may start at most 20 verifications per 15 minutes (the edge function adds 6/h, 20/day per address).
--  9  Lockout DoS: 5 wrong passwords now lock that phone only FROM THAT ADDRESS (phone|ip), not for everyone; one address
--     that keeps failing across many phones (30 in 15 minutes) is stopped too.
-- 10  Login answers no longer say whether a number has an account / is an admin (nouser/notadmin → badpass, recovery →
--     badcode), with a dummy bcrypt so the answer takes the same time.
--  8  Old Supabase-Auth leftovers: no write policies on the unused 'properties' bucket, and auth.users refuses new rows.
-- The address is Cloudflare's cf-connecting-ip (a client cannot set it), else sb-forwarded-for, else the LAST x-forwarded-for.
-- No function is dropped; CREATE OR REPLACE keeps every grant. Helpers are not callable by anon/authenticated.

create or replace function public.bk_client_ip() returns text
language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare h jsonb; v text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  if h is null then return 'noip'; end if;
  v := coalesce(nullif(trim(h->>'cf-connecting-ip'), ''), nullif(trim(h->>'sb-forwarded-for'), ''),
                nullif(trim(reverse(split_part(reverse(coalesce(h->>'x-forwarded-for', '')), ',', 1))), ''));
  return coalesce(left(v, 64), 'noip');
end $$;

create or replace function public.bk_login_guard(p_phone text) returns boolean
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare ip text := bk_client_ip(); a login_attempts; tot int;
begin
  delete from login_attempts where last_at < now() - interval '15 minutes';
  select * into a from login_attempts where phone = p_phone || '|' || ip;
  if a.phone is not null and a.n >= 5 then return false; end if;
  if ip <> 'noip' then
    select coalesce(sum(n), 0) into tot from login_attempts where phone like '+%|' || ip;
    if tot >= 30 then return false; end if;
  end if;
  return true;
end $$;

create or replace function public.bk_login_fail(p_phone text) returns void
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  insert into login_attempts (phone, n) values (p_phone || '|' || bk_client_ip(), 1)
  on conflict (phone) do update set n = login_attempts.n + 1, last_at = now();
end $$;

create or replace function public.bk_login_retry(p_phone text) returns integer
language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare ip text := bk_client_ip(); s1 int; s2 int := 0;
begin
  select greatest(0, ceil(extract(epoch from (last_at + interval '15 minutes' - now()))))::int into s1
    from login_attempts where phone = p_phone || '|' || ip and n >= 5 and last_at > now() - interval '15 minutes';
  if ip <> 'noip' and (select coalesce(sum(n), 0) from login_attempts where phone like '+%|' || ip and last_at > now() - interval '15 minutes') >= 30 then
    select greatest(0, ceil(extract(epoch from (max(last_at) + interval '15 minutes' - now()))))::int into s2
      from login_attempts where phone like '+%|' || ip;
  end if;
  return greatest(coalesce(s1, 0), coalesce(s2, 0));
end $$;

-- clears a phone's failed tries from every address (after a good login, a password reset, an admin unlock)
create or replace function public.bk_login_clear(p_phone text) returns void
language sql security definer set search_path to 'public', 'extensions' as $$
  delete from login_attempts where phone = p_phone or left(phone, length(p_phone) + 1) = p_phone || '|';
$$;

-- a per-address counter in the same table (key 'kind@ip', 15-minute window); true while under p_max
create or replace function public.bk_ip_hit(p_kind text, p_max int) returns boolean
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare ip text := bk_client_ip(); k text; v int;
begin
  if ip = 'noip' then return true; end if;
  k := p_kind || '@' || ip;
  delete from login_attempts where phone = k and last_at < now() - interval '15 minutes';
  insert into login_attempts (phone, n) values (k, 1)
  on conflict (phone) do update set n = login_attempts.n + 1, last_at = now() returning n into v;
  return v <= p_max;
end $$;

revoke all on function public.bk_client_ip() from public, anon, authenticated;
revoke all on function public.bk_login_clear(text) from public, anon, authenticated;
revoke all on function public.bk_ip_hit(text, int) from public, anon, authenticated;

-- patch the existing functions in place (exact text swaps; any swap that finds nothing stops the whole migration)
do $mig$
declare
  r record; def text; nd text;
  swaps text[][] := array[
    -- clear on success / reset / unlock: every address, not just the bare phone row
    ['bk_login',                        'delete from login_attempts where phone = p_phone;', 'perform bk_login_clear(p_phone);'],
    ['bk_admin_login',                  'delete from login_attempts where phone = p_phone;', 'perform bk_login_clear(p_phone);'],
    ['bk_admin_recover',                'delete from login_attempts where phone = p_phone;', 'perform bk_login_clear(p_phone);'],
    ['bk_admin_reset_password',         'delete from login_attempts where phone = v_phone;', 'perform bk_login_clear(v_phone);'],
    ['bk_admin_unlock',                 'delete from login_attempts where phone = v_phone;', 'perform bk_login_clear(v_phone);'],
    ['bk_admin_set_password_by_ticket', 'delete from login_attempts where phone = u.phone;', 'perform bk_login_clear(u.phone);'],
    ['bk_set_password',                 'delete from login_attempts where phone = u.phone;', 'perform bk_login_clear(u.phone);'],
    -- one answer for "no such account" and "wrong password", taking the same time
    ['bk_login', 'if u.id is null then perform bk_login_fail(p_phone); return json_build_object(''error'',''nouser''); end if;',
                 'if u.id is null then perform bk_login_fail(p_phone); perform crypt(coalesce(p_hash,''''), gen_salt(''bf'', 6)); return json_build_object(''error'',''badpass''); end if;'],
    ['bk_admin_login', 'if u.id is null or u.role <> ''admin'' then perform bk_login_fail(p_phone); return json_build_object(''error'',''notadmin''); end if;',
                       'if u.id is null or u.role <> ''admin'' then perform bk_login_fail(p_phone); perform crypt(coalesce(p_hash,''''), gen_salt(''bf'', 6)); return json_build_object(''error'',''badpass''); end if;'],
    ['bk_admin_recover', 'if u.id is null then perform bk_login_fail(p_phone); return json_build_object(''error'',''notadmin''); end if;',
                         'if u.id is null then perform bk_login_fail(p_phone); return json_build_object(''error'',''badcode''); end if;'],
    -- OTP sends: per-phone and bot-wide WhatsApp caps
    ['bk_verify_send_claim', '  is_sy := t.phone like ''+963%'';',
     '  if (select coalesce(sum(sends), 0) from verify_tickets where phone = t.phone and channel = ''wa_code'' and last_sent_at > now() - interval ''1 hour'') >= 4
     or (select coalesce(sum(sends), 0) from verify_tickets where phone = t.phone and channel = ''wa_code'' and last_sent_at > now() - interval ''24 hours'') >= 8
     or (select coalesce(sum(sends), 0) from verify_tickets where channel = ''wa_code'' and last_sent_at > now() - interval ''1 hour'') >= 150 then
    return json_build_object(''error'',''throttled'');
  end if;
  is_sy := t.phone like ''+963%'';'],
    -- verification starts: 20 per address per 15 minutes
    ['bk_verify_start', '  if p_phone !~ ''^\+[0-9]{8,15}$'' then return json_build_object(''error'',''badphone''); end if;',
     '  if p_phone !~ ''^\+[0-9]{8,15}$'' then return json_build_object(''error'',''badphone''); end if;
  if not bk_ip_hit(''verify'', 20) then return json_build_object(''error'',''throttled''); end if;']
  ];
  i int;
begin
  for i in 1 .. array_length(swaps, 1) loop
    select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = swaps[i][1];
    if def is null then raise exception 'function % not found', swaps[i][1]; end if;
    if position(swaps[i][2] in def) = 0 then raise exception 'swap % not found in %', i, swaps[i][1]; end if;
    nd := replace(def, swaps[i][2], swaps[i][3]);
    execute nd;
  end loop;
end $mig$;

-- 8: the unused Supabase-Auth 'properties' bucket: nobody may write to it any more (public read of what is there stays)
drop policy if exists "owners upload into their folder" on storage.objects;
drop policy if exists "owners manage their folder" on storage.objects;
drop policy if exists "owners delete in their folder" on storage.objects;

-- 8: Balkoun does not use Supabase Auth (own users table + tokens); refuse any new auth.users row so the open
-- e-mail signup cannot hand anyone an "authenticated" session
create or replace function public.bk_no_auth_signup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin raise exception 'Supabase Auth sign-up is closed on Balkoun'; end $$;
revoke all on function public.bk_no_auth_signup() from public, anon, authenticated;
drop trigger if exists bk_no_auth_signup on auth.users;
create trigger bk_no_auth_signup before insert on auth.users for each row execute function public.bk_no_auth_signup();
