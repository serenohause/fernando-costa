-- Painel Comercial redesenhado (prototypes/paineis.html, #comercial) - historico
-- do estado comercial de cada negociacao.
--
-- O QUE O PAINEL PEDE E O BANCO NAO SABE RESPONDER HOJE
--
--   1. "% que avancam para a proxima etapa", nos ultimos 12 meses. negotiations
--      guarda so a etapa ATUAL: uma negociacao que foi de Qualificado a
--      Fechamento e depois perdeu aparece como "perdida em Fechamento", e nada
--      diz por onde ela passou nem quando.
--
--   2. Os quatro KPIs do funil "vs 30 dias atras": negociacoes ativas, valor em
--      negociacao, ticket medio e em risco (ativa com expected_close_date
--      vencida). Todos sao fotos do funil numa data passada, e a unica foto que
--      existe e a de agora.
--
-- O QUE ENTRA
--
--   negotiation_stage_history: uma linha por mudanca de ESTADO COMERCIAL da
--   negociacao, escrita por gatilho. Cada linha e a foto COMPLETA do estado
--   depois da mudanca (etapa, status, valor estimado, previsao de fechamento),
--   e nao so o delta. Motivo: "estado na data D" vira "a ultima linha de cada
--   negociacao com changed_at <= D", sem reconstruir nada campo a campo.
--
-- O MINIMO SUFICIENTE, CAMPO A CAMPO
--
--   funnel_stage    - conversao etapa a etapa (1) e composicao do funil em D.
--   status          - ganho e perdido sao as transicoes que encerram o funil;
--                     sem elas "ativa em D" nao se reconstroi (2).
--   estimated_value - "valor em negociacao" e "ticket medio" de 30 dias atras.
--                     Sem o snapshot, a conta usaria o valor de HOJE de cada
--                     negociacao, e uma revisao de proposta (R$ 300 mil virando
--                     R$ 180 mil) reescreveria o passado - o delta do KPI
--                     deixaria de medir o funil e passaria a medir as edicoes.
--   expected_close_date - "em risco" e "ativa com previsao vencida NA DATA D".
--                     Mesmo argumento: adiar a previsao hoje nao pode tirar a
--                     negociacao do "em risco" de 30 dias atras.
--
--   O que NAO entra: responsavel (ja tem negotiation_owner_history), cliente,
--   probabilidade, origem, motivo de perda. Nenhum KPI do painel le esses
--   campos numa data passada; quando precisar, e coluna nova aqui e no gatilho.
--
-- POR QUE GATILHO, E NAO ESCRITA PELA TELA
--
--   O funil muda por tres caminhos hoje: o arrastar do kanban (UPDATE direto),
--   o formulario de edicao e mark_negotiation_won (0067, SECURITY DEFINER).
--   negotiation_owner_history e escrita pela tela (src/features/pipeline/
--   hooks.ts) e por isso perde evento quando a segunda chamada falha. Aqui o
--   historico alimenta um numero que se compara mes a mes: evento perdido em
--   silencio vira conversao errada sem que ninguem perceba. Mesmo desenho de
--   project_issues_log_event (0069): AFTER, SECURITY DEFINER, tenant vindo da
--   LINHA e nunca do JWT.
--
-- BACKFILL, E O LIMITE DELE
--
--   Toda negociacao que ja existe recebe um evento inicial marcado
--   is_backfill = true, com o estado ATUAL e a data de entrada no funil. Se ja
--   esta encerrada (won/lost), recebe DOIS: "ativa na etapa atual" na entrada e
--   "encerrada" no fechamento. Assim:
--     - "ativa em D" fica certo para toda negociacao com data de fechamento;
--     - a conversao nao comeca vazia.
--   O que NAO se sabe, e nenhum backfill inventa: por quais etapas a negociacao
--   passou antes de chegar na atual, quando passou, e quanto valia antes. A
--   regra de conversao recomendada (comentario da tabela) conta "chegou na etapa
--   N" como "passou por todas as anteriores", que e o que o kanban linear
--   pressupoe; com essa regra o backfill contribui com o ponto em que a
--   negociacao esta, sem fabricar a data de cada passagem.
--
-- RLS AINDA NAO EXISTE NESTA TABELA.
--
--   Esta migration nao liga RLS, nao cria policy e nao da GRANT. Como a 0007
--   desarmou o DEFAULT PRIVILEGE de anon e authenticated, a tabela nasce
--   invisivel pela chave publicavel - o que NAO substitui a policy (ver o
--   mesmo aviso no fim da 0022). Policy, GRANT e teste de isolamento sao da
--   migration seguinte, escrita pelo rls-guardian. O gatilho nao depende disso:
--   e SECURITY DEFINER, entao grava mesmo sem policy de INSERT.

create table public.negotiation_stage_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  negotiation_id uuid not null,

  funnel_stage public.funnel_stage not null,
  status public.negotiation_status not null,
  estimated_value numeric(14, 2),
  expected_close_date date,

  previous_funnel_stage public.funnel_stage,
  previous_status public.negotiation_status,

  changed_by_id uuid,
  changed_at timestamptz not null default clock_timestamp(),
  is_backfill boolean not null default false,

  constraint negotiation_stage_history_id_tenant_id_key unique (id, tenant_id),
  constraint negotiation_stage_history_negotiation_id_changed_at_key
    unique (negotiation_id, changed_at),
  constraint negotiation_stage_history_backfill_has_no_author_check
    check (not is_backfill or changed_by_id is null)
);

