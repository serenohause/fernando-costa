import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd'
import { FolderKanban, GripVertical, MapPin, MoreVertical, Pencil, Trash2, User } from 'lucide-react'
import { toast } from 'sonner'
import ClientLink from '@/features/crm/components/ClientLink'
import { SigHighlight } from '@/components/shared/Sigilo'
import { privateName } from '@/lib/privacy'
import { RowHit } from '@/components/shared/detail-window'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase } from '@/components/shared/CountLine'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  PeriodPicker,
  SearchInput,
  StatusChips,
  useFilterParams,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { useNavigation } from '@/components/shared/useNavigation'
import { useFocusParam } from '@/components/shared/useFocusParam'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { useMenuPermissions } from '@/features/auth/hooks'
import { useClients } from '@/features/crm/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { useKanbanBoard } from '@/features/kanban/hooks'
import { PROJECT_STATUS, PROJECT_TYPE, labelOf, type ContractType, type ProjectStatus } from '@/lib/enums'
import { describeActiveFilters, periodBit, searchBit } from '@/lib/filter-text'
import { rangeOf, type Period } from '@/lib/period'
import { phaseDeadlineLabels, sortProjects } from '../list'
import {
  describeDatabaseError,
  useCreateProject,
  useDeleteProject,
  useProjectMatches,
  useProjects,
  useReorderProjects,
  useUpdateProject,
  describeRoomsError,
  useProjectRooms,
  useSaveProjectRooms,
} from '../hooks'
import ProjectForm, { toFormValues, type ProjectFormValues } from './ProjectForm'
import type { RoomDraft } from '../rooms'
import type { ProjectInput, ProjectRow } from '../types'
import type { ProjectListFilters } from '../hooks'

/*
  Porta de projeto-original/src/pages/Projects.jsx.

  O cabeçalho, a busca, as quatro abas de status, a lista de linhas arrastáveis
  com a alça, o quadrado azul com o ícone de pasta, o layout empilhado no celular
  e a grade de sete colunas no desktop, o menu de três pontos e o diálogo de
  exclusão são os do original, na mesma ordem.

  O array `columns` do original (linhas 258-345) NÃO foi portado: ele monta uma
  tabela que a página nunca renderiza — sobrou de uma versão anterior da tela,
  igualzinho ao que aconteceu em Contracts.jsx. O que está no ar é a lista de
  cartões, e é ela que está aqui.

  AUTORIZAÇÃO — a RLS decide, esta tela só reflete (migration 0033):

  - Leitura é larga (`projects_select_active_collaborator`): qualquer colaborador
    ativo do escritório lê. O original também não fecha esta página.
  - Escrita é `can_edit` no menu `projects` OU ser Diretor — `can_edit_menu()`,
    migration 0019. Menu DIFERENTE do da tela de Fluxo do Projeto
    (`project_flow`), porque são dois itens separados na sidebar do original, com
    permissão independente.

  O QUE NÃO FOI PORTADO, E POR QUÊ:

  - A criação automática de uma tarefa ao criar/tornar visível um projeto
    (linhas 90-114 e 159-185). O gatilho exige `visivel_em_projetos === true`, e
    este formulário não escreve essa coluna nem no original — quem a levanta é a
    aprovação do contrato. Ver o comentário de `useCreateProject`.
  - A reescrita de `project_name` em contratos e tarefas quando o nome do projeto
    muda (linhas 123-147): as duas cópias deixaram de existir no schema.
  - `PROGRESSO` não aparece nesta tela nem no original — quem o mostra é o
    cartão do Fluxo do Projeto, e ele vem da view `project_progress`.
*/

/*
  As cores do tipo de projeto (Projects.jsx:250-256).

  O mapa do original é indexado por 'Arquitetura', 'Interiores', 'Obra',
  'Consultoria' e 'Mentoria' — e `Project.project_type` só produz quatro valores,
  dos quais UM está no mapa. Os outros três caem no `bg-slate-50` do fallback, e
  é isso que está no ar. Aqui o mapa é indexado pelo valor do banco: as quatro
  entradas alcançáveis, com o mesmo desfecho em tela que o original.
*/
const TYPE_STYLES: Record<ContractType, string> = {
  architecture:
    'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  architecture_engineering: 'bg-elevated text-soft border-border',
  architecture_interiors: 'bg-elevated text-soft border-border',
  full: 'bg-elevated text-soft border-border',
}

