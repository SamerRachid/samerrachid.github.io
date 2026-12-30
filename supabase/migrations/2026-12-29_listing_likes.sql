-- Likes on a listing (owner 2026-12-29). One like per member per listing; the heart shows on the listing's
-- videos and on its page (website + app). Applied to the live project on 2026-12-29 (migration «listing_likes»).
create table if not exists public.listing_likes (
  user_id    uuid   not null references public.users(id)    on delete cascade,
  listing_id bigint not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index if not exists listing_likes_listing on public.listing_likes (listing_id);
alter table public.listing_likes enable row level security;          -- no policy: read and written only through the two functions
revoke all on public.listing_likes from anon, authenticated;

-- the highest milestone the owner was already told about (a like taken back and given again never repeats a bell line)
create table if not exists public.listing_like_marks (
  listing_id bigint primary key references public.listings(id) on delete cascade,
  told int not null default 0
);
alter table public.listing_like_marks enable row level security;
revoke all on public.listing_like_marks from anon, authenticated;

create or replace function public.bk_like(p_user uuid, p_listing bigint, p_on boolean, p_token text default null)
returns json language plpgsql security definer set search_path to 'public','extensions' as $$
declare l listings; n int; added int := 0; was int; u users; ar boolean;
begin
  perform bk_require_member(p_token, p_user);
  if p_user is null then raise exception 'not logged in'; end if;
  select * into l from listings where id = p_listing;
  if l.id is null or (l.status <> 'live' and l.user_id is distinct from p_user) then
    return json_build_object('ok', false, 'error', 'gone');
  end if;
  if p_on then
    insert into listing_likes (user_id, listing_id) values (p_user, p_listing) on conflict do nothing;
    get diagnostics added = row_count;
  else
    delete from listing_likes where user_id = p_user and listing_id = p_listing;
  end if;
  select count(*) into n from listing_likes where listing_id = p_listing;
  -- the owner's bell: the first like, then 5, 10, 25, 50, 100… — never for a like on one's own listing
  if added = 1 and l.user_id is not null and l.user_id <> p_user and n in (1,5,10,25,50,100,250,500,1000,2500,5000,10000) then
    begin
      select told into was from listing_like_marks where listing_id = p_listing;
      if coalesce(was, 0) < n then
        insert into listing_like_marks (listing_id, told) values (p_listing, n)
          on conflict (listing_id) do update set told = excluded.told;
        select * into u from users where id = l.user_id;
        ar := coalesce(u.lang, 'ar') = 'ar';
        -- type «system»: notifications.type allows a fixed list, and this is a plain bell line (no WhatsApp, no push)
        insert into notifications (user_id, type, title, body, link) values (
          l.user_id, 'system',
          case when ar then 'إعجاب على إعلانك ❤' else 'Your listing got a like ❤' end,
          case when ar then
                 case when n = 1 then 'إعلانك ' || coalesce(l.ref, '') || ' نال أول إعجاب.'
                      else 'عدد الإعجابات على إعلانك ' || coalesce(l.ref, '') || ' صار ' || n || '.' end
               else
                 case when n = 1 then 'Your listing ' || coalesce(l.ref, '') || ' got its first like.'
                      else 'Your listing ' || coalesce(l.ref, '') || ' reached ' || n || ' likes.' end
          end,
          '/#/listing/' || p_listing);
      end if;
    exception when others then null;   -- the bell must never break the like itself
    end;
  end if;
  return json_build_object('ok', true, 'liked', p_on, 'count', n);
end $$;

-- counts for the listings on screen (anyone), and which of them the member liked (ids null = all of the member's likes)
create or replace function public.bk_likes(p_ids bigint[] default null, p_user uuid default null, p_token text default null)
returns json language plpgsql security definer set search_path to 'public','extensions' as $$
declare counts json; mine json := '[]'::json; ids bigint[];
begin
  ids := case when p_ids is null then null else p_ids[1:2000] end;
  select coalesce(json_object_agg(listing_id, n), '{}'::json) into counts
    from (select listing_id, count(*) n from listing_likes where ids is not null and listing_id = any(ids) group by 1) x;
  if p_user is not null and bk_member_uid(p_token) is not distinct from p_user then
    select coalesce(json_agg(listing_id), '[]'::json) into mine
      from listing_likes where user_id = p_user and (ids is null or listing_id = any(ids));
  end if;
  return json_build_object('counts', counts, 'mine', mine);
end $$;

revoke all on function public.bk_like(uuid,bigint,boolean,text) from public;
revoke all on function public.bk_likes(bigint[],uuid,text) from public;
grant execute on function public.bk_like(uuid,bigint,boolean,text) to anon, authenticated, service_role;
grant execute on function public.bk_likes(bigint[],uuid,text) to anon, authenticated, service_role;
