-- Append-only reading exam history. Run once in Supabase SQL Editor.
-- Each attempt (submit) appends a new row; retakes do not overwrite.

create table if not exists public.reading_history (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  set_id       text not null,
  test_id      text not null,
  set_label    text not null,
  test_label   text not null,
  correct_count integer not null,
  total_count   integer not null,
  band          numeric(3,1),
  date          timestamptz not null default now()
);

create index if not exists reading_history_user_date_idx
  on public.reading_history(user_id, date desc);

alter table public.reading_history enable row level security;

create policy "Users can read own history"
  on public.reading_history for select
  using (auth.uid() = user_id);

create policy "Users can insert own history"
  on public.reading_history for insert
  with check (auth.uid() = user_id);
