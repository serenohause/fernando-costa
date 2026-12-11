import type { PhaseKey } from '@/lib/enums'
import type { ProjectProgress, ProjectRow } from '@/features/projects/types'
import { isProjectBlocked } from './list'
import type { ProjectProgressRow } from './types'

/*
  Os RECORTES DE PROJETO que só o Painel Executivo usa: os seis conjuntos que os
  cartões clicáveis e as barras do gráfico abrem na janela de detalhe
  (`recorte:projetos.*`, useExecutiveProjectsRecorte em hooks.ts).

  POR QUE AQUI E NÃO EM list.ts: as contas dos três painéis moram lá, e é lá que
  elas continuam. O que está neste arquivo não é conta de cartão — é o
  SUBCONJUNTO que cada cartão já contado abre quando alguém clica nele, algo que
  só existe na tela e que o original resolve com um filtro solto dentro do
  `onClick` (DashboardExecutivo.jsx:598-680 e 1049-1079). Filtro dentro do JSX
  não é testável nem reusável; aqui cada um tem nome e uma linha do original ao
  lado. Mesmo precedente de pipeline/filters.ts e projects/project-phase.ts.

  NENHUMA DESTAS FUNÇÕES É A FONTE DE UM NÚMERO DE CARTÃO. Os números vêm de
  `operationalMetrics` e `progressMetrics` (list.ts), e "Em Risco" sai do conjunto
  de ids que o banco devolve (`useAtRiskProjectIds`) — o mesmo que abre a gaveta.
*/

/*
  "Aguardando Cliente" (DashboardExecutivo.jsx:621).

  SAI DO MESMO CONJUNTO QUE O CARTÃO CONTA, como "Em Risco" — o cartão lia a FASE
  `awaiting_client` e ficava em zero, porque nenhum gesto da tela leva um projeto
  a essa fase; o que a equipe marca é o STATUS OPERACIONAL da tarefa. O conjunto
  vem do banco em `useAwaitingClientProjectIds`, e é lá que está o porquê
  inteiro.
*/
export function awaitingClientProjects(
  projects: ProjectRow[],
  awaitingClientIds: Set<string>,
): ProjectRow[] {
  return projects.filter((project) => awaitingClientIds.has(project.id))
}

/* Uma barra do gráfico "Distribuição por Fase" (DashboardExecutivo.jsx:697). */
export function projectsInPhase(projects: ProjectRow[], phase: PhaseKey): ProjectRow[] {
  return projects.filter((project) => project.current_phase === phase)
}

/*
  "Em Risco": projeto com ALGUMA tarefa atrasada — `isProjectAtRisk` de
  components/utils/flowProjectsQuery.jsx, o arquivo que o original declara como
  fonte única de verdade do Fluxo.

  A RÉGUA É `isTaskOverdue` (projects/list.ts), a mesma do crachá vermelho do
  kanban, com a leitura UTC que o módulo 5 já tem no ar — ou seja, em Goiânia a
  tarefa que vence hoje conta como atrasada desde as 21h de ontem. O comentário
  daquela função explica por que ela não foi corrigida, e este painel não corrige
  por conta própria: o cartão passaria a discordar do quadro.

  A LISTA E O CARTÃO SAEM DO MESMO LUGAR: o conjunto de ids vem do banco
  (`useAtRiskProjectIds`, com a régua acima traduzida para WHERE) e serve tanto
  para contar quanto para abrir a gaveta. Antes o cartão contava no banco e a
  gaveta peneirava as até 500 tarefas baixadas, o que fazia os dois discordarem
  passado esse teto.
*/
export function atRiskProjects(projects: ProjectRow[], atRiskIds: Set<string>): ProjectRow[] {
  return projects.filter((project) => atRiskIds.has(project.id))
}

/* "Bloqueados": checklist obrigatório incompleto, lido da view `project_progress`
   — ver `isProjectBlocked` em list.ts. */
export function blockedProjects(
  projects: ProjectRow[],
  progressByProject: Map<string, ProjectProgress>,
): ProjectRow[] {
  return projects.filter((project) => isProjectBlocked(progressByProject.get(project.id)))
}

/*
  "Projetos < 30%" e "Projetos > 80%" (DashboardExecutivo.jsx:1053 e 1069).

  SOBRE AS LINHAS JÁ CALCULADAS de `progressMetrics`, e não sobre a lista de
  projetos de novo: é o mesmo `progressPercent` que os dois cartões contam, então
  a gaveta nunca abre com um número diferente do que o cartão mostra.
*/
export function projectsBelow(rows: ProjectProgressRow[], percent: number): ProjectRow[] {
  return rows.filter((row) => row.progressPercent < percent).map((row) => row.project)
}

export function projectsAbove(rows: ProjectProgressRow[], percent: number): ProjectRow[] {
  return rows.filter((row) => row.progressPercent > percent).map((row) => row.project)
}
