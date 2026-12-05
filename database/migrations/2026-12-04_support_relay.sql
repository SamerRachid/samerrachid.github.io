-- 2026-12-04 «الدعم عبر واتساب» (owner's spec): non-members who write to Balkoun's WhatsApp are handed to an employee.
-- The employee works from her own WhatsApp: one group per client, made by hand (employee + «بلكون»), linked by «#code».
-- Everything the client sends is relayed into that group by the Balkoun number; what the employee writes there goes back
-- to the client from the Balkoun number. Other people in the group are never relayed (logged as incidents).
-- Members (phone matches a member or an approved office) keep the listing bot exactly as before. OTP is untouched.
-- NOT APPLIED until the owner has seen the screenshots and said yes.

create table if not exists public.support_agents (
  id               bigserial primary key,
  name             text not null check (char_length(name) between 1 and 60),
  shown_name       text check (shown_name is null or char_length(shown_name) <= 40),   -- the name the client reads in «… سيكون معك قريباً»
  phone            text not null unique check (phone ~ '^\d{8,15}$'),                  -- digits only, with country code
  provinces        text[] not null default '{}',
  active           boolean not null default true,
  is_owner         boolean not null default false,                                    -- the owner's number: outside the rotation, can take any client
  last_assigned_at timestamptz,
  stopped_at       timestamptz,
  created_at       timestamptz not null default now()
);

create table if not exists public.support_clients (
  id            bigserial primary key,
  phone         text not null unique check (phone ~ '^\d{8,15}$'),
  name          text,
  code          text not null unique check (code ~ '^K\d{4,6}$'),
  agent_id      bigint references public.support_agents(id) on delete set null,
  status        text not null default 'queue' check (status in ('province','queue','open','held','closed')),
  province      text,
  asks          int not null default 0,                -- times the province question was asked
  group_id      text unique,                           -- «…@g.us» once the employee linked a group
  history_from  timestamptz,                           -- what the current employee may read (a transfer without the old messages moves it)
  created_at    timestamptz not null default now(),
  last_in_at    timestamptz,
  last_out_at   timestamptz,
  closed_at     timestamptz
);
create index if not exists support_clients_agent on public.support_clients(agent_id, status);

create table if not exists public.support_messages (
  id          bigserial primary key,
  client_id   bigint not null references public.support_clients(id) on delete cascade,
  dir         text not null check (dir in ('in','out','sys')),   -- in = client, out = employee via Balkoun, sys = the system's own notes
  agent_id    bigint references public.support_agents(id) on delete set null,
  kind        text not null default 'text' check (kind in ('text','image','video','audio','file','location','other')),
  body        text check (body is null or char_length(body) <= 4000),
  media_mime  text,
  wa_id       text,
  src_id      text,                                              -- WAHA's id of the incoming event: a retried webhook is handled once
  relayed     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists support_messages_client on public.support_messages(client_id, created_at);
create unique index if not exists support_messages_src on public.support_messages(src_id) where src_id is not null;

-- assignments, transfers, stops, links and incidents (extra member in a group, a stopped employee writing, unknown group)
create table if not exists public.support_events (
  id          bigserial primary key,
  client_id   bigint references public.support_clients(id) on delete cascade,
  agent_id    bigint references public.support_agents(id) on delete set null,
  kind        text not null,
  detail      jsonb not null default '{}'::jsonb,
  by_admin    uuid,
  created_at  timestamptz not null default now()
);
create index if not exists support_events_kind on public.support_events(kind, created_at desc);

alter table public.support_agents   enable row level security;
alter table public.support_clients  enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_events   enable row level security;
-- no policies: only the Edge Function (service role) and the SECURITY DEFINER functions below touch these tables
revoke all on public.support_agents, public.support_clients, public.support_messages, public.support_events from anon, authenticated;

-- settings live in site_content.extras.support (SY row): {on, mode: rr|manual|province, hide_phones, provinces[], texts}
-- (site_content.wa_number is the site's contact number, not the WAHA line, so it is not used here)
create or replace function public.bk_support_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select extras->'support' from site_content where country_code = 'SY' limit 1), '{}'::jsonb);
$$;

-- who is writing: a member (bot as today), an admin, an employee, a known client — or nobody yet
create or replace function public.bk_support_who(p_phone text) returns json language plpgsql stable security definer set search_path = public, extensions as $$
declare d text := bk_intake_norm_phone(p_phone); s jsonb; mem boolean; adm boolean; ag support_agents; cl support_clients;
begin
  if d is null then return json_build_object('member', false); end if;
  -- exactly what the listing bot recognises (local-format office numbers «09…», wa_number, admin chats, members) …
  s := to_jsonb(bk_intake_sender('whatsapp', '+' || d));
  adm := coalesce((s->>'is_admin')::boolean, false)
      or exists (select 1 from users where role = 'admin' and admin_suspended_at is null and bk_intake_norm_phone(phone) = d);
  -- … plus any member account, even while the bot's member switch is off
  mem := (s->>'agency_id') is not null or (s->>'user_id') is not null
      or exists (select 1 from users where bk_intake_norm_phone(phone) = d and coalesce(blocked,false) = false);
  select * into ag from support_agents where phone = d;
  select * into cl from support_clients where phone = d;
  return json_build_object('member', mem, 'admin', adm, 'agent', case when ag.id is null then null else row_to_json(ag) end,
                           'client', case when cl.id is null then null else row_to_json(cl) end);
end $$;

-- the next employee: by province first (least recently given a client), then anyone active; the owner is never picked
create or replace function public.bk_support_pick(p_province text) returns bigint language sql stable security definer set search_path = public as $$
  select id from support_agents
   where active and not is_owner
   order by (p_province is not null and p_province = any(provinces)) desc, last_assigned_at asc nulls first, id
   limit 1;
$$;

-- give a client to an employee (new, transfer, take). With p_history false the new employee starts from now.
create or replace function public.bk_support_assign(p_client bigint, p_agent bigint, p_history boolean, p_by uuid, p_kind text)
returns json language plpgsql security definer set search_path = public as $$
declare cl support_clients; ag support_agents;
begin
  select * into cl from support_clients where id = p_client for update;
  select * into ag from support_agents where id = p_agent;
  if cl.id is null or ag.id is null then raise exception 'not_found'; end if;
  if not ag.active then raise exception 'agent_stopped'; end if;
  update support_clients set agent_id = ag.id, status = 'open', closed_at = null,
         group_id = case when cl.agent_id is distinct from ag.id then null else group_id end,   -- the old group belonged to the old employee
         history_from = case when p_history then coalesce(history_from, created_at) else now() end
   where id = cl.id;
  update support_agents set last_assigned_at = now() where id = ag.id and p_kind = 'assign';
  insert into support_events (client_id, agent_id, kind, detail, by_admin)
       values (cl.id, ag.id, p_kind, jsonb_build_object('from', cl.agent_id, 'history', p_history), p_by);
  return json_build_object('ok', true, 'client', (select row_to_json(c) from support_clients c where id = cl.id), 'agent', row_to_json(ag),
                           'old_group', case when cl.agent_id is distinct from ag.id then cl.group_id end, 'old_agent', cl.agent_id);
end $$;

-- a waiting client gets an employee exactly once, even when two of its messages arrive together.
-- p_prefer: a returning client goes back to the same employee if she still works.
create or replace function public.bk_support_autoassign(p_client bigint, p_province text, p_prefer bigint default null)
returns json language plpgsql volatile security definer set search_path = public as $$
declare cl support_clients; aid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('bk_support_pick'));            -- one pick at a time: a fair round robin
  select * into cl from support_clients where id = p_client for update;
  if cl.id is null then raise exception 'not_found'; end if;
  if cl.status not in ('queue','province','closed') then return json_build_object('already', true, 'client', row_to_json(cl)); end if;
  if p_prefer is not null and exists (select 1 from support_agents where id = p_prefer and active) then aid := p_prefer;
  else aid := bk_support_pick(coalesce(p_province, cl.province)); end if;
  if aid is null then return json_build_object('none', true); end if;
  return bk_support_assign(p_client, aid, true, null, case when aid = p_prefer then 'reopen' else 'assign' end);
