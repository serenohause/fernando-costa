import { useMemo } from 'react'
import { subMonths } from 'date-fns'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { useContracts } from '@/features/contracts/hooks'
import { useNegotiations } from '@/features/pipeline/hooks'
import { useProjectProgress, useProjects, useTasks } from '@/features/projects/hooks'
import { payableListQueryOptions, receivableListQueryOptions } from '@/features/financial/hooks'
import { useKanbanBoard } from '@/features/kanban/hooks'
import { FUNNEL_STAGE, PROJECT_PHASE, type FunnelStage, type PhaseKey } from '@/lib/enums'
import { presetToPeriod, rangeOf, todayLocal, type Period } from '@/lib/period'
import type { ContractRow } from '@/features/contracts/types'
import type { ProjectRowSummary } from '@/features/projects/hooks'
import type { ProjectRow } from '@/features/projects/types'
import {
  activeFlowProjects,
  activityMetrics,
  closedContractsIn,
  closingMetrics,
  countProjectStages,
  EXECUTIVE_PHASES_FALLBACK,
  flowTasks,
  funnelMetrics,
  funnelStageTotals,
  homeTargetFor,
  todayLocalDate,
  OPERATIONAL_ROLES,
  operationalMetrics,
  overdueUtcDateBound,
  overviewFinancial,
  progressMetrics,
  projectResponsibleMap,
  scopeProjects,
  teamMetrics,
  upcomingDeliveries,
  unassignedProjects,
  velocityMetrics,
} from './list'
import {
  funnelCompareInstant,
  funnelStateAt,
  historyCovers,
  movedSince,
  resultBetween,
  sortStalled,
  stageConversion,
  wonLostSeries,
  type StageEvent,
  type StageSnapshot,
} from './commercial'
import {
  cashFlowMonths,
  cashFlowSeries,
  closedContractsBetween,
  comparisonWindow,
  conversionBetween,
  groupByPaymentMonth,
  monthBounds,
  monthKey,
  paidBetween,
} from './overview'
import { activityWindows, attentionRows, lateAt, phaseBars, teamCapacity, type ActivityWindow } from './executive'
import {
  atRiskProjects,
  awaitingClientProjects,
  blockedProjects,
  projectsAbove,
  projectsBelow,
  projectsInPhase,
} from './executive-projects'
import {
  contractClosedIn,
  projectStageOf,
  type ContratosRecorte,
  type ProjectStageKey,
  type ProjetosRecorte,
} from './recortes'
import type {
  ActivityCounts,
  DashboardActivity,
  ExecutiveFilters,
  FunnelCounts,
  HomeTarget,
  OverdueReceivable,
} from './types'

/*
  MÓDULO 10 — a camada de dados dos três painéis.

  ESTE MÓDULO QUASE NÃO LISTA NADA. As listas vêm dos hooks que já estão no ar; o
  que é próprio daqui são as consultas de CONTAGEM e duas leituras recortadas.
  Reaproveitar a listagem não é economia de código, é o que faz o número do painel
  e o número da tela de origem serem a MESMA conta: quando "Em atraso" do painel
  Geral e "Em atraso" da tela de Recebíveis saem da mesma view, pela mesma função
  `is_financial_overdue`, não existe o dia em que os dois discordam.

  CARTÃO DE CONTAGEM NÃO SOMA LISTA. Toda listagem deste projeto tem teto de 500
  linhas, e somar a lista para produzir um número faz o cartão mostrar MENOS do
  que existe, em silêncio, no dia em que a tabela passa do teto — três meses de
  uso, no caso de `activities`. Os cartões que eram soma de lista viraram
  `select('id', { count: 'exact', head: true })` com o critério no WHERE: a
  contagem viaja no cabeçalho e nenhuma linha desce. Cada consulta abaixo diz qual
  função pura ela reproduz, e a correspondência entre as duas foi conferida linha
  a linha contra o banco antes de entrar.

  O QUE CONTINUA COM TETO, e está no relatório do módulo: tudo que é SOMA de
  valor (pipeline do funil, ganho e perdido do mês, financeiro do painel Geral) e
  tudo que é agregação POR PROJETO (o crachá "N atividades abertas" de cada linha
  da Evolução dos Projetos). Nenhum dos dois é contagem — o PostgREST não soma nem
  agrupa sem uma view ou função nova, e inventá-la aqui é decisão do usuário.

  PERMISSÃO. Nenhum recorte de visibilidade acontece aqui: quem decide o que cada
  pessoa lê é a RLS, que já está no ar — e ela vale igual para `count` e para
  `select`, então a contagem no banco não abre nada que a lista não abrisse. A
  consequência precisa estar dita em algum lugar, e é este: os painéis mostram
  NÚMEROS DIFERENTES PARA PESSOAS DIFERENTES. O caso concreto é `activities` — a
  única tabela do sistema com leitura estreita (migrations 0038 e 0059): quem não
  tem can_view nem can_edit no menu `activities`, e não é Diretor, lê só as
  próprias atividades e as de quem coordena, então os cartões "Em Andamento",
  "Concluídas" e "Atrasadas" do Painel Executivo são a carga DAQUELA PESSOA.

  QUEM AVISA É A TELA, e não este módulo: o Painel Executivo rotula os quatro
  cartões e o crachá por projeto conforme o escopo de quem olha (ver
  ACTIVITY_LABELS em DashboardExecutivo.tsx e `useActivityReadScope`). O número
  daqui é o mesmo para todo mundo; o que muda é a frase em cima dele.
*/

export const dashboardKeys = {
  all: ['dashboards'] as const,
  activities: () => [...dashboardKeys.all, 'activities'] as const,
  overdueReceivables: () => [...dashboardKeys.all, 'overdue-receivables'] as const,
  /*
    A DATA ENTRA NA CHAVE porque ela entra no WHERE. Sem isso, a aba deixada
    aberta na virada do dia continuaria mostrando a contagem de ontem em cache,
    enquanto as telas de origem — que recalculam "hoje" a cada render — já teriam
    virado. É o limite do WHERE, na granularidade em que ele muda: dia LOCAL para
    atividade, dia UTC para tarefa e negociação (ver os dois limites em list.ts).
  */
  activityCounts: (
    scope: { projectId: string | null; collaboratorId: string | null },
    from: string,
    to: string,
  ) => [...dashboardKeys.all, 'activity-counts', scope, from, to] as const,
  projectsAtRisk: (bound: string) => [...dashboardKeys.all, 'projects-at-risk', bound] as const,
  projectsAwaitingClient: () =>
    [...dashboardKeys.all, 'projects-awaiting-client'] as const,
  funnelCounts: (bound: string) => [...dashboardKeys.all, 'funnel-counts', bound] as const,
  overdueReceivablesCount: () => [...dashboardKeys.all, 'overdue-receivables-count'] as const,
  overdueReceivablesTotal: () => [...dashboardKeys.all, 'overdue-receivables-total'] as const,
}

const LIST_LIMIT = 500

/* ── As consultas de contagem ──────────────────────────────────────────── */

/*
  Uma contagem é `count: 'exact'` com `head: true`: o Postgres conta pelo índice,
  o número volta no cabeçalho `Content-Range` e nenhuma linha desce. Mesmo
  precedente de `useHasAnyReceivables` (financial/hooks.ts) e `useHasAnySuppliers`.

  Uma função por tabela, e não uma com o nome da tabela por parâmetro: o tipo das
  colunas aceitas em cada `eq`/`lt` vem do nome literal da tabela, e um parâmetro
  em união deixaria passar coluna que não existe naquela metade da união.
*/
const activityCountQuery = () =>
  supabase.from('activities').select('id', { count: 'exact', head: true })

