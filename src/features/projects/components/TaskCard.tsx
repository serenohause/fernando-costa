import { useEffect, useRef, useState, type ReactNode } from 'react'
import { format, parseISO } from 'date-fns'
import {
  ArrowRightLeft,
  Calendar,
  Check,
  ClipboardCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  User,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { WindowBody } from '@/components/shared/detail-window'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Meter } from '@/components/ui/meter'
import { Textarea } from '@/components/ui/textarea'
import AvatarPicture from '@/features/profile/components/AvatarPicture'
import type { Collaborator } from '@/features/team/types'
import { tagStyleOf } from '@/features/kanban/types'
import type { ReviewMarkTemplate } from '@/features/kanban/review-marks'
import { COLLABORATOR_ROLE, labelOf } from '@/lib/enums'
import {
  describeTaskError,
  useAddChecklistItem,
  useDeleteChecklistItem,
  useTaskEvents,
  useToggleChecklistItemAssignee,
  useUpdateChecklistItem,
  useUpdateTaskFields,
  type TaskEventRow,
} from '../hooks'
import { groupChecklistBySection } from '../checklist-templates'
import { initialsOf } from '../initials'
import { describeTaskHistory, type TaskHistoryLine } from '../task-events'
import type { StageOption } from '../flow'
import type { PhaseKey } from '@/lib/enums'
import type { TaskChecklistItem, TaskPhaseMove, TaskRow } from '../types'
import MoveBlockedAlert from './MoveBlockedAlert'
import TaskStageRow, { type StageRowValue } from './TaskStageRow'

/*
  O CARTÃO ABERTO — no formato do Trello, a pedido do usuário: "não é um modal de
  editar tarefas que eu quero, é um modal estilo Trello, com os objetivos da
  tarefa e mais detalhes".

  A diferença para um formulário é o que manda na tela. Aqui o conteúdo é o
  assunto: título grande, descrição, os OBJETIVOS (o checklist) e a ATIVIDADE; os
  dados de controle (responsável, status, prazo, prioridade) são linhas numa
  coluna lateral de detalhes, com as ações discretas no pé dela. E nada "abre edição" — cada coisa se
  muda no lugar: clica no título e escreve, clica na descrição e escreve, marca e
  adiciona objetivo ali mesmo.

  AS REGRAS DE QUADRO NÃO MORAM AQUI. Rótulo de etapa, cor de status, quais status
  a etapa oferece e o que é atraso vêm prontos do TaskKanban. Este arquivo decide
  só o desenho, e os gestos novos (título, descrição, prazo e objetivos) passam
  pelos hooks de `../hooks`.

  MORA NA JANELA DE DETALHE desde o padrão de janelas (prototypes/janelas.html,
  "FICHA DA TAREFA"): a ficha `tarefa` (fichas/TarefaFicha.tsx) desenha o
  cabeçalho e o rodapé da janela, e este arquivo, o corpo — conteúdo à esquerda,
  detalhes numa lateral de 15rem. As ações que ficavam no pé da lateral (Diário,
  Todos os campos, Excluir) foram para o rodapé da janela, como no protótipo.

  SEM DropdownMenu AQUI DENTRO: ele abre em z-index 10000 e a janela fica em
  50001, então abriria por baixo, invisível. As listas da coluna lateral são
  Popover (99999).
*/

export type TagOffer = { key: string; label: string; dotClass: string; activeClass: string }

/*
  A ETAPA DO CARTÃO (prototypes/fluxo-etapa.html): o que o seletor oferece e
  como cada etapa se desenha. Tudo vem pronto da ficha, que lê o quadro; a
  gravação é a do arraste (`useTaskCardActions().moveTask`).
*/
export type TaskStage = {
  value: StageRowValue
  options: StageOption[]
  phaseLabel: (phase: PhaseKey | null) => string
  /* Cor da coluna → classe do ponto (COLUMN_COLORS.swatch). */
  swatchOf: (color: string) => string
  /* O histórico guarda RÓTULOS da época; o ponto do realce acha a coluna por
     eles, e o que não acha fica cinza. */
  swatchOfLabel: (label: string | null) => string
  onMove: (move: TaskPhaseMove, callbacks: { onSuccess: () => void; onSettled: () => void }) => void
}

type Props = {
  /* A tarefa vem do cache vivo: o toggle do checklist e a edição no lugar são
     otimistas, e uma cópia congelada no clique mostraria o antes. */
  task: TaskRow
  priorityLabel: string
  priorityClass: string
  progress: number | null
  checklist: TaskChecklistItem[]
  /* Os botões de sinalização de revisão da ETAPA em que a tarefa está (0131).
     Lista vazia é o estado de toda etapa que não pede revisão, e aí o objetivo
     de ambiente fica só com o check, como antes. */
  reviewMarks: ReviewMarkTemplate[]
  tag: { label: string; badgeClass: string; Icon: LucideIcon } | null
  tagOptions: TagOffer[]
  responsibles: Collaborator[]
  isOverdue: boolean
  canEdit: boolean
  stage: TaskStage
  onToggleChecklistItem: (item: TaskChecklistItem) => void
  /* `null` desmarca a revisão. Ver `useSetChecklistReviewMark`. */
  onSetReviewMark: (item: TaskChecklistItem, mark: ReviewMarkTemplate | null) => void
  onChangeResponsible: (collaboratorId: string) => void
  onSetOperationalTag: (tag: string | null) => void
}

/*
  O TÍTULO EDITÁVEL, para o cabeçalho da janela: o título da janela é o próprio
  campo, e um segundo título escondido diria a mesma coisa duas vezes ao leitor
  de tela.
*/
export function TaskCardTitle({ task, canEdit }: { task: TaskRow; canEdit: boolean }) {
  const updateFields = useUpdateTaskFields()
  return (
    <InlineTitle
      value={task.title}
      canEdit={canEdit}
      onSave={(title) =>
        updateFields(
          { id: task.id, patch: { title } },
          {
            onError: (error) => toast.error('Não foi possível salvar: ' + describeTaskError(error)),
          },
        )
      }
    />
  )
}

