import { toast } from 'sonner'
import type { RecordedDiaryEvent } from '@/features/diary/hooks'
import type { Collaborator } from '@/features/team/types'
import {
  describeTaskError,
  useChangeTaskResponsible,
  useMoveTaskPhase,
  useSetChecklistReviewMark,
  useSetTaskOperationalTag,
  useToggleChecklistItem,
} from '../hooks'
import type { TaskChecklistItem, TaskPhaseMove, TaskRow } from '../types'

/*
  O EVENTO AUTOMÁTICO QUE NÃO ENTROU, DITO EM VOZ ALTA.

  Gêmeo do `warnFailedEvent` das abas de obra (ObraTab.tsx), e existe pelo mesmo
  motivo: na versão nova a gravação do evento falha em silêncio
  (`console.error` e segue, diaryAutoEvents.js:32-35), e o resultado é um diário
  com buracos que ninguém percebe — justamente o que este módulo existe para não
  ter.

  A TAREFA JÁ MUDOU quando isto acontece: o evento é o passo seguinte ao UPDATE
  que o banco confirmou, e não dá para desfazer o que já foi gravado. Falhar aqui
  não pode derrubar o gesto de quem arrastou o cartão; o que resta é dizer o que
  ficou de fora.

  `null` NÃO É FALHA: é tarefa sem projeto, que não tem diário para escrever.
*/
export function warnFailedEvent(event: RecordedDiaryEvent | null) {
  if (event?.outcome !== 'failed') return
  toast.warning('A tarefa foi salva, mas o evento não entrou na Timeline do projeto.')
}

/*
  OS GESTOS DO CARTÃO DA TAREFA, com as mesmas mensagens de antes. Moravam no
  Tasks.tsx; o quadro (menu ⋮) e a ficha da tarefa na janela usam os mesmos,
  para o toast e o aviso do evento não variarem conforme onde se clicou.
*/
export function useTaskCardActions(collaborators: Collaborator[]) {
  const toggleChecklistItem = useToggleChecklistItem()
  const setReviewMark = useSetChecklistReviewMark()
  const changeTaskResponsible = useChangeTaskResponsible()
  const setOperationalTag = useSetTaskOperationalTag()
  const moveTaskPhase = useMoveTaskPhase()

  /*
    O NOME DO NOVO RESPONSÁVEL SAI DAQUI, e não do hook: o menu do cartão manda o
    id, e quem tem a lista de colaboradores é a tela. O hook precisa do nome
    para o TEXTO do evento de diário ("Responsável alterado: X → Y"); a coluna
    gravada continua sendo só `responsible_id`.
  */
  const changeResponsible = (task: TaskRow, collaboratorId: string) => {
    const collaborator = collaborators.find((candidate) => candidate.id === collaboratorId)
    if (!collaborator) return

    changeTaskResponsible(
      {
        task,
        responsible: {
          id: collaborator.id,
          name: collaborator.name,
          avatar_path: collaborator.avatar_path,
        },
      },
      {
        onSuccess: (result) => {
          toast.success('Responsável alterado!')
          warnFailedEvent(result.event)
        },
        onError: (error) =>
          toast.error('Erro ao alterar responsável: ' + describeTaskError(error)),
      },
    )
  }

  /*
    "Status operacional". Quem oferece a tag é o menu (`operationalTagOptions`,
    flow.ts) e quem autoriza a escrita é a RLS do Fluxo do Projeto. Repetir o
    recorte aqui seria uma terceira cópia da mesma lista.
  */
  const setTag = (task: TaskRow, tag: string | null) => {
    setOperationalTag(
      { task, tag },
      {
        onSuccess: (result) => warnFailedEvent(result.event),
        onError: (error) =>
          toast.error('Erro ao alterar o status operacional: ' + describeTaskError(error)),
      },
    )
  }

  /* A revisão do ambiente (0131). `null` desmarca; marcar NÃO conclui o
     objetivo, por decisão do escritório — ver o cabeçalho da migration. */
  const setMark = (item: TaskChecklistItem, mark: { label: string; color: string } | null) => {
    setReviewMark(
      { id: item.id, mark },
      {
        onError: (error) =>
          toast.error('Erro ao marcar a revisão: ' + describeTaskError(error)),
      },
    )
  }

  const toggleItem = (item: TaskChecklistItem) => {
    toggleChecklistItem(
      { id: item.id, isCompleted: !item.is_completed },
      {
        onError: (error) => toast.error('Erro ao atualizar o item: ' + describeTaskError(error)),
      },
    )
  }

  /*
    MOVER DE ETAPA — o arraste do quadro e o seletor do cartão aberto mandam o
    mesmo `move` (decidido por `decideTaskMove`, flow.ts) para a mesma gravação,
    com o mesmo aviso de evento e o mesmo toast de erro. O seletor acrescenta o
    toast de sucesso pelo `onSuccess` (prototypes/fluxo-etapa.html); o arraste
    continua sem ele, como sempre foi.
  */
  const moveTask = (
    move: TaskPhaseMove,
    projectId: string | null,
    options?: { onSuccess?: () => void; onSettled?: () => void },
  ) => {
    moveTaskPhase(
      { move, projectId },
      {
        onSuccess: (result) => {
          options?.onSuccess?.()
          warnFailedEvent(result.event)
        },
        onError: (error) => toast.error('Erro ao mover: ' + describeTaskError(error)),
        onSettled: () => options?.onSettled?.(),
      },
    )
  }

  return {
    moveTask,
    changeResponsible,
    setOperationalTag: setTag,
    setReviewMark: setMark,
    toggleChecklistItem: toggleItem,
  }
}
