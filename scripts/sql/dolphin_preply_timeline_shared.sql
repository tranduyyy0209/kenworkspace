-- Migrate per-user dolphin_preply_timeline → shared workspace row.
-- Run once if you already created the table with user_id PK.

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'dolphin_preply_timeline'
      and column_name = 'user_id'
  ) then
    create table if not exists public.dolphin_preply_timeline_shared (
      id text primary key default 'shared' check (id = 'shared'),
      phases jsonb not null default '[]'::jsonb,
      updated_at timestamptz not null default now()
    );

    insert into public.dolphin_preply_timeline_shared (id, phases, updated_at)
    select 'shared', phases, updated_at
    from public.dolphin_preply_timeline
    order by updated_at desc
    limit 1
    on conflict (id) do update
      set phases = excluded.phases,
          updated_at = excluded.updated_at
    where excluded.updated_at > public.dolphin_preply_timeline_shared.updated_at;

    drop table public.dolphin_preply_timeline;
    alter table public.dolphin_preply_timeline_shared
      rename to dolphin_preply_timeline;

    create index if not exists dolphin_preply_timeline_updated_at_idx
      on public.dolphin_preply_timeline (updated_at desc);

    alter table public.dolphin_preply_timeline enable row level security;
  end if;
end $$;