alter table public.negotiation_stage_history
  add constraint negotiation_stage_history_negotiation_id_fkey
  foreign key (negotiation_id, tenant_id)
  references public.negotiations (id, tenant_id)
  on delete cascade;

-- SET NULL com lista de colunas (Postgres 15+), pelo motivo registrado na 0073:
-- sem a lista, apagar o colaborador zeraria tambem tenant_id (NOT NULL) e o
-- DELETE falharia com 23502. Aqui SET NULL e nao "sem ON DELETE" como em
-- negotiation_owner_history: o autor de um evento de funil e informacao
-- acessoria, e nao pode ser o motivo de um colaborador nao poder ser apagado.
alter table public.negotiation_stage_history
  add constraint negotiation_stage_history_changed_by_id_fkey
  foreign key (changed_by_id, tenant_id)
  references public.collaborators (id, tenant_id)
  on delete set null (changed_by_id);

comment on table public.negotiation_stage_history is
  'Historico do estado comercial de cada negociacao: uma linha por mudanca de funnel_stage, status, estimated_value ou expected_close_date, escrita SO pelo gatilho negotiations_log_stage_history. Cada linha e a foto completa do estado DEPOIS da mudanca. Base do Painel Comercial: (a) estado do funil na data D = ultima linha de cada negociacao com changed_at <= D; (b) conversao etapa a etapa = entre as negociacoes com atividade na janela, quantas alcancaram a etapa N+1 sobre quantas alcancaram a N, contando max(funnel_stage) como "passou por todas as anteriores" (o kanban e linear) e status won como alem da ultima etapa. LIMITE: linhas is_backfill descrevem o estado no momento da migration 0141, nao a trajetoria real anterior a ela. ON DELETE CASCADE da negociacao: negociacao apagada some tambem da conversao historica.';

comment on column public.negotiation_stage_history.funnel_stage is
  'Etapa da negociacao DEPOIS do evento. Para encerradas (won/lost) e a etapa em que ela estava ao encerrar.';

comment on column public.negotiation_stage_history.status is
  'Status DEPOIS do evento. "Ativa na data D" = a ultima linha da negociacao ate D tem status active.';

comment on column public.negotiation_stage_history.estimated_value is
  'Snapshot de negotiations.estimated_value depois do evento. Existe para "valor em negociacao" e "ticket medio" de 30 dias atras nao usarem o valor de hoje. Em linha is_backfill e o valor do momento da migration, nao o historico.';