const negotiationCountQuery = () =>
  supabase.from('negotiations').select('id', { count: 'exact', head: true })

/* O que os cartões mostram enquanto a contagem não chegou — os mesmos zeros que
   eles mostravam com a lista ainda vazia. */
const EMPTY_ACTIVITY_COUNTS: ActivityCounts = {
  inProgress: 0,
  completed: 0,
  overdue: 0,
  forecast: 0,
  forecastCompleted: 0,
}

const EMPTY_FUNNEL_COUNTS: FunnelCounts = { activeCount: 0, atRiskCount: 0 }

async function countOf(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<number> {
  const { count, error } = await query
  if (error) throw error
  return count ?? 0
}

/*
  ATIVIDADE EXCLUÍDA NÃO CONTA EM LUGAR NENHUM, e isto é correção.

  No original a mesma consulta valia com dois critérios: o filtro dos cartões só
  olha `data_conclusao_real` e deixa a excluída passar ("Incluir todas atividades
  (excluídas ou não) para métricas", DashboardExecutivo.jsx:96), enquanto o
  crachá "N atividades abertas" de cada projeto, mais abaixo NA MESMA TELA,
  descarta as excluídas. Efeito: excluir uma atividade concluída não mudava o
  cartão "Concluídas" e mudava o crachá do projeto dela — o painel discordava de
  si mesmo, e "excluída" é a única coisa que a exclusão deveria significar.

  Agora `deleted_at is null` entra em TODAS as consultas de atividade deste
  módulo, inclusive na listagem de `useDashboardActivities`.
*/
const aliveActivityCountQuery = () => activityCountQuery().is('deleted_at', null)

/*
  O RECORTE DE PROJETO E COLABORADOR da barra do topo, em WHERE — era
  `scopedActivities` (dashboards/list.ts), que peneirava a lista de 500 em
  memória. Vale para todas as contagens de atividade do painel.
*/
export type ActivityScope = Pick<ExecutiveFilters, 'projectId' | 'collaboratorId'>

function scopedActivityCount(scope: ActivityScope) {
  let query = aliveActivityCountQuery()

  if (scope.projectId) query = query.eq('project_id', scope.projectId)
  if (scope.collaboratorId) query = query.eq('collaborator_id', scope.collaboratorId)

  return query
}

/*
  "NÃO CONCLUÍDA ATÉ O FIM DO DIA DE CORTE": `status != completed` OU concluída
  depois do fim da janela — `completedBy` de executive.ts, em WHERE. A linha
  importada concluída sem data (`completed_at` nulo, migration 0062) não passa
  em nenhuma das duas metades, e conta como concluída, igual à função pura. O
  valor vai entre aspas porque o ISO tem `:` e `.`, que a árvore do `or` do
  PostgREST lê como sintaxe.
*/
function openAtEnd(scope: ActivityScope, window: ActivityWindow) {
  return scopedActivityCount(scope).or(`status.neq.completed,completed_at.gt."${window.endIso}"`)
}

/*
  As cinco contagens de atividade de UMA janela (executive.ts), no banco. O
  painel pede duas: a do período escolhido e a de comparação.

  CADA WHERE E A RÉGUA QUE ELE REPRODUZ (o porquê de cada uma está no
  cabeçalho de executive.ts):

  1. Em andamento — começada (`started_at`) até o fim do dia de corte e não
     concluída até lá.
  2. Atrasadas — prazo antes do dia de corte e não concluída até o fim dele
     (`lateAt`). No mês corrente o corte é hoje, e isto é exatamente o
     `isOverdue` de activities/list.ts, que a tela de Atividades usa.
  3. Concluídas — `completed_at` dentro da janela.
  4 e 5. As duas pontas de "Produtividade": as PREVISTAS da janela (prazo dentro
     dela, concluída ou não) e a parte delas concluída até o fim da janela. O
     numerador é subconjunto do denominador; ver `activityMetrics` para por que a
     conta do original ficava presa em 100%.

  AS CINCO NUMA CHAMADA SÓ, em paralelo: são requisições sem corpo, e esperá-las
  em série faria o bloco piscar cinco vezes.

  A JANELA ENTRA NA CHAVE inteira (`from`/`to`): no mês corrente o dia de corte
  é hoje, e a aba deixada aberta na virada do dia pede a contagem de novo.
*/
export function useActivityCounts(scope: ActivityScope, window: ActivityWindow) {
  return useQuery({
    queryKey: dashboardKeys.activityCounts(scope, window.from, window.to),
    queryFn: async (): Promise<ActivityCounts> => {
      const due = () =>
        scopedActivityCount(scope).gte('end_date', window.from).lte('end_date', window.to)

      const [inProgress, overdue, completed, forecast, forecastCompleted] = await Promise.all([
        countOf(openAtEnd(scope, window).not('started_at', 'is', null).lte('started_at', window.endIso)),
        countOf(openAtEnd(scope, window).lt('end_date', window.to)),
        countOf(
          scopedActivityCount(scope)
            .eq('status', 'completed')
            .gte('completed_at', window.startIso)
            .lte('completed_at', window.endIso),
        ),
        countOf(due()),
        countOf(due().eq('status', 'completed').lte('completed_at', window.endIso)),
      ])

      return { inProgress, completed, overdue, forecast, forecastCompleted }
    },
  })
}

/*
  "Em Risco" do Painel Executivo: projeto ativo do fluxo com ALGUMA tarefa
  atrasada. Substitui `isProjectAtRisk` sobre a lista de tarefas, que baixava até
  500 tarefas COM O CHECKLIST INTEIRO junto (`useTasks`) para somar um inteiro.

  DEVOLVE O CONJUNTO DE IDS, e não a contagem — mudou junto com o cartão passar a
  respeitar os filtros do topo. Duas razões:

  - o filtro de colaborador é o responsável no Fluxo, que é cruzamento de tela
    (`projectResponsibleMap`); o banco não tem como aplicá-lo num `count`.
  - com contagem no banco e gaveta peneirada sobre as 500 tarefas baixadas, o
    cartão e a gaveta podiam mostrar quantidades diferentes. Com o conjunto, os
    dois saem da mesma resposta.

  O corpo continua sendo só ids — uma linha por projeto em risco, sem tarefa
  nenhuma descendo além do que o `!inner` exige.

  O CRITÉRIO, dos dois lados do join:

  - o projeto é o recorte de `activeFlowProjects` sobre `useProjects`:
    `visible_in_list` (o WHERE que a lista de Projetos já usa) menos concluído,
    menos suspenso, menos fase Finalizado.
  - a tarefa é `isTaskOverdue` (projects/list.ts), a régua do crachá vermelho do
    kanban: não concluída, com prazo, e prazo antes de agora — onde "antes de
    agora" é a leitura UTC do original. Ver `overdueUtcDateBound`.

  `!inner` É O "ALGUMA": o embed interno derruba o projeto que não tem nenhuma
  tarefa vencida, e o PostgREST devolve UMA linha por projeto (os filhos vêm
  aninhados), então o projeto com três tarefas vencidas aparece uma vez.

  O nome da FK é obrigatório no embed: as FK deste módulo são compostas
  (`(project_id, tenant_id)`), como no resto do sistema.
*/
export function useAtRiskProjectIds() {
  const bound = overdueUtcDateBound()

  return useQuery({
    queryKey: dashboardKeys.projectsAtRisk(bound),
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, tasks!tasks_project_id_fkey!inner(id)')
        .eq('visible_in_list', true)
        .not('status', 'in', '(completed,suspended)')
        .neq('current_phase', 'finished')
        .neq('tasks.status', 'completed')
        .not('tasks.due_date', 'is', null)
        .lte('tasks.due_date', bound)
        .limit(LIST_LIMIT)

      if (error) throw error
      return new Set((data ?? []).map((row) => row.id))
    },
  })
}

