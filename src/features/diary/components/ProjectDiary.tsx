import { Sig } from '@/components/shared/Sigilo'
import { privateName } from '@/lib/privacy'
import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  AlertCircle,
  BarChart2,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  HardHat,
  Image,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  User,
} from 'lucide-react'
import { toast } from 'sonner'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { EntityLink, TITLE_ID, WindowBody } from '@/components/shared/detail-window'
import ErrorState from '@/components/shared/ErrorState'
import {
  ActiveFilterChips,
  FilterBar,
  FilterEmptyState,
  FiltersPopover,
  SearchInput,
  StatusChips,
  type ActiveFilter,
  type FilterField,
} from '@/components/shared/filter-bar'
import { describeActiveFilters, searchBit } from '@/lib/filter-text'
import { useCollaborators } from '@/features/team/hooks'
import { formatDateBR } from '@/lib/format'
import {
  DIARY_ENTRY_STATUS,
  DIARY_ENTRY_TYPE,
  MANUAL_DIARY_ENTRY_TYPES,
  labelOf,
} from '@/lib/enums'
import {
  describeDiaryError,
  useCanDeleteProjectDiary,
  useCanWriteProjectDiary,
  useCreateDiaryEntry,
  useDeleteDiaryEntry,
  useProjectDiaryEntries,
  useProjectIssues,
  useProjectSiteVisits,
  useUpdateDiaryEntry,
} from '../hooks'
import { filterDiaryEntries, groupDiaryEntriesByDay } from '../timeline'
import DiaryAttachmentLink from './DiaryAttachmentLink'
import DiaryEntryForm, { type DiaryEntrySubmit } from './DiaryEntryForm'
import FotosTab from './FotosTab'
import ObraTab from './ObraTab'
import PendenciasTab from './PendenciasTab'
import PhotoLightbox from './PhotoLightbox'
import ResumoTab from './ResumoTab'
import { ENTRY_RAIL, ENTRY_STATUS_BADGE, ENTRY_TYPE_STYLE } from './diary-styles'
import type {
  DiaryEntryRow,
  DiaryFile,
  DiaryFilters,
  DiaryProject,
  PhotoCaption,
  PhotoLightboxState,
} from '../types'
import { usePhaseLabel } from '@/features/kanban/hooks'

