import { privateName } from '@/lib/privacy'
import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { AlertCircle, ArrowUpDown, Calendar, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase } from '@/components/shared/CountLine'
import DataTable, { type Column } from '@/components/shared/DataTable'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  Highlight,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { useNavigation } from '@/components/shared/useNavigation'
import { useFocusParam } from '@/components/shared/useFocusParam'
import { EntityLink, useOpenDetail } from '@/components/shared/detail-window'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useCurrentCollaborator, useMenuPermissions } from '@/features/auth/hooks'
import { useClients } from '@/features/crm/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { useProjects } from '@/features/projects/hooks'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { rangeOf, todayLocal, type Period } from '@/lib/period'
import { PRIORITY_LEVEL, WORK_STATUS, labelOf, type PriorityLevel } from '@/lib/enums'
import {
  formatDayMonth,
  isOverdue,
  scopeActivitiesToPerson,
  sortByCompletion,
  sortByDeadline,
} from '../list'
import {
  describeDatabaseError,
  useActivities,
  useActivityReadScope,
  useCompleteActivity,
  useActivityCount,
  useCompletedActivityCount,
  useCompletedActivityList,
  useCreateActivity,
  useOpenActivityList,
  useReorderActivities,
  useSoftDeleteActivity,
  useStartActivity,
  useUpdateActivity,
  type ActivityCountKind,
  type ActivityListFilters,
} from '../hooks'
import AtividadeForm, { toFormValues, type ActivityFormValues } from './AtividadeForm'
import BotoesExecucao from './BotoesExecucao'
import ReordenarAtividades from './ReordenarAtividades'
import { PRIORITY_BADGE, PROJECT_BADGE } from './priority-styles'
import type { ActivityInput, ActivityRow } from '../types'

/*
  Porta de projeto-original/src/pages/Atividades.jsx.

  O cabeçalho, o aviso rosado de atrasadas, as quatro abas de filtro rápido com
  os crachás de contagem, a grade de quatro selects com o botão Reordenar ao
  lado, as sete colunas da tabela, o formulário, o diálogo de reordenação e o de
  exclusão são os do original, na mesma ordem.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete:

  - Leitura NÃO é larga, e este é o único módulo assim
    (`activities_select_own_or_activities_viewer`, migration 0059, que
    substituiu o predicado da 0038): quem tem can_view OU can_edit no menu
    `activities` — Diretor incluído pelo atalho da 0019 — lê todas as atividades
    do escritório; quem não tem nenhum dos dois lê só as que são dele ou de quem
    ele coordena. LER O ESCRITÓRIO NÃO É EDITAR O ESCRITÓRIO: o Administrativo,
    que no seed tem can_view e não can_edit, recebe a lista inteira e continua
    sem o botão de criar.
  - Editar alcança também o responsável e o coordenador da linha (migration
    0039). É o que faz os botões Começar e Concluir funcionarem para Arquiteto e
    Estagiário, que no seed não recebem menu nenhum.
  - Criar e excluir continuam exigindo o menu: criar é atribuir trabalho, e
    excluir remove da auditoria de quem fez o quê.

  O INTERRUPTOR "VISÃO GERENCIAL" SAIU E VOLTOU, e vale registrar o caminho.

  Ele foi deixado de fora na primeira versão desta tela, com o argumento de que
  o recorte agora é do BANCO: a policy `activities_select_own_or_activities_viewer`
  (0059) devolve todas as atividades a quem tem o menu, e só as próprias aos
  demais — então o interruptor não teria o que ligar.

  O argumento estava errado sobre o dado real. A importação do base44 trouxe
  `can_view` em "Atividades" para 13 dos 16 colaboradores, porque LÁ ter o menu
  significava ter a TELA, não ver todo mundo: o recorte por pessoa era do
  navegador, e o interruptor — desligado por padrão — é que abria. Sem ele,
  todos passaram a ver as atividades de todos o tempo todo, e foi assim que o
  escritório relatou.

  Voltou como no original: começa desligado, aparece para quem o banco deixa
  ler todas, e o subtítulo segue o ESCOPO da tela e não quem pode escrever. O
  ramo desligado ficou melhor que o de lá: o original filtrava pela FUNÇÃO do
  responsável (Arquiteto/Estagiário/Coordenador) como aproximação de "quem eu
  coordeno", e aqui `coordinator_id` responde isso de verdade.

  O select "Responsável", que no original só filtrava com o interruptor ligado
  (linha 265) e aqui chegou a filtrar sempre, voltou à regra de lá com o padrão
  de filtro: desabilitado, com a explicação, enquanto a chave está desligada.

  O QUE NÃO FOI PORTADO, E POR QUÊ:

  1. `AlertasAtividades` (linha 452), que dispara e-mail de atraso pela
     integração do base44 e carimba `ultimo_alerta_em`. Não há canal de e-mail
     equivalente no projeto — mesma pendência já registrada no botão "Excluir
     Conta" do AppLayout. O componente renderiza `null`, então nada sai da tela;
     a coluna `last_alert_on` existe e fica esperando o canal. Está no relatório
     do módulo.

  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu o interruptor solto,
  as quatro abas e a grade de quatro selects:

  - Busca em título e projeto; período por PRAZO (padrão "Todo o período", com
    Próximos 7/30); Filtros com "Ver atividades de todos" em cima (o antigo
    "Visão Gerencial", mesmo padrão desligado, só para quem o banco deixa ler
    todas), Responsável, Projeto e Prioridade; chips Abertas / Não iniciadas /
    Em andamento / Atrasadas / Concluídas, com Reordenar à direita. "Hoje" e
    "Semana" viraram período (Hoje, Próximos 7 dias). O select de Status saiu:
    os chips são o status. Tudo na URL.
  - Escopo, busca, período e Filtros rodam no BANCO (`useOpenActivityList`,
    `useCompletedActivityCount`, `useCompletedActivityList`); os chips recortam
    aqui, sobre a lista aberta completa, e as contagens saem dela. O aviso de
    atrasadas conta a mesma base — busca, período e Filtros, não o chip.
  - ORDEM: prazo crescente; em Concluídas, conclusão decrescente
    (`sortByDeadline`, `sortByCompletion`). A fila do Reordenar
    (`execution_order`) deixou de mandar na lista e virou desempate dentro do
    mesmo prazo — ver list.ts. O diálogo e a gravação da fila seguem iguais.
*/