end $$;

create or replace function public.bk_support_new_code() returns text language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop c := 'K' || (floor(random() * 90000) + 10000)::int::text;          -- K10000–K99999
       exit when not exists (select 1 from support_clients where code = c); end loop;
  return c;
end $$;

revoke all on function public.bk_support_cfg(), public.bk_support_who(text), public.bk_support_pick(text),
  public.bk_support_assign(bigint,bigint,boolean,uuid,text), public.bk_support_autoassign(bigint,text,bigint), public.bk_support_new_code() from public, anon, authenticated;

-- ── panel (permissions «support.view» / «support.edit») ──────────────────────────────────────────────────────────
insert into admin_perm_map (action, need) values
  ('bk_admin_support', array['support.view']), ('bk_admin_support_thread', array['support.view']),
  ('bk_admin_support_agent_save', array['support.edit']), ('bk_admin_support_agent_active', array['support.edit']),
  ('bk_admin_support_settings', array['support.edit']), ('bk_admin_support_transfer', array['support.edit']),
  ('bk_admin_support_close', array['support.edit']), ('bk_admin_pending_codes', array['x.verify'])
on conflict (action) do update set need = excluded.need;

-- the whole page in one call: settings, employees with their counts, clients, incidents
create or replace function public.bk_admin_support(p_token text) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support', null, false, null, null);
  return json_build_object(
    'cfg', bk_support_cfg(),
    'agents', coalesce((select json_agg(x order by x.is_owner, x.active desc, x.id) from (
        select a.*, (select count(*) from support_clients c where c.agent_id = a.id and c.status = 'open') as open_n,
                    (select count(*) from support_clients c where c.agent_id = a.id and c.status = 'held') as held_n,
                    (select count(*) from support_clients c where c.agent_id = a.id and c.created_at > now() - interval '30 days') as month_n
          from support_agents a) x), '[]'::json),
    'clients', coalesce((select json_agg(x order by x.last_at desc nulls last) from (
        select c.id, c.phone, c.name, c.code, c.agent_id, c.status, c.province, c.group_id is not null as linked, c.created_at,
               greatest(c.last_in_at, c.last_out_at) as last_at, c.last_in_at, c.last_out_at,
               (select left(m.body, 140) from support_messages m where m.client_id = c.id and m.dir <> 'sys' order by m.created_at desc limit 1) as last_body,
               (select m.kind from support_messages m where m.client_id = c.id and m.dir <> 'sys' order by m.created_at desc limit 1) as last_kind,
               (select m.dir from support_messages m where m.client_id = c.id and m.dir <> 'sys' order by m.created_at desc limit 1) as last_dir,
               (select count(*) from support_messages m where m.client_id = c.id and m.dir = 'in' and m.created_at > coalesce(c.last_out_at, 'epoch')) as unanswered
          from support_clients c where c.status <> 'closed' or c.closed_at > now() - interval '14 days'
         order by greatest(c.last_in_at, c.last_out_at, c.created_at) desc limit 400) x), '[]'::json),
    'incidents', coalesce((select json_agg(x order by x.created_at desc) from (
        select e.*, c.code, c.name as client_name, a.name as agent_name from support_events e
          left join support_clients c on c.id = e.client_id left join support_agents a on a.id = e.agent_id
         where e.kind in ('extra_member','foreign_msg','stopped_writes','unknown_group','unknown_sender','relay_failed') order by e.created_at desc limit 100) x), '[]'::json));
