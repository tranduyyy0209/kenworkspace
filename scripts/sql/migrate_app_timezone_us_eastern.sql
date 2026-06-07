-- One-time migration: VN/Bangkok → US Eastern (America/New_York).
-- Run in Supabase SQL editor after deploying app timezone changes.

-- 1) Streak prefs
UPDATE public.user_streak_prefs
SET timezone = 'America/New_York'
WHERE timezone IN ('Asia/Ho_Chi_Minh', 'Asia/Bangkok', 'Asia/Saigon');

-- 2) Calendar timed events: rewrite wall clock VN → US Eastern (same UTC instant).
-- All-day rows (start_time IS NULL) keep calendar date as-is.
WITH shifted AS (
  SELECT
    id,
    CASE
      WHEN start_time IS NULL THEN date
      ELSE to_char(
        ((date::text || ' ' || left(start_time, 5) || ':00')::timestamp
          AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AT TIME ZONE 'America/New_York',
        'YYYY-MM-DD'
      )
    END AS new_date,
    CASE
      WHEN start_time IS NULL THEN start_time
      ELSE to_char(
        ((date::text || ' ' || left(start_time, 5) || ':00')::timestamp
          AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AT TIME ZONE 'America/New_York',
        'HH24:MI'
      )
    END AS new_start_time,
    CASE
      WHEN end_time IS NULL OR end_date IS NULL THEN end_date
      ELSE to_char(
        ((COALESCE(end_date, date)::text || ' ' || left(end_time, 5) || ':00')::timestamp
          AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AT TIME ZONE 'America/New_York',
        'YYYY-MM-DD'
      )
    END AS new_end_date,
    CASE
      WHEN end_time IS NULL THEN end_time
      ELSE to_char(
        ((COALESCE(end_date, date)::text || ' ' || left(end_time, 5) || ':00')::timestamp
          AT TIME ZONE 'Asia/Ho_Chi_Minh')
          AT TIME ZONE 'America/New_York',
        'HH24:MI'
      )
    END AS new_end_time
  FROM public.calendar_events
)
UPDATE public.calendar_events e
SET
  date = s.new_date,
  start_time = s.new_start_time,
  end_date = s.new_end_date,
  end_time = s.new_end_time
FROM shifted s
WHERE e.id = s.id
  AND e.start_time IS NOT NULL;
