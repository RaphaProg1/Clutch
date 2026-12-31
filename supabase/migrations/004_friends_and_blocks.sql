-- Run only after 001-003. No administrative key belongs in the desktop.
begin;
create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  check (requester <> recipient)
);
create unique index friend_requests_pair on public.friend_requests (least(requester,recipient),greatest(requester,recipient));
create index friend_requests_recipient on public.friend_requests(recipient,status,created_at desc);
create index friend_requests_requester on public.friend_requests(requester,status,created_at desc);
create table public.user_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker,blocked),
  check (blocker <> blocked)
);
create index user_blocks_blocked on public.user_blocks(blocked);
create table public.friend_request_daily (
  requester uuid not null references auth.users(id) on delete cascade,
  day date not null,
  sent integer not null check(sent between 1 and 20),
  primary key(requester,day)
);
alter table public.friend_requests enable row level security;
alter table public.user_blocks enable row level security;
alter table public.friend_request_daily enable row level security;
create policy friend_requests_participants on public.friend_requests for select to authenticated using (requester=auth.uid() or recipient=auth.uid());
create policy user_blocks_owner on public.user_blocks for select to authenticated using (blocker=auth.uid());
revoke all on public.friend_requests,public.user_blocks,public.friend_request_daily from public,anon,authenticated;
grant select on public.friend_requests,public.user_blocks to authenticated;

create function public.request_friend(target uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid(); found uuid; quota integer;
begin
  if subject is null or target is null or subject=target then raise exception 'Invalid target' using errcode='22023'; end if;
  if not exists(select 1 from public.profiles where id=target and visibility='public') then raise exception 'Profile unavailable' using errcode='22023'; end if;
  if exists(select 1 from public.user_blocks where (blocker=subject and blocked=target) or (blocker=target and blocked=subject)) then raise exception 'Blocked' using errcode='42501'; end if;
  if (select count(*) from public.friend_requests where requester=subject and status='pending')>=20 then raise exception 'Pending request limit' using errcode='42501'; end if;
  insert into public.friend_request_daily(requester,day,sent) values(subject,current_date,1)
  on conflict(requester,day) do update set sent=public.friend_request_daily.sent+1 where public.friend_request_daily.sent<20
  returning sent into quota;
  if quota is null then raise exception 'Daily request limit' using errcode='42501'; end if;
  insert into public.friend_requests(requester,recipient) values(subject,target)
  on conflict do nothing returning id into found;
  if found is null then select id into found from public.friend_requests where (requester=subject and recipient=target) or (requester=target and recipient=subject); end if;
  return found;
end $$;
create function public.respond_friend(request_id uuid, accept_request boolean) returns void
language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid(); affected integer;
begin
  if subject is null or request_id is null or accept_request is null then raise exception 'Invalid request' using errcode='22023'; end if;
  if accept_request then
    update public.friend_requests set status='accepted' where id=request_id and recipient=subject and status='pending'
      and not exists(select 1 from public.user_blocks b where (b.blocker=subject and b.blocked=requester) or (b.blocker=requester and b.blocked=subject));
  else
    delete from public.friend_requests where id=request_id and recipient=subject and status='pending';
  end if;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Request unavailable' using errcode='42501'; end if;
end $$;
create function public.remove_friend(request_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid(); affected integer;
begin
  if subject is null or request_id is null then raise exception 'Invalid request' using errcode='22023'; end if;
  delete from public.friend_requests where id=request_id and (requester=subject or recipient=subject);
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Request unavailable' using errcode='42501'; end if;
end $$;
create function public.block_account(target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid();
begin
  if subject is null or target is null or target=subject then raise exception 'Invalid target' using errcode='22023'; end if;
  insert into public.user_blocks(blocker,blocked) values(subject,target) on conflict do nothing;
  delete from public.friend_requests where (requester=subject and recipient=target) or (requester=target and recipient=subject);
end $$;
create function public.unblock_account(target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid();
begin
  if subject is null or target is null then raise exception 'Invalid target' using errcode='22023'; end if;
  delete from public.user_blocks where blocker=subject and blocked=target;
end $$;
revoke all on function public.request_friend(uuid),public.respond_friend(uuid,boolean),public.remove_friend(uuid),public.block_account(uuid),public.unblock_account(uuid) from public,anon;
grant execute on function public.request_friend(uuid),public.respond_friend(uuid,boolean),public.remove_friend(uuid),public.block_account(uuid),public.unblock_account(uuid) to authenticated;
commit;
