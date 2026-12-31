-- Clientes e tarefas do CRM: a equipe vê, cria e edita; só a administradora apaga.
drop policy if exists crm_clientes_equipe on public.crm_clientes;
create policy crm_clientes_ver on public.crm_clientes for select to authenticated using (true);
create policy crm_clientes_criar on public.crm_clientes for insert to authenticated with check (true);
create policy crm_clientes_editar on public.crm_clientes for update to authenticated using (true) with check (true);
create policy crm_clientes_apagar on public.crm_clientes for delete to authenticated using ((select auth.jwt() -> 'app_metadata' ->> 'papel') = 'admin');

drop policy if exists crm_tarefas_equipe on public.crm_tarefas;
create policy crm_tarefas_ver on public.crm_tarefas for select to authenticated using (true);
create policy crm_tarefas_criar on public.crm_tarefas for insert to authenticated with check (true);
create policy crm_tarefas_editar on public.crm_tarefas for update to authenticated using (true) with check (true);
create policy crm_tarefas_apagar on public.crm_tarefas for delete to authenticated using ((select auth.jwt() -> 'app_metadata' ->> 'papel') = 'admin');

revoke truncate on public.crm_clientes, public.crm_tarefas from anon, authenticated;