comment on column public.negotiation_stage_history.expected_close_date is
  'Snapshot da previsao de fechamento depois do evento. "Em risco na data D" = ativa em D com expected_close_date < D. Adiar a previsao hoje nao reescreve o risco do passado.';

comment on column public.negotiation_stage_history.previous_funnel_stage is
  'Etapa antes do evento. Nulo no primeiro evento da negociacao (INSERT ou backfill de entrada). Igual a funnel_stage quando o evento mudou so status, valor ou previsao.';

comment on column public.negotiation_stage_history.previous_status is
  'Status antes do evento. Nulo no primeiro evento da negociacao.';

comment on column public.negotiation_stage_history.changed_by_id is
  'Quem provocou o evento, resolvido por auth_collaborator_id() dentro do gatilho e so quando o tenant do JWT e o da linha. Nulo em backfill, importacao, service_role ou correcao pelo painel: inventar autor e pior do que nao ter.';

comment on column public.negotiation_stage_history.changed_at is
  'Instante do evento. Default clock_timestamp(), e nao now(): now() e o instante da TRANSACAO e daria o mesmo carimbo a dois eventos da mesma negociacao gravados juntos (o unique (negotiation_id, changed_at) recusaria o segundo). Em backfill: data de entrada no funil (ou created_at) para o evento de entrada, e data de fechamento (ou updated_at) para o de encerramento.';

comment on column public.negotiation_stage_history.is_backfill is
  'true nas linhas que a migration 0141 gerou a partir do estado atual. Nao e evento observado: diz onde a negociacao estava, nao quando chegou la. Consultas de conversao podem incluir (o ponto atual e verdadeiro); consultas de "tempo em etapa" ou "data da passagem" devem ignorar.';

comment on constraint negotiation_stage_history_negotiation_id_changed_at_key on public.negotiation_stage_history is
  'Dois eventos da mesma negociacao no mesmo instante sao o mesmo evento gravado duas vezes. Mesma chave natural de negotiation_owner_history.';

comment on constraint negotiation_stage_history_backfill_has_no_author_check on public.negotiation_stage_history is
  'Linha de backfill nao tem autor: foi gerada pela migration, e nao por uma pessoa.';

create index negotiation_stage_history_tenant_id_changed_at_idx
  on public.negotiation_stage_history (tenant_id, changed_at, negotiation_id);

comment on index public.negotiation_stage_history_tenant_id_changed_at_idx is
  'As duas leituras do painel sao por janela de tempo DO ESCRITORIO: "ultima linha de cada negociacao ate D" e "eventos dos ultimos 12 meses". Comeca por tenant_id, como manda a regra de multitenancy.';

create index negotiation_stage_history_tenant_id_negotiation_id_changed_at_idx
  on public.negotiation_stage_history (tenant_id, negotiation_id, changed_at desc);

comment on index public.negotiation_stage_history_tenant_id_negotiation_id_changed_at_idx is
  'A timeline de uma negociacao, mais recente primeiro, e o DISTINCT ON (negotiation_id) ... ORDER BY changed_at DESC da reconstrucao por data. Tambem cobre a FK composta para negotiations.';

-- O gatilho --------------------------------------------------------------------
--
-- AFTER, e nao BEFORE: o evento descreve o que ja foi gravado, e um BEFORE
-- veria a linha antes dos outros gatilhos BEFORE (set_updated_at).
--
-- "update of <colunas>" dispara quando a coluna aparece no SET, mesmo sem mudar
-- de valor - o formulario manda a linha inteira. Por isso o IS DISTINCT FROM
-- por dentro: sem ele, todo salvar do formulario gravaria um evento vazio, e
-- "parada ha mais de 30 dias" deixaria de significar alguma coisa.
--
-- O autor so e resolvido quando o tenant do JWT e o da linha. Em chamada
-- service_role ou de uma rotina que mexe em outro escritorio, auth_collaborator_id()
-- devolveria um colaborador de OUTRO tenant, e a FK composta derrubaria a
-- gravacao da negociacao inteira por causa de um campo acessorio.

