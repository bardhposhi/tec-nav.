create table if not exists public.road_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('traffic', 'roadwork', 'police', 'radar', 'crash', 'hazard')),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint road_reports_expiry_valid check (
    expires_at > created_at and expires_at <= created_at + interval '25 hours'
  )
);

create index if not exists road_reports_active_idx on public.road_reports (expires_at);

alter table public.road_reports enable row level security;

drop policy if exists "Read active road reports" on public.road_reports;
create policy "Read active road reports"
  on public.road_reports for select
  to authenticated
  using (expires_at > now());

drop policy if exists "Create own road reports" on public.road_reports;
create policy "Create own road reports"
  on public.road_reports for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and expires_at > now()
    and expires_at <= now() + interval '25 hours'
  );
