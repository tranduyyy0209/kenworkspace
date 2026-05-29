-- IELTS Speaking audio uploads (private bucket; signed URLs via API)
-- Run in Supabase SQL editor if uploads fail with "Bucket not found".

insert into storage.buckets (id, name, public, file_size_limit)
values (
  'ielts-speaking-audio',
  'ielts-speaking-audio',
  false,
  26214400
)
on conflict (id) do nothing;

-- Service role uploads from API bypass RLS; allow authenticated users to read own paths if needed later.
-- For now, only the app API (service role) writes and signs URLs.
