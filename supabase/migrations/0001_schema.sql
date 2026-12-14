-- ISG Study Hub — schéma principal
-- Extensions
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Configuration de recherche plein texte française, insensible aux accents
do $$ begin
  if not exists (select 1 from pg_ts_config where cfgname = 'french_unaccent') then
    create text search configuration public.french_unaccent (copy = pg_catalog.french);
    alter text search configuration public.french_unaccent
      alter mapping for hword, hword_part, word with extensions.unaccent, french_stem;
  end if;
end $$;

-- Types
do $$ begin
  create type public.document_category as enum ('cours', 'exercices', 'etudes_de_cas', 'examens');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.document_status as enum ('uploaded', 'processing', 'ready', 'needs_review', 'error');
exception when duplicate_object then null; end $$;

-- Mise à jour automatique de updated_at
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Profils
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  program text not null default 'Bachelor Business & Management',
  settings jsonb not null default '{"autoClassify": true, "confidenceThreshold": 0.75}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Matières
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  color text not null default '#0A84FF',
  icon text not null default 'book',
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create index subjects_user_idx on public.subjects (user_id, position);
create trigger subjects_updated_at before update on public.subjects
  for each row execute function public.set_updated_at();

-- Chapitres
create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (subject_id, name)
);
create index chapters_subject_idx on public.chapters (subject_id, position);

-- Sous-catégories (facultatives, à l'intérieur d'une catégorie d'une matière)
create table public.subcategories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  category public.document_category not null,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (subject_id, category, name)
);

-- Documents
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  category public.document_category,
  chapter_id uuid references public.chapters (id) on delete set null,
  subcategory_id uuid references public.subcategories (id) on delete set null,
  title text not null,
  original_filename text not null,
  mime_type text not null,
  file_ext text not null,
  size_bytes bigint not null default 0,
  storage_path text not null,
  content_hash text not null,
  current_version int not null default 1,
  status public.document_status not null default 'uploaded',
  error_message text,
  page_count int,
  theme text,
  description text,
  doc_date date,
  ai_suggestion jsonb,
  ai_confidence real,
  source text not null default 'upload' check (source in ('upload', 'drive')),
  drive_file_id text,
  view_count int not null default 0,
  last_viewed_at timestamptz,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_user_created_idx on public.documents (user_id, created_at desc);
create index documents_subject_idx on public.documents (subject_id, category);
create index documents_hash_idx on public.documents (user_id, content_hash);
create index documents_viewed_idx on public.documents (user_id, last_viewed_at desc nulls last);
create index documents_title_trgm on public.documents using gin (title extensions.gin_trgm_ops);
create trigger documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

-- Versions de documents (jamais de remplacement silencieux)
create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version int not null,
  storage_path text not null,
  content_hash text not null,
  size_bytes bigint not null default 0,
  original_filename text not null,
  created_at timestamptz not null default now(),
  unique (document_id, version)
);
create index document_versions_hash_idx on public.document_versions (user_id, content_hash);

-- Texte extrait, page par page
create table public.document_pages (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  page_number int not null,
  content text not null,
  unique (document_id, page_number)
);

-- Passages indexés pour le RAG
create table public.document_chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  page_number int,
  chunk_index int not null,
  content text not null,
  embedding extensions.vector(384),
  fts tsvector generated always as (to_tsvector('public.french_unaccent', content)) stored
);
create index document_chunks_doc_idx on public.document_chunks (document_id, chunk_index);
create index document_chunks_user_idx on public.document_chunks (user_id);
create index document_chunks_fts_idx on public.document_chunks using gin (fts);
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- Conversations IA
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Nouvelle conversation',
  scope jsonb not null default '{"type": "all"}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on public.conversations (user_id, updated_at desc);
create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

-- Fiches de révision et contenus générés (exercices, études de cas…)
create table public.revision_sheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  document_ids uuid[] not null default '{}',
  kind text not null,
  title text not null,
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index revision_sheets_user_idx on public.revision_sheets (user_id, created_at desc);
create trigger revision_sheets_updated_at before update on public.revision_sheets
  for each row execute function public.set_updated_at();

