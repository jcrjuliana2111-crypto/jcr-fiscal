-- CRM (crm/index.html): leads, funil, histórico, tarefas, vencimentos e configuração da equipe.
-- Tabelas novas; não alteram nada existente.
-- Diferente das outras ferramentas (cada usuário vê só o que é seu), o CRM é da EQUIPE:
-- todo usuário logado no Portal lê e grava os mesmos registros.
-- Cada registro guarda o conteúdo em `dados` (jsonb), no mesmo formato usado pela página.

do $$
declare t text;
begin
  foreach t in array array['crm_clientes','crm_negocios','crm_atividades','crm_tarefas','crm_vencimentos','crm_config'] loop
    execute format('create table if not exists public.%I (
      id text primary key,
      dados jsonb not null default ''{}''::jsonb,
      criado_em timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      atualizado_por uuid default auth.uid() references auth.users(id) on delete set null
    )', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_equipe', t);
    execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', t || '_equipe', t);
    execute format('create index if not exists %I on public.%I (atualizado_em desc)', t || '_atualizado_idx', t);
  end loop;
end $$;

-- Consultas mais comuns (alertas do n8n, ficha do cliente)
create index if not exists crm_negocios_cliente_idx on public.crm_negocios ((dados->>'clienteId'));
create index if not exists crm_atividades_cliente_idx on public.crm_atividades ((dados->>'clienteId'));
create index if not exists crm_tarefas_venc_idx on public.crm_tarefas ((dados->>'vencimento')) where coalesce((dados->>'feita')::boolean, false) = false;
create index if not exists crm_vencimentos_data_idx on public.crm_vencimentos ((dados->>'data'));

-- Atualizações ao vivo entre as pessoas da equipe
do $$
declare t text;
begin
  foreach t in array array['crm_clientes','crm_negocios','crm_atividades','crm_tarefas','crm_vencimentos','crm_config'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
