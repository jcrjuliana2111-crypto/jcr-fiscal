-- Robô de respostas do CRM: registro do que ele enviou (e trava para não responder duas vezes à mesma mensagem).
-- A configuração fica em crm_config (id 'chatbot') e nasce desligada.
create table if not exists public.atd_robo_envios (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.atd_conversas(id) on delete cascade,
  canal_id text not null,
  entrada_id text not null,            -- mensagem recebida que gerou a resposta
  saida_id text,                       -- id da resposta no WhatsApp
  motivo text not null,                -- regra | humano | saudacao | fora
  criado_em timestamptz not null default now(),
  unique (canal_id, entrada_id)
);
create index if not exists atd_robo_envios_conversa_idx on public.atd_robo_envios (conversa_id, criado_em desc);
alter table public.atd_robo_envios enable row level security;
drop policy if exists atd_robo_envios_ler on public.atd_robo_envios;
create policy atd_robo_envios_ler on public.atd_robo_envios for select to authenticated using (true);
