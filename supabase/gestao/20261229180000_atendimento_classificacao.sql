-- Classificação das conversas do CRM (só acrescenta uma coluna; nada existente muda)
alter table public.atd_conversas add column if not exists classificacao text
  check (classificacao in ('cliente','lead','parceiro','fornecedor','equipe','pessoal','outro'));
