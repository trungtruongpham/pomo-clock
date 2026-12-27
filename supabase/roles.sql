-- LOCAL DEVELOPMENT ONLY. Never push this file with `db push --include-roles`.
--
-- The live project has pomodoro_sessions and profiles, but their definitions are not
-- in this repository. These minimal copies have only the columns the code reads and
-- writes. They live here, not in seed.sql, because the Supabase CLI runs this file
-- before the migrations and contact_messages has a policy that reads profiles.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  display_name text,
  role text
);
-- contact_messages looks up profiles.user_id, while the app uses profiles.id.
alter table public.profiles
  add column if not exists user_id uuid generated always as (id) stored;

create table if not exists public.pomodoro_sessions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  duration integer not null,
  completed_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);

alter table public.profiles enable row level security;
alter table public.pomodoro_sessions enable row level security;

-- Leaderboards read both tables without signing in.
create policy "Anyone can read profiles"
  on public.profiles for select to anon, authenticated using (true);
create policy "Anyone can read pomodoro sessions"
  on public.pomodoro_sessions for select to anon, authenticated using (true);
create policy "Users can insert their own pomodoro sessions"
  on public.pomodoro_sessions for insert to authenticated
  with check (auth.uid() = user_id);

grant select on public.profiles to anon, authenticated;
grant select on public.pomodoro_sessions to anon, authenticated;
grant insert on public.pomodoro_sessions to authenticated;
