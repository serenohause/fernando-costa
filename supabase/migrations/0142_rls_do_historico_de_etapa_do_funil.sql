-- RLS de negotiation_stage_history (0141) - o historico do funil que o Painel
-- Comercial le.
--
-- LEITURA: o mesmo recorte de negotiation_owner_history (0024), que e o da
-- negociacao-mae: qualquer colaborador active do escritorio. A 0024 nao aplica
-- recorte comercial nenhum (nem can_view no menu pipeline, nem "so as minhas
-- negociacoes"), e um recorte mais estreito aqui faria o painel mostrar
-- conversao calculada sobre um subconjunto do funil que a mesma pessoa ve
-- inteiro no kanban - numero errado sem erro nenhum na tela.
--
-- ESCRITA: FECHADA para authenticated, e esta e a diferenca para a 0024. La o
-- historico de responsavel e escrito pela tela e fica editavel por quem edita o
-- pipeline (a 0024 registra a escolha). Aqui nao: a tabela alimenta conversao e
-- KPIs "vs 30 dias atras", e quem pudesse inserir, editar ou apagar linha
-- reescreveria a conversao do escritorio. O unico escritor e o gatilho
-- negotiations_log_stage_history (0141), SECURITY DEFINER - ele roda como o
-- dono da tabela, que nao passa por RLS nem por GRANT, e por isso continua
-- gravando quando um colaborador comum arrasta a negociacao no kanban.
--
-- Fechada de dois jeitos, e os dois sao necessarios ao mesmo tempo (o achado da
-- 0007): sem GRANT de INSERT/UPDATE/DELETE a chave publicavel recebe
-- "permission denied" antes da RLS; sem policy para esses comandos, um GRANT
-- dado por engano no futuro continuaria nao casando linha nenhuma.
--
-- O revoke e redundante desde que a 0007 desarmou o DEFAULT PRIVILEGE, e fica
-- escrito pelo motivo registrado na 0120: redundancia barata em barreira de
-- acesso e barata. service_role nao e tocado (0117): bypassa RLS por desenho e
-- so existe server-side (scripts de operador, Edge Functions).
--
-- FORA DO pattern-invariants.sql, como as tabelas da 0085: aquela suite afirma
-- "authenticated tem os quatro privilegios" e "tem policy para os quatro
-- comandos", que e o contrario deste desenho. Suite propria:
-- supabase/tests/funnel-stage-history-rls.sql.

alter table public.negotiation_stage_history enable row level security;

revoke all on table public.negotiation_stage_history from anon, authenticated;

grant select on table public.negotiation_stage_history to authenticated;

create policy negotiation_stage_history_select_active_collaborator
  on public.negotiation_stage_history
  for select
  to authenticated
  using (
    tenant_id = (select public.auth_tenant_id())
    and (select public.is_active_collaborator())
  );

comment on policy negotiation_stage_history_select_active_collaborator on public.negotiation_stage_history is
  'Mesmo recorte de negotiations e negotiation_owner_history (0024): colaborador active do escritorio do claim, sem exigir can_view no menu pipeline. O painel le a tabela inteira do escritorio por janela de tempo, e quem esconde o painel de quem nao deve ve-lo e o roteamento por funcao/area, nao a RLS. Colaborador em Ferias ou Afastado e usuario logado sem colaborador nao leem nada. NAO HA policy de INSERT, UPDATE nem DELETE, de proposito: o unico escritor e o gatilho negotiations_log_stage_history (SECURITY DEFINER), e editar o historico pela tela manipularia a conversao do funil.';
