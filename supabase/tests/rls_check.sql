-- Vérification manuelle de l'isolation des données (RLS) et des fonctions de recherche.
-- À exécuter dans l'éditeur SQL de Supabase : tout est annulé à la fin (rollback).
begin;
insert into auth.users (id, email, aud, role) values
 ('11111111-1111-1111-1111-111111111111','a@test.local','authenticated','authenticated'),
 ('22222222-2222-2222-2222-222222222222','b@test.local','authenticated','authenticated');
insert into public.subjects (id,user_id,name) values ('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Finance');
insert into public.documents (id,user_id,subject_id,category,title,original_filename,mime_type,file_ext,storage_path,content_hash,status)
 values ('dddddddd-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001','cours','Analyse financière','a.pdf','application/pdf','pdf','x','h','ready');
insert into public.document_chunks (document_id,user_id,page_number,chunk_index,content)
 values ('dddddddd-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',3,0,'La rentabilité financière (ROE) rapporte le résultat net aux capitaux propres.');

set local role authenticated;
-- Utilisateur A : voit son document, trouve le passage sans accents
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
select 'A docs (attendu 1)' t, count(*) v from public.documents
union all select 'A recherche (attendu 1)', count(*) from public.search_content('rentabilite financiere', 5)
union all select 'A google_connections (attendu 0)', count(*) from public.google_connections;

-- Utilisateur B : ne voit rien de A
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select 'B docs de A (attendu 0)' t, count(*) v from public.documents
union all select 'B recherche (attendu 0)', count(*) from public.search_content('rentabilite', 5)
union all select 'B chunks (attendu 0)', count(*) from public.document_chunks;
rollback;