const STATUS_PARAMS = ['abertas', 'nao-iniciadas', 'em-andamento', 'atrasadas', 'concluidas'] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase (e não ganha "de M"); o escopo da
   tela fecha a linha. */
const STATUS_COUNT: Record<StatusParam, { kind: ActivityCountKind; noun: readonly [string, string] }> = {
  abertas: { kind: 'open', noun: ['atividade aberta', 'atividades abertas'] },
  'nao-iniciadas': { kind: 'not_started', noun: ['atividade não iniciada', 'atividades não iniciadas'] },
  'em-andamento': { kind: 'in_progress', noun: ['atividade em andamento', 'atividades em andamento'] },
  atrasadas: { kind: 'overdue', noun: ['atividade atrasada', 'atividades atrasadas'] },
  concluidas: { kind: 'completed', noun: ['atividade concluída', 'atividades concluídas'] },
}

const STATUS_LABEL: Record<StatusParam, string> = {
  abertas: 'Abertas',
  'nao-iniciadas': 'Não iniciadas',
  'em-andamento': 'Em andamento',
  atrasadas: 'Atrasadas',
  concluidas: 'Concluídas',
}

/* A ordem do filtro do original (Urgente para Baixa), ao contrário da do
   formulário — e a do protótipo. */
const PRIORITY_PARAMS = ['urgent', 'high', 'medium', 'low'] as const

const FILTER_SCHEMA = z.object({
  q: z.string(),
  todos: z.boolean(),
  responsavel: z.guid(),
  projeto: z.guid(),
  prioridade: z.enum(PRIORITY_PARAMS),
  status: z.enum(STATUS_PARAMS),
})

const FILTER_DEFAULTS = {
  q: '',
  todos: false as boolean,
  responsavel: '',
  projeto: '',
  prioridade: '',
  status: 'abertas' as string,
}