/*
  "AGUARDANDO CLIENTE" do Painel Executivo: projeto ativo do fluxo com ALGUMA
  tarefa aberta marcada com o status operacional "Aguardando Cliente".

  POR QUE A TAG, E NÃO A FASE. O cartão contava `projects.current_phase =
  'awaiting_client'` e ficava estruturalmente em zero: a fase existe no enum,
  mas o quadro do escritório não tem coluna para ela, e `current_phase` só é
  escrita a partir da etapa das tarefas — nenhum gesto da tela leva um projeto
  até lá. Enquanto isso, "Aguardando Cliente" existe e é usada de verdade como
  STATUS OPERACIONAL da tarefa (`tasks.operational_tag`, migration 0074), que é
  o crachá que pausa o prazo no cartão do kanban.

  Ou seja: o cartão lia um lugar que a tela nunca preenche, enquanto a equipe
  marcava outro. A decisão de deixá-lo em zero está registrada em TaskKanban.tsx
  e era fidelidade à produção, que tem o mesmo cartão com o mesmo zero. O
  usuário pediu a correção, e com ela o número passa a ser o que a equipe marca.

  SÓ TAREFA ABERTA. Tarefa concluída com a tag não está esperando ninguém — é a
  mesma leitura da regra 2 de `calculateProjectPhase`, que só trata como
  bloqueio a tarefa "Aguardando Cliente" NÃO concluída.

  Mesmo desenho de `useAtRiskProjectIds`, e pela mesma razão: devolve o CONJUNTO
  de ids, então o cartão conta os projetos do recorte que estão nele e a gaveta
  abre exatamente esses. Um lugar, um número. O recorte de projeto é o mesmo
  `activeFlowProjects` traduzido para WHERE, e `!inner` é o "alguma".
*/
export function useAwaitingClientProjectIds() {
  return useQuery({
    queryKey: dashboardKeys.projectsAwaitingClient(),
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from('projects')
        .select('id, tasks!tasks_project_id_fkey!inner(id)')
        .eq('visible_in_list', true)
        .not('status', 'in', '(completed,suspended)')
        .neq('current_phase', 'finished')
        .eq('tasks.operational_tag', 'awaiting_client')
        .neq('tasks.status', 'completed')
        .limit(LIST_LIMIT)

      if (error) throw error
      return new Set((data ?? []).map((row) => row.id))
    },
  })
}

/*
  Os dois cartões de CONTAGEM do bloco 1 do painel comercial — "Negociações
  Ativas" e "Negociações em Risco". Saíam de `funnelMetrics` somando a lista.

  - ativas: `status === 'active'`, sem recorte de período, como no original (o
    seletor de mês do cabeçalho não alcança este bloco).
  - em risco: as ativas com previsão de fechamento vencida, régua de
    `isExpectedCloseOverdue` (pipeline/filters.ts) — a mesma do crachá do quadro,
    com a mesma leitura UTC da coluna `date`. Ver `overdueUtcDateBound`.

  Os dois cartões de VALOR do mesmo bloco NÃO estão aqui: soma não é contagem.
  Ver a ressalva inteira em `funnelMetrics`.
*/
export function useFunnelCounts() {
  const bound = overdueUtcDateBound()

  return useQuery({
    queryKey: dashboardKeys.funnelCounts(bound),
    queryFn: async (): Promise<FunnelCounts> => {
      const [activeCount, atRiskCount] = await Promise.all([
        countOf(negotiationCountQuery().eq('status', 'active')),
        countOf(
          negotiationCountQuery()
            .eq('status', 'active')
            .not('expected_close_date', 'is', null)
            .lte('expected_close_date', bound),
        ),
      ])

      return { activeCount, atRiskCount }
    },
  })
}

/* ── As duas leituras próprias deste módulo ────────────────────────────── */

/*
  As atividades como o bloco "Evolução dos Projetos" precisa delas — e por que
  `useActivities` não serve.

  UM CONSUMIDOR SÓ, DEPOIS QUE OS CARTÕES VIRARAM CONTAGEM: `progressMetrics`, que
  cruza as atividades por `project_id` para o crachá "N atividades abertas" de
  cada linha da lista de projetos. Os quatro cartões do topo saíam daqui e hoje
  saem de `useActivityCounts`.

  RECORTE ENXUTO DE COLUNAS, sem os quatro embeds de `useActivities`: nenhum
  bloco renderizado deste painel mostra nome de atividade, de responsável ou de
  projeto — só contagens, cruzadas por `project_id`. Trazer os embeds seria
  baixar quatro joins por linha, 500 linhas, para somar inteiros.

  ORDEM E TETO. `Atividade.list('-data_conclusao_real')` é como o original
  carrega. Aqui é o mesmo campo (`completed_at`), com o NULLS FIRST que o
  Postgres aplica por padrão em DESC — o que põe as atividades ABERTAS na frente.
  É deliberado: das três contagens por projeto, duas ("abertas" e "atrasadas")
  olham atividade em aberto, então se o teto cortar alguma coisa é melhor que
  corte atividade velha já concluída.

  ESTE É O TETO QUE SOBROU no painel executivo, e ele continua de pé: passadas
  500 atividades, os crachás por projeto contam menos do que existe. Agregação por
  projeto não é `count` com WHERE — precisa de `group by`, ou seja, de uma view
  nova, e isso é decisão do usuário. Está no relatório do módulo.

  A EXCLUÍDA NÃO DESCE MAIS: a consulta ganhou `deleted_at is null`, o mesmo
  critério que agora vale nas contagens (ver `aliveActivityCountQuery`). Ela vinha
  porque o cartão "Concluídas" do original precisava distinguir excluída de viva
  dentro da mesma consulta ("Incluir todas atividades (excluídas ou não) para
  métricas", DashboardExecutivo.jsx:96); esse critério deixou de existir no
  módulo. O único consumidor restante já descartava as excluídas em memória
  (`alive`, em `progressMetrics`), então nenhum número muda — o que muda é a
  excluída deixar de ocupar lugar dentro do teto de 500 linhas.
*/
const DASHBOARD_ACTIVITY_COLUMNS =
  'id, status, start_date, end_date, completed_at, deleted_at, project_id, collaborator_id, priority, total_minutes'

export function useDashboardActivities() {
  return useQuery({
    queryKey: dashboardKeys.activities(),
    queryFn: async (): Promise<DashboardActivity[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select(DASHBOARD_ACTIVITY_COLUMNS)
        .is('deleted_at', null)
        .order('completed_at', { ascending: false })
        .limit(LIST_LIMIT)

      if (error) throw error
      return data ?? []
    },
  })
}

