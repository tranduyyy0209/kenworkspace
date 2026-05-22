-- Topic/register for vocabulary collections (IELTS, news, workplace, …)

alter table public.flashcard_sets
  add column if not exists topic text;

comment on column public.flashcard_sets.topic is
  'Topic bucket: casual | academic | news | workplace | relationships | daily | other';

create index if not exists flashcard_sets_user_topic_idx
  on public.flashcard_sets (user_id, topic);
