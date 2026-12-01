-- Fila Maju -> Domínio: pedidos que a Ju faz à Maju (Telegram/WhatsApp) para o Claude executar no Domínio.
-- Tabela nova; não altera nada existente. Passos definitivos (transmitir, emitir guia definitiva, fechar/reabrir
-- período, excluir, alterar acumulador ou benefício) só rodam com SIM da Ju registrado (sim_em).
-- Aplicada em 01/12/2026 pelo editor SQL do Supabase.
create table if not exists public.dominio_pedidos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  origem text not null default 'telegram' check (origem in ('telegram','whatsapp','portal','claude')),
  solicitante text not null default 'Ju',
  escritorio text check (escritorio in ('JCR','Lewis')),
  empresa text, cnpj text, competencia text,
  pedido text not null,
  tipo text not null default 'consulta' check (tipo in ('consulta','preparo','definitivo')),
  status text not null default 'pendente' check (status in ('pendente','aguardando_sim','aprovado','em_execucao','concluido','erro','cancelado')),
  precisa_sim boolean not null default false,
  sim_por text, sim_em timestamptz, resumo_para_sim text,
  resultado text, erro text,
  arquivos jsonb not null default '[]'::jsonb,
  historico jsonb not null default '[]'::jsonb,
  constraint definitivo_exige_sim check (tipo <> 'definitivo' or precisa_sim),
  constraint execucao_definitiva_com_sim check (not (tipo = 'definitivo' and status in ('em_execucao','concluido')) or sim_em is not null)
);
create index if not exists dominio_pedidos_status_idx on public.dominio_pedidos (status, criado_em);
alter table public.dominio_pedidos enable row level security;
create policy dominio_pedidos_portal on public.dominio_pedidos for all to authenticated using (true) with check (true);
create or replace function public.dominio_pedidos_touch() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists dominio_pedidos_touch on public.dominio_pedidos;
create trigger dominio_pedidos_touch before update on public.dominio_pedidos for each row execute function public.dominio_pedidos_touch();
