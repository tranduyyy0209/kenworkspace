-- Fillers / pauses measured on each Speaking recording (Whisper word timings),
-- read back when the answer is scored. Keyed by the recording's storage path.
create table if not exists public.ielts_speaking_speech_metrics (
  audio_path text primary key,
  metrics jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.ielts_speaking_speech_metrics enable row level security;
