-- Meus projetos: mapa dos projetos, visível só para a própria dona (RLS por user_id). Sem DELETE pelo site.
create table public.proj_projetos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  ordem int not null default 100,
  nome text not null,
  resumo text,
  situacao text not null default 'proximo' check (situacao in ('agora','proximo','depois','pronto')),
  criado_em timestamptz not null default now()
);
create table public.proj_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  projeto_id uuid references public.proj_projetos(id),
  tipo text not null check (tipo in ('pedir','fazer','sei','ideia')),
  texto text not null check (length(texto) between 1 and 2000),
  resposta text check (length(resposta) <= 2000),
  ordem int not null default 100,
  feito boolean not null default false,
  feito_em timestamptz,
  criado_em timestamptz not null default now()
);
create index proj_projetos_user on public.proj_projetos(user_id);
create index proj_itens_user on public.proj_itens(user_id);
create index proj_itens_projeto on public.proj_itens(projeto_id);
alter table public.proj_projetos enable row level security;
alter table public.proj_itens enable row level security;
revoke all on public.proj_projetos, public.proj_itens from anon, authenticated;
grant select, insert, update on public.proj_projetos, public.proj_itens to authenticated;
create policy proj_projetos_ver on public.proj_projetos for select to authenticated using ((select auth.uid()) = user_id);
create policy proj_projetos_criar on public.proj_projetos for insert to authenticated with check ((select auth.uid()) = user_id);
create policy proj_projetos_mudar on public.proj_projetos for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy proj_itens_ver on public.proj_itens for select to authenticated using ((select auth.uid()) = user_id);
create policy proj_itens_criar on public.proj_itens for insert to authenticated with check ((select auth.uid()) = user_id);
create policy proj_itens_mudar on public.proj_itens for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