-- QCM / examens blancs
create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  title text not null,
  difficulty text not null default 'moyen',
  is_exam boolean not null default false,
  time_limit_minutes int,
  questions jsonb not null,
  created_at timestamptz not null default now()
);
create index quizzes_user_idx on public.quizzes (user_id, created_at desc);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  answers jsonb not null default '{}'::jsonb,
  score int not null default 0,
  total int not null default 0,
  correction_mode text not null default 'immediate' check (correction_mode in ('immediate', 'deferred')),
  completed_at timestamptz not null default now()
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, completed_at desc);

-- Notions difficiles
create table public.difficult_notions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  term text not null,
  note text,
  document_id uuid references public.documents (id) on delete set null,
  mastered boolean not null default false,
  created_at timestamptz not null default now()
);

-- Favoris
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_type text not null check (item_type in ('document', 'sheet', 'quiz')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, item_type, item_id)
);

-- Sessions de révision
create table public.revision_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  subject_id uuid references public.subjects (id) on delete set null,
  planned_for date,
  items jsonb not null default '[]'::jsonb,
  notes text,
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'done')),
  created_at timestamptz not null default now()
);

-- Journal d'activité
create table public.activities (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null,
  label text not null,
  item_type text,
  item_id uuid,
  created_at timestamptz not null default now()
);
create index activities_user_idx on public.activities (user_id, created_at desc);

-- Google Drive : jeton chiffré, accessible uniquement côté serveur (aucune policy client)
create table public.google_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  google_email text,
  refresh_token_encrypted text not null,
  scope text not null,
  connected_at timestamptz not null default now()
);

create table public.drive_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  drive_file_id text not null,
  name text not null,
  mime_type text,
  document_id uuid references public.documents (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'importing', 'done', 'duplicate', 'error')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index drive_imports_user_idx on public.drive_imports (user_id, drive_file_id);
create trigger drive_imports_updated_at before update on public.drive_imports
  for each row execute function public.set_updated_at();

-- =========================================================
-- Row Level Security : chaque utilisateur ne voit que ses données
-- =========================================================
do $$
declare t text;
begin
  foreach t in array array[
    'subjects', 'chapters', 'subcategories', 'documents', 'document_versions',
    'document_pages', 'document_chunks', 'conversations', 'messages', 'revision_sheets',
    'quizzes', 'quiz_attempts', 'difficult_notions', 'favorites', 'revision_sessions',
    'activities', 'drive_imports'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own_select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "own_insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own_update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own_delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "own_profile_select" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own_profile_update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Jetons Google : RLS activée sans policy => inaccessibles depuis le navigateur
alter table public.google_connections enable row level security;

-- Cohérence : un chapitre / une sous-catégorie / une matière liés doivent appartenir au même utilisateur
create or replace function public.check_document_refs() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.subject_id is not null and not exists (
    select 1 from public.subjects s where s.id = new.subject_id and s.user_id = new.user_id) then
    raise exception 'Matière invalide';
  end if;
  if new.chapter_id is not null and not exists (
    select 1 from public.chapters c where c.id = new.chapter_id and c.user_id = new.user_id
      and (new.subject_id is null or c.subject_id = new.subject_id)) then
    raise exception 'Chapitre invalide pour cette matière';
  end if;
  return new;
end $$;
create trigger documents_check_refs before insert or update of subject_id, chapter_id on public.documents
  for each row execute function public.check_document_refs();

-- =========================================================
-- Stockage privé des fichiers : {user_id}/...
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800)
on conflict (id) do nothing;

create policy "documents_own_read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_own_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_own_update" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_own_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- =========================================================
-- Recherche
-- =========================================================