const PERIOD_DEFAULT: Period = { k: 'all' }
const PERIOD_OPTIONS = { future: true, all: true }
const PERIOD_CONFIG = { default: PERIOD_DEFAULT, options: PERIOD_OPTIONS }

export default function Atividades() {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ActivityRow | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; activity: ActivityRow | null }>({
    open: false,
    activity: null,
  })
  const [reorderOpen, setReorderOpen] = useState(false)

  const { saveOrigin } = useNavigation()
  const { canEdit } = useMenuPermissions('activities')
  const { canView: canViewProjects } = useMenuPermissions('projects')
  const openDetail = useOpenDetail()
  const readScope = useActivityReadScope()
  const { readsAllActivities } = readScope
  /* Chegada da busca global: `?focus=<id>` rola até a atividade e a destaca. */
  const { registerFocusRef, focusClassName } = useFocusParam()
  const currentCollaboratorQuery = useCurrentCollaborator()
  const currentCollaborator = currentCollaboratorQuery.data

  useEffect(() => {
    saveOrigin()
  }, [saveOrigin])

  const today = todayLocal()
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, PERIOD_CONFIG)
  const period = filter.period ?? PERIOD_DEFAULT
  const statusParam = filter.values.status as StatusParam

  /*
    COMEÇA DESLIGADO, como no original (Atividades.jsx:60): quem abre a tela vê
    o próprio trabalho; ver o de todos é um gesto deliberado. Agora mora na URL
    (`todos=1`), e só vale para quem o banco deixa ler todas — para os demais a
    chave nem aparece, e a policy já entrega só as próprias e as coordenadas.
  */
  const seesAll = readsAllActivities && filter.values.todos
  const responsavelEnabled = !readsAllActivities || seesAll

  const listFilters = useMemo<ActivityListFilters>(
    () => ({
      range: rangeOf(period, today),
      search: filter.values.q.trim(),
      scopeTo: seesAll ? null : (currentCollaborator?.id ?? null),
      collaboratorId: responsavelEnabled ? filter.values.responsavel : '',
      projectId: filter.values.projeto,
      priority: filter.values.prioridade as PriorityLevel | '',
    }),
    [
      period,
      today,
      filter.values.q,
      seesAll,
      currentCollaborator?.id,
      responsavelEnabled,
      filter.values.responsavel,
      filter.values.projeto,
      filter.values.prioridade,
    ],
  )

  /* Só consulta com o escopo resolvido: antes de saber quem está logado, a
     leitura viria sem o recorte "as minhas" e piscaria a lista de todos. */
  const scopeReady = !readScope.isLoading && !currentCollaboratorQuery.isLoading
  const openQuery = useOpenActivityList(listFilters, scopeReady)
  const completedCountQuery = useCompletedActivityCount(listFilters, scopeReady)
  const completedQuery = useCompletedActivityList(
    listFilters,
    scopeReady && statusParam === 'concluidas',
  )
  /* A fila inteira só desce quando o diálogo Reordenar abre: ele precisa de
     todas as abertas de cada pessoa, sem busca nem período. */
  const reorderQuery = useActivities({ enabled: reorderOpen })
  const collaboratorsQuery = useCollaborators()
  const projectsQuery = useProjects()
  const clientsQuery = useClients('')

  const openActivities = useMemo(() => openQuery.data ?? [], [openQuery.data])

  /*
    As contagens dos chips respeitam busca, período e Filtros, e NÃO o próprio
    chip (decisão do protótipo): saem da lista aberta completa do recorte, e
    Concluídas da contagem no banco. Atrasadas atravessa Não iniciadas e Em
    andamento — é prazo, não estado —, então os números não somam.
  */
  const counters = useMemo(() => {
    const now = new Date()
    return {
      abertas: openActivities.length,
      naoIniciadas: openActivities.filter((a) => a.status === 'not_started').length,
      emAndamento: openActivities.filter((a) => a.status === 'in_progress').length,
      atrasadas: openActivities.filter((a) => isOverdue(a, now)).length,
    }
  }, [openActivities])

  const visibleActivities = useMemo(() => {
    if (statusParam === 'concluidas') return sortByCompletion(completedQuery.data ?? [])
    const now = new Date()
    const rows =
      statusParam === 'nao-iniciadas'
        ? openActivities.filter((a) => a.status === 'not_started')
        : statusParam === 'em-andamento'
          ? openActivities.filter((a) => a.status === 'in_progress')
          : statusParam === 'atrasadas'
            ? openActivities.filter((a) => isOverdue(a, now))
            : openActivities
    return sortByDeadline(rows)
  }, [statusParam, openActivities, completedQuery.data])

  const listQuery = statusParam === 'concluidas' ? completedQuery : openQuery
  const isListLoading = !scopeReady || listQuery.isLoading

  /*
    A LINHA DE CONTAGEM (prototypes/contagens.html): "42 atividades abertas no
    escritório". Busca e Filtros estreitam ("5 de 42 …"); período, chip e o
    escopo ("Ver atividades de todos") não — M é o mesmo período, chip e escopo,
    contado no banco sem busca e sem Filtros.
  */
  const narrowed = Boolean(
    listFilters.search || listFilters.collaboratorId || listFilters.projectId || listFilters.priority,
  )
  const baseFilters = useMemo<ActivityListFilters>(
    () => ({
      range: listFilters.range,
      search: '',
      scopeTo: listFilters.scopeTo,
      collaboratorId: '',
      projectId: '',
      priority: '',
    }),
    [listFilters.range, listFilters.scopeTo],
  )
  const statusCount = STATUS_COUNT[statusParam]
  const baseQuery = useActivityCount(baseFilters, statusCount.kind, scopeReady && narrowed)
  const scopeTail = seesAll
    ? 'no escritório'
    : currentCollaborator?.role === 'coordinator'
      ? 'suas e da sua equipe'
      : 'suas'
  const countState = {
    loading: isListLoading || (narrowed && baseQuery.isLoading),
    error: listQuery.isError || (narrowed && baseQuery.isError),
    line: (
      <>
        {countPhrase(visibleActivities.length, narrowed ? baseQuery.data : null, statusCount.noun)}{' '}
        {scopeTail}
      </>
    ),
  }

  /* A fila do diálogo segue o escopo da tela, como antes. */
  const reorderActivities = useMemo(
    () =>
      seesAll
        ? (reorderQuery.data ?? [])
        : scopeActivitiesToPerson(reorderQuery.data ?? [], currentCollaborator?.id),
    [reorderQuery.data, seesAll, currentCollaborator?.id],
  )

  const createMutation = useCreateActivity()
  const updateMutation = useUpdateActivity()
  const deleteMutation = useSoftDeleteActivity()
  const startMutation = useStartActivity()
  const completeMutation = useCompleteActivity()
  const reorderMutation = useReorderActivities()

  /* Referência estável de propósito: o formulário reinicia quando `initialData`
     muda, como no original. Recriar o objeto a cada render apagaria o que está
     sendo digitado assim que qualquer query se atualizasse. */
  const formInitialData = useMemo<ActivityFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  /* O mesmo predicado da policy de UPDATE (migration 0039), que é o que o
     original escreve na linha 603 com os papéis do base44. */
  const canEditRow = (activity: ActivityRow) =>
    canEdit ||
    activity.collaborator_id === currentCollaborator?.id ||
    activity.coordinator_id === currentCollaborator?.id

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSubmit = (data: ActivityInput) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input: data, current: editing },
        {
          onSuccess: () => {
            closeForm()
            toast.success('Atividade atualizada com sucesso')
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    createMutation.mutate(data, {
      onSuccess: () => {
        closeForm()
        toast.success('Atividade criada com sucesso')
      },
      onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
    })
  }

  const confirmDelete = () => {
    const target = deleteDialog.activity
    if (!target) return

    deleteMutation.mutate(target.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, activity: null })
        toast.success('Atividade excluída com sucesso')
      },
      onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
    })
  }

  const handleStart = (activity: ActivityRow) =>
    startMutation.mutate(activity, {
      onError: (error) => toast.error('Erro ao iniciar: ' + describeDatabaseError(error)),
    })

  const handleComplete = (activity: ActivityRow) =>
    completeMutation.mutate(activity, {
      onError: (error) => toast.error('Erro ao concluir: ' + describeDatabaseError(error)),
    })

  /* As linhas que levam o `data-tour` do tour guiado: a primeira (toda linha
     abre a ficha) e a primeira com Começar agora ou Concluir. */
  const firstOpenableId = visibleActivities[0]?.id
  const firstRunnableId = visibleActivities.find(
    (activity) =>
      canEditRow(activity) &&
      (activity.status === 'not_started' || activity.status === 'in_progress'),
  )?.id

  const collaboratorOptions = useMemo(
    () =>
      (collaboratorsQuery.data ?? [])
        .filter((collaborator) => collaborator.status === 'active')
        .map((collaborator) => ({ value: collaborator.id, label: collaborator.name })),
    [collaboratorsQuery.data],
  )
  const projectOptions = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .map((project) => ({ value: project.id, label: privateName('project', project.id, project.name) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    [projectsQuery.data],
  )
  const priorityOptions = PRIORITY_PARAMS.map((value) => ({ value, label: PRIORITY_LEVEL[value] }))

  const collaboratorName =
    collaboratorOptions.find((o) => o.value === filter.values.responsavel)?.label ?? ''
  const projectName = projectOptions.find((o) => o.value === filter.values.projeto)?.label ?? ''
  const priorityName = filter.values.prioridade
    ? labelOf(PRIORITY_LEVEL, filter.values.prioridade as PriorityLevel)
    : ''
  const responsavelActive = responsavelEnabled && Boolean(filter.values.responsavel)

  const clearPopoverFilters = () =>
    filter.set({ todos: false, responsavel: '', projeto: '', prioridade: '' })

  const filterFields: FilterField[] = [
    ...(readsAllActivities
      ? [
          {
            type: 'switch' as const,
            key: 'todos',
            label: 'Ver atividades de todos',
            hint: 'Desligado, a lista mostra só as suas.',
            hintOn: 'Mostrando as atividades de toda a equipe.',
            value: filter.values.todos,
            onChange: (todos: boolean) => filter.set({ todos }),
          },
        ]
      : []),
    {
      type: 'select',
      key: 'responsavel',
      label: 'Responsável',
      all: 'Todos responsáveis',
      options: collaboratorOptions,
      value: filter.values.responsavel,
      onChange: (responsavel) => filter.set({ responsavel }),
      disabled: !responsavelEnabled,
      disabledHint: 'Ligue "Ver atividades de todos" para escolher outra pessoa.',
    },
    {
      type: 'select',
      key: 'projeto',
      label: 'Projeto',
      all: 'Todos projetos',
      options: projectOptions,
      value: filter.values.projeto,
      onChange: (projeto) => filter.set({ projeto }),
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
    ...(seesAll
      ? [{ key: 'todos', label: 'Visão: todos', onRemove: () => filter.set({ todos: false }) }]
      : []),
    ...(responsavelActive
      ? [
          {
            key: 'responsavel',
            label: 'Responsável',
            value: collaboratorName,
            onRemove: () => filter.set({ responsavel: '' }),
          },
        ]
      : []),
    ...(filter.values.projeto
      ? [
          {
            key: 'projeto',
            label: 'Projeto',
            value: projectName,
            onRemove: () => filter.set({ projeto: '' }),
          },
        ]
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

  const columns: Column<ActivityRow>[] = [
    {
      header: 'Atividade',
      cell: (row) => (
        <div
          className="flex items-start gap-2"
          data-tour={row.id === firstOpenableId ? 'activities-row' : undefined}
        >
          {isOverdue(row) && (
            <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-1" />
          )}
          {row.execution_order && (
            <div className="flex items-center justify-center w-6 h-6 bg-muted rounded text-xs font-semibold text-soft shrink-0">
              {row.execution_order}
            </div>
          )}
          <div className="flex-1">
            <p
              className={`font-medium ${
                row.status === 'completed' ? 'line-through text-muted-foreground' : 'text-foreground'
              }`}
            >
              <Highlight text={row.description} query={filter.values.q} />
            </p>
            {row.notes && <p className="text-xs text-muted-foreground mt-1">{row.notes}</p>}
          </div>
        </div>
      ),
    },
    {
      header: 'Prioridade',
      cell: (row) => (
        <Badge variant="outline" className={PRIORITY_BADGE[row.priority]}>
          {labelOf(PRIORITY_LEVEL, row.priority)}
        </Badge>
      ),
    },
    {
      header: 'Responsável',
      /* Nome ATUAL do cadastro, via join: no original ele congela no momento em
         que a atividade nasceu. */
      cell: (row) => (
        <span className="text-sm text-soft">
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
              <Highlight text={row.project.name} query={filter.values.q} />
            </EntityLink>
          </Badge>
        ) : (
          <span className="text-faint text-xs">-</span>
        ),
    },
    {
      header: 'Data Finalização',
      dica: 'at-col-fim',
      cell: (row) => (
        <div
          className={`flex items-center gap-1 text-sm ${
            isOverdue(row) ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-soft'
          }`}
        >
          <Calendar className="w-3 h-3" />
          {formatDayMonth(row.end_date)}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => <StatusBadge status={labelOf(WORK_STATUS, row.status)} />,
    },
    {
      header: 'Ações',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <BotoesExecucao
            activity={row}
            dataTour={row.id === firstRunnableId ? 'activities-run' : undefined}
            canExecute={canEditRow(row)}
            onStart={handleStart}
            onComplete={handleComplete}
          />
          {/* Excluir é mais apertado do que editar, como no original
              (linhas 415-419): lá é Admin, Diretor ou Coordenador; aqui é a
              permissão de menu, que é a mesma regra que o banco aplica ao
              INSERT e ao DELETE desta tabela. */}
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                setDeleteDialog({ open: true, activity: row })
              }}
              className="text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div>
      {/*
        OS TRÊS ESCOPOS SÃO OS TRÊS SUBTÍTULOS DO ORIGINAL (Atividades.jsx:456),
        e o critério é o de lá: o ESCOPO do que está na tela. Desde
        prototypes/contagens.html eles fecham a linha de contagem ("no
        escritório", "suas e da sua equipe", "suas") em vez de serem frase.

        Lá o escopo é o interruptor "Visão Gerencial"; aqui é a policy de SELECT
        (migration 0059, que substituiu a da 0038). Decidir por `canEdit` — como
        estava — passou a mentir no dia em que can_view virou leitura ampla: o
        Administrativo tem can_view e não can_edit, recebe as atividades do
        escritório inteiro e lia "Suas atividades operacionais" em cima delas.

        O ramo do Coordenador é o do meio no original. Ele só aparece para quem
        NÃO tem o menu — com o menu, o escopo é o escritório e o primeiro texto
        vale. É a leitura que a policy dá a ele: as próprias mais as de quem
        coordena, que é o que o original aproxima filtrando pela FUNÇÃO do
        responsável.

        "Nova Atividade" continua em `canEdit`, e isso é outra pergunta: ver o
        escritório não é atribuir trabalho — a policy de INSERT (0059) diz o
        mesmo.
      */}
      <PageHeader
        title="Atividades"
        /* O escopo do que está na tela fecha a linha de contagem, e não quem
           pode escrever — mesmo critério do original (linha 456), seguindo o
           interruptor. */
        count={countState}
        actionTour="activities-new"
        actionLabel={canEdit ? 'Nova Atividade' : undefined}
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        tools={
          <FilterBar label="Filtrar Atividades">
            <SearchInput
              value={filter.values.q}
              onChange={(q) => filter.set({ q })}
              searchIn="título, projeto"
              dataTour="activities-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy="por prazo"
              today={today}
              dataTour="activities-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Atividades"
              resultCount={visibleActivities.length}
              onClear={clearPopoverFilters}
              dataTour="activities-filters"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="activities-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['atividade', 'atividades']}
        chips={[
          { key: 'abertas', label: 'Abertas', count: counters.abertas },
          {
            key: 'nao-iniciadas',
            label: 'Não iniciadas',
            tone: 'neutral',
            count: counters.naoIniciadas,
          },
          { key: 'em-andamento', label: 'Em andamento', tone: 'blue', count: counters.emAndamento },
          { key: 'atrasadas', label: 'Atrasadas', tone: 'rose', count: counters.atrasadas },
          {
            key: 'concluidas',
            label: 'Concluídas',
            tone: 'emerald',
            count: completedCountQuery.data ?? 0,
          },
        ]}
        aside={
          canEdit ? (
            <Button
              variant="outline"
              aria-label="Reordenar"
              className="h-9 gap-2 bg-card"
              data-tour="activities-reorder"
              onClick={() => setReorderOpen(true)}
            >
              <ArrowUpDown className="w-4 h-4" />
              <span className="max-sm:hidden">Reordenar</span>
            </Button>
          ) : undefined
        }
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/* O aviso rosado conta a base do recorte (busca, período, Filtros), e
          não o chip escolhido — como no protótipo. */}
      {counters.atrasadas > 0 && (
        <div
          role="status"
          className="mb-6 p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-rose-900 dark:text-rose-200">
              {counters.atrasadas}{' '}
              {counters.atrasadas === 1 ? 'atividade atrasada' : 'atividades atrasadas'}
            </p>
            <p className="text-sm text-rose-700 dark:text-rose-300 mt-1">
              {canEdit ? 'Revise e reatribua se necessário' : 'Atualize o status ou ajuste os prazos'}
            </p>
          </div>
        </div>
      )}

      {/*
        Quatro estados. O `DataTable` cobre carregando (esqueleto) e o vazio da
        tela sem filtro nenhum além do padrão (a mensagem do original); com
        qualquer filtro mexido, o vazio é o do padrão de filtro, que diz o que
        está filtrando e devolve tudo ao padrão. O erro é o que o original não
        tem — lá, falha de leitura deixa a tela igualzinha a "não há atividade
        nenhuma".
      */}
      {listQuery.isError ? (
        <ErrorState
          title="Não foi possível carregar as atividades"
          description="A lista de atividades não pôde ser lida agora."
          error={listQuery.error}
          onRetry={() => {
            void listQuery.refetch()
          }}
        />
      ) : !isListLoading && visibleActivities.length === 0 && !filter.isDefault ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(filter.values.q),
            periodBit(period, today),
            seesAll ? 'visão: todos' : null,
            responsavelActive ? `responsável ${collaboratorName}` : null,
            projectName ? `projeto ${projectName}` : null,
            priorityName ? `prioridade ${priorityName}` : null,
            statusParam !== 'abertas' ? `o status ${STATUS_LABEL[statusParam]}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <DataTable
          columns={columns}
          data={visibleActivities}
          isLoading={isListLoading}
          rowRef={registerFocusRef}
          rowClassName={(row) => focusClassName(row.id)}
          /* A linha abre a FICHA da atividade (janela de detalhe), para todo
             mundo; Editar, Começar e Concluir ficam no rodapé dela, para quem
             pode. */
          onRowClick={(row) => openDetail({ kind: 'atividade', id: row.id })}
          emptyMessage="Nenhuma atividade encontrada"
        />
      )}

      <AtividadeForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        isLoading={createMutation.isPending || updateMutation.isPending}
        canAssign={canEdit}
        collaborators={collaboratorsQuery.data ?? []}
        projects={projectsQuery.data ?? []}
        clients={clientsQuery.data ?? []}
      />

      <ReordenarAtividades
        open={reorderOpen}
        onClose={() => setReorderOpen(false)}
        isSaving={reorderMutation.isPending}
        activities={reorderActivities}
        collaborators={collaboratorsQuery.data ?? []}
        onSave={(ordered) =>
          reorderMutation.mutate(ordered, {
            onSuccess: () => {
              setReorderOpen(false)
              toast.success('Ordem de execução atualizada com sucesso')
            },
            onError: (error) =>
              toast.error('Erro ao atualizar ordem de execução: ' + describeDatabaseError(error)),
          })
        }
      />

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            {/* O texto é o do original, palavra por palavra — inclusive o fato de
                ele falar em atividade concluída e em ação irreversível para
                QUALQUER atividade. Está no relatório do módulo. */}
            <AlertDialogTitle>Excluir atividade concluída?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta atividade já foi concluída. Deseja realmente excluí-la?
              <br />
              <strong>Essa ação não poderá ser desfeita.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {/* `text-white` explícito: o token do botão inverte no tema escuro e
                rose-600 é escuro o bastante para texto branco nos dois. */}
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Confirmar exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
