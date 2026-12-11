import { useMemo } from 'react'
import { toast } from 'sonner'
import { useClients } from '@/features/crm/hooks'
import { useCollaborators } from '@/features/team/hooks'
import {
  describeDatabaseError,
  describeRoomsError,
  useProjectRooms,
  useSaveProjectRooms,
  useUpdateProject,
} from '../hooks'
import type { RoomDraft } from '../rooms'
import type { ProjectInput, ProjectRow } from '../types'
import ProjectForm, { toFormValues } from './ProjectForm'

/*
  "EDITAR" DE DENTRO DA FICHA DO PROJETO: o ProjectForm de hoje, por cima da
  janela, com as mesmas duas escritas da tela de Projetos (o projeto, depois os
  ambientes) e as mesmas mensagens. Montado só quando aberto.

  Os ambientes entram com referência estável pelo CONTEÚDO, como na tela: o
  formulário reinicia quando a lista muda, e uma releitura de fundo com os
  mesmos ambientes apagaria o que está sendo digitado.
*/
export default function EditarProjeto({ project, onClose }: { project: ProjectRow; onClose: () => void }) {
  const clientsQuery = useClients('')
  const collaboratorsQuery = useCollaborators()
  const roomsQuery = useProjectRooms()
  const updateMutation = useUpdateProject()
  const saveRooms = useSaveProjectRooms()

  const initialData = useMemo(() => toFormValues(project), [project])
  const rooms = (roomsQuery.data ?? []).filter((room) => room.project_id === project.id)
  const roomsKey = JSON.stringify(rooms)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialRooms = useMemo(() => rooms, [roomsKey])

  const handleSubmit = (data: ProjectInput, drafts: RoomDraft[]) => {
    updateMutation.mutate(
      { id: project.id, input: data },
      {
        onSuccess: () =>
          saveRooms.mutate(
            { projectId: project.id, drafts, previous: initialRooms },
            {
              onSuccess: () => {
                onClose()
                toast.success('Projeto atualizado com sucesso!')
              },
              onError: (error) =>
                toast.error('O projeto foi salvo, mas os ambientes não: ' + describeRoomsError(error)),
            },
          ),
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <ProjectForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      initialRooms={initialRooms}
      isLoading={updateMutation.isPending || saveRooms.isPending}
      clients={clientsQuery.data ?? []}
      collaborators={collaboratorsQuery.data ?? []}
    />
  )
}
