-- 2026-12-05 owner: the client's code is 3 digits only («#482»), picked at random by the database.
-- 900 codes are plenty for the conversations open at one time, not for every client ever: a code is unique among the
-- conversations that are NOT closed; a closed one keeps its code in the history, and the same digits may later go to
-- someone else. (Old «K12345» codes stay valid.) If ever 300 random tries find no free 3-digit code, 4 digits are used.

alter table public.support_clients drop constraint if exists support_clients_code_check;
alter table public.support_clients add constraint support_clients_code_check check (code ~ '^(K\d{4,6}|\d{3,4})$');
alter table public.support_clients drop constraint if exists support_clients_code_key;
create unique index if not exists support_clients_code_live on public.support_clients (code) where status <> 'closed';

create or replace function public.bk_support_new_code() returns text language plpgsql security definer set search_path = public as $$
declare c text; n int := 0;
begin
  loop
    n := n + 1;
    c := case when n <= 300 then (floor(random() * 900) + 100)::int::text else (floor(random() * 9000) + 1000)::int::text end;
    exit when not exists (select 1 from support_clients where code = c and status <> 'closed');
  end loop;
  return c;
end $$;

-- the owner re-opens a closed conversation from the panel (transfer / take): if its old digits went to someone else
-- meanwhile, it gets fresh ones
create or replace function public.bk_support_assign(p_client bigint, p_agent bigint, p_history boolean, p_by uuid, p_kind text)
returns json language plpgsql security definer set search_path = public as $$
declare cl support_clients; ag support_agents;
begin
  select * into cl from support_clients where id = p_client for update;
  select * into ag from support_agents where id = p_agent;
  if cl.id is null or ag.id is null then raise exception 'not_found'; end if;
  if not ag.active or ag.deleted_at is not null then raise exception 'agent_stopped'; end if;
  if cl.status = 'closed' and exists (select 1 from support_clients where code = cl.code and status <> 'closed' and id <> cl.id) then
    update support_clients set code = bk_support_new_code() where id = cl.id returning * into cl;
  end if;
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
revoke all on function public.bk_support_new_code(), public.bk_support_assign(bigint,bigint,boolean,uuid,text) from public, anon, authenticated;