/*
  DE GAVETA A JANELA (prototypes/janelas.html, "Diário"): o que era a gaveta
  lateral é hoje o nível `diario` da janela de detalhe — janela larga de 60rem
  e altura fixa, aberta pela ficha do projeto, pela ficha da tarefa e pelo ⋮ do
  cartão no Fluxo (fichas/DiarioFicha.tsx). Cabeçalho, abas e conteúdo são os
  da gaveta; o X é o da janela, e o nome do cliente virou link para a ficha.
  Onde abaixo se lê "gaveta", leia-se esta janela.

  Porta de nova-versao/src/components/diary/ProjectDiaryDrawer.jsx — o cabeçalho
  (linhas 181-244) e a aba Timeline (linhas 260-393).

  O cabeçalho com o quadrado do ícone, o supratítulo "DIÁRIO DO PROJETO", o nome
  do projeto, a grade de dois campos de contexto, a faixa de abas, a barra de
  busca com o select de tipo e o botão "Adicionar", a contagem de registros, as
  faixas de data, o trilho vertical com o ponto colorido, o cartão de cada
  registro com crachá, hora, título, descrição retrátil em 120 caracteres,
  responsável, situação, clipe e a lista de anexos são os da versão nova, na
  mesma ordem e com o mesmo microcopy.

  ═══ AS CINCO ABAS, COMPLETAS DESDE A FATIA 4 ═══

  A gaveta da versão nova tem CINCO abas — Resumo, Timeline, Obra, Pendências e
  Fotos — e abre em Resumo. A fatia 1 entregou a linha do tempo, a fatia 2 as três
  de obra, e a fatia 4 fecha com o Resumo e o relatório: a faixa está completa, na
  ordem de lá, e a aba que abre por padrão voltou a ser a primeira.

  ═══ AS TRÊS CONSULTAS FICAM AQUI, E NÃO DENTRO DE CADA ABA ═══

  Na versão nova cada aba faz a sua: ObraTab pede visitas e pendências,
  PendenciasTab pede pendências de novo, FotosTab pede as duas outra vez — seis
  chamadas para três conjuntos, salvas pela chave de cache compartilhada. Aqui a
  gaveta pede uma vez e passa para baixo, o que também é o que faz o botão de
  "tentar de novo" de cada aba funcionar sem que a aba conheça a consulta.

  As três só são feitas com a gaveta ABERTA (`enabled`), como a da linha do tempo:
  o menu de contexto do cartão monta a gaveta fechada.

  ═══ O QUE MUDA EM RELAÇÃO À VERSÃO NOVA, E POR QUÊ ═══

  1. QUEM PODE ESCREVER. `canEdit()` de lá é
     `role === 'admin' || 'Diretor' || 'Coordenador'` lido do usuário e do
     colaborador que a tela recebe por prop — decide por CARGO. Aqui é
     `useCanWriteProjectDiary()`, que segue a permissão do módulo de onde a
     gaveta é aberta: quem edita o Fluxo do Projeto escreve no diário
     (migration 0107, a pedido do escritório). É a MESMA regra do banco; se a
     tela usasse outra, ela prometeria um botão que a RLS recusa. O `admin`
     daquela expressão é papel de plataforma do base44, cujo equivalente aqui é
     o `service_role`.
  2. TRÊS ESTADOS, e não dois. A versão nova distingue carregando e vazio, e
     falha de leitura deixa a gaveta idêntica a "não há registro nenhum". A aba
     ganha estado de erro com o motivo e o botão de tentar de novo.
  3. A BUSCA E O AGRUPAMENTO POR DIA saíram do componente para `../timeline`.
     Mesmo resultado; a regra deixa de morar no JSX que a desenha.
  4. OS ANEXOS SÃO CAMINHO, NÃO URL. Lá o clipe é `<a href={anexo.url}>` com uma
     URL pública e eterna do `base44.app`. Aqui o endereço é assinado na hora
     (ver DiaryAttachmentLink).
  5. O X é o da janela de detalhe, no canto, como em toda ficha.
  6. `entry.anexos.length` vira `entry.files.length` — os anexos são linhas de
     `project_diary_files`, e não um array dentro do registro.

  ═══ O QUE JÁ ERA REGRA DE TELA E AGORA É REGRA DE BANCO ═══

  Registro AUTOMÁTICO não mostra lápis nem lixeira. Na versão nova isso é só o
  `!entry.is_automatico` do JSX (linha 328); desde a migration 0070 o WITH CHECK
  da policy de UPDATE recusa `is_automatic`, então a tela e o banco dizem a
  mesma coisa. A exclusão continua permitida ao banco de propósito (uma escrita
  errada de evento de sistema precisa poder sair), e continua escondida na tela,
  como lá.
*/

/* As abas da gaveta, na ordem da versão nova (ProjectDiaryDrawer.jsx:167-173). */
const TABS = [
  { id: 'resumo' as const, label: 'Resumo', icon: BarChart2 },
  { id: 'timeline' as const, label: 'Timeline', icon: BookOpen },
  { id: 'obra' as const, label: 'Obra', icon: HardHat },
  { id: 'pendencias' as const, label: 'Pendências', icon: AlertCircle },
  { id: 'fotos' as const, label: 'Fotos', icon: Image },
]

type TabId = (typeof TABS)[number]['id']

const TIMELINE_DEFAULTS: DiaryFilters = { search: '', type: 'all', origin: 'all' }

