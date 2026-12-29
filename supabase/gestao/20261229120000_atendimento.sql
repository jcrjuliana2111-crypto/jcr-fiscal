-- Atendimento (aba "Conversas" do CRM): 2 WhatsApp (Evolution API na VPS) + 1 bot do Telegram em um só lugar.
-- Tabelas novas; não alteram nada existente. Toda a equipe logada vê e responde todas as conversas.
-- Quem grava mensagens é só a Edge Function (chave service role):
--   atendimento-webhook  ← recebe da Evolution API e do Telegram
--   atendimento-enviar   ← envia o que a equipe escreve no portal
-- O portal só lê as mensagens e atualiza dados da conversa (responsável, status, cliente, lidas).

create table if not exists public.atd_canais (
  id text primary key,                         -- ex.: 'wa-comercial', 'wa-fiscal', 'telegram'
  tipo text not null check (tipo in ('whatsapp','telegram')),
  nome text not null,                          -- como aparece no portal
  instancia text,                              -- nome da instância na Evolution API (WhatsApp)
  estado text,                                 -- open | close | connecting (último conhecido)
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.atd_conversas (
  id uuid primary key default gen_random_uuid(),
  canal_id text not null references public.atd_canais(id) on delete cascade,
  externo text not null,                       -- telefone (só dígitos) ou id do chat no Telegram
  nome text,                                   -- nome do contato (pushName / Telegram)
  telefone text,
  usuario_tg text,                             -- @usuario no Telegram
  cliente_id text,                             -- crm_clientes.id, quando vinculado
  responsavel text,                            -- id do membro da equipe (crm_config.equipe)
  status text not null default 'aberta' check (status in ('aberta','resolvida')),
  ultima_msg text,
  ultima_em timestamptz,
  nao_lidas int not null default 0,
  criado_em timestamptz not null default now(),
  unique (canal_id, externo)
);
create index if not exists atd_conversas_ultima_idx on public.atd_conversas (ultima_em desc nulls last);

create table if not exists public.atd_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.atd_conversas(id) on delete cascade,
  canal_id text not null,
  externo_id text,                             -- id da mensagem no WhatsApp/Telegram (evita duplicar)
  direcao text not null check (direcao in ('entrada','saida')),
  tipo text not null default 'texto',          -- texto | imagem | audio | video | documento | figurinha | localizacao | contato | outro
  texto text,
  arquivo_nome text,
  enviado_por uuid references auth.users(id) on delete set null,  -- quem respondeu pelo portal (nulo = pelo celular)
  enviado_em timestamptz not null default now(),
  unique (canal_id, externo_id)
);
create index if not exists atd_mensagens_conversa_idx on public.atd_mensagens (conversa_id, enviado_em desc);

alter table public.atd_canais enable row level security;
alter table public.atd_conversas enable row level security;
alter table public.atd_mensagens enable row level security;

drop policy if exists atd_canais_ler on public.atd_canais;
create policy atd_canais_ler on public.atd_canais for select to authenticated using (true);

drop policy if exists atd_conversas_ler on public.atd_conversas;
create policy atd_conversas_ler on public.atd_conversas for select to authenticated using (true);
drop policy if exists atd_conversas_editar on public.atd_conversas;
create policy atd_conversas_editar on public.atd_conversas for update to authenticated using (true) with check (true);

drop policy if exists atd_mensagens_ler on public.atd_mensagens;
create policy atd_mensagens_ler on public.atd_mensagens for select to authenticated using (true);

-- Atualizações ao vivo no portal
do $$
declare t text;
begin
  foreach t in array array['atd_canais','atd_conversas','atd_mensagens'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Registra uma mensagem (usada pelas Edge Functions): cria/atualiza a conversa e grava a mensagem uma vez só.
create or replace function public.atd_registrar(
  p_canal text, p_externo text, p_nome text, p_telefone text, p_usuario_tg text,
  p_externo_id text, p_direcao text, p_tipo text, p_texto text, p_arquivo text,
  p_enviado_por uuid, p_em timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_conv uuid; v_nova boolean;
begin
  insert into atd_conversas (canal_id, externo, nome, telefone, usuario_tg)
  values (p_canal, p_externo, nullif(p_nome, ''), nullif(p_telefone, ''), nullif(p_usuario_tg, ''))
  on conflict (canal_id, externo) do update
    set nome = coalesce(atd_conversas.nome, excluded.nome),
        telefone = coalesce(atd_conversas.telefone, excluded.telefone),
        usuario_tg = coalesce(excluded.usuario_tg, atd_conversas.usuario_tg)
  returning id into v_conv;

  insert into atd_mensagens (conversa_id, canal_id, externo_id, direcao, tipo, texto, arquivo_nome, enviado_por, enviado_em)
  values (v_conv, p_canal, p_externo_id, p_direcao, coalesce(p_tipo, 'texto'), p_texto, p_arquivo, p_enviado_por, coalesce(p_em, now()))
  on conflict (canal_id, externo_id) do update
    set enviado_por = coalesce(atd_mensagens.enviado_por, excluded.enviado_por)
  returning (xmax = 0) into v_nova;

  if v_nova then
    update atd_conversas set
      ultima_msg = left(coalesce(nullif(p_texto, ''), '[' || coalesce(p_tipo, 'mensagem') || ']'), 200),
      ultima_em = coalesce(p_em, now()),
      nao_lidas = case when p_direcao = 'entrada' then nao_lidas + 1 else 0 end,
      status = case when p_direcao = 'entrada' then 'aberta' else status end
    where id = v_conv;
  end if;
  return v_conv;
end $$;
revoke all on function public.atd_registrar(text, text, text, text, text, text, text, text, text, text, uuid, timestamptz) from public, anon, authenticated;
