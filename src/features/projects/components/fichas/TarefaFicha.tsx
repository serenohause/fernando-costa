import { privateName } from '@/lib/privacy'
import { useMemo, useState, type ComponentProps } from 'react'
import { BookOpen, FolderOpen, SlidersHorizontal, Trash2 } from 'lucide-react'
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
import {
  EntityLink,
  FooterButton,
  FooterDangerButton,
  MetaItem,
  Pill,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import { useKanbanBoard, useOperationalTags } from '@/features/kanban/hooks'
import { phaseLabelIn } from '@/features/kanban/board'
import { columnSwatchClass, tagStyleOf } from '@/features/kanban/types'
import { useCollaborators } from '@/features/team/hooks'
import { OPERATIONAL_TAG, TASK_PRIORITY, labelOf, type TaskPriority } from '@/lib/enums'
import { operationalTagOptions, stageOptionsFor, taskColumnOf } from '../../flow'
import {
  describeTaskError,
  useDeleteTask,
  useProjectProgress,
  useProjectRooms,
  useProjects,
  useTaskDetail,
  useUpdateTask,
} from '../../hooks'
import { isTaskOverdue } from '../../list'
import { PRIORITY_STYLES, currentChecklist, tagIconOf } from '../../task-card-style'
import type { TaskInput, TaskRow } from '../../types'
import TaskCard, { TaskCardTitle, type TaskStage } from '../TaskCard'
import TaskForm, { operationalCandidates, toFormValues } from '../TaskForm'
import { useTaskCardActions } from '../useTaskCardActions'

/*
  FICHA DA TAREFA (prototypes/janelas.html, "FICHA DA TAREFA") — o cartão do
  antigo TaskDetailDialog, agora um nível da janela de detalhe. Abre do quadro
  do Fluxo, do sino, da busca e da ficha do projeto, sempre igual.

  Tudo continua mudando NO LUGAR (título, descrição, objetivos, responsável,
  status, datas). O rodapé leva o que ficava no pé da lateral: Excluir tarefa à
  esquerda (só diretor com edição do Fluxo, como antes), Diário do Projeto (nível
  `diario` por cima, na aba Obra quando a tarefa está em Em Obra) e Todos os
  campos (o TaskForm).

  As regras de quadro (rótulo da etapa, status que a etapa oferece, cor do
  crachá, botões de revisão) saem da mesma configuração que o TaskKanban lê.
*/
export function useTarefaLabel(id: string): DetailLabel | null {
  const { data } = useTaskDetail(id)
  return data ? { crumb: 'Tarefa', title: data.title } : null
}

export default function TarefaFicha({ id }: { id: string }) {
  const query = useTaskDetail(id)
  return (
    <WindowQuery query={query}>{(task) => <TarefaConteudo task={task} />}</WindowQuery>
  )
}

function TarefaConteudo({ task }: { task: TaskRow }) {
  const { push, close } = useDetailWindow()
  const { canEdit, isDirector } = useMenuPermissions('project_flow')
  const { canView: canViewProjects } = useMenuPermissions('projects')
  const canDelete = canEdit && isDirector

  const boardColumns = useKanbanBoard('project_flow').data?.columns ?? []
  const { data: operationalTags } = useOperationalTags()
  const progressByProject = useProjectProgress().data
  const collaborators = useCollaborators().data ?? []
  const actions = useTaskCardActions(collaborators)
  /* Os ambientes do projeto entram nos objetivos das etapas que os mostram —
     os mesmos que o quadro passa ao arraste. */
  const rooms = useProjectRooms().data ?? []

  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const projects = useProjects().data ?? []
  const updateMutation = useUpdateTask()
  const deleteMutation = useDeleteTask()

  const tagLabelOf = (key: string) =>
    operationalTags?.find((tag) => tag.key === key)?.label ??
    (OPERATIONAL_TAG as Record<string, string>)[key] ??
    key
  const tagColorOf = (key: string) =>
    operationalTags?.find((tag) => tag.key === key)?.color ?? 'slate'

  const column = boardColumns.find((candidate) => candidate.key === task.phase)
  const tagOptions = operationalTagOptions(column).map((key) => ({
    key,
    label: tagLabelOf(key),
    dotClass: tagStyleOf(tagColorOf(key)).dot,
    activeClass: tagStyleOf(tagColorOf(key)).menuActive,
  }))
  const tag = task.operational_tag
    ? {
        label: tagLabelOf(task.operational_tag),
        badgeClass: tagStyleOf(tagColorOf(task.operational_tag)).badge,
        Icon: tagIconOf(task.operational_tag),
      }
    : null

  /*
    O SELETOR DE ETAPA (prototypes/fluxo-etapa.html). Lista e trava saem de
    `stageOptionsFor` (flow.ts), que decide com `moveTaskToPhase` — o mesmo do
    arraste —, e a gravação é a do arraste (`moveTask`). Sem o quadro carregado
    não há o que oferecer, e a linha fica parada mostrando a etapa.
  */
  const currentColumnKey = taskColumnOf(task)
  const currentColumn = boardColumns.find((candidate) => candidate.key === currentColumnKey)
  const swatchOfLabel = (label: string | null) =>
    columnSwatchClass(boardColumns.find((candidate) => candidate.label === label)?.color ?? 'slate')
  const stage: TaskStage = {
    value: {
      label: phaseLabelIn(boardColumns, currentColumnKey),
      swatchClass: columnSwatchClass(currentColumn?.color ?? 'slate'),
      sub:
        currentColumnKey === 'finished'
          ? `parou em ${phaseLabelIn(boardColumns, task.phase)}`
          : currentColumn && !currentColumn.is_active
            ? 'fora do quadro'
            : null,
    },
    options: stageOptionsFor(task, boardColumns, rooms),
    phaseLabel: (phase) => phaseLabelIn(boardColumns, phase),
    swatchOf: columnSwatchClass,
    swatchOfLabel,
    onMove: (move, callbacks) => actions.moveTask(move, task.project_id, callbacks),
  }

  const submitEdit = (input: TaskInput) =>
    updateMutation.mutate(
      { id: task.id, input },
      {
        onSuccess: () => {
          setEditing(false)
          toast.success('Tarefa atualizada com sucesso!')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeTaskError(error)),
      },
    )

  const confirmDelete = () =>
    deleteMutation.mutate(
      { id: task.id, projectId: task.project_id },
      {
        onSuccess: () => {
          setDeleting(false)
          close()
          toast.success('Tarefa excluída com sucesso!')
        },
        onError: (error) => toast.error('Erro ao excluir: ' + describeTaskError(error)),
      },
    )

  const project = task.project
  const projectId = task.project_id

  return (
    <>
      <WindowHeader
        metaFirst
        title={<TaskCardTitle task={task} canEdit={canEdit} />}
        meta={
          <>
            <Pill>{phaseLabelIn(boardColumns, task.phase)}</Pill>
            {project ? (
              <MetaItem icon={FolderOpen}>
                {canViewProjects ? (
                  <EntityLink to={{ kind: 'projeto', id: project.id }}>{project.name}</EntityLink>
                ) : (
                  privateName('project', project.id, project.name)
                )}
              </MetaItem>
            ) : null}
          </>
        }
      />

      <TaskCard
        task={task}
        priorityLabel={labelOf(TASK_PRIORITY, task.priority as TaskPriority)}
        priorityClass={PRIORITY_STYLES[task.priority as TaskPriority]}
        progress={
          task.project_id ? (progressByProject?.get(task.project_id)?.progress_percent ?? 0) : null
        }
        checklist={currentChecklist(task)}
        /* Os botões de revisão são da ETAPA em que a tarefa está (0131). */
        reviewMarks={column?.reviewMarks ?? []}
        tag={tag}
        tagOptions={tagOptions}
        responsibles={operationalCandidates(collaborators)}
        isOverdue={isTaskOverdue(task)}
        canEdit={canEdit}
        stage={stage}
        onToggleChecklistItem={actions.toggleChecklistItem}
        onSetReviewMark={actions.setReviewMark}
        onChangeResponsible={(collaboratorId) => actions.changeResponsible(task, collaboratorId)}
        onSetOperationalTag={(next) => actions.setOperationalTag(task, next)}
      />

      {task.project_id || canEdit || canDelete ? (
        <WindowFooter>
          {canDelete ? (
            <FooterDangerButton onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden="true" />
              Excluir tarefa
            </FooterDangerButton>
          ) : null}
          {projectId ? (
            <FooterButton
              onClick={() =>
                push({
                  kind: 'diario',
                  /* A obra pode estar acontecendo na tarefa antes de a fase do
                     projeto acompanhar — o `_isEmObra` da versão nova
                     (TaskKanban.jsx:513). */
                  id:
                    task.phase === 'under_construction'
                      ? `${projectId}:obra`
                      : projectId,
                })
              }
            >
              <BookOpen aria-hidden="true" />
              Diário do Projeto
            </FooterButton>
          ) : null}
          {canEdit ? (
            <FooterButton onClick={() => setEditing(true)}>
              <SlidersHorizontal aria-hidden="true" />
              Todos os campos
            </FooterButton>
          ) : null}
        </WindowFooter>
      ) : null}

      {editing ? (
        <EditTaskForm
          task={task}
          onClose={() => setEditing(false)}
          onSubmit={submitEdit}
          isLoading={updateMutation.isPending}
          projects={projects}
          collaborators={collaborators}
        />
      ) : null}

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir tarefa?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir "{task.title}"? Esta ação não pode ser desfeita.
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
    </>
  )
}

/* O formulário lê os valores UMA vez ao abrir: o efeito dele recarrega a cada
   `initialData` novo, e a tarefa viva mudando por baixo (o palpite otimista,
   uma releitura) apagaria o que está sendo digitado. */
function EditTaskForm({
  task,
  ...props
}: { task: TaskRow } & Omit<ComponentProps<typeof TaskForm>, 'open' | 'initialData'>) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialData = useMemo(() => toFormValues(task), [task.id])
  return <TaskForm open initialData={initialData} {...props} />
}
