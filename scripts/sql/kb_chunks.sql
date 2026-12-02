-- AI search for the work knowledge base. Run AFTER kb_documents.sql. Safe to re-run.
-- Each document is split into chunks (by section) with an embedding for semantic search
-- and an accent-stripped text column for keyword search (Vietnamese typed without diacritics).

create extension if not exists vector;

create table if not exists public.kb_chunks (
  id bigserial primary key,
  doc_id uuid not null references public.kb_documents (id) on delete cascade,
  user_id uuid not null references public.auth_users (id) on delete cascade,
  chunk_index int not null,
  heading text not null default '',
  content text not null,
  -- lowercased, diacritics removed (computed in app code)
  search_text text not null default '',
  fts tsvector generated always as (to_tsvector('simple', search_text)) stored,
  embedding vector(1536)
);

create index if not exists kb_chunks_doc_idx on public.kb_chunks (doc_id, chunk_index);
create index if not exists kb_chunks_user_idx on public.kb_chunks (user_id);
create index if not exists kb_chunks_fts_idx on public.kb_chunks using gin (fts);
create index if not exists kb_chunks_embedding_idx
  on public.kb_chunks using hnsw (embedding vector_cosine_ops);

-- Server routes use the service role; no policies = no direct anon access.
alter table public.kb_chunks enable row level security;

-- Hybrid retrieval: semantic (cosine) + keyword (OR of accent-free terms), merged by reciprocal rank fusion.
-- SECURITY INVOKER (default): anon callers see nothing because of RLS.
create or replace function public.kb_match_chunks(
  p_user_id uuid,
  p_embedding vector(1536),
  p_tsquery text,
  p_count int default 8
)
returns table (id bigint, doc_id uuid, chunk_index int, heading text, content text, score double precision)
language sql
stable
as $$
  with sem as (
    select c.id, row_number() over (order by c.embedding <=> p_embedding) as r
    from public.kb_chunks c
    where c.user_id = p_user_id and c.embedding is not null
    order by c.embedding <=> p_embedding
    limit 30
  ),
  kw as (
    select c.id, row_number() over (order by ts_rank_cd(c.fts, q) desc) as r
    from public.kb_chunks c, to_tsquery('simple', p_tsquery) q
    where coalesce(p_tsquery, '') <> '' and c.user_id = p_user_id and c.fts @@ q
    order by ts_rank_cd(c.fts, q) desc
    limit 30
  )
  select c.id, c.doc_id, c.chunk_index, c.heading, c.content,
         coalesce(1.0 / (60 + sem.r), 0) + coalesce(1.0 / (60 + kw.r), 0) as score
  from (select sem.id from sem union select kw.id from kw) u
  join public.kb_chunks c on c.id = u.id
  left join sem on sem.id = c.id
  left join kw on kw.id = c.id
  order by score desc
  limit p_count;
$$;

NOTIFY pgrst, 'reload schema';
