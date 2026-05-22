-- Rich dictionary snapshot per flashcard (collocations, synonyms, word family, etc.)
-- Legacy rows keep sense_snapshot NULL; definition/example columns remain the drill surface.

alter table public.flashcard_cards
  add column if not exists sense_snapshot jsonb;

comment on column public.flashcard_cards.sense_snapshot is
  'JSON: { selectedSenseIndex, wordFamily?, senses[], contextExample? }. Mirrors /api/define + Search UI.';

create index if not exists flashcard_cards_sense_snapshot_gin
  on public.flashcard_cards using gin (sense_snapshot)
  where sense_snapshot is not null;

-- Backfill legacy rows (after column exists):
--   npx tsx scripts/backfill-flashcard-sense-snapshots.ts --dry-run
--   npx tsx scripts/backfill-flashcard-sense-snapshots.ts