/*
  O bloco "Contas em Atraso" do painel Geral (Dashboard.jsx:185-189, 325-360).

  LÊ `is_overdue` DA VIEW, e é o mesmo `true` que o botão "Em atraso" da tela de
  Recebíveis usa como filtro — a regra vive em `public.is_financial_overdue`
  (migration 0043/0046) e não é reescrita aqui. No original ela é
  `status !== 'Pago' && new Date(due_date) < new Date()`, copiada em seis lugares.

  O ORIGINAL BAIXA A CARTEIRA INTEIRA para achar cinco linhas; aqui o recorte é
  WHERE, e o índice `accounts_receivable_tenant_id_due_date_idx` já existe.

  O TETO DE 5 É DO ORIGINAL E FICA — é o tamanho do bloco de alerta, não uma
  medida. O que NÃO fica é o crachá do cabeçalho sair do tamanho dessa lista: lá
  ela é cortada em 5 (`.slice(0, 5)`, linha 188) ANTES de `.length` medir (linha
  333), então "Contas em Atraso" mostrava 5 com 40 parcelas vencidas — um alerta
  que esconde o tamanho do problema que está alertando. A contagem real vem de
  `useOverdueReceivablesCount`, logo abaixo.

  ORDEM: `created_at` decrescente, a mesma de `useReceivables`, para que as cinco
  linhas escolhidas sejam as mesmas que a tela de Recebíveis lista no topo.
*/
const OVERDUE_ALERT_LIMIT = 5

export function useOverdueReceivables() {
  return useQuery({
    queryKey: dashboardKeys.overdueReceivables(),
    queryFn: async (): Promise<OverdueReceivable[]> => {
      const { data, error } = await supabase
        .from('accounts_receivable_status')
        .select('id, due_date, value, client:clients!accounts_receivable_client_id_fkey(id, name)')
        .eq('is_overdue', true)
        .order('created_at', { ascending: false })
        .limit(OVERDUE_ALERT_LIMIT)

      if (error) throw error
      return (data ?? []) as unknown as OverdueReceivable[]
    },
  })
}

/*
  QUANTAS PARCELAS ESTÃO VENCIDAS DE VERDADE — o número do crachá "Contas em
  Atraso", que no original é o tamanho da lista cortada em 5.

  Mesmo WHERE da consulta de cima, `is_overdue` da view, com `head: true`: a
  contagem viaja no cabeçalho e nenhuma linha desce. Mesmo padrão de
  `useActivityCounts`. A lista continua com cinco linhas (e a tela mostra três,
  como no original); o que mudou é o número ao lado dela ser o real.
*/
export function useOverdueReceivablesCount() {
  return useQuery({
    queryKey: dashboardKeys.overdueReceivablesCount(),
    queryFn: async (): Promise<number> =>
      countOf(
        supabase
          .from('accounts_receivable_status')
          .select('id', { count: 'exact', head: true })
          .eq('is_overdue', true),
      ),
  })
}

/* ── Estado agregado dos hooks compostos ───────────────────────────────── */

type QueryState = { isLoading: boolean; isError: boolean; error: unknown }

function combine(queries: QueryState[]) {
  return {
    isLoading: queries.some((query) => query.isLoading),
    isError: queries.some((query) => query.isError),
    error: queries.find((query) => query.error)?.error ?? null,
  }
}

/* ── Painel 1: "Visão Geral" ───────────────────────────────────────────── */

/*
  O VALOR das parcelas vencidas — o "R$ 84,2 mil a receber" do ladrilho
  "Contas em atraso".

  A SOMA É DO BANCO: `accounts_receivable_overdue_totals` (migration 0143)
  agrega a própria `accounts_receivable_status` pelo mesmo `is_overdue` de
  `useOverdueReceivablesCount`, então o número e o valor do ladrilho falam do
  mesmo conjunto — sem o teto de 500 linhas que a soma no navegador tinha.

  NENHUMA LINHA = ZERO: a view agrupa por escritório e não devolve linha quando
  não há parcela vencida (ver o comentário da 0143).
*/
export function useOverdueReceivablesTotal() {
  return useQuery({
    queryKey: dashboardKeys.overdueReceivablesTotal(),
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from('accounts_receivable_overdue_totals')
        .select('overdue_count, overdue_total')
        .maybeSingle()

      if (error) throw error
      return Number(data?.overdue_total ?? 0)
    },
  })
}

