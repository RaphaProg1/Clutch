-- Incremental. Run after the existing initial migration. Never rerun 001.
begin;
create index if not exists reports_owner_created on public.reports(owner,created_at desc);
create index if not exists reports_public_created on public.reports(created_at desc) where visibility='public';
create index if not exists moderation_report_target on public.moderation_reports(report);
create or replace function public.delete_own_account(confirmation text)
returns void language plpgsql security definer set search_path = '' as $$
declare subject uuid := auth.uid();
begin
 if subject is null or confirmation is distinct from 'DELETE' then
   raise exception 'Confirmation required' using errcode='42501';
 end if;
 delete from auth.users where id=subject;
end $$;
revoke all on function public.delete_own_account(text) from public,anon;
grant execute on function public.delete_own_account(text) to authenticated;
commit;
