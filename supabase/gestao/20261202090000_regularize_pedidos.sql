-- Fila do robô do Regularize (PGFN): pedidos de CONSULTA feitos no Gestão de Passivo do Portal.
-- O robô (tarefa do Claude no computador da Ju) só lê telas do Regularize: inscrições, CAPAG e modalidades de
-- negociação. Nunca adere, emite guia, pede revisão ou transmite. Login gov.br/certificado: sempre a Ju.
-- Tabela nova; não altera nada existente.
create table if not exists public.regularize_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  solicitante text not null default 'Ju',
  caso_id uuid,                       -- rt_simulacoes.id do caso de passivo
  cliente_nome text,
  cnpj text not null,
  pedido text not null default 'Consulta completa: inscrições, CAPAG e modalidades de negociação',
  urgente boolean not null default false,
  status text not null default 'pendente'
    check (status in ('pendente','em_execucao','aguardando_login','concluido','erro','cancelado')),
  resultado jsonb,                    -- formato da skill robo-regularize
  resumo text,
  erro text,
  avisado_em timestamptz,             -- quando a Maju avisou a Ju no Telegram
  historico jsonb not null default '[]'::jsonb
);
create index if not exists regularize_pedidos_status_idx on public.regularize_pedidos (status, criado_em);
alter table public.regularize_pedidos enable row level security;
drop policy if exists regularize_pedidos_portal on public.regularize_pedidos;
create policy regularize_pedidos_portal on public.regularize_pedidos for all to authenticated using (true) with check (true);
create or replace function public.regularize_pedidos_touch() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists regularize_pedidos_touch on public.regularize_pedidos;
create trigger regularize_pedidos_touch before update on public.regularize_pedidos
  for each row execute function public.regularize_pedidos_touch();
