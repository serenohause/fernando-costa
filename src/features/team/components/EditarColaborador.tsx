import { useMemo } from 'react'
import { toast } from 'sonner'
import { describeDatabaseError, useDefinirSenhaProvisoria, useUpdateCollaborator } from '../hooks'
import type { Collaborator, CollaboratorInput } from '../types'
import CollaboratorForm, { type CollaboratorFormValues } from './CollaboratorForm'

/*
  "EDITAR" DE DENTRO DA FICHA DO COLABORADOR: o CollaboratorForm de hoje, por
  cima da janela, com a mesma gravação da tela Equipe — primeiro o cadastro,
  depois a senha provisória (duas escritas, em lugares diferentes; o porquê da
  ordem está em Collaborators.tsx).
*/
export function toFormValues(collaborator: Collaborator): CollaboratorFormValues {
  return {
    name: collaborator.name,
    role: collaborator.role,
    area: collaborator.area ?? '',
    email: collaborator.email,
    status: collaborator.status,
    weekly_hours: collaborator.weekly_hours == null ? '' : String(collaborator.weekly_hours),
    /* Nunca pré-preenchida: não há senha para ler de volta, e campo com ponto
       alguma coisa sugeriria que há. */
    senha_provisoria: '',
  }
}

export default function EditarColaborador({
  collaborator,
  onClose,
}: {
  collaborator: Collaborator
  onClose: () => void
}) {
  const updateMutation = useUpdateCollaborator()
  const senhaMutation = useDefinirSenhaProvisoria()
  const initialData = useMemo(() => toFormValues(collaborator), [collaborator])

  const handleSubmit = (data: CollaboratorInput, senhaProvisoria: string) => {
    const id = collaborator.id
    updateMutation.mutate(
      { id, input: data },
      {
        onSuccess: () => {
          onClose()
          toast.success('Colaborador atualizado com sucesso!')
          if (senhaProvisoria) {
            senhaMutation.mutate(
              { collaboratorId: id, password: senhaProvisoria },
              {
                onSuccess: (resposta) => toast.success(resposta.message),
                onError: (error) =>
                  toast.error('Cadastro salvo, mas a senha não entrou: ' + describeDatabaseError(error)),
              },
            )
          }
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <CollaboratorForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      temLogin={Boolean(collaborator.user_id)}
      isLoading={updateMutation.isPending || senhaMutation.isPending}
    />
  )
}
