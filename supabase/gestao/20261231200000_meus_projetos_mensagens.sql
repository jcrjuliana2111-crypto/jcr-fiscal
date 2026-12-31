-- Meus projetos: mensagens prontas para copiar e enviar
alter table public.proj_itens drop constraint proj_itens_tipo_check;
alter table public.proj_itens add constraint proj_itens_tipo_check check (tipo in ('pedir','fazer','sei','ideia','mensagem'));
