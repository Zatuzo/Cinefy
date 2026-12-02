-- supabase/migrations/20261202_rotation_cycles.sql

create table if not exists public.movie_vibes (
  tmdb_id int primary key,
  vibe_tag text not null check (vibe_tag in ('kinetic', 'uncanny', 'warm')),
  updated_at timestamptz default now()
);

alter table public.movie_vibes enable row level security;

create policy "Anyone can read movie vibes"
  on public.movie_vibes
  for select
  using (true);

create policy "Authenticated users can insert movie vibes"
  on public.movie_vibes
  for insert
  with check (auth.uid() is not null);

create policy "Authenticated users can update movie vibes"
  on public.movie_vibes
  for update
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create table if not exists public.rotation_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  slot_1_tmdb_id int,
  slot_2_tmdb_id int,
  slot_3_tmdb_id int,
  completed_slots jsonb default '{"1":false,"2":false,"3":false}',
  status text default 'active' check (status in ('active', 'completed', 'archived')),
  created_at timestamptz default now()
);

create index if not exists rotation_cycles_user_status_idx
  on public.rotation_cycles (user_id, status, created_at desc);

alter table public.rotation_cycles enable row level security;

create policy "Users can view own rotation cycles"
  on public.rotation_cycles
  for select
  using (auth.uid() = user_id);

create policy "Users can insert own rotation cycles"
  on public.rotation_cycles
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update own rotation cycles"
  on public.rotation_cycles
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own rotation cycles"
  on public.rotation_cycles
  for delete
  using (auth.uid() = user_id);
