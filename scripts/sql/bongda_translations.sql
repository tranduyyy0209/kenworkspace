-- Football reader: English translations of bongda.com.vn stories made by
-- OpenAI, so each story is paid for once. Shared (the text is the same for
-- everyone). Safe to run more than once.

create table if not exists public.bongda_translations (
  url        text primary key,
  title      text not null,
  html       text not null,
  model      text,
  title_vi   text,
  html_vi    text,
  published_at text,
  created_at timestamptz not null default now()
);

-- Accessed only through the server's pg pool; no client policies.
alter table public.bongda_translations enable row level security;

alter table public.bongda_translations add column if not exists title_vi text;
alter table public.bongda_translations add column if not exists html_vi text;
alter table public.bongda_translations add column if not exists published_at text;
