import { privateName } from '@/lib/privacy'
import { useMemo, type ReactNode } from 'react'
import { z } from 'zod'
import { Award, Calendar, Clock, Target, TrendingUp } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase, joinCount } from '@/components/shared/CountLine'
import DataTable, { type Column } from '@/components/shared/DataTable'
import { TipLabel, type DicaId } from '@/components/shared/info-tip'
import ErrorState from '@/components/shared/ErrorState'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  PeriodPicker,
  SearchInput,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMenuPermissions } from '@/features/auth/hooks'
import { ClickableStat, EntityLink, useOpenDetail } from '@/components/shared/detail-window'
import { periodToken } from '@/lib/recorte-period'
import { useCollaborators } from '@/features/team/hooks'
import { useProjects } from '@/features/projects/hooks'
import { PRIORITY_LEVEL, labelOf, type PriorityLevel } from '@/lib/enums'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { presetToPeriod, rangeOf, todayLocal } from '@/lib/period'
import {
  groupByProject,
  rankByCollaborator,
  reportMetrics,
  wasLate,
  type CollaboratorRanking,
  type ProjectProductivity,
} from '../productivity'
import {
  useCompletedActivities,
  useCompletedActivitiesCount,
  type ProductivityFilters,
} from '../hooks'
import { PRIORITY_REPORT_BADGE, PROJECT_BADGE } from './priority-styles'
import type { ActivityRow } from '../types'

/*
  Porta de projeto-original/src/pages/RelatorioProdutividade.jsx.

  O cabeçalho, o cartão de filtros com a grade de cinco colunas, os quatro
  cartões de métrica, as três abas (Ranking Colaboradores, Por Projeto,
  Detalhamento) e as colunas de cada uma são os do original, na mesma ordem.
  Esta página não tem item na barra lateral no original — chega-se a ela pela
  URL, e continua assim.

  AUTORIZAÇÃO. O original barra com `if (!isAdmin)` e a tela "Acesso restrito a
  gestores" (linhas 287-296). Aquele `isAdmin` é
  `user.role === 'admin' || collaborator.role === 'Diretor' ||
   collaborator.area === 'Coordenação' || collaborator.role === 'Coordenação'`,
  e os dois últimos termos são código morto: 'Coordenação' não existe nem entre
  as áreas nem entre as funções de `Collaborator`. No ar, entra o Diretor.

  Aqui o critério é `can_edit_menu('activities')`, que é o mesmo conjunto de
  pessoas a quem a policy da migration 0038 entrega as atividades do escritório
  inteiro — sem isso o relatório sairia com o recorte de uma pessoa só e pareceria
  simplesmente errado. Diretor entra pelo atalho da 0019, como no original, e
  Coordenador e Administrativo passam a entrar também, que é o que o original
  tentava fazer com o termo morto.

  DUAS DIFERENÇAS NO DADO, as duas registradas no relatório do módulo:

  1. Atividade EXCLUÍDA não entra. O original a inclui de propósito (linha 59) e
     a marca com um crachá "Excluída" na aba de detalhamento — por isso o crachá
     também não está aqui. A decisão de filtrar `deleted_at` em toda listagem é
     do módulo; nenhuma atividade excluída do escritório de teste é concluída,
     então o número em tela não muda hoje.
  2. "Atrasada" passa a ser conclusão depois do FIM do dia do prazo, e não depois
     da meia-noite em UTC — ver o comentário de `wasLate` em productivity.ts.

  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu o cartão "Filtros"
  (select de período Hoje/Esta semana/Este mês/Todas/Customizado com De/Até e
  três selects):

  - Busca no título da atividade; período por DATA DE CONCLUSÃO, padrão "Este
    mês", sem os "Próximos" (conclusão é passado), com "Todo o período" no
    lugar de "Todas" e "Personalizado" no de "Customizado"; "Esta semana" não
    existe nos presets aprovados — "Últimos 7 dias" é o vizinho. Filtros:
    Colaborador, Projeto, Prioridade. Tudo na URL.
  - Tudo roda no BANCO (`useCompletedActivities`), e os cartões e as três abas
    (Ranking, Por Projeto, Detalhamento) saem do mesmo recorte, como antes.
*/
const PRIORITY_PARAMS = ['urgent', 'high', 'medium', 'low'] as const