/*
  Um hook para o painel inteiro — o redesenho aprovado em
  prototypes/paineis.html (tela #geral), que substituiu o "Dashboard Geral" do
  original.

  DE ONDE VEM CADA NÚMERO, e nenhum deles é conta nova onde já havia uma:

  - FAIXA DE ATENÇÃO
    - contas em atraso → `useOverdueReceivablesCount` (contagem exata no banco)
      e `useOverdueReceivablesTotal` (o valor, somado no banco pela view 0143).
    - projetos em risco → `useAtRiskProjectIds` cruzado com `activeFlowProjects`,
      exatamente o cartão "Em risco" do Painel Executivo sem filtro nenhum; o
      "de N ativos" é o tamanho de `activeFlowProjects`.
    - negociações paradas +30 dias → `velocityMetrics(...).stalled`, a mesma
      lista do Painel Comercial; o valor é a soma de `estimated_value` dela.
  - DINHEIRO DO PERÍODO → Recebido e Pago pela DATA DE PAGAMENTO
    (`paidBetween`, decisão do usuário em 2026-12-11, escrita em overview.ts);
    Previsto pelo vencimento (`overviewFinancial(...).forecastRevenue`). As listas são as
    das telas do financeiro (`receivableListQueryOptions`/
    `payableListQueryOptions`, sem teto). A base de comparação é
    `comparisonWindow`, ver a decisão escrita lá.
  - FLUXO DE CAIXA → uma lista de seis meses por lado, das pagas no período,
    repartida pelo mês do PAGAMENTO (`groupByPaymentMonth`): cada barra é o
    recorte `recebido.<mês>`/`pago.<mês>` que ela abre. Os seis meses terminam
    no mês em que o recorte termina.
  - COMERCIAL DO MÊS → `closedContractsIn` (contratos) e `closingMetrics`
    (conversão), as duas regras de sempre; o período anterior passa pelas mesmas
    regras via `closedContractsBetween`/`conversionBetween`.
  - PROJETOS POR ETAPA → `countProjectStages`. PRÓXIMAS ENTREGAS →
    `upcomingDeliveries`.

  CARREGAMENTO POR BLOCO: cada bloco tem o próprio `loading`, para que o
  esqueleto cubra só o que ainda não chegou — o fluxo de caixa depende de duas
  listas de seis meses e não precisa segurar a faixa de atenção.
*/
export function useOverviewDashboard(period: Period) {
  const comparison = comparisonWindow(period, new Date())
  const { from: previousFrom, to: previousTo } = comparison.previous
  const previousRange = useMemo(
    () => ({ from: previousFrom, to: previousTo }),
    [previousFrom, previousTo],
  )
  const { from: currentFullFrom, to: currentFullTo } = comparison.currentFull
  const currentFull = useMemo(
    () => ({ from: currentFullFrom, to: currentFullTo }),
    [currentFullFrom, currentFullTo],
  )

  /*
    AS LISTAS, SEM TETO: as mesmas opções de Recebíveis e Pagamentos com o
    recorte do padrão de filtro (`fetchAllPages`).

    - POR VENCIMENTO, só a receber: o recorte e a base de comparação inteira —
      é o Previsto.
    - POR PAGAMENTO, pagas, dos dois lados: o recorte, a base de comparação
      (`comparison.previous`, já cortada no mesmo dia no mês em andamento) e os
      seis meses do fluxo de caixa, que terminam no mês em que o recorte
      termina. É a MESMA consulta do recorte `recebido.<período>`/`pago.<período>`
      da janela (`useRecorteRows`: `dateBy: 'payment'`, `status: 'paid'`), então
      o número clicado e a lista que ele abre somam igual.
  */
  const months = cashFlowMonths(comparison.period)
  const chartRange = {
    from: monthBounds(months[0]).from,
    to: monthBounds(months[months.length - 1]).to,
  }
  const paidWindows = [comparison.currentFull, comparison.previous, chartRange]
  const receivableQueries = useQueries({
    queries: [
      ...[comparison.currentFull, comparison.previousFull].map((range) =>
        receivableListQueryOptions({ range, search: '', projectId: '' }),
      ),
      ...paidWindows.map((range) =>
        receivableListQueryOptions({ range, search: '', projectId: '', dateBy: 'payment', status: 'paid' }),
      ),
    ],
  })
  const payableQueries = useQueries({
    queries: paidWindows.map((range) =>
      payableListQueryOptions({
        range,
        search: '',
        projectId: '',
        recurringOnly: false,
        dateBy: 'payment',
        status: 'paid',
      }),
    ),
  })
  const [currentDue, previousDue, currentReceived, previousReceived, chartReceived] = receivableQueries
  const [currentPaid, previousPaid, chartPaid] = payableQueries

  const overdueCountQuery = useOverdueReceivablesCount()
  const overdueTotalQuery = useOverdueReceivablesTotal()
  const contractsQuery = useContracts()
  const negotiationsQuery = useNegotiations()
  const projectsQuery = useProjects()
  const tasksQuery = useTasks()
  const atRiskQuery = useAtRiskProjectIds()

  const contracts = useMemo(() => contractsQuery.data ?? [], [contractsQuery.data])
  const negotiations = useMemo(() => negotiationsQuery.data ?? [], [negotiationsQuery.data])
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])
  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data])

  /*
    SEM `useMemo` NOS BLOCOS DE DINHEIRO: a conta é uma passada por linha, mais
    barata que comparar as referências e muito mais simples de manter certa.
    A regra de cada número está em overview.ts (`isPaidBetween`).
  */
  const received = paidBetween(currentReceived.data ?? [], currentFull)
  const receivedBefore = paidBetween(previousReceived.data ?? [], previousRange)
  const paid = paidBetween(currentPaid.data ?? [], currentFull)
  const paidBefore = paidBetween(previousPaid.data ?? [], previousRange)

  const money = {
    received: { value: received, previous: receivedBefore },
    /* Previsto é o plano do RECORTE, por vencimento: no mês em andamento
       compara mês inteiro com mês inteiro — recortar o previsto até o dia 10
       mediria só o que vence nos primeiros dez dias, que não é o que o cartão
       diz. */
    forecast: {
      value: overviewFinancial(currentDue.data ?? [], []).forecastRevenue,
      previous: overviewFinancial(previousDue.data ?? [], []).forecastRevenue,
    },
    paid: { value: paid, previous: paidBefore },
    result: { value: received - paid, previous: receivedBefore - paidBefore },
  }

  const receivedByMonth = groupByPaymentMonth(chartReceived.data ?? [])
  const paidByMonth = groupByPaymentMonth(chartPaid.data ?? [])
  const cashFlow = cashFlowSeries(
    months.map((month) => {
      const key = monthKey(month)
      const bounds = monthBounds(month)
      return {
        period: month,
        received: paidBetween(receivedByMonth.get(key) ?? [], bounds),
        paid: paidBetween(paidByMonth.get(key) ?? [], bounds),
      }
    }),
  )

  const commercial = useMemo(() => {
    const closed = closedContractsIn(contracts, currentFull)
    const previousClosed = closedContractsBetween(contracts, previousRange)
    return {
      contractsCount: { value: closed.count, previous: previousClosed.count },
      contractsValue: { value: closed.value, previous: previousClosed.value },
      conversion: {
        value: closingMetrics(negotiations, currentFull).conversionRate,
        previous: conversionBetween(negotiations, previousRange),
      },
    }
  }, [contracts, negotiations, currentFull, previousRange])

  const activeProjects = useMemo(() => activeFlowProjects(projects), [projects])
  const atRiskCount = useMemo(() => {
    const ids = atRiskQuery.data ?? new Set<string>()
    return activeProjects.filter((project) => ids.has(project.id)).length
  }, [activeProjects, atRiskQuery.data])

  const stalled = useMemo(() => {
    const rows = velocityMetrics(negotiations, currentFull).stalled
    return {
      count: rows.length,
      value: rows.reduce((total, row) => total + (row.negotiation.estimated_value ?? 0), 0),
    }
  }, [negotiations, currentFull])

  const projectStages = useMemo(() => countProjectStages(projects), [projects])
  const deliveries = useMemo(() => upcomingDeliveries(tasks), [tasks])

  const all = [
    ...receivableQueries,
    ...payableQueries,
    overdueCountQuery,
    overdueTotalQuery,
    contractsQuery,
    negotiationsQuery,
    projectsQuery,
    tasksQuery,
    atRiskQuery,
  ]

  return {
    comparison,
    attention: {
      overdueCount: overdueCountQuery.data ?? 0,
      overdueValue: overdueTotalQuery.data ?? 0,
      atRiskCount,
      activeProjectsCount: activeProjects.length,
      stalledCount: stalled.count,
      stalledValue: stalled.value,
    },
    money,
    cashFlow,
    commercial,
    projectStages,
    upcomingDeliveries: deliveries.items,
    upcomingDeliveriesCount: deliveries.total,
    loading: {
      attention:
        overdueCountQuery.isLoading ||
        overdueTotalQuery.isLoading ||
        projectsQuery.isLoading ||
        atRiskQuery.isLoading ||
        negotiationsQuery.isLoading,
      money:
        currentDue.isLoading ||
        previousDue.isLoading ||
        currentReceived.isLoading ||
        previousReceived.isLoading ||
        currentPaid.isLoading ||
        previousPaid.isLoading,
      cashFlow: chartReceived.isLoading || chartPaid.isLoading,
      commercial: contractsQuery.isLoading || negotiationsQuery.isLoading,
      stages: projectsQuery.isLoading,
      deliveries: tasksQuery.isLoading,
    },
    ...combine(all),
  }
}

/* ── Painel 2: "Painel Executivo" ──────────────────────────────────────── */