end $$;

create or replace function public.bk_admin_support_thread(p_token text, p_client bigint) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_thread', null, false, p_client::text, null);
  return json_build_object(
    'messages', coalesce((select json_agg(x order by x.created_at) from (
        select m.id, m.dir, m.kind, m.body, m.media_mime, m.wa_id, m.relayed, m.created_at, a.name as agent_name
          from support_messages m left join support_agents a on a.id = m.agent_id where m.client_id = p_client order by m.created_at desc limit 300) x), '[]'::json),
    'events', coalesce((select json_agg(x order by x.created_at) from (
        select e.kind, e.detail, e.created_at, a.name as agent_name from support_events e left join support_agents a on a.id = e.agent_id
         where e.client_id = p_client order by e.created_at desc limit 100) x), '[]'::json));
end $$;

create or replace function public.bk_admin_support_agent_save(p_token text, p_agent jsonb) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; d text := bk_intake_norm_phone(p_agent->>'phone'); r support_agents; pv text[];
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_agent_save', null, true, coalesce(p_agent->>'name',''), null);
  if d is null or d !~ '^\d{8,15}$' or regexp_replace(coalesce(p_agent->>'phone',''), '\D', '', 'g') ~ '^0' then raise exception 'bad_phone'; end if;   -- with country code, never «09…»
  if btrim(coalesce(p_agent->>'name','')) = '' then raise exception 'bad_name'; end if;
  select coalesce(array_agg(x), '{}') into pv from jsonb_array_elements_text(coalesce(p_agent->'provinces','[]'::jsonb)) x;
  if nullif(p_agent->>'id','') is null then
    insert into support_agents (name, shown_name, phone, provinces, is_owner)
         values (left(btrim(p_agent->>'name'),60), nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''), d, pv, coalesce((p_agent->>'is_owner')::boolean,false))
      returning * into r;
  else
    update support_agents set name = left(btrim(p_agent->>'name'),60), shown_name = nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''),
           phone = d, provinces = pv, is_owner = coalesce((p_agent->>'is_owner')::boolean, is_owner)
     where id = (p_agent->>'id')::bigint returning * into r;
  end if;
  if coalesce(r.is_owner,false) then update support_agents set is_owner = false where is_owner and id <> r.id; end if;   -- one owner number
  insert into support_events (agent_id, kind, detail, by_admin) values (r.id, 'agent_saved', jsonb_build_object('name', r.name), uid);
  return row_to_json(r);
