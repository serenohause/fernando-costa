-- Etapa estrutural continua sem poder ser excluida, MENOS quando o escritorio inteiro sai.
--
-- DE ONDE VEIO
--   O gatilho kanban_columns_protect_structural (0094) recusa apagar as etapas
--   not_started e finished. Ele nao distinguia QUEM apagava, entao recusava
--   tambem o ON DELETE CASCADE de kanban_columns.tenant_id quando o TENANT e
--   apagado: "etapa estrutural nao pode ser excluida". Todo tenant nasce com o
--   quadro (gatilho tenants_seed_kanban), entao NENHUM escritorio podia ser
--   apagado. Isso quebrava:
--     - o desfazer de scripts/create-tenant.mjs (destroyPartial apaga o tenant
--       pelo id), que o webhook do Stripe vai reusar ao provisionar;
--     - o expurgo dos 90 dias depois do cancelamento;
--     - o cleanup do test:rls, que deixou rls-test-a e rls-test-b presos.
--
-- O MECANISMO: "o escritorio da linha ainda existe?"
--   Na cascata, o Postgres apaga a linha de tenants e SO DEPOIS dispara a acao
--   referencial, que roda o DELETE em kanban_columns num comando seguinte do
--   mesmo statement. A consulta do gatilho ja ve o tenant como apagado. No uso
--   normal (Diretor apagando etapa, ou alguem apagando o quadro), o tenant
--   existe e a recusa continua. Conferido no Postgres do Supabase antes de
--   escrever, em transacao desfeita: etapa direta e quadro direto recusados,
--   tenant com tarefas cascateou limpo.
--
-- POR QUE NAO AS OUTRAS SAIDAS
--   - "o quadro pai ainda existe?": libera tambem DELETE do QUADRO, que cascateia
--     para as colunas. Testado: apagou. Quadro nao tem policy de DELETE hoje
--     (kanban-schema 4.11), mas o gatilho e a ultima barreira justamente para
--     quando uma policy ou um comando de servico abrir essa porta.
--   - pg_trigger_depth() > 1: verdadeiro em QUALQUER cascata (quadro incluso) e
--     em qualquer gatilho que apague coluna. Nao diz de onde veio.
--   - session_replication_role / desligar o gatilho: desliga TODOS os gatilhos
--     da sessao, e quem esquecer de religar leva o buraco junto. Vetado.
--   - variavel de sessao (set_config) "estou apagando tenant": qualquer cliente
--     pode setar GUC na propria sessao. Vira senha publica.
--   O que libera aqui e um fato do banco (a linha do tenant nao existe mais),
--   e so quem apaga tenant chega nele - e apagar tenant e service_role/postgres:
--   tenants nao tem policy de DELETE.
--
-- POR QUE SECURITY DEFINER
--   A pergunta "o tenant existe?" nao pode depender de quem pergunta. Como
--   invoker, ela passaria pela RLS de tenants (tenants_select_own_tenant): um
--   papel que pudesse apagar coluna e NAO enxergasse o proprio tenant (claim
--   errado, policy futura mais estreita) veria "tenant nao existe" e passaria.
--   Como definer, a resposta e a verdade da tabela. search_path vazio e nomes
--   qualificados, como toda definer do repo. Funcao de gatilho nao e chamavel
--   direto (returns trigger), entao nao ha EXECUTE a revogar.

create or replace function public.protect_structural_kanban_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $BODY$
begin
  if old.key in ('not_started', 'finished')
     and exists (select 1 from public.tenants t where t.id = old.tenant_id) then
    raise exception 'etapa estrutural nao pode ser excluida' using errcode = 'P0001';
  end if;
  return old;
end;
$BODY$;

comment on function public.protect_structural_kanban_columns is
  'Recusa excluir as etapas "Nao iniciado" e "Finalizado": sao os dois valores que calculateProjectPhase grava sozinho em projects.current_phase, e sem elas o projeto sem tarefas e o projeto concluido ficariam sem etapa no quadro. Esconder continua permitido - e reversivel. EXCECAO (0137): libera quando o tenant da linha ja nao existe, que e o ON DELETE CASCADE do escritorio sendo apagado (desfazer do create-tenant, expurgo, cleanup de teste). Apagar a etapa ou o quadro com o escritorio de pe continua recusado. SECURITY DEFINER para a checagem nao depender da RLS de tenants.';