/*
  Um hook para o painel inteiro — o redesenho aprovado em
  prototypes/paineis.html (tela #executivo).

  O QUE O MÊS ALCANÇA está no cabeçalho de executive.ts: projeto é estado atual,
  atividade é a fotografia no fim do período. Aqui isso vira duas janelas
  (`activityWindows`): a do mês escolhido e a de comparação, cada uma com as
  suas cinco contagens no banco.

  OS FILTROS DE PROJETO E COLABORADOR ALCANÇAM O PAINEL INTEIRO: o recorte de
  projeto é `scopeProjects`, aplicado uma vez e usado por todos os blocos; o de
  atividade entra no WHERE das contagens e no recorte da lista da capacidade.

  `useProjects` já traz o recorte "visível no fluxo"; `activeFlowProjects`
  aplica a segunda metade de `getActiveFlowProjects`. `useTasks` traz as
  tarefas, e `flowTasks` as reduz às dos projetos visíveis: elas alimentam o
  mapa de responsáveis do Fluxo e o motivo / "parado há" da tabela "Precisa de
  atenção" (`attentionRows`).

  `allProjects` SAI CRU para o seletor de projetos: filtrar por um projeto não
  pode esvaziar a lista de opções do próprio filtro.

  CARREGAMENTO POR BLOCO, como na Visão Geral: cada bloco tem o próprio
  `loading`, e o esqueleto cobre só o que ainda não chegou.
*/
export function useExecutiveDashboard(filters: ExecutiveFilters) {
  const windows = useMemo(() => activityWindows(filters.period), [filters.period])
  const scope = useMemo(
    () => ({ projectId: filters.projectId, collaboratorId: filters.collaboratorId }),
    [filters.projectId, filters.collaboratorId],
  )

  const projectsQuery = useProjects()
  const tasksQuery = useTasks()
  const progressQuery = useProjectProgress()
  const collaboratorsQuery = useCollaborators()
  const activitiesQuery = useDashboardActivities()
  const countsQuery = useActivityCounts(scope, windows.current)
  const previousCountsQuery = useActivityCounts(scope, windows.previous)
  const atRiskQuery = useAtRiskProjectIds()
  const awaitingClientQuery = useAwaitingClientProjectIds()

  const allProjects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])
  const allTasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data])
  const collaborators = useMemo(() => collaboratorsQuery.data ?? [], [collaboratorsQuery.data])
  const activities = useMemo(() => activitiesQuery.data ?? [], [activitiesQuery.data])
  const progressByProject = useMemo(
    () => progressQuery.data ?? new Map(),
    [progressQuery.data],
  )
  const atRiskIds = useMemo(() => atRiskQuery.data ?? new Set<string>(), [atRiskQuery.data])
  const awaitingClientIds = useMemo(
    () => awaitingClientQuery.data ?? new Set<string>(),
    [awaitingClientQuery.data],
  )

  const activeProjects = useMemo(() => activeFlowProjects(allProjects), [allProjects])
  const tasks = useMemo(() => flowTasks(allTasks, allProjects), [allTasks, allProjects])
  const responsibleByProject = useMemo(
    () => projectResponsibleMap(tasks, allProjects),
    [tasks, allProjects],
  )

  /* O recorte da barra de filtros, uma vez, para todos os blocos de projeto. */
  const projects = useMemo(
    () => scopeProjects(activeProjects, responsibleByProject, filters),
    [activeProjects, responsibleByProject, filters],
  )

  /* Zerado enquanto a contagem não chega; a tela cobre com esqueleto. */
  const activity = useMemo(
    () => activityMetrics(countsQuery.data ?? EMPTY_ACTIVITY_COUNTS),
    [countsQuery.data],
  )
  const previousActivity = useMemo(
    () => activityMetrics(previousCountsQuery.data ?? EMPTY_ACTIVITY_COUNTS),
    [previousCountsQuery.data],
  )

  /*
    AS FASES SÃO AS ETAPAS DO QUADRO desde a migration 0094 — com o rótulo que o
    escritório deu a cada uma. "Finalizado" fica de fora porque projeto
    finalizado não é projeto ativo; as ocultas entram, porque o projeto continua
    nelas.
  */
  const kanbanBoard = useKanbanBoard('project_flow')

  const phaseOptions = useMemo(() => {
    const columns = kanbanBoard.data?.columns ?? []
    if (columns.length === 0) {
      return EXECUTIVE_PHASES_FALLBACK.map((key) => ({
        key,
        label: (PROJECT_PHASE as Record<string, string>)[key] ?? key,
      }))
    }
    return columns
      .filter((column) => column.key !== 'finished')
      .sort((a, b) => a.display_order - b.display_order)
      .map((column) => ({ key: column.key as PhaseKey, label: column.label }))
  }, [kanbanBoard.data])

  const operational = useMemo(
    () =>
      operationalMetrics(projects, progressByProject, atRiskIds, awaitingClientIds, phaseOptions),
    [projects, progressByProject, atRiskIds, awaitingClientIds, phaseOptions],
  )
  const phases = useMemo(() => phaseBars(operational.byPhase), [operational.byPhase])

  const attention = useMemo(
    () =>
      attentionRows(projects, { atRiskIds, progressByProject, tasks, responsibleByProject }),
    [projects, atRiskIds, progressByProject, tasks, responsibleByProject],
  )

  /* As atividades no recorte da barra — o mesmo WHERE de `scopedActivityCount`,
     em memória, para a capacidade e a gaveta de "Atividades atrasadas". */
  const scopedActivities = useMemo(
    () =>
      activities.filter(
        (activity) =>
          (!scope.projectId || activity.project_id === scope.projectId) &&
          (!scope.collaboratorId || activity.collaborator_id === scope.collaboratorId),
      ),
    [activities, scope],
  )

  const team = useMemo(
    () => teamMetrics(collaborators, projects, responsibleByProject),
    [collaborators, projects, responsibleByProject],
  )
  const capacity = useMemo(() => {
    const operationalPeople = collaborators.filter(
      (collaborator) =>
        collaborator.status === 'active' &&
        OPERATIONAL_ROLES.includes(collaborator.role) &&
        (!scope.collaboratorId || collaborator.id === scope.collaboratorId),
    )
    return teamCapacity(operationalPeople, team.byCollaborator, scopedActivities, windows.current)
  }, [collaborators, team.byCollaborator, scopedActivities, windows, scope.collaboratorId])

  /* A gaveta do ladrilho "Atividades atrasadas": os projetos do recorte com
     alguma atividade atrasada no fim do período. */
  const lateActivityProjects = useMemo(() => {
    const ids = new Set(
      scopedActivities
        .filter((activity) => activity.project_id && lateAt(activity, windows.current))
        .map((activity) => activity.project_id as string),
    )
    return projects.filter((project) => ids.has(project.id))
  }, [scopedActivities, windows, projects])

  const progress = useMemo(
    () => progressMetrics(projects, progressByProject, responsibleByProject, activities),
    [projects, progressByProject, responsibleByProject, activities],
  )

  return {
    windows,
    projects,
    allProjects: activeProjects,
    atRiskIds,
    awaitingClientIds,
    progressByProject,
    responsibleByProject,
    collaborators,
    activity,
    previousActivity,
    operational,
    phases,
    attention,
    capacity,
    lateActivityProjects,
    progress,
    loading: {
      filters: projectsQuery.isLoading || collaboratorsQuery.isLoading,
      alerts:
        projectsQuery.isLoading ||
        progressQuery.isLoading ||
        atRiskQuery.isLoading ||
        awaitingClientQuery.isLoading ||
        tasksQuery.isLoading ||
        countsQuery.isLoading,
      attention:
        projectsQuery.isLoading ||
        tasksQuery.isLoading ||
        progressQuery.isLoading ||
        atRiskQuery.isLoading,
      capacity:
        projectsQuery.isLoading ||
        tasksQuery.isLoading ||
        collaboratorsQuery.isLoading ||
        activitiesQuery.isLoading,
      phases: projectsQuery.isLoading || tasksQuery.isLoading,
      progress: projectsQuery.isLoading || tasksQuery.isLoading || progressQuery.isLoading,
      productivity: countsQuery.isLoading || previousCountsQuery.isLoading,
    },
    ...combine([
      projectsQuery,
      tasksQuery,
      progressQuery,
      collaboratorsQuery,
      activitiesQuery,
      countsQuery,
      previousCountsQuery,
      atRiskQuery,
      awaitingClientQuery,
    ]),
  }
}

/* ── Painel 3: "Painel Comercial" ──────────────────────────────────────── */