create or replace function public.negotiations_log_stage_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  if tg_op = 'UPDATE'
     and new.funnel_stage is not distinct from old.funnel_stage
     and new.status is not distinct from old.status
     and new.estimated_value is not distinct from old.estimated_value
     and new.expected_close_date is not distinct from old.expected_close_date then
    return null;
  end if;

  if public.auth_tenant_id() is not distinct from new.tenant_id then
    v_author := public.auth_collaborator_id();
  end if;

  insert into public.negotiation_stage_history
    (tenant_id, negotiation_id, funnel_stage, status, estimated_value,
     expected_close_date, previous_funnel_stage, previous_status, changed_by_id)
  values
    (new.tenant_id, new.id, new.funnel_stage, new.status, new.estimated_value,
     new.expected_close_date,
     case when tg_op = 'UPDATE' then old.funnel_stage end,
     case when tg_op = 'UPDATE' then old.status end,
     v_author);

  return null;
end;
$$;

comment on function public.negotiations_log_stage_history() is
  'Escreve uma linha em negotiation_stage_history no INSERT de negociacao e em todo UPDATE que muda funnel_stage, status, estimated_value ou expected_close_date (os demais campos nao geram evento). Cobre os tres caminhos que mexem no funil - kanban, formulario e mark_negotiation_won (0067) - sem depender de a tela lembrar. SECURITY DEFINER para o historico nao depender da policy de escrita da tabela filha; o tenant vem da linha, nunca do JWT. Autor = auth_collaborator_id() apenas quando o tenant do JWT e o da linha.';

create trigger negotiations_log_stage_history
  after insert or update of funnel_stage, status, estimated_value, expected_close_date
  on public.negotiations
  for each row execute function public.negotiations_log_stage_history();

-- Backfill -----------------------------------------------------------------------
--
-- Data de entrada: funnel_entry_date, ao meio-dia de Brasilia, e nao created_at.
-- funnel_entry_date e a data de negocio ("entrou no funil") que o usuario ve e
-- edita; created_at, em linha importada do base44, e o instante da importacao.
-- Meio-dia para a data nao escorregar de dia na conversao de fuso. Sem
-- funnel_entry_date (linha importada, 0064), cai para created_at.
--
-- Data de encerramento: closed_at, tambem ao meio-dia, e sem ele updated_at
-- (a ultima vez que a linha mudou e o melhor limite superior disponivel). Nunca
-- antes da entrada: dado importado tem fechamento anterior a entrada, e o par
-- de eventos invertido faria a negociacao "reabrir" sozinha.
--
-- O NOT EXISTS torna o bloco idempotente: rodar a migration de novo sobre um
-- banco que ja tem historico nao duplica nada.

with base as (
  select
    n.id,
    n.tenant_id,
    n.funnel_stage,
    n.status,
    n.estimated_value,
    n.expected_close_date,
    coalesce(
      (n.funnel_entry_date + time '12:00') at time zone 'America/Sao_Paulo',
      n.created_at
    ) as entered_at,
    coalesce(
      (n.closed_at + time '12:00') at time zone 'America/Sao_Paulo',
      n.updated_at
    ) as closed_at_ts
  from public.negotiations n
  where not exists (
    select 1 from public.negotiation_stage_history h where h.negotiation_id = n.id
  )
)
insert into public.negotiation_stage_history
  (tenant_id, negotiation_id, funnel_stage, status, estimated_value,
   expected_close_date, previous_funnel_stage, previous_status, changed_at, is_backfill)
select tenant_id, id, funnel_stage, 'active'::public.negotiation_status, estimated_value,
       expected_close_date, null::public.funnel_stage, null::public.negotiation_status,
       entered_at, true
from base
union all
select tenant_id, id, funnel_stage, status, estimated_value,
       expected_close_date, funnel_stage, 'active'::public.negotiation_status,
       greatest(closed_at_ts, entered_at + interval '1 second'), true
from base
where status in ('won', 'lost');
