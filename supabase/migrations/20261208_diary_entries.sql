-- supabase/migrations/20261208_diary_entries.sql
create table if not exists public.diary_entries (
  user_id uuid not null references auth.users on delete cascade,
  entry_id text not null,
  tmdb_id int,
  title text,
  year int,
  rating numeric,
  watched_date text,
  review text,
  rewatch boolean default false,
  updated_at timestamptz default now(),
  primary key (user_id, entry_id)
);

alter table public.diary_entries enable row level security;

create policy "Users can view their own diary entries"
  on public.diary_entries for select
  using (auth.uid() = user_id);

create policy "Users can insert into their own diary entries"
  on public.diary_entries for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own diary entries"
  on public.diary_entries for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete from their own diary entries"
  on public.diary_entries for delete
  using (auth.uid() = user_id);
