-- Projeto qftusjwnlyjokilcjuzb (Conta Azul / BPO): erros mostrados nas telas, gravados pela função conta-azul (ação erro-tela)
create table if not exists public.tela_erros (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  cliente text,
  pagina text,
  acao text,
  mensagem text,
  detalhe text
);
alter table public.tela_erros enable row level security;
comment on table public.tela_erros is 'Erros mostrados nas telas do BPO (contas a pagar, conciliação), gravados pela função conta-azul para diagnóstico. Só a service role lê.';
