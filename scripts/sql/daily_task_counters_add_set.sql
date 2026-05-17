-- Extend daily task counters: add delta and set-to-max (for diary words, IELTS watch seconds).
-- Run after daily_task_counters.sql.

create or replace function public.add_daily_task_counter(
  p_user_id uuid,
  p_date date,
  p_key text,
  p_delta integer
)
returns integer
language plpgsql
as $$
declare
  new_value integer;
begin
  if p_delta is null or p_delta <= 0 then
    select coalesce(value, 0) into new_value
    from public.daily_task_counters
    where user_id = p_user_id and counter_date = p_date and counter_key = p_key;
    return coalesce(new_value, 0);
  end if;

  insert into public.daily_task_counters (user_id, counter_date, counter_key, value)
  values (p_user_id, p_date, p_key, p_delta)
  on conflict (user_id, counter_date, counter_key)
  do update set
    value = daily_task_counters.value + excluded.value,
    updated_at = now()
  returning value into new_value;
  return new_value;
end;
$$;

create or replace function public.set_daily_task_counter_max(
  p_user_id uuid,
  p_date date,
  p_key text,
  p_value integer
)
returns integer
language plpgsql
as $$
declare
  new_value integer;
begin
  if p_value is null or p_value < 0 then
    p_value := 0;
  end if;

  insert into public.daily_task_counters (user_id, counter_date, counter_key, value)
  values (p_user_id, p_date, p_key, p_value)
  on conflict (user_id, counter_date, counter_key)
  do update set
    value = greatest(daily_task_counters.value, excluded.value),
    updated_at = now()
  returning value into new_value;
  return new_value;
end;
$$;
