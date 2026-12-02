-- Custom groups (folders) for user-created daily tasks.
-- Tasks with the same group_name render under one collapsible header in the sidebar.
-- Safe to re-run.
ALTER TABLE public.daily_task_templates
  ADD COLUMN IF NOT EXISTS group_name text;

NOTIFY pgrst, 'reload schema';
