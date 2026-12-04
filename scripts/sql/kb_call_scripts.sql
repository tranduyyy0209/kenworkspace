-- Call script ("Kịch bản cuộc gọi") for the work KB page: one editable script per user.
-- steps = [{ "id": "...", "title": "Chào", "lines": ["VIB xin chào, em là {tên} ..."] }, ...]
-- Safe to re-run.

create table if not exists public.kb_call_scripts (
  user_id uuid primary key references public.auth_users (id) on delete cascade,
  agent_name text not null default '',
  steps jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Verification question bank: [{ "id": "...", "type": "cn" | "tc", "text": "..." }]
alter table public.kb_call_scripts
  add column if not exists verify_questions jsonb not null default '[]'::jsonb;

-- Workcodes the agent picks from after a call: ["Khoản vay > XLNV > Tất toán khoản vay", ...]
alter table public.kb_call_scripts
  add column if not exists workcodes jsonb not null default '[]'::jsonb;

-- Server routes use the service role; no client-side policies = no direct anon access.
alter table public.kb_call_scripts enable row level security;

NOTIFY pgrst, 'reload schema';
