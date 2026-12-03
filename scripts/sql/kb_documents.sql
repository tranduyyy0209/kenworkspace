-- Work knowledge base: uploaded policy documents (photos / PDFs) converted to HTML.
-- Each row is one document; html is editable, policy_date marks which policy version it reflects.
-- Safe to re-run.

create table if not exists public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  title text not null,
  html text not null default '',
  policy_date date,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Manual order in the sidebar list (drag to reorder).
alter table public.kb_documents
  add column if not exists sort_order int not null default 0;

-- Starred (⭐) documents: always sent to the AI first and preferred when they cover the question.
alter table public.kb_documents
  add column if not exists is_priority boolean not null default false;

create index if not exists kb_documents_user_idx
  on public.kb_documents (user_id, sort_order);

-- Server routes use the service role; no client-side policies = no direct anon access.
alter table public.kb_documents enable row level security;

NOTIFY pgrst, 'reload schema';