export default function ProjectDiary({
  project,
  underConstruction = false,
}: {
  project: DiaryProject | null
  /*
    A tarefa que abriu a gaveta está em "Em Obra". É o `_isEmObra` que
    TaskKanban.jsx:513 pendura no projeto antes de abrir o diário — a obra pode
    estar acontecendo numa tarefa antes de a FASE do projeto acompanhar.
  */
  underConstruction?: boolean
}) {
  const phaseLabel = usePhaseLabel()
  /* Abre em Resumo, como a versão nova (ProjectDiaryDrawer.jsx:70). */
  const [activeTab, setActiveTab] = useState<TabId>('resumo')
  const [formOpen, setFormOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<DiaryEntryRow | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; entry: DiaryEntryRow | null }>({
    open: false,
    entry: null,
  })
  const [filters, setFilters] = useState<DiaryFilters>(TIMELINE_DEFAULTS)
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({})
  const [lightbox, setLightbox] = useState<PhotoLightboxState>({
    photos: [],
    index: null,
    caption: null,
  })

  const canEdit = useCanWriteProjectDiary()
  /* Apagar é a única coisa que continua exigindo edição no Fluxo do Projeto.
     Ver o cabeçalho dos dois hooks e a migration 0123. */
  const canDelete = useCanDeleteProjectDiary()

  const entriesQuery = useProjectDiaryEntries(project?.id, true)
  const visitsQuery = useProjectSiteVisits(project?.id, true)
  const issuesQuery = useProjectIssues(project?.id, true)
  const collaboratorsQuery = useCollaborators()

  const createMutation = useCreateDiaryEntry()
  const updateMutation = useUpdateDiaryEntry()
  const deleteMutation = useDeleteDiaryEntry()

  const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data])

  const groupedEntries = useMemo(
    () => groupDiaryEntriesByDay(filterDiaryEntries(entries, filters)),
    [entries, filters],
  )

  /* A contagem dos chips respeita busca e Filtros, e não o próprio chip. */
  const originCounts = useMemo(() => {
    const base = filterDiaryEntries(entries, { ...filters, origin: 'all' })
    const system = base.filter((entry) => entry.is_automatic).length
    return { all: base.length, manual: base.length - system, system }
  }, [entries, filters])

  const timelineFiltered =
    filters.search.trim() !== '' || filters.type !== 'all' || filters.origin !== 'all'
  const typeLabel = filters.type !== 'all' ? DIARY_ENTRY_TYPE[filters.type] : ''
  const timelineFields: FilterField[] = [
    {
      type: 'select',
      key: 'tipo',
      label: 'Tipo',
      all: 'Todos',
      /* Os nove tipos manuais, como o ALL_TYPES da versão nova: filtrar por
         tipo nunca seleciona evento de sistema. */
      options: MANUAL_DIARY_ENTRY_TYPES.map((type) => ({ value: type, label: DIARY_ENTRY_TYPE[type] })),
      value: filters.type === 'all' ? '' : filters.type,
      onChange: (value) =>
        setFilters((current) => ({ ...current, type: (value || 'all') as DiaryFilters['type'] })),
    },
  ]
  const timelineActive: ActiveFilter[] = typeLabel
    ? [
        {
          key: 'tipo',
          label: 'Tipo',
          value: typeLabel,
          onRemove: () => setFilters((current) => ({ ...current, type: 'all' })),
        },
      ]
    : []

  const closeForm = () => {
    setFormOpen(false)
    setEditingEntry(null)
  }

  const handleSubmit = ({ input, newFiles, removedFileIds }: DiaryEntrySubmit) => {
    if (editingEntry) {
      updateMutation.mutate(
        { id: editingEntry.id, input, newFiles, removedFileIds },
        {
          onSuccess: () => {
            closeForm()
            toast.success('Registro atualizado!')
          },
          onError: (error) => toast.error('Erro ao atualizar: ' + describeDiaryError(error)),
        },
      )
      return
    }

    if (!project) return

    createMutation.mutate(
      { projectId: project.id, input, files: newFiles },
      {
        onSuccess: () => {
          closeForm()
          toast.success('Registro adicionado!')
        },
        onError: (error) => toast.error('Erro ao adicionar: ' + describeDiaryError(error)),
      },
    )
  }

  const confirmDelete = () => {
    const target = deleteDialog.entry
    if (!target) return

    deleteMutation.mutate(target.id, {
      onSuccess: () => {
        setDeleteDialog({ open: false, entry: null })
        toast.success('Registro excluído!')
      },
      onError: (error) => toast.error('Erro ao excluir: ' + describeDiaryError(error)),
    })
  }

  const toggleExpand = (id: string) =>
    setExpandedEntries((current) => ({ ...current, [id]: !current[id] }))

  /* O lightbox é da GAVETA, e não de cada aba: as três abas de obra abrem o
     mesmo, e ele precisa ficar por cima da gaveta inteira. Mesmo desenho da
     versão nova (ProjectDiaryDrawer.jsx:158-160). */
  const handlePhotoClick = (photos: DiaryFile[], index: number, caption: PhotoCaption) =>
    setLightbox({ photos, index, caption })

  const closeLightbox = () => setLightbox({ photos: [], index: null, caption: null })

  if (!project) return null

  const visits = visitsQuery.data ?? []
  const issues = issuesQuery.data ?? []

  /* A obra é do projeto ou da tarefa que abriu a gaveta — ver `underConstruction`. */
  const isEmObra = project.current_phase === 'under_construction' || underConstruction

  const formatDateHeader = (date: string) => {
    try {
      return format(parseISO(date), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }).toUpperCase()
    } catch {
      return date
    }
  }

  return (
    <>
      {/*
        O CABEÇALHO DO DIÁRIO (protótipo, `.dh`): o quadrado do ícone, o
        supratítulo, o nome do projeto como título da janela, a grade de
        contexto (quatro colunas no desktop, duas abaixo de 48rem) e as abas. O X
        é o da janela.
      */}
      <div className="shrink-0 border-b border-border px-6 pt-5 pb-4 pr-14">
            <div className="flex items-center gap-3">
                <div
                  className={`flex p-2 rounded-lg [&_svg]:size-4 ${isEmObra ? 'bg-orange-500 text-white' : 'bg-primary text-primary-foreground'}`}
                >
                  {isEmObra ? <HardHat aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">
                    Diário do Projeto
                  </p>
                  <DialogPrimitive.Title
                    id={TITLE_ID}
                    tabIndex={-1}
                    className="m-0 text-lg leading-[1.3] font-semibold tracking-[-0.015em] text-foreground [overflow-wrap:anywhere] outline-none focus-visible:underline focus-visible:decoration-faint focus-visible:underline-offset-4"
                  >
                    <Sig>{privateName('project', project.id, project.name)}</Sig>
                  </DialogPrimitive.Title>
                </div>
            </div>

            <div className="mt-4 grid grid-cols-2 justify-start gap-x-6 gap-y-2 text-xs text-muted-foreground md:grid-cols-[repeat(4,minmax(0,auto))] [&>div]:flex [&>div]:min-w-0 [&>div]:items-center [&>div]:gap-1.5 [&_svg]:size-3 [&_svg]:shrink-0">
              {project.client && (
                <div>
                  <User aria-hidden="true" />
                  <EntityLink to={{ kind: 'cliente', id: project.client.id }} className="truncate">
                    {project.client.name}
                  </EntityLink>
                </div>
              )}
              {project.responsible && (
                <div>
                  <User aria-hidden="true" />
                  <span className="truncate">{project.responsible.name}</span>
                </div>
              )}
              {project.current_phase && (
                <div>
                  <Calendar aria-hidden="true" />
                  <Badge
                    variant="outline"
                    className={`text-[10px] py-0 ${
                      isEmObra
                        ? 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-900'
                        : 'bg-elevated text-soft border-border'
                    }`}
                  >
                    {isEmObra && '🏗️ '}
                    {phaseLabel(project.current_phase)}
                  </Badge>
                </div>
              )}
              {project.start_date && (
                <div>
                  <Calendar aria-hidden="true" />
                  <span>Início: {formatDateBR(project.start_date)}</span>
                </div>
              )}
            </div>

            {/* Tabs */}
            <div className="mt-4 flex gap-1 overflow-x-auto" role="tablist" aria-label="Abas do diário">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-elevated'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          <WindowBody className="block">
            {activeTab === 'resumo' && (
              <ResumoTab
                project={project}
                entries={entries}
                visits={visits}
                issues={issues}
                isLoading={
                  entriesQuery.isLoading || visitsQuery.isLoading || issuesQuery.isLoading
                }
                error={entriesQuery.error ?? visitsQuery.error ?? issuesQuery.error}
                onRetry={() => {
                  void entriesQuery.refetch()
                  void visitsQuery.refetch()
                  void issuesQuery.refetch()
                }}
                canEdit={canEdit}
                onSwitchTab={setActiveTab}
              />
            )}

            {activeTab === 'timeline' && (
              <>
                {/* A barra do padrão de filtro, na largura da gaveta: Busca e
                    Filtros à direita, com a ação ao lado, e os chips de origem
                    embaixo. O estado é da gaveta, e não da URL: ela abre por
                    cima do Fluxo do Projeto, que já usa `q` e os outros
                    parâmetros para o quadro. */}
                <div className="flex flex-wrap items-center justify-end gap-2 mb-4 max-sm:flex-col max-sm:items-stretch">
                  <FilterBar label="Filtrar a Timeline">
                    <SearchInput
                      value={filters.search}
                      onChange={(search) => setFilters((current) => ({ ...current, search }))}
                      searchIn="título, descrição, responsável, tipo"
                    />
                    <FiltersPopover
                      fields={timelineFields}
                      title="Timeline"
                      resultCount={filterDiaryEntries(entries, filters).length}
                      onClear={() => setFilters((current) => ({ ...current, type: 'all' }))}
                    />
                  </FilterBar>
                  {canEdit && (
                    <Button
                      className="h-9 bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shrink-0"
                      onClick={() => {
                        setEditingEntry(null)
                        setFormOpen(true)
                      }}
                    >
                      <Plus className="w-4 h-4" /> Adicionar
                    </Button>
                  )}
                </div>

                <StatusChips
                  value={filters.origin}
                  onChange={(origin) => setFilters((current) => ({ ...current, origin }))}
                  noun={['registro', 'registros']}
                  chips={[
                    { key: 'all', label: 'Todos', count: originCounts.all },
                    { key: 'manual', label: 'Registros', tone: 'blue', count: originCounts.manual },
                    { key: 'system', label: 'Sistema', tone: 'neutral', count: originCounts.system },
                  ]}
                />

                <ActiveFilterChips
                  items={timelineActive}
                  onClear={() => setFilters((current) => ({ ...current, type: 'all' }))}
                />

                <div className="text-xs text-faint font-medium mb-4">
                  {entries.length} {entries.length === 1 ? 'registro' : 'registros'} no histórico
                </div>

                {entriesQuery.isError ? (
                  <ErrorState
                    title="Não foi possível carregar o diário"
                    description="Os registros deste projeto não puderam ser lidos agora."
                    error={entriesQuery.error}
                    onRetry={() => void entriesQuery.refetch()}
                  />
                ) : entriesQuery.isLoading ? (
                  <div className="space-y-4">
                    {[1, 2, 3].map((placeholder) => (
                      <div key={placeholder} className="animate-pulse">
                        <div className="h-4 w-32 bg-border rounded mb-3" />
                        <div className="h-24 bg-muted rounded-xl" />
                      </div>
                    ))}
                  </div>
                ) : groupedEntries.length === 0 && timelineFiltered ? (
                  <FilterEmptyState
                    description={describeActiveFilters([
                      searchBit(filters.search),
                      typeLabel ? `o tipo ${typeLabel}` : null,
                      filters.origin === 'manual'
                        ? 'a origem Registros'
                        : filters.origin === 'system'
                          ? 'a origem Sistema'
                          : null,
                    ])}
                    onReset={() => setFilters(TIMELINE_DEFAULTS)}
                    withPeriod={false}
                  />
                ) : groupedEntries.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-center">
                    <BookOpen className="w-8 h-8 text-border mb-3" />
                    <p className="text-sm font-medium text-muted-foreground">
                      Nenhum registro encontrado
                    </p>
                    <p className="text-xs text-faint mt-1">
                      {filters.search || filters.type !== 'all'
                        ? 'Tente ajustar os filtros.'
                        : 'Adicione o primeiro registro do projeto.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {groupedEntries.map((day) => (
                      <div key={day.date}>
                        <div className="flex items-center gap-3 mb-3">
                          <div className="h-px flex-1 bg-border" />
                          <span className="text-[10px] font-semibold tracking-widest text-faint shrink-0">
                            {formatDateHeader(day.date)}
                          </span>
                          <div className="h-px flex-1 bg-border" />
                        </div>
                        <div className="space-y-3">
                          {day.entries.map((entry) => {
                            const style = ENTRY_TYPE_STYLE[entry.entry_type]
                            const isExpanded = expandedEntries[entry.id]
                            const hasLongDesc =
                              entry.description != null && entry.description.length > 120

                            return (
                              <div
                                key={entry.id}
                                className={`relative pl-4 border-l-2 ${
                                  entry.is_automatic ? ENTRY_RAIL.automatic : ENTRY_RAIL.manual
                                }`}
                              >
                                <div
                                  className={`absolute -left-[5px] top-3 w-2 h-2 rounded-full ${style.dot}`}
                                />
                                <div className="bg-card rounded-xl border border-border p-4 shadow-xs hover:shadow-md transition-shadow">
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] font-semibold tracking-wide py-0 ${style.badge}`}
                                      >
                                        {entry.is_automatic
                                          ? '⚙ SISTEMA'
                                          : DIARY_ENTRY_TYPE[entry.entry_type].toUpperCase()}
                                      </Badge>
                                      {entry.occurrence_time && (
                                        <span className="text-xs text-faint">
                                          {entry.occurrence_time.slice(0, 5)}
                                        </span>
                                      )}
                                    </div>
                                    {!entry.is_automatic && canEdit && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          onClick={() => {
                                            setEditingEntry(entry)
                                            setFormOpen(true)
                                          }}
                                          className="p-1 hover:bg-elevated rounded text-faint hover:text-soft transition-colors"
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </button>
                                        {canDelete && (
                                          <button
                                            onClick={() => setDeleteDialog({ open: true, entry })}
                                            className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded text-faint hover:text-rose-500 transition-colors"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  <h4 className="text-sm font-semibold text-foreground mb-1">
                                    {entry.title}
                                  </h4>
                                  {entry.description && (
                                    <div>
                                      <p
                                        className={`text-xs text-soft leading-relaxed whitespace-pre-line ${
                                          !isExpanded && hasLongDesc ? 'line-clamp-2' : ''
                                        }`}
                                      >
                                        {entry.description}
                                      </p>
                                      {hasLongDesc && (
                                        <button
                                          onClick={() => toggleExpand(entry.id)}
                                          className="flex items-center gap-1 text-xs text-faint hover:text-soft mt-1 transition-colors"
                                        >
                                          {isExpanded ? (
                                            <>
                                              <ChevronUp className="w-3 h-3" />
                                              Ver menos
                                            </>
                                          ) : (
                                            <>
                                              <ChevronDown className="w-3 h-3" />
                                              Ver mais
                                            </>
                                          )}
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex items-center flex-wrap gap-2 mt-3">
                                    {entry.responsible && (
                                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                        <User className="w-3 h-3" />
                                        <span>{entry.responsible.name}</span>
                                      </div>
                                    )}
                                    {!entry.is_automatic && (
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] py-0 ${
                                          ENTRY_STATUS_BADGE[entry.status]
                                        }`}
                                      >
                                        {labelOf(DIARY_ENTRY_STATUS, entry.status)}
                                      </Badge>
                                    )}
                                    {entry.files.length > 0 && (
                                      <div className="flex items-center gap-1 text-xs text-faint">
                                        <Paperclip className="w-3 h-3" />
                                        {entry.files.length}{' '}
                                        {entry.files.length === 1 ? 'arquivo' : 'arquivos'}
                                      </div>
                                    )}
                                    {entry.created_by && !entry.is_automatic && (
                                      <span className="text-[10px] text-faint ml-auto">
                                        por {entry.created_by.name}
                                      </span>
                                    )}
                                  </div>
                                  {entry.files.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                      {entry.files.map((file) => (
                                        <DiaryAttachmentLink key={file.id} file={file} />
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === 'obra' && (
              <ObraTab
                project={project}
                visits={visits}
                issues={issues}
                isLoading={visitsQuery.isLoading || issuesQuery.isLoading}
                error={visitsQuery.error ?? issuesQuery.error}
                onRetry={() => {
                  void visitsQuery.refetch()
                  void issuesQuery.refetch()
                }}
                collaborators={collaboratorsQuery.data ?? []}
                canEdit={canEdit}
                canDelete={canDelete}
                isEmObra={isEmObra}
                onPhotoClick={handlePhotoClick}
              />
            )}

            {activeTab === 'pendencias' && (
              <PendenciasTab
                project={project}
                issues={issues}
                isLoading={issuesQuery.isLoading}
                error={issuesQuery.error}
                onRetry={() => void issuesQuery.refetch()}
                collaborators={collaboratorsQuery.data ?? []}
                canEdit={canEdit}
                isEmObra={isEmObra}
                onPhotoClick={handlePhotoClick}
              />
            )}

            {activeTab === 'fotos' && (
              <FotosTab
                visits={visits}
                issues={issues}
                isLoading={visitsQuery.isLoading || issuesQuery.isLoading}
                error={visitsQuery.error ?? issuesQuery.error}
                onRetry={() => {
                  void visitsQuery.refetch()
                  void issuesQuery.refetch()
                }}
                onPhotoClick={handlePhotoClick}
              />
            )}
          </WindowBody>

      {/* Entry Form (Timeline) */}
      <DiaryEntryForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={editingEntry}
        collaborators={collaboratorsQuery.data ?? []}
        isLoading={createMutation.isPending || updateMutation.isPending}
      />

      {/* Delete confirm */}
      <AlertDialog
        open={deleteDialog.open}
        onOpenChange={(value) => setDeleteDialog({ ...deleteDialog, open: value })}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir registro?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir "{deleteDialog.entry?.title}"? Esta ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Lightbox */}
      {lightbox.index !== null && (
        <PhotoLightbox
          photos={lightbox.photos}
          currentIndex={lightbox.index}
          caption={lightbox.caption}
          onClose={closeLightbox}
          onNavigate={(index) => setLightbox((current) => ({ ...current, index }))}
        />
      )}
    </>
  )
}
