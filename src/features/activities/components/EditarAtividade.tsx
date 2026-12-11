import { useMemo } from 'react'
import { toast } from 'sonner'
import { useMenuPermissions } from '@/features/auth/hooks'
import { useClients } from '@/features/crm/hooks'
import { useProjects } from '@/features/projects/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { describeDatabaseError, useUpdateActivity } from '../hooks'
import type { ActivityInput, ActivityRow } from '../types'
import AtividadeForm, { toFormValues } from './AtividadeForm'

/*
  "EDITAR" DE DENTRO DA FICHA DA ATIVIDADE: o AtividadeForm de hoje, por cima da
  janela, com a mesma gravação e as mesmas mensagens da tela de Atividades.
  Montado só quando aberto. `canAssign` é a regra de lá: só quem edita o menu
  `activities` troca o responsável.
*/
export default function EditarAtividade({ activity, onClose }: { activity: ActivityRow; onClose: () => void }) {
  const { canEdit } = useMenuPermissions('activities')
  const collaboratorsQuery = useCollaborators()
  const projectsQuery = useProjects()
  const clientsQuery = useClients('')
  const updateMutation = useUpdateActivity()
  const initialData = useMemo(() => toFormValues(activity), [activity])

  const handleSubmit = (data: ActivityInput) => {
    updateMutation.mutate(
      { id: activity.id, input: data, current: activity },
      {
        onSuccess: () => {
          onClose()
          toast.success('Atividade atualizada com sucesso')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <AtividadeForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      isLoading={updateMutation.isPending}
      canAssign={canEdit}
      collaborators={collaboratorsQuery.data ?? []}
      projects={projectsQuery.data ?? []}
      clients={clientsQuery.data ?? []}
    />
  )
}