const FILTER_SCHEMA = z.object({
  q: z.string(),
  colaborador: z.guid(),
  projeto: z.guid(),
  prioridade: z.enum(PRIORITY_PARAMS),
})

const FILTER_DEFAULTS = { q: '', colaborador: '', projeto: '', prioridade: '' }

const PERIOD_OPTIONS = { future: false, all: true }

export default function RelatorioProdutividade() {
  const { canEdit, isLoading: permissionsLoading } = useMenuPermissions('activities')
  const { canView: canViewProjects } = useMenuPermissions('projects')
  const openDetail = useOpenDetail()

  const today = todayLocal()
  const periodDefault = useMemo(() => presetToPeriod('este-mes', today), [today])
  const periodConfig = useMemo(() => ({ default: periodDefault, options: PERIOD_OPTIONS }), [periodDefault])
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, periodConfig)
  const period = filter.period ?? periodDefault

  const reportFilters = useMemo<ProductivityFilters>(
    () => ({
      range: rangeOf(period, today),
      search: filter.values.q.trim(),
      collaboratorId: filter.values.colaborador,
      projectId: filter.values.projeto,
      priority: filter.values.prioridade as PriorityLevel | '',
    }),
    [period, today, filter.values.q, filter.values.colaborador, filter.values.projeto, filter.values.prioridade],
  )

  const activitiesQuery = useCompletedActivities(reportFilters)
  const collaboratorsQuery = useCollaborators()
  const projectsQuery = useProjects()

  const filtered = useMemo(() => activitiesQuery.data ?? [], [activitiesQuery.data])

  /*
    A LINHA DE CONTAGEM (prototypes/contagens.html): conta, não soma — os
    cartões logo abaixo já dizem horas e totais. Busca e Filtros estreitam
    ("12 de 64 …"); o período não: M é o mesmo mês, contado no banco.
  */
  const narrowed = Boolean(
    reportFilters.search || reportFilters.collaboratorId || reportFilters.projectId || reportFilters.priority,
  )
  const totalQuery = useCompletedActivitiesCount(reportFilters.range, narrowed && canEdit)
  const people = useMemo(
    () => new Set(filtered.map((activity) => activity.collaborator_id).filter(Boolean)).size,
    [filtered],
  )
  const countState = {
    loading: activitiesQuery.isLoading || (narrowed && totalQuery.isLoading),
    error: activitiesQuery.isError || (narrowed && totalQuery.isError),
    line: narrowed
      ? countPhrase(filtered.length, totalQuery.data, ['atividade concluída', 'atividades concluídas'])
      : joinCount(
          countPhrase(filtered.length, null, ['atividade concluída', 'atividades concluídas']),
          countPhrase(people, null, ['pessoa', 'pessoas']),
        ),
  }

  const collaboratorOptions = (collaboratorsQuery.data ?? []).map((c) => ({ value: c.id, label: c.name }))
  const projectOptions = (projectsQuery.data ?? []).map((p) => ({ value: p.id, label: privateName('project', p.id, p.name) }))
  const priorityOptions = PRIORITY_PARAMS.map((value) => ({ value, label: PRIORITY_LEVEL[value] }))
  const collaboratorName = collaboratorOptions.find((o) => o.value === filter.values.colaborador)?.label ?? ''
  const projectName = projectOptions.find((o) => o.value === filter.values.projeto)?.label ?? ''
  const priorityName = filter.values.prioridade
    ? labelOf(PRIORITY_LEVEL, filter.values.prioridade as PriorityLevel)
    : ''

  const clearPopoverFilters = () => filter.set({ colaborador: '', projeto: '', prioridade: '' })

  const filterFields: FilterField[] = [
    {
      type: 'select',
      key: 'colaborador',
      label: 'Colaborador',
      all: 'Todos colaboradores',
      options: collaboratorOptions,
      value: filter.values.colaborador,
      onChange: (colaborador) => filter.set({ colaborador }),
    },
    {
      type: 'combo',
      key: 'projeto',
      label: 'Projeto',
      all: 'Todos projetos',
      options: projectOptions,
      value: filter.values.projeto,
      onChange: (projeto) => filter.set({ projeto }),
      emptyText: 'Nenhum projeto com esse nome',
    },
    {
      type: 'select',
      key: 'prioridade',
      label: 'Prioridade',
      all: 'Todas prioridades',
      options: priorityOptions,
      value: filter.values.prioridade,
      onChange: (prioridade) => filter.set({ prioridade }),
    },
  ]

  const activeFilters: ActiveFilter[] = [
    ...(filter.values.colaborador
      ? [
          {
            key: 'colaborador',
            label: 'Colaborador',
            value: collaboratorName,
            onRemove: () => filter.set({ colaborador: '' }),
          },
        ]
      : []),
    ...(filter.values.projeto
      ? [{ key: 'projeto', label: 'Projeto', value: projectName, onRemove: () => filter.set({ projeto: '' }) }]
      : []),
    ...(filter.values.prioridade
      ? [
          {
            key: 'prioridade',
            label: 'Prioridade',
            value: priorityName,
            onRemove: () => filter.set({ prioridade: '' }),
          },
        ]
      : []),
  ]

  const metrics = useMemo(() => reportMetrics(filtered), [filtered])
  const ranking = useMemo(() => rankByCollaborator(filtered), [filtered])
  const byProject = useMemo(() => groupByProject(filtered), [filtered])

  /* O mesmo recorte da tela, em id de janela: período, colaborador, projeto e
     prioridade (activities/recortes.ts). */
  const recorteSuffix = [
    `.${periodToken(period)}`,
    filter.values.colaborador ? `.de.${filter.values.colaborador}` : '',
    filter.values.projeto ? `.proj.${filter.values.projeto}` : '',
    filter.values.prioridade ? `.prio.${filter.values.prioridade}` : '',
  ].join('')

  const rankingColumns: Column<CollaboratorRanking>[] = [
    {
      header: 'Posição',
      cell: (row) => (
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-muted text-soft font-semibold text-sm">
          {row.position}
        </div>
      ),
    },
    { header: 'Colaborador', cell: (row) => <span className="font-medium">{row.name}</span> },
    { header: 'Atividades', cell: (row) => <span className="text-soft">{row.total}</span> },
    { header: 'Tempo Total', cell: (row) => <span className="text-soft">{row.totalHours}h</span> },
    { header: 'Tempo Médio', cell: (row) => <span className="text-soft">{row.averageHours}h</span> },
    {
      header: 'Taxa Atraso',
      cell: (row) => (
        <Badge
          variant="outline"
          className={
            row.latePercent === 0
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
              : row.latePercent < 20
                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                : row.latePercent < 40
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
          }
        >
          {row.latePercent}%
        </Badge>
      ),
    },
  ]

  const projectColumns: Column<ProjectProductivity>[] = [
    {
      header: 'Projeto',
      cell: (row) => (
        <Badge variant="outline" className={PROJECT_BADGE}>
          <EntityLink to={{ kind: 'projeto', id: row.id }} enabled={canViewProjects}>
            {row.name}
          </EntityLink>
        </Badge>
      ),
    },
    { header: 'Total Atividades', cell: (row) => <span className="text-soft">{row.total}</span> },
    {
      header: 'Tempo Total',
      cell: (row) => (
        <div className="flex items-center gap-1">
          <Clock className="w-3 h-3 text-faint" />
          <span className="text-soft">{row.totalHours}h</span>
        </div>
      ),
    },
  ]

  const detailColumns: Column<ActivityRow>[] = [
    {
      header: 'Atividade',
      cell: (row) => (
        <div>
          <p className="font-medium text-foreground">
            <Highlight text={row.description} query={filter.values.q} />
          </p>
        </div>
      ),
    },
    {
      header: 'Responsável',
      cell: (row) => (
        <span className="text-sm">
          {row.collaborator ? (
            <EntityLink to={{ kind: 'colaborador', id: row.collaborator.id }}>
              {row.collaborator.name}
            </EntityLink>
          ) : (
            '-'
          )}
        </span>
      ),
    },
    {
      header: 'Projeto',
      cell: (row) =>
        row.project ? (
          <Badge variant="outline" className={`${PROJECT_BADGE} text-xs`}>
            <EntityLink to={{ kind: 'projeto', id: row.project.id }} enabled={canViewProjects}>
              {row.project.name}
            </EntityLink>
          </Badge>
        ) : (
          <span className="text-faint text-xs">-</span>
        ),
    },
    {
      header: 'Prioridade',
      cell: (row) => (
        <Badge variant="outline" className={PRIORITY_REPORT_BADGE[row.priority]}>
          {labelOf(PRIORITY_LEVEL, row.priority)}
        </Badge>
      ),
    },
    {
      header: 'Tempo Execução',
      dica: 'rp-col-exec',
      /* `total_minutes` é calculado pelo banco — a tela só divide por 60. */
      cell: (row) => (
        <div className="flex items-center gap-1 text-sm text-soft">
          <Clock className="w-3 h-3" />
          {Math.round(((row.total_minutes ?? 0) / 60) * 10) / 10}h
        </div>
      ),
    },
    {
      header: 'Conclusão',
      cell: (row) => (
        <span className="text-sm text-soft">
          {row.completed_at ? format(parseISO(row.completed_at), 'dd/MM/yyyy HH:mm') : '-'}
        </span>
      ),
    },
    {
      header: 'Status Prazo',
      dica: 'rp-col-prazo',
      cell: (row) => (
        <Badge
          variant="outline"
          className={
            wasLate(row)
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
          }
        >
          {wasLate(row) ? 'Atrasada' : 'No prazo'}
        </Badge>
      ),
    },
  ]

  /* O bloco de acesso restrito do original, com o mesmo ícone e a mesma frase. */
  if (!permissionsLoading && !canEdit) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Award className="w-12 h-12 text-faint mx-auto mb-4" />
          <p className="text-soft">Acesso restrito a gestores</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Relatório de Produtividade"
        count={countState}
        icon={TrendingUp}
        tools={
          <FilterBar label="Filtrar Relatório de Produtividade">
            <SearchInput
              value={filter.values.q}
              onChange={(q) => filter.set({ q })}
              searchIn="atividade"
              dataTour="productivity-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy="por conclusão"
              today={today}
              dataTour="productivity-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Relatório de Produtividade"
              resultCount={filtered.length}
              onClear={clearPopoverFilters}
              dataTour="productivity-filters"
            />
          </FilterBar>
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/* Os quatro números abrem o recorte de que são feitos, com o período e
          os Filtros da tela (a busca por texto não viaja: o recorte é por
          regra, não por palavra). */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          recorte={`atividades.executadas${recorteSuffix}`}
          label={`Total de atividades: ${metrics.totalActivities}. Ver as atividades`}
          title="Total de Atividades"
          dica="rp-total"
          icon={<Target className="w-5 h-5 text-blue-500" />}
          value={metrics.totalActivities}
        />
        <KpiCard
          recorte={`atividades.executadas${recorteSuffix}`}
          label={`Tempo total: ${metrics.totalHours}h. Ver as atividades`}
          title="Tempo Total"
          dica="rp-tempo"
          icon={<Clock className="w-5 h-5 text-emerald-500" />}
          value={`${metrics.totalHours}h`}
        />
        <KpiCard
          recorte={`atividades.executadas${recorteSuffix}`}
          label={`Tempo médio: ${metrics.averageHours}h. Ver as atividades`}
          title="Tempo Médio"
          dica="rp-medio"
          icon={<Clock className="w-5 h-5 text-violet-500" />}
          value={`${metrics.averageHours}h`}
        />
        <KpiCard
          recorte={`atividades.executadas-atrasadas${recorteSuffix}`}
          label={`Taxa de atraso: ${metrics.latePercent}%. Ver as atividades concluídas com atraso`}
          title="Taxa de Atraso"
          dica="rp-atraso"
          icon={<Calendar className="w-5 h-5 text-rose-500" />}
          value={`${metrics.latePercent}%`}
        />
      </div>

      {/* Três estados explícitos. O erro é o que o original não tem: falha de
          leitura lá deixa o relatório zerado, indistinguível de "ninguém
          concluiu nada no período". */}
      {activitiesQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar o relatório"
          description="As atividades concluídas não puderam ser lidas agora."
          error={activitiesQuery.error}
          onRetry={() => {
            void activitiesQuery.refetch()
          }}
        />
      ) : !activitiesQuery.isLoading && filtered.length === 0 && !filter.isDefault ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(filter.values.q),
            periodBit(period, today),
            collaboratorName ? `colaborador ${collaboratorName}` : null,
            projectName ? `projeto ${projectName}` : null,
            priorityName ? `prioridade ${priorityName}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <Tabs defaultValue="ranking" className="space-y-4">
          <TabsList className="w-full sm:w-auto overflow-x-auto overflow-y-hidden flex-nowrap">
            <TabsTrigger value="ranking" className="whitespace-nowrap">
              Ranking Colaboradores
            </TabsTrigger>
            <TabsTrigger value="projetos" className="whitespace-nowrap">
              Por Projeto
            </TabsTrigger>
            <TabsTrigger value="detalhes" className="whitespace-nowrap">
              Detalhamento
            </TabsTrigger>
          </TabsList>

          <TabsContent value="ranking">
            <Card className="border-0 shadow-xs">
              <CardHeader>
                <CardTitle className="text-base">
                  <TipLabel dica="rp-ranking">Produtividade por Colaborador</TipLabel>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={rankingColumns}
                  data={ranking}
                  isLoading={activitiesQuery.isLoading}
                  onRowClick={(row) => openDetail({ kind: 'colaborador', id: row.id })}
                  emptyMessage="Nenhum dado disponível"
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="projetos">
            <Card className="border-0 shadow-xs">
              <CardHeader>
                <CardTitle className="text-base">Atividades por Projeto</CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={projectColumns}
                  data={byProject}
                  isLoading={activitiesQuery.isLoading}
                  onRowClick={(row) => openDetail({ kind: 'projeto', id: row.id })}
                  emptyMessage="Nenhum projeto com atividades"
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="detalhes">
            <Card className="border-0 shadow-xs">
              <CardHeader>
                <CardTitle className="text-base">Detalhamento de Atividades</CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={detailColumns}
                  data={filtered}
                  isLoading={activitiesQuery.isLoading}
                  onRowClick={(row) => openDetail({ kind: 'atividade', id: row.id })}
                  emptyMessage="Nenhuma atividade encontrada"
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}

/* O cartão de número do relatório (Card + CardHeader + CardContent de antes),
   agora botão do recorte (ClickableStat): as mesmas medidas, em `span`, porque
   dentro de botão não cabe `div`. */
function KpiCard({
  recorte,
  label,
  title,
  dica,
  icon,
  value,
}: {
  recorte: string
  label: string
  title: string
  /* A dica "i" depois do título (prototypes/dicas.html). */
  dica: DicaId
  icon: ReactNode
  value: ReactNode
}) {
  return (
    <ClickableStat
      to={{ kind: 'recorte', id: recorte }}
      label={label}
      className="block rounded-xl border-0 bg-card text-card-foreground shadow-xs"
    >
      <span className="flex flex-col space-y-1.5 p-6 pb-2 pr-10">
        <span className="text-sm leading-none tracking-tight text-muted-foreground font-normal">
          <TipLabel dica={dica}>{title}</TipLabel>
        </span>
      </span>
      <span className="block p-6 pt-0">
        <span className="flex items-center gap-2">
          {icon}
          <span className="text-2xl font-bold text-foreground">{value}</span>
        </span>
      </span>
    </ClickableStat>
  )
}
