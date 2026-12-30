-- Deployment baseline. No service role key belongs in the desktop.
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 display_name text not null check(char_length(display_name) between 1 and 40),
 visibility text not null default 'private' check(visibility in ('private','public'))
);
create table public.reports (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users on delete cascade,
 title text not null check(char_length(title) between 1 and 120),
 body jsonb not null check(octet_length(body::text)<=1048576),
 visibility text not null default 'private' check(visibility in ('private','public')),
 created_at timestamptz not null default now()
);
create table public.backups(
 owner uuid primary key references auth.users on delete cascade,
 data jsonb not null check(octet_length(data::text)<=8388608),
 updated_at timestamptz not null default now()
);
create table public.moderation_reports(
 id uuid primary key default gen_random_uuid(),
 reporter uuid not null references auth.users on delete cascade,
 report uuid not null references public.reports on delete cascade,
 reason text not null check(char_length(reason) between 1 and 1000),
 created_at timestamptz not null default now(),
 unique(reporter,report)
);
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.backups enable row level security;
alter table public.moderation_reports enable row level security;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or visibility='public');
create policy profile_insert on public.profiles for insert to authenticated with check(id=auth.uid());
create policy profile_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy profile_delete on public.profiles for delete to authenticated using(id=auth.uid());
create policy report_read on public.reports for select to authenticated using(owner=auth.uid() or visibility='public');
create policy report_insert on public.reports for insert to authenticated with check(owner=auth.uid());
create policy report_update on public.reports for update to authenticated using(owner=auth.uid()) with check(owner=auth.uid());
create policy report_delete on public.reports for delete to authenticated using(owner=auth.uid());
create policy backup_owner on public.backups for all to authenticated using(owner=auth.uid()) with check(owner=auth.uid());
create policy moderation_submit on public.moderation_reports for insert to authenticated with check(reporter=auth.uid() and exists(select 1 from public.reports r where r.id=report and r.visibility='public'));
create policy moderation_own on public.moderation_reports for select to authenticated using(reporter=auth.uid());
revoke all on public.profiles,public.reports,public.backups,public.moderation_reports from anon;
grant select,insert,update,delete on public.profiles,public.reports,public.backups to authenticated;
grant select,insert on public.moderation_reports to authenticated;
-- No competitive leaderboard accepts user-supplied scores.
