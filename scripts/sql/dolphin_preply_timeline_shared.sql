-- Fix old per-user dolphin_preply_timeline → shared row (id = 'shared').
-- Run this if the API returns: column dolphin_preply_timeline.id does not exist
-- Safe to re-run: no-op when id column already exists.

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'dolphin_preply_timeline'
  )
  and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'dolphin_preply_timeline'
      and column_name = 'id'
  ) then
    create table if not exists public.dolphin_preply_timeline_v2 (
      id text primary key default 'shared' check (id = 'shared'),
      phases jsonb not null default '[]'::jsonb,
      updated_at timestamptz not null default now()
    );

    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'dolphin_preply_timeline'
        and column_name = 'phases'
    ) then
      insert into public.dolphin_preply_timeline_v2 (id, phases, updated_at)
      select
        'shared',
        coalesce(phases, '[]'::jsonb),
        coalesce(updated_at, now())
      from public.dolphin_preply_timeline
      order by updated_at desc nulls last
      limit 1
      on conflict (id) do update
        set phases = excluded.phases,
            updated_at = excluded.updated_at
        where excluded.updated_at > public.dolphin_preply_timeline_v2.updated_at;
    else
      insert into public.dolphin_preply_timeline_v2 (id, phases, updated_at)
      values ('shared', '[]'::jsonb, now())
      on conflict (id) do nothing;
    end if;

    drop table public.dolphin_preply_timeline;
    alter table public.dolphin_preply_timeline_v2
      rename to dolphin_preply_timeline;

    create index if not exists dolphin_preply_timeline_updated_at_idx
      on public.dolphin_preply_timeline (updated_at desc);

    alter table public.dolphin_preply_timeline enable row level security;
  end if;
end $$;
