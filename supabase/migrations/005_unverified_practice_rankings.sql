-- Apply after 001-004. Client-submitted practice results are always unverified.
begin;
create table public.community_scores (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references public.profiles(id) on delete cascade,
 drill text not null check (drill in ('flick','tracking','reflex','precision','switch','moving','movement','recoil')),
 peripheral text not null check (peripheral in ('mouse','controller')),
 duration_seconds integer not null check (duration_seconds in (30,60,120)),
 hits integer not null check (hits between 0 and 100000),
 shots integer not null check (shots between 0 and 100000),
 score integer not null check (score between 0 and 1000),
 created_at timestamptz not null default now(),
 score_day date not null default current_date,
 unique(owner,drill,peripheral,duration_seconds,score_day)
);
create index community_scores_rank on public.community_scores(drill,peripheral,duration_seconds,score desc,created_at);
create table public.community_score_daily (
 owner uuid not null references auth.users(id) on delete cascade,
 score_day date not null,
 attempts integer not null check(attempts between 1 and 10),
 primary key(owner,score_day)
);
alter table public.community_scores enable row level security;
alter table public.community_score_daily enable row level security;
create function public.social_pair_blocked(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_blocks b where
  (b.blocker=auth.uid() and b.blocked=target) or (b.blocker=target and b.blocked=auth.uid()))
$$;
revoke all on function public.social_pair_blocked(uuid) from public,anon;
grant execute on function public.social_pair_blocked(uuid) to authenticated;
create policy community_scores_read on public.community_scores for select to authenticated using (
 owner=auth.uid() or (
  exists(select 1 from public.profiles p where p.id=owner and p.visibility='public')
  and not public.social_pair_blocked(owner)
 )
);
create policy community_scores_delete on public.community_scores for delete to authenticated using(owner=auth.uid());
revoke all on public.community_scores,public.community_score_daily from public,anon,authenticated;
grant select,delete on public.community_scores to authenticated;

create function public.submit_practice_score(p_drill text,p_peripheral text,p_duration_seconds integer,p_hits integer,p_shots integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare subject uuid:=auth.uid(); result uuid; value integer; quota integer;
begin
 if subject is null or p_drill not in ('flick','tracking','reflex','precision','switch','moving','movement','recoil')
    or p_peripheral not in ('mouse','controller') or p_duration_seconds not in (30,60,120)
    or p_hits is null or p_shots is null or p_hits<0 or p_hits>100000 or p_shots<0 or p_shots>100000 then
   raise exception 'Invalid practice score' using errcode='22023';
 end if;
 if not exists(select 1 from public.profiles where id=subject and visibility='public') then raise exception 'Public profile required' using errcode='42501'; end if;
 if p_drill='movement' then
   if p_hits>1000 then raise exception 'Invalid waypoints' using errcode='22023'; end if;
   value:=p_hits;
 else
   if p_shots<10 or p_hits>p_shots then raise exception 'Invalid attempts' using errcode='22023'; end if;
   value:=round(100.0*p_hits/p_shots)::integer;
 end if;
 insert into public.community_score_daily(owner,score_day,attempts) values(subject,current_date,1)
 on conflict(owner,score_day) do update set attempts=public.community_score_daily.attempts+1 where public.community_score_daily.attempts<10
 returning attempts into quota;
 if quota is null then raise exception 'Daily limit reached' using errcode='42501'; end if;
 insert into public.community_scores(owner,drill,peripheral,duration_seconds,hits,shots,score)
 values(subject,p_drill,p_peripheral,p_duration_seconds,p_hits,p_shots,value)
 on conflict(owner,drill,peripheral,duration_seconds,score_day) do update
 set hits=excluded.hits,shots=excluded.shots,score=excluded.score,created_at=now()
 where excluded.score>public.community_scores.score
 returning id into result;
 return result;
end $$;
revoke all on function public.submit_practice_score(text,text,integer,integer,integer) from public,anon;
grant execute on function public.submit_practice_score(text,text,integer,integer,integer) to authenticated;
commit;
