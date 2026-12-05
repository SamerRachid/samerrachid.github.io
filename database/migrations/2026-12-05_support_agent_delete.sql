-- 2026-12-05 owner: «حذف موظف» in the panel. Soft delete: the row stays so old conversations keep the name («m1 (محذوف)»).
-- Refused while the employee still has open or held clients (move them first). Re-adding the same number later revives the row.

alter table public.support_agents add column if not exists deleted_at timestamptz;

-- a deleted employee is nobody: her number is treated like anyone else's
create or replace function public.bk_support_who(p_phone text) returns json language plpgsql stable security definer set search_path = public, extensions as $$
declare d text := bk_intake_norm_phone(p_phone); s jsonb; mem boolean; adm boolean; ag support_agents; cl support_clients;
begin
  if d is null then return json_build_object('member', false); end if;
  s := to_jsonb(bk_intake_sender('whatsapp', '+' || d));
  adm := coalesce((s->>'is_admin')::boolean, false)
      or exists (select 1 from users where role = 'admin' and admin_suspended_at is null and bk_intake_norm_phone(phone) = d);
  mem := (s->>'agency_id') is not null or (s->>'user_id') is not null
      or exists (select 1 from users where bk_intake_norm_phone(phone) = d and coalesce(blocked,false) = false);
  select * into ag from support_agents where phone = d and deleted_at is null;
  select * into cl from support_clients where phone = d;
  return json_build_object('member', mem, 'admin', adm, 'agent', case when ag.id is null then null else row_to_json(ag) end,
                           'client', case when cl.id is null then null else row_to_json(cl) end);
end $$;

create or replace function public.bk_support_pick(p_province text) returns bigint language sql stable security definer set search_path = public as $$
  select id from support_agents
   where active and not is_owner and deleted_at is null
   order by (p_province is not null and p_province = any(provinces)) desc, last_assigned_at asc nulls first, id
   limit 1;
$$;

create or replace function public.bk_support_assign(p_client bigint, p_agent bigint, p_history boolean, p_by uuid, p_kind text)
returns json language plpgsql security definer set search_path = public as $$
declare cl support_clients; ag support_agents;
begin
  select * into cl from support_clients where id = p_client for update;
  select * into ag from support_agents where id = p_agent;
  if cl.id is null or ag.id is null then raise exception 'not_found'; end if;
  if not ag.active or ag.deleted_at is not null then raise exception 'agent_stopped'; end if;
  update support_clients set agent_id = ag.id, status = 'open', closed_at = null,
         group_id = case when cl.agent_id is distinct from ag.id then null else group_id end,
         history_from = case when p_history then coalesce(history_from, created_at) else now() end
   where id = cl.id;
  update support_agents set last_assigned_at = now() where id = ag.id and p_kind = 'assign';
  insert into support_events (client_id, agent_id, kind, detail, by_admin)
       values (cl.id, ag.id, p_kind, jsonb_build_object('from', cl.agent_id, 'history', p_history), p_by);
  return json_build_object('ok', true, 'client', (select row_to_json(c) from support_clients c where id = cl.id), 'agent', row_to_json(ag),
                           'old_group', case when cl.agent_id is distinct from ag.id then cl.group_id end, 'old_agent', cl.agent_id);
end $$;
revoke all on function public.bk_support_who(text), public.bk_support_pick(text), public.bk_support_assign(bigint,bigint,boolean,uuid,text) from public, anon, authenticated;

-- the page: deleted employees leave the team list but stay in «gone» so old chats still show who answered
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
          from support_agents a where a.deleted_at is null) x), '[]'::json),
    'gone', coalesce((select json_agg(json_build_object('id', a.id, 'name', a.name, 'deleted_at', a.deleted_at)) from support_agents a where a.deleted_at is not null), '[]'::json),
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
        select e.*, c.code, c.name as client_name, a.name || case when a.deleted_at is not null then ' (محذوف)' else '' end as agent_name from support_events e
          left join support_clients c on c.id = e.client_id left join support_agents a on a.id = e.agent_id
         where e.kind in ('extra_member','foreign_msg','stopped_writes','unknown_group','unknown_sender','relay_failed') order by e.created_at desc limit 100) x), '[]'::json));
end $$;