/*
  O HISTÓRICO DO FUNIL que o bloco "Funil agora" lê — `negotiation_stage_history`
  (migration 0141), em três leituras encadeadas numa consulta só:

  1. o primeiro evento OBSERVADO (`is_backfill = false`): até onde o histórico
     cobre o passado — ver `historyCovers` (commercial.ts);
  2. as linhas dos últimos 12 meses, só as colunas da conversão. Servem à
     conversão etapa → etapa e dizem quem mudou depois de "30 dias atrás";
  3. para essas (e só se a data estiver coberta), as linhas até "30 dias atrás",
     com valor e previsão — a foto de cada uma naquele instante.

  VOLUME. A janela de 12 meses é a leitura grande: uma linha por evento de funil
  (entrada, troca de etapa, ganho/perda, valor ou previsão revistos). No ritmo
  registrado em list.ts (~300 negociações/ano) e uns seis eventos cada, é da
  ordem de 2 mil linhas de seis colunas curtas por ano. Desce paginada de 1000
  em 1000 (o `max_rows` do PostgREST), em ordem estável pela chave natural
  (`negotiation_id`, `changed_at`) — sem teto silencioso.

  AS DATAS ENTRAM NA CHAVE pelo dia local: a aba aberta na virada do dia pede de
  novo, como `dashboardKeys.funnelCounts`.
*/
const HISTORY_PAGE = 1000
const HISTORY_IN_CHUNK = 100

