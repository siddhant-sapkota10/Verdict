-- Enable anonymous auth in Supabase Auth before running the app.
-- Dashboard: Authentication -> Providers -> Anonymous -> Enable

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text,
  elo integer not null default 1200,
  wins integer not null default 0,
  losses integer not null default 0,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.debates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null,
  user_transcript text not null,
  opponent_transcript text not null,
  opponent_mode text not null default 'mock_opponent' check (
    opponent_mode in ('mock_opponent', 'future_real_opponent')
  ),
  user_total integer not null,
  opponent_total integer not null,
  winner text not null check (winner in ('user', 'opponent')),
  winner_reasoning text not null,
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.debates
  add column if not exists opponent_mode text not null default 'mock_opponent';

alter table public.profiles
  add column if not exists current_streak integer not null default 0;

alter table public.profiles
  add column if not exists best_streak integer not null default 0;

alter table public.debates
  drop constraint if exists debates_opponent_mode_check;

alter table public.debates
  add constraint debates_opponent_mode_check
  check (opponent_mode in ('mock_opponent', 'future_real_opponent'));

create index if not exists debates_user_id_created_at_idx
  on public.debates (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.debates enable row level security;

create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "debates_select_own"
  on public.debates
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "debates_insert_own"
  on public.debates
  for insert
  to authenticated
  with check (auth.uid() = user_id);
