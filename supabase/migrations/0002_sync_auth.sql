-- GoWord 0002: auth/profile fields, timestamps, note history, push subscriptions.
-- Run after 0001_init.sql. Safe to re-run the individual statements where supported.

alter table public.profiles
  add column if not exists onboarded_at timestamptz,
  add column if not exists translation text not null default 'kjv',
  add column if not exists font_scale numeric not null default 1,
  add column if not exists theme text not null default 'system',
  add column if not exists last_completed_date date;

alter table public.profiles
  drop constraint if exists profiles_translation_check;
alter table public.profiles
  add constraint profiles_translation_check
  check (translation in ('kjv', 'web'));

alter table public.profiles
  drop constraint if exists profiles_font_scale_check;
alter table public.profiles
  add constraint profiles_font_scale_check
  check (font_scale >= 0.8 and font_scale <= 2.5);

alter table public.reading_logs
  alter column updated_at set default now();
alter table public.notes
  alter column updated_at set default now();

alter table public.notes
  add column if not exists book_chapter_ref text,
  add column if not exists book text,
  add column if not exists chapter integer,
  add column if not exists batch_id text,
  add column if not exists task_date date,
  add column if not exists batch_range text,
  add column if not exists is_compiled boolean not null default false;

create index if not exists notes_batch_id_idx on public.notes (batch_id);
create index if not exists notes_task_date_idx on public.notes (task_date);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  new.server_updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists reading_logs_touch on public.reading_logs;
create trigger reading_logs_touch
  before update on public.reading_logs
  for each row execute function public.touch_updated_at();

drop trigger if exists notes_touch on public.notes;
create trigger notes_touch
  before update on public.notes
  for each row execute function public.touch_updated_at();

-- Immutable-ish note history: keep the previous row before an overwrite.
create table if not exists public.note_history (
  history_id bigint generated always as identity primary key,
  note_id uuid not null,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  snapshot jsonb not null,
  changed_at timestamptz not null default now()
);

alter table public.note_history enable row level security;

create policy "note_history select" on public.note_history
  for select using ((select auth.uid()) = user_id);
create policy "note_history insert" on public.note_history
  for insert with check ((select auth.uid()) = user_id);
create policy "note_history update" on public.note_history
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "note_history delete" on public.note_history
  for delete using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.note_history to authenticated;

create or replace function public.log_note_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.note_history (note_id, user_id, snapshot)
    values (old.note_id, old.user_id, to_jsonb(old));
  end if;
  return new;
end;
$$;

drop trigger if exists notes_history on public.notes;
create trigger notes_history
  before update on public.notes
  for each row execute function public.log_note_history();

-- Web Push subscription records. The browser stores the subscription; the
-- service worker receives push messages using the VAPID public key.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions select" on public.push_subscriptions
  for select using ((select auth.uid()) = user_id);
create policy "push_subscriptions insert" on public.push_subscriptions
  for insert with check ((select auth.uid()) = user_id);
create policy "push_subscriptions update" on public.push_subscriptions
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "push_subscriptions delete" on public.push_subscriptions
  for delete using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop trigger if exists push_subscriptions_touch on public.push_subscriptions;
create trigger push_subscriptions_touch
  before update on public.push_subscriptions
  for each row execute function public.touch_updated_at();