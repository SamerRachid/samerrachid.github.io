-- The bot's admin pairing code lived in site_content.extras, which every visitor can read (and which the static pages
-- carry). Owner's yes 2026-12-24: keep it in a private table and issue a new one.
--   * bk_private: no policies, no grants to anon / authenticated — only the service role and definer functions read it
--   * a new code replaces the exposed one; the old one stops working at once
--   * bk_intake_cfg() (service role only) hands the code to the bot and the panel as before
--   * a trigger keeps the key out of site_content.extras for good
begin;

create table if not exists public.bk_private (k text primary key, v text, updated_at timestamptz not null default now());
alter table public.bk_private enable row level security;
revoke all on public.bk_private from public, anon, authenticated;

insert into public.bk_private (k, v)
select 'intake_admin_code', 'ADM-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(s.b, i) % 32), 1), '')
  from (select extensions.gen_random_bytes(10) as b) s, generate_series(0, 9) i
on conflict (k) do update set v = excluded.v, updated_at = now();

update public.site_content set extras = extras - 'intake_admin_code' where extras ? 'intake_admin_code';

create or replace function public.bk_intake_cfg()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
as $function$
  select jsonb_build_object(
    'intake_enabled', true, 'intake_wait_s', 90, 'intake_model', 'claude-haiku-4-5-20251001',
    'intake_max_photos', 12, 'intake_reply_lang', 'ar', 'intake_daily_limit', 30,
    'intake_price_in', 1, 'intake_price_out', 5, 'intake_admin_chats', '{}'::jsonb,
    'intake_admin_code', null, 'intake_bot', null, 'intake_wa_display', null, 'intake_telegram_on', true, 'intake_whatsapp_on', true)
  || coalesce((select (select jsonb_object_agg(key, value) from jsonb_each(coalesce(extras,'{}'::jsonb)) where key like 'intake\_%') from site_content where id = 1), '{}'::jsonb)
  || jsonb_build_object('intake_admin_code', (select v from bk_private where k = 'intake_admin_code'));
$function$;
revoke all on function public.bk_intake_cfg() from public, anon, authenticated;

create or replace function public.bk_content_no_private() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if new.extras ? 'intake_admin_code' then new.extras := new.extras - 'intake_admin_code'; end if;
  return new;
end $function$;
revoke all on function public.bk_content_no_private() from public, anon, authenticated;
drop trigger if exists trg_content_no_private on public.site_content;
create trigger trg_content_no_private before insert or update of extras on public.site_content
  for each row execute function public.bk_content_no_private();

commit;
