-- Kindle Daily News EPUB export history (per Ken Workspace account).
-- Run once in Supabase SQL Editor after auth_users exists.
--
-- Example: exports on a calendar day for one user (replace user id / username).
--
--   select k.exported_at at time zone 'Asia/Ho_Chi_Minh' as exported_local,
--          k.filename,
--          elem->>'title'  as title,
--          elem->>'url'    as url,
--          elem->>'source' as source
--   from public.kindle_export_batches k
--        cross join lateral jsonb_array_elements(k.items) as elem
--   where k.user_id = 'YOUR_AUTH_USERS_UUID'
--     and (k.exported_at at time zone 'Asia/Ho_Chi_Minh')::date = date '2026-05-14';
--
-- By username:
--
--   select k.exported_at, k.filename, k.items
--   from public.kindle_export_batches k
--   join public.auth_users u on u.id = k.user_id
--   where u.username = 'duykfc'
--   order by k.exported_at desc;

create table if not exists public.kindle_export_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  exported_at timestamptz not null,
  filename text not null,
  items jsonb not null,
  created_at timestamptz not null default now(),
  constraint kindle_export_batches_items_is_array
    check (jsonb_typeof(items) = 'array')
);

create index if not exists kindle_export_batches_user_exported_idx
  on public.kindle_export_batches (user_id, exported_at desc);

comment on table public.kindle_export_batches is
  'Daily News mixed-source Kindle EPUB exports; items is JSON array of {title, url, source} with source in engoo|guardian|hbr.';