/*
  O PADRÃO DE FILTRO (prototypes/filtros.html) substituiu a busca solta e as
  abas: busca em projeto e cliente; período por data de início, sem "Próximos",
  padrão "Todo o período"; Filtros com Responsável (o comercial, que é o nome da
  linha) e Fase (a etapa do Fluxo do Projeto); chips com os quatro status das
  abas do original — Todos, Em desenvolvimento, Em aprovação, Concluídos.
  Prospecção, Em contrato e Suspenso continuam sem chip e aparecem em Todos,
  como antes. Tudo na URL.

  Busca, período e Filtros rodam no BANCO (`useProjectMatches`, ids); a ordem,
  o status e o arraste saem da lista completa de `useProjects()`.
*/
const STATUS_PARAMS = ['all', 'desenvolvimento', 'aprovacao', 'concluidos'] as const
type StatusParam = (typeof STATUS_PARAMS)[number]

/* A linha de contagem: o chip muda a frase, e não ganha "de M". */
const STATUS_NOUN: Record<StatusParam, readonly [string, string]> = {
  all: ['projeto', 'projetos'],
  desenvolvimento: ['projeto em desenvolvimento', 'projetos em desenvolvimento'],
  aprovacao: ['projeto em aprovação', 'projetos em aprovação'],
  concluidos: ['projeto concluído', 'projetos concluídos'],
}

const STATUS_OF: Record<Exclude<StatusParam, 'all'>, ProjectStatus> = {
  desenvolvimento: 'in_development',
  aprovacao: 'in_approval',
  concluidos: 'completed',
}

const STATUS_LABEL: Record<StatusParam, string> = {
  all: 'Todos',
  desenvolvimento: PROJECT_STATUS.in_development,
  aprovacao: PROJECT_STATUS.in_approval,
  concluidos: 'Concluídos',
}

const FILTER_SCHEMA = z.object({
  q: z.string(),
  responsavel: z.guid(),
  fase: z.string().regex(/^[a-z0-9_]{1,80}$/),
  status: z.enum(STATUS_PARAMS),
})

const FILTER_DEFAULTS = { q: '', responsavel: '', fase: '', status: 'all' as string }

const PERIOD_DEFAULT: Period = { k: 'all' }
const PERIOD_OPTIONS = { future: false, all: true }
const PERIOD_CONFIG = { default: PERIOD_DEFAULT, options: PERIOD_OPTIONS }

