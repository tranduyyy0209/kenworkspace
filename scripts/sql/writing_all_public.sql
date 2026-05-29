-- Force all IELTS writing rows public (share-link access, no login).
-- Run once in Supabase SQL Editor.

update public.writing_progress
set is_public = true
where is_public is distinct from true;

comment on column public.writing_progress.is_public is
  'Always true: /ielts-writing/view/{username}/... is readable and editable without login.';
