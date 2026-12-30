-- Optional cloud backup. Existing initial tables are preserved.
begin;
alter table public.backups add column if not exists revision bigint not null default 1 check(revision>0);
create or replace function public.write_own_backup(payload jsonb,expected_revision bigint)
returns bigint language plpgsql security definer set search_path='' as $$
declare subject uuid := auth.uid(); next_revision bigint;
begin
 if subject is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if expected_revision<0 or expected_revision is null or payload is null
 or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>8388608 then
 raise exception 'Invalid payload' using errcode='22023'; end if;
 if expected_revision=0 then
  insert into public.backups(owner,data,revision,updated_at) values(subject,payload,1,now())
  on conflict(owner) do nothing returning revision into next_revision;
 else
  update public.backups set data=payload,revision=revision+1,updated_at=now()
  where owner=subject and revision=expected_revision returning revision into next_revision;
 end if;
 if next_revision is null then raise exception 'Backup conflict' using errcode='40001'; end if;
 return next_revision;
end $$;
revoke all on function public.write_own_backup(jsonb,bigint) from public,anon;
grant execute on function public.write_own_backup(jsonb,bigint) to authenticated;
-- Updates must use the compare-and-swap RPC.
revoke insert,update on public.backups from authenticated;
commit;
