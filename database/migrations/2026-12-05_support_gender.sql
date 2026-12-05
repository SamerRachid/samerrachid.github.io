-- 2026-12-05 owner: employees are men and women; the WhatsApp words to each follow it («اكتب» / «اكتبي»). Existing rows: 'f' (the old wording).
-- (owner alerts live in site_content.extras.support: alert_on, alert_min, alert_again, alert_phone, complaint_on — no schema needed)
alter table public.support_agents add column if not exists gender text not null default 'f' check (gender in ('m','f'));

create or replace function public.bk_admin_support_agent_save(p_token text, p_agent jsonb) returns json language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; d text := bk_intake_norm_phone(p_agent->>'phone'); r support_agents; pv text[]; old support_agents;
        g text := case when p_agent->>'gender' in ('m','f') then p_agent->>'gender' end;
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
             provinces = pv, is_owner = coalesce((p_agent->>'is_owner')::boolean,false), active = true, stopped_at = null, deleted_at = null, last_assigned_at = null,
             gender = coalesce(g, gender)
       where id = old.id returning * into r;
    else
      insert into support_agents (name, shown_name, phone, provinces, is_owner, gender)
           values (left(btrim(p_agent->>'name'),60), nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''), d, pv, coalesce((p_agent->>'is_owner')::boolean,false), coalesce(g,'f'))
        returning * into r;
    end if;
  else
    if exists (select 1 from support_agents where phone = d and id <> (p_agent->>'id')::bigint) then raise exception 'phone_taken'; end if;
    update support_agents set name = left(btrim(p_agent->>'name'),60), shown_name = nullif(left(btrim(coalesce(p_agent->>'shown_name','')),40),''),
           phone = d, provinces = pv, is_owner = coalesce((p_agent->>'is_owner')::boolean, is_owner), gender = coalesce(g, gender)
     where id = (p_agent->>'id')::bigint and deleted_at is null returning * into r;
    if r.id is null then raise exception 'not_found'; end if;
  end if;
  if coalesce(r.is_owner,false) then update support_agents set is_owner = false where is_owner and id <> r.id; end if;
  insert into support_events (agent_id, kind, detail, by_admin) values (r.id, 'agent_saved', jsonb_build_object('name', r.name), uid);
  return row_to_json(r);
end $$;
revoke all on function public.bk_admin_support_agent_save(text,jsonb) from public;
grant execute on function public.bk_admin_support_agent_save(text,jsonb) to anon, authenticated;
