-- supabase/migrations/20261207_user_library.sql
create table if not exists public.user_library (
  user_id uuid not null references auth.users on delete cascade,
  tmdb_id int not null,
  title text,
  year int,
  status text,
  rating numeric,
  watched_date text,
  review text,
  progress_seconds int default 0,
  updated_at timestamptz default now(),
  primary key (user_id, tmdb_id)
);

alter table public.user_library enable row level security;

create policy "Users can view their own library"
  on public.user_library for select
  using (auth.uid() = user_id);

create policy "Users can insert into their own library"
  on public.user_library for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own library"
  on public.user_library for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete from their own library"
  on public.user_library for delete
  using (auth.uid() = user_id);