end $$;

-- stop / restart an employee. Stopping: nothing more reaches her at once; her clients wait («held») for the owner.
create or replace function public.bk_admin_support_agent_active(p_token text, p_id bigint, p_on boolean) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; n int := 0;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_agent_active', null, true, p_id::text, null);
  update support_agents set active = p_on, stopped_at = case when p_on then null else now() end where id = p_id;
  if not p_on then update support_clients set status = 'held' where agent_id = p_id and status = 'open'; get diagnostics n = row_count;
  else update support_clients set status = 'open' where agent_id = p_id and status = 'held'; get diagnostics n = row_count; end if;   -- back at work: her waiting clients are hers again
  insert into support_events (agent_id, kind, detail, by_admin) values (p_id, case when p_on then 'agent_started' else 'agent_stopped' end, jsonb_build_object(case when p_on then 'released' else 'held' end, n), uid);
  return json_build_object('ok', true, case when p_on then 'released' else 'held' end, n);
end $$;

create or replace function public.bk_admin_support_settings(p_token text, p_patch jsonb) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; cur jsonb; nx jsonb;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_settings', null, true, left(p_patch::text,300), null);
  if p_patch ? 'mode' and p_patch->>'mode' not in ('rr','manual','province') then raise exception 'bad_mode'; end if;
  select coalesce(extras->'support','{}'::jsonb) into cur from site_content where country_code = 'SY';
  nx := cur || p_patch;
  update site_content set extras = jsonb_set(coalesce(extras,'{}'::jsonb), '{support}', nx) where country_code = 'SY';
  return nx;
end $$;

-- the panel's transfer / take / close go through bk-intake (it also sends the WhatsApp notes); these check the permission
create or replace function public.bk_admin_support_transfer(p_token text, p_client bigint, p_agent bigint, p_history boolean, p_take boolean default false) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_transfer', null, true, p_client::text || '→' || p_agent::text, null);
  return bk_support_assign(p_client, p_agent, p_history, uid, case when p_take then 'take' else 'transfer' end);
end $$;

create or replace function public.bk_admin_support_close(p_token text, p_client bigint) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; cl support_clients;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_close', null, true, p_client::text, null);
  update support_clients set status = 'closed', closed_at = now() where id = p_client returning * into cl;
  insert into support_events (client_id, agent_id, kind, by_admin) values (p_client, cl.agent_id, 'closed', uid);
  return row_to_json(cl);
end $$;

-- plan B: sign-up codes still waiting, so the owner can send one by hand from his own WhatsApp (wa.me) if the number is down
create or replace function public.bk_admin_pending_codes(p_token text) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['verify']::text[], 'bk_admin_pending_codes', null, true, 'list', null);
  return coalesce((select json_agg(x order by x.created_at desc) from (
    select t.id, t.phone, t.purpose, t.channel, coalesce(t.otp, t.code) as code, t.created_at, t.expires_at, t.wa_sent_at, t.sends
      from verify_tickets t where t.purpose = 'signup' and t.status not in ('used','expired','verified') and t.expires_at > now() and t.phone is not null
     order by t.created_at desc limit 50) x), '[]'::json);
end $$;

revoke all on function public.bk_admin_support(text), public.bk_admin_support_thread(text,bigint), public.bk_admin_support_agent_save(text,jsonb),
  public.bk_admin_support_agent_active(text,bigint,boolean), public.bk_admin_support_settings(text,jsonb),
  public.bk_admin_support_transfer(text,bigint,bigint,boolean,boolean), public.bk_admin_support_close(text,bigint), public.bk_admin_pending_codes(text) from public;
grant execute on function public.bk_admin_support(text), public.bk_admin_support_thread(text,bigint), public.bk_admin_support_agent_save(text,jsonb),
  public.bk_admin_support_agent_active(text,bigint,boolean), public.bk_admin_support_settings(text,jsonb),
  public.bk_admin_support_transfer(text,bigint,bigint,boolean,boolean), public.bk_admin_support_close(text,bigint), public.bk_admin_pending_codes(text) to anon, authenticated;