create or replace function public.bk_admin_support_thread(p_token text, p_client bigint) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_thread', null, false, p_client::text, null);
  return json_build_object(
    'messages', coalesce((select json_agg(x order by x.created_at) from (
        select m.id, m.dir, m.kind, m.body, m.media_mime, m.wa_id, m.relayed, m.created_at,
               a.name || case when a.deleted_at is not null then ' (محذوف)' else '' end as agent_name
          from support_messages m left join support_agents a on a.id = m.agent_id where m.client_id = p_client order by m.created_at desc limit 300) x), '[]'::json),
    'events', coalesce((select json_agg(x order by x.created_at) from (
        select e.kind, e.detail, e.created_at, a.name || case when a.deleted_at is not null then ' (محذوف)' else '' end as agent_name
          from support_events e left join support_agents a on a.id = e.agent_id
         where e.client_id = p_client order by e.created_at desc limit 100) x), '[]'::json));
end $$;

-- adding a number that belonged to a deleted employee brings that row back (same history), as a fresh employee
create or replace function public.bk_admin_support_agent_save(p_token text, p_agent jsonb) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; d text := bk_intake_norm_phone(p_agent->>'phone'); r support_agents; pv text[]; old support_agents;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_agent_save', null, true, coalesce(p_agent->>'name',''), null);
  if d is null or d !~ '^\d{8,15}$' or regexp_replace(coalesce(p_agent->>'phone',''), '\D', '', 'g') ~ '^0' then raise exception 'bad_phone'; end if;
  if btrim(coalesce(p_agent->>'name','')) = '' then raise exception 'bad_name'; end if;
  select coalesce(array_agg(x), '{}') into pv from jsonb_array_elements_text(coalesce(p_agent->'provinces','[]'::jsonb)) x;
  if nullif(p_agent->>'id','') is null then
    select * into old from support_agents where phone = d;
    if old.id is not null and old.deleted_at is null then raise exception 'phone_taken'; end if;
    if old.id is not null then
      update support_agents set name = left(btrim(p_agent->>'name'),60), shown_name = nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''),
             provinces = pv, is_owner = coalesce((p_agent->>'is_owner')::boolean,false), active = true, stopped_at = null, deleted_at = null, last_assigned_at = null
       where id = old.id returning * into r;
    else
      insert into support_agents (name, shown_name, phone, provinces, is_owner)
           values (left(btrim(p_agent->>'name'),60), nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''), d, pv, coalesce((p_agent->>'is_owner')::boolean,false))
        returning * into r;
    end if;
  else
    if exists (select 1 from support_agents where phone = d and id <> (p_agent->>'id')::bigint) then raise exception 'phone_taken'; end if;
    update support_agents set name = left(btrim(p_agent->>'name'),60), shown_name = nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''),
           phone = d, provinces = pv, is_owner = coalesce((p_agent->>'is_owner')::boolean, is_owner)
     where id = (p_agent->>'id')::bigint and deleted_at is null returning * into r;
    if r.id is null then raise exception 'not_found'; end if;
  end if;
  if coalesce(r.is_owner,false) then update support_agents set is_owner = false where is_owner and id <> r.id; end if;
  insert into support_events (agent_id, kind, detail, by_admin) values (r.id, 'agent_saved', jsonb_build_object('name', r.name), uid);
  return row_to_json(r);
end $$;

-- delete: only when nobody is left with her (open or held clients must be moved first)
create or replace function public.bk_admin_support_agent_delete(p_token text, p_id bigint) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; ag support_agents; n int;
begin
  uid := bk_admin_uid(p_token); perform bk_admin_need(uid, array['support']::text[], 'bk_admin_support_agent_delete', null, true, p_id::text, null);
  select * into ag from support_agents where id = p_id and deleted_at is null for update;
  if ag.id is null then raise exception 'not_found'; end if;
  select count(*) into n from support_clients where agent_id = p_id and status in ('open','held');
  if n > 0 then raise exception 'has_clients:%', n; end if;
  update support_agents set deleted_at = now(), active = false, is_owner = false, stopped_at = coalesce(stopped_at, now()) where id = p_id;
  insert into support_events (agent_id, kind, detail, by_admin) values (p_id, 'agent_deleted', jsonb_build_object('name', ag.name, 'phone', ag.phone), uid);
  return json_build_object('ok', true);
end $$;

insert into admin_perm_map (action, need) values ('bk_admin_support_agent_delete', array['support.edit'])
on conflict (action) do update set need = excluded.need;

revoke all on function public.bk_admin_support(text), public.bk_admin_support_thread(text,bigint), public.bk_admin_support_agent_save(text,jsonb), public.bk_admin_support_agent_delete(text,bigint) from public;
grant execute on function public.bk_admin_support(text), public.bk_admin_support_thread(text,bigint), public.bk_admin_support_agent_save(text,jsonb), public.bk_admin_support_agent_delete(text,bigint) to anon, authenticated;
