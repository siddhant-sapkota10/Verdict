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
  client_debate_id text unique,
  topic text not null,
  user_transcript text not null,
  opponent_transcript text not null,
  opponent_mode text not null default 'mock_opponent' check (
    opponent_mode in ('mock_opponent', 'future_real_opponent')
  ),
  prototype_difficulty text not null default 'adaptive' check (
    prototype_difficulty in ('adaptive', 'harder', 'easier')
  ),
  opponent_elo integer,
  elo_change integer,
  user_elo_before integer,
  user_elo_after integer,
  profile_applied boolean not null default false,
  user_total integer not null,
  opponent_total integer not null,
  winner text not null check (winner in ('user', 'opponent')),
  winner_reasoning text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  event_name text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.debate_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  topic text not null,
  host_user_id uuid not null references auth.users (id) on delete cascade,
  guest_user_id uuid references auth.users (id) on delete set null,
  status text not null default 'waiting' check (
    status in ('waiting', 'ready', 'in_progress', 'judging', 'completed', 'cancelled')
  ),
  current_turn text not null default 'none' check (
    current_turn in ('host', 'guest', 'none')
  ),
  host_transcript text,
  guest_transcript text,
  verdict_payload jsonb,
  winner text check (winner in ('host', 'guest')),
  winner_reasoning text,
  host_total integer,
  guest_total integer,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.debate_prompt_assignments (
  id uuid primary key default gen_random_uuid(),
  pair_key text not null,
  user_a_id uuid not null references auth.users (id) on delete cascade,
  user_b_id uuid not null references auth.users (id) on delete cascade,
  prompt_id text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.debate_prompts (
  id text primary key,
  category text not null,
  motion text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  tags text[] not null default '{}',
  constraints text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.debate_matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.debate_rooms (id) on delete set null,
  user_a_id uuid not null references auth.users (id) on delete cascade,
  user_b_id uuid not null references auth.users (id) on delete cascade,
  debate_id text not null references public.debate_prompts (id),
  motion text not null,
  category text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  constraints text[] not null default '{}',
  user_a_side text not null check (user_a_side in ('FOR', 'AGAINST')),
  user_b_side text not null check (user_b_side in ('FOR', 'AGAINST')),
  status text not null check (
    status in ('matched', 'prep', 'opening', 'rebuttal', 'closing', 'completed', 'cancelled')
  ),
  current_round text check (current_round in ('opening', 'rebuttal', 'closing')),
  prep_ends_at timestamptz,
  round_ends_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  winner_id uuid references auth.users (id) on delete set null,
  loser_id uuid references auth.users (id) on delete set null,
  result_reason text,
  scores jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.match_submissions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.debate_matches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  round text not null check (round in ('opening', 'rebuttal', 'closing')),
  content text not null,
  submitted_at timestamptz not null default timezone('utc', now()),
  word_count integer not null,
  unique (match_id, user_id, round)
);

alter table public.debates
  add column if not exists opponent_mode text not null default 'mock_opponent';

alter table public.debates
  add column if not exists client_debate_id text;

alter table public.debates
  add column if not exists prototype_difficulty text not null default 'adaptive';

alter table public.debates
  add column if not exists opponent_elo integer;

alter table public.debates
  add column if not exists elo_change integer;

alter table public.debates
  add column if not exists user_elo_before integer;

alter table public.debates
  add column if not exists user_elo_after integer;

alter table public.debates
  add column if not exists profile_applied boolean not null default false;

alter table public.profiles
  add column if not exists elo integer not null default 1200;

alter table public.profiles
  add column if not exists wins integer not null default 0;

alter table public.profiles
  add column if not exists losses integer not null default 0;

alter table public.profiles
  add column if not exists matches_played integer not null default 0;

alter table public.profiles
  add column if not exists draws integer not null default 0;

alter table public.profiles
  add column if not exists current_streak integer not null default 0;

alter table public.profiles
  add column if not exists best_streak integer not null default 0;

alter table public.debate_rooms
  add column if not exists preferred_category text;

alter table public.debate_rooms
  add column if not exists preferred_difficulty text;

alter table public.debate_rooms
  add column if not exists active_match_id uuid;

update public.debate_rooms
set preferred_category = coalesce(preferred_category, 'football')
where preferred_category is null;

update public.profiles
set
  elo = coalesce(elo, 1200),
  matches_played = coalesce(matches_played, 0),
  wins = coalesce(wins, 0),
  losses = coalesce(losses, 0),
  draws = coalesce(draws, 0),
  current_streak = coalesce(current_streak, 0),
  best_streak = coalesce(best_streak, 0);

alter table public.profiles
  alter column elo set default 1200;

alter table public.profiles
  alter column matches_played set default 0;

alter table public.profiles
  alter column wins set default 0;

alter table public.profiles
  alter column losses set default 0;

alter table public.profiles
  alter column draws set default 0;

alter table public.profiles
  alter column current_streak set default 0;

alter table public.profiles
  alter column best_streak set default 0;

alter table public.debates
  drop constraint if exists debates_opponent_mode_check;

alter table public.debates
  add constraint debates_opponent_mode_check
  check (opponent_mode in ('mock_opponent', 'future_real_opponent'));

alter table public.debates
  drop constraint if exists debates_prototype_difficulty_check;

alter table public.debates
  add constraint debates_prototype_difficulty_check
  check (prototype_difficulty in ('adaptive', 'harder', 'easier'));

create unique index if not exists debates_client_debate_id_idx
  on public.debates (client_debate_id)
  where client_debate_id is not null;

create index if not exists debates_user_id_created_at_idx
  on public.debates (user_id, created_at desc);

create index if not exists analytics_events_user_id_created_at_idx
  on public.analytics_events (user_id, created_at desc);

create index if not exists debate_rooms_room_code_idx
  on public.debate_rooms (room_code);

create index if not exists debate_rooms_host_user_id_created_at_idx
  on public.debate_rooms (host_user_id, created_at desc);

create index if not exists debate_rooms_guest_user_id_created_at_idx
  on public.debate_rooms (guest_user_id, created_at desc);

create index if not exists debate_prompt_assignments_pair_key_created_at_idx
  on public.debate_prompt_assignments (pair_key, created_at desc);

create index if not exists debate_prompts_category_difficulty_active_idx
  on public.debate_prompts (category, difficulty, active);

create index if not exists debate_matches_room_id_idx
  on public.debate_matches (room_id);

create index if not exists debate_matches_user_a_id_created_at_idx
  on public.debate_matches (user_a_id, created_at desc);

create index if not exists debate_matches_user_b_id_created_at_idx
  on public.debate_matches (user_b_id, created_at desc);

create index if not exists debate_matches_status_updated_at_idx
  on public.debate_matches (status, updated_at desc);

create index if not exists match_submissions_match_id_round_idx
  on public.match_submissions (match_id, round);

alter table public.profiles enable row level security;
alter table public.debates enable row level security;
alter table public.analytics_events enable row level security;
alter table public.debate_rooms enable row level security;
alter table public.debate_prompt_assignments enable row level security;
alter table public.debate_prompts enable row level security;
alter table public.debate_matches enable row level security;
alter table public.match_submissions enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "debates_select_own" on public.debates;
drop policy if exists "debates_insert_own" on public.debates;
drop policy if exists "debates_update_own" on public.debates;
drop policy if exists "analytics_events_select_own" on public.analytics_events;
drop policy if exists "analytics_events_insert_own" on public.analytics_events;
drop policy if exists "debate_rooms_select_participant_or_waiting" on public.debate_rooms;
drop policy if exists "debate_rooms_insert_host" on public.debate_rooms;
drop policy if exists "debate_rooms_update_host" on public.debate_rooms;
drop policy if exists "debate_rooms_join_waiting_room" on public.debate_rooms;
drop policy if exists "debate_rooms_update_guest" on public.debate_rooms;
drop policy if exists "debate_prompt_assignments_select_participant" on public.debate_prompt_assignments;
drop policy if exists "debate_prompt_assignments_insert_participant" on public.debate_prompt_assignments;
drop policy if exists "debate_prompts_select_authenticated" on public.debate_prompts;
drop policy if exists "debate_matches_select_participant" on public.debate_matches;
drop policy if exists "debate_matches_insert_participant" on public.debate_matches;
drop policy if exists "debate_matches_update_participant" on public.debate_matches;
drop policy if exists "match_submissions_select_participant" on public.match_submissions;
drop policy if exists "match_submissions_insert_participant" on public.match_submissions;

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

create policy "debates_update_own"
  on public.debates
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "analytics_events_select_own"
  on public.analytics_events
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "analytics_events_insert_own"
  on public.analytics_events
  for insert
  to authenticated
  with check (auth.uid() = user_id or user_id is null);

create policy "debate_rooms_select_participant_or_waiting"
  on public.debate_rooms
  for select
  to authenticated
  using (
    auth.uid() = host_user_id
    or auth.uid() = guest_user_id
    or (status = 'waiting' and guest_user_id is null)
  );

create policy "debate_rooms_insert_host"
  on public.debate_rooms
  for insert
  to authenticated
  with check (auth.uid() = host_user_id);

create policy "debate_rooms_update_host"
  on public.debate_rooms
  for update
  to authenticated
  using (auth.uid() = host_user_id)
  with check (auth.uid() = host_user_id);

create policy "debate_rooms_join_waiting_room"
  on public.debate_rooms
  for update
  to authenticated
  using (status = 'waiting' and guest_user_id is null)
  with check (
    guest_user_id = auth.uid()
    and host_user_id <> auth.uid()
  );

create policy "debate_rooms_update_guest"
  on public.debate_rooms
  for update
  to authenticated
  using (auth.uid() = guest_user_id)
  with check (auth.uid() = guest_user_id);

create policy "debate_prompt_assignments_select_participant"
  on public.debate_prompt_assignments
  for select
  to authenticated
  using (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "debate_prompt_assignments_insert_participant"
  on public.debate_prompt_assignments
  for insert
  to authenticated
  with check (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "debate_prompts_select_authenticated"
  on public.debate_prompts
  for select
  to authenticated
  using (active = true);

create policy "debate_matches_select_participant"
  on public.debate_matches
  for select
  to authenticated
  using (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "debate_matches_insert_participant"
  on public.debate_matches
  for insert
  to authenticated
  with check (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "debate_matches_update_participant"
  on public.debate_matches
  for update
  to authenticated
  using (auth.uid() = user_a_id or auth.uid() = user_b_id)
  with check (auth.uid() = user_a_id or auth.uid() = user_b_id);

create policy "match_submissions_select_participant"
  on public.match_submissions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.debate_matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

create policy "match_submissions_insert_participant"
  on public.match_submissions
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.debate_matches m
      where m.id = match_id
        and (m.user_a_id = auth.uid() or m.user_b_id = auth.uid())
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'debate_rooms'
  ) then
    alter publication supabase_realtime add table public.debate_rooms;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'debate_matches'
  ) then
    alter publication supabase_realtime add table public.debate_matches;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'match_submissions'
  ) then
    alter publication supabase_realtime add table public.match_submissions;
  end if;
end
$$;