-- Recherche hybride (sémantique + plein texte) pour le RAG. Sécurité : invoker => RLS appliquée.
create or replace function public.match_chunks(
  query_embedding extensions.vector(384),
  query_text text,
  match_count int default 12,
  filter_subject uuid default null,
  filter_document uuid default null,
  filter_category public.document_category default null
) returns table (
  chunk_id bigint,
  document_id uuid,
  page_number int,
  content text,
  similarity real,
  text_rank real,
  score real
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select c.id, c.document_id, c.page_number, c.content, c.embedding, c.fts
    from public.document_chunks c
    join public.documents d on d.id = c.document_id
    where c.user_id = (select auth.uid())
      and (filter_subject is null or d.subject_id = filter_subject)
      and (filter_document is null or d.id = filter_document)
      and (filter_category is null or d.category = filter_category)
  ),
  q as (
    select websearch_to_tsquery('public.french_unaccent', coalesce(query_text, '')) as tsq
  ),
  semantic as (
    select b.id, (1 - (b.embedding operator(extensions.<=>) query_embedding))::real as sim
    from base b
    where query_embedding is not null and b.embedding is not null
    order by b.embedding operator(extensions.<=>) query_embedding
    limit greatest(match_count * 4, 40)
  ),
  lexical as (
    select b.id, ts_rank_cd(b.fts, q.tsq)::real as rank
    from base b, q
    where b.fts @@ q.tsq
    order by rank desc
    limit greatest(match_count * 4, 40)
  ),
  merged as (
    select coalesce(s.id, l.id) as id, coalesce(s.sim, 0)::real as sim, coalesce(l.rank, 0)::real as rank
    from semantic s full outer join lexical l on l.id = s.id
  )
  select b.id, b.document_id, b.page_number, b.content, m.sim, m.rank,
         (m.sim * 0.7 + least(m.rank, 1) * 0.3)::real as score
  from merged m join base b on b.id = m.id
  order by score desc
  limit match_count;
$$;

-- Recherche plein texte dans le contenu avec extrait surligné
create or replace function public.search_content(query_text text, match_count int default 20)
returns table (document_id uuid, page_number int, snippet text, rank real)
language sql stable security invoker set search_path = '' as $$
  with q as (select websearch_to_tsquery('public.french_unaccent', query_text) as tsq),
  hits as (
    select c.document_id, c.page_number, c.content, ts_rank_cd(c.fts, q.tsq)::real as rank,
           row_number() over (partition by c.document_id order by ts_rank_cd(c.fts, q.tsq) desc) as rn
    from public.document_chunks c, q
    where c.user_id = (select auth.uid()) and c.fts @@ q.tsq
  )
  select h.document_id, h.page_number,
         ts_headline('public.french_unaccent', h.content, q.tsq,
           'StartSel=<mark>,StopSel=</mark>,MaxWords=28,MinWords=12,MaxFragments=1') as snippet,
         h.rank
  from hits h, q
  where h.rn <= 2
  order by h.rank desc
  limit match_count;
$$;

-- Statistiques du tableau de bord
create or replace function public.dashboard_stats()
returns table (subjects_count bigint, documents_count bigint, sheets_count bigint, quizzes_count bigint, pending_review bigint)
language sql stable security invoker set search_path = '' as $$
  select
    (select count(*) from public.subjects where user_id = (select auth.uid())),
    (select count(*) from public.documents where user_id = (select auth.uid())),
    (select count(*) from public.revision_sheets where user_id = (select auth.uid())),
    (select count(*) from public.quizzes where user_id = (select auth.uid())),
    (select count(*) from public.documents where user_id = (select auth.uid()) and status = 'needs_review');
$$;

-- Progression par matière (résultats des QCM)
create or replace function public.subject_progress()
returns table (subject_id uuid, attempts bigint, avg_percent real, last_attempt timestamptz)
language sql stable security invoker set search_path = '' as $$
  select a.subject_id, count(*),
         (avg(case when a.total > 0 then a.score::real / a.total else 0 end) * 100)::real,
         max(a.completed_at)
  from public.quiz_attempts a
  where a.user_id = (select auth.uid())
  group by a.subject_id;
$$;

-- Comptage de consultation
create or replace function public.record_document_view(doc uuid) returns void
language sql security invoker set search_path = '' as $$
  update public.documents
     set view_count = view_count + 1, last_viewed_at = now()
   where id = doc and user_id = (select auth.uid());
$$;
