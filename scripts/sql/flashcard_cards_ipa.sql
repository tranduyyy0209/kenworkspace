-- IPA pronunciation for flashcard cards (shown next to part of speech).
alter table public.flashcard_cards
  add column if not exists ipa text;

comment on column public.flashcard_cards.ipa is 'IPA pronunciation, e.g. /ˌəʊvəˈdjuː/';
