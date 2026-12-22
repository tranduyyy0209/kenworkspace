-- OpenAI spend per day (Vietnam date), so the daily budget works on Netlify,
-- where the server cannot write files. Written only with the service role.
create table if not exists public.openai_usage_daily (
  day date primary key,
  spent_usd double precision not null default 0,
  calls integer not null default 0,
  by_model jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.openai_usage_daily enable row level security;

-- Adds one call's cost atomically and returns the day's new total.
create or replace function public.openai_usage_add(p_day date, p_usd double precision, p_model text)
returns double precision
language sql
security definer
set search_path = public
as $$
  insert into public.openai_usage_daily as u (day, spent_usd, calls, by_model, updated_at)
  values (p_day, p_usd, 1, jsonb_build_object(coalesce(p_model, '?'), p_usd), now())
  on conflict (day) do update set
    spent_usd = u.spent_usd + excluded.spent_usd,
    calls = u.calls + 1,
    by_model = u.by_model || jsonb_build_object(
      coalesce(p_model, '?'),
      coalesce((u.by_model ->> coalesce(p_model, '?'))::double precision, 0) + p_usd
    ),
    updated_at = now()
  returning spent_usd;
$$;

revoke all on function public.openai_usage_add(date, double precision, text) from public, anon, authenticated;
grant execute on function public.openai_usage_add(date, double precision, text) to service_role;
