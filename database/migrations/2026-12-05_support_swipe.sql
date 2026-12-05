-- 2026-12-05 owner: the employee answers in two ways — in a group she makes herself (as before) OR by swiping (reply)
-- on a client's message in her own chat with «بلكون». The bot never creates groups (risk to Balkoun's number).
-- To know which client a swiped message belongs to, every message Balkoun sends to an employee's own chat about a
-- client is remembered here by its WhatsApp id (the «stanza» part). Rows older than 60 days are dropped by the cron.
create table if not exists public.support_dm (
  stanza     text primary key,
  client_id  bigint not null references public.support_clients(id) on delete cascade,
  agent_id   bigint references public.support_agents(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists support_dm_created on public.support_dm (created_at);
alter table public.support_dm enable row level security;   -- no policies: only the bk-intake function (service role) uses it
revoke all on public.support_dm from anon, authenticated;