export function useFunnelHistory(today: string) {
  return useQuery({
    queryKey: [...dashboardKeys.all, 'funnel-history', today] as const,
    queryFn: async () => {
      const now = new Date()
      const at = funnelCompareInstant(now)
      const windowStart = subMonths(now, 12)

      const first = await supabase
        .from('negotiation_stage_history')
        .select('changed_at')
        .eq('is_backfill', false)
        .order('changed_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (first.error) throw first.error
      const firstObservedAt = first.data?.changed_at ?? null

      const events: StageEvent[] = []
      for (let from = 0; ; from += HISTORY_PAGE) {
        const { data, error } = await supabase
          .from('negotiation_stage_history')
          .select('negotiation_id, changed_at, funnel_stage, status, previous_funnel_stage, previous_status')
          .gte('changed_at', windowStart.toISOString())
          .order('changed_at', { ascending: true })
          .order('negotiation_id', { ascending: true })
          .range(from, from + HISTORY_PAGE - 1)
        if (error) throw error
        events.push(...(data ?? []))
        if ((data ?? []).length < HISTORY_PAGE) break
      }

      const moved = movedSince(events, at)
      const snapshots: StageSnapshot[] = []
      if (historyCovers(firstObservedAt, at)) {
        for (let i = 0; i < moved.length; i += HISTORY_IN_CHUNK) {
          const { data, error } = await supabase
            .from('negotiation_stage_history')
            .select('negotiation_id, changed_at, status, estimated_value, expected_close_date')
            .in('negotiation_id', moved.slice(i, i + HISTORY_IN_CHUNK))
            .lte('changed_at', at.toISOString())
          if (error) throw error
          snapshots.push(...(data ?? []))
        }
      }

      return { at, firstObservedAt, events, moved, snapshots }
    },
  })
}

/*
  Um hook para o painel inteiro — o redesenho aprovado em
  prototypes/paineis.html (tela #comercial). As contas novas estão em
  commercial.ts, cada uma com a decisão escrita ao lado.

  DE ONDE VEM CADA NÚMERO:

  - FUNIL AGORA (não segue o mês)
    - ativas e em risco → `useFunnelCounts` (contagem exata no banco); valor e
      ticket → `funnelMetrics` sobre `useNegotiations`, a mesma lista da tela de
      Negociações (com o teto de 500 registrado lá).
    - "vs 30 dias atrás" → `funnelStateAt` sobre `useFunnelHistory`; `null`
      (sem base) enquanto o histórico não cobre a data.
    - funil por etapa → `funnelStageTotals`; "% avançam" → `stageConversion`.
    - paradas +30 dias → `velocityMetrics(...).stalled`, a mesma lista que a
      Visão Geral conta, na ordem do protótipo (`sortStalled`).
  - RESULTADO DO MÊS (segue o seletor) → `resultBetween` sobre as janelas de
    `comparisonWindow`; "Ganho x perdido" → `wonLostSeries`.

  Os números abrem os recortes de negociações (pipeline/recortes.ts), que
  releem a mesma `useNegotiations` com a mesma régua de cada conta.
*/
const FUNNEL_STAGES = Object.keys(FUNNEL_STAGE) as FunnelStage[]

export function useCommercialDashboard(period: Period) {
  const comparison = comparisonWindow(period, new Date())
  const negotiationsQuery = useNegotiations()
  const funnelCountsQuery = useFunnelCounts()
  const historyQuery = useFunnelHistory(todayLocalDate())

  const negotiations = useMemo(() => negotiationsQuery.data ?? [], [negotiationsQuery.data])

  const funnel = useMemo(
    () => funnelMetrics(negotiations, funnelCountsQuery.data ?? EMPTY_FUNNEL_COUNTS),
    [negotiations, funnelCountsQuery.data],
  )

  const previousFunnel = useMemo(() => {
    const history = historyQuery.data
    if (!history) return null
    return funnelStateAt({
      at: history.at,
      firstObservedAt: history.firstObservedAt,
      activeNow: negotiations.filter((negotiation) => negotiation.status === 'active'),
      moved: history.moved,
      snapshots: history.snapshots,
    })
  }, [historyQuery.data, negotiations])

  const stages = useMemo(() => funnelStageTotals(negotiations), [negotiations])
  const conversion = useMemo(
    () => stageConversion(historyQuery.data?.events ?? [], FUNNEL_STAGES),
    [historyQuery.data],
  )
  const { from: fullFrom, to: fullTo } = comparison.currentFull
  /* As paradas +30 dias são do "Funil agora": `stalled` olha `updated_at`
     contra hoje e não depende do recorte que vai junto. */
  const stalled = useMemo(
    () => sortStalled(velocityMetrics(negotiations, { from: fullFrom, to: fullTo }).stalled),
    [negotiations, fullFrom, fullTo],
  )

  const { from: currentFrom, to: currentTo } = comparison.current
  const { from: previousFrom, to: previousTo } = comparison.previous
  const result = useMemo(
    () => resultBetween(negotiations, { from: currentFrom, to: currentTo }),
    [negotiations, currentFrom, currentTo],
  )
  const previousResult = useMemo(
    () => resultBetween(negotiations, { from: previousFrom, to: previousTo }),
    [negotiations, previousFrom, previousTo],
  )
  const { year: endYear, month: endMonth } = comparison.period
  const wonLost = useMemo(
    () => wonLostSeries(negotiations, { year: endYear, month: endMonth }),
    [negotiations, endYear, endMonth],
  )

  return {
    comparison,
    funnel,
    previousFunnel,
    stages,
    conversion,
    stalled,
    result,
    previousResult,
    wonLost,
    loading: {
      funnel: negotiationsQuery.isLoading || funnelCountsQuery.isLoading || historyQuery.isLoading,
      stages: negotiationsQuery.isLoading || historyQuery.isLoading,
      negotiations: negotiationsQuery.isLoading,
    },
    ...combine([negotiationsQuery, funnelCountsQuery, historyQuery]),
  }
}

/* ── Roteamento de entrada (Home.jsx) ──────────────────────────────────── */

/*
  Para onde a rota de entrada manda quem acabou de logar.

  O ORIGINAL BAIXA A LISTA INTEIRA DE COLABORADORES para achar um por e-mail
  (`Collaborator.list()` seguido de `.find(c => c.email === user.email)`,
  Home.jsx:17-18). Aqui é `useCurrentCollaborator`, que já está em cache desde o
  AppLayout, busca por `user_id` e não por texto de e-mail — o mesmo padrão que o
  módulo 3 removeu do formulário público e o módulo 8 do botão de link.

  A regra em si está em `homeTargetFor` (list.ts), que compõe a escolha por ÁREA
  do Home com o redirecionamento por FUNÇÃO de `redirectTargetFor`, em vez de
  reescrever qualquer um dos dois.

  QUEM NÃO TEM COLABORADOR ATIVO NÃO É PROBLEMA DAQUI: o AppLayout já trata
  sessão sem cadastro, cadastro pendente e colaborador afastado. Este hook devolve
  o destino de quem tem cadastro; enquanto o cadastro não chegou, `isLoading`.
*/
export function useHomeDashboardTarget(): {
  target: HomeTarget
  isLoading: boolean
  isError: boolean
} {
  const collaboratorQuery = useCurrentCollaborator()
  const collaborator = collaboratorQuery.data ?? null

  const target = useMemo(
    () => homeTargetFor(collaborator?.role, collaborator?.area),
    [collaborator?.role, collaborator?.area],
  )

  return {
    target,
    isLoading: collaboratorQuery.isLoading,
    isError: Boolean(collaboratorQuery.error),
  }
}

/* ── Recortes de projetos e de contratos (janela de detalhe) ───────────── */

/*
  O formato que a janela pede (`WindowQuery`): carregando, erro, os dados e o
  "Tentar de novo". Os recortes abaixo cruzam várias leituras, então o
  "Tentar de novo" pede de novo as que estão na tela.
*/
type RecorteQuery<T> = {
  isLoading: boolean
  isError: boolean
  data: T | undefined
  refetch: () => unknown
}

export type ProjetosRecorteData = {
  rows: ProjectRowSummary[]
  projectName: string | null
  collaboratorName: string | null
}

function summaryOf(
  project: ProjectRow,
  progressPercent: number,
  responsible: { id: string; name: string } | null,
): ProjectRowSummary {
  return {
    id: project.id,
    name: project.name,
    status: project.status,
    current_phase: project.current_phase,
    client_id: project.client_id,
    client: project.client,
    operational_responsible: responsible,
    progress_percent: progressPercent,
  }
}

/*
  OS RECORTES DO PAINEL EXECUTIVO (e o "Projetos em risco" da Visão Geral, que
  é o "Em risco" dele sem filtro): o MESMO `useExecutiveDashboard`, com os
  filtros que vieram no id, e a MESMA função que o cartão usou para contar
  (executive-projects.ts). Vindo do painel, tudo já está no cache.

  O período só pesa em "Atividades atrasadas" (a fotografia no fim dele); nos
  outros, projeto é estado atual e o período fica no padrão do painel.

  Responsável é o do Fluxo do Projeto, o mesmo das tabelas do painel.
*/
export function useExecutiveProjectsRecorte(
  def: Exclude<ProjetosRecorte, { k: 'etapa' }>,
): RecorteQuery<ProjetosRecorteData> {
  const queryClient = useQueryClient()
  const today = todayLocal()
  const periodKey = def.k === 'atividades' ? JSON.stringify(def.period) : today
  const filters = useMemo(
    () => ({
      period: def.k === 'atividades' ? (JSON.parse(periodKey) as Period) : presetToPeriod('este-mes', today),
      projectId: def.scopeProjectId,
      collaboratorId: def.collaboratorId,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [periodKey, def.scopeProjectId, def.collaboratorId],
  )
  const dash = useExecutiveDashboard(filters)

  const projects = (() => {
    switch (def.k) {
      case 'risco':
        return atRiskProjects(dash.projects, dash.atRiskIds)
      case 'bloqueados':
        return blockedProjects(dash.projects, dash.progressByProject)
      case 'aguardando':
        return awaitingClientProjects(dash.projects, dash.awaitingClientIds)
      case 'sem-responsavel':
        return unassignedProjects(dash.projects, dash.responsibleByProject)
      case 'fluxo':
        return dash.projects.filter(
          (project) => dash.responsibleByProject.get(project.id)?.id === def.collaboratorId,
        )
      case 'atividades':
        return dash.lateActivityProjects
      case 'fase':
        return projectsInPhase(dash.projects, def.phase as never)
      case 'progresso':
        if (def.band === 'abaixo30') return projectsBelow(dash.progress.sorted, 30)
        if (def.band === 'acima80') return projectsAbove(dash.progress.sorted, 80)
        return dash.progress.sorted.map((row) => row.project)
    }
  })()

  const rows = projects.map((project) =>
    summaryOf(
      project,
      dash.progressByProject.get(project.id)?.progress_percent ?? 0,
      dash.responsibleByProject.get(project.id) ?? null,
    ),
  )

  return {
    isLoading: dash.isLoading,
    isError: dash.isError,
    data: dash.isLoading
      ? undefined
      : {
          rows,
          projectName: dash.allProjects.find((p) => p.id === def.scopeProjectId)?.name ?? null,
          collaboratorName: dash.collaborators.find((c) => c.id === def.collaboratorId)?.name ?? null,
        },
    refetch: () => queryClient.refetchQueries({ type: 'active' }),
  }
}

/*
  "PROJETOS POR ETAPA" da Visão Geral: a lista de `useProjects` (todos os
  projetos visíveis no fluxo, não só os ativos — como o bloco conta) cortada
  pela escada de `projectStageOf`, em ordem de nome. Progresso da view
  `project_progress`; responsável operacional do cadastro.
*/
export function useStageProjectsRecorte(stage: ProjectStageKey): RecorteQuery<ProjetosRecorteData> {
  const queryClient = useQueryClient()
  const projectsQuery = useProjects()
  const progressQuery = useProjectProgress()
  const isLoading = projectsQuery.isLoading || progressQuery.isLoading
  const data = useMemo(() => {
    if (!projectsQuery.data) return undefined
    const progress = progressQuery.data ?? new Map()
    const rows = projectsQuery.data
      .filter((project) => projectStageOf(project) === stage)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((project) =>
        summaryOf(project, progress.get(project.id)?.progress_percent ?? 0, project.operational_responsible),
      )
    return { rows, projectName: null, collaboratorName: null }
  }, [projectsQuery.data, progressQuery.data, stage])

  return {
    isLoading,
    isError: projectsQuery.isError || progressQuery.isError,
    data: isLoading ? undefined : data,
    refetch: () => queryClient.refetchQueries({ type: 'active' }),
  }
}

/*
  "CONTRATOS FECHADOS" / "VALOR FECHADO" da Visão Geral: aprovados com
  assinatura no período — `contractClosedIn`, a regra de
  `closedContractsBetween`. A janela do período é a mesma do bloco (o mês
  inteiro num recorte de mês). Assinatura mais recente primeiro.
*/
export function useClosedContractsRecorte(def: ContratosRecorte): RecorteQuery<ContractRow[]> {
  const contractsQuery = useContracts()
  const today = todayLocal()
  const range = rangeOf(def.period, today)
  const from = range?.from ?? ''
  const to = range?.to ?? ''
  const data = useMemo(() => {
    if (!contractsQuery.data || !from) return undefined
    return contractsQuery.data
      .filter((contract) => contractClosedIn(contract, { from, to }))
      .sort((a, b) => (b.signature_date ?? '').localeCompare(a.signature_date ?? ''))
  }, [contractsQuery.data, from, to])
  return {
    isLoading: contractsQuery.isLoading,
    isError: contractsQuery.isError || (!contractsQuery.isLoading && !from),
    data,
    refetch: () => contractsQuery.refetch(),
  }
}