export default function TaskCard({
  task,
  priorityLabel,
  priorityClass,
  progress,
  checklist,
  reviewMarks,
  tag,
  tagOptions,
  responsibles,
  isOverdue,
  canEdit,
  stage,
  onToggleChecklistItem,
  onSetReviewMark,
  onChangeResponsible,
  onSetOperationalTag,
}: Props) {
  const updateFields = useUpdateTaskFields()
  const addItem = useAddChecklistItem()
  const deleteItem = useDeleteChecklistItem()
  const updateItem = useUpdateChecklistItem()
  const toggleAssignee = useToggleChecklistItemAssignee()

  /* Prazo do objetivo (migration 0098). Nulo remove. */
  const salvarItem = (item: TaskChecklistItem, patch: { due_date?: string | null }) =>
    updateItem(
      { id: item.id, patch },
      {
        onError: (error) =>
          toast.error('Não foi possível alterar o objetivo: ' + describeTaskError(error)),
      },
    )
  const activityQuery = useTaskEvents(task.id)

  const [adding, setAdding] = useState(false)
  const addInputRef = useRef<HTMLInputElement>(null)

  /*
    O SELETOR DE ETAPA. A escolha trancada não grava nada: abre o aviso rosa do
    quadro no topo do cartão e acende os objetivos. O aviso guarda só o DESTINO
    e relê a trava a cada render — marcar o último objetivo que faltava o fecha
    sozinho, e a lista do que falta acompanha cada marcação.
  */
  const [savingStage, setSavingStage] = useState(false)
  const [stageFlash, setStageFlash] = useState(false)
  const [blockedTo, setBlockedTo] = useState<PhaseKey | null>(null)
  const [blockTick, setBlockTick] = useState(0)
  /* Os ids do histórico no instante da mudança: o que chegar depois acende. */
  const [feedMark, setFeedMark] = useState<Set<string> | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const objectivesRef = useRef<HTMLDivElement>(null)

  const blockedOutcome = stage.options.find((option) => option.key === blockedTo)?.outcome
  const blockAlert = blockedOutcome?.kind === 'blocked' ? blockedOutcome : null

  useEffect(() => {
    if (blockTick === 0) return
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    alertRef.current?.scrollIntoView({ block: 'nearest', behavior: reduzido ? 'auto' : 'smooth' })
    const objetivos = objectivesRef.current
    if (objetivos) {
      objetivos.classList.remove('motion-safe:animate-flash-section')
      void objetivos.offsetWidth
      objetivos.classList.add('motion-safe:animate-flash-section')
    }
  }, [blockTick])

  useEffect(() => {
    if (!stageFlash) return
    const timer = setTimeout(() => setStageFlash(false), 1200)
    return () => clearTimeout(timer)
  }, [stageFlash])

  useEffect(() => {
    if (!feedMark || savingStage) return
    const timer = setTimeout(() => setFeedMark(null), 5000)
    return () => clearTimeout(timer)
  }, [feedMark, savingStage])

  const escolherEtapa = (option: StageOption) => {
    if (option.current || !option.outcome) return
    if (option.outcome.kind === 'blocked') {
      setBlockedTo(option.key)
      setBlockTick((tick) => tick + 1)
      return
    }
    setBlockedTo(null)
    setSavingStage(true)
    setFeedMark(new Set((activityQuery.data ?? []).map((entry) => entry.id)))
    stage.onMove(option.outcome.move, {
      onSuccess: () => {
        toast.success(`Tarefa movida para “${option.label}”`)
        setStageFlash(true)
      },
      onSettled: () => setSavingStage(false),
    })
  }

  const done = checklist.filter((item) => item.is_completed).length
  const percent = checklist.length === 0 ? 0 : Math.round((done / checklist.length) * 100)

  const salvar = (patch: Parameters<typeof updateFields>[0]['patch'], sucesso?: string) =>
    updateFields(
      { id: task.id, patch },
      {
        onSuccess: () => sucesso && toast.success(sucesso),
        onError: (error) => toast.error('Não foi possível salvar: ' + describeTaskError(error)),
      },
    )

  const abrirAdicionar = () => {
    setAdding(true)
    /* Espera o input existir antes de focar. */
    setTimeout(() => addInputRef.current?.focus(), 0)
  }

  const pickerItem =
    'w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-sm hover:bg-elevated'

  /*
    O CORPO ROLA INTEIRO, como em toda ficha: no desktop, conteúdo e lateral
    lado a lado (a lateral estica até o fim); abaixo de 48rem, a lateral sobe
    para antes do conteúdo em duas colunas — depois de quinze objetivos ninguém
    rolaria até ela.
  */
  return (
    <WindowBody className="gap-0 px-0 pt-0 pb-0 max-sm:px-0 max-sm:pt-0 md:grid md:grid-cols-[minmax(0,1fr)_15rem] md:items-start">
          {/* ── Conteúdo ────────────────────────────────────────────────── */}
          <div className="min-w-0 flex flex-col gap-8 px-6 pt-5 pb-6 max-sm:px-4 max-sm:pt-4">
            {blockAlert && (
              <MoveBlockedAlert
                ref={alertRef}
                alert={blockAlert}
                phaseLabel={stage.phaseLabel}
                onClose={() => setBlockedTo(null)}
              />
            )}

            <Section title="Descrição">
              <InlineDescription
                value={task.description}
                canEdit={canEdit}
                onSave={(description) => salvar({ description })}
              />
            </Section>

            <div ref={objectivesRef} className="rounded-md">
            <Section
              title="Objetivos"
              aside={
                checklist.length > 0 ? (
                  <span className="flex items-center gap-2">
                    <Meter value={percent} size={6} className="w-20" label="Objetivos concluídos" />
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {done}/{checklist.length}
                    </span>
                  </span>
                ) : null
              }
            >
              {/* Agrupado pela seção que o objetivo tinha no modelo quando nasceu
                  na tarefa (0099). Tarefa sem seção nenhuma é um grupo só, sem
                  cabeçalho — o cartão de antes. */}
              <div className="space-y-4">
                {groupChecklistBySection(checklist).map((grupo) => (
                  <div key={grupo.name ?? 'sem-secao'}>
                    {grupo.name !== null && (
                      <div className="flex items-center gap-2 mb-1">
                        <p className="flex-1 min-w-0 truncate text-sm font-medium text-foreground">
                          {grupo.name}
                        </p>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {grupo.items.filter((item) => item.is_completed).length}/{grupo.items.length}
                        </span>
                      </div>
                    )}
                    <div className="space-y-0.5 -mx-2">
                      {grupo.items.map((item) => (
                  <ObjectiveRow
                    key={item.id}
                    item={item}
                    canEdit={canEdit}
                    responsibles={responsibles}
                    /* Os botões só valem para objetivo de AMBIENTE (0131): é
                       `room_id` que diz qual é, e quem decidiu esse recorte foi
                       o escritório. */
                    reviewMarks={item.room_id ? reviewMarks : []}
                    onSetReviewMark={(mark) => onSetReviewMark(item, mark)}
                    onToggle={() => onToggleChecklistItem(item)}
                    onToggleAssignee={(collaboratorId, assign) =>
                      toggleAssignee(
                        { item, collaboratorId, assign },
                        {
                          onError: (error) =>
                            toast.error(
                              'Não foi possível alterar o responsável: ' + describeTaskError(error),
                            ),
                        },
                      )
                    }
                    onDue={(due) => salvarItem(item, { due_date: due })}
                    onRemove={() =>
                      deleteItem(
                        { id: item.id, isRequired: item.is_required },
                        {
                          onError: (error) =>
                            toast.error('Não foi possível remover: ' + describeTaskError(error)),
                        },
                      )
                    }
                  />
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* A palavra "obrigatório" em cada linha virava ruído — quase todo
                  objetivo padrão é. Fica um asterisco e esta legenda. */}
              {checklist.some((item) => item.is_required) && (
                <p className="mt-2 text-xs text-faint">* obrigatório para avançar de etapa</p>
              )}

              {checklist.length === 0 && !adding && (
                <p className="text-sm text-muted-foreground">Nenhum objetivo nesta etapa ainda.</p>
              )}

              {canEdit &&
                (adding ? (
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const input = addInputRef.current
                      if (!input || !input.value.trim()) return
                      const titulo = input.value
                      addItem.mutate(
                        {
                          taskId: task.id,
                          phase: task.phase,
                          title: titulo,
                          displayOrder:
                            checklist.reduce((maior, item) => Math.max(maior, item.display_order ?? 0), 0) + 1,
                        },
                        {
                          /* Como no Trello: o campo fica aberto e vazio para o
                             próximo objetivo. */
                          onSuccess: () => {
                            input.value = ''
                            input.focus()
                          },
                          onError: (error) =>
                            toast.error('Não foi possível adicionar: ' + describeTaskError(error)),
                        },
                      )
                    }}
                  >
                    <Input
                      ref={addInputRef}
                      data-inline-edit
                      placeholder="Descreva o objetivo"
                      maxLength={300}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          /* Esc fecha só o campo, e não o cartão inteiro. */
                          event.stopPropagation()
                          setAdding(false)
                        }
                      }}
                    />
                    <div className="flex items-center gap-2">
                      <Button type="submit" size="sm" disabled={addItem.isPending}>
                        Adicionar
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                        Cancelar
                      </Button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={abrirAdicionar}
                    className="mt-1 -mx-2 flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-elevated"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar objetivo
                  </button>
                ))}
            </Section>
            </div>

            <div className="border-t border-border pt-8">
              <Section title="Atividade">
                <ActivityFeed
                  isLoading={activityQuery.isLoading}
                  isError={activityQuery.isError}
                  entries={activityQuery.data ?? []}
                  currentPhaseLabel={stage.phaseLabel(task.phase)}
                  finishedLabel={stage.phaseLabel('finished')}
                  swatchOfLabel={stage.swatchOfLabel}
                  freshMark={feedMark}
                />
              </Section>
            </div>
          </div>

          {/*
            ── Detalhes ──────────────────────────────────────────────────────
            UM LUGAR SÓ PARA CADA DADO. Antes o responsável, o status e o prazo
            apareciam duas vezes: como chips no topo e como botões "Adicionar ao
            cartão" na lateral. Agora cada um é uma linha, e é a própria linha que
            se clica para trocar.
          */}
          <aside className="order-first md:order-none md:self-stretch border-b md:border-b-0 md:border-l border-border bg-elevated/40 grid grid-cols-2 gap-x-4 gap-y-2 px-6 py-4 max-sm:p-4 md:flex md:flex-col md:gap-3 md:p-5">
              <DetailRow label="Responsável" canEdit={canEdit} value={
                task.responsible ? (
                  <span className="flex items-center gap-2 min-w-0">
                    <Avatar name={task.responsible.name} avatarPath={task.responsible.avatar_path} size="sm" />
                    <span className="truncate">{task.responsible.name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem responsável</span>
                )
              }>
                {(fechar) => (
                  <div className="max-h-64 overflow-y-auto -m-1">
                    {responsibles.map((collaborator) => (
                      <button
                        key={collaborator.id}
                        type="button"
                        onClick={() => {
                          onChangeResponsible(collaborator.id)
                          fechar()
                        }}
                        className={pickerItem}
                      >
                        <Avatar name={collaborator.name} avatarPath={collaborator.avatar_path} />
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-foreground">{collaborator.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {labelOf(COLLABORATOR_ROLE, collaborator.role)}
                          </span>
                        </span>
                        {task.responsible_id === collaborator.id && (
                          <Check className="w-4 h-4 text-foreground" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </DetailRow>

              {/* A etapa logo ACIMA do status: o status oferecido depende dela. */}
              <TaskStageRow
                value={stage.value}
                options={stage.options}
                swatchOf={stage.swatchOf}
                canEdit={canEdit}
                saving={savingStage}
                flash={stageFlash}
                tagLabel={tag?.label ?? null}
                phaseLabel={stage.phaseLabel}
                onChoose={escolherEtapa}
              />

              {/* Status só existe onde a ETAPA oferece — a mesma oferta do ⋮. Um
                  status já marcado continua visível mesmo que a etapa deixe de
                  oferecê-lo. */}
              {(tagOptions.length > 0 || tag) && (
                <DetailRow label="Status" canEdit={canEdit && tagOptions.length > 0} value={
                  tag ? (
                    <Badge variant="outline" className={`${tag.badgeClass} font-medium`}>
                      <tag.Icon className="w-3 h-3 mr-1" />
                      {tag.label}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">Nenhum</span>
                  )
                }>
                  {(fechar) => (
                    <div className="-m-1">
                      {[{ key: null as string | null, label: 'Sem status', dotClass: 'bg-transparent border border-border', activeClass: '' }, ...tagOptions].map(
                        (option) => (
                          <button
                            key={option.key ?? 'nenhum'}
                            type="button"
                            onClick={() => {
                              onSetOperationalTag(option.key)
                              fechar()
                            }}
                            className={pickerItem}
                          >
                            <span className={`w-2.5 h-2.5 rounded-full ${option.dotClass}`} />
                            <span className="flex-1 text-foreground">{option.label}</span>
                            {task.operational_tag === option.key && (
                              <Check className="w-4 h-4 text-foreground" />
                            )}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </DetailRow>
              )}

              {/*
                INÍCIO E PRAZO, OS DOIS. O campo já existia em `tasks` e no
                formulário, e o histórico já registrava mudança nele; só o painel
                não mostrava. Quem abre o cartão precisa das duas pontas: quando
                começar e quando entregar.

                O rótulo é "Início" porque é assim que o sistema original chama
                (TaskForm.jsx:198), e não uma palavra nova escolhida aqui.

                Sem a marca de atraso que o prazo tem: começar tarde não é o
                mesmo que entregar tarde, e inventar um segundo vermelho na tela
                diria algo que ninguém decidiu.
              */}
              <DetailRow label="Início" canEdit={canEdit} value={
                task.start_date ? (
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    {format(parseISO(task.start_date), 'dd/MM/yyyy')}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem data</span>
                )
              }>
                {(fechar) => (
                  <DuePicker
                    value={task.start_date}
                    onSave={(inicio) => {
                      salvar(
                        { start_date: inicio },
                        inicio ? 'Início atualizado' : 'Início removido',
                      )
                      fechar()
                    }}
                  />
                )}
              </DetailRow>

              <DetailRow label="Prazo" canEdit={canEdit} value={
                task.due_date ? (
                  <span
                    className={`flex flex-wrap items-center gap-x-1.5 ${
                      isOverdue && !tag ? 'text-rose-600 dark:text-rose-400 font-medium' : ''
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    {format(parseISO(task.due_date), 'dd/MM/yyyy')}
                    {isOverdue && !tag && <span className="text-xs font-normal">· atrasada</span>}
                    {/* A tag pausa o prazo no quadro; aqui a data aparece, mas diz por quê não conta. */}
                    {tag && <span className="text-xs text-muted-foreground">· pausado</span>}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem prazo</span>
                )
              }>
                {(fechar) => (
                  <DuePicker
                    value={task.due_date}
                    onSave={(due) => {
                      salvar({ due_date: due }, due ? 'Prazo atualizado' : 'Prazo removido')
                      fechar()
                    }}
                  />
                )}
              </DetailRow>

              {/* Prioridade se muda em "Todos os campos": é planejamento, não o dia
                  a dia do cartão. */}
              <DetailRow label="Prioridade" canEdit={false} value={
                <Badge variant="outline" className={priorityClass}>
                  {priorityLabel}
                </Badge>
              } />

              {progress != null && (
                <DetailRow label="Projeto" canEdit={false} value={
                  <span className="flex items-center gap-2 w-full">
                    <Meter value={progress} size={6} className="flex-1" label="Progresso do projeto" />
                    <span className="text-xs text-muted-foreground tabular-nums">{progress}%</span>
                  </span>
                } />
              )}
          </aside>
    </WindowBody>
  )
}

/* ── Peças ────────────────────────────────────────────────────────────── */

function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <div className="flex items-center gap-3 mb-3">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground flex-1">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

/*
  UMA LINHA DE DETALHE: rótulo pequeno em cima, valor embaixo — lado a lado não
  cabia nome, status e prazo "pausado" numa lateral estreita. Quem pode editar
  clica no valor e escolhe num Popover; quem só lê vê o mesmo valor, parado.
*/
function DetailRow({
  label,
  value,
  canEdit,
  children,
}: {
  label: string
  value: ReactNode
  canEdit: boolean
  children?: (fechar: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const conteudo = (
    <>
      <span className="block text-xs text-muted-foreground mb-1">{label}</span>
      <span className="flex min-w-0 min-h-6 items-center text-sm text-foreground">{value}</span>
    </>
  )

  if (!canEdit || !children) {
    return <div className="px-2 py-1 -mx-2">{conteudo}</div>
  }

  /*
    `modal` NÃO É ENFEITE: sem ele a lista de dentro do popover não rola.

    Este popover vive dentro de um Dialog MODAL, e diálogo modal da Radix tranca
    a rolagem com `react-remove-scroll`, que bloqueia a roda do mouse em tudo
    que estiver FORA do conteúdo do diálogo. O popover é portalado para o fim do
    body, ou seja, fora dele. Medido: `dialogo.contains(lista)` é falso.

    Com 20 colaboradores a lista de responsáveis tem 256px de altura para 960px
    de conteúdo, precisa rolar, e uma RODA DE MOUSE DE VERDADE deixava
    `scrollTop` em zero. Vale registrar que `scrollTop = 300` forçado por script
    funcionava: o elemento sempre foi rolável, o que estava bloqueado era o
    gesto. Teste que force `scrollTop` não pega este defeito.

    Com `modal`, o popover instala a própria trava, e a do topo da pilha é a que
    manda: o conteúdo dele passa a ser o que pode rolar. Vale para TODAS as
    linhas deste painel, não só a de responsável, porque todas são este mesmo
    componente. `ObjectivePopover` leva o mesmo pelo mesmo motivo.
  */
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Alterar ${label.toLowerCase()}`}
          className="w-[calc(100%+1rem)] block px-2 py-1 -mx-2 rounded-md text-left hover:bg-muted data-[state=open]:bg-muted focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
        >
          {conteudo}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="text-xs font-medium text-muted-foreground px-1 pb-2 mb-1 border-b border-border text-center">
          {label}
        </p>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

/* "moveu de ●“X” para ●“Y”" — o ponto é a cor da coluna (realce do protótipo). */
function MoveText({
  move,
  swatchOfLabel,
}: {
  move: NonNullable<TaskHistoryLine<unknown>['move']>
  swatchOfLabel: (label: string | null) => string
}) {
  const etapa = (label: string) => (
    <span className="inline-flex items-baseline gap-[0.3125rem] font-medium">
      <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 -translate-y-px ${swatchOfLabel(label)}`} />
      “{label}”
    </span>
  )
  return move.from ? (
    <>
      moveu de {etapa(move.from)} para {etapa(move.to)}
    </>
  ) : (
    <>moveu para {etapa(move.to)}</>
  )
}

/* A foto do colaborador quando ele tem uma; as iniciais quando não. */
function Avatar({
  name,
  avatarPath,
  size = 'md',
}: {
  name: string
  avatarPath: string | null | undefined
  size?: 'sm' | 'md'
}) {
  return (
    <span title={name} className="inline-flex shrink-0">
      <AvatarPicture
        avatarPath={avatarPath}
        name={name}
        size={size === 'sm' ? 24 : 28}
        initials={initialsOf(name)}
        initialClassName="text-soft"
      />
    </span>
  )
}

/*
  O TÍTULO EDITÁVEL NO LUGAR. Clica e vira campo; Enter ou sair do campo grava,
  Esc desfaz. Título vazio não grava — volta ao que era, em vez de mandar ao
  banco uma recusa que o próprio campo já sabe que viria.
*/
function InlineTitle({
  value,
  canEdit,
  onSave,
}: {
  value: string
  canEdit: boolean
  onSave: (title: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  const concluir = () => {
    setEditing(false)
    const novo = draft.trim()
    if (!novo || novo === value) {
      setDraft(value)
      return
    }
    onSave(novo)
  }

  /* Mora DENTRO do título da janela (DialogPrimitive.Title, um h2): o tamanho
     e o peso vêm de lá, e aqui não entra outro cabeçalho. */
  if (!canEdit) return <>{value}</>

  if (editing) {
    return (
      <Textarea
        autoFocus
        data-inline-edit
        value={draft}
        rows={2}
        maxLength={300}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={concluir}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            concluir()
          }
          if (event.key === 'Escape') {
            event.stopPropagation()
            setDraft(value)
            setEditing(false)
          }
        }}
        className="text-[1.375rem] leading-[1.3] font-semibold tracking-[-0.015em] resize-none -mx-2 px-2 max-sm:text-[1.1875rem]"
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="text-left [font:inherit] text-inherit tracking-inherit [overflow-wrap:anywhere] rounded -mx-1 px-1 hover:bg-elevated"
    >
      {value}
    </button>
  )
}

/*
  A DESCRIÇÃO EDITÁVEL NO LUGAR — com botão de salvar, e não gravação ao sair do
  campo: descrição é texto longo, e sair sem querer (um clique fora) perderia um
  parágrafo ou gravaria um rascunho.
*/
function InlineDescription({
  value,
  canEdit,
  onSave,
}: {
  value: string | null
  canEdit: boolean
  onSave: (description: string | null) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value ?? '')

  useEffect(() => {
    if (!editing) setDraft(value ?? '')
  }, [value, editing])

  if (editing) {
    return (
      <div className="space-y-2">
        <Textarea
          autoFocus
          data-inline-edit
          rows={5}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              setEditing(false)
            }
          }}
          placeholder="Adicione uma descrição mais detalhada…"
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              onSave(draft.trim() ? draft : null)
              setEditing(false)
            }}
          >
            Salvar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        </div>
      </div>
    )
  }

  if (value) {
    return canEdit ? (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="w-full text-left text-sm text-soft whitespace-pre-line rounded-md -mx-2 px-2 py-1 hover:bg-elevated"
      >
        {value}
      </button>
    ) : (
      <p className="text-sm text-soft whitespace-pre-line">{value}</p>
    )
  }

  return canEdit ? (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="w-full text-left text-sm text-muted-foreground bg-elevated hover:bg-muted rounded-md px-3 py-3 transition-colors"
    >
      Adicione uma descrição mais detalhada…
    </button>
  ) : (
    <p className="text-sm text-muted-foreground">Sem descrição.</p>
  )
}

/*
  UM OBJETIVO, com os botões de responsável e prazo ao lado — o item do checklist
  do Trello.

  DINÂMICO nos dois sentidos pedidos:
  - SEM responsável ou prazo, os botões (pessoa e relógio) só aparecem ao passar o
    mouse, para a lista não virar uma fileira de ícones vazios. No celular não há
    "passar o mouse", então lá eles ficam sempre visíveis.
  - COM responsáveis ou prazo, o botão dá lugar ao valor — os avatares e a data —
    e é o próprio valor que se clica para trocar ou remover.

  VÁRIOS RESPONSÁVEIS POR OBJETIVO (migration 0103), como os membros de um item
  do Trello: o menu marca e desmarca nomes e NÃO fecha a cada clique, porque
  escolher duas pessoas são dois cliques.

  O PRAZO DO OBJETIVO É SÓ DELE: vermelho quando venceu e o objetivo não foi
  cumprido, verde quando foi cumprido, neutro no resto. A tarefa não fica
  atrasada por causa dele (ver a migration 0098).
*/
function ObjectiveRow({
  item,
  canEdit,
  responsibles,
  reviewMarks,
  onSetReviewMark,
  onToggle,
  onToggleAssignee,
  onDue,
  onRemove,
}: {
  item: TaskChecklistItem
  canEdit: boolean
  responsibles: Collaborator[]
  reviewMarks: ReviewMarkTemplate[]
  onSetReviewMark: (mark: ReviewMarkTemplate | null) => void
  onToggle: () => void
  onToggleAssignee: (collaboratorId: string, assign: boolean) => void
  onDue: (due: string | null) => void
  onRemove: () => void
}) {
  const assignedIds = (item.assignees ?? []).map((assignee) => assignee.collaborator_id)
  /* Quem está na lista de responsáveis do escritório aparece com nome e foto; o
     que sobra é gente desligada ou fora da lista — o objetivo continua com dono,
     e a tela diz isso com um ícone em vez de sumir com ele. */
  const assignados = assignedIds.flatMap((id) => {
    const encontrado = responsibles.find((collaborator) => collaborator.id === id)
    return encontrado ? [encontrado] : []
  })
  const desconhecidos = assignedIds.length - assignados.length
  const hoje = format(new Date(), 'yyyy-MM-dd')
  const vencido = Boolean(item.due_date && item.due_date < hoje && !item.is_completed)

  /* Botão vazio: some até o hover no desktop, fica visível no celular e enquanto
     o popover dele estiver aberto. */
  const vazio =
    'md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'

  return (
    <div className="group flex items-start gap-3 px-2 py-1.5 rounded-md hover:bg-elevated">
      <Checkbox
        checked={item.is_completed}
        disabled={!canEdit}
        onCheckedChange={onToggle}
        className="mt-0.5"
        aria-label={`Marcar ${item.title}`}
      />
      <span
        className={`text-sm flex-1 min-w-0 ${
          item.is_completed ? 'line-through text-faint' : 'text-foreground'
        }`}
      >
        {item.title}
        {/* Obrigatório é o que trava o avanço de etapa — vale saber qual é antes
            de arrastar o cartão. */}
        {item.is_required && (
          <span className="ml-1 text-muted-foreground" title="Obrigatório para avançar de etapa">
            *<span className="sr-only"> obrigatório</span>
          </span>
        )}
      </span>

      <div className="flex items-center gap-1 shrink-0">
        {/* ── Revisão do ambiente (0131) ──
            Um elemento só na linha, nos dois estados: "Revisar" abre o menu, e
            o crachá do que foi marcado abre o mesmo menu para trocar ou limpar.
            Ver o cabeçalho de `ReviewMarkControl`. */}
        {reviewMarks.length > 0 && (
          <ReviewMarkControl
            item={item}
            marks={reviewMarks}
            canEdit={canEdit}
            responsibles={responsibles}
            onSet={onSetReviewMark}
          />
        )}

        {/* ── Prazo ── */}
        {(item.due_date || canEdit) && (
          <ObjectivePopover
            label="Prazo do objetivo"
            disabled={!canEdit}
            trigger={
              item.due_date ? (
                <span
                  className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded tabular-nums ${
                    item.is_completed
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                      : vencido
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 font-medium'
                        : 'bg-elevated text-soft border border-border'
                  }`}
                  title={vencido ? 'Prazo do objetivo vencido' : 'Prazo do objetivo'}
                >
                  <Clock className="w-3 h-3" />
                  {format(parseISO(item.due_date), 'dd/MM')}
                </span>
              ) : (
                <span
                  className={`flex items-center justify-center w-6 h-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted ${vazio}`}
                  title="Definir prazo"
                >
                  <Clock className="w-3.5 h-3.5" />
                </span>
              )
            }
          >
            {(fechar) => (
              <DuePicker
                value={item.due_date}
                onSave={(due) => {
                  onDue(due)
                  fechar()
                }}
              />
            )}
          </ObjectivePopover>
        )}

        {/* ── Responsáveis ── */}
        {(assignedIds.length > 0 || canEdit) && (
          <ObjectivePopover
            label="Responsáveis pelo objetivo"
            disabled={!canEdit}
            trigger={
              assignedIds.length > 0 ? (
                /* Pilha de avatares: três e o resto vira "+N", para a linha do
                   objetivo não virar uma fileira de fotos. */
                <span className="flex items-center -space-x-1.5">
                  {assignados.slice(0, 3).map((collaborator) => (
                    <Avatar
                      key={collaborator.id}
                      name={collaborator.name}
                      avatarPath={collaborator.avatar_path}
                      size="sm"
                    />
                  ))}
                  {desconhecidos > 0 && (
                    <span
                      className="w-6 h-6 rounded-full bg-elevated border border-border flex items-center justify-center text-muted-foreground"
                      title="Colaborador inativo"
                    >
                      <User className="w-3 h-3" />
                    </span>
                  )}
                  {assignados.length > 3 && (
                    <span className="w-6 h-6 rounded-full bg-elevated border border-border text-[10px] font-semibold text-soft flex items-center justify-center">
                      +{assignados.length - 3}
                    </span>
                  )}
                </span>
              ) : (
                <span
                  className={`flex items-center justify-center w-6 h-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted ${vazio}`}
                  title="Atribuir responsável"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </span>
              )
            }
          >
            {() => (
              <div className="max-h-64 overflow-y-auto -m-1">
                {responsibles.map((collaborator) => {
                  const marcado = assignedIds.includes(collaborator.id)
                  return (
                    <button
                      key={collaborator.id}
                      type="button"
                      /* O menu fica aberto: marcar duas pessoas são dois cliques. */
                      onClick={() => onToggleAssignee(collaborator.id, !marcado)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-sm hover:bg-elevated"
                    >
                      <Avatar name={collaborator.name} avatarPath={collaborator.avatar_path} />
                      <span className="flex-1 min-w-0">
                        <span className="block truncate text-foreground">{collaborator.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {labelOf(COLLABORATOR_ROLE, collaborator.role)}
                        </span>
                      </span>
                      {marcado && <Check className="w-4 h-4 text-foreground" />}
                    </button>
                  )
                })}
                {assignedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const id of assignedIds) onToggleAssignee(id, false)
                    }}
                    className="w-full mt-1 pt-2 border-t border-border px-2 py-1.5 rounded text-left text-sm text-muted-foreground hover:text-foreground hover:bg-elevated"
                  >
                    Remover todos
                  </button>
                )}
              </div>
            )}
          </ObjectivePopover>
        )}

        {/* Obrigatório não tem "x": removê-lo seria pular a trava sem cumprir
            nada. O hook recusa também, mas a tela não oferece. */}
        {canEdit && !item.is_required && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remover ${item.title}`}
            className={`flex items-center justify-center w-6 h-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted ${vazio}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

/*
  O BOTÃO DE REVISÃO DE UM AMBIENTE (migration 0131).

  UM GESTO, UM BOTÃO. A primeira versão desta tela mostrava TODOS os botões da
  etapa lado a lado enquanto o ambiente não tivesse marca — três ambientes com
  três opções cada viravam nove crachás coloridos na mesma lista, e o escritório
  pediu o contrário: "um botão que abre um menuzinho, fica menos poluído".

  Então são dois estados, e os dois têm um só elemento na linha:

    sem marca    um botão discreto ("Revisar") que abre o menu com as opções.
    marcado      o crachá do que foi escolhido, que abre o MESMO menu para
                 trocar ou limpar.

  Quem não edita vê o crachá quando existe e não vê botão nenhum quando não
  existe — botão que não faz nada é pior que botão ausente.

  A COR E O TEXTO DO CRACHÁ SAEM DA LINHA DA TAREFA, não do cadastro: eles foram
  copiados na marcação, e é o que permite renomear ou apagar o botão em
  Configurações sem reescrever revisão antiga (cabeçalho da 0131). Por isso o
  crachá aparece mesmo quando o botão não existe mais na etapa.

  MARCAR NÃO CONCLUI o objetivo: o check é outro gesto, e é ele que trava o
  avanço de etapa.
*/
function ReviewMarkControl({
  item,
  marks,
  canEdit,
  responsibles,
  onSet,
}: {
  item: TaskChecklistItem
  marks: ReviewMarkTemplate[]
  canEdit: boolean
  responsibles: Collaborator[]
  onSet: (mark: ReviewMarkTemplate | null) => void
}) {
  const marcado = item.review_mark_label
  const quem = responsibles.find((collaborator) => collaborator.id === item.review_marked_by_id)
  const quando = item.review_marked_at ? format(parseISO(item.review_marked_at), 'dd/MM/yyyy') : null
  const rastro = [quem?.name, quando].filter(Boolean).join(' · ')

  /* Sem marca e sem permissão não há o que desenhar. */
  if (!marcado && !canEdit) return null

  const trigger = marcado ? (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${tagStyleOf(item.review_mark_color ?? 'slate').badge}`}
      title={rastro ? `Revisão: ${marcado} (${rastro})` : `Revisão: ${marcado}`}
    >
      {marcado}
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-border bg-elevated px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      title="Marcar a revisão deste ambiente"
    >
      <ClipboardCheck className="h-3 w-3" />
      Revisar
    </span>
  )

  return (
    <ObjectivePopover label="Revisão do ambiente" disabled={!canEdit} trigger={trigger}>
      {(fechar) => (
        <div className="space-y-1">
          {rastro && <p className="px-1 pb-1 text-xs text-muted-foreground">{rastro}</p>}
          {marks.map((mark) => (
            <button
              key={mark.label}
              type="button"
              onClick={() => {
                onSet(mark)
                fechar()
              }}
              className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-elevated ${
                mark.label === marcado ? 'font-medium' : ''
              }`}
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tagStyleOf(mark.color).dot}`} />
              <span className="flex-1 min-w-0 truncate">{mark.label}</span>
              {mark.label === marcado && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
            </button>
          ))}

          {/* Limpar só existe com marca: num ambiente ainda não revisado seria
              uma opção que não faz nada. */}
          {marcado && (
            <button
              type="button"
              onClick={() => {
                onSet(null)
                fechar()
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-elevated hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
              Limpar revisão
            </button>
          )}
        </div>
      )}
    </ObjectivePopover>
  )
}

function ObjectivePopover({
  label,
  trigger,
  disabled,
  children,
}: {
  label: string
  trigger: ReactNode
  disabled: boolean
  children: (fechar: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)

  /* Quem só lê vê o avatar e a data, mas não abre nada. */
  if (disabled) return <>{trigger}</>

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className="rounded focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="text-xs font-medium text-muted-foreground px-1 pb-2 mb-1 border-b border-border text-center">
          {label}
        </p>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

function DuePicker({
  value,
  onSave,
}: {
  value: string | null
  onSave: (due: string | null) => void
}) {
  const [draft, setDraft] = useState(value ?? '')
  return (
    <div className="space-y-2 p-1">
      <Input type="date" value={draft} onChange={(event) => setDraft(event.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" disabled={!draft} onClick={() => onSave(draft)}>
          Salvar
        </Button>
        {value && (
          <Button size="sm" variant="ghost" onClick={() => onSave(null)}>
            Remover
          </Button>
        )}
      </div>
    </div>
  )
}

/*
  QUANTAS LINHAS APARECEM ANTES DE A PESSOA PEDIR O RESTO.

  O cartão de uma tarefa que andou acumula dezenas de linhas de histórico, e
  elas ficam DEPOIS dos objetivos: com o feed inteiro aberto, o que a pessoa
  abriu o cartão para ver some no meio de "mudou o prazo de X para Y". Cinco
  cobre o que aconteceu por último, que é a pergunta frequente, e o resto fica a
  um clique.
*/
const ATIVIDADES_VISIVEIS = 5

/*
  O FEED DE ATIVIDADE: o histórico do cartão, escrito pelo banco a cada mudança
  (migration 0104) — criação, edições, objetivos concluídos e reabertos, prazos e
  responsáveis, com quem fez.

  A FRASE É MONTADA AQUI (`describeTaskEvent`), e não gravada: o banco guarda o
  fato, e o texto pode melhorar sem reescrever o passado.
*/
function ActivityFeed({
  isLoading,
  isError,
  entries,
  currentPhaseLabel,
  finishedLabel,
  swatchOfLabel,
  freshMark,
}: {
  isLoading: boolean
  isError: boolean
  entries: TaskEventRow[]
  currentPhaseLabel: string
  finishedLabel: string
  swatchOfLabel: (label: string | null) => string
  freshMark: Set<string> | null
}) {
  const [tudoAberto, setTudoAberto] = useState(false)

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2].map((index) => (
          <div key={index} className="h-9 bg-muted rounded-md animate-pulse" />
        ))}
      </div>
    )
  }
  if (isError) {
    return <p className="text-sm text-destructive">Não foi possível carregar a atividade agora.</p>
  }
  if (entries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhuma atividade ainda. O que acontecer neste cartão aparece aqui.
      </p>
    )
  }

  /* Ordem estável no mesmo instante, e a conclusão/reabertura escritas como
     movimento de e para "Finalizado" — ver `describeTaskHistory`. */
  const linhas = describeTaskHistory(entries, { currentPhaseLabel, finishedLabel })
  const visiveis = tudoAberto ? linhas : linhas.slice(0, ATIVIDADES_VISIVEIS)
  const escondidas = linhas.length - visiveis.length

  return (
    <>
      <ol className="space-y-3">
      {visiveis.map(({ entry, text, move }) => {
        /* Sem autor é escrita sem sessão — semeadura, correção no banco. Dizer
           "Sistema" é mais honesto que deixar a linha sem dono. */
        const nome = entry.actor?.name ?? entry.actor_name ?? 'Sistema'
        const nova = freshMark !== null && !freshMark.has(entry.id)
        return (
          <li key={entry.id} className={`flex items-start gap-3 ${nova ? 'rounded-md motion-safe:animate-flash' : ''}`}>
            {/* O REALCE da movimentação (prototypes/fluxo-etapa.html, "Com
                realce"): setas no canto do avatar. */}
            <span className="relative shrink-0 h-7">
              {entry.actor ? (
                <Avatar name={entry.actor.name} avatarPath={entry.actor.avatar_path} />
              ) : (
                <span className="block w-7 h-7 rounded-full bg-elevated border border-border shrink-0" />
              )}
              {move && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 w-4 h-4 rounded-full bg-card border border-border inline-flex items-center justify-center text-soft"
                >
                  <ArrowRightLeft className="w-2.5 h-2.5" />
                </span>
              )}
            </span>
            <div className="min-w-0">
              <p className="text-sm text-foreground">
                <span className="font-semibold">{nome} </span>
                {move ? <MoveText move={move} swatchOfLabel={swatchOfLabel} /> : text}
              </p>
              <p className="text-xs text-muted-foreground">
                {format(parseISO(entry.created_at), "dd/MM/yyyy 'às' HH:mm")}
              </p>
            </div>
          </li>
        )
      })}
      </ol>

      {(escondidas > 0 || tudoAberto) && (
        <button
          type="button"
          onClick={() => setTudoAberto((aberto) => !aberto)}
          className="mt-3 flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          {tudoAberto ? (
            <>
              <ChevronUp className="w-4 h-4" />
              Ver menos
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" />
              {/*
                "Ver mais" QUANDO A CONSULTA BATEU NO TETO, e não "ver todas".
                `useTaskEvents` traz no máximo 50 linhas (hooks.ts), então num
                cartão muito antigo o que está carregado não é o histórico
                inteiro. Prometer "todas" e mostrar 50 seria a tela mentindo
                sobre o que tem em mãos.
              */}
              {entries.length >= 50 ? `Ver mais ${escondidas}` : `Ver todas (${entries.length})`}
            </>
          )}
        </button>
      )}
    </>
  )
}
