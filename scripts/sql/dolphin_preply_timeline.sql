-- Shared Preply daily timeline (duykfc, quang1810kfc, … see the same schedule).
-- JSON shape in `phases`: { "profiles": [{ "id": "a"|"b"|"c", "label": "..." }], "phases": [...] }
--
-- Fresh install: run this file once in Supabase SQL editor.
-- If API says "column dolphin_preply_timeline.id does not exist", the table is an
-- older per-user schema — run dolphin_preply_timeline_shared.sql instead (then reload).

create table if not exists public.dolphin_preply_timeline (
  id text primary key default 'shared' check (id = 'shared'),
  phases jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists dolphin_preply_timeline_updated_at_idx
  on public.dolphin_preply_timeline (updated_at desc);

alter table public.dolphin_preply_timeline enable row level security;

-- API routes use supabaseForUserData() (service role when configured).
