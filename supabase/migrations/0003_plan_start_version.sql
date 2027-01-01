-- GoWord 0003: separate plan start/position and log generation.
-- Run after 0002_sync_auth.sql.

alter table public.profiles
  add column if not exists position_ref text,
  add column if not exists plan_version integer not null default 1;

update public.profiles
set position_ref = start_ref
where position_ref is null;

alter table public.reading_logs
  add column if not exists plan_generation integer not null default 0;

create index if not exists reading_logs_plan_generation_idx
  on public.reading_logs (user_id, target_date, plan_generation);