export default function Projects() {
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProjectRow | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; project: ProjectRow | null }>({
    open: false,
    project: null,
  })

  const { saveOrigin } = useNavigation()
  const { canEdit } = useMenuPermissions('projects')

  /* `?focus=<id>` — quem chega do quadro do Fluxo ou da busca global. A lógica
     vive em `useFocusParam`, compartilhada com as outras cinco listas. */
  const { registerFocusRef, focusClassName } = useFocusParam()

  useEffect(() => {
    saveOrigin()
  }, [saveOrigin])


  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS, PERIOD_CONFIG)
  const today = filter.today
  const period = filter.period ?? PERIOD_DEFAULT
  const statusParam = filter.values.status as StatusParam
  const search = filter.values.q

  const listFilters = useMemo<ProjectListFilters>(
    () => ({
      range: rangeOf(period, today),
      search: search.trim(),
      ownerId: filter.values.responsavel,
      phase: filter.values.fase,
    }),
    [period, today, search, filter.values.responsavel, filter.values.fase],
  )
  const narrows = Boolean(
    listFilters.range || listFilters.search || listFilters.ownerId || listFilters.phase,
  )

  const projectsQuery = useProjects()
  const matchesQuery = useProjectMatches(listFilters, narrows)

  /*
    O "DE M" DA LINHA DE CONTAGEM (prototypes/contagens.html): busca e Filtros
    estreitam; período e chip não. M é o mesmo período e o mesmo chip, sem busca
    e sem Filtros — com período, `useProjectMatches` só com ele.
  */
  const narrowed = Boolean(listFilters.search || listFilters.ownerId || listFilters.phase)
  const baseFilters = useMemo<ProjectListFilters>(
    () => ({ range: listFilters.range, search: '', ownerId: '', phase: '' }),
    [listFilters.range],
  )
  const baseNeedsQuery = narrowed && Boolean(listFilters.range)
  const baseQuery = useProjectMatches(baseFilters, baseNeedsQuery)
  const clientsQuery = useClients('')
  const collaboratorsQuery = useCollaborators()
  const boardQuery = useKanbanBoard('project_flow')

  const projects = useMemo(() => sortProjects(projectsQuery.data ?? []), [projectsQuery.data])

  /* O recorte de busca, período e Filtros — sem o chip de status. */
  const matchedProjects = useMemo(() => {
    if (!narrows) return projects
    const ids = matchesQuery.data
    return ids ? projects.filter((project) => ids.has(project.id)) : []
  }, [projects, narrows, matchesQuery.data])

  const statusCounts = useMemo(() => {
    const counts: Record<StatusParam, number> = {
      all: matchedProjects.length,
      desenvolvimento: 0,
      aprovacao: 0,
      concluidos: 0,
    }
    for (const project of matchedProjects) {
      const key = (Object.keys(STATUS_OF) as Exclude<StatusParam, 'all'>[]).find(
        (k) => STATUS_OF[k] === project.status,
      )
      if (key) counts[key] += 1
    }
    return counts
  }, [matchedProjects])

  const filteredProjects = useMemo(
    () =>
      statusParam === 'all'
        ? matchedProjects
        : matchedProjects.filter((project) => project.status === STATUS_OF[statusParam]),
    [matchedProjects, statusParam],
  )

  const isListLoading = projectsQuery.isLoading || (narrows && matchesQuery.isLoading)
  const listError = projectsQuery.isError
    ? projectsQuery
    : narrows && matchesQuery.isError
      ? matchesQuery
      : null

  const baseCount = useMemo(() => {
    if (!narrowed) return null
    const ids = baseNeedsQuery ? baseQuery.data : null
    const scoped = baseNeedsQuery
      ? ids
        ? projects.filter((project) => ids.has(project.id))
        : []
      : projects
    return statusParam === 'all'
      ? scoped.length
      : scoped.filter((project) => project.status === STATUS_OF[statusParam]).length
  }, [narrowed, baseNeedsQuery, baseQuery.data, projects, statusParam])
  const countState = {
    loading: isListLoading || (baseNeedsQuery && baseQuery.isLoading),
    error: Boolean(listError) || (baseNeedsQuery && baseQuery.isError),
    line: countPhrase(filteredProjects.length, baseCount, STATUS_NOUN[statusParam]),
  }

  const ownerOptions = useMemo(
    () =>
      (collaboratorsQuery.data ?? [])
        .filter((collaborator) => collaborator.status === 'active')
        .map((collaborator) => ({ value: collaborator.id, label: collaborator.name })),
    [collaboratorsQuery.data],
  )
  const ownerName =
    (collaboratorsQuery.data ?? []).find((c) => c.id === filter.values.responsavel)?.name ?? ''

  /* As etapas do Fluxo do Projeto, na ordem do quadro — inclusive as ocultas:
     projeto parado numa etapa fora do quadro ainda precisa ser achável. */
  const phaseOptions = useMemo(
    () =>
      (boardQuery.data?.columns ?? []).map((column) => ({ value: column.key, label: column.label })),
    [boardQuery.data],
  )
  const phaseName =
    phaseOptions.find((o) => o.value === filter.values.fase)?.label ?? filter.values.fase

  const clearPopoverFilters = () => filter.set({ responsavel: '', fase: '' })

  const filterFields: FilterField[] = [
    {
      type: 'select',
      key: 'responsavel',
      label: 'Responsável',
      all: 'Todos responsáveis',
      options: ownerOptions,
      value: filter.values.responsavel,
      onChange: (responsavel) => filter.set({ responsavel }),
    },
    {
      type: 'select',
      key: 'fase',
      label: 'Fase',
      all: 'Todas as fases',
      options: phaseOptions,
      value: filter.values.fase,
      onChange: (fase) => filter.set({ fase }),
    },
  ]

  const activeFilters = (
    [
      filter.values.responsavel
        ? {
            key: 'responsavel',
            label: 'Responsável',
            value: ownerName,
            onRemove: () => filter.set({ responsavel: '' }),
          }
        : null,
      filter.values.fase
        ? { key: 'fase', label: 'Fase', value: phaseName, onRemove: () => filter.set({ fase: '' }) }
        : null,
    ] as (ActiveFilter | null)[]
  ).filter((item): item is ActiveFilter => item !== null)


  const createMutation = useCreateProject()
  const updateMutation = useUpdateProject()
  const deleteMutation = useDeleteProject()
  const reorderProjects = useReorderProjects()
  const roomsQuery = useProjectRooms()
  const saveRooms = useSaveProjectRooms()

  /* Referência estável de propósito: ProjectForm reinicia o formulário quando
     `initialData` muda, como no original. Recriar o objeto a cada render apagaria
     o que está sendo digitado assim que qualquer query se atualizasse. */
  const formInitialData = useMemo<ProjectFormValues | null>(
    () => (editing ? toFormValues(editing) : null),
    [editing],
  )

  /*
    Os ambientes do projeto aberto, com referência estável pelo CONTEÚDO: o
    formulário reinicia quando esta lista muda, e uma releitura de fundo que
    trouxesse os mesmos ambientes apagaria o que está sendo digitado.
  */
  const roomsDoEditado = (roomsQuery.data ?? []).filter((room) => room.project_id === editing?.id)
  const roomsKey = JSON.stringify(roomsDoEditado)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const formInitialRooms = useMemo(() => roomsDoEditado, [roomsKey])

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  /* Terceira escrita do gesto, depois do projeto: os ambientes. Falhar aqui não
     desfaz o projeto salvo — a tela diz o que ficou de fora. */
  const salvarAmbientes = (projectId: string, rooms: RoomDraft[], mensagem: string) => {
    saveRooms.mutate(
      { projectId, drafts: rooms, previous: editing ? formInitialRooms : [] },
      {
        onSuccess: () => {
          closeForm()
          toast.success(mensagem)
        },
        onError: (error) =>
          toast.error('O projeto foi salvo, mas os ambientes não: ' + describeRoomsError(error)),
      },
    )
  }

  const handleSubmit = (data: ProjectInput, rooms: RoomDraft[]) => {
    if (editing) {
      updateMutation.mutate(
        { id: editing.id, input: data },
        {
          onSuccess: () => salvarAmbientes(editing.id, rooms, 'Projeto atualizado com sucesso!'),
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
        },
      )
      return
    }

    createMutation.mutate(data, {
      onSuccess: (projectId) => salvarAmbientes(projectId, rooms, 'Projeto criado com sucesso!'),
      onError: (error) => toast.error('Erro ao criar: ' + describeDatabaseError(error)),
    })
  }

  const confirmDelete = () => {
    const target = deleteDialog.project
    if (!target) return

    deleteMutation.mutate(target.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, project: null })
        toast.success('Projeto excluído com sucesso!')
      },
      onError: (error) => toast.error('Erro ao excluir: ' + describeDatabaseError(error)),
    })
  }

  /*
    A ordem gravada é a da lista COMPLETA, não a da filtrada — mesma decisão já
    tomada na lista de Contratos. No original o índice sai de `filteredProjects`
    (linha 232): arrastar com um filtro de status ativo reescreve a ordem de todo
    mundo usando a posição dentro do filtro, e os projetos que o filtro escondeu
    recebem índices repetidos.
  */
  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return
    if (result.destination.index === result.source.index) return

    const movedId = filteredProjects[result.source.index].id
    const targetId = filteredProjects[result.destination.index].id

    const reordered = [...projects]
    const from = reordered.findIndex((project) => project.id === movedId)
    const to = reordered.findIndex((project) => project.id === targetId)
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)

    reorderProjects(
      reordered.map((project) => ({ id: project.id, display_order: project.display_order })),
      {
        onSuccess: () => toast.success('Ordem atualizada!'),
        onError: (error) => toast.error('Erro ao atualizar ordem: ' + describeDatabaseError(error)),
      },
    )
  }

  const hasProjects = projects.length > 0

  /* `first`: a primeira linha leva os `data-tour` do tour guiado. */
  const rowMenu = (project: ProjectRow, first: boolean) => (
    <div className="relative z-[1]">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          data-tour={first ? 'projects-menu' : undefined}
        >
          <MoreVertical className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            setEditing(project)
            setFormOpen(true)
          }}
        >
          <Pencil className="w-4 h-4 mr-2" />
          Editar
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setDeleteDialog({ open: true, project })}
          className="text-rose-600 focus:text-rose-600 dark:text-rose-400 dark:focus:text-rose-400"
        >
          <Trash2 className="w-4 h-4 mr-2" />
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </div>
  )

  const deadlines = (project: ProjectRow) => {
    const labels = phaseDeadlineLabels(project)
    return labels.length > 0 ? (
      <div className="text-xs text-soft">{labels.join(' • ')}</div>
    ) : (
      <span className="text-faint">-</span>
    )
  }

  const place = (project: ProjectRow) =>
    project.city || project.state ? (
      <div className="flex items-center gap-2 text-sm text-soft">
        <MapPin className="w-4 h-4 text-faint" />
        {project.city && project.state
          ? `${project.city} / ${project.state}`
          : project.city || project.state}
      </div>
    ) : (
      <span className="text-faint">-</span>
    )

  return (
    <div>
      <PageHeader
        title="Projetos"
        count={countState}
        actionLabel={canEdit ? 'Novo Projeto' : undefined}
        actionTour="projects-new"
        onAction={
          canEdit
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        tools={
          <FilterBar label="Filtrar Projetos">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="projeto, cliente"
              dataTour="projects-search"
            />
            <PeriodPicker
              value={period}
              onChange={filter.setPeriod}
              options={PERIOD_OPTIONS}
              dateBy="por data de início"
              today={today}
              dataTour="projects-period"
            />
            <FiltersPopover
              fields={filterFields}
              title="Projetos"
              resultCount={filteredProjects.length}
              onClear={clearPopoverFilters}
              dataTour="projects-filters"
            />
          </FilterBar>
        }
      />

      <StatusChips
        dataTour="projects-status"
        value={statusParam}
        onChange={(status) => filter.set({ status })}
        noun={['projeto', 'projetos']}
        chips={[
          { key: 'all', label: 'Todos', count: statusCounts.all },
          {
            key: 'desenvolvimento',
            label: STATUS_LABEL.desenvolvimento,
            tone: 'blue',
            count: statusCounts.desenvolvimento,
          },
          { key: 'aprovacao', label: STATUS_LABEL.aprovacao, tone: 'amber', count: statusCounts.aprovacao },
          { key: 'concluidos', label: 'Concluídos', tone: 'emerald', count: statusCounts.concluidos },
        ]}
      />

      <ActiveFilterChips items={activeFilters} onClear={clearPopoverFilters} />

      {/*
        Quatro estados. O original só distingue dois — lista vazia e lista
        cheia — e falha de leitura nele deixa a tela igualzinha a "não há
        projeto nenhum". "Nenhum projeto cadastrado" pede cadastro; o vazio do
        recorte pede mudar o filtro, e é o do padrão de filtro.
      */}
      {listError ? (
        <ErrorState
          title="Não foi possível carregar os projetos"
          description="A lista de projetos não pôde ser lida agora."
          error={listError.error}
          onRetry={() => {
            void listError.refetch()
          }}
        />
      ) : isListLoading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, index) => (
            <Card key={index} className="border-0 shadow-xs">
              <div className="p-4">
                <Skeleton className="h-12 w-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : !hasProjects ? (
        <EmptyState
          icon={FolderKanban}
          title="Nenhum projeto cadastrado"
          description="Crie projetos para organizar contratos, tarefas e acompanhar o progresso."
          actionLabel={canEdit ? 'Criar Projeto' : undefined}
          onAction={canEdit ? () => setFormOpen(true) : undefined}
        />
      ) : filteredProjects.length === 0 ? (
        <FilterEmptyState
          description={describeActiveFilters([
            searchBit(search),
            periodBit(period, today),
            ownerName ? `responsável ${ownerName}` : null,
            filter.values.fase ? `a fase ${phaseName}` : null,
            statusParam !== 'all' ? `o status ${STATUS_LABEL[statusParam]}` : null,
          ])}
          onReset={filter.reset}
        />
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="projects" isDropDisabled={!canEdit}>
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                {filteredProjects.map((project, index) => (
                  <Draggable
                    key={project.id}
                    draggableId={project.id}
                    index={index}
                    isDragDisabled={!canEdit}
                  >
                    {(dragProvided, dragSnapshot) => (
                      <Card
                        ref={(node) => {
                          dragProvided.innerRef(node)
                          registerFocusRef(project.id)(node)
                        }}
                        {...dragProvided.draggableProps}
                        className={`relative border border-transparent shadow-xs transition-[box-shadow,border-color,background-color] hover:border-border hover:bg-elevated ${
                          dragSnapshot.isDragging ? 'shadow-lg' : ''
                        } ${focusClassName(project.id)}`}
                      >
                        <div className="p-4 flex items-center gap-4">
                          <div
                            {...dragProvided.dragHandleProps}
                            data-tour={index === 0 ? 'projects-grip' : undefined}
                            className={`relative z-[1] ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}
                          >
                            <GripVertical className="w-5 h-5 text-faint" />
                          </div>

                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-100 to-blue-200 dark:from-blue-950/40 dark:to-blue-900/40 flex items-center justify-center shrink-0">
                            <FolderKanban className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                          </div>

                          <div className="flex-1 min-w-0">
                            {/* Mobile: empilhado */}
                            <div className="flex items-start justify-between gap-2 md:hidden">
                              <div>
                                <p className="font-medium text-foreground">
                                  <SigHighlight kind="project" id={project.id} text={project.name} query={search} />
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  <ClientLink
                                    clientId={project.client?.id}
                                    name={project.client?.name}
                                    dataTour={index === 0 ? 'projects-client' : undefined}
                                    highlight={search}
                                  />
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-2">
                                  <Badge
                                    variant="outline"
                                    className={TYPE_STYLES[project.project_type]}
                                  >
                                    {labelOf(PROJECT_TYPE, project.project_type)}
                                  </Badge>
                                  <StatusBadge status={labelOf(PROJECT_STATUS, project.status)} />
                                </div>
                              </div>
                              {canEdit && rowMenu(project, index === 0)}
                            </div>

                            {/* Desktop: grade */}
                            <div className="hidden md:grid md:grid-cols-7 gap-4 items-center">
                              <div className="md:col-span-2">
                                <p className="font-medium text-foreground">
                                  <SigHighlight kind="project" id={project.id} text={project.name} query={search} />
                                </p>
                                {/* Nome ATUAL do cadastro, via join: no original ele
                                    congela no momento em que o projeto nasceu. */}
                                <p className="text-sm text-muted-foreground">
                                  <ClientLink
                                    clientId={project.client?.id}
                                    name={project.client?.name}
                                    dataTour={index === 0 ? 'projects-client' : undefined}
                                    highlight={search}
                                  />
                                </p>
                              </div>

                              <div>
                                <Badge
                                  variant="outline"
                                  className={TYPE_STYLES[project.project_type]}
                                >
                                  {labelOf(PROJECT_TYPE, project.project_type)}
                                </Badge>
                              </div>

                              <div>{place(project)}</div>

                              <div>
                                {project.commercial_responsible ? (
                                  <div className="flex items-center gap-2 text-sm text-soft">
                                    <User className="w-4 h-4 text-faint" />
                                    {project.commercial_responsible.name}
                                  </div>
                                ) : (
                                  <span className="text-faint">-</span>
                                )}
                              </div>

                              <div>{deadlines(project)}</div>

                              <div className="flex items-center justify-end gap-3">
                                <StatusBadge status={labelOf(PROJECT_STATUS, project.status)} />
                                {/* Quem não pode editar vê a lista sem os botões de ação. */}
                                {canEdit && rowMenu(project, index === 0)}
                              </div>
                            </div>
                          </div>
                        </div>
                        {/* A linha inteira abre a ficha do projeto; o nome do
                            cliente, a alça e o ⋮ ficam por cima. */}
                        <RowHit
                          to={{ kind: 'projeto', id: project.id }}
                          label={`Abrir projeto ${privateName('project', project.id, project.name)}`}
                        />
                      </Card>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      )}

      <ProjectForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        initialRooms={formInitialRooms}
        isLoading={createMutation.isPending || updateMutation.isPending || saveRooms.isPending}
        clients={clientsQuery.data ?? []}
        collaborators={collaboratorsQuery.data ?? []}
      />

      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ ...deleteDialog, open })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir projeto?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir{' '}
              {privateName('project', deleteDialog.project?.id, deleteDialog.project?.name)}? Esta ação não pode ser
              desfeita.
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
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
