-- Fecha o acesso sem login aos arquivos. As políticas "allow_all" valiam para qualquer pessoa em todos os buckets.
-- Continuam valendo as regras próprias de cofre-certificados, entregas, materiais e societario.
begin;
drop policy if exists "allow_all jhnwbj_0" on storage.objects;
drop policy if exists "allow_all jhnwbj_1" on storage.objects;
drop policy if exists "allow_all jhnwbj_2" on storage.objects;
drop policy if exists "allow_all jhnwbj_3" on storage.objects;
drop policy if exists allow_all_documentos on storage.objects;
create policy documentos_logado on storage.objects for all to authenticated
  using (bucket_id = 'Documentos') with check (bucket_id = 'Documentos');
commit;
