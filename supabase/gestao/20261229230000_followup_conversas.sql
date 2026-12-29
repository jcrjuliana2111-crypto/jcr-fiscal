-- Follow up: conversas em que a última mensagem é nossa e a pessoa não respondeu há 2 a 30 dias.
-- Só entram pessoas que já escreveram alguma vez. Usa as permissões de quem está logado.
create or replace function public.atd_sem_retorno()
returns table (id uuid, canal_id text, nome text, telefone text, cliente_id text, ultima_msg text, ultima_em timestamptz)
language sql stable security invoker set search_path = public as $$
  select c.id, c.canal_id, c.nome, c.telefone, c.cliente_id, c.ultima_msg, u.enviado_em
  from atd_conversas c
  join lateral (select m.direcao, m.enviado_em from atd_mensagens m where m.conversa_id = c.id order by m.enviado_em desc limit 1) u on true
  where u.direcao = 'saida' and u.enviado_em between now() - interval '30 days' and now() - interval '2 days'
    and c.status = 'aberta' and c.telefone ~ '^\d{8,13}$'
    and coalesce(c.classificacao, '') not in ('pessoal', 'equipe', 'fornecedor')
    and exists (select 1 from atd_mensagens e where e.conversa_id = c.id and e.direcao = 'entrada')
  order by u.enviado_em desc limit 300
$$;
revoke all on function public.atd_sem_retorno() from public, anon;
grant execute on function public.atd_sem_retorno() to authenticated;
