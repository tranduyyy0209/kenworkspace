-- Active queue: up to 5 cards per set flagged for daily production practice.
alter table public.flashcard_cards
  add column if not exists is_active boolean not null default false;

create index if not exists flashcard_cards_set_active_idx
  on public.flashcard_cards (set_id, is_active)
  where is_active = true;

comment on column public.flashcard_cards.is_active is
  'When true, card is in the user daily active queue (max 5 per set). Used for flashcard study UI and vocab push priority.';
