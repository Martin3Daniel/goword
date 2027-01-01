-- GoWord initial schema
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  daily_goal_count int not null default 1 check (daily_goal_count between 1 and 10),
  timezone text not null default 'Africa/Lagos',
  start_ref text not null default 'John 1',
  current_streak int not null default 0,
  longest_streak int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);

create table public.reading_logs (
  log_id uuid primary key,
  user_id uuid not null references public.profiles on delete cascade,
  target_date date not null,
  book_chapter_ref text not null,
  is_catchup boolean not null default false,
  required_multiplier int not null check (required_multiplier in (1,2)),
  status text not null check (status in ('pending','completed')),
  completed_at timestamptz,
  updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  unique (user_id, target_date, book_chapter_ref),
  unique (user_id, log_id)
);

create table public.notes (
  note_id uuid primary key,
  user_id uuid not null references public.profiles on delete cascade,
  log_id uuid not null,
  input_mode text not null check (input_mode in ('typed','voice')),
  raw_transcript text,
  filtered_text text not null check (char_length(filtered_text) <= 20000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  foreign key (user_id, log_id) references public.reading_logs (user_id, log_id) on delete cascade
);

alter table public.profiles enable row level security;
alter table public.reading_logs enable row level security;
alter table public.notes enable row level security;

create policy "profiles select" on public.profiles for select using ((select auth.uid()) = user_id);
create policy "profiles insert" on public.profiles for insert with check ((select auth.uid()) = user_id);
create policy "profiles update" on public.profiles for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "profiles delete" on public.profiles for delete using ((select auth.uid()) = user_id);

create policy "reading_logs select" on public.reading_logs for select using ((select auth.uid()) = user_id);
create policy "reading_logs insert" on public.reading_logs for insert with check ((select auth.uid()) = user_id);
create policy "reading_logs update" on public.reading_logs for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "reading_logs delete" on public.reading_logs for delete using ((select auth.uid()) = user_id);

create policy "notes select" on public.notes for select using ((select auth.uid()) = user_id);
create policy "notes insert" on public.notes for insert with check ((select auth.uid()) = user_id);
create policy "notes update" on public.notes for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "notes delete" on public.notes for delete using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.reading_logs to authenticated;
grant select, insert, update, delete on public.notes to authenticated;

-- profile auto-create trigger
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email);
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